function createAuditMap({ frame, world, canvas, buttons, percent, nodeFor, edgeFor, nextNode, onNode, onEdge }) {
  const context = canvas.getContext("2d");
  const colors = {
    supported_by: "#275e83", challenged_by: "#9a541f", considers: "#346a5d", selects: "#346a5d",
    addresses: "#604e8b", depends_on: "#6c6284", governs: "#6c6284",
  };
  let selection = {};
  let scene;
  let source;
  let curves = [];
  let zoom = 1;
  let x = 0;
  let y = 0;
  let drag;

  function translate() {
    world.style.transform = `translate(${x}px,${y}px) scale(${zoom})`;
    percent.textContent = Math.round(zoom * 100) + "%";
    frame.dataset.zoom = String(zoom);
    frame.dataset.x = String(x);
    frame.dataset.y = String(y);
  }

  function fit() {
    if (!scene) return;
    zoom = Math.min(frame.clientWidth / scene.width, frame.clientHeight / scene.height, 1);
    x = (frame.clientWidth - scene.width * zoom) / 2;
    y = (frame.clientHeight - scene.height * zoom) / 2;
    translate();
  }

  function scaleBy(amount) {
    const next = Math.max(.45, Math.min(2.5, zoom * amount));
    const dx = frame.clientWidth / 2;
    const dy = frame.clientHeight / 2;
    x = dx - (dx - x) * next / zoom;
    y = dy - (dy - y) * next / zoom;
    zoom = next;
    translate();
  }

  function position(index, turn, small) {
    if (index < 0) return small
      ? { x: 8, y: 112, width: 85, height: 58 }
      : { x: 19, y: 131, width: 148, height: 64 };
    return small
      ? { x: 125, y: turn === 1 ? 6 + index * 64 : 269, width: 142, height: 54 }
      : { x: turn === 1 ? 263 : 501, y: 8 + index * 77, width: 179, height: 62 };
  }

  function makeCurve(link, small) {
    const backwards = !link.forward;
    const parent = link.parent;
    const child = link.child;
    const { x: px, y: py, width: pw, height: ph } = parent;
    const { x: cx, y: cy, width: cw, height: ch } = child;
    const useRightGutter = small && link.turn === 1;
    const from = [px + pw, py + ph / 2];
    const to = [useRightGutter ? cx + cw : cx, cy + ch / 2];
    const midpoint = useRightGutter ? 286 : (from[0] + to[0]) / 2;
    const path = new Path2D();
    path.moveTo(...from);
    path.bezierCurveTo(midpoint, from[1], midpoint, to[1], ...to);
    const tip = backwards ? from : to;
    const vector = [backwards || useRightGutter ? 1 : -1, 0];
    return { ...link, path, tip, vector };
  }

  function paint() {
    if (!scene) return;
    const ratio = devicePixelRatio || 1;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, scene.width, scene.height);
    for (const curve of curves) {
      const active = selection.edge === curve.edge.id || source.selected.has(curve.edge.id);
      const color = colors[curve.edge.type] ?? "#6c6284";
      context.lineWidth = active ? 3 : 1.8;
      context.strokeStyle = color;
      context.fillStyle = color;
      context.stroke(curve.path);
      const [tx, ty] = curve.tip;
      const [dx, dy] = curve.vector;
      const length = active ? 9 : 7;
      const cross = active ? 4 : 3;
      context.beginPath();
      context.moveTo(tx, ty);
      context.lineTo(tx + dx * length - dy * cross, ty + dy * length + dx * cross);
      context.lineTo(tx + dx * length + dy * cross, ty + dy * length - dx * cross);
      context.closePath();
      context.fill();
    }
  }

  function addNode(nodeId, box, routeIndex, label) {
    const node = nodeFor(nodeId);
    const control = document.createElement("button");
    const caption = document.createElement("span");
    const name = document.createElement("strong");
    control.type = "button";
    control.className = "map-node";
    control.dataset.id = nodeId;
    control.dataset.type = node.type;
    control.dataset.role = "node";
    control.setAttribute("aria-pressed", String(selection.node === nodeId));
    control.setAttribute("aria-label", label + "、" + node.label);
    control.title = node.label;
    for (const [property, value] of Object.entries(box)) {
      control.style[property === "x" ? "left" : property === "y" ? "top" : property] = value + "px";
    }
    caption.textContent = label;
    name.textContent = node.label;
    control.append(caption, name);
    control.addEventListener("click", () => onNode(nodeId, routeIndex));
    buttons.append(control);
  }

  function render(graph, reset = false) {
    source = graph;
    const small = frame.clientWidth < 500;
    const width = small ? 288 : 701;
    const height = small ? 329 : 322;
    scene = { width, height };
    const ratio = devicePixelRatio || 1;
    canvas.width = Math.ceil(width * ratio);
    canvas.height = Math.ceil(height * ratio);
    Object.assign(canvas.style, { width: width + "px", height: height + "px" });
    Object.assign(world.style, { width: width + "px", height: height + "px" });
    buttons.replaceChildren();
    const root = position(-1, 0, small);
    const entries = [];
    addNode(graph.decision, root, null, "判断");
    graph.branches.forEach((branch, index) => {
      let previous = { id: graph.decision, box: root };
      branch.edges.slice(0, 2).forEach((edgeId, turn) => {
        const edge = edgeFor(edgeId);
        const id = nextNode(previous.id, edge);
        const box = position(index, turn + 1, small);
        addNode(id, box, branch.index, turn === 0 ? branch.label : nodeFor(id).typeLabel);
        entries.push({
          parent: previous.box, child: box, forward: edge.from === previous.id, edge,
          index: branch.index, turn,
        });
        previous = { id, box };
      });
    });
    curves = entries.map(link => makeCurve(link, small));
    paint();
    if (reset) fit();
  }

  function setSelected(kind, id) {
    selection = kind === "node" ? { node: id } : { edge: id };
    for (const control of buttons.children) control.setAttribute("aria-pressed", String(control.dataset.id === selection.node));
    paint();
  }

  function inspectLine(event) {
    const box = frame.getBoundingClientRect();
    const lx = (event.clientX - box.left - frame.clientLeft - x) / zoom;
    const ly = (event.clientY - box.top - frame.clientTop - y) / zoom;
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.lineWidth = 14;
    const hit = curves.findLast(curve => context.isPointInStroke(curve.path, lx, ly));
    context.restore();
    if (hit) onEdge(hit.edge.id, hit.index);
  }

  frame.addEventListener("pointerdown", event => {
    if (event.button !== 0 || event.target.closest("button")) return;
    drag = { id: event.pointerId, clientX: event.clientX, clientY: event.clientY, x, y, moved: false };
    frame.setPointerCapture(event.pointerId);
  });
  frame.addEventListener("pointermove", event => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.clientX;
    const dy = event.clientY - drag.clientY;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    frame.classList.add("dragging");
    x = drag.x + dx;
    y = drag.y + dy;
    translate();
  });
  frame.addEventListener("pointerup", event => {
    if (drag?.id !== event.pointerId) return;
    const moved = drag.moved;
    drag = undefined;
    frame.classList.remove("dragging");
    if (!moved) inspectLine(event);
  });
  frame.addEventListener("pointercancel", () => {
    drag = undefined;
    frame.classList.remove("dragging");
  });

  const offsets = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] };
  frame.addEventListener("keydown", event => {
    if (event.target !== frame) return;
    if (event.key === "Home") fit();
    else if (event.key === "+" || event.key === "=") scaleBy(1.2);
    else if (event.key === "-") scaleBy(1 / 1.2);
    else if (offsets[event.key]) {
      const [dx, dy] = offsets[event.key];
      x += dx;
      y += dy;
      translate();
    } else return;
    event.preventDefault();
  });
  new ResizeObserver(() => {
    if (source) render(source, true);
  }).observe(frame);
  return { render, scaleBy, fit, setSelected };
}
