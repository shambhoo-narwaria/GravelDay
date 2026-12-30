import { hash } from "../prng";

export const biomes = [
  "Red laterite",
  "Misty hills",
  "Tabebuia canopy",
  "City dusk",
  "Lake country",
  "Deccan granite",
];
// Names and scenery rotate independently of the date hash used by saved replays.
const places: [string, string, number][] = [
  ["Nandi Hills Hairpins", "Sunrise climb", 1],
  ["Silk Board Escape", "Finally zero traffic", 3],
  ["Cubbon Park Canopy", "Under the pink blossoms", 2],
  ["Lalbagh Glasshouse Loop", "Botanical speed run", 2],
  ["Vidhana Soudha Boulevard", "Grand granite drift", 5],
  ["MG Road & Church Street", "Neon bends, no signals", 3],
  ["Indiranagar 100ft Drift", "Wide corners, warm dusk", 3],
  ["Koramangala 80ft Sweep", "Fast under the rain trees", 2],
  ["NICE Road Ridge", "Flat-out through the hills", 5],
  ["Turahalli Forest Trail", "Pure red laterite mud", 0],
  ["Hesaraghatta Grasslands", "Wide open dust clouds", 4],
  ["Bannerghatta Red Dirt", "Edge of the wild", 0],
  ["Skandagiri Cloud Climb", "Above the morning clouds", 1],
  ["Ulsoor Lakefront", "Bends beside the water", 4],
  ["Sankey Tank Loop", "Tight sunset embankment", 4],
  ["Whitefield Tech Park Run", "Outrun the evening rush", 3],
  ["Malleswaram Sampige Sprint", "Heritage shade & hairpins", 2],
  ["Jayanagar 4th Block Circuit", "Classic wide-block flow", 2],
  ["Electronic City Flyover", "9 km vibe, zero crawl", 3],
  ["Yelahanka Airfield Dirt", "Runway-edge flat out", 0],
  ["Hebbal Lake Overpass", "Sweep past the lake", 4],
  ["HSR Agara Loop", "Lakeside dusk attack", 4],
  ["Kanakapura Quarry Run", "Carved through granite", 5],
  ["Devanahalli Fort Pass", "Ancient stone, fast gravel", 5],
  ["Mysore Road Expressway", "Past the Ramanagara rocks", 5],
  ["Basavanagudi Bugle Rock", "Ancient rock hairpins", 5],
];
export const dayMs = 86400000;
export const utc = (now = Date.now()) =>
  new Date(now).toISOString().slice(0, 10);
// Asia/Kolkata has a fixed offset. Always calculate the weekday on the shifted clock.
const istOffset = 330 * 60000;
export const rallyDate = (now = Date.now()) => utc(now + istOffset);
export const midnightIST = (date: string) => Date.parse(date) - istOffset;
export function week(now = Date.now()) {
  const mondayIndex = (new Date(now + istOffset).getUTCDay() + 6) % 7;
  return rallyDate(now - dayMs * mondayIndex);
}
export type Stage = {
  date: string;
  seed: number;
  biome: number;
  name: string;
  tagline?: string;
};
export function stage(date = rallyDate()) {
  const day = Math.floor((Date.parse(date) - Date.UTC(2026, 0, 1)) / dayMs);
  const [name, tagline, biome] =
    places[((day % places.length) + places.length) % places.length];
  return { date, seed: hash(date), biome, name, tagline };
}
export const archive = (now = Date.now()) =>
  Array.from({ length: 14 }, (_, i) => stage(rallyDate(now - dayMs * (i + 1))));
