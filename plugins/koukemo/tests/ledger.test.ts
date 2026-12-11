// koukemo-ledger.ts の試験。aidlc 内蔵の Bun で実行する:
//   BUN_BE_BUN=1 aidlc test plugins/koukemo/tests
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { cp, mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import {
  AIDLC_EXTENSION, LedgerError, PROPOSAL_REQUEST_FORMAT, adopt, adoptApproved, defaultPaths, discardProposal, ensureLedger, executionRequest, initLedger, list, pendingLearnings, propose, status, traceReport,
  type GateEvent,
  type ProposalRequest,
} from "../tools/koukemo-ledger.ts";
import * as kernel from "../tools/koukemo-vendor/morivyx-kernel.js";

const readGraph = (dir: string) => (kernel as any).packageReader.readGraphPackage(dir);

let work: string;
let ledger: string;
let proposals: string;

const request = (): ProposalRequest => ({
  format: PROPOSAL_REQUEST_FORMAT,
  aidlc: { intent: "sample-intent", stage: "intent-capture", workUnit: "K1.1" },
  elements: [
    { key: "goal", type: "core.goal", attributes: { statement: "利用者が作業記録を検索できる", beneficiaries: ["利用者"], scope: "個人の作業記録" } },
    { key: "intent", type: "core.intent", attributes: { motivation: "過去の判断を見返したい", priority: "high" } },
    { relation: "interprets", source: "intent", target: "goal" },
  ],
});

/** 台帳フォルダの中身（パスと内容）を比較用に読む */
async function snapshot(directory: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const entry of await readdir(directory, { recursive: true, withFileTypes: true })) {
    if (entry.isFile()) {
      const path = join(entry.parentPath, entry.name);
      out[path.slice(directory.length)] = await readFile(path, "utf8");
    }
  }
  return out;
}

async function expectLedgerError(promise: Promise<unknown>, code: string) {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(LedgerError);
    expect((error as LedgerError).code).toBe(code);
    return;
  }
  throw new Error(`${code} で失敗するはずでした`);
}

beforeEach(async () => {
  work = await mkdtemp(join(tmpdir(), "koukemo-ledger-test-"));
  ledger = join(work, "ledger");
  proposals = join(work, "proposals");
});

afterEach(async () => {
  await rm(work, { recursive: true, force: true });
});

describe("init", () => {
  test("空の台帳と、人と AI の Actor を作り、検証に通る", async () => {
    const result = await initLedger(ledger, { humanName: "owner" });
    const current = await status(ledger);
    expect(current.valid).toBe(true);
    expect(current.revision).toBe(result.revision);
    expect(current.elements).toEqual({ "core.actor": 2 });
    expect(result.actors.human).not.toBe(result.actors.agent);
  });

  test("既存の場所には作らない", async () => {
    await initLedger(ledger, { humanName: "owner" });
    await expectLedgerError(initLedger(ledger, { humanName: "owner" }), "LEDGER_EXISTS");
  });
});

describe("propose", () => {
  test("提案しても台帳は変わらず、提案は Morivyx の検証を通っている", async () => {
    await initLedger(ledger, { humanName: "owner" });
    const before = await snapshot(ledger);
    const { proposal } = await propose(ledger, request(), proposals);
    expect(await snapshot(ledger)).toEqual(before);
    expect(proposal.changeSet.operations).toHaveLength(3);
    expect(proposal.review.semanticDiffDigest).toMatch(/^sha256:/);
    for (const element of proposal.candidateElements) {
      expect(element.reviewState).toBe("proposed");
      expect(element.extensions[AIDLC_EXTENSION]).toMatchObject(request().aidlc);
    }
  });

  test("Schema に合わない要求は提案にならない", async () => {
    await initLedger(ledger, { humanName: "owner" });
    const bad = request();
    bad.elements[2] = { relation: "interprets", source: "goal", target: "intent" }; // 向きが逆
    await expectLedgerError(propose(ledger, bad, proposals), "PROPOSAL_INVALID");
    expect(await readdir(proposals).catch(() => [])).toHaveLength(0);
  });

  test("存在しない参照は拒否する", async () => {
    await initLedger(ledger, { humanName: "owner" });
    const bad = request();
    bad.elements[2] = { relation: "interprets", source: "intent", target: "missing" };
    await expectLedgerError(propose(ledger, bad, proposals), "REQUEST_INVALID");
  });
});

describe("adopt", () => {
  test("承認した提案だけが approved として入り、要素ごとに承認者の Approval がある", async () => {
    const { actors } = await initLedger(ledger, { humanName: "owner" });
    const { path, proposal } = await propose(ledger, request(), proposals);
    const result = await adopt(ledger, path);
    const current = await status(ledger);
    expect(current.valid).toBe(true);
    expect(current.revision).toBe(result.revision);
    expect(current.elements).toEqual({ "core.actor": 2, "core.goal": 1, "core.intent": 1, "core.interprets": 1 });
    expect(current.approvals).toBe(3);
    expect(current.changeSets).toBe(1);

    const approvalsDir = join(ledger, ".morivyx", "approvals");
    const approvals = await Promise.all((await readdir(approvalsDir)).map((f) => readFile(join(approvalsDir, f), "utf8")));
    for (const text of approvals) {
      expect(text).toContain(`actor: "${actors.human}"`);
      expect(text).toContain('operation: "approve"');
    }
    const ids = new Set(proposal.candidateElements.map((e: any) => e.id));
    expect(ids.size).toBe(3);
    // 作業用の一時フォルダが残っていない
    expect((await readdir(work)).sort()).toEqual(["ledger", "proposals"]);
  });

  test("採択しなかった提案は台帳に入らない", async () => {
    await initLedger(ledger, { humanName: "owner" });
    const before = await snapshot(ledger);
    await propose(ledger, request(), proposals); // 承認されなかった提案
    const current = await status(ledger);
    expect(await snapshot(ledger)).toEqual(before);
    expect(current.elements).toEqual({ "core.actor": 2 });
    expect(current.approvals).toBe(0);
  });

  test("提案後に台帳が進んでいたら拒否し、台帳を変えない", async () => {
    await initLedger(ledger, { humanName: "owner" });
    const first = await propose(ledger, request(), proposals);
    const second = await propose(ledger, request(), proposals);
    await adopt(ledger, first.path);
    const afterFirst = await snapshot(ledger);
    await expectLedgerError(adopt(ledger, second.path), "PROPOSAL_STALE");
    await expectLedgerError(adopt(ledger, first.path), "PROPOSAL_STALE");
    expect(await snapshot(ledger)).toEqual(afterFirst);
  });

  test("検証後に書き換えられた提案は採択せず、台帳を変えない", async () => {
    await initLedger(ledger, { humanName: "owner" });
    const { path } = await propose(ledger, request(), proposals);
    const original = JSON.parse(await readFile(path, "utf8"));
    const cases: Array<[string, (p: any) => void]> = [
      ["属性", (p) => { p.candidateElements[0].attributes.statement = "別の目標"; }],
      ["関係の向き", (p) => {
        const relation = p.candidateElements[2].attributes;
        [relation.source, relation.target] = [relation.target, relation.source];
      }],
      ["要素の削除", (p) => { p.candidateElements.pop(); }],
      ["ChangeSet", (p) => { p.changeSet.recordedAt = "2000-01-01T00:00:00Z"; }],
    ];
    const before = await snapshot(ledger);
    for (const [name, tamper] of cases) {
      const copy = structuredClone(original);
      tamper(copy);
      const tamperedPath = join(work, `tampered-${name}.json`);
      await Bun.write(tamperedPath, JSON.stringify(copy));
      await expectLedgerError(adopt(ledger, tamperedPath), "PROPOSAL_TAMPERED");
    }
    expect(await snapshot(ledger)).toEqual(before);
    expect((await readdir(work)).filter((name) => name.startsWith("."))).toEqual([]);
  });

  test("採択の途中で Morivyx の検証に失敗したら、台帳を変えず一時領域も残さない", async () => {
    const { actors } = await initLedger(ledger, { humanName: "owner" });
    const { path } = await propose(ledger, request(), proposals);
    const before = await snapshot(ledger);
    // 承認者に、台帳にない Actor の形式違いの ID を渡して Approval の記録を失敗させる
    await expectLedgerError(adopt(ledger, path, { approver: "not-a-stable-id" }), "ADOPT_FAILED");
    expect(await snapshot(ledger)).toEqual(before);
    expect((await readdir(work)).sort()).toEqual(["ledger", "proposals"]);
    expect(actors.human).toMatch(/^urn:uuid:/);
  });

  test("続けて提案と採択を重ねられる", async () => {
    await initLedger(ledger, { humanName: "owner" });
    await adopt(ledger, (await propose(ledger, request(), proposals)).path);
    await adopt(ledger, (await propose(ledger, request(), proposals)).path);
    const current = await status(ledger);
    expect(current.valid).toBe(true);
    expect(current.elements["core.goal"]).toBe(2);
    expect(current.changeSets).toBe(2);
    expect(current.approvals).toBe(6);
  });
});

