import { hash, random } from "../prng";
export const biomes = [
  "Terracotta Canyon",
  "Alpine Pine",
  "Autumn Highlands",
  "Nordic Dusk",
  "Coastal Clay",
  "Volcanic Basalt",
];
export const utc = (now = Date.now()) =>
  new Date(now).toISOString().slice(0, 10);
export const dayMs = 86400000;
export function stage(date = utc()) {
  const seed = hash(date),
    r = random(seed);
  const first =
    "Kestrel Dunmore Cinder Morrow Bramble Falcon Granite Tamarack Foxglove Silver Copper Alder Solstice Raven Echo Sierra".split(
      " ",
    );
  const last =
    "Pass Ridge Run Heights Flats Circuit Hollow Loop Valley Summit Peak Bend".split(
      " ",
    );
  const biome = ((Math.floor(Date.parse(date) / dayMs) % 6) + 6) % 6;
  return {
    date,
    seed,
    biome,
    name:
      first[Math.floor(r() * first.length)] +
      " " +
      last[Math.floor(r() * last.length)],
  };
}
export type Stage = ReturnType<typeof stage>;
export const archive = (now = Date.now()) =>
  Array.from({ length: 14 }, (_, i) => stage(utc(now - dayMs * (i + 1))));
export const week = (now = Date.now()) =>
  utc(now - dayMs * ((new Date(now).getUTCDay() + 6) % 7));
