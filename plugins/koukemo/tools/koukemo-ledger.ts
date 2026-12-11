// koukemo-ledger: AI-DLC の作業単位から Morivyx の台帳へ、提案と採択を行う道具。
//
// - 台帳は Morivyx の Graph package（Core 0.2）。正本はこの道具からも直接は書き換えない。
// - propose: 要求から ChangeSet と候補要素を作り、Morivyx で検証した提案ファイルを書く。台帳は変えない。
// - adopt:   承認ゲートで人が承認した提案だけを採択する。要素を approved にし、要素ごとに
//            Approval を記録した新しい版を一時領域に作り、検証してから台帳を置き換える。
//
// 使うのは同梱した Morivyx kernel の公開入口だけ（ADR-0002・ADR-0004）。
// CLI: aidlc koukemo-ledger <ensure|init|propose|adopt|status|paths> ...（プラグインのコマンドとして登録）

import { createHash, randomUUID } from "node:crypto";
import { cp, mkdir, mkdtemp, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { disclosureCheck, disclosureStatus, setVisibility } from "./koukemo-disclosure.ts";
import * as kernel from "./koukemo-vendor/morivyx-kernel.js";

const { canonical, changeset: changeSetApi, packageReader, packageWriter, proposalReview, ledgerStore, validator, yamlWriter } =
  kernel as any;

export const LEDGER_MANIFEST = "koukemo-ledger.json";
export const PROPOSAL_REQUEST_FORMAT = "koukemo.ledger-proposal-request/0.1";
export const PROPOSAL_FORMAT = "koukemo.ledger-proposal/0.1";
export const AIDLC_EXTENSION = "koukemo.dev/aidlc";
const LEARNING_STAGE = "koukemo-learning-review";

// Morivyx の docs/schema/morivyx-core-0-2.md に記載された Core 0.2 の Schema 内容の digest。
// 書き出した台帳を validatePackage で検証するため、値が違えば初期化は失敗する。
const CORE_SCHEMA = { schemaId: "morivyx.core", version: "0.2", digest: "sha256:bb8ef01105c1d0df373718f64e65e8cdddd62537599a26143073299f24748eaf" };
const CORE_SCHEMA_FILE = new URL("./koukemo-vendor/morivyx.core@0.2.yaml", import.meta.url);
const ELEMENT_FORMAT = "morivyx.git-graph/0.1";
const TYPE_VERSION = "0.2";

export class LedgerError extends Error {
  constructor(public code: string, message: string, public detail?: unknown) {
    super(message);
    this.name = "LedgerError";
  }
}

type Element = Record<string, any>;
type Actors = { human: string; agent: string };
type AidlcContext = { intent?: string; stage: string; unit?: string; workUnit: string };

type RequestElement =
  | { key: string; type: string; attributes: Record<string, unknown>; lifecycle?: string; method?: string; aidlc?: AidlcContext }
  | { relation: string; source: string; target: string; lifecycle?: string; method?: string; aidlc?: AidlcContext };

export type ProposalRequest = {
  format: typeof PROPOSAL_REQUEST_FORMAT;
  aidlc: AidlcContext;
  /**
   * 先に書いた要求を取り込む（要求ファイルからの相対パス）。取り込んだ要素は、元の要求の aidlc の文脈を保ち、
   * この要求からも key で参照できる。採択前の要素どうしをつなぐために使う（K1.1〜K1.3 をまとめて採択する）。
   */
  extends?: string[];
  /**
   * 完了の条件。type の要素（取り込んだものを含む）がすべて、relation の起点になっていることを求める。
   * 例：{ "type": "core.goal", "relation": "has_criterion" } は「すべての Goal に判定基準がある」。
   */
  requires?: Array<{ type: string; relation: string }>;
  /**
   * この要求の内容は、指定したステージの提案に extends で取り込まれて一緒に採択される。
   * そのため、この提案は単独では採択しない（adopt-approved）。例：K1.1・K1.2 は "approval-handoff"。
   */
  adoptedWith?: string;
  /**
   * 台帳にある要素も含めた完了の条件。type の要素（台帳の採択済みのものと、この要求のもの）がすべて、
   * この要求の relation の行き先になっていることを求める。except には除く要素の stable ID か key を書く。
   * 例：{ "type": "core.criterion", "relation": "against" } は「すべての判定基準に検証がある」。
   */
  covers?: Array<{ type: string; relation: string; except?: string[] }>;
  /** 要素は key で互いを参照できる。関係の source・target には key か既存の stable ID を書く。 */
  elements: RequestElement[];
};

const now = () => new Date().toISOString();
const stableId = () => `urn:uuid:${randomUUID()}`;
const graphRevisionId = (changeSetId: string) => `graph:koukemo-${changeSetId.slice("urn:uuid:".length)}`;

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

async function readJson(path: string): Promise<any> {
  return JSON.parse(await readFile(path, "utf8"));
}

async function writeJsonExclusive(path: string, value: unknown): Promise<void> {
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, { flag: "wx" });
}

function withRevision(element: Element): Element {
  const { revision: _ignored, ...rest } = element;
  return { ...rest, revision: canonical.revisionId(rest) };
}

async function assertValid(directory: string, code: string): Promise<void> {
  const result = await validator.validatePackage(directory);
  if (!result.valid) {
    throw new LedgerError(code, "Morivyx の検証に失敗しました。", result.issues);
  }
}

export async function readManifest(ledger: string): Promise<{ actors: Actors } & Record<string, any>> {
  const path = join(ledger, LEDGER_MANIFEST);
  if (!(await exists(path))) {
    throw new LedgerError("LEDGER_NOT_INITIALIZED", `台帳がありません: ${ledger}（init で作成します）`);
  }
  return readJson(path);
}

/** 空の Core 0.2 台帳と、人と AI の Actor を作る。既存の場所は使わない。 */
export async function initLedger(
  ledger: string,
  options: { humanName: string; agentName?: string; recordedAt?: string },
): Promise<{ ledger: string; revision: string; actors: Actors }> {
  const root = resolve(ledger);
  if (await exists(root)) {
    throw new LedgerError("LEDGER_EXISTS", `既に存在します: ${root}`);
  }
  const recordedAt = options.recordedAt ?? now();
  const actors: Actors = { human: stableId(), agent: stableId() };
  const actorElement = (id: string, actorKind: string, name: string) =>
    withRevision({
      format: ELEMENT_FORMAT, kind: "entity", id, type: "core.actor", typeVersion: TYPE_VERSION,
      lifecycle: "active", reviewState: "unreviewed",
      attributes: { actorKind, name },
      provenance: { method: "asserted", actor: actors.human, recordedAt },
    });
  const elements = [
    actorElement(actors.human, "human", options.humanName),
    actorElement(actors.agent, "ai-agent", options.agentName ?? "AI-DLC agent"),
  ];
  const lock = {
    format: "morivyx.schema-lock/0.1", stableIdScheme: "urn-uuid-v4", digestAlgorithm: "sha256",
    schemas: [CORE_SCHEMA],
  };
  const revision = {
    format: "morivyx.graph-revision/0.1", id: `graph:koukemo-init-${actors.human.slice(-12)}`, parentRevision: null,
    rootDigest: canonical.graphRootDigest(elements), schemaLockDigest: canonical.schemaLockDigest(lock),
  };

  // 一時領域で作って検証してから、目的の場所へ移す
  await mkdir(dirname(root), { recursive: true });
  const staging = await mkdtemp(join(dirname(root), `.${basename(root)}.init-`));
  try {
    const meta = join(staging, ".morivyx");
    await mkdir(join(meta, "graph", "entities"), { recursive: true });
    await mkdir(join(meta, "schemas"));
    const save = (path: string, value: unknown) => writeFile(path, yamlWriter.serializeYamlRecord(value), { flag: "wx" });
    for (const element of elements) {
      await save(join(meta, "graph", "entities", `${element.id.slice("urn:uuid:".length)}.yaml`), element);
    }
    await save(join(meta, "schema.lock.yaml"), lock);
    await save(join(meta, "revision.yaml"), revision);
    await writeFile(join(meta, "schemas", "morivyx.core@0.2.yaml"), await readFile(CORE_SCHEMA_FILE), { flag: "wx" });
    await writeJsonExclusive(join(staging, LEDGER_MANIFEST), {
      format: "koukemo.ledger/0.1", morivyxSchema: `${CORE_SCHEMA.schemaId}@${CORE_SCHEMA.version}`, actors, createdAt: recordedAt,
    });
    await assertValid(staging, "LEDGER_INIT_INVALID");
    await rename(staging, root);
  } catch (error) {
    await rm(staging, { recursive: true, force: true });
    throw error;
  }
  return { ledger: root, revision: revision.id, actors };
}

