import { LANE, weekAt } from "./fall";
import type { Day, Year } from "./year";
import { levelOf } from "./world";

const SHADES = ["#2b8f53", "#55bb57", "#95da68", "#d6f7a0"]; // lighter is more, on a dark panel

/** A spare chute moment on the path: where you stole one, or the day one took a hit for you. */
export type Mark = { saved: boolean; x: number; depth: number };

/** Your graph with the fall drawn over it: left to right is time, up and down is how far across you were. */
export function drawGraph(canvas: HTMLCanvasElement, year: Year, path: { x: number; depth: number }[], end?: "hit" | "safe", by?: Day, sized = false, marks: Mark[] = []) {
  let w = canvas.width, h = canvas.height;
  if (!sized) { // sized to the page
    const box = canvas.getBoundingClientRect();
    if (!box.width) return;
    const ratio = Math.min(3, devicePixelRatio || 1);
    w = Math.round(box.width * ratio); h = Math.round(box.height * ratio);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  const c = canvas.getContext("2d")!;
  c.clearRect(0, 0, w, h);
  const pad = Math.min(w, h) * 0.13;
  const cell = Math.min((w - pad * 2) / year.weeks, (h - pad * 2) / 7);
  const left = (w - cell * year.weeks) / 2, top = (h - cell * 7) / 2, gap = Math.max(1, cell * 0.16);
  for (const d of year.days) {
    c.fillStyle = d.count ? SHADES[levelOf(d.count, year.max)] : "rgba(3,28,19,.5)";
    c.beginPath();
    c.roundRect(left + d.week * cell, top + d.row * cell, cell - gap, cell - gap, cell * 0.2);
    c.fill();
  }
  if (!path.length) return;
  const at = (p: { x: number; depth: number }): [number, number] => [
    left + (Math.max(0, Math.min(year.weeks - 1, weekAt(p.depth))) + 0.42) * cell,
    top + (Math.max(-0.3, Math.min(6.3, p.x / LANE + 3)) + 0.42) * cell,
  ];
  let [x, y] = at(path[path.length - 1]);
  if (by) { x = left + (by.week + 0.42) * cell; y = top + (by.row + 0.42) * cell; } // end on the day that did it
  c.lineJoin = c.lineCap = "round";
  for (const [width, color] of [[0.6, "#0b2f3a"], [0.3, "#ffc21f"]] as const) {
    c.strokeStyle = color; c.lineWidth = cell * width;
    c.beginPath();
    path.forEach((p, i) => (i ? c.lineTo(...at(p)) : c.moveTo(...at(p))));
    c.lineTo(x, y);
    c.stroke();
  }
  for (const m of marks) {
    const [mx, my] = at(m);
    if (m.saved) { // a ring on the path: a spare took this hit, and the fall went on
      for (const [width, color] of [[0.44, "#0b2f3a"], [0.22, "#fffaf0"]] as const) {
        c.strokeStyle = color; c.lineWidth = cell * width;
        c.beginPath(); c.arc(mx, my, cell * 0.5, 0, 7); c.stroke();
      }
    } else { // a little chute where you stole one: canopy and lines, hanging over the path
      const r = cell * 0.62, top = my - cell * 0.95;
      c.strokeStyle = "#0b2f3a"; c.lineWidth = cell * 0.12;
      c.beginPath(); c.moveTo(mx - r, top); c.lineTo(mx, my); c.lineTo(mx + r, top); c.moveTo(mx, top); c.lineTo(mx, my); c.stroke();
      c.fillStyle = "#fffaf0"; c.lineWidth = cell * 0.16;
      c.beginPath(); c.arc(mx, top, r, Math.PI, 0); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = "#0b2f3a"; c.beginPath(); c.arc(mx, my, cell * 0.16, 0, 7); c.fill();
    }
  }
  if (end === "hit") {
    const r = cell * 0.62;
    for (const [width, color] of [[0.62, "#0b2f3a"], [0.32, "#ff5a3c"]] as const) {
      c.strokeStyle = color; c.lineWidth = cell * width;
      c.beginPath(); c.moveTo(x - r, y - r); c.lineTo(x + r, y + r); c.moveTo(x + r, y - r); c.lineTo(x - r, y + r); c.stroke();
    }
  } else {
    c.fillStyle = "#ffc21f"; c.strokeStyle = "#0b2f3a"; c.lineWidth = cell * 0.16;
    c.beginPath(); c.arc(x, y, cell * 0.44, 0, 7); c.fill(); c.stroke();
  }
}
