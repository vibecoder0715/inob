// Halloween set dressing around Dr. Bonez: a glowing moon and bats behind him; cobwebs, a dangling
// spider, a floating ghost, jack-o'-lanterns and a "R.I.P. Homework" tombstone in front. Pure
// decoration: aria-hidden, click-through, built from DOM/SVG nodes (no innerHTML). CSS animates it
// and turns the animation off for reduced motion.
const NS = "http://www.w3.org/2000/svg";
type Attrs = Record<string, string | number>;
type Node = [tag: string, attrs: Attrs, children?: Node[]];

function svg(doc: Document, cls: string, viewBox: string, nodes: Node[]): SVGSVGElement {
  const root = doc.createElementNS(NS, "svg");
  root.setAttribute("class", cls);
  root.setAttribute("viewBox", viewBox);
  root.setAttribute("aria-hidden", "true");
  root.setAttribute("focusable", "false");
  const build = (parent: Element, list: Node[]) => {
    for (const [tag, attrs, kids] of list) {
      const el = doc.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
      parent.appendChild(el);
      if (kids) build(el, kids);
    }
  };
  build(root, nodes);
  return root;
}

function div(doc: Document, cls: string, text?: string): HTMLDivElement {
  const el = doc.createElement("div");
  el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}

const BAT: Node[] = [
  ["g", { class: "bz-bat__wings" }, [
    ["path", { d: "M50 14 C47 8 44 6 42 9 L40 3 L38 11 C30 6 16 4 2 12 C10 14 14 20 15 28 C21 23 27 24 31 30 C35 25 41 25 45 32 L50 38 L55 32 C59 25 65 25 69 30 C73 24 79 23 85 28 C86 20 90 14 98 12 C84 4 70 6 62 11 L60 3 L58 9 C56 6 53 8 50 14 Z", fill: "#170b26" }],
  ]],
  ["circle", { cx: 46.5, cy: 15, r: 1.8, fill: "#ffb347" }],
  ["circle", { cx: 53.5, cy: 15, r: 1.8, fill: "#ffb347" }],
];

function pumpkin(face: "grin" | "wink"): Node[] {
  const eyes: Node[] = face === "wink"
    ? [["path", { d: "M32 54 L45 40 L52 57 Z", class: "bz-carve" }], ["path", { d: "M67 50 Q77 41 87 50", fill: "none", stroke: "#3b1200", "stroke-width": 5, "stroke-linecap": "round" }]]
    : [["path", { d: "M32 55 L44 40 L52 57 Z", class: "bz-carve" }], ["path", { d: "M68 57 L76 40 L88 55 Z", class: "bz-carve" }]];
  return [
    ["path", { d: "M55 22 C54 11 58 4 67 2 L69 8 C63 10 62 15 63 22 Z", fill: "#4c6b1f" }],
    ["path", { d: "M65 10 C73 5 82 8 84 15", fill: "none", stroke: "#6b8f2a", "stroke-width": 3, "stroke-linecap": "round" }],
    ["ellipse", { cx: 60, cy: 62, rx: 55, ry: 40, fill: "#f26a12", stroke: "#9a3a06", "stroke-width": 2 }],
    ["ellipse", { cx: 35, cy: 62, rx: 27, ry: 38, fill: "#ff8424", stroke: "#b8480a", "stroke-width": 1.5 }],
    ["ellipse", { cx: 85, cy: 62, rx: 27, ry: 38, fill: "#ff8424", stroke: "#b8480a", "stroke-width": 1.5 }],
    ["ellipse", { cx: 60, cy: 62, rx: 22, ry: 40, fill: "#ff9638", stroke: "#b8480a", "stroke-width": 1.5 }],
    ...eyes,
    ["path", { d: "M58 60 L62 60 L60 66 Z", class: "bz-carve" }],
    ["path", { d: "M28 70 Q60 98 92 70 L84 73 L79 80 L72 75 L66 84 L60 77 L54 84 L48 75 L41 80 L36 73 Z", class: "bz-carve" }],
    ...(face === "wink" ? [["ellipse", { cx: 66, cy: 84, rx: 6, ry: 5, fill: "#ff5f8f" }] as Node] : []),
  ];
}

