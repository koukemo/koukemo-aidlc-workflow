import { readFile, realpath, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";

const FORMAT = "koukemo.audit-guide/0.1";
const UUID = /^urn:uuid:([a-f0-9-]{36})$/;
const ROOT = /^sha256:[a-f0-9]{64}$/;
const reviewLabels: Record<string, string> = {
  approved: "台帳で承認済み",
  unreviewed: "台帳では未レビュー",
  in_review: "台帳でレビュー中",
  rejected: "台帳で差し戻し",
};

type GraphRecord = {
  id: string;
  kind: "entity" | "relation";
  type: string;
  revision: string;
  reviewState?: string;
  lifecycle?: string;
  attributes: Record<string, unknown>;
  provenance?: { method?: string };
};

type GraphPackage = {
  revision: { id: string; rootDigest: string };
  calculatedRootDigest: string;
  elements: GraphRecord[];
};

type AuditNode = {
  id: string;
  type: string;
  label: string;
  detail?: string;
  uri?: string;
  version?: string;
  digest?: string;
  review?: string;
  lifecycle?: string;
  revision: string;
  provenance?: string;
};

type AuditEdge = {
  id: string;
  type: string;
  from: string;
  to: string;
  revision: string;
  provenance?: string;
};

type LedgerIndex = {
  revision: string;
  rootDigest: string;
  nodes: AuditNode[];
  edges: AuditEdge[];
};

class AuditReportError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

const text = (value: unknown) => typeof value === "string" && value.trim() ? value.trim() : undefined;

const attributesByType: Record<string, [string, string?]> = {
  "core.actor": ["name"],
  "core.artifact": ["uri", "artifactKind"],
  "core.constraint": ["rule", "condition"],
  "core.context": ["scope", "environment"],
  "core.criterion": ["evaluationRule", "method"],
  "core.decision": ["question", "rationale"],
  "core.execution": ["outcome", "executedAt"],
  "core.external-source": ["externalId", "system"],
  "core.goal": ["statement", "motivation"],
  "core.intent": ["motivation", "interpretation"],
  "core.knowledge": ["claim", "epistemicState"],
  "core.learning": ["insight", "recommendedChange"],
  "core.observation": ["method", "value"],
  "core.option": ["description", "tradeoffs"],
  "core.plan": ["actions", "stopConditions"],
  "core.verification": ["method", "result"],
};

export function auditIndex(graph: GraphPackage): LedgerIndex {
  if (!ROOT.test(graph.calculatedRootDigest) || graph.revision.rootDigest !== graph.calculatedRootDigest) {
    throw new AuditReportError("AUDIT_GRAPH_INVALID", "台帳の根の検査値を照合できません。");
  }
  const nodes: AuditNode[] = [];
  const edges: AuditEdge[] = [];
  for (const element of graph.elements) {
    const attrs = element.attributes;
    const base = { id: element.id, type: element.type, revision: element.revision, provenance: text(element.provenance?.method) };
    if (element.kind === "entity") {
      const [title, detail] = attributesByType[element.type] ?? ["name", "description"];
      nodes.push({
        ...base,
        label: text(attrs[title]) ?? text(attrs.title) ?? text(attrs.uri) ?? text(attrs.description) ?? element.type,
        detail: (detail && text(attrs[detail])) || undefined,
        uri: text(attrs.uri),
        version: text(attrs.externalVersion) ?? text(attrs.version),
        digest: text(attrs.digest),
        review: element.reviewState,
        lifecycle: element.lifecycle,
      });
    } else {
      const from = text(attrs.source);
      const to = text(attrs.target);
      if (!from || !to) throw new AuditReportError("AUDIT_GRAPH_INVALID", `関係の向きを読めません（${element.id}）。`);
      edges.push({ ...base, type: text(attrs.predicate) ?? element.type, from, to });
    }
  }
  const ids = new Set(nodes.map(node => node.id));
  if (edges.some(edge => !ids.has(edge.from) || !ids.has(edge.to))) {
    throw new AuditReportError("AUDIT_GRAPH_INVALID", "台帳に参照元または参照先を持たない関係があります。");
  }
  return { revision: graph.revision.id, rootDigest: graph.calculatedRootDigest, nodes, edges };
}

function object(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  throw new AuditReportError("AUDIT_GUIDE_INVALID", "根拠マップの説明にオブジェクトが必要です。");
}

function required(value: unknown, label: string) {
  const result = text(value);
  if (!result) throw new AuditReportError("AUDIT_GUIDE_INVALID", `説明に ${label} が必要です。`);
  return result;
}

function resolveGuide(index: LedgerIndex, source: unknown) {
  const guide = object(source);
  if (guide.format !== FORMAT || !Array.isArray(guide.cases) || !guide.cases.length) {
    throw new AuditReportError("AUDIT_GUIDE_INVALID", `${FORMAT} と1件以上の cases を指定してください。`);
  }
  if (guide.graphRoot !== index.rootDigest) {
    throw new AuditReportError("AUDIT_GRAPH_CHANGED", "説明が参照する検査値と台帳の根が異なります。audit-index を取得し直してください。");
  }
  const nodes = new Map(index.nodes.map(node => [node.id, node]));
  const edges = new Map(index.edges.map(edge => [edge.id, edge]));
  return guide.cases.map(input => {
    const entry = object(input);
    const decision = required(entry.record, "record");
    const node = nodes.get(decision);
    if (!node) throw new AuditReportError("AUDIT_GUIDE_INVALID", `台帳にあるノードを record に指定してください（${decision}）。`);
    if (!Array.isArray(entry.routes)) throw new AuditReportError("AUDIT_GUIDE_INVALID", "routes の配列が必要です。");
    const routes = entry.routes.map(trail => {
      const route = object(trail);
      const label = required(route.label, "routes.label");
      if (!Array.isArray(route.edges) || !route.edges.length) {
        throw new AuditReportError("AUDIT_GUIDE_INVALID", "routes.edges に1件以上の関係を指定してください。");
      }
      let cursor = decision;
      const links = route.edges.map(reference => {
        const id = required(reference, "routes.edges");
        const edge = edges.get(id);
        if (!edge || (edge.from !== cursor && edge.to !== cursor)) {
          throw new AuditReportError("AUDIT_GUIDE_INVALID", `台帳上でつながる関係を順に指定してください（${id}）。`);
        }
        cursor = edge.from === cursor ? edge.to : edge.from;
        return id;
      });
      return { label, edges: links };
    });
    return {
      decision,
      question: required(entry.question, "question"),
      conclusion: required(entry.conclusion, "conclusion"),
      check: required(entry.check, "check"),
      value: required(entry.value, "value"),
      status: (node.review && reviewLabels[node.review]) || "台帳に記録",
      attention: node.review !== "approved",
      routes,
    };
  });
}

function recordReference(ledger: string, outputDir: string, id: string, kind: "entities" | "relations") {
  const uuid = id.match(UUID)?.[1];
  if (!uuid) return undefined;
  const packageDir = basename(ledger) === ".morivyx" ? ledger : join(ledger, ".morivyx");
  const path = relative(outputDir, join(packageDir, "graph", kind, uuid + ".yaml"));
  return "./" + path.split(sep).map(encodeURIComponent).join("/");
}

export async function writeAuditReport(index: LedgerIndex, guide: unknown, ledger: string, output: string) {
  const cases = resolveGuide(index, guide);
  const [ledgerDir, parent] = await Promise.all([realpath(ledger), realpath(dirname(output))]);
  const fromLedger = relative(ledgerDir, parent);
  if (!fromLedger || (!isAbsolute(fromLedger) && fromLedger !== ".." && !fromLedger.startsWith(".." + sep))) {
    throw new AuditReportError("AUDIT_OUTPUT_INVALID", "出力先には台帳の外にあるフォルダを指定してください。");
  }
  if (!output.endsWith(".html")) throw new AuditReportError("AUDIT_OUTPUT_INVALID", "出力ファイルの拡張子は .html を指定してください。");
  const data = {
    revision: index.revision,
    root: index.rootDigest,
    cases,
    nodes: index.nodes.map(node => ({
      ...node,
      type: node.type.replace(/^core\./, ""),
      record: recordReference(ledgerDir, parent, node.id, "entities"),
    })),
    edges: index.edges.map(edge => ({
      ...edge,
      type: edge.type.replace(/^core\./, ""),
      record: recordReference(ledgerDir, parent, edge.id, "relations"),
    })),
  };
  const [template, map, view] = await Promise.all(
    ["koukemo-audit-report.html", "koukemo-audit-map.js", "koukemo-audit-view.js"].map(name =>
      readFile(new URL(name, import.meta.url), "utf8")),
  );
  const json = JSON.stringify(data).replaceAll("<", "\\u003c");
  const html = template
    .replace("__MORIVYX_GRAPH_DATA__", () => json)
    .replace("__MORIVYX_GRAPH_SCRIPT__", () => map + "\n" + view);
  const path = join(parent, basename(output));
  try {
    await writeFile(path, html, { flag: "wx", mode: 0o600 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    throw new AuditReportError("AUDIT_OUTPUT_EXISTS", "出力先にファイルがあります。新しい名前を指定してください。");
  }
  return { path, revision: index.revision, rootDigest: index.rootDigest, cases: cases.length };
}
