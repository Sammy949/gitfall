import { drawGraph, type Mark } from "./graph";
import type { Day, Year } from "./year";

const W = 1600, H = 900;
const INK = "#0b2f3a", PAPER = "#fffaec";

type Slab = { slab: string; frame: string; side: string; text: string };
const DARK: Slab = { slab: "#0f4a34", frame: "#2f9a5c", side: "#052a1c", text: PAPER };
const TILES: Slab[] = [
  { slab: "#2a9454", frame: "#12603f", side: "#052a1c", text: PAPER },
  { slab: "#a6dc6b", frame: "#5f9a35", side: "#39661c", text: INK },
  { slab: "#12603f", frame: "#2f9a5c", side: "#052a1c", text: PAPER },
];

/** The same raised block the buttons are made of. */
function slab(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, s: Slab, lift = 9) {
  c.fillStyle = s.side; c.beginPath(); c.roundRect(x, y + lift, w, h, 16); c.fill();
  c.fillStyle = s.slab; c.beginPath(); c.roundRect(x, y, w, h, 16); c.fill();
  c.strokeStyle = s.frame; c.lineWidth = 3; c.beginPath(); c.roundRect(x + 8, y + 8, w - 16, h - 16, 10); c.stroke();
}

function outlined(c: CanvasRenderingContext2D, text: string, x: number, y: number, stroke: number) {
  c.lineJoin = "round"; c.strokeStyle = INK; c.lineWidth = stroke; c.strokeText(text, x, y);
  c.fillStyle = PAPER; c.fillText(text, x, y);
}

/** A picture of how your fall went, for posting: the scene as it is now, the verdict, the numbers and your graph. */
export function drawCard(scene: HTMLCanvasElement, o: { title: string; stats: [number, string][]; year: Year; path: { x: number; depth: number }[]; end: "hit" | "safe"; by?: Day; marks: Mark[]; who: string; site: string }) {
  const card = document.createElement("canvas");
  card.width = W; card.height = H;
  const c = card.getContext("2d")!;
  const fit = Math.max(W / scene.width, H / scene.height), sw = W / fit, sh = H / fit;
  c.drawImage(scene, (scene.width - sw) / 2, (scene.height - sh) * 0.35, sw, sh, 0, 0, W, H);
  const shade = c.createLinearGradient(0, 0, 0, 330);
  shade.addColorStop(0, "rgba(11,47,58,.38)"); shade.addColorStop(1, "rgba(11,47,58,0)");
  c.fillStyle = shade; c.fillRect(0, 0, W, 330);

  // The verdict, on two lines if it needs them.
  c.textBaseline = "alphabetic";
  let size = 118;
  const words = o.title.split(" ");
  let lines = [o.title];
  c.font = `${size}px GitFall, sans-serif`;
  while (c.measureText(o.title).width > 1180 && size > 100) c.font = `${(size -= 3)}px GitFall, sans-serif`;
  if (c.measureText(o.title).width > 1180) {
    c.font = `${(size = 118)}px GitFall, sans-serif`;
    let best = 1, gap = Infinity;
    for (let i = 1; i < words.length; i++) {
      const a = c.measureText(words.slice(0, i).join(" ")).width, b = c.measureText(words.slice(i).join(" ")).width;
      if (Math.max(a, b) < gap) { gap = Math.max(a, b); best = i; }
    }
    lines = [words.slice(0, best).join(" "), words.slice(best).join(" ")];
    while (Math.max(...lines.map((l) => c.measureText(l).width)) > 1180 && size > 70) c.font = `${(size -= 6)}px GitFall, sans-serif`;
  }
  lines.forEach((line, i) => outlined(c, line, 64, 150 + i * size * 1.02, size * 0.16));

  // Who and where, top right.
  c.textAlign = "right";
  c.font = "46px GitFall, sans-serif"; outlined(c, "GIT FALL", W - 64, 104, 10);
  c.font = "800 30px Text, sans-serif"; outlined(c, o.who ? `@${o.who}` : o.site, W - 64, 148, 8);
  if (o.who) { c.font = "700 24px Text, sans-serif"; outlined(c, o.site, W - 64, 184, 7); }
  c.textAlign = "left";

  // The numbers, as blocks.
  let x = 64;
  o.stats.forEach(([n, label], i) => {
    c.font = "700 25px Text, sans-serif";
    const w = Math.max(170, c.measureText(label).width + 52);
    slab(c, x, 470, w, 150, TILES[i % 3]);
    c.fillStyle = TILES[i % 3].text; c.textAlign = "center";
    c.font = "64px GitFall, sans-serif"; c.fillText(String(n), x + w / 2, 556);
    c.font = "700 25px Text, sans-serif"; c.fillText(label, x + w / 2, 594);
    c.textAlign = "left";
    x += w + 18;
  });

  // The year with your way through it.
  slab(c, 64, 660, W - 128, 186, DARK);
  const graph = document.createElement("canvas");
  graph.width = W - 128; graph.height = 186;
  drawGraph(graph, o.year, o.path, o.end, o.by, true, o.marks);
  c.drawImage(graph, 64, 660);
  return card;
}
