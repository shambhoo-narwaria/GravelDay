export const FIXED_DT = 1 / 60,
  MAX_TICKS = 60 * 600,
  GATES = 10;
export const cars = [
  "Padmini '82",
  "Deccan Stratos",
  "Nandi 4×4",
  "Esteem '96",
  "Amby GT",
  "Namma Turbo",
];
export const paints = [
  ["Nandi Mist", "#9de4dc", "#fff5db"],
  ["Karunadu Red & Yellow", "#ec3020", "#ffcd22"],
  ["BMTC Classic", "#1765b2", "#f2f4ed"],
  ["Lalbagh White", "#f5f4e7", "#dc2434"],
  ["Metro Purple", "#54218a", "#ceacf8"],
  ["Mysuru Gold", "#ffbf18", "#21212b"],
  ["Cubbon Emerald", "#135843", "#fffadb"],
  ["Laterite Red", "#b33822", "#ffbe79"],
  ["Filter Kaapi Bronze", "#915639", "#f7cf91"],
  ["Ulsoor Blue", "#86dcf2", "#ff5d20"],
  ["Namma Auto Green/Yellow", "#14773f", "#ffcc15"],
  ["Tabebuia Pink", "#f96c9d", "#ffdfa5"],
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
