// 公開範囲（K0.2）と公開前の点検（K3.4）の試験
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DISCLOSURE_FILE, TERMS_FILE, disclosureCheck, disclosureStatus, mask, setVisibility } from "../tools/koukemo-disclosure.ts";
import { PROPOSAL_REQUEST_FORMAT, adopt, initLedger, propose, status } from "../tools/koukemo-ledger.ts";

let project: string;
const git = (...args: string[]) => Bun.spawnSync(["git", "-C", project, ...args], { stderr: "pipe" });
const put = (path: string, text: string) => Bun.write(join(project, path), text);

beforeEach(async () => {
  project = await mkdtemp(join(tmpdir(), "koukemo-disclosure-"));
  git("init", "-q");
});
afterEach(async () => {
  await rm(project, { recursive: true, force: true });
});

describe("公開範囲（K0.2）", () => {
  test("決める前は未定義で、決めると区分を残し、禁止語句の置き場所を Git から外す", async () => {
    expect(await disclosureStatus(project)).toMatchObject({ defined: false, terms_count: 0 });
    const set = await setVisibility(project, "public");
    expect(set).toMatchObject({ defined: true, visibility: "public", allow: [] });
    expect(JSON.parse(await readFile(join(project, DISCLOSURE_FILE), "utf8")).visibility).toBe("public");
    await writeFile(join(project, TERMS_FILE), "# comment\nAcmeCorp\n\n");
    expect((await disclosureStatus(project)).terms_count).toBe(1);
    // 禁止語句のファイルは Git に入らない
    const listed = git("ls-files", "--others", "--exclude-standard").stdout.toString();
    expect(listed).toContain("koukemo/disclosure.json");
    expect(listed).not.toContain("disclosure-terms.txt");
    // 区分を変えても除外は保つ
    const file = join(project, DISCLOSURE_FILE);
    const current = JSON.parse(await readFile(file, "utf8"));
    await writeFile(file, JSON.stringify({ ...current, allow: [{ match: "a@example.jp", reason: "r" }] }));
    expect((await setVisibility(project, "private")).allow).toEqual([{ match: "a@example.jp", reason: "r" }]);
    await expect(setVisibility(project, "internal")).rejects.toMatchObject({ code: "DISCLOSURE_INVALID" });
  });

  test("Constraint と Context の提案が Core 0.2 の検証に通る", async () => {
    const ledger = join(project, "koukemo", "ledger");
    await initLedger(ledger, { humanName: "tester" });
    const { path } = await propose(ledger, {
      format: PROPOSAL_REQUEST_FORMAT, aidlc: { stage: "approval-handoff", workUnit: "K0.2" },
      elements: [
        { key: "I1", type: "core.intent", attributes: { motivation: "m", priority: "must" } },
        { key: "B1", type: "core.constraint", attributes: { rule: "no personal data", severity: "blocking", condition: "while public" } },
        { key: "X1", type: "core.context", attributes: { scope: "this repository", trustBoundary: "public" } },
        { relation: "constrained_by", source: "I1", target: "B1" },
      ],
    }, join(project, "koukemo", "proposals"));
    await adopt(ledger, path);
    expect((await status(ledger)).valid).toBe(true);
  });
});

