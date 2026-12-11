// 公開範囲（K0.2）と公開前の点検（K3.4）。
// - 区分と除外は <project>/koukemo/disclosure.json に置く（公開してよい内容だけ）
// - 禁止語句は <project>/koukemo/local/disclosure-terms.txt に人が書く。この場所は自身の .gitignore で Git から外す
// - 点検は Git で公開されるファイル（追跡中と、無視されていない未追跡のもの）を読む。見つけた文字列は伏せて返す
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join, sep } from "node:path";

export const DISCLOSURE_FORMAT = "koukemo.disclosure/0.1";
export const DISCLOSURE_FILE = join("koukemo", "disclosure.json");
export const LOCAL_DIR = join("koukemo", "local");
export const TERMS_FILE = join(LOCAL_DIR, "disclosure-terms.txt");
const MAX_FILE_BYTES = 1024 * 1024;
const MAX_FILES = 20000;

export type Visibility = "public" | "private";
export type AllowEntry = { match: string; path?: string; reason: string };
export type Disclosure = { format: string; visibility: Visibility; allow: AllowEntry[] };

export class DisclosureError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

function validate(value: any): Disclosure {
  if (value?.format !== DISCLOSURE_FORMAT) throw new DisclosureError("DISCLOSURE_INVALID", `format は ${DISCLOSURE_FORMAT} にします。`);
  if (value.visibility !== "public" && value.visibility !== "private") {
    throw new DisclosureError("DISCLOSURE_INVALID", "visibility は public か private にします。");
  }
  const allow = value.allow ?? [];
  if (!Array.isArray(allow) || allow.some((a: any) => typeof a?.match !== "string" || !a.match || typeof a?.reason !== "string" || !a.reason.trim()
    || (a.path !== undefined && typeof a.path !== "string"))) {
    throw new DisclosureError("DISCLOSURE_INVALID", "allow の各項目には match と、空でない reason が要ります（path は任意）。");
  }
  return { format: DISCLOSURE_FORMAT, visibility: value.visibility, allow };
}

export async function readDisclosure(base: string): Promise<Disclosure | null> {
  const file = join(base, DISCLOSURE_FILE);
  if (!existsSync(file)) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(await readFile(file, "utf8"));
  } catch {
    throw new DisclosureError("DISCLOSURE_INVALID", `${DISCLOSURE_FILE} を JSON として読めません。`);
  }
  return validate(parsed);
}

/** 禁止語句。空行と # で始まる行は読まない。大文字と小文字は区別しない。 */
export function readTerms(base: string): string[] {
  const file = join(base, TERMS_FILE);
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8").split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith("#"));
}

/** 禁止語句の置き場所を作り、Git から外す（中身は人が書く）。 */
async function ensureLocalDir(base: string) {
  await mkdir(join(base, LOCAL_DIR), { recursive: true });
  const ignore = join(base, LOCAL_DIR, ".gitignore");
  if (!existsSync(ignore)) await writeFile(ignore, "# 公開しない。禁止語句など、この場所のものは Git に入れない\n*\n");
  const terms = join(base, TERMS_FILE);
  if (!existsSync(terms)) {
    await writeFile(terms, "# 公開されるファイルに現れてはならない語句（取引先名、社内のプロジェクト名・ホスト名など）を1行に1つ書く\n");
  }
}

/** 区分を決める（K0.2）。除外（allow）は保つ。 */
export async function setVisibility(base: string, visibility: string) {
  if (visibility !== "public" && visibility !== "private") throw new DisclosureError("DISCLOSURE_INVALID", "--set には public か private を渡します。");
  const current = await readDisclosure(base);
  const next: Disclosure = { format: DISCLOSURE_FORMAT, visibility, allow: current?.allow ?? [] };
  await mkdir(join(base, "koukemo"), { recursive: true });
  await writeFile(join(base, DISCLOSURE_FILE), `${JSON.stringify(next, null, 2)}\n`);
  await ensureLocalDir(base);
  return disclosureStatus(base);
}

export async function disclosureStatus(base: string) {
  const current = await readDisclosure(base);
  return {
    defined: current !== null,
    ...(current ? { visibility: current.visibility, allow: current.allow } : {}),
    file: DISCLOSURE_FILE.split(sep).join("/"),
    terms_file: TERMS_FILE.split(sep).join("/"),
    terms_count: readTerms(base).length,
  };
}