function validateRequest(request: ProposalRequest): void {
  if (request?.format !== PROPOSAL_REQUEST_FORMAT) {
    throw new LedgerError("REQUEST_INVALID", `format は ${PROPOSAL_REQUEST_FORMAT} にします。`);
  }
  const aidlc = request.aidlc;
  if (!aidlc || typeof aidlc.stage !== "string" || !aidlc.stage || typeof aidlc.workUnit !== "string" || !aidlc.workUnit) {
    throw new LedgerError("REQUEST_INVALID", "aidlc.stage と aidlc.workUnit が必要です。");
  }
  if (!Array.isArray(request.elements) || (request.elements.length === 0 && !request.extends?.length)) {
    throw new LedgerError("REQUEST_INVALID", "elements に1つ以上の要素が必要です。");
  }
  if (request.extends !== undefined && (!Array.isArray(request.extends) || request.extends.some((p) => typeof p !== "string" || !p))) {
    throw new LedgerError("REQUEST_INVALID", "extends は要求ファイルのパスの配列にします。");
  }
  if (request.requires !== undefined && (!Array.isArray(request.requires) ||
    request.requires.some((r) => typeof r?.type !== "string" || typeof r?.relation !== "string"))) {
    throw new LedgerError("REQUEST_INVALID", "requires は { type, relation } の配列にします。");
  }
  if (request.covers !== undefined && (!Array.isArray(request.covers) ||
    request.covers.some((r) => typeof r?.type !== "string" || typeof r?.relation !== "string" ||
      (r.except !== undefined && (!Array.isArray(r.except) || r.except.some((e) => typeof e !== "string")))))) {
    throw new LedgerError("REQUEST_INVALID", "covers は { type, relation, except? } の配列にします。");
  }
  if (request.adoptedWith !== undefined && (typeof request.adoptedWith !== "string" || !request.adoptedWith)) {
    throw new LedgerError("REQUEST_INVALID", "adoptedWith はステージ名にします。");
  }
}

/** covers を確かめる。台帳の要素は採択済み（approved）のものだけを数える。 */
function checkCovers(request: ProposalRequest, ledgerElements: Element[]): void {
  const missing: string[] = [];
  for (const rule of request.covers ?? []) {
    const predicate = rule.relation.replace(/^core\./, "");
    // 参照（"<stage>/<key>"）は stable ID に直してから比べる
    const normalize = (ref: string) => findByReference(ref, ledgerElements) ?? ref;
    const targets = new Set(request.elements.flatMap((item) =>
      "relation" in item && item.relation.replace(/^core\./, "") === predicate ? [normalize(item.target)] : []));
    const except = new Set((rule.except ?? []).map(normalize));
    const wanted = [
      ...ledgerElements.filter((e) => e.kind === "entity" && e.type === rule.type && e.reviewState === "approved").map((e) => e.id),
      ...request.elements.flatMap((item) => ("key" in item && item.type === rule.type ? [item.key] : [])),
    ];
    for (const ref of wanted) if (!targets.has(ref) && !except.has(ref)) missing.push(`${ref}（${rule.type} が ${predicate} の行き先にない）`);
  }
  if (missing.length) throw new LedgerError("REQUEST_INCOMPLETE", `完了の条件を満たしていません: ${missing.join("、")}`, missing);
}

/** requires を確かめる。満たさない要素の key を挙げて REQUEST_INCOMPLETE にする。 */
function checkRequires(request: ProposalRequest): void {
  const missing: string[] = [];
  for (const rule of request.requires ?? []) {
    const predicate = rule.relation.replace(/^core\./, "");
    const sources = new Set(request.elements.flatMap((item) =>
      "relation" in item && item.relation.replace(/^core\./, "") === predicate ? [item.source] : []));
    for (const item of request.elements) {
      if ("key" in item && item.type === rule.type && !sources.has(item.key)) missing.push(`${item.key}（${rule.type} に ${predicate} がない）`);
    }
  }
  if (missing.length) throw new LedgerError("REQUEST_INCOMPLETE", `完了の条件を満たしていません: ${missing.join("、")}`, missing);
}

/**
 * extends をたどって要素を1つの並びにする。取り込んだ要素が先に来て、各要素は元の要求の aidlc の文脈を持つ。
 * 同じ要求を2度取り込んだときは1度だけ数え、循環は誤りにする。
 */
export async function resolveRequest(request: ProposalRequest, baseDir?: string): Promise<ProposalRequest> {
  const seen = new Set<string>();
  const flatten = async (req: ProposalRequest, dir: string | undefined, chain: string[]): Promise<RequestElement[]> => {
    validateRequest(req);
    const out: RequestElement[] = [];
    for (const ref of req.extends ?? []) {
      if (dir === undefined) throw new LedgerError("REQUEST_INVALID", "extends を使う要求は、ファイルから読んでください。");
      const path = resolve(dir, ref);
      if (chain.includes(path)) throw new LedgerError("REQUEST_INVALID", `extends が循環しています: ${path}`);
      if (seen.has(path)) continue;
      seen.add(path);
      let included: ProposalRequest;
      try {
        included = await readJson(path);
      } catch (error: any) {
        throw new LedgerError("REQUEST_INVALID", `extends の要求を読めません: ${path}（${error?.code ?? error?.message}）`);
      }
      out.push(...(await flatten(included, dirname(path), [...chain, path])));
    }
    out.push(...req.elements.map((item) => ({ ...item, aidlc: item.aidlc ?? req.aidlc })));
    return out;
  };
  const elements = await flatten(request, baseDir === undefined ? undefined : resolve(baseDir), []);
  const resolved = {
    format: request.format, aidlc: request.aidlc, requires: request.requires, covers: request.covers, adoptedWith: request.adoptedWith, elements,
  };
  checkRequires(resolved);
  return resolved;
}

