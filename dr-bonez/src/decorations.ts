// Halloween set dressing around Dr. Bonez. Behind him: stars, a glowing moon with drifting clouds,
// a twisted dead tree, bats that really flap their wings, and rolling fog. In front: cobwebs, a
// dangling spider, a floating ghost, carved jack-o'-lanterns with a flickering candle glow, a mossy
// "R.I.P. Homework" tombstone, and eyes that blink in the dark. Pure decoration: aria-hidden,
// click-through, built from DOM/SVG nodes (no innerHTML). CSS animates it and turns the animation
// off for reduced motion.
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

const stops = (list: [number, string, number?][]): Node[] =>
  list.map(([o, c, a]) => ["stop", { offset: `${o}%`, "stop-color": c, ...(a !== undefined ? { "stop-opacity": a } : {}) }]);

// ---- bat: body, ears, and two wings that rotate at the shoulders ----
const WING_L = "M44 17 C38 6 26 2 10 6 C14 9 15 13 13 18 C18 16 22 18 23 23 C27 20 32 21 34 26 C37 22 41 22 44 25 Z";
const BAT: Node[] = [
  ["g", { class: "bz-bat__wing bz-bat__wing--l" }, [["path", { d: WING_L, fill: "#140822", stroke: "#2c1446", "stroke-width": 0.8 }]]],
  ["g", { class: "bz-bat__wing bz-bat__wing--r" }, [["path", { d: WING_L, fill: "#140822", stroke: "#2c1446", "stroke-width": 0.8, transform: "translate(100 0) scale(-1 1)" }]]],
  ["path", { d: "M45 10 L46.5 4 L48.5 9 L51.5 9 L53.5 4 L55 10 Z", fill: "#140822" }],
  ["ellipse", { cx: 50, cy: 17, rx: 6.5, ry: 9, fill: "#1b0b2c" }],
  ["circle", { cx: 50, cy: 11.5, r: 5.2, fill: "#1b0b2c" }],
  ["circle", { cx: 48, cy: 11, r: 1.3, fill: "#ff3b1f", class: "bz-bat__eye" }],
  ["circle", { cx: 52, cy: 11, r: 1.3, fill: "#ff3b1f", class: "bz-bat__eye" }],
  ["path", { d: "M48.6 14.2 L49.2 16 L49.8 14.2 M50.2 14.2 L50.8 16 L51.4 14.2", stroke: "#fff", "stroke-width": 0.6, fill: "none" }],
];