describe("ensure", () => {
  test("なければ作り、あれば作り直さずに検証だけする", async () => {
    const first = await ensureLedger(ledger);
    expect(first.created).toBe(true);
    expect(first.status.valid).toBe(true);
    expect(first.morivyx.schema).toBe("morivyx.core@0.2");
    expect(first.morivyx.commit).toMatch(/^[0-9a-f]{40}$/);
    const before = await snapshot(ledger);
    const second = await ensureLedger(ledger);
    expect(second.created).toBe(false);
    expect(second.actors).toEqual(first.actors);
    expect(await snapshot(ledger)).toEqual(before);
  });

  test("台帳ではないものがある場所には作らない", async () => {
    await Bun.write(join(ledger, "something.txt"), "x");
    await expectLedgerError(ensureLedger(ledger), "LEDGER_LOCATION_IN_USE");
  });

  test("既定の場所はプロジェクト直下の koukemo/", () => {
    expect(defaultPaths("/p")).toEqual({ ledger: "/p/koukemo/ledger", proposals: "/p/koukemo/proposals" });
  });
});

test("CLI からも同じ操作ができ、既定の場所は AIDLC_PROJECT_DIR に従う", async () => {
  const exe = process.execPath;
  const tool = join(import.meta.dir, "..", "tools", "koukemo-ledger.ts");
  const env = { ...process.env, BUN_BE_BUN: "1", AIDLC_PROJECT_DIR: work };
  // 作業フォルダはプロジェクトの外。相対パスはプロジェクトの直下から解決される
  const run = (...args: string[]) => Bun.spawnSync([exe, "--no-install", tool, ...args], { env, cwd: tmpdir() });
  const defaults = defaultPaths(work);
  const ensured = JSON.parse(run("ensure").stdout.toString());
  expect(ensured).toMatchObject({ created: true, ledger: defaults.ledger, proposals: defaults.proposals });
  expect(JSON.parse(run("ensure").stdout.toString()).created).toBe(false);
  const requestPath = join(work, "request.json");
  await Bun.write(requestPath, JSON.stringify(request()));
  const proposed = run("propose", "request.json");
  expect(proposed.exitCode).toBe(0);
  const proposalPath = JSON.parse(proposed.stdout.toString()).path;
  expect(proposalPath.startsWith(defaults.proposals)).toBe(true);
  expect(run("adopt", proposalPath).exitCode).toBe(0);
  const shown = JSON.parse(run("status").stdout.toString());
  expect(shown.valid).toBe(true);
  expect(shown.approvals).toBe(3);
  expect(JSON.parse(run("status", "--ledger", defaults.ledger).stdout.toString()).revision).toBe(shown.revision);
  expect(run("unknown").exitCode).toBe(2);
  expect(run("status", "--ledger").exitCode).toBe(2);
  const failed = run("adopt", proposalPath);
  expect(failed.exitCode).toBe(1);
  expect(JSON.parse(failed.stderr.toString()).error).toBe("PROPOSAL_STALE");
});

test("関係の述語は core. を付けても付けなくてもよい", async () => {
  await initLedger(ledger, { humanName: "tester" });
  const req = request();
  req.elements[2] = { relation: "core.interprets", source: "intent", target: "goal" };
  const { proposal } = await propose(ledger, req, proposals);
  const relation = proposal.candidateElements.find((element: any) => element.kind === "relation");
  expect(relation.type).toBe("core.interprets");
  expect(relation.attributes.predicate).toBe("interprets");
});

test("list は採択した要素を型で絞って返し、関係は含めない", async () => {
  await initLedger(ledger, { humanName: "tester" });
  expect((await list(ledger)).map((e: any) => e.type)).toEqual(["core.actor", "core.actor"]);
  const { path } = await propose(ledger, request(), proposals);
  expect(await list(ledger, { type: "core.goal" })).toEqual([]); // 提案だけでは台帳は変わらない
  await adopt(ledger, path);
  const goals = await list(ledger, { type: "core.goal" });
  expect(goals).toHaveLength(1);
  expect(goals[0]).toMatchObject({ reviewState: "approved", aidlc: { stage: request().aidlc.stage } });
  expect(goals[0].id).toMatch(/^urn:uuid:/);
  expect((await list(ledger)).some((e: any) => e.type.startsWith("core.interprets"))).toBe(false);
});

