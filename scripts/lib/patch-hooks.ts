// build 後の hooks/hooks.json で、プラグインの組み込み（aidlc engine plugin sync）を再試行させる。
// セッション開始時は上流の `aidlc engine hook session-start` と同時に走り、同時だと sync が
// 「plugin sync finished but koukemo is not composed」で失敗する（#62）。少し待って最大3回試す。
// 使い方: aidlc（bun）で `patch-hooks.ts <build 出力のフォルダ>`
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
if (!dir) {
  console.error("使い方: patch-hooks.ts <build 出力のフォルダ>");
  process.exit(2);
}
const file = join(dir, "hooks", "hooks.json");
const hooks = JSON.parse(readFileSync(file, "utf8"));
const before =
  '{ AIDLC_HARNESS_DIR=.claude AIDLC_HARNESS_NAME=claude "$AIDLC" engine plugin sync; exit $?; }';
const after =
  '{ for koukemo_try in 1 2 3; do AIDLC_HARNESS_DIR=.claude AIDLC_HARNESS_NAME=claude "$AIDLC" engine plugin sync && exit 0; sleep 2; done; exit 1; }';
let patched = 0;
for (const entry of hooks.hooks?.SessionStart ?? []) {
  for (const hook of entry.hooks ?? []) {
    if (typeof hook.command === "string" && hook.command.includes(before)) {
      hook.command = hook.command.replace(before, after);
      patched++;
    }
  }
}
if (patched !== 1) {
  console.error(`NG: ${file} の SessionStart に、手直しする sync の呼び出しが1つではありません（${patched}）。上流の build が変わった可能性があります`);
  process.exit(1);
}
writeFileSync(file, JSON.stringify(hooks, null, 2) + "\n");
