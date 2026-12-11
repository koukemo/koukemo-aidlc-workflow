import { afterEach, beforeEach, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { adopt, initLedger, PROPOSAL_REQUEST_FORMAT, propose, type ProposalRequest } from "../tools/koukemo-ledger.ts";

const script = fileURLToPath(new URL("../tools/koukemo-ledger.ts", import.meta.url));
let project: string;
let ledger: string;
let proposals: string;

beforeEach(async () => {
  project = await mkdtemp(join(tmpdir(), "koukemo-audit-test-"));
  ledger = join(project, "koukemo/ledger");
  proposals = join(project, "koukemo/proposals");
});

afterEach(async () => {
  await rm(project, { recursive: true, force: true });
});

function cli(...args: string[]) {
  return spawnSync(process.execPath, ["--no-install", script, ...args], {
    env: { ...process.env, BUN_BE_BUN: "1", AIDLC_PROJECT_DIR: project },
    encoding: "utf8",
  });
}

async function snapshot() {
  const files = await readdir(ledger, { recursive: true, withFileTypes: true });
  return Object.fromEntries(await Promise.all(files.filter(entry => entry.isFile()).map(async entry => {
    const path = join(entry.parentPath, entry.name);
    return [path, (await readFile(path)).toString("base64")];
  })));
}

async function fixture() {
  await initLedger(ledger, { humanName: "Reviewer" });
  const request: ProposalRequest = {
    format: PROPOSAL_REQUEST_FORMAT,
    aidlc: { intent: "review-example", stage: "koukemo-decision-capture", workUnit: "K2.4" },
    elements: [
      { key: "D1", type: "core.decision", attributes: {
        question: "検索結果をどのように並べるか", rationale: "結果の順番を比較できるようにする", consequences: "表示順を見直せる",
      } },
      { key: "G1", type: "core.goal", attributes: {
        statement: "検索結果を比べられる", beneficiaries: ["利用者"], scope: "架空の検索アプリ",
      } },
      { key: "O1", type: "core.option", attributes: { description: "登録順で表示する" } },
      { key: "A1", type: "core.artifact", attributes: {
        artifactKind: "document", uri: "https://example.com/review/search-order", externalVersion: "sample-revision",
      } },
      { relation: "addresses", source: "D1", target: "G1" },
      { relation: "considers", source: "D1", target: "O1" },
      { relation: "supported_by", source: "D1", target: "A1" },
    ],
  };
  const plan = await propose(ledger, request, proposals);
  await adopt(ledger, plan.path);
  await propose(ledger, {
    ...request, aidlc: { ...request.aidlc, stage: "koukemo-learning-review" },
    elements: [{ key: "pending", type: "core.learning", attributes: { insight: "台帳に未採択の例" } }],
  }, proposals);
  const result = cli("audit-index");
  expect(result.status, result.stderr).toBe(0);
  const index = JSON.parse(result.stdout);
  const node = (type: string) => index.nodes.find((item: { type: string }) => item.type === type);
  const relation = (type: string) => index.edges.find((item: { type: string }) => item.type === type);
  const decision = node("core.decision");
  const goal = node("core.goal");
  const artifact = node("core.artifact");
  const addresses = relation("addresses");
  const supported = relation("supported_by");
  const guide = {
    format: "koukemo.audit-guide/0.1",
    graphRoot: index.rootDigest,
    cases: [
      { record: decision.id, question: "何を比べたか", conclusion: "表示順を比較する判断を記録した",
        check: "検討時に使った資料の版を確かめる", value: "判断から資料の版までたどれる",
        routes: [{ label: "根拠資料", edges: [supported.id] }] },
      { record: goal.id, question: "この目標を扱った判断はどれか", conclusion: "検索結果を比べられる状態を目標とした",
        check: "目標へ入る関係をたどる", value: "目標と判断を同じ規則で結び付けて確認できる",
        routes: [{ label: "関連する判断と資料", edges: [addresses.id, supported.id] }] },
    ],
  };
  return { index, guide, decision, goal, artifact, addresses, supported };
}

async function writeGuide(guide: unknown) {
  await writeFile(join(project, "audit-guide.json"), JSON.stringify(guide));
}

function report(output = "report.html") {
  return cli("audit-report", "--guide", "audit-guide.json", "--output", output);
}

test("台帳の根と関係の向きを固定した操作可能なHTMLを出力する", async () => {
  const before = await fixture();
  const saved = await snapshot();
  await writeGuide(before.guide);
  const result = report();
  expect(result.status, result.stderr).toBe(0);
  const output = JSON.parse(result.stdout);
  expect(output.rootDigest).toBe(before.index.rootDigest);
  expect(output.cases).toBe(2);
  const html = await readFile(output.path, "utf8");
  const data = JSON.parse(html.match(/id="graph-data">([^]*?)<\/script>/)![1]);
  expect(data.nodes.find((item: { id: string }) => item.id === before.decision.id).review).toBe("approved");
  expect(data.edges.find((item: { id: string }) => item.id === before.addresses.id))
    .toMatchObject({ from: before.decision.id, to: before.goal.id });
  const artifact = data.nodes.find((item: { id: string }) => item.id === before.artifact.id);
  expect(artifact.uri).toBe("https://example.com/review/search-order");
  expect(artifact.version).toBe("sample-revision");
  expect(await readFile(join(project, artifact.record), "utf8")).toContain(before.artifact.id);
  expect(data.cases[1].routes[0].edges).toEqual([before.addresses.id, before.supported.id]);
  expect(html).not.toContain("台帳に未採択の例");
  expect(html).toContain('id="decision-selector"');
  expect(html).toContain('id="map-frame"');
  expect(await snapshot()).toEqual(saved);
});

test("台帳が進んだ説明と途切れた経路を受け付けない", async () => {
  const { guide, supported } = await fixture();
  await writeGuide({ ...guide, graphRoot: "sha256:" + "0".repeat(64) });
  const stale = report();
  expect(stale.status).toBe(1);
  expect(JSON.parse(stale.stderr).error).toBe("AUDIT_GRAPH_CHANGED");
  await writeGuide({
    ...guide, cases: [guide.cases[0], { ...guide.cases[1], routes: [{ label: "切れた関係", edges: [supported.id] }] }],
  });
  const invalid = report();
  expect(invalid.status).toBe(1);
  expect(JSON.parse(invalid.stderr).error).toBe("AUDIT_GUIDE_INVALID");
});

test("説明の文字をHTMLに安全に含め、既存の出力や台帳の中には書かない", async () => {
  const { guide } = await fixture();
  guide.cases[0].conclusion = "文字列 </script><script>owned()</script>";
  await writeGuide(guide);
  const inside = report("koukemo/ledger/report.html");
  expect(inside.status).toBe(1);
  expect(JSON.parse(inside.stderr).error).toBe("AUDIT_OUTPUT_INVALID");
  const made = report();
  expect(made.status, made.stderr).toBe(0);
  const html = await readFile(join(project, "report.html"), "utf8");
  expect(html).not.toContain("<script>owned()");
  expect(JSON.parse(html.match(/id="graph-data">([^]*?)<\/script>/)![1]).cases[0].conclusion)
    .toBe(guide.cases[0].conclusion);
  const exists = report();
  expect(exists.status).toBe(1);
  expect(JSON.parse(exists.stderr).error).toBe("AUDIT_OUTPUT_EXISTS");
  expect(await readFile(join(project, "report.html"), "utf8")).toBe(html);
});