describe("adopt-approved（承認ゲートと採択）", () => {
  const at = (s: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, s)).toISOString();
  const gate = (event: GateEvent["event"], s: number, stages: string[]): GateEvent => ({ event, timestamp: at(s).replace(/\.\d+Z$/, "Z"), stages });
  const stageRequest = (stage: string): ProposalRequest => ({ ...request(), aidlc: { ...request().aidlc, stage } });
  const goals = async () => (await list(ledger, { type: "core.goal" })).length;

  beforeEach(async () => {
    await initLedger(ledger, { humanName: "tester" });
  });

  test("ゲートの結果がない提案・承認より後（同じ秒を含む）の提案は採択しない", async () => {
    await propose(ledger, stageRequest("intent-capture"), proposals, { recordedAt: at(10) });
    const before = await snapshot(ledger);
    const result = await adoptApproved(ledger, proposals, [gate("GATE_APPROVED", 5, ["intent-capture"]), gate("GATE_APPROVED", 10, ["intent-capture"])]);
    expect(result.pending).toHaveLength(1);
    expect(result.adopted).toHaveLength(0);
    expect(await snapshot(ledger)).toEqual(before);
    // 承認の後に出した提案は、もう一度ゲートで承認されるまで採択されないと知らせる
    expect(result.needs_reapproval).toEqual([{ stage: "intent-capture", reason: "proposed_after_approval", approvedAt: at(5).replace(/\.\d+Z$/, "Z") }]);
  });

  test("ゲートの結果がまだない提案だけなら、needs_reapproval は空", async () => {
    await propose(ledger, stageRequest("intent-capture"), proposals, { recordedAt: at(10) });
    const result = await adoptApproved(ledger, proposals, []);
    expect(result.pending).toHaveLength(1);
    expect(result.needs_reapproval).toEqual([]);
  });

  test("提案の後に承認されたら採択し、承認者は人、時刻は承認の時刻", async () => {
    const { path } = await propose(ledger, stageRequest("intent-capture"), proposals, { recordedAt: at(10) });
    const result = await adoptApproved(ledger, proposals, [gate("GATE_APPROVED", 20, ["intent-capture"])]);
    expect(result.adopted).toHaveLength(1);
    expect(await goals()).toBe(1);
    expect(await Bun.file(path).exists()).toBe(false);
    expect(await Bun.file(join(proposals, "adopted", basename(path))).exists()).toBe(true);
    const contents = await readGraph(ledger);
    const manifest = JSON.parse(await readFile(join(ledger, "koukemo-ledger.json"), "utf8"));
    expect(contents.approvals.length > 0 && contents.approvals.every((a: any) => a.actor === manifest.actors.human && Date.parse(a.approvedAt) === Date.parse(at(20)))).toBe(true);
    // 2回目は何もしない
    const again = await adoptApproved(ledger, proposals, [gate("GATE_APPROVED", 20, ["intent-capture"])]);
    expect([again.adopted, again.pending, again.rejected, again.superseded, again.failed].flat()).toHaveLength(0);
  });

  test("提案の後に差し戻されたら、後で承認されても採択しない", async () => {
    const { path } = await propose(ledger, stageRequest("intent-capture"), proposals, { recordedAt: at(10) });
    const before = await snapshot(ledger);
    const result = await adoptApproved(ledger, proposals, [
      gate("GATE_REJECTED", 20, ["intent-capture"]), gate("GATE_APPROVED", 30, ["intent-capture"]),
    ]);
    expect(result.rejected).toHaveLength(1);
    expect(result.adopted).toHaveLength(0);
    expect(await snapshot(ledger)).toEqual(before);
    expect(await Bun.file(join(proposals, "rejected", basename(path))).exists()).toBe(true);
    // 直したあと提案し直さずに承認したので、直した内容は台帳に入らないと知らせる
    expect(result.needs_reapproval).toEqual([{ stage: "intent-capture", reason: "approved_without_proposal", approvedAt: at(30).replace(/\.\d+Z$/, "Z") }]);
  });

  test("差し戻しの後に提案し直してから承認すれば、直した提案を採択し、知らせない", async () => {
    const old = await propose(ledger, stageRequest("intent-capture"), proposals, { recordedAt: at(10) });
    const fresh = await propose(ledger, stageRequest("intent-capture"), proposals, { recordedAt: at(25) });
    const result = await adoptApproved(ledger, proposals, [
      gate("GATE_REJECTED", 20, ["intent-capture"]), gate("GATE_APPROVED", 30, ["intent-capture"]),
    ]);
    // 差し戻された古い提案は、置き換えられていても rejected/ に移し、差し戻した事実を残す
    expect(result.superseded).toHaveLength(0);
    expect(result.rejected).toEqual([expect.objectContaining({ proposal: basename(old.path), supersededBy: basename(fresh.path) })]);
    expect(await Bun.file(join(proposals, "rejected", basename(old.path))).exists()).toBe(true);
    expect(result.adopted).toHaveLength(1);
    expect(result.needs_reapproval).toEqual([]);
  });

  test("差し戻しの前に置き換えられた提案は superseded/ のまま", async () => {
    const old = await propose(ledger, stageRequest("intent-capture"), proposals, { recordedAt: at(10) });
    await propose(ledger, stageRequest("intent-capture"), proposals, { recordedAt: at(15) });
    const result = await adoptApproved(ledger, proposals, [gate("GATE_REJECTED", 20, ["intent-capture"])]);
    expect(result.superseded.map((o) => o.proposal)).toEqual([basename(old.path)]);
    expect(result.rejected).toHaveLength(1); // 新しい提案のほうが差し戻された
  });

  test("同じステージの古い提案は採択せず、最新の提案だけを採択する", async () => {
    const old = await propose(ledger, stageRequest("intent-capture"), proposals, { recordedAt: at(10) });
    const fresh = await propose(ledger, stageRequest("intent-capture"), proposals, { recordedAt: at(15) });
    const result = await adoptApproved(ledger, proposals, [gate("GATE_APPROVED", 20, ["intent-capture"])]);
    expect(result.superseded.map((o) => o.proposal)).toEqual([basename(old.path)]);
    expect(result.adopted.map((o) => o.proposal)).toEqual([basename(fresh.path)]);
    expect(await goals()).toBe(1);
  });

  test("ほかのステージの承認では採択せず、まとめて承認したゲート（Gate Stages）では採択する", async () => {
    await propose(ledger, stageRequest("intent-capture"), proposals, { recordedAt: at(10) });
    const other = await adoptApproved(ledger, proposals, [gate("GATE_APPROVED", 20, ["scope-definition"])]);
    expect(other.adopted).toHaveLength(0);
    const together = await adoptApproved(ledger, proposals, [gate("GATE_APPROVED", 20, ["scope-definition", "intent-capture"])]);
    expect(together.adopted).toHaveLength(1);
  });

  test("adoptedWith の提案は、自分のゲートが承認されても単独では採択しない", async () => {
    await propose(ledger, { ...stageRequest("intent-capture"), adoptedWith: "approval-handoff" }, proposals, { recordedAt: at(10) });
    const before = await snapshot(ledger);
    const result = await adoptApproved(ledger, proposals, [gate("GATE_APPROVED", 20, ["intent-capture"])]);
    expect(result.pending).toHaveLength(1);
    expect(await snapshot(ledger)).toEqual(before);
  });

  test("構想フェーズを通すと、まとめた提案だけが採択され、Goal は二重にならない", async () => {
    const requests = join(work, "requests");
    const ic = { ...stageRequest("intent-capture"), adoptedWith: "approval-handoff" };
    const sd: ProposalRequest = {
      format: PROPOSAL_REQUEST_FORMAT, aidlc: { stage: "scope-definition", workUnit: "K1.2" }, adoptedWith: "approval-handoff",
      extends: ["intent-capture.json"],
      elements: [
        { key: "C1", type: "core.criterion", attributes: { evaluationRule: "r", method: "m", necessity: "required" } },
        { relation: "has_criterion", source: "goal", target: "C1" },
      ],
    };
    const ah: ProposalRequest = {
      format: PROPOSAL_REQUEST_FORMAT, aidlc: { stage: "approval-handoff", workUnit: "K1.3" }, extends: ["scope-definition.json"],
      elements: [
        { key: "D1", type: "core.decision", attributes: { question: "q", rationale: "r", consequences: "c" } },
        { key: "O1", type: "core.option", attributes: { description: "go" } },
        { relation: "selects", source: "D1", target: "O1" },
        { relation: "addresses", source: "D1", target: "goal" },
      ],
    };
    await Bun.write(join(requests, "intent-capture.json"), JSON.stringify(ic));
    await Bun.write(join(requests, "scope-definition.json"), JSON.stringify(sd));
    await propose(ledger, ic, proposals, { recordedAt: at(10), baseDir: requests });
    // 再開時などに途中で呼ばれても、構想の提案は採択されない
    const midway = await adoptApproved(ledger, proposals, [gate("GATE_APPROVED", 20, ["intent-capture"])]);
    expect(midway.adopted).toHaveLength(0);
    await propose(ledger, sd, proposals, { recordedAt: at(30), baseDir: requests });
    await propose(ledger, ah, proposals, { recordedAt: at(50), baseDir: requests });
    const result = await adoptApproved(ledger, proposals, [
      gate("GATE_APPROVED", 20, ["intent-capture"]), gate("GATE_APPROVED", 40, ["scope-definition"]), gate("GATE_APPROVED", 60, ["approval-handoff"]),
    ]);
    expect(result.adopted.map((o) => o.stage)).toEqual(["approval-handoff"]);
    expect(result.superseded.map((o) => o.stage).sort()).toEqual(["intent-capture", "scope-definition"]);
    expect(await goals()).toBe(1);
    expect((await list(ledger, { type: "core.criterion" })).length).toBe(1);
    expect((await list(ledger, { type: "core.decision" })).length).toBe(1);
  });

  test("同じ版を基にした承認済みの提案は、基にする版を付け替えて順に採択する", async () => {
    await propose(ledger, stageRequest("intent-capture"), proposals, { recordedAt: at(10) });
    await propose(ledger, stageRequest("koukemo-decision-capture"), proposals, { recordedAt: at(11) });
    const result = await adoptApproved(ledger, proposals, [
      gate("GATE_APPROVED", 20, ["intent-capture"]), gate("GATE_APPROVED", 21, ["koukemo-decision-capture"]),
    ]);
    expect(result.adopted.map((o) => o.stage)).toEqual(["intent-capture", "koukemo-decision-capture"]);
    expect(result.adopted[0].rebasedFrom).toBeUndefined();
    expect(result.adopted[1].rebasedFrom).toBeDefined();
    expect(result.failed).toHaveLength(0);
    expect(await goals()).toBe(2);
    expect((await status(ledger)).valid).toBe(true);
  });

  test("手での adopt は付け替えず、古い提案を PROPOSAL_STALE にする", async () => {
    const first = await propose(ledger, stageRequest("intent-capture"), proposals, { recordedAt: at(10) });
    const second = await propose(ledger, stageRequest("scope-definition"), proposals, { recordedAt: at(11) });
    await adopt(ledger, first.path);
    await expectLedgerError(adopt(ledger, second.path), "PROPOSAL_STALE");
  });
});

