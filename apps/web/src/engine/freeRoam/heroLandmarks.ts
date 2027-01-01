export const heroLandmarks = [
  ["church-street", "Church Street", 12.9751, 77.6062, 45, "church street"],
  [
    "mg-road-metro",
    "MG Road Metro",
    12.9756,
    77.6066,
    55,
    "mg road|mahatma gandhi road",
  ],
  ["ub-city", "UB City", 12.9716, 77.5961, 95, "ub city|ubcity"],
  [
    "cunningham-road",
    "Cunningham Road",
    12.9874,
    77.5965,
    45,
    "cunningham road",
  ],
  [
    "palace-grounds",
    "Palace Grounds · Pebble",
    12.9988,
    77.5921,
    100,
    "pebble|palace grounds|bangalore palace",
  ],
  [
    "orion-mall-wtc",
    "Orion Mall & WTC",
    13.011,
    77.5552,
    120,
    "orion mall|world trade cent",
  ],
  [
    "sankey-mehkri",
    "Sankey Tank · Mehkri",
    13.011,
    77.5844,
    50,
    "sankey tank$|sankey lake$",
  ],
  ["new-bel-road", "New BEL Road", 13.036, 77.571, 55, "new bel road"],
  [
    "hebbal-flyover",
    "Hebbal Flyover & Lake",
    13.0445,
    77.5914,
    75,
    "hebbal flyover|hebbal lake",
  ],
  ["rmz-azure", "RMZ Azure · Hebbal", 13.0505, 77.5935, 85, "rmz azure"],
  [
    "manyata-tech-park",
    "Manyata Tech Park",
    13.0426,
    77.62,
    140,
    "manyata tech|manyata embassy|embassy manyata",
  ],
  ["kalyan-nagar", "Kalyan Nagar · 80ft", 13.025, 77.64, 55, "kalyan nagar"],
  [
    "sahakarnagar-60ft",
    "Sahakarnagar 60ft",
    13.063,
    77.59,
    55,
    "sahakar nagar|sahakaranagara|sahakara nagar",
  ],
  [
    "phoenix-mall-of-asia",
    "Phoenix Mall of Asia",
    13.0709,
    77.5905,
    130,
    "phoenix mall of asia|mall of asia",
  ],
  [
    "lt-raintree-boulevard",
    "L&T Raintree Boulevard",
    13.0699,
    77.5879,
    150,
    "l t raintree|raintree boulevard|rain tree boulevard",
  ],
  [
    "bhartiya-city",
    "Bhartiya Mall · City",
    13.084,
    77.64,
    120,
    "bhartiya mall|bhartiya city mall|bhartiya city centre",
  ],
  [
    "yelahanka-new-town",
    "Yelahanka New Town",
    13.0995,
    77.5772,
    60,
    "yelahanka new town$",
  ],
  ["kia-road", "KIA Airport Road · NH 44", 13.1508342, 77.6196926, 65, "^$"],
  ["sadahalli-toll", "Sadahalli Toll Plaza", 13.1937291, 77.6497301, 85, "^$"],
  ["trumpet", "Trumpet Interchange", 13.1983057, 77.6675027, 85, "^$"],
  ["kia-cargo", "KIA · Cargo Road", 13.1994822, 77.7064641, 60, "^$"],
  ["kia-terminal", "KIA · Terminal 1", 13.1995312, 77.7089751, 92, "^$"],
] as const;
export type HubId = (typeof heroLandmarks)[number][0];
export type Hub = {
  id: HubId;
  name: string;
  x: number;
  z: number;
  exclusionRadiusM: number;
  scale?: number;
  rotationDeg?: number;
  yOffset?: number;
  model: { x: number; z: number; yaw: number; size: number };
  sign: { x: number; z: number; yaw: number };
};
