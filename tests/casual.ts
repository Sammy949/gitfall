/** How do ordinary players do? Not a test: run with `bun tests/casual.ts [year]`. */
import { casualFall, fairCourse } from "../src/fair";
import { DEMOS, demoYear } from "../src/year";
const only = process.argv[2];
for (const name of DEMOS.filter((n) => !only || n === only)) {
  const t = performance.now();
  const course = fairCourse(demoYear(name, new Date("2026-12-23T12:00:00Z")));
  const took = performance.now() - t;
  const falls = Array.from({ length: 60 }, (_, i) => casualFall(course, 1000 + i, 1 / 60)); // fresh runs
  const reach = falls.map((d) => Math.min(1, d.depth / course.length)).sort((a, b) => a - b);
  const safe = falls.filter((d) => d.state === "safe");
  console.log(`${name.padEnd(8)} survive ${Math.round((safe.length / 60) * 100)}%  median ${Math.round(reach[30] * 100)}%  worst ${Math.round(reach[0] * 100)}%  scale ${course.scale.toFixed(2)}  time ${safe[0]?.time.toFixed(0)}s  close ${(safe.reduce((n, d) => n + d.close, 0) / safe.length).toFixed(1)}  tuned in ${took.toFixed(0)}ms`);
}