describe("record-execution（K3.1）", () => {
  const writeProject = async () => {
    const project = join(work, "project");
    await Bun.write(join(project, "src", "a.ts"), "export const a = 1;\n");
    await Bun.write(join(project, "src", "gen", "b.ts"), "export const b = 2;\n");
    await Bun.write(join(project, "src", "gen", "c.ts"), "export const c = 3;\n");
    const manifest = join(project, "rec", "source-manifest.json");
    await Bun.write(manifest, JSON.stringify({
      stage: "code-generation", unit: "u1-core", version: 1,
      writes: [{ path: "src/a.ts" }, { path: "src/gen/" }, { path: "src/removed.ts" }, { repo: "other", path: "x.ts" }],
    }));
    return { project, manifest };
  };

  test("ファイルごとの検査値を残し、中身は写さず、提案・採択できる", async () => {
    await initLedger(ledger, { humanName: "tester" });
    const { project, manifest } = await writeProject();
    const actors = JSON.parse(await readFile(join(ledger, "koukemo-ledger.json"), "utf8")).actors;
    const built = await executionRequest(manifest, { base: project, agent: actors.agent, inputs: ["rec/plan.md"] });
    expect(built.files).toBe(3);
    expect(built.deleted).toEqual(["src/removed.ts"]);
    expect(built.skipped).toEqual(["other:x.ts"]);
    expect(built.request.aidlc).toMatchObject({ stage: "code-generation", unit: "u1-core", workUnit: "K3.1" });
    const text = JSON.stringify(built.request);
    expect(text.includes("export const")).toBe(false);
    const files = built.request.elements.filter((e: any) => e.attributes?.artifactKind === "source-file").map((e: any) => e.attributes.uri);
    expect(files).toEqual(["src/a.ts", "src/gen/b.ts", "src/gen/c.ts"]);
    const execution: any = built.request.elements.find((e: any) => e.type === "core.execution");
    expect(execution.attributes).toMatchObject({ actor: actors.agent, outcome: "succeeded", inputs: ["rec/plan.md", "rec/source-manifest.json"] });
    const { path } = await propose(ledger, built.request, proposals);
    await adopt(ledger, path);
    expect((await list(ledger, { type: "core.artifact" })).length).toBe(4);
    // 同じ中身なら検査値も同じ（版の固定）
    const again = await executionRequest(manifest, { base: project, agent: actors.agent });
    const digest = (r: any) => r.elements.find((e: any) => e.attributes?.artifactKind === "source-change").attributes.digest;
    expect(digest(again.request)).toBe(digest(built.request));
    await Bun.write(join(project, "src", "a.ts"), "export const a = 9;\n");
    expect(digest((await executionRequest(manifest, { base: project, agent: actors.agent })).request)).not.toBe(digest(built.request));
  });

  test("プロジェクトの外のパスと上限を超えるファイル数は誤り", async () => {
    const { project, manifest } = await writeProject();
    await expectLedgerError(executionRequest(manifest, { base: project, agent: "a", maxFiles: 2 }), "MANIFEST_TOO_LARGE");
    await Bun.write(manifest, JSON.stringify({ stage: "code-generation", unit: "u1", version: 1, writes: [{ path: "../outside.ts" }] }));
    await expectLedgerError(executionRequest(manifest, { base: project, agent: "a" }), "MANIFEST_INVALID");
  });
});