/** Git で公開されるファイル。Git が使えなければ、.git・node_modules を除いてたどる。 */
/**
 * AI-DLC とそのプラグインが導入したファイル（tools/data の aidlc-manifest.json と plugin-owned-*.json に
 * パスと SHA-256 がある）。利用者の書いたものではなく、上流の試験用の値や同梱した依存の作者表示を含むので、
 * 記録どおりの内容のままなら点検しない。書き換えられていれば点検する（#69）。
 */
function installedFiles(base: string): Map<string, string> {
  const installed = new Map<string, string>();
  let roots: string[] = [];
  try {
    roots = readdirSync(base, { withFileTypes: true }).filter((e) => e.isDirectory() && e.name.startsWith(".") && e.name !== ".git").map((e) => e.name);
  } catch {
    return installed;
  }
  for (const root of roots) {
    const data = join(base, root, "tools", "data");
    if (!existsSync(data)) continue;
    for (const name of readdirSync(data)) {
      if (name !== "aidlc-manifest.json" && !/^plugin-owned-.+\.json$/.test(name)) continue;
      try {
        const record = JSON.parse(readFileSync(join(data, name), "utf8"));
        if (record?.files && !Array.isArray(record.files)) {
          for (const [path, digest] of Object.entries(record.files)) if (typeof digest === "string") installed.set(path, digest);
        } else if (Array.isArray(record?.files)) {
          for (const entry of record.files) if (typeof entry?.path === "string" && typeof entry?.sha256 === "string") installed.set(entry.path, entry.sha256);
        }
      } catch {
        // 読めない記録は使わない（点検する側に倒す）
      }
    }
  }
  return installed;
}

