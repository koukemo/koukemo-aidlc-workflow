// センサー koukemo-disclosure（K3.4、助言のみ）。AI-DLC のセンサーの実行器から
//   --stage <slug> --output-path <path>
// を受け取り、プロジェクトの公開範囲（koukemo/disclosure.json）が public なら、Git で公開されるファイルを点検する。
// 公開範囲が決まっていなければ終了コード 127（道具が使えない。AI-DLC は合格として扱う）。
// 台帳の道具（koukemo-ledger.ts）は読まない。読むと同梱した Morivyx kernel が yaml を求め、
// aidlc に組み込まれたセンサーの実行器の中では解決できずに失敗する（#69）。
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { DISCLOSURE_FILE, disclosureCheck } from "./koukemo-disclosure.ts";

// AI-DLC の組み込みの実行器は main(argv) を呼ぶ。単体の bun で起動したときは import.meta.main で呼ぶ。
export async function main(_argv: string[]): Promise<void> {
  const base = resolve(process.env.AIDLC_PROJECT_DIR ?? process.cwd());
  if (!existsSync(join(base, DISCLOSURE_FILE))) {
    console.error(`koukemo-disclosure: 公開範囲が決まっていません（${DISCLOSURE_FILE}）`);
    process.exit(127);
  }
  try {
    console.log(JSON.stringify(await disclosureCheck(base)));
  } catch (error: any) {
    console.error(`koukemo-disclosure: ${error?.code ?? ""} ${error?.message ?? error}`);
    process.exit(1);
  }
}

if (import.meta.main) await main(process.argv.slice(2));
