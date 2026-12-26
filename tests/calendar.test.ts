import { expect, test } from "bun:test";
import { calendar, noGraph, parseCalendar } from "../server/calendar";

const page = (n: number, text: (i: number) => string) => Array.from({ length: n }, (_, i) => {
  const date = new Date(Date.UTC(2025, 11, 21) + i * 86_400_000).toISOString().slice(0, 10);
  return `<td data-ix="0" data-date="${date}" id="d-${i}" data-level="1"></td><tool-tip id="t${i}" for="d-${i}" class="x">${text(i)}</tool-tip>`;
}).reverse().join("\n");

test("reads counts in date order, including thousands and none", () => {
  const { counts, end } = parseCalendar(page(367, (i) => (i === 0 ? "1,204 contributions on December 21st." : i === 1 ? "No contributions on x." : "1 contribution on x.")), "2026-12-22");
  expect(counts.slice(0, 3)).toEqual([1204, 0, 1]);
  expect(counts.length).toBe(367);
  expect(end).toBe("2026-12-22");
});
test("drops days that haven't happened", () => {
  expect(parseCalendar(page(371, () => "2 contributions on x."), "2026-12-22").end).toBe("2026-12-23");
});
test("a changed page is an error, not an empty year", () => {
  expect(() => parseCalendar("<html></html>")).toThrow();
  expect(() => parseCalendar(page(367, () => "Something else"), "2026-12-22")).toThrow();
});
test("an account with no graph is told apart from a changed page", () => {
  // What GitHub sends for @ghost (2026-12-26).
  expect(noGraph('<div class="js-yearly-contributions">\n  <div class="position-relative">\n  </div>\n</div>')).toBe(true);
  expect(noGraph("<html></html>")).toBe(false);
  expect(noGraph(page(367, () => "1 contribution on x."))).toBe(false);
});
test("bad names never reach GitHub", async () => {
  for (const user of ["", "a b", "../x", "-x", "x".repeat(40)]) expect((await calendar(new Request(`http://x/?user=${encodeURIComponent(user)}`))).status).toBe(400);
});