// ---- jack-o'-lantern: shaded lobes, ribs, stem, and a carved face lit from inside ----
function pumpkin(id: string, face: "grin" | "wink"): Node[] {
  const lobe = `url(#${id}-lobe)`, mid = `url(#${id}-mid)`, glow = `url(#${id}-glow)`;
  const carve = { fill: glow, class: "bz-carve" };
  const eyes: Node[] = face === "wink"
    ? [["path", { d: "M30 54 L45 38 L53 58 Z", ...carve }], ["path", { d: "M66 50 Q77 40 88 50", fill: "none", stroke: "#2a0c00", "stroke-width": 5, "stroke-linecap": "round" }]]
    : [["path", { d: "M30 56 L43 38 L53 58 Z", ...carve }], ["path", { d: "M67 58 L77 38 L90 56 Z", ...carve }]];
  return [
    ["defs", {}, [
      ["radialGradient", { id: `${id}-lobe`, cx: "35%", cy: "30%", r: "75%" }, stops([[0, "#ffb04a"], [45, "#f2730f"], [85, "#b8400a"], [100, "#6e2304"]])],
      ["radialGradient", { id: `${id}-mid`, cx: "45%", cy: "28%", r: "80%" }, stops([[0, "#ffc061"], [50, "#ff8a1f"], [100, "#a63a06"]])],
      ["radialGradient", { id: `${id}-glow`, cx: "50%", cy: "50%", r: "60%" }, stops([[0, "#fffbd0"], [40, "#ffe066"], [80, "#ff9a1f"], [100, "#c2410c"]])],
      ["linearGradient", { id: `${id}-stem`, x1: 0, y1: 0, x2: 1, y2: 0 }, stops([[0, "#2f3d12"], [50, "#6b7f2a"], [100, "#2a360f"]])],
    ]],
    ["ellipse", { cx: 60, cy: 98, rx: 52, ry: 6, fill: "#000", opacity: 0.35 }],
    ["path", { d: "M55 24 C53 13 57 5 66 2 L70 7 C64 10 63 16 64 24 Z", fill: `url(#${id}-stem)`, stroke: "#1d260a", "stroke-width": 1 }],
    ["path", { d: "M66 9 C75 3 86 7 88 16 C84 12 78 11 73 14", fill: "none", stroke: "#5c7a22", "stroke-width": 2.5, "stroke-linecap": "round" }],
    ["ellipse", { cx: 30, cy: 62, rx: 27, ry: 37, fill: lobe }],
    ["ellipse", { cx: 90, cy: 62, rx: 27, ry: 37, fill: lobe }],
    ["ellipse", { cx: 45, cy: 62, rx: 25, ry: 39, fill: mid }],
    ["ellipse", { cx: 75, cy: 62, rx: 25, ry: 39, fill: mid }],
    ["ellipse", { cx: 60, cy: 62, rx: 21, ry: 40, fill: mid }],
    ["g", { fill: "none", stroke: "#8a2f05", "stroke-width": 1.6, opacity: 0.75 }, [
      ["path", { d: "M40 25 Q30 62 40 100" }], ["path", { d: "M80 25 Q90 62 80 100" }],
      ["path", { d: "M51 23 Q47 62 51 101" }], ["path", { d: "M69 23 Q73 62 69 101" }],
    ]],
    ["ellipse", { cx: 38, cy: 40, rx: 9, ry: 5, fill: "#fff3c4", opacity: 0.35, transform: "rotate(-30 38 40)" }],
    ...eyes,
    ["path", { d: "M57 62 L63 62 L60 69 Z", ...carve }],
    ["path", { d: "M26 72 Q60 102 94 72 L85 75 L80 83 L72 77 L66 87 L60 79 L54 87 L48 77 L40 83 L35 75 Z", ...carve }],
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
    ["circle", { cx: 27, cy: 23.2, r: 1.7, fill: "#b00000" }],
    ["circle", { cx: 34, cy: 23.2, r: 1.7, fill: "#b00000" }],
  ]],
  ["path", { d: "M26.5 27.5 Q30 30.5 33.5 27.5", fill: "none", stroke: "#fff", "stroke-width": 1.1, "stroke-linecap": "round" }],
  ["path", { d: "M25 41 L35 41 M26 45 L34 45", stroke: "#ff7518", "stroke-width": 1.6, "stroke-linecap": "round" }],
];

const GHOST: Node[] = [
  ["defs", {}, [["radialGradient", { id: "bz-ghost-g", cx: "40%", cy: "30%", r: "80%" }, stops([[0, "#ffffff"], [60, "#ece4ff"], [100, "#b9a4ff", 0.85]])]]],
  ["path", { d: "M32 2 C15 2 6 15 6 32 L6 70 L14 63 L22 71 L32 63 L42 71 L50 63 L58 70 L58 32 C58 15 49 2 32 2 Z", fill: "url(#bz-ghost-g)", stroke: "#b9a4ff", "stroke-width": 1.5 }],
  ["ellipse", { cx: 24, cy: 30, rx: 4, ry: 6, fill: "#1a0e2c" }],
  ["ellipse", { cx: 40, cy: 30, rx: 4, ry: 6, fill: "#1a0e2c" }],
  ["ellipse", { cx: 32, cy: 46, rx: 5, ry: 7, fill: "#1a0e2c" }],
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
  return [["g", { stroke: "rgba(236, 226, 255, 0.45)", "stroke-width": 1.3 }, nodes]];
}