describe("単位ごとの提案と adopt-approved", () => {
  const at = (s: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, s)).toISOString();
  const gate = (s: number, unit?: string): GateEvent => ({ event: "GATE_APPROVED", timestamp: at(s).replace(/\.\d+Z$/, "Z"), stages: ["code-generation"], ...(unit ? { unit } : {}) });
  const unitRequest = (unit: string): ProposalRequest => ({
    format: PROPOSAL_REQUEST_FORMAT, aidlc: { stage: "code-generation", unit, workUnit: "K3.1" },
    elements: [{ key: "A", type: "core.artifact", attributes: { artifactKind: "source-file", uri: `src/${unit}.ts` } }],
  });

  test("単位のあるゲートは同じ単位だけを、単位のないゲートはすべての単位を承認する", async () => {
    await initLedger(ledger, { humanName: "tester" });
    await propose(ledger, unitRequest("u1"), proposals, { recordedAt: at(10) });
    await propose(ledger, unitRequest("u2"), proposals, { recordedAt: at(11) });
    const first = await adoptApproved(ledger, proposals, [gate(20, "u1")]);
    expect(first.adopted.map((o) => o.unit)).toEqual(["u1"]);
    expect(first.superseded).toHaveLength(0); // 別の単位の提案は置き換えない
    expect(first.pending.map((o) => o.unit)).toEqual(["u2"]);
    // ステージ全体のゲート。u2 は u1 の採択の前の版を基にしているので、付け替えて採択する
    const second = await adoptApproved(ledger, proposals, [gate(20, "u1"), gate(40)]);
    expect(second.adopted.map((o) => o.unit)).toEqual(["u2"]);
    expect(second.adopted[0].rebasedFrom).toBeDefined();
    expect((await list(ledger, { type: "core.artifact" })).length).toBe(2);
  });

  test("ステージ全体のゲート1回で、すべての単位の提案を採択する", async () => {
    await initLedger(ledger, { humanName: "tester" });
    for (const [index, unit] of ["u1", "u2", "u3"].entries()) await propose(ledger, unitRequest(unit), proposals, { recordedAt: at(10 + index) });
    const result = await adoptApproved(ledger, proposals, [gate(30)]);
    expect(result.adopted.map((o) => o.unit)).toEqual(["u1", "u2", "u3"]);
    expect((await status(ledger)).valid).toBe(true);
  });
});

describe("covers（K3.2）", () => {
  test("台帳の判定基準すべてに検証がなければ REQUEST_INCOMPLETE、except で除けば通る", async () => {
    await initLedger(ledger, { humanName: "tester" });
    const ideation: ProposalRequest = {
      format: PROPOSAL_REQUEST_FORMAT, aidlc: { stage: "approval-handoff", workUnit: "K1.3" },
      elements: [
        { key: "G1", type: "core.goal", attributes: { statement: "s", beneficiaries: ["b"], scope: "c" } },
        { key: "C1", type: "core.criterion", attributes: { evaluationRule: "r1", method: "m", necessity: "required" } },
        { key: "C2", type: "core.criterion", attributes: { evaluationRule: "r2", method: "m", necessity: "desirable" } },
        { relation: "has_criterion", source: "G1", target: "C1" },
        { relation: "has_criterion", source: "G1", target: "C2" },
      ],
    };
    await adopt(ledger, (await propose(ledger, ideation, proposals)).path);
    const criteria = await list(ledger, { type: "core.criterion" });
    const goal = (await list(ledger, { type: "core.goal" }))[0].id;
    const [c1, c2] = criteria.sort((a: any, b: any) => a.attributes.evaluationRule.localeCompare(b.attributes.evaluationRule)).map((c: any) => c.id);
    const verification = (except?: string[]): ProposalRequest => ({
      format: PROPOSAL_REQUEST_FORMAT, aidlc: { stage: "build-and-test", workUnit: "K3.2" },
      covers: [{ type: "core.criterion", relation: "against", ...(except ? { except } : {}) }],
      elements: [
        { key: "V1", type: "core.verification", attributes: { method: "bun test (node 26)", result: "Met: 10/10" } },
        { relation: "against", source: "V1", target: c1 },
        { relation: "evaluates", source: "V1", target: goal },
      ],
    });
    await expectLedgerError(propose(ledger, verification(), proposals), "REQUEST_INCOMPLETE");
    const { path } = await propose(ledger, verification([c2]), proposals);
    await adopt(ledger, path);
    expect((await list(ledger, { type: "core.verification" })).length).toBe(1);
  });
});

test("採択済みの要素を <stage>[:<unit>]/<key> で参照でき、曖昧なら誤り", async () => {
  await initLedger(ledger, { humanName: "tester" });
  await adopt(ledger, (await propose(ledger, request(), proposals)).path); // stage: request().aidlc.stage、key: goal
  const stage = request().aidlc.stage;
  const goal = (await list(ledger, { type: "core.goal" }))[0];
  expect(goal.aidlc.key).toBe("goal");
  const verify: ProposalRequest = {
    format: PROPOSAL_REQUEST_FORMAT, aidlc: { stage: "build-and-test", workUnit: "K3.2" },
    elements: [
      { key: "C", type: "core.criterion", attributes: { evaluationRule: "r", method: "m", necessity: "required" } },
      { key: "V1", type: "core.verification", attributes: { method: "m", result: "Met" } },
      { relation: "against", source: "V1", target: "C" },
      { relation: "evaluates", source: "V1", target: `${stage}/goal` },
    ],
  };
  const { proposal } = await propose(ledger, verify, proposals);
  expect(proposal.candidateElements[3].attributes.target).toBe(goal.id);
  // 同じ stage/key の要素がもう1つ採択されると、参照は曖昧になる
  await adopt(ledger, (await propose(ledger, request(), proposals)).path);
  await expectLedgerError(propose(ledger, verify, proposals), "REQUEST_INVALID");
  // 採択前の要素や、単位の違う参照には当たらない
  await expectLedgerError(propose(ledger, { ...verify, elements: [...verify.elements.slice(0, 3), { relation: "evaluates", source: "V1", target: `${stage}:u1/goal` }] }, proposals), "REQUEST_INVALID");
});

