// ai.js — storm cells with readable intent. Every cell telegraphs
// where it will be in twelve seconds (arrow + ghost outline in the
// render), so being caught is a decision you made, not a dice roll.
// Cells also lean, slowly, toward the busiest remaining route.

export function newStorms() {
  return [
    { x: 780, z: 1750, r: 430, vx: -14, vz: 6, seed: 1.7 },
    { x: -900, z: 3100, r: 500, vx: 11, vz: -5, seed: 4.2 },
    { x: 300, z: 4450, r: 460, vx: -9, vz: -8, seed: 7.9 },
  ];
}

export const INTENT_SECONDS = 12;

export function stormIntent(storm) {
  return {
    x: storm.x + storm.vx * INTENT_SECONDS,
    z: storm.z + storm.vz * INTENT_SECONDS,
  };
}

export function stepStorms(storms, plane, served, dt, t) {
  for (const storm of storms) {
    // A gentle hunt: drift toward the midpoint between the plane and
    // the nearest unserved village, capped so the intent stays honest.
    let tx = plane.x, tz = plane.z, best = Infinity;
    for (const island of served) {
      if (island.done) continue;
      const d = Math.hypot(island.x - storm.x, island.z - storm.z);
      if (d < best) { best = d; tx = (island.x + plane.x) / 2; tz = (island.z + plane.z) / 2; }
    }
    const dx = tx - storm.x, dz = tz - storm.z;
    const d = Math.hypot(dx, dz) || 1;
    storm.vx += clamp((dx / d) * 16 - storm.vx, -1, 1) * dt * 0.35;
    storm.vz += clamp((dz / d) * 16 - storm.vz, -1, 1) * dt * 0.35;
    storm.x += storm.vx * dt + Math.sin(t * 0.4 + storm.seed) * dt * 3;
    storm.z += storm.vz * dt;
  }
  return storms;
}

// Inside a cell: hull damage, turbulence and a speed penalty. The
// edge warns first — rain streaks and a banner before the worst.
export function stormExposure(storms, plane) {
  let worst = 0;
  for (const storm of storms) {
    const d = Math.hypot(plane.x - storm.x, plane.z - storm.z);
    if (d < storm.r) worst = Math.max(worst, 1 - d / storm.r);
  }
  return worst; // 0 clear … 1 dead centre
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
