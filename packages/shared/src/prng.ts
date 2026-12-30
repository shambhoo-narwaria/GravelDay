export function hash(s: string, h = 2166136261) {
  for (let i = 0; i < s.length; i++)
    h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
export function random(seed: number) {
  return () => {
    let t = (seed = (seed + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const clamp = (a: number, min: number, max: number) =>
  Math.max(min, Math.min(a, max));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const round = (n: number) => Math.round(n * 1e7) / 1e7;