describe("学びから次の intent へ（R4.3）", () => {
  const at = (s: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, s)).toISOString();
  const gate = (event: GateEvent["event"], s: number, stages: string[]): GateEvent => ({ event, timestamp: at(s).replace(/\.\d+Z$/, "Z"), stages });
  const write = (dir: string, name: string, body: object) => Bun.write(join(dir, name), JSON.stringify(body));

  test("学びは次の intent の構想の提案に取り込まれ、その承認で一緒に採択される", async () => {
    await initLedger(ledger, { humanName: "tester" });
    // 依頼は intent ごとのフォルダに置く（#71）
    const prev = join(proposals, "requests", "intent-a");
    const next = join(proposals, "requests", "intent-b");
    // 前の intent：構想を採択済み。最後の学びの振り返りは adoptedWith で待つ
    await adopt(ledger, (await propose(ledger, {
      format: PROPOSAL_REQUEST_FORMAT, aidlc: { stage: "approval-handoff", workUnit: "K1.3" },
      elements: [{ key: "G1", type: "core.goal", attributes: { statement: "g1", beneficiaries: ["b"], scope: "s" } }],
    }, proposals, { recordedAt: at(1) })).path);
    await rm(proposals, { recursive: true, force: true });
    await write(prev, "koukemo-learning-review.json", {
      format: PROPOSAL_REQUEST_FORMAT, aidlc: { intent: "intent-a", stage: "koukemo-learning-review", workUnit: "K4.2" }, adoptedWith: "approval-handoff",
      elements: [
        { key: "L1", type: "core.learning", attributes: { insight: "i1", confidence: "medium", recommendedChange: "Seed: visitors can book" } },
        { key: "L2", type: "core.learning", attributes: { insight: "i2", confidence: "high", recommendedChange: "keep" } },
        { relation: "triggers", source: "L2", target: "approval-handoff/G1" },
      ],
    });
    await propose(ledger, JSON.parse(await readFile(join(prev, "koukemo-learning-review.json"), "utf8")), proposals, { baseDir: prev, recordedAt: at(10) });
    // 前の intent のゲートの承認があっても、単独では採択しない
    const waiting = await adoptApproved(ledger, proposals, [gate("GATE_APPROVED", 11, ["koukemo-learning-review"])]);
    expect(waiting.pending.map((p) => p.stage)).toEqual(["koukemo-learning-review"]);
    const seeds = await pendingLearnings(proposals);
    // 次の intent の依頼のフォルダから extends で書ける相対パス
    expect(seeds).toMatchObject({ pending: true, intent: "intent-a", request: "../intent-a/koukemo-learning-review.json" });
    expect(seeds.learnings.map((l: any) => [l.key, l.recommendedChange])).toEqual([["L1", "Seed: visitors can book"], ["L2", "keep"]]);

    // 次の intent：種 L1 を Goal にし、学びの要求を extends で取り込む
    await write(next, "intent-capture.json", {
      format: PROPOSAL_REQUEST_FORMAT, aidlc: { intent: "intent-b", stage: "intent-capture", workUnit: "K1.1" }, adoptedWith: "approval-handoff",
      extends: [seeds.request],
      elements: [
        { key: "G2", type: "core.goal", attributes: { statement: "visitors can book", beneficiaries: ["b"], scope: "s" } },
        { key: "I2", type: "core.intent", attributes: { motivation: "m", priority: "must" } },
        { relation: "interprets", source: "I2", target: "G2" },
        { relation: "triggers", source: "L1", target: "G2" },
      ],
    });
    const handoff = { format: PROPOSAL_REQUEST_FORMAT, aidlc: { intent: "intent-b", stage: "approval-handoff", workUnit: "K1.3" }, extends: ["intent-capture.json"], elements: [] };
    await propose(ledger, handoff as ProposalRequest, proposals, { baseDir: next, recordedAt: at(20) });
    // 次の intent の監査記録には、その intent のゲートしかない
    const result = await adoptApproved(ledger, proposals, [gate("GATE_APPROVED", 21, ["approval-handoff"])]);
    expect(result.adopted.map((p) => p.stage)).toEqual(["approval-handoff"]);
    expect(result.superseded.map((p) => p.stage)).toEqual(["koukemo-learning-review"]);
    const learnings = await list(ledger, { type: "core.learning" });
    expect(learnings.map((l: any) => l.aidlc.key).sort()).toEqual(["L1", "L2"]);
    expect(learnings.every((l: any) => l.aidlc.stage === "koukemo-learning-review")).toBe(true);
    expect((await pendingLearnings(proposals)).pending).toBe(false);
    expect((await status(ledger)).valid).toBe(true);
  });

  test("古い置き方（requests/ の直下）の学びの依頼も、次の intent のフォルダからの相対パスで示す", async () => {
    await initLedger(ledger, { humanName: "tester" });
    const flat = join(proposals, "requests");
    await write(flat, "koukemo-learning-review.json", {
      format: PROPOSAL_REQUEST_FORMAT, aidlc: { intent: "old", stage: "koukemo-learning-review", workUnit: "K4.2" }, adoptedWith: "approval-handoff",
      elements: [{ key: "L1", type: "core.learning", attributes: { insight: "i1", confidence: "low", recommendedChange: "keep" } }],
    });
    await propose(ledger, JSON.parse(await readFile(join(flat, "koukemo-learning-review.json"), "utf8")), proposals, { baseDir: flat, recordedAt: at(10) });
    expect(await pendingLearnings(proposals)).toMatchObject({ pending: true, request: "../koukemo-learning-review.json" });
  });
});

