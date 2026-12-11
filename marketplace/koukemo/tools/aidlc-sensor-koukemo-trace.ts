// センサー koukemo-trace（K3.3、助言のみ）。AI-DLC のセンサーの実行器から
//   --stage <slug> --output-path <path>
// を受け取り、プロジェクト（作業フォルダ）の台帳と提案を点検して、結果の JSON を標準出力に書く。
// 台帳がなければ終了コード 127（道具が使えない。AI-DLC は合格として扱う）。
//
// AI-DLC はセンサーを aidlc に組み込まれた実行器の中で動かす（aidlc engine __sensor-script-file）。
// その中では、同梱した Morivyx kernel が読む yaml パッケージを解決できない（#69）。
// そこで kernel をこのプロセスで読まず、台帳の道具を別のプロセスで呼ぶ。
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// AI-DLC の組み込みの実行器は main(argv) を呼ぶ。単体の bun で起動したときは import.meta.main で呼ぶ。
export async function main(_argv: string[]): Promise<void> {
  const base = resolve(process.env.AIDLC_PROJECT_DIR ?? process.cwd());
  const ledger = join(base, "koukemo", "ledger");
  if (!existsSync(join(ledger, "koukemo-ledger.json"))) {
    console.error(`koukemo-trace: 台帳がありません（${ledger}）`);
    process.exit(127);
  }
  // 単体の bun で動いているときは台帳の道具のファイルを、aidlc の中で動いているときは aidlc の登録コマンドを呼ぶ
  const tool = join(dirname(fileURLToPath(import.meta.url)), "koukemo-ledger.ts");
  // aidlc を bun として動かしている（BUN_BE_BUN=1）ときも、bun として扱う
  const underBun = /^bun(\.exe)?$/.test(basename(process.execPath)) || Boolean(process.env.BUN_BE_BUN);
  const [command, ...args] = underBun
    ? [process.execPath, tool, "trace"]
    : [process.execPath, "koukemo-ledger", "trace"];
  const result = spawnSync(command, args, { cwd: base, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, env: { ...process.env, AIDLC_PROJECT_DIR: base } });
  if (result.status !== 0) {
    console.error(`koukemo-trace: 台帳の点検に失敗しました（${result.error?.message ?? `exit ${result.status}`}）\n${result.stderr ?? ""}`);
    process.exit(1);
  }
  console.log(JSON.stringify(JSON.parse(result.stdout)));
}

if (import.meta.main) await main(process.argv.slice(2));