/** A twisted, leafless tree silhouette. */
const TREE: Node[] = [
  ["path", {
    fill: "#0d0418",
    d: "M58 400 C62 330 52 280 60 230 C66 190 52 160 40 130 C30 105 12 96 0 92 L4 86 C20 90 34 98 44 112 C40 88 30 66 14 52 L20 47 C38 62 48 84 52 104 C56 80 66 60 82 46 L87 51 C72 66 64 88 62 116 C72 100 92 90 116 92 L116 99 C94 98 76 108 66 128 C76 150 82 180 78 220 C86 200 104 186 130 180 L132 187 C106 194 90 210 82 236 C78 280 88 330 92 400 Z",
  }],
  ["path", { d: "M14 52 C8 44 6 36 8 28 M82 46 C88 38 96 34 104 34 M116 92 C124 88 132 90 138 96 M130 180 C138 176 146 178 152 184", stroke: "#0d0418", "stroke-width": 4, fill: "none", "stroke-linecap": "round" }],
];

/** Tombstone with moss and cracks. */
const GRAVE: Node[] = [
  ["defs", {}, [["linearGradient", { id: "bz-stone", x1: 0, y1: 0, x2: 1, y2: 1 }, stops([[0, "#a99fc6"], [55, "#6d6491"], [100, "#3c3558"]])]]],
  ["ellipse", { cx: 50, cy: 118, rx: 50, ry: 7, fill: "#000", opacity: 0.4 }],
  ["path", { d: "M8 118 L8 50 C8 20 28 4 50 4 C72 4 92 20 92 50 L92 118 Z", fill: "url(#bz-stone)", stroke: "#28213c", "stroke-width": 3 }],
  ["path", { d: "M70 14 L64 30 L71 40 L66 52", stroke: "#2c2542", "stroke-width": 2, fill: "none" }],
  ["path", { d: "M8 104 C20 96 30 106 42 100 C54 94 64 104 76 98 C84 95 90 100 92 102 L92 118 L8 118 Z", fill: "#3f6b2a", opacity: 0.85 }],
  ["path", { d: "M10 60 C16 56 20 62 24 58", stroke: "#4f7d33", "stroke-width": 3, fill: "none", "stroke-linecap": "round" }],
];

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
  back.append(div(doc, "bz-stars"), moon, div(doc, "bz-cloud bz-cloud--1"), div(doc, "bz-cloud bz-cloud--2"));
  back.append(svg(doc, "bz-tree", "0 0 160 400", TREE));
  for (let i = 1; i <= 4; i++) {
    const bat = div(doc, `bz-bat bz-bat--${i}`);
    const bob = div(doc, "bz-bat__bob");
    bob.appendChild(svg(doc, "bz-bat__svg", "0 0 100 34", BAT));
    bat.appendChild(bob);
    back.appendChild(bat);
  }
  back.append(div(doc, "bz-fog bz-fog--far"), div(doc, "bz-fog bz-fog--near"));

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
  grave.append(svg(doc, "bz-grave__svg", "0 0 100 126", GRAVE), div(doc, "bz-grave__rip", "R.I.P."), div(doc, "bz-grave__name", "Homework"));
  const eyes = div(doc, "bz-eyes");
  eyes.append(div(doc, "bz-eyes__eye"), div(doc, "bz-eyes__eye"));
  front.append(
    spider, ghost, grave, eyes,
    svg(doc, "bz-pumpkin bz-pumpkin--left", "0 0 120 106", pumpkin("bz-pk-a", "grin")),
    svg(doc, "bz-pumpkin bz-pumpkin--right", "0 0 120 106", pumpkin("bz-pk-b", "wink")),
  );
  return { back, front };
}