describe("追跡の点検（K3.3）", () => {
  const ideation = (): ProposalRequest => ({
    format: PROPOSAL_REQUEST_FORMAT, aidlc: { stage: "approval-handoff", workUnit: "K1.3" },
    elements: [
      { key: "G1", type: "core.goal", attributes: { statement: "g1", beneficiaries: ["b"], scope: "c" } },
      { key: "G2", type: "core.goal", attributes: { statement: "g2", beneficiaries: ["b"], scope: "c" } },
      { key: "C1", type: "core.criterion", attributes: { evaluationRule: "r1", method: "m", necessity: "required" } },
      { key: "C2", type: "core.criterion", attributes: { evaluationRule: "r2", method: "m", necessity: "required" } },
      { relation: "has_criterion", source: "G1", target: "C1" },
      { relation: "has_criterion", source: "G1", target: "C2" },
    ],
  });

  test("採択済みと提案中を合わせて、たどれないものを挙げる", async () => {
    await initLedger(ledger, { humanName: "tester" });
    await adopt(ledger, (await propose(ledger, ideation(), proposals)).path);
    const project = join(work, "project");
    await Bun.write(join(project, "src", "u1.ts"), "export {};\n");
    await Bun.write(join(project, "m.json"), JSON.stringify({ stage: "code-generation", unit: "u1", version: 1, writes: [{ path: "src/u1.ts" }] }));
    const actors = JSON.parse(await readFile(join(ledger, "koukemo-ledger.json"), "utf8")).actors;
    await adopt(ledger, (await propose(ledger, (await executionRequest(join(project, "m.json"), { base: project, agent: actors.agent })).request, proposals)).path);
    await rm(proposals, { recursive: true, force: true }); // 採択済みの提案ファイルは adopt-approved なら移される

    const before = await traceReport(ledger, proposals);
    expect(before.pass).toBe(false);
    expect(before.criteria_without_verification.map((e: any) => e.ref).sort()).toEqual(["approval-handoff/C1", "approval-handoff/C2"]);
    expect(before.artifacts_without_verification.map((e: any) => e.ref)).toEqual(["code-generation:u1/A0"]);
    expect(before.goals_without_criteria.map((e: any) => e.ref)).toEqual(["approval-handoff/G2"]);

    // 検証の提案（未採択）を足すと、C1 と u1 の変更は「提案中なら満たす」に移る
    await propose(ledger, {
      format: PROPOSAL_REQUEST_FORMAT, aidlc: { stage: "build-and-test", workUnit: "K3.2" },
      elements: [
        { key: "V1", type: "core.verification", attributes: { method: "m", result: "Met" } },
        { relation: "against", source: "V1", target: "approval-handoff/C1" },
        { relation: "evaluates", source: "V1", target: "code-generation:u1/A0" },
      ],
    }, proposals);
    const after = await traceReport(ledger, proposals);
    expect(after.criteria_without_verification.map((e: any) => e.ref)).toEqual(["approval-handoff/C2"]);
    expect(after.artifacts_without_verification).toEqual([]);
    expect(after.satisfied_only_by_proposals.map((e: any) => e.ref).sort()).toEqual(["approval-handoff/C1", "code-generation:u1/A0"]);
    expect(after.findings_count).toBe(2);
  });

  test("Goal へつながらない要求と、Goal を追わない計画を挙げる（K2.1・K2.3）", async () => {
    await initLedger(ledger, { humanName: "tester" });
    await adopt(ledger, (await propose(ledger, ideation(), proposals)).path);
    await adopt(ledger, (await propose(ledger, {
      format: PROPOSAL_REQUEST_FORMAT, aidlc: { stage: "requirements-analysis", workUnit: "K2.1" },
      elements: [
        { key: "FR1", type: "core.artifact", attributes: { artifactKind: "requirement", uri: "r.md#FR1" } },
        { key: "NFR1", type: "core.artifact", attributes: { artifactKind: "requirement", uri: "r.md#NFR1" } },
        { relation: "derived_from", source: "FR1", target: "approval-handoff/G1" },
        // Goal 以外への derived_from は数えない
        { relation: "derived_from", source: "NFR1", target: "FR1" },
      ],
    }, proposals)).path);
    await propose(ledger, {
      format: PROPOSAL_REQUEST_FORMAT, aidlc: { stage: "delivery-planning", workUnit: "K2.3" },
      elements: [
        { key: "P1", type: "core.plan", attributes: { actions: "Bolt 1" } },
        { key: "P2", type: "core.plan", attributes: { actions: "Bolt 2" } },
        { relation: "pursues", source: "P1", target: "approval-handoff/G1" },
      ],
    }, proposals);
    await rm(join(proposals, "adopted"), { recursive: true, force: true });
    const report = await traceReport(ledger, proposals);
    expect(report.requirements_without_goal.map((e: any) => e.ref)).toEqual(["requirements-analysis/NFR1"]);
    expect(report.plans_without_goal.map((e: any) => e.ref)).toEqual(["delivery-planning/P2"]);
    expect(report.satisfied_only_by_proposals.map((e: any) => e.ref)).toContain("delivery-planning/P1");
    expect(report.findings.some((f: string) => f.includes("requirements-analysis/NFR1"))).toBe(true);
  });

  test("対象のない観測を挙げる（K4.1）", async () => {
    await initLedger(ledger, { humanName: "tester" });
    await propose(ledger, {
      format: PROPOSAL_REQUEST_FORMAT, aidlc: { stage: "feedback-optimization", workUnit: "K4.1" },
      elements: [
        { key: "O1", type: "core.observation", attributes: { method: "m", observedAt: "2026-01-01T00:00:00Z", value: "p95 180ms" } },
        { key: "O2", type: "core.observation", attributes: { method: "m", observedAt: "2026-01-01T00:00:00Z", value: "cost" } },
        { key: "X", type: "core.artifact", attributes: { artifactKind: "document", uri: "slo-report.md" } },
        { relation: "observes", source: "O1", target: "X" },
      ],
    }, proposals);
    const report = await traceReport(ledger, proposals);
    expect(report.observations_without_subject.map((e: any) => e.ref)).toEqual(["feedback-optimization/O2"]);
    expect(report.findings.some((f: string) => f.includes("cost"))).toBe(true);
  });

  test("センサーは台帳がなければ 127、あれば JSON を出す", async () => {
    const project = join(work, "sensor-project");
    const sensor = join(import.meta.dir, "..", "tools", "aidlc-sensor-koukemo-trace.ts");
    const run = () => Bun.spawnSync([process.execPath, "--no-install", sensor, "--stage", "build-and-test", "--output-path", "x"], {
      cwd: project, env: { ...process.env, BUN_BE_BUN: "1", AIDLC_PROJECT_DIR: project },
    });
    await Bun.write(join(project, "README.md"), "x");
    expect(run().exitCode).toBe(127);
    await initLedger(join(project, "koukemo", "ledger"), { humanName: "tester" });
    const ran = run();
    expect(ran.exitCode).toBe(0);
    expect(JSON.parse(ran.stdout.toString())).toMatchObject({ pass: true, findings_count: 0 });
  });
});

describe("extends", () => {
  const criterionRequest = (extendsPaths: string[]): ProposalRequest => ({
    format: PROPOSAL_REQUEST_FORMAT,
    aidlc: { intent: "demo", stage: "scope-definition", workUnit: "K1.2" },
    extends: extendsPaths,
    elements: [
      { key: "C1", type: "core.criterion", attributes: { evaluationRule: "r", method: "m", necessity: "required" } },
      { relation: "has_criterion", source: "goal", target: "C1" },
    ],
  });

  test("取り込んだ要求の key を参照でき、要素は元のステージの文脈を保つ", async () => {
    await initLedger(ledger, { humanName: "tester" });
    await Bun.write(join(work, "requests", "intent-capture.json"), JSON.stringify(request()));
    const { proposal } = await propose(ledger, criterionRequest(["intent-capture.json"]), proposals, { baseDir: join(work, "requests") });
    const stages = proposal.candidateElements.map((element: any) => element.extensions[AIDLC_EXTENSION].stage);
    expect(stages).toEqual([...request().elements.map(() => request().aidlc.stage), "scope-definition", "scope-definition"]);
    expect(proposal.aidlc.stage).toBe("scope-definition");
  });

  test("requires を満たさないと REQUEST_INCOMPLETE で、満たせば通る", async () => {
    await initLedger(ledger, { humanName: "tester" });
    const dir = join(work, "requests");
    await Bun.write(join(dir, "intent-capture.json"), JSON.stringify(request()));
    const rule = [{ type: "core.goal", relation: "has_criterion" }];
    const without = { ...criterionRequest(["intent-capture.json"]), requires: rule };
    without.elements = without.elements.slice(0, 1);
    await expectLedgerError(propose(ledger, without, proposals, { baseDir: dir }), "REQUEST_INCOMPLETE");
    const withIt = { ...criterionRequest(["intent-capture.json"]), requires: rule };
    expect((await propose(ledger, withIt, proposals, { baseDir: dir })).proposal.candidateElements).toHaveLength(5);
  });

  test("循環・読めない要求・ファイルからでない要求は誤り", async () => {
    await initLedger(ledger, { humanName: "tester" });
    const dir = join(work, "requests");
    await Bun.write(join(dir, "a.json"), JSON.stringify({ ...criterionRequest(["b.json"]) }));
    await Bun.write(join(dir, "b.json"), JSON.stringify({ ...criterionRequest(["a.json"]) }));
    await expectLedgerError(propose(ledger, criterionRequest(["a.json"]), proposals, { baseDir: dir }), "REQUEST_INVALID");
    await expectLedgerError(propose(ledger, criterionRequest(["missing.json"]), proposals, { baseDir: dir }), "REQUEST_INVALID");
    await expectLedgerError(propose(ledger, criterionRequest(["a.json"]), proposals), "REQUEST_INVALID");
  });
});