async function publishedFiles(base: string): Promise<string[]> {
  const git = Bun.spawnSync(["git", "-C", base, "ls-files", "-z", "--cached", "--others", "--exclude-standard"], { stderr: "pipe" });
  let files: string[];
  if (git.exitCode === 0) {
    files = git.stdout.toString().split("\0").filter(Boolean);
  } else {
    files = [];
    const walk = async (dir: string) => {
      for (const entry of await readdir(join(base, dir), { withFileTypes: true })) {
        if (files.length >= MAX_FILES) return;
        const path = dir ? `${dir}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          if (![".git", "node_modules"].includes(entry.name)) await walk(path);
        } else if (entry.isFile()) files.push(path);
      }
    };
    await walk("");
  }
  const local = `${LOCAL_DIR.split(sep).join("/")}/`;
  return [...new Set(files)].filter((f) => !f.startsWith(local)).sort().slice(0, MAX_FILES);
}

type Rule = { kind: string; pattern: RegExp; skip?: (text: string) => boolean };

// 例示用のドメイン（RFC 2606・6761）と、個人に結び付かない送信専用の宛先は数えない
const exampleDomain = /(^|\.)(example\.(com|org|net)|[a-z0-9-]+\.(example|test|invalid|localhost)|users\.noreply\.github\.com)$/i;
// 「名前@版.拡張子」のようなファイル名（例：schema@0.2.yaml）はメールアドレスとして数えない
const fileExtension = /\.(ya?ml|json[c5]?|md|mdx|txt|toml|lock|ts|tsx|js|mjs|cjs|py|sh|html?|css|svg|png|jpe?g|gif|zip|gz|tgz)$/i;
const RULES: Rule[] = [
  {
    kind: "メールアドレス",
    pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g,
    skip: (text) => {
      const [local, domain] = text.split("@");
      return exampleDomain.test(domain) || fileExtension.test(domain) || /^(no-?reply|git)$/i.test(local);
    },
  },
  { kind: "内部のホスト名", pattern: /\b[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9-]+)*\.(?:internal|corp|lan|intranet|home\.arpa)\b/gi },
  { kind: "プライベートIP", pattern: /\b(?:10\.\d{1,3}|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b/g },
  { kind: "秘密情報らしい文字列（AWSのアクセスキー）", pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
  { kind: "秘密情報らしい文字列（GitHubのトークン）", pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})\b/g },
  { kind: "秘密情報らしい文字列（APIキー）", pattern: /\b(?:sk-(?:ant-)?[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{35}|xox[abprs]-[A-Za-z0-9-]{10,})\b/g },
  { kind: "秘密情報らしい文字列（秘密鍵）", pattern: /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/g },
];

/**
 * 見つけた文字列は記録に残るので伏せる。伏せた文字列は、どの規則にも当たらない形にする
 * （センサーの出力が記録に入り、次の点検で再び見つかることを避ける）。
 */
export function mask(kind: string, text: string): string {
  if (kind === "メールアドレス") {
    const [local, domain] = text.split("@");
    return `${local.slice(0, 1)}***@${domain}`;
  }
  if (kind === "内部のホスト名") return `${text.slice(0, 1)}***${text.slice(text.lastIndexOf("."))}`;
  if (kind === "プライベートIP") return `${text.split(".")[0]}.***`;
  return `${text.slice(0, 4)}***`;
}

/**
 * 公開前の点検（K3.4）。private や未定義なら点検しない（skipped）。
 * findings は「パス:行 種類: 伏せた文字列」。禁止語句は語句そのものを出さず、番号で示す。
 */
export async function disclosureCheck(base: string, options: { include?: string[] } = {}) {
  const current = await readDisclosure(base);
  if (!current || current.visibility !== "public") {
    return { pass: true, skipped: true, visibility: current?.visibility ?? "undefined", findings: [], findings_count: 0, scanned_files: 0, allowed: 0 };
  }
  const terms = readTerms(base);
  // 除外の一覧にある文字列は、一覧そのもの（disclosure.json）の中では path に関わらず除く
  const self = DISCLOSURE_FILE.split(sep).join("/");
  const allowed = (path: string, text: string) =>
    current.allow.some((a) => a.match.toLowerCase() === text.toLowerCase()
      && (!a.path || path === self || path === a.path || path.startsWith(`${a.path.replace(/\/$/, "")}/`)));
  const findings: string[] = [];
  let scanned = 0;
  let allowedCount = 0;
  let installedCount = 0;
  const installed = installedFiles(base);
  // include：リポジトリの外のテキスト（履歴の差分など）も同じ規則で読む。パスはそのまま出す
  // include で明示したものは大きさの上限をかけない（履歴の差分は大きくなる）
  const included = new Set(options.include ?? []);
  const targets = [...(await publishedFiles(base)).map((path) => [path, join(base, path)]), ...[...included].map((file) => [file, file])];
  for (const [path, full] of targets) {
    let size: number;
    try {
      const info = statSync(full);
      if (!info.isFile()) continue;
      size = info.size;
    } catch {
      continue; // 削除済みで、まだ索引にあるもの
    }
    if (size > MAX_FILE_BYTES && !included.has(full)) continue;
    const bytes = readFileSync(full);
    if (bytes.subarray(0, 8000).includes(0)) continue; // バイナリ
    const recorded = installed.get(path);
    if (recorded && recorded === `sha256:${createHash("sha256").update(bytes).digest("hex")}`) {
      installedCount += 1;
      continue;
    }
    scanned += 1;
    const lines = bytes.toString("utf8").split(/\r?\n/);
    lines.forEach((line, index) => {
      for (const rule of RULES) {
        for (const match of line.matchAll(rule.pattern)) {
          const text = match[0];
          if (rule.skip?.(text)) continue;
          if (allowed(path, text)) {
            allowedCount += 1;
            continue;
          }
          findings.push(`${path}:${index + 1} ${rule.kind}: ${mask(rule.kind, text)}`);
        }
      }
      const lower = line.toLowerCase();
      terms.forEach((term, n) => {
        if (lower.includes(term.toLowerCase())) findings.push(`${path}:${index + 1} 禁止語句${n + 1}（${TERMS_FILE.split(sep).join("/")}の${n + 1}番目）`);
      });
    });
  }
  return {
    pass: findings.length === 0, skipped: false, visibility: current.visibility,
    findings, findings_count: findings.length, scanned_files: scanned, allowed: allowedCount, installed_unchanged: installedCount, terms_count: terms.length,
  };
}
