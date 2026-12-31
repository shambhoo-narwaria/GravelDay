import { MAX_TICKS } from "../constants";
import { clamp } from "../prng";
import type { Input } from "../types";
const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
export const quantize = (i: Input): Input => ({
  throttle: Math.round(clamp(i.throttle, 0, 1) * 255) / 255,
  brake: Math.round(clamp(i.brake, 0, 1) * 255) / 255,
  steer: Math.round(clamp(i.steer, -1, 1) * 127) / 127,
  handbrake: i.handbrake ? 1 : 0,
  ...(i.analog ? { analog: true } : {}),
  ...(i.shift ? { shift: i.shift } : {}),
});
function bytes(i: Input) {
  return [
    i.throttle * 255,
    i.brake * 255,
    i.steer * 127 + 127,
    i.handbrake |
      (i.analog ? 2 : 0) |
      (i.shift === 1 ? 4 : i.shift === -1 ? 8 : 0),
  ];
}
export function encode(inputs: Input[]) {
  const raw: number[] = [];
  let prev = [0, 0, 127, 0],
    pos = -1;
  for (const input of inputs) {
    const next = bytes(quantize(input));
    const mask = next.reduce(
      (m, b, i) => (b === prev[i] ? m : m | (1 << i)),
      0,
    );
    if (!mask && pos >= 0 && raw[pos] < 255) {
      raw[pos]++;
      continue;
    }
    pos = raw.length;
    raw.push(1, mask);
    next.forEach((v, i) => {
      if (mask & (1 << i)) raw.push(v);
    });
    prev = next;
  }
  let s = "";
  for (let j = 0; j < raw.length; j += 3) {
    const a = (raw[j] << 16) | (raw[j + 1] << 8) | raw[j + 2];
    s +=
      abc[a >>> 18] +
      abc[(a >>> 12) & 63] +
      (j + 1 < raw.length ? abc[(a >>> 6) & 63] : "=") +
      (j + 2 < raw.length ? abc[a & 63] : "=");
  }
  return s;
}
export function decode(s: string) {
  if (
    s.length > MAX_TICKS * 8 ||
    s.length % 4 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(s)
  )
    throw Error("Malformed replay");
  const raw: number[] = [],
    out: Input[] = [],
    b = [0, 0, 127, 0];
  let acc = 0,
    bits = 0;
  for (const c of s) {
    if (c === "=") break;
    acc = (acc << 6) | abc.indexOf(c);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      raw.push((acc >>> bits) & 255);
    }
  }
  for (let j = 0; j < raw.length; ) {
    const count = raw[j++],
      mask = raw[j++];
    for (let i = 0; i < 4; i++) if (mask & (1 << i)) b[i] = raw[j++];
    if (
      !count ||
      mask > 15 ||
      j > raw.length ||
      out.length + count > MAX_TICKS ||
      b[2] > 254 ||
      b[3] > 11
    )
      throw Error("Invalid frame");
    for (let n = 0; n < count; n++)
      out.push({
        throttle: b[0] / 255,
        brake: b[1] / 255,
        steer: (b[2] - 127) / 127,
        handbrake: (b[3] & 1) as 0 | 1,
        ...(b[3] & 2 ? { analog: true } : {}),
        ...(b[3] & 12
          ? { shift: b[3] & 4 ? (1 as const) : (-1 as const) }
          : {}),
      });
  }
  return out;
}