/**
 * "<stage>[:<unit>]/<key>"（例：scope-definition/C1、code-generation:u1/A0）で、台帳の採択済みの要素を引く。
 * 提案のときの key は要素の拡張 koukemo.dev/aidlc に残っている。形が違えば undefined、複数当たれば誤り。
 */
export function findByReference(ref: string, elements: Element[]): string | undefined {
  const match = /^([a-z0-9][a-z0-9-]*)(?::([^/]+))?\/([^/]+)$/.exec(ref);
  if (!match) return undefined;
  const [, stage, unit, key] = match;
  const hits = elements.filter((e) => {
    const context = e.extensions?.[AIDLC_EXTENSION];
    return e.kind === "entity" && e.reviewState === "approved" && context?.stage === stage && (context?.unit ?? undefined) === unit && context?.key === key;
  });
  if (hits.length > 1) {
    throw new LedgerError("REQUEST_INVALID", `参照 ${ref} に当たる要素が ${hits.length} 件あります。stable ID で書いてください: ${hits.map((e) => e.id).join(", ")}`);
  }
  return hits[0]?.id;
}

function buildCandidates(request: ProposalRequest, actors: Actors, existing: Element[], recordedAt: string): Element[] {
  const existingIds = new Set(existing.map((e) => e.id));
  const keys = new Map<string, string>();
  for (const item of request.elements) {
    if ("key" in item) {
      if (keys.has(item.key)) throw new LedgerError("REQUEST_INVALID", `key が重複しています: ${item.key}`);
      keys.set(item.key, stableId());
    }
  }
  const resolveRef = (ref: string) => {
    const id = keys.get(ref) ?? (existingIds.has(ref) ? ref : findByReference(ref, existing));
    if (!id) throw new LedgerError("REQUEST_INVALID", `参照先がありません: ${ref}`);
    return id;
  };
  return request.elements.map((item) => {
    const common = {
      format: ELEMENT_FORMAT, typeVersion: TYPE_VERSION, reviewState: "proposed",
      lifecycle: item.lifecycle ?? "active",
      provenance: { method: item.method ?? "generated", actor: actors.agent, recordedAt },
      extensions: { [AIDLC_EXTENSION]: { ...(item.aidlc ?? request.aidlc) } },
    };
    if ("key" in item) {
      // key を拡張に残し、後のステージから "<stage>[:<unit>]/<key>" で参照できるようにする
      const extensions = { [AIDLC_EXTENSION]: { ...(item.aidlc ?? request.aidlc), key: item.key } };
      return withRevision({ ...common, extensions, kind: "entity", id: keys.get(item.key)!, type: item.type, attributes: item.attributes });
    }
    // 述語は "interprets" と "core.interprets" のどちらの書き方も受け付ける
    const predicate = item.relation.replace(/^core\./, "");
    return withRevision({
      ...common, kind: "relation", id: stableId(), type: `core.${predicate}`,
      attributes: { predicate, source: resolveRef(item.source), target: resolveRef(item.target) },
    });
  });
}

function buildChangeSet(base: any, candidates: Element[], actor: string, recordedAt: string, id: string) {
  const resultingElements = [...base.elements, ...candidates];
  const changeSet = {
    format: "morivyx.changeset/0.1", id,
    baseRevision: base.revision.id,
    resultingRevision: graphRevisionId(id),
    resultingRootDigest: canonical.graphRootDigest(resultingElements),
    schemaLockDigest: base.calculatedSchemaLockDigest,
    operations: candidates.map((element) => ({ op: "create", targetId: element.id, afterRevision: element.revision })),
    provenance: { method: "generated", actor, recordedAt },
    recordedAt,
  };
  changeSetApi.validateChangeSet(changeSet);
  return changeSet;
}

/** ChangeSet を適用した後の GraphRevision 記録（Morivyx は ID ではなく記録全体を照合する）。 */
function resultingRevisionRecord(changeSet: any) {
  return {
    format: "morivyx.graph-revision/0.1", id: changeSet.resultingRevision, parentRevision: changeSet.baseRevision,
    rootDigest: changeSet.resultingRootDigest, schemaLockDigest: changeSet.schemaLockDigest,
  };
}

/** 要求から提案を作り、Morivyx で検証して提案ファイルを書く。台帳は変えない。 */
export async function propose(
  ledger: string,
  request: ProposalRequest,
  proposalsDir: string,
  options: { recordedAt?: string; baseDir?: string } = {},
): Promise<{ path: string; proposal: any }> {
  request = await resolveRequest(request, options.baseDir);
  const manifest = await readManifest(ledger);
  const recordedAt = options.recordedAt ?? now();
  const base = await packageReader.readGraphPackage(ledger);
  checkCovers(request, base.elements);
  const candidates = buildCandidates(request, manifest.actors, base.elements, recordedAt);
  const changeSetId = stableId();
  const changeSet = buildChangeSet(base, candidates, manifest.actors.agent, recordedAt, changeSetId);
  let review;
  try {
    review = await proposalReview.prepareProposalReview({
      basePath: ledger, changeSet, candidateElements: candidates, resultingRevision: resultingRevisionRecord(changeSet), evaluatedAt: recordedAt,
    });
  } catch (error: any) {
    throw new LedgerError("PROPOSAL_INVALID", `提案が Morivyx の検証に失敗しました: ${error?.code ?? error?.message}`, error);
  }
  const proposal = {
    format: PROPOSAL_FORMAT,
    id: changeSetId,
    aidlc: request.aidlc,
    ...(request.adoptedWith ? { adoptedWith: request.adoptedWith } : {}),
    baseRevision: base.revision.id,
    baseRootDigest: base.calculatedRootDigest,
    proposedAt: recordedAt,
    changeSet,
    candidateElements: candidates,
    review: {
      changeSetDigest: review.changeSetDigest,
      semanticDiffDigest: review.semanticDiffDigest,
      semanticDiff: review.semanticDiff,
    },
  };
  await mkdir(proposalsDir, { recursive: true });
  const path = join(proposalsDir, `${changeSetId.slice("urn:uuid:".length)}.json`);
  await writeJsonExclusive(path, proposal);
  return { path, proposal };
}

/**
 * 提案ファイルが、提案時に Morivyx で検証した内容のままかを確かめる。
 * 承認者が見た内容と違うものを採択しないための検査で、検査値ごと作り直す意図的な改ざんは防がない。
 */
function assertProposalUnchanged(proposal: any): void {
  const changed = (detail: string) => {
    throw new LedgerError("PROPOSAL_TAMPERED", `提案が検証後に変更されています: ${detail}`);
  };
  const { changeSet, candidateElements } = proposal;
  if (!changeSet || !Array.isArray(candidateElements) || !Array.isArray(changeSet.operations)) changed("形式");
  if (changeSet.id !== proposal.id || changeSet.baseRevision !== proposal.baseRevision) changed("ChangeSet の ID または比較元");
  if (canonical.changeSetDigest(changeSet) !== proposal.review?.changeSetDigest) changed("ChangeSet の検査値");
  if (changeSet.operations.length !== candidateElements.length) changed("操作と要素の数");
  candidateElements.forEach((element: Element, index: number) => {
    const { revision, ...rest } = element;
    if (canonical.revisionId(rest) !== revision) changed(`要素 ${index} の版`);
    const operation = changeSet.operations[index];
    if (operation.op !== "create" || operation.targetId !== element.id || operation.afterRevision !== revision) {
      changed(`操作 ${index} と要素の対応`);
    }
  });
}

