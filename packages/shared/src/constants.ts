export const FIXED_DT = 1 / 60,
  MAX_TICKS = 60 * 600,
  GATES = 10;
export const cars = [
  "Stuttgart '74",
  "Cuneo Wedge",
  "Ur-Box B",
  "Integrale '89",
  "Monte Pebble",
  "Boxer '98",
];
export const paints = [
  ["Mint Heritage", "#68e9bd", "#fff5db"],
  ["Terracotta Racing", "#f23923", "#fff2d5"],
  ["Rally Blue / Gold", "#1450cc", "#ffc038"],
  ["Tri-Stripe", "#f5f4e7", "#dc2434"],
  ["Midnight Matte", "#282738", "#ad96fa"],
  ["Sunflower Yellow", "#ffbf18", "#21212b"],
  ["Forest British", "#135843", "#fffadb"],
  ["Crimson Arrow", "#ae002e", "#ffbe79"],
  ["Chalk White", "#edece4", "#22272e"],
  ["Powder / Orange", "#86dcf2", "#ff5d20"],
  ["Carbon Stealth", "#313336", "#afeb24"],
  ["Sunset Gradient", "#ff4e71", "#ffbe31"],
];
export const crates = [
  { name: "Dirt", price: 300, weights: [65, 25, 9, 1] },
  { name: "Pro Rally", price: 750, weights: [25, 45, 25, 5] },
  { name: "Legend", price: 1500, weights: [5, 25, 45, 25] },
];
export const rarity = ["Common", "Rare", "Epic", "Legend"];
export const milestones = [7, 14, 30];
export const countries =
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW".split(
    " ",
  );
export const flag = (code: string) =>
  Array.from(code, (c) => String.fromCodePoint(c.charCodeAt(0) + 127397)).join(
    "",
  );
export const lapTime = (ms: number) =>
  [Math.floor(ms / 60000), Math.floor(ms / 1000) % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":") +
  "." +
  String(Math.floor(ms) % 1000).padStart(3, "0");
