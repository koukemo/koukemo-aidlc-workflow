const data = JSON.parse(document.getElementById("graph-data").textContent);
const nodes = new Map(data.nodes.map(node => [node.id, node]));
const edges = new Map(data.edges.map(edge => [edge.id, edge]));
const nodeTypes = {
  decision: ["判断", "解決しようとした問いと理由です。後から見直すときの起点になります。"],
  goal: ["目的", "判断で達成したいことです。変更が目的に沿うかを点検できます。"],
  intent: ["意図", "この検討で実現したい内容です。目的と実際の変更を結び付けます。"],
  knowledge: ["知見", "資料から読み取った記述や解釈です。確かさと参照先を一緒に確認します。"],
  context: ["背景", "判断した時点の事情です。前提が今も当てはまるかを確認できます。"],
  option: ["選択肢", "当時検討した案です。選ばれた理由や見直せる代案を確認できます。"],
  artifact: ["根拠資料", "文書、変更、Issueなどの出典です。記録された版で記述を確かめられます。"],
  actor: ["関係者", "記録で扱われる主体です。誰の関与が示されているかを確認できます。"],
  plan: ["手順", "判断を進める手順です。実施や再確認の順番をたどれます。"],
  constraint: ["制約", "判断や実施に適用される条件です。満たすべき範囲を点検できます。"],
  criterion: ["判定基準", "結論を確かめる基準です。検証とのつながりを点検できます。"],
  verification: ["検証", "判定基準を確かめた結果です。方法と結果を読み直せます。"],
  observation: ["観測", "実行や利用で観測した記録です。観測した範囲を確かめられます。"],
  learning: ["学び", "観測や検証を根拠に得られた示唆です。次の判断で使う理由をたどれます。"],
  execution: ["実行", "作業の実施記録です。成果物や検証と結び付けて読めます。"],
  "external-source": ["出典", "記録が参照する資料です。参照した場所や版を確かめられます。"],
};
const edgeTypes = {
  supported_by: ["根拠にする", "参照元を確かめる資料や知見を示します。参照先の版と記述が監査の手がかりです。"],
  challenged_by: ["異論を確認", "参照元を再検討する論点を示します。未確認の理由や証拠を確認します。"],
  addresses: ["取り上げる", "参照元が扱う目的・意図・知見を示します。判断が扱った範囲を確認できます。"],
  governs: ["適用する", "参照元の判断が及ぶ文書や手順を示します。判断が変わった場合に影響を受ける記録を確認できます。"],
  considers: ["比較した", "検討の対象に入った案を示します。当時の代案を確認できます。"],
  selects: ["選んだ", "参照元が選んだ案を示します。ほかの案と比較できます。"],
  depends_on: ["前提にする", "参照元が依拠する背景を示します。今もその前提が成り立つかを確認できます。"],
};
const nodeType = type => Object.hasOwn(nodeTypes, type) ? nodeTypes[type] : [type, "台帳に記録された要素です。"];
const edgeType = type => Object.hasOwn(edgeTypes, type) ? edgeTypes[type] : [type, "台帳に記録された参照元と参照先を確認します。"];
const provenance = {
  "ai-reconstructed-trace-link": "AIが資料から復元した関係",
  "observed-and-digested": "資料の内容を確認し、検査値を記録",
  "observed-via-github-cli-without-content-digest": "GitHubで状態と参照先を確認",
  asserted: "グラフに記録された記述",
};
function provenanceLabel(method) {
  if (!method) return undefined;
  if (Object.hasOwn(provenance, method)) return provenance[method];
  if (method.startsWith("ai-")) return "AIが推定・再構成";
  if (method.startsWith("observed-")) return "資料や検査から観測";
  if (method.startsWith("derived-")) return "参照資料から読み取った記述";
  return method === "self-identified" ? "記録にある関係者の自己申告" : "グラフに記録された記述";
}
const review = { approved: "承認済み", unreviewed: "未レビュー", in_review: "レビュー中", rejected: "差し戻し" };
const get = id => document.getElementById(id);
const el = (tag, value, className) => {
  const element = document.createElement(tag);
  if (value !== undefined) element.textContent = value;
  if (className) element.className = className;
  return element;
};
function link(label, url) {
  const anchor = el("a", label);
  anchor.href = url;
  return anchor;
}
function button(label, onClick, className) {
  const item = el("button", label, className);
  item.type = "button";
  item.addEventListener("click", onClick);
  return item;
}
function field(list, label, value) {
  if (!value) return;
  const description = el("dd");
  if (typeof value === "string") description.textContent = value;
  else description.append(value);
  list.append(el("dt", label), description);
}
function artifactUrl(node) {
  try {
    const url = new URL(node.uri);
    if (url.protocol === "https:" && !url.username && !url.password) return url.href;
  } catch {}
  return null;
}
function commonDetails(details, item) {
  field(details, "記録の由来", provenanceLabel(item.provenance));
  if (item.record) field(details, "原記録", link("台帳のグラフ記録を開く", item.record));
}
function revisionDetails(item) {
  const disclosure = el("details");
  const facts = el("dl");
  field(facts, "資料に記録された版", item.version);
  field(facts, "資料の検査値", item.digest);
  field(facts, "グラフ記録の版", item.revision);
  field(facts, "記録方法の識別子", item.provenance);
  disclosure.append(el("summary", "版と検査値"), facts);
  return disclosure;
}
const nextNode = (id, edge) => edge.from === id ? edge.to : edge.from;
function connected(id) {
  return data.edges.filter(edge => edge.from === id || edge.to === id);
}
let current;
let trail = [];
let trailNodes = [];
const inspector = get("inspection");
const decisionSelector = get("decision-selector");
const map = createAuditMap({
  frame: get("map-frame"), world: get("map-world"), canvas: get("map-lines"),
  buttons: get("map-nodes"), percent: get("map-zoom"),
  nodeFor: id => ({ ...nodes.get(id), typeLabel: nodeType(nodes.get(id).type)[0] }),
  edgeFor: id => edges.get(id),
  nextNode,
  onNode(id, routeIndex) {
    if (Number.isInteger(routeIndex)) chooseRoute(routeIndex);
    showNode(id);
    get("map-nodes").querySelector('button[aria-pressed="true"]')?.focus({ preventScroll: true });
  },
  onEdge(id, routeIndex) {
    if (Number.isInteger(routeIndex)) chooseRoute(routeIndex);
    showEdge(id);
  },
});
get("map-in").addEventListener("click", () => map.scaleBy(1.2));
get("map-out").addEventListener("click", () => map.scaleBy(1 / 1.2));
get("map-fit").addEventListener("click", map.fit);

