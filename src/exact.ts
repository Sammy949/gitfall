/**
 * Maths that gives the same bits in every browser and on the server. Engines may round Math.sin, Math.log and
 * friends differently in the last bit; + - * / and Math.sqrt are exact everywhere. The fall uses only these,
 * so a recorded run can be replayed by the server to check it.
 */
const TAU = 6.283185307179586, HALF_PI = 1.5707963267948966, PI = 3.141592653589793, LN2 = 0.6931471805599453;

export const hypot = (x: number, z: number) => Math.sqrt(x * x + z * z);

export function sin(x: number): number {
  x -= Math.round(x / TAU) * TAU; // now within [-pi, pi]
  if (x > HALF_PI) x = PI - x;
  else if (x < -HALF_PI) x = -PI - x;
  const x2 = x * x;
  let term = x, sum = x;
  for (let n = 2; n <= 18; n += 2) { term *= -x2 / (n * (n + 1)); sum += term; }
  return sum;
}
export const cos = (x: number) => sin(x + HALF_PI);

/** Natural log, for x > 0. */
export function log(x: number): number {
  let k = 0;
  while (x > 1.4142135623730951) { x /= 2; k++; }
  while (x < 0.7071067811865476) { x *= 2; k--; }
  const s = (x - 1) / (x + 1), s2 = s * s;
  let term = s, sum = s;
  for (let n = 3; n <= 41; n += 2) { term *= s2; sum += term / n; }
  return 2 * sum + k * LN2;
}

export function exp(x: number): number {
  const k = Math.round(x / LN2), r = x - k * LN2;
  let term = 1, sum = 1;
  for (let n = 1; n <= 22; n++) { term *= r / n; sum += term; }
  for (let i = 0; i < k; i++) sum *= 2;
  for (let i = 0; i > k; i--) sum /= 2;
  return sum;
}

/** base ** power, for base >= 0. */
export const pow = (base: number, power: number) => (base === 0 ? 0 : exp(power * log(base)));