/** 承認ゲートで人が承認した提案を採択する。台帳が提案時から進んでいれば拒否する。 */
export async function adopt(
  ledger: string,
  proposalPath: string,
  options: { approver?: string; approvedAt?: string; rebase?: boolean } = {},
): Promise<{ revision: string; approvals: string[]; changeSetId: string; rebasedFrom?: string }> {
  const root = resolve(ledger);
  const manifest = await readManifest(root);
  const proposal = await readJson(proposalPath);
  if (proposal?.format !== PROPOSAL_FORMAT) {
    throw new LedgerError("PROPOSAL_INVALID", `提案の format が ${PROPOSAL_FORMAT} ではありません。`);
  }
  assertProposalUnchanged(proposal);
  const base = await packageReader.readGraphPackage(root);
  let rebasedFrom: string | undefined;
  if (base.revision.id !== proposal.baseRevision || base.calculatedRootDigest !== proposal.baseRootDigest) {
    // 付け替え：承認した要素はそのままに、基にする版だけを今の台帳にする。要素がすべて新規作成で台帳にまだなく、
    // Schema の固定が同じときだけ行う。関係の参照先などは、この後 Morivyx が今の台帳で検証し直す
    const existing = new Set(base.elements.map((e: Element) => e.id));
    const rebasable = options.rebase === true &&
      proposal.changeSet.schemaLockDigest === base.calculatedSchemaLockDigest &&
      proposal.changeSet.operations.every((op: { op: string }) => op.op === "create") &&
      proposal.candidateElements.every((e: Element) => !existing.has(e.id));
    if (!rebasable) {
      throw new LedgerError("PROPOSAL_STALE", "提案の後に台帳が変わっています。提案を作り直してください。", {
        proposalBase: proposal.baseRevision, ledgerRevision: base.revision.id,
      });
    }
    rebasedFrom = proposal.baseRevision;
  }
  const approver = options.approver ?? manifest.actors.human;
  const approvedAt = options.approvedAt ?? now();

  // 承認した状態の要素と、それに対する Approval を作る
  const candidates: Element[] = proposal.candidateElements.map((element: Element) =>
    withRevision({ ...element, reviewState: "approved" }),
  );
  const approvals = candidates.map((element) => ({
    format: "morivyx.approval/0.1", id: stableId(), actor: approver,
    targetId: element.id, targetRevision: element.revision,
    operation: "approve", scope: "single-revision", approvedAt, recordedAt: approvedAt,
  }));
  const changeSet = buildChangeSet(base, candidates, manifest.actors.agent, proposal.changeSet.recordedAt, proposal.id);

  const parent = dirname(root);
  const work = await mkdtemp(join(parent, `.${basename(root)}.adopt-`));
  try {
    // 1. 台帳の写しに Approval を記録する
    const withApprovals = join(work, "approved");
    await cp(root, withApprovals, { recursive: true });
    for (const approval of approvals) {
      await ledgerStore.writeApproval(withApprovals, approval);
    }
    // 2. 承認した要素で提案を検証し直す
    await proposalReview.prepareProposalReview({
      basePath: withApprovals, changeSet, candidateElements: candidates, resultingRevision: resultingRevisionRecord(changeSet), evaluatedAt: approvedAt,
    });
    // 3. 新しい版を書き出して検証する
    const next = join(work, "next");
    await packageWriter.writeAppliedPackage({
      basePath: withApprovals, outputPath: next, changeSet, candidateElements: candidates, resultingRevision: resultingRevisionRecord(changeSet),
    });
    await cp(join(root, LEDGER_MANIFEST), join(next, LEDGER_MANIFEST));
    await assertValid(next, "ADOPT_RESULT_INVALID");
    // 4. 台帳を置き換える（同じフォルダ内の rename）
    const previous = join(work, "previous");
    await rename(root, previous);
    try {
      await rename(next, root);
    } catch (error) {
      await rename(previous, root);
      throw error;
    }
  } catch (error: any) {
    if (error instanceof LedgerError) throw error;
    throw new LedgerError("ADOPT_FAILED", `採択に失敗しました: ${error?.code ?? error?.message}`, error);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
  return {
    revision: changeSet.resultingRevision, approvals: approvals.map((a) => a.id), changeSetId: proposal.id,
    ...(rebasedFrom ? { rebasedFrom } : {}),
  };
}

export async function status(ledger: string) {
  const contents = await packageReader.readGraphPackage(ledger);
  const validation = await validator.validatePackage(ledger);
  const counts: Record<string, number> = {};
  for (const element of contents.elements) counts[element.type] = (counts[element.type] ?? 0) + 1;
  return {
    valid: validation.valid, revision: contents.revision.id, rootDigest: contents.calculatedRootDigest,
    elements: counts, approvals: contents.approvals.length, changeSets: contents.changeSets.length,
  };
}

/** 台帳の要素の一覧。関係と承認は含めない。type で絞れる。 */
export async function list(ledger: string, options: { type?: string } = {}) {
  const contents = await packageReader.readGraphPackage(ledger);
  return contents.elements
    .filter((element: Element) => element.kind === "entity" && (!options.type || element.type === options.type))
    .map((element: Element) => ({
      id: element.id, type: element.type, reviewState: element.reviewState, lifecycle: element.lifecycle,
      attributes: element.attributes, aidlc: element.extensions?.[AIDLC_EXTENSION] ?? null,
    }))
    .sort((a: { type: string; id: string }, b: { type: string; id: string }) => a.type.localeCompare(b.type) || a.id.localeCompare(b.id));
}

/** AI-DLC の監査記録にあるゲートの結果。stages はそのゲートが承認・差し戻ししたステージ。 */
/** unit はそのゲートの単位。空なら、ステージのすべての単位をまとめたゲート。 */
export type GateEvent = { timestamp: string; event: "GATE_APPROVED" | "GATE_REJECTED"; stages: string[]; unit?: string };

/**
 * 監査記録からゲートの結果を読む（aidlc engine audit history）。GATE_APPROVED は AI-DLC の
 * orchestrate report だけが書ける保護された記録で、CLI から直接は書けない。
 */
export function readGateEvents(base = projectDir()): GateEvent[] {
  const env = { ...process.env };
  delete env.BUN_BE_BUN;
  const exe = process.env.KOUKEMO_AIDLC_EXE ?? process.execPath;
  const run = Bun.spawnSync(
    [exe, "engine", "audit", "history", "--event", "GATE_APPROVED", "--event", "GATE_REJECTED", "--project-dir", base],
    { env, cwd: base },
  );
  let parsed: any;
  try {
    parsed = JSON.parse(run.stdout.toString());
  } catch {
    throw new LedgerError("AUDIT_UNREADABLE", `監査記録を読めません: ${run.stderr.toString().trim() || run.stdout.toString().trim()}`);
  }
  if (!Array.isArray(parsed?.events)) {
    throw new LedgerError("AUDIT_UNREADABLE", `監査記録を読めません: ${parsed?.error ?? "events がありません"}`);
  }
  return parsed.events
    .filter((row: any) => row.event === "GATE_APPROVED" || row.event === "GATE_REJECTED")
    .map((row: any) => ({
      timestamp: row.timestamp,
      event: row.event,
      stages: [...new Set([row.fields?.Stage, ...String(row.fields?.["Gate Stages"] ?? "").split(",")]
        .map((s) => (s ?? "").trim()).filter(Boolean))],
      ...(row.fields?.Unit ? { unit: String(row.fields.Unit) } : {}),
    }));
}

type AdoptOutcome = { proposal: string; stage: string; unit?: string; proposedAt: string; supersededBy?: string };

/**
 * 承認されたステージの提案だけを採択する（R2.5）。
 * - ステージごとに最新の提案だけが対象。それより古い提案は superseded/ へ移し、採択しない
 * - adoptedWith のある提案は単独では採択しない。そのステージの提案が後にできたら superseded/ へ移す
 * - 提案の後の最初のゲートの結果が承認なら採択して adopted/ へ、差し戻しなら rejected/ へ移す
 *   （新しい提案に置き換えられた提案でも、その前にゲートで差し戻されていれば rejected/ へ移す）
 * - ゲートの結果がまだなければ、そのまま残す
 * 採択は提案の古い順に行う。台帳が提案の後に進んでいても、要素がすべて新規作成なら基にする版を付け替えて採択する。
 * 失敗した提案は残して報告する。
 * 差し戻しの後に直して承認したのに、直した内容の提案が承認の前に無いステージは needs_reapproval で知らせる
 * （差し戻し前の提案は差し戻され、承認の後の提案は承認されていないので、どちらも採択しない）。
 */
export async function adoptApproved(ledger: string, proposalsDir: string, gateEvents: GateEvent[]) {
  const root = resolve(proposalsDir);
  const manifest = await readManifest(ledger);
  const adoptedIds = new Set((await packageReader.readGraphPackage(ledger)).changeSets.map((c: { id: string }) => c.id));
  const files = (await exists(root)) ? (await readdir(root)).filter((f) => f.endsWith(".json")).sort() : [];
  const proposals = [];
  for (const file of files) {
    const proposal = await readJson(join(root, file));
    if (proposal?.format !== PROPOSAL_FORMAT) continue;
    proposals.push({
      file, proposal, stage: proposal.aidlc?.stage as string, unit: proposal.aidlc?.unit as string | undefined,
      proposedAt: proposal.proposedAt as string,
    });
  }
  const move = async (file: string, to: string) => {
    await mkdir(join(root, to), { recursive: true });
    await rename(join(root, file), join(root, to, file));
  };
  // 監査記録の時刻は秒の単位。同じ秒の記録は提案との前後が分からないので数えない（人の承認が提案と同じ秒に起きることはない）
  const seconds = (iso: string) => Math.floor(Date.parse(iso) / 1000);
  // 最新の提案は「ステージと単位」の組ごとに決める（構築フェーズは単位ごとに提案する）
  const slot = (stage: string, unit?: string) => `${stage}\u0000${unit ?? ""}`;
  const latest = new Map<string, (typeof proposals)[number]>();
  for (const item of proposals) {
    const key = slot(item.stage, item.unit);
    const current = latest.get(key);
    if (!current || Date.parse(item.proposedAt) > Date.parse(current.proposedAt)) latest.set(key, item);
  }
  const result = {
    adopted: [] as Array<AdoptOutcome & { revision: string; approvedAt: string }>,
    pending: [] as AdoptOutcome[], rejected: [] as AdoptOutcome[], superseded: [] as AdoptOutcome[],
    failed: [] as Array<AdoptOutcome & { error: string }>,
    needs_reapproval: [] as Array<{ stage: string; unit?: string; reason: "approved_without_proposal" | "proposed_after_approval"; approvedAt: string }>,
  };
  const gatesOf = (item: (typeof proposals)[number]) =>
    gateEvents.filter((e) => e.stages.includes(item.stage) && (!e.unit || e.unit === item.unit));
  const outcome = (item: (typeof proposals)[number]): AdoptOutcome =>
    ({ proposal: item.file, stage: item.stage, ...(item.unit ? { unit: item.unit } : {}), proposedAt: item.proposedAt });
  for (const item of [...proposals].sort((a, b) => Date.parse(a.proposedAt) - Date.parse(b.proposedAt))) {
    if (adoptedIds.has(item.proposal.changeSet?.id)) {
      await move(item.file, "adopted"); // 採択済みで移し損ねたもの
      continue;
    }
    const carrier = item.proposal.adoptedWith && latest.get(slot(item.proposal.adoptedWith));
    if (latest.get(slot(item.stage, item.unit)) !== item && !item.proposal.adoptedWith) {
      // 新しい提案に置き換えられる前に、ゲートで差し戻されていたなら rejected/ に移す（差し戻した事実を残す）
      const newer = latest.get(slot(item.stage, item.unit))!;
      const rejectedAt = gatesOf(item).find((e) => e.event === "GATE_REJECTED"
        && seconds(e.timestamp) > seconds(item.proposedAt) && seconds(e.timestamp) <= seconds(newer.proposedAt));
      if (rejectedAt) {
        await move(item.file, "rejected");
        result.rejected.push({ ...outcome(item), supersededBy: newer.file });
        continue;
      }
    }
    if (latest.get(slot(item.stage, item.unit)) !== item || (carrier && Date.parse(carrier.proposedAt) > Date.parse(item.proposedAt))) {
      await move(item.file, "superseded");
      result.superseded.push(outcome(item));
      continue;
    }
    if (item.proposal.adoptedWith) {
      result.pending.push(outcome(item)); // 取り込む側のステージの提案を待つ
      continue;
    }
    const gate = gateEvents
      // 単位のあるゲートは同じ単位の提案だけを、単位のないゲートはステージのすべての単位を承認・差し戻しする
      .filter((e) => e.stages.includes(item.stage) && (!e.unit || e.unit === item.unit) && seconds(e.timestamp) > seconds(item.proposedAt))
      .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))[0];
    if (!gate) {
      result.pending.push(outcome(item));
      const approvedBefore = gatesOf(item)
        .filter((e) => e.event === "GATE_APPROVED" && seconds(e.timestamp) < seconds(item.proposedAt))
        .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))[0];
      if (approvedBefore) {
        result.needs_reapproval.push({
          stage: item.stage, ...(item.unit ? { unit: item.unit } : {}), reason: "proposed_after_approval", approvedAt: approvedBefore.timestamp,
        });
      }
    } else if (gate.event === "GATE_REJECTED") {
      await move(item.file, "rejected");
      result.rejected.push(outcome(item));
      const approvedLater = gatesOf(item)
        .filter((e) => e.event === "GATE_APPROVED" && seconds(e.timestamp) > seconds(gate.timestamp))
        .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))[0];
      if (approvedLater) {
        result.needs_reapproval.push({
          stage: item.stage, ...(item.unit ? { unit: item.unit } : {}), reason: "approved_without_proposal", approvedAt: approvedLater.timestamp,
        });
      }
    } else {
      try {
        const done = await adopt(ledger, join(root, item.file), {
          approver: manifest.actors.human, approvedAt: new Date(gate.timestamp).toISOString(), rebase: true,
        });
        await move(item.file, "adopted");
        result.adopted.push({
          ...outcome(item), revision: done.revision, approvedAt: gate.timestamp, ...(done.rebasedFrom ? { rebasedFrom: done.rebasedFrom } : {}),
        });
      } catch (error: any) {
        result.failed.push({ ...outcome(item), error: error?.code ?? String(error) });
      }
    }
  }
  return result;
}

