// センサー koukemo-disclosure（K3.4、助言のみ）。AI-DLC のセンサーの実行器から
//   --stage <slug> --output-path <path>
// を受け取り、プロジェクトの公開範囲（koukemo/disclosure.json）が public なら、Git で公開されるファイルを点検する。
// 公開範囲が決まっていなければ終了コード 127（道具が使えない。AI-DLC は合格として扱う）。
import { existsSync } from "node:fs";
import { join } from "node:path";
import { DISCLOSURE_FILE, disclosureCheck } from "./koukemo-disclosure.ts";
import { projectDir } from "./koukemo-ledger.ts";

const base = projectDir();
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
