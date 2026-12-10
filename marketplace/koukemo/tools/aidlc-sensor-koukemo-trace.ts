// センサー koukemo-trace（K3.3、助言のみ）。AI-DLC のセンサーの実行器から
//   --stage <slug> --output-path <path>
// を受け取り、プロジェクト（作業フォルダ）の台帳と提案を点検して、結果の JSON を標準出力に書く。
// 台帳がなければ終了コード 127（道具が使えない。AI-DLC は合格として扱う）。
import { existsSync } from "node:fs";
import { join } from "node:path";
import { LEDGER_MANIFEST, defaultPaths, traceReport } from "./koukemo-ledger.ts";

const paths = defaultPaths();
if (!existsSync(join(paths.ledger, LEDGER_MANIFEST))) {
  console.error(`koukemo-trace: 台帳がありません（${paths.ledger}）`);
  process.exit(127);
}
try {
  const report = await traceReport(paths.ledger, paths.proposals);
  console.log(JSON.stringify(report));
} catch (error: any) {
  console.error(`koukemo-trace: ${error?.code ?? ""} ${error?.message ?? error}`);
  process.exit(1);
}