/**
 * 採択しない提案を片付ける（#73）。承認の後に出されて needs_reapproval になった提案など、
 * 人が採択しないと決めたものを abandoned/ に移し、理由を横に残す。台帳は変えない。
 * 提案のフォルダの直下にある（まだ結果の決まっていない）提案だけを対象にする。
 */
export async function discardProposal(proposalsDir: string, proposalPath: string, reason: string, discardedAt = new Date().toISOString()) {
  const root = resolve(proposalsDir);
  const path = resolve(proposalPath);
  if (dirname(path) !== root) {
    throw new LedgerError("PROPOSAL_NOT_PENDING", `結果の決まっていない提案（${root} の直下）だけを片付けられます: ${path}`);
  }
  if (!reason.trim()) throw new LedgerError("REASON_REQUIRED", "片付ける理由（--reason）が必要です");
  const proposal = await readJson(path);
  if (proposal?.format !== PROPOSAL_FORMAT) throw new LedgerError("PROPOSAL_INVALID", `提案のファイルではありません: ${path}`);
  const file = basename(path);
  await mkdir(join(root, "abandoned"), { recursive: true });
  const note = { format: "koukemo.discard/0.1", proposal: file, stage: proposal.aidlc?.stage, unit: proposal.aidlc?.unit, discardedAt, reason };
  await writeJsonExclusive(join(root, "abandoned", file.replace(/\.json$/, ".discard.json")), note);
  await rename(path, join(root, "abandoned", file));
  return { discarded: join(root, "abandoned", file), ...note };
}

