import type { Year } from "./year";

/** An altimeter for a year: the months run round the face, the ground is at the top, the middle counts the days left. */
export class Dial {
  private needle!: SVGElement;
  private run!: SVGElement;
  private days!: SVGElement;
  private total = 0;
  private shown = -1;

  constructor(private box: HTMLElement) {}

  set(year: Year) {
    this.total = year.days.length;
    this.shown = -1;
    const at = (r: number, part: number) => [100 + r * Math.sin(part * Math.PI * 2), 100 - r * Math.cos(part * Math.PI * 2)].map((v) => v.toFixed(1));
    let marks = "";
    const months = new Map<string, number[]>();
    year.days.forEach((d, i) => {
      const key = `${d.date.getUTCFullYear()}-${d.date.getUTCMonth()}`;
      months.set(key, [...(months.get(key) ?? []), i]);
    });
    for (const places of months.values()) {
      const first = places[0], [ax, ay] = at(84, first / this.total), [bx, by] = at(73, first / this.total);
      marks += `<path d="M${ax} ${ay}L${bx} ${by}"/>`;
      if (places.length < 16) continue; // the ends of the year can be a few days of a month
      const [x, y] = at(66, (first + places.length / 2) / this.total);
      const letter = year.days[first].date.toLocaleString("en-GB", { month: "narrow", timeZone: "UTC" });
      marks += `<text x="${x}" y="${+y + 5}">${letter}</text>`;
    }
    this.box.innerHTML = `<svg viewBox="0 0 200 200" aria-hidden="true"><circle class="rim" cx="100" cy="100" r="98"/><circle class="face" cx="100" cy="100" r="91"/><circle class="run" cx="100" cy="100" r="86" pathLength="1" transform="rotate(-90 100 100)"/><g class="marks">${marks}</g><path class="needle" d="M100 13 91.500 47h17Z"/><text class="days" x="100" y="113"></text><text class="unit" x="100" y="131">days up</text></svg>`;
    this.needle = this.box.querySelector(".needle")!;
    this.run = this.box.querySelector(".run")!;
    this.days = this.box.querySelector(".days")!;
    this.turn(0);
  }

  /** part: 0 at the start of the year, 1 on today. */
  turn(part: number) {
    const p = Math.max(0, Math.min(1, part));
    this.needle.setAttribute("transform", `rotate(${(p * 360).toFixed(1)} 100 100)`);
    this.run.setAttribute("stroke-dasharray", `${p.toFixed(4)} 1`);
    const left = Math.ceil(this.total * (1 - p));
    if (left !== this.shown) { this.shown = left; this.days.textContent = String(left); }
  }
}