describe("公開前の点検（K3.4）", () => {
  test("非公開や未定義なら点検しない", async () => {
    await put("a.md", "x@corp.example.jp\n");
    expect(await disclosureCheck(project)).toMatchObject({ pass: true, skipped: true, visibility: "undefined" });
    await setVisibility(project, "private");
    expect(await disclosureCheck(project)).toMatchObject({ pass: true, skipped: true, visibility: "private" });
  });

  test("公開なら、公開されるファイルから個人情報・内部の名前・秘密情報・禁止語句を伏せて挙げる", async () => {
    await setVisibility(project, "public");
    await writeFile(join(project, TERMS_FILE), "AcmeCorp\n");
    const aws = ["AKIA", "ABCDEFGHIJKLMNOP"].join("");
    await put("docs/a.md", [
      "contact: taro.yamada@example.jp",
      "host: build01.internal and 192.168.10.5",
      `key ${aws}`,
      "made for acmecorp",
      "ok: someone@example.com, noreply@anthropic.com, git@github.com:x/y, schema@0.2.yaml",
      "allowed: team@public.example.jp",
    ].join("\n"));
    await put("ignored/b.md", "hidden@example.jp\n");
    await put(".gitignore", "ignored/\n");
    const file = join(project, DISCLOSURE_FILE);
    const current = JSON.parse(await readFile(file, "utf8"));
    await writeFile(file, JSON.stringify({ ...current, allow: [{ match: "team@public.example.jp", path: "docs", reason: "公開の窓口" }] }));
    const result = await disclosureCheck(project);
    expect(result.pass).toBe(false);
    expect(result.allowed).toBe(2); // docs と、除外の一覧そのもの
    expect(result.findings).toEqual([
      "docs/a.md:1 メールアドレス: t***@example.jp",
      "docs/a.md:2 内部のホスト名: b***.internal",
      "docs/a.md:2 プライベートIP: 192.***",
      "docs/a.md:3 秘密情報らしい文字列（AWSのアクセスキー）: AKIA***",
      "docs/a.md:4 禁止語句1（koukemo/local/disclosure-terms.txtの1番目）",
    ]);
    const text = JSON.stringify(result);
    for (const raw of ["taro.yamada", "build01", "192.168.10.5", aws, "AcmeCorp", "acmecorp"]) expect(text).not.toContain(raw);
    // 伏せた出力が記録に入っても、次の点検で再び見つからない
    await rm(join(project, "docs"), { recursive: true });
    await put("record/sensor.md", result.findings.join("\n"));
    expect((await disclosureCheck(project)).findings).toEqual([]);
    // リポジトリの外のテキスト（履歴の差分など）も読める
    const outside = join(await mkdtemp(join(tmpdir(), "koukemo-include-")), "history.patch");
    await writeFile(outside, "+ old@example.jp\n");
    expect((await disclosureCheck(project, { include: [outside] })).findings).toEqual([`${outside}:1 メールアドレス: o***@example.jp`]);
  });

  test("伏せた文字列は規則に当たらない形になる", () => {
    expect(mask("メールアドレス", "ab@example.jp")).toBe("a***@example.jp");
    expect(mask("秘密情報らしい文字列（秘密鍵）", "-----BEGIN PRIVATE KEY-----")).toBe("----***");
  });

  test("センサーは公開範囲が未定義なら 127、決まっていれば JSON を出す", async () => {
    const sensor = join(import.meta.dir, "..", "tools", "aidlc-sensor-koukemo-disclosure.ts");
    const run = () => Bun.spawnSync([process.execPath, "--no-install", sensor, "--stage", "build-and-test", "--output-path", "x"], {
      cwd: project, env: { ...process.env, BUN_BE_BUN: "1", AIDLC_PROJECT_DIR: project },
    });
    expect(run().exitCode).toBe(127);
    await setVisibility(project, "public");
    const ran = run();
    expect(ran.exitCode).toBe(0);
    expect(JSON.parse(ran.stdout.toString())).toMatchObject({ pass: true, skipped: false });
    expect(existsSync(join(project, "koukemo", "local", ".gitignore"))).toBe(true);
  });
});

describe("導入されたファイルの扱い（#69）", () => {
  const sha = (text: string) => `sha256:${new Bun.CryptoHasher("sha256").update(text).digest("hex")}`;

  test("AI-DLC とプラグインの記録どおりの導入物は点検せず、書き換えられたものは点検する", async () => {
    await setVisibility(project, "public");
    const upstream = "const sample = 'someone@example.jp';\n";
    const vendored = "Author: a@example.jp\n";
    await put(".claude/tools/aidlc-sample.ts", upstream);
    await put(".claude/tools/koukemo-vendor/LICENSE.sample", vendored);
    await put(".claude/tools/data/aidlc-manifest.json", JSON.stringify({ files: { ".claude/tools/aidlc-sample.ts": sha(upstream) } }));
    await put(".claude/tools/data/plugin-owned-koukemo.json", JSON.stringify({ files: [{ path: ".claude/tools/koukemo-vendor/LICENSE.sample", sha256: sha(vendored) }] }));
    const clean = await disclosureCheck(project);
    expect(clean).toMatchObject({ pass: true, installed_unchanged: 2 });
    // 利用者が書き換えたら、導入物でも点検する
    await put(".claude/tools/aidlc-sample.ts", `${upstream}// changed\n`);
    const changed = await disclosureCheck(project);
    expect(changed.pass).toBe(false);
    expect(changed.findings.some((f: string) => f.startsWith(".claude/tools/aidlc-sample.ts:1 "))).toBe(true);
    expect(changed.installed_unchanged).toBe(1);
  });
});