type SourceManifest = { stage: string; unit: string; version: number; writes: Array<{ path: string; repo?: string }> };

const sha256File = async (path: string) => `sha256:${createHash("sha256").update(await readFile(path)).digest("hex")}`;

async function filesUnder(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await filesUnder(path)));
    else if (entry.isFile()) out.push(path);
  }
  return out;
}

function gitHead(base: string): string | undefined {
  const run = Bun.spawnSync(["git", "-C", base, "rev-parse", "HEAD"]);
  return run.exitCode === 0 ? run.stdout.toString().trim() : undefined;
}

/**
 * code-generation の source-manifest.json から、実行と成果物の提案要求を作る（K3.1）。
 * ファイルの中身は写さず、プロジェクトからの相対パスと SHA-256 だけを残す。
 * Execution は単位の変更全体を表す Artifact を produces し、ファイルごとの Artifact はそれに derived_from する。
 */
export async function executionRequest(
  manifestPath: string,
  options: { base?: string; agent: string; outcome?: string; inputs?: string[]; intent?: string; executedAt?: string; maxFiles?: number },
): Promise<{ request: ProposalRequest; files: number; deleted: string[]; skipped: string[] }> {
  const base = resolve(options.base ?? projectDir());
  const manifest: SourceManifest = await readJson(manifestPath);
  if (manifest?.stage !== "code-generation" || typeof manifest.unit !== "string" || !manifest.unit || !Array.isArray(manifest.writes)) {
    throw new LedgerError("MANIFEST_INVALID", "source-manifest.json の stage・unit・writes を読めません。");
  }
  const deleted: string[] = [];
  const skipped: string[] = [];
  const files = new Map<string, string>();
  for (const write of manifest.writes) {
    if (write.repo) {
      skipped.push(`${write.repo}:${write.path}`); // 複数リポジトリの書き込みは、まだ扱わない
      continue;
    }
    const target = resolve(base, write.path);
    if (target !== base && !target.startsWith(`${base}/`)) throw new LedgerError("MANIFEST_INVALID", `プロジェクトの外のパスです: ${write.path}`);
    if (!(await exists(target))) {
      deleted.push(write.path);
      continue;
    }
    for (const file of (await stat(target)).isDirectory() ? await filesUnder(target) : [target]) {
      files.set(file.slice(base.length + 1), await sha256File(file));
    }
  }
  const max = options.maxFiles ?? 500;
  if (files.size > max) throw new LedgerError("MANIFEST_TOO_LARGE", `ファイルが ${files.size} 件あり、上限 ${max} を超えます（--max-files で変えられます）。`);
  const paths = [...files.keys()].sort();
  const changeDigest = `sha256:${createHash("sha256").update(paths.map((p) => `${p}\t${files.get(p)}\n`).join("")).digest("hex")}`;
  const head = gitHead(base);
  const relManifest = resolve(manifestPath).startsWith(`${base}/`) ? resolve(manifestPath).slice(base.length + 1) : manifestPath;
  const elements: ProposalRequest["elements"] = [
    {
      key: "E1", type: "core.execution",
      attributes: {
        actor: options.agent, executedAt: options.executedAt ?? now(), outcome: options.outcome ?? "succeeded",
        idempotencyKey: `code-generation:${manifest.unit}:${changeDigest}`,
        inputs: [...(options.inputs ?? []), relManifest],
      },
    },
    {
      key: "A0", type: "core.artifact",
      attributes: {
        artifactKind: "source-change", uri: relManifest, digest: changeDigest,
        ...(head ? { externalVersion: `git:${head}` } : {}),
      },
    },
    { relation: "produces", source: "E1", target: "A0" },
  ];
  paths.forEach((path, index) => {
    elements.push(
      { key: `A${index + 1}`, type: "core.artifact", attributes: { artifactKind: "source-file", uri: path, digest: files.get(path)! } },
      { relation: "derived_from", source: `A${index + 1}`, target: "A0" },
    );
  });
  return {
    request: {
      format: PROPOSAL_REQUEST_FORMAT,
      aidlc: { ...(options.intent ? { intent: options.intent } : {}), stage: "code-generation", unit: manifest.unit, workUnit: "K3.1" },
      elements,
    },
    files: paths.length, deleted, skipped,
  };
}

/**
 * 追跡の点検（K3.3）。台帳の採択済みの要素と、未採択の最新の提案（ステージと単位の組ごと）の要素を合わせて、
 * たどれないものを挙げる。見つけたものが採択済みだけで満たせるか、提案中の要素が要るかを区別する。
 * - 検証（Verification の against）のない判定基準
 * - 検証（Verification の evaluates）されていない単位の変更（artifactKind: source-change）
 * - 判定基準（has_criterion）のない Goal
 * - Goal へつながらない（derived_from）要求（artifactKind: requirement、K2.1）
 * - Goal を追わない（pursues）計画（K2.3）
 * - 対象（observes）のない観測（K4.1）
 */