function press(kind, id) {
  for (const item of get("route").querySelectorAll("button")) {
    item.setAttribute("aria-pressed", String(item.dataset.role === kind && item.dataset.id === id));
  }
  map.setSelected(kind, id);
}
function renderNeighbors(node) {
  const links = connected(node.id);
  const inbound = links.filter(edge => edge.to === node.id).length;
  get("neighbor-title").textContent = node.label + "に接続する関係（入る " + inbound + "件、出る " + (links.length - inbound) + "件）";
  const list = el("div");
  for (const edge of links) {
    const other = nodes.get(nextNode(node.id, edge));
    const direction = edge.from === node.id ? "出る → " : "入る ← ";
    const label = direction + edgeType(edge.type)[0] + "　" + other.label;
    list.append(button(label, () => {
      const at = trailNodes.indexOf(node.id);
      const existing = trailNodes.slice(0, at + 1).indexOf(other.id);
      const extension = existing >= 0 ? trail.slice(0, existing) : [...trail.slice(0, at), edge.id];
      const control = get("route-picker");
      if (!control.querySelector('option[value="picked"]')) {
        const option = el("option", "選んだノードからたどる");
        option.value = "picked";
        control.append(option);
      }
      control.value = "picked";
      drawRoute(extension, false);
      showNode(other.id);
      get("route").querySelector('button[aria-pressed="true"]')?.focus({ preventScroll: true });
      inspector.scrollIntoView({ block: "nearest" });
    }));
  }
  get("neighbor-content").replaceChildren(links.length ? list : el("p", "このノードに接続する関係は0件です。"));
}
function showNode(id) {
  const node = nodes.get(id);
  press("node", id);
  const details = el("dl");
  const [type, role] = nodeType(node.type);
  inspector.replaceChildren(el("p", type, "eyeline"), el("h2", node.label), el("p", role));
  field(details, node.type === "decision" ? "記録された理由" : "記録の内容", node.detail);
  field(details, "台帳での確認状態", review[node.review] ?? node.review);
  const url = artifactUrl(node);
  if (url) field(details, "参照資料", link("資料を開く", url));
  else field(details, "参照資料", node.uri);
  commonDetails(details, node);
  inspector.append(details, revisionDetails(node));
  renderNeighbors(node);
}
function showEdge(id) {
  const edge = edges.get(id);
  press("edge", id);
  const [label, role] = edgeType(edge.type);
  const details = el("dl");
  const source = nodes.get(edge.from);
  const target = nodes.get(edge.to);
  inspector.replaceChildren(el("p", "関係", "eyeline"), el("h2", label), el("p", role));
  field(details, "参照元", source.label);
  field(details, "参照先", target.label);
  field(details, "関係の識別子", edge.type);
  commonDetails(details, edge);
  inspector.append(details, revisionDetails(edge));
}
function drawRoute(ids, defaultSelection = true) {
  trail = ids;
  const route = get("route");
  const active = [current.decision];
  for (const id of ids) active.push(nextNode(active.at(-1), edges.get(id)));
  trailNodes = active;
  const content = [];
  active.forEach((id, index) => {
    if (index > 0) {
      const edge = edges.get(ids[index - 1]);
      const forward = edge.from === active[index - 1];
      const control = button(undefined, () => showEdge(edge.id), "route-edge");
      control.dataset.role = "edge";
      control.dataset.id = edge.id;
      control.setAttribute("aria-label", nodes.get(edge.from).label + "から" + nodes.get(edge.to).label + "への関係、" + edgeType(edge.type)[0]);
      const horizontal = el("span", forward ? "→" : "←", "arrow arrow-horizontal");
      const vertical = el("span", forward ? "↓" : "↑", "arrow arrow-vertical");
      horizontal.setAttribute("aria-hidden", "true");
      vertical.setAttribute("aria-hidden", "true");
      control.append(horizontal, vertical, el("span", edgeType(edge.type)[0]));
      content.push(control);
    }
    const node = nodes.get(id);
    const control = button(undefined, () => showNode(id), "route-node");
    control.dataset.role = "node";
    control.dataset.id = id;
    control.dataset.type = node.type;
    control.append(el("span", nodeType(node.type)[0]), el("strong", node.label));
    content.push(control);
  });
  route.dataset.long = String(active.length > 3);
  route.replaceChildren(...content);
  get("route-foot").textContent = "この経路の関係は" + trail.length + "件。選んだ判断に直接つながる関係は全" + connected(current.decision).length + "件です。";
  renderMap();
  if (defaultSelection) showNode(active.at(-1));
}
function renderMap() {
  const activeEdge = trail[0];
  const featured = new Map();
  for (const [index, route] of current.choices.entries()) {
    const first = route.edges[0];
    if (first && !featured.has(first) && featured.size < 4) featured.set(first, { ...route, index });
  }
  const selectedIndex = Number(get("route-picker").value);
  const branches = [...featured.values()].map(route => {
    if (route.edges[0] !== activeEdge) return { ...route, edges: route.edges.slice(0, 1) };
    const selected = Number.isInteger(selectedIndex) ? current.choices[selectedIndex] : route;
    return { ...route, label: selected?.label ?? route.label, index: selected?.edges[0] === activeEdge ? selectedIndex : null, edges: trail };
  });
  if (activeEdge && !branches.some(branch => branch.edges[0] === activeEdge)) {
    const active = { label: edgeType(edges.get(activeEdge).type)[0], index: null, edges: trail };
    if (branches.length === 4) branches[3] = active;
    else branches.push(active);
  }
  map.render({ decision: current.decision, branches, selected: new Set(trail) });
}
function chooseRoute(index) {
  const chooser = get("route-picker");
  chooser.value = String(index);
  drawRoute(current.choices[index].edges);
}
function chooseDecision(index) {
  const choice = data.cases[index];
  const decision = nodes.get(choice.decision);
  current = {
    ...choice,
    choices: [...choice.routes, ...connected(decision.id).map(edge => ({
      label: edgeType(edge.type)[0] + "　" + nodes.get(nextNode(decision.id, edge)).label,
      edges: [edge.id],
    }))],
  };
  decisionSelector.value = String(index);
  get("decision-prev").disabled = index === 0;
  get("decision-next").disabled = index === data.cases.length - 1;
  get("question").textContent = choice.question;
  get("review").textContent = choice.status;
  get("review").classList.toggle("attention", choice.attention);
  for (const key of ["conclusion", "check", "value"]) get(key).textContent = choice[key];
  const select = get("route-picker");
  select.replaceChildren(...current.choices.map((route, index) => {
    const option = el("option", route.label);
    option.value = String(index);
    return option;
  }));
  select.onchange = () => {
    if (select.value !== "picked") chooseRoute(Number(select.value));
  };
  get("neighbors").open = false;
  if (current.choices.length) chooseRoute(0);
  else drawRoute([]);
  map.fit();
}
decisionSelector.replaceChildren(...data.cases.map((choice, index) => {
  const option = el("option", nodes.get(choice.decision).label);
  option.value = String(index);
  return option;
}));
decisionSelector.addEventListener("change", () => chooseDecision(Number(decisionSelector.value)));
get("decision-prev").addEventListener("click", () => chooseDecision(Number(decisionSelector.value) - 1));
get("decision-next").addEventListener("click", () => chooseDecision(Number(decisionSelector.value) + 1));
for (const [label, meaning] of [...Object.values(nodeTypes), ...Object.values(edgeTypes)]) {
  const group = el("div");
  group.append(el("dt", label), el("dd", meaning));
  get("legend").append(group);
}
const sources = get("provenance");
sources.append(el("p", data.nodes.length + "ノード・" + data.edges.length + "関係。台帳の保存版 " + data.revision + "。"));
sources.append(el("p", "根の検査値 " + data.root));
chooseDecision(0);