describe("追記とステージの本文にある提案の要求の例", () => {
  const root = join(import.meta.dir, "..");
  const examples = [...new Bun.Glob("{contributions,stages}/*/*.md").scanSync(root)].sort().flatMap((file) => {
    const text = readFileSync(join(root, file), "utf-8");
    return [...text.matchAll(/```json\n([\s\S]*?)\n\s*```/g)]
      .map((match) => match[1].replace(/^ {3}/gm, ""))
      .filter((json) => json.includes(PROPOSAL_REQUEST_FORMAT))
      .map((json, index) => [`${file}#${index + 1}`, json] as const);
  });

  test("例が追記とステージの両方にある", () => {
    expect(examples.some(([name]) => name.startsWith("contributions/"))).toBe(true);
    expect(examples.some(([name]) => name.startsWith("stages/"))).toBe(true);
  });

  // 本文どおり koukemo/proposals/requests/<stage>.json に置くと、例どうしの extends も解決できる
  for (const [name, json] of examples) {
    test(`${name} は Core 0.2 の検証に通り、採択できる`, async () => {
      await initLedger(ledger, { humanName: "tester" });
      const requests = join(work, "requests");
      for (const [, other] of examples) {
        const parsed = JSON.parse(other);
        await Bun.write(join(requests, `${parsed.aidlc.stage}.json`), other);
      }
      // 構想フェーズより後のステージの例は、構想の提案（K1.3 のまとめた提案）と単位 u1 の実行の記録を採択した台帳に対して試す
      const stage = JSON.parse(json).aidlc.stage;
      if (!["intent-capture", "scope-definition", "approval-handoff"].includes(stage)) {
        const ideation = examples.find(([, other]) => JSON.parse(other).aidlc.stage === "approval-handoff")!;
        await adopt(ledger, (await propose(ledger, JSON.parse(ideation[1]), proposals, { baseDir: requests })).path);
        const project = join(work, "project");
        await Bun.write(join(project, "src", "u1.ts"), "export {};\n");
        await Bun.write(join(project, "source-manifest.json"), JSON.stringify({ stage: "code-generation", unit: "u1", version: 1, writes: [{ path: "src/u1.ts" }] }));
        const actors = JSON.parse(await readFile(join(ledger, "koukemo-ledger.json"), "utf8")).actors;
        const execution = await executionRequest(join(project, "source-manifest.json"), { base: project, agent: actors.agent });
        await adopt(ledger, (await propose(ledger, execution.request, proposals)).path);
      }
      // 他のステージの要素を参照する例は、そのステージの例を先に採択する（判断の捕捉は計画へ、学びは判断へつなぐ）
      const prerequisites: Record<string, string[]> = {
        "koukemo-decision-capture": ["delivery-planning"],
        "koukemo-learning-review": ["delivery-planning", "koukemo-decision-capture"],
      };
      for (const before of prerequisites[stage] ?? []) {
        const example = examples.find(([, other]) => JSON.parse(other).aidlc.stage === before)!;
        await adopt(ledger, (await propose(ledger, JSON.parse(example[1]), proposals, { baseDir: requests })).path);
      }
      const { path, proposal } = await propose(ledger, JSON.parse(json), proposals, { baseDir: requests });
      if (proposal.aidlc.stage === "approval-handoff") {
        // 構想フェーズ（K1.1〜K1.3）のすべての要素が1つの提案にまとまる
        const types = new Set(proposal.candidateElements.map((element: any) => element.type));
        for (const type of ["core.goal", "core.intent", "core.criterion", "core.decision", "core.option"]) expect(types.has(type)).toBe(true);
        const units = new Set(proposal.candidateElements.map((element: any) => element.extensions[AIDLC_EXTENSION].workUnit));
        expect([...units].sort()).toEqual(["K1.1", "K1.2", "K1.3"]);
      }
      await adopt(ledger, path);
      expect((await status(ledger)).valid).toBe(true);
    });
  }
});

// 試験用に台帳を複製する補助（未使用の警告を避けるため export）
export const copyLedger = (from: string, to: string) => cp(from, to, { recursive: true });

describe("discard（採択しない提案を片付ける）", () => {
  beforeEach(async () => {
    await initLedger(ledger, { humanName: "tester" });
  });

  test("直下の提案を abandoned/ に移して理由を残し、台帳は変えない。adopt-approved は以後数えない", async () => {
    const { path } = await propose(ledger, request(), proposals);
    const before = await snapshot(ledger);
    const result = await discardProposal(proposals, path, "承認の後に出し直したため採択しない", "2026-01-01T00:00:00.000Z");
    expect(result).toMatchObject({ format: "koukemo.discard/0.1", proposal: basename(path), reason: "承認の後に出し直したため採択しない" });
    expect(await Bun.file(path).exists()).toBe(false);
    expect(await Bun.file(join(proposals, "abandoned", basename(path))).exists()).toBe(true);
    const note = JSON.parse(await readFile(join(proposals, "abandoned", basename(path).replace(/\.json$/, ".discard.json")), "utf8"));
    expect(note.discardedAt).toBe("2026-01-01T00:00:00.000Z");
    expect(await snapshot(ledger)).toEqual(before);
    const again = await adoptApproved(ledger, proposals, []);
    expect([again.adopted, again.pending, again.rejected, again.superseded, again.failed].flat()).toHaveLength(0);
  });

  test("結果の決まった提案・理由のない片付け・提案でないファイルは拒む", async () => {
    const { path } = await propose(ledger, request(), proposals);
    await expectLedgerError(discardProposal(proposals, path, "  "), "REASON_REQUIRED");
    await mkdir(join(proposals, "adopted"), { recursive: true });
    const moved = join(proposals, "adopted", basename(path));
    await rename(path, moved);
    await expectLedgerError(discardProposal(proposals, moved, "理由"), "PROPOSAL_NOT_PENDING");
    const other = join(proposals, "note.json");
    await writeFile(other, "{}");
    await expectLedgerError(discardProposal(proposals, other, "理由"), "PROPOSAL_INVALID");
  });
});