export async function traceReport(ledger: string, proposalsDir: string) {
  const base = await packageReader.readGraphPackage(ledger);
  const approved = base.elements.filter((e: Element) => e.reviewState === "approved");
  const root = resolve(proposalsDir);
  const latest = new Map<string, any>();
  if (await exists(root)) {
    for (const file of (await readdir(root)).filter((f) => f.endsWith(".json")).sort()) {
      const proposal = await readJson(join(root, file));
      if (proposal?.format !== PROPOSAL_FORMAT || proposal.adoptedWith) continue;
      const key = `${proposal.aidlc?.stage}\u0000${proposal.aidlc?.unit ?? ""}`;
      if (!latest.has(key) || Date.parse(proposal.proposedAt) > Date.parse(latest.get(key).proposedAt)) latest.set(key, proposal);
    }
  }
  // 手で adopt した提案はファイルが残るので、台帳に既にある要素は提案の側から除く
  const inLedger = new Set(base.elements.map((e: Element) => e.id));
  const proposed: Element[] = [...latest.values()].flatMap((p) => p.candidateElements ?? []).filter((e: Element) => !inLedger.has(e.id));
  const label = (e: Element) => {
    const context = e.extensions?.[AIDLC_EXTENSION];
    const ref = context?.key ? `${context.stage}${context.unit ? `:${context.unit}` : ""}/${context.key}` : e.id;
    const text = (e.attributes as any)?.statement ?? (e.attributes as any)?.evaluationRule ?? (e.attributes as any)?.uri ?? (e.attributes as any)?.actions ?? (e.attributes as any)?.value ?? "";
    return { id: e.id, ref, text: String(text).slice(0, 120) };
  };
  // 関係の行き先・起点の集合。採択済みだけのものと、提案中を含むものを分ける
  // other を渡すと、反対の端がその型の要素である関係だけを数える
  const typeOf = new Map([...approved, ...proposed].map((e) => [e.id, e.type]));
  const ends = (elements: Element[], predicate: string, side: "source" | "target", other?: string) =>
    new Set(elements.filter((e) => e.kind === "relation" && (e.attributes as any)?.predicate === predicate
      && (!other || typeOf.get((e.attributes as any)[side === "source" ? "target" : "source"]) === other)).map((e) => (e.attributes as any)[side]));
  const check = (entities: Element[], predicate: string, side: "source" | "target", other?: string) => {
    const byApproved = ends(approved, predicate, side, other);
    const withProposed = ends([...approved, ...proposed], predicate, side, other);
    return {
      missing: entities.filter((e) => !withProposed.has(e.id)).map(label),
      onlyProposed: entities.filter((e) => !byApproved.has(e.id) && withProposed.has(e.id)).map(label),
    };
  };
  const entities = (type: string, filter: (e: Element) => boolean = () => true) =>
    [...approved, ...proposed].filter((e) => e.kind === "entity" && e.type === type && filter(e));
  const criteria = check(entities("core.criterion"), "against", "target");
  const changes = check(entities("core.artifact", (e) => (e.attributes as any)?.artifactKind === "source-change"), "evaluates", "target");
  const goals = check(entities("core.goal"), "has_criterion", "source");
  const requirements = check(entities("core.artifact", (e) => (e.attributes as any)?.artifactKind === "requirement"), "derived_from", "source", "core.goal");
  const plans = check(entities("core.plan"), "pursues", "source", "core.goal");
  const observations = check(entities("core.observation"), "observes", "source");
  const findings = [
    ...criteria.missing.map((e) => `判定基準 ${e.ref} に検証がありません: ${e.text}`),
    ...changes.missing.map((e) => `単位の変更 ${e.ref} を確かめた検証がありません: ${e.text}`),
    ...goals.missing.map((e) => `Goal ${e.ref} に判定基準がありません: ${e.text}`),
    ...requirements.missing.map((e) => `要求 ${e.ref} がどの Goal にもつながりません（理由は koukemo-requirement-goal-links を確かめる）: ${e.text}`),
    ...plans.missing.map((e) => `計画 ${e.ref} が追う Goal がありません: ${e.text}`),
    ...observations.missing.map((e) => `観測 ${e.ref} に対象（observes）がありません: ${e.text}`),
  ];
  return {
    pass: findings.length === 0, findings, findings_count: findings.length,
    criteria_without_verification: criteria.missing, artifacts_without_verification: changes.missing, goals_without_criteria: goals.missing,
    requirements_without_goal: requirements.missing, plans_without_goal: plans.missing, observations_without_subject: observations.missing,
    satisfied_only_by_proposals: [criteria, changes, goals, requirements, plans, observations].flatMap((c) => c.onlyProposed),
    counted: { approved: approved.length, proposed: proposed.length, proposals: latest.size },
  };
}

/**
 * 採択を待っている学びの振り返り（K4.2）の提案を示す（R4.3）。学びの提案は adoptedWith で次の intent の構想の
 * 提案に取り込まれて採択されるので、次の intent-capture がこれを読み、要求を extends で取り込み、種を質問にする。
 * 前の intent の監査記録は、選んでいる intent からは読めないため（ADR-0006）。
 */
export async function pendingLearnings(proposalsDir: string) {
  const root = resolve(proposalsDir);
  let latest: any;
  let file: string | undefined;
  if (await exists(root)) {
    for (const name of (await readdir(root)).filter((f) => f.endsWith(".json")).sort()) {
      const proposal = await readJson(join(root, name));
      if (proposal?.format !== PROPOSAL_FORMAT || proposal.aidlc?.stage !== LEARNING_STAGE) continue;
      if (!latest || Date.parse(proposal.proposedAt) > Date.parse(latest.proposedAt)) [latest, file] = [proposal, name];
    }
  }
  if (!latest) return { pending: false, learnings: [] };
  // 依頼は intent ごとのフォルダ（requests/<intent>/）に置く（#71）。古い置き方（requests/ の直下）も読む。
  // 返す request は、次の intent の依頼のフォルダ（requests/<次の intent>/）から extends で書ける相対パス
  const intent = latest.aidlc?.intent as string | undefined;
  const candidates = [
    ...(intent ? [{ path: join(root, "requests", intent, `${LEARNING_STAGE}.json`), ref: `../${intent}/${LEARNING_STAGE}.json` }] : []),
    { path: join(root, "requests", `${LEARNING_STAGE}.json`), ref: `../${LEARNING_STAGE}.json` },
  ];
  let requestRef: string | null = null;
  for (const candidate of candidates) {
    if (await exists(candidate.path)) {
      requestRef = candidate.ref;
      break;
    }
  }
  const learnings = (latest.candidateElements ?? [])
    .filter((e: Element) => e.kind === "entity" && e.type === "core.learning")
    .map((e: Element) => ({ key: e.extensions?.[AIDLC_EXTENSION]?.key, ...(e.attributes as any) }));
  return {
    pending: true, proposal: file, proposedAt: latest.proposedAt, intent: latest.aidlc?.intent,
    request: requestRef, learnings,
  };
}


/** 既定の場所。AI-DLC のコマンドとして動くときは AIDLC_PROJECT_DIR がプロジェクトの直下を指す。 */
export function projectDir(): string {
  return resolve(process.env.AIDLC_PROJECT_DIR ?? process.cwd());
}

export function defaultPaths(base = projectDir()) {
  const root = resolve(base, "koukemo");
  return { ledger: join(root, "ledger"), proposals: join(root, "proposals") };
}

/** 台帳がなければ作り、あれば検証する（K0.1）。 */
export async function ensureLedger(
  ledger: string,
  options: { humanName?: string; agentName?: string } = {},
) {
  const root = resolve(ledger);
  let created = false;
  if (!(await exists(join(root, LEDGER_MANIFEST)))) {
    if (await exists(root)) {
      throw new LedgerError("LEDGER_LOCATION_IN_USE", `台帳ではないものが既にあります: ${root}`);
    }
    await initLedger(root, { humanName: options.humanName ?? "project owner", agentName: options.agentName });
    created = true;
  }
  const manifest = await readManifest(root);
  const current = await status(root);
  if (!current.valid) {
    throw new LedgerError("LEDGER_INVALID", `台帳が Morivyx の検証に通りません: ${root}`, current);
  }
  const vendor = JSON.parse(await readFile(new URL("./koukemo-vendor/vendor.json", import.meta.url), "utf-8"));
  return {
    created, ledger: root,
    morivyx: { commit: vendor.morivyxCommit as string, schema: `${CORE_SCHEMA.schemaId}@${CORE_SCHEMA.version}`, schemaDigest: CORE_SCHEMA.digest },
    actors: manifest.actors, status: current,
  };
}

