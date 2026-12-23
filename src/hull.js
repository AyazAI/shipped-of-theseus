// The shape of the ship, in world units. x runs from the stern (left) to the bow (right), y up is negative.
export const PL = 31, PH = 7.6; // one plank
const ROWS = 21;
const sheer = x => 34 * ((x + 20) / 430) ** 2 * (x < -20 ? 1.25 : 1); // the hull curves up at both ends
export const deck = 0;
const ends = r => {
  const t = Math.min(1, (r + 0.6) / 15);
  return [-395 + 120 * (1 - t) ** 1.7, 405 - 190 * (1 - t) ** 1.6 + r * 1.2];
};
export const slots = [];
for (let r = 0; r < ROWS; r++) {
  let [l, e] = ends(r);
  if (r >= 16) { // only the raised stern and bow go this high
    lay(r, l, r >= 19 ? -235 : -150);
    if (r < 19) lay(r, 290, e);
  } else lay(r, l, e);
}
function lay(r, l, e) {
  const step = PL + 0.9, shift = (r % 2) * step / 2 + (r % 3) * 4;
  for (let x = Math.floor((l - shift) / step) * step + shift; x < e; x += step) {
    const a = Math.max(x, l), b = Math.min(x + PL, e);
    if (b - a < 9) continue;
    const y = q => -(r + 1) * (PH + 0.7) - sheer(q) * (0.35 + 0.65 * r / 16);
    slots.push({ a, b, ya: y(a), yb: y(b), r });
  }
}
// Built from the keel up, from the middle out.
slots.sort((p, q) => p.r - q.r || Math.abs(p.a + p.b) - Math.abs(q.a + q.b));
export const SLOTS = slots.length;
export const line = (r, x) => -(r + 1) * (PH + 0.7) - sheer(x) * (0.35 + 0.65 * r / 16);
export { ends };
