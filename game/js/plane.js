// plane.js — flight model for the little red-and-white perintis.
// Throttle and turn discipline matter: cargo makes climbing expensive,
// every delivery lightens the plane, and the wind layer you choose
// trades speed against fuel and reef risk. Pure maths, no DOM.

import { WORLD, windLayerAt, thermalLiftAt, islandAt } from "./world.js";

export function newPlane() {
  return {
    x: 0, z: -250, altitude: 128, heading: 0, // radians, 0 = north
    speedKt: 68, throttle: 0.62, bank: 0, pitch: 0,
    fuel: 100, hull: 100, cargo: 5, verticalSpeed: 0,
  };
}

// Cargo weight in the climb: five crates of medicine are heavy, and
// the plane gets visibly livelier as the villages are served.
export function climbRate(plane, input) {
  const layer = windLayerAt(plane.altitude);
  const load = 1 - plane.cargo * 0.085;
  return input.pitch * 13 * load * (0.55 + plane.throttle * 0.7)
    + thermalLiftAt(plane.x, plane.z, plane.altitude);
}

export function fuelBurnPerSecond(plane, input) {
  const layer = windLayerAt(plane.altitude);
  const climbing = Math.max(0, input.pitch);
  return 0.16 + plane.throttle * 0.34
    + climbing * 0.30 * layer.climbFuel * (1 + plane.cargo * 0.16);
}

export function stepPlane(plane, input, dt) {
  plane.throttle = clamp(plane.throttle + input.throttle * dt * 0.55, 0.18, 1);
  const turnAuthority = clamp(plane.speedKt / 70, 0.55, 1.25);
  plane.heading += input.turn * dt * 0.62 * turnAuthority;
  plane.bank += ((input.turn * 0.85) - plane.bank) * Math.min(1, dt * 5);
  plane.pitch += ((input.pitch * 0.5) - plane.pitch) * Math.min(1, dt * 4);

  // Speed settles toward the throttle setting; climbing bleeds it,
  // descending buys it back. Stall below 34 kt: the nose drops.
  const targetKt = 30 + plane.throttle * 72 - Math.max(0, input.pitch) * 9
    + Math.max(0, -input.pitch) * 12;
  plane.speedKt += (targetKt - plane.speedKt) * Math.min(1, dt * 0.8);

  plane.verticalSpeed = climbRate(plane, input);
  if (plane.speedKt < 36) plane.verticalSpeed -= (36 - plane.speedKt) * 0.55;
  plane.altitude = clamp(plane.altitude + plane.verticalSpeed * dt, 0, WORLD.ceiling);

  const layer = windLayerAt(plane.altitude);
  const groundSpeed = plane.speedKt * 0.62 * layer.speedFactor; // units/s
  plane.x += Math.sin(plane.heading) * groundSpeed * dt + layer.drift * dt;
  plane.z += Math.cos(plane.heading) * groundSpeed * dt;

  plane.fuel = Math.max(0, plane.fuel - fuelBurnPerSecond(plane, input) * dt);
  return plane;
}

// What the sea and the coral do to a careless pilot, per second.
export function hazardDamage(plane) {
  if (plane.altitude <= 2) return { rate: 100, why: "menyentuh laut" };
  const overIsland = islandAt(plane.x, plane.z);
  if (!overIsland && plane.altitude < WORLD.reefAltitude) {
    return { rate: 7, why: "karang di bawah sayap" };
  }
  if (overIsland && plane.altitude < overIsland.peak * 0.55) {
    return { rate: 16, why: "pohon kelapa terlalu dekat" };
  }
  return { rate: 0, why: "" };
}

export function headingDegrees(plane) {
  const deg = Math.round((plane.heading * 180 / Math.PI) % 360);
  return (deg + 360) % 360;
}

export function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