const USAGE = `usage: aidlc koukemo-ledger <command> [options]
  ensure  [--ledger <dir>] [--proposals <dir>] [--human-name <name>] [--agent-name <name>]
          台帳がなければ作り、あれば検証する
  init    [--ledger <dir>] --human-name <name> [--agent-name <name>]    空の台帳を作る
  propose <request.json> [--ledger <dir>] [--proposals <dir>]           提案を作る（台帳は変えない）
  adopt   <proposal.json> [--ledger <dir>] [--approver <actor-id>]      承認した提案を採択する
  status  [--ledger <dir>]                                              台帳の状態
  list    [--ledger <dir>] [--type <type>]                              台帳の要素（関係を除く）の一覧
  trace   [--ledger <dir>] [--proposals <dir>]                          追跡の点検（検証のない判定基準など）
  seeds   [--proposals <dir>]                                           採択を待っている学び（次の intent の種）
  disclosure [--set public|private]                                     公開範囲（K0.2）を示す・決める
  disclosure-check [--include <file>]                                   公開前の点検（K3.4）。public のときだけ点検する（--include で外のテキストも読む）
  adopt-approved [--ledger <dir>] [--proposals <dir>]                   承認されたステージの提案だけを採択する
  discard <proposal.json> --reason <text> [--proposals <dir>]          採択しない提案を abandoned/ に移して理由を残す
  record-execution --manifest <source-manifest.json> [--outcome <o>] [--inputs <a,b>] [--intent <name>] [--max-files <n>]
          code-generation の単位の実行と成果物を提案する（要求は proposals/requests/code-generation-<unit>.json）
  paths                                                                 既定の場所
既定の場所: <project>/koukemo/ledger と <project>/koukemo/proposals（<project> は AIDLC_PROJECT_DIR か現在のフォルダ）
相対パスは <project> から解決する`;

export async function main(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;
  const flags = new Map<string, string>();
  const positional: string[] = [];
  for (let index = 0; index < rest.length; index++) {
    const arg = rest[index];
    if (arg.startsWith("--")) {
      const value = rest[index + 1];
      if (value === undefined || value.startsWith("--")) {
        console.error(`${arg} に値が必要です\n${USAGE}`);
        return 2;
      }
      flags.set(arg.slice(2), value);
      index++;
    } else {
      positional.push(arg);
    }
  }
  // 相対パスはプロジェクトの直下から解決する（aidlc から呼ばれたときの作業フォルダに依らない）
  const fromProject = (path: string) => resolve(projectDir(), path);
  for (const [name, value] of flags) if (["ledger", "proposals"].includes(name)) flags.set(name, fromProject(value));
  for (let index = 0; index < positional.length; index++) positional[index] = fromProject(positional[index]);
  const defaults = defaultPaths();
  const ledger = flags.get("ledger") ?? defaults.ledger;
  let result: unknown;
  if (command === "ensure" && positional.length === 0) {
    const ensured = await ensureLedger(ledger, { humanName: flags.get("human-name"), agentName: flags.get("agent-name") });
    result = { ...ensured, proposals: resolve(flags.get("proposals") ?? defaults.proposals) };
  } else if (command === "init" && positional.length === 0 && flags.get("human-name")) {
    result = await initLedger(ledger, { humanName: flags.get("human-name")!, agentName: flags.get("agent-name") });
  } else if (command === "propose" && positional.length === 1) {
    const { path, proposal } = await propose(ledger, await readJson(positional[0]), flags.get("proposals") ?? defaults.proposals, {
      baseDir: dirname(positional[0]),
    });
    result = { path, id: proposal.id, baseRevision: proposal.baseRevision, operations: proposal.changeSet.operations.length };
  } else if (command === "adopt" && positional.length === 1) {
    result = await adopt(ledger, positional[0], { approver: flags.get("approver") });
  } else if (command === "status" && positional.length === 0) {
    result = await status(ledger);
  } else if (command === "record-execution" && positional.length === 0 && flags.get("manifest")) {
    const manifest = await readManifest(ledger);
    const proposalsDir = flags.get("proposals") ?? defaults.proposals;
    const built = await executionRequest(fromProject(flags.get("manifest")!), {
      agent: manifest.actors.agent, outcome: flags.get("outcome"), intent: flags.get("intent"),
      inputs: flags.get("inputs")?.split(",").map((s) => s.trim()).filter(Boolean),
      maxFiles: flags.get("max-files") ? Number(flags.get("max-files")) : undefined,
    });
    // 依頼は intent ごとのフォルダに置く（#71）。--intent が無ければ requests/ の直下
    const requestPath = join(proposalsDir, "requests", ...(built.request.aidlc.intent ? [built.request.aidlc.intent] : []), `code-generation-${built.request.aidlc.unit}.json`);
    await mkdir(dirname(requestPath), { recursive: true });
    await writeFile(requestPath, `${JSON.stringify(built.request, null, 2)}\n`);
    const { path, proposal } = await propose(ledger, built.request, proposalsDir);
    result = {
      request: requestPath, proposal: path, unit: built.request.aidlc.unit, files: built.files, deleted: built.deleted, skipped: built.skipped,
      changeDigest: (proposal.candidateElements.find((e: Element) => e.type === "core.artifact")?.attributes as any)?.digest,
    };
  } else if (command === "adopt-approved" && positional.length === 0) {
    result = await adoptApproved(ledger, flags.get("proposals") ?? defaults.proposals, readGateEvents());
  } else if (command === "discard" && positional.length === 1 && flags.has("reason")) {
    result = await discardProposal(flags.get("proposals") ?? defaults.proposals, positional[0], flags.get("reason")!);
  } else if (command === "trace" && positional.length === 0) {
    result = await traceReport(ledger, flags.get("proposals") ?? defaults.proposals);
  } else if (command === "disclosure" && positional.length === 0) {
    result = flags.has("set") ? await setVisibility(projectDir(), flags.get("set")!) : await disclosureStatus(projectDir());
  } else if (command === "disclosure-check" && positional.length === 0) {
    result = await disclosureCheck(projectDir(), { include: flags.has("include") ? [resolve(flags.get("include")!)] : [] });
  } else if (command === "seeds" && positional.length === 0) {
    result = await pendingLearnings(flags.get("proposals") ?? defaults.proposals);
  } else if (command === "list" && positional.length === 0) {
    result = await list(ledger, { type: flags.get("type") });
  } else if (command === "paths" && positional.length === 0) {
    result = { ledger, proposals: flags.get("proposals") ?? defaults.proposals };
  } else {
    console.error(USAGE);
    return 2;
  }
  console.log(JSON.stringify(result, null, 2));
  return 0;
}

if (import.meta.main) {
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (error) => {
      console.error(JSON.stringify({ error: error?.code ?? "ERROR", message: error?.message, detail: error?.detail }, null, 2));
      process.exit(1);
    },
  );
}
