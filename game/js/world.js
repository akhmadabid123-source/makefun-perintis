// world.js — the archipelago Perintis flies over: five island villages,
// three wind layers, thermal columns and reef shallows. Pure data and
// pure rules, no DOM, so Node can unit-check the mission maths.

export const WORLD = {
  sunSeconds: 165,          // one sortie, late afternoon to dark
  villagesToWin: 4,         // deliver to four of five before dark
  seaLevel: 0,
  ceiling: 340,             // metres; the little perintis climbs no higher
  reefAltitude: 42,         // below this the coral heads can bite
};

export const ISLANDS = [
  { name: "Kenari",  x: 0,     z: 1150,  r: 330, peak: 66,  hue: "#2e7d4f", runway: 0.4 },
  { name: "Sagu",    x: 1500,  z: 2100,  r: 380, peak: 92,  hue: "#257a58", runway: -0.7 },
  { name: "Cengkeh", x: -1650, z: 2350,  r: 350, peak: 118, hue: "#1f6f4a", runway: 1.1 },
  { name: "Pala",    x: 950,   z: 3600,  r: 420, peak: 84,  hue: "#2c8552", runway: 0.1 },
  { name: "Mutiara", x: -1050, z: 3900,  r: 300, peak: 58,  hue: "#35905c", runway: -1.3 },
];

// Three readable wind layers. The verb of the game is choosing one:
// high is a fast tailwind that costs fuel to reach, low is slow and
// reef-close but thermals lift you for free, mid is the honest cruise.
export const WIND_LAYERS = [
  { id: "low",  label: "LAPIS BAWAH · thermal gratis, karang dekat",
    min: 0,   max: 70,  speedFactor: 0.86, climbFuel: 0.7, drift: -3 },
  { id: "mid",  label: "LAPIS TENGAH · angin netral",
    min: 70,  max: 170, speedFactor: 1.0,  climbFuel: 1.0, drift: 0 },
  { id: "high", label: "LAPIS ATAS · angin buritan +22%, naik boros",
    min: 170, max: 999, speedFactor: 1.22, climbFuel: 1.9, drift: 4 },
];

export function windLayerAt(altitude) {
  for (const layer of WIND_LAYERS) {
    if (altitude >= layer.min && altitude < layer.max) return layer;
  }
  return WIND_LAYERS[WIND_LAYERS.length - 1];
}

// Thermal columns sit off the island shoulders; inside one, low flight
// gains altitude without throttle — the free way back to cruise.
export const THERMALS = [
  { x: 420, z: 1500, r: 210 }, { x: -1250, z: 2750, r: 230 },
  { x: 1850, z: 2900, r: 220 }, { x: -350, z: 3350, r: 240 },
  { x: 620, z: 4200, r: 210 },
];

export function thermalLiftAt(x, z, altitude) {
  if (altitude > 150) return 0;
  for (const t of THERMALS) {
    const d = Math.hypot(x - t.x, z - t.z);
    if (d < t.r) return 9 * (1 - d / t.r);
  }
  return 0;
}

export function islandAt(x, z) {
  for (const island of ISLANDS) {
    if (Math.hypot(x - island.x, z - island.z) < island.r) return island;
  }
  return null;
}

// A crate drop counts when the plane is over the island's target ring,
// low enough for the parachute and slow enough not to scatter it.
export function dropVerdict(plane, island) {
  const d = Math.hypot(plane.x - island.x, plane.z - island.z);
  if (d > island.r * 0.92) return { ok: false, why: "di luar cincin target" };
  if (plane.altitude > 230) return { ok: false, why: "terlalu tinggi — turun di bawah 230 m" };
  if (plane.speedKt > 92) return { ok: false, why: "terlalu kencang — kurangi gas di bawah 92 kt" };
  return { ok: true, why: "tepat di cincin" };
}

export function scoreFor(state) {
  return state.delivered * 100
    + Math.round(state.fuel)
    + Math.round(state.hull)
    + Math.round(state.sunLeft);
}

export function missionVerdict(state) {
  if (state.delivered >= WORLD.villagesToWin) return "win";
  if (state.hull <= 0) return "loss-hull";
  if (state.fuel <= 0) return "loss-fuel";
  if (state.sunLeft <= 0) return "loss-dark";
  return null;
}