const SPIDER: Node[] = [
  ...["M24 30 Q12 21 5 28", "M24 33 Q9 31 3 38", "M25 36 Q12 42 8 51", "M26 39 Q18 48 16 57"].flatMap((d): Node[] => [
    ["path", { d, fill: "none", stroke: "#150b20", "stroke-width": 3, "stroke-linecap": "round" }],
    ["path", { d, fill: "none", stroke: "#150b20", "stroke-width": 3, "stroke-linecap": "round", transform: "translate(60 0) scale(-1 1)" }],
  ]),
  ["ellipse", { cx: 30, cy: 37, rx: 10.5, ry: 12.5, fill: "#150b20" }],
  ["circle", { cx: 30, cy: 24, r: 7.5, fill: "#150b20" }],
  ["circle", { cx: 26.6, cy: 22.5, r: 3.6, fill: "#fff" }],
  ["circle", { cx: 33.6, cy: 22.5, r: 3.6, fill: "#fff" }],
  ["g", { class: "bz-spider__pupils" }, [
    ["circle", { cx: 27, cy: 23.2, r: 1.7, fill: "#000" }],
    ["circle", { cx: 34, cy: 23.2, r: 1.7, fill: "#000" }],
  ]],
  ["path", { d: "M26.5 27.5 Q30 30.5 33.5 27.5", fill: "none", stroke: "#fff", "stroke-width": 1.1, "stroke-linecap": "round" }],
  ["path", { d: "M25 41 L35 41 M26 45 L34 45", stroke: "#ff7518", "stroke-width": 1.6, "stroke-linecap": "round" }],
];

const GHOST: Node[] = [
  ["path", { d: "M32 2 C15 2 6 15 6 32 L6 70 L14 63 L22 71 L32 63 L42 71 L50 63 L58 70 L58 32 C58 15 49 2 32 2 Z", fill: "#f4efff", stroke: "#b9a4ff", "stroke-width": 2 }],
  ["ellipse", { cx: 24, cy: 30, rx: 4, ry: 6, fill: "#2a1840" }],
  ["ellipse", { cx: 40, cy: 30, rx: 4, ry: 6, fill: "#2a1840" }],
  ["ellipse", { cx: 32, cy: 46, rx: 5, ry: 7, fill: "#2a1840" }],
  ["circle", { cx: 17, cy: 40, r: 3.5, fill: "#ffb3d1" }],
  ["circle", { cx: 47, cy: 40, r: 3.5, fill: "#ffb3d1" }],
];

/** Radial threads from the corner plus sagging rings: a corner cobweb. */
function cobweb(): Node[] {
  const R = 150, angles = [0, 22.5, 45, 67.5, 90].map((a) => (a * Math.PI) / 180);
  const at = (r: number, a: number) => [r * Math.cos(a), r * Math.sin(a)] as const;
  const nodes: Node[] = angles.map((a) => { const [x, y] = at(R, a); return ["line", { x1: 0, y1: 0, x2: x.toFixed(1), y2: y.toFixed(1) }]; });
  for (const r of [30, 58, 88, 120]) {
    let d = "";
    angles.forEach((a, i) => {
      const [x, y] = at(r, a);
      if (!i) { d += `M${x.toFixed(1)} ${y.toFixed(1)}`; return; }
      const [cx, cy] = at(r * 0.82, (a + angles[i - 1]!) / 2);
      d += ` Q${cx.toFixed(1)} ${cy.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
    });
    nodes.push(["path", { d, fill: "none" }]);
  }
  return [["g", { stroke: "rgba(236, 226, 255, 0.42)", "stroke-width": 1.3 }, nodes]];
}

export interface Decorations {
  /** Behind the 3D canvas. */
  readonly back: HTMLElement;
  /** In front of the 3D canvas (click-through). */
  readonly front: HTMLElement;
}

export function createDecorations(doc: Document): Decorations {
  const back = div(doc, "bz-deco bz-deco--back");
  back.setAttribute("aria-hidden", "true");
  const moon = div(doc, "bz-moon");
  moon.append(div(doc, "bz-moon__crater bz-moon__crater--a"), div(doc, "bz-moon__crater bz-moon__crater--b"), div(doc, "bz-moon__crater bz-moon__crater--c"));
  back.append(div(doc, "bz-stars"), moon, div(doc, "bz-fog"));
  for (let i = 1; i <= 3; i++) {
    const bat = div(doc, `bz-bat bz-bat--${i}`);
    bat.appendChild(svg(doc, "bz-bat__svg", "0 0 100 46", BAT));
    back.appendChild(bat);
  }

  const front = div(doc, "bz-deco bz-deco--front");
  front.setAttribute("aria-hidden", "true");
  front.append(
    svg(doc, "bz-web bz-web--left", "0 0 150 150", cobweb()),
    svg(doc, "bz-web bz-web--right", "0 0 150 150", cobweb()),
  );
  const spider = div(doc, "bz-spider");
  spider.append(div(doc, "bz-spider__thread"), svg(doc, "bz-spider__svg", "0 0 60 60", SPIDER));
  const ghost = div(doc, "bz-ghost");
  ghost.append(svg(doc, "bz-ghost__svg", "0 0 64 76", GHOST), div(doc, "bz-ghost__boo", "Boo!"));
  const grave = div(doc, "bz-grave");
  grave.append(div(doc, "bz-grave__rip", "R.I.P."), div(doc, "bz-grave__name", "Homework"));
  front.append(
    spider,
    ghost,
    grave,
    svg(doc, "bz-pumpkin bz-pumpkin--left", "0 0 120 104", pumpkin("grin")),
    svg(doc, "bz-pumpkin bz-pumpkin--right", "0 0 120 104", pumpkin("wink")),
  );
  return { back, front };
}
