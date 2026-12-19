// render.js — chase view over a sunset archipelago, drawn on canvas:
// recognisable islands with runways and target rings ahead, storm
// cells telegraphing their next position, the red-and-white plane in
// frame, and lit instruments (altitude, speed, heading) on the HUD.

import { WORLD, WIND_LAYERS, windLayerAt, THERMALS } from "./world.js";
import { headingDegrees, clamp } from "./plane.js";
import { stormIntent } from "./ai.js";

export const VIEW = { w: 1280, h: 720, focal: 640, horizon: 336 };

function seeded(seed) {
  let s = seed * 2654435761 % 4294967296;
  return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };
}

// Project a world point into the chase camera. Returns null behind us.
export function project(state, x, z, altitude) {
  const p = state.plane;
  const dx = x - p.x, dz = z - p.z;
  const sin = Math.sin(p.heading), cos = Math.cos(p.heading);
  const depth = dx * sin + dz * cos;
  const right = dx * cos - dz * sin;
  if (depth < 24) return null;
  return {
    x: VIEW.w / 2 + (right / depth) * VIEW.focal,
    y: VIEW.horizon - ((altitude - p.altitude) / depth) * VIEW.focal
      + p.pitch * 46,
    depth, scale: VIEW.focal / depth,
  };
}

export function drawScene(ctx, state) {
  ctx.save();
  ctx.translate(VIEW.w / 2, VIEW.horizon);
  ctx.rotate(-state.plane.bank * 0.30); // horizon rolls against the bank
  ctx.translate(-VIEW.w / 2, -VIEW.horizon);
  drawSky(ctx, state);
  drawSea(ctx, state);
  drawThermals(ctx, state);
  const sorted = [...state.islands]
    .sort((a, b) => dist(state, b) - dist(state, a));
  for (const island of sorted) drawIsland(ctx, state, island);
  for (const storm of state.storms) drawStorm(ctx, state, storm);
  drawCrates(ctx, state);
  ctx.restore();
  if (state.exposure > 0.03) drawRain(ctx, state);
  drawPlane(ctx, state);
  drawHud(ctx, state);
  if (state.mode !== "play") drawOverlay(ctx, state);
}

function dist(state, o) {
  return Math.hypot(o.x - state.plane.x, o.z - state.plane.z);
}

function drawSky(ctx, state) {
  const dayFrac = clamp(state.sunLeft / WORLD.sunSeconds, 0, 1);
  const sky = ctx.createLinearGradient(0, 0, 0, VIEW.horizon + 60);
  sky.addColorStop(0, dayFrac > 0.25 ? "#33205f" : "#191238");
  sky.addColorStop(0.45, "#8e3565");
  sky.addColorStop(0.78, "#e86a3c");
  sky.addColorStop(1, "#ffc65c");
  ctx.fillStyle = sky;
  ctx.fillRect(-320, -320, VIEW.w + 640, VIEW.h + 640);
  // Stars come out as the sun goes.
  const rand = seeded(7);
  ctx.fillStyle = "rgba(255,246,220,0.8)";
  for (let i = 0; i < 90; i++) {
    const x = rand() * VIEW.w, y = rand() * 210;
    if (dayFrac < 0.55) ctx.fillRect(x, y, 2, 2);
  }
  // The sun is the mission clock: it sinks to the horizon at dark.
  const sunX = 920, sunY = 92 + (1 - dayFrac) * (VIEW.horizon - 92);
  const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 190);
  glow.addColorStop(0, "rgba(255,214,120,0.95)");
  glow.addColorStop(0.25, "rgba(255,160,70,0.45)");
  glow.addColorStop(1, "rgba(255,140,60,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 200, sunY - 200, 400, 400);
  ctx.fillStyle = "#ffe3a1";
  ctx.beginPath(); ctx.arc(sunX, sunY, 44, 0, Math.PI * 2); ctx.fill();
  // Layered dusk clouds, drifting with heading so turns read.
  ctx.fillStyle = "rgba(74,34,92,0.55)";
  const off = (state.plane.heading * 300) % 520;
  for (let i = -1; i < 4; i++) {
    const x = i * 520 - off, y = 66 + (i % 2) * 54;
    blob(ctx, x + 130, y, 210, 26); blob(ctx, x + 330, y + 34, 150, 20);
  }
}

function blob(ctx, x, y, w, h) {
  ctx.beginPath(); ctx.ellipse(x, y, w / 2, h / 2, 0, 0, Math.PI * 2); ctx.fill();
}

function drawSea(ctx, state) {
  const sea = ctx.createLinearGradient(0, VIEW.horizon, 0, VIEW.h + 160);
  sea.addColorStop(0, "#2a7d8c"); sea.addColorStop(0.35, "#155e73");
  sea.addColorStop(1, "#0a2c47");
  ctx.fillStyle = sea;
  ctx.fillRect(-260, VIEW.horizon, VIEW.w + 520, VIEW.h);
  // Sun glitter path and moving wave bands give speed over water.
  ctx.fillStyle = "rgba(255,190,90,0.20)";
  ctx.beginPath();
  ctx.moveTo(880, VIEW.horizon); ctx.lineTo(960, VIEW.horizon);
  ctx.lineTo(1080, VIEW.h + 80); ctx.lineTo(720, VIEW.h + 80);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "rgba(210,245,255,0.28)"; ctx.lineWidth = 2;
  const travelled = state.plane.z * 0.02 + state.t * 2;
  for (let i = 0; i < 16; i++) {
    const f = ((i / 16 + (travelled % 1) / 16) % 1);
    const y = VIEW.horizon + Math.pow(f, 2.1) * 430;
    const spread = 60 + f * 700;
    ctx.beginPath();
    ctx.moveTo(VIEW.w / 2 - spread, y);
    ctx.quadraticCurveTo(VIEW.w / 2, y + 7 * f, VIEW.w / 2 + spread, y);
    ctx.stroke();
  }
  // Reef shallows: pale coral patches that punish low flight.
  const rand = seeded(31);
  ctx.fillStyle = "rgba(120,225,205,0.30)";
  for (let i = 0; i < 26; i++) {
    const wx = (rand() - 0.5) * 5200, wz = rand() * 5200 - 400;
    const p = project(state, wx, wz, 0);
    if (p && p.depth < 2600) blob(ctx, p.x, p.y, 150 * p.scale, 22 * p.scale);
  }
}

function drawThermals(ctx, state) {
  for (const thermal of THERMALS) {
    const base = project(state, thermal.x, thermal.z, 0);
    if (!base || base.depth > 2400 || base.depth < 380) continue;
    ctx.strokeStyle = "rgba(255,240,190,0.75)"; ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      const rise = ((state.t * 26 + i * 52) % 150);
      const p = project(state, thermal.x, thermal.z, rise);
      if (!p) continue;
      const w = thermal.r * 1.15 * p.scale * (1 - rise / 260);
      ctx.beginPath(); ctx.ellipse(p.x, p.y, w, w * 0.16, 0, 0, Math.PI * 2); ctx.stroke();
    }
    label(ctx, "THERMAL ↑", base.x, base.y - 118 * base.scale, 15, "#fff0be");
  }
}

function groundRing(state, cx, cz, r, altitude, steps = 30) {
  const pts = [];
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const p = project(state, cx + Math.cos(a) * r, cz + Math.sin(a) * r, altitude);
    if (!p) return null;
    pts.push(p);
  }
  return pts;
}

function poly(ctx, pts) {
  ctx.beginPath();
  pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  ctx.closePath();
}

function drawIsland(ctx, state, island) {
  const base = project(state, island.x, island.z, 0);
  if (!base || base.depth > 5200) return;
  const sand = groundRing(state, island.x, island.z, island.r * 1.10, 0);
  const green = groundRing(state, island.x, island.z, island.r, 3);
  if (!sand || !green) return;
  ctx.fillStyle = "#e8cf8f"; poly(ctx, sand); ctx.fill();
  ctx.fillStyle = island.hue; poly(ctx, green); ctx.fill();
  // Shaded cone peak rising from the island's shoulder.
  const apex = project(state, island.x - island.r * 0.16, island.z + island.r * 0.1, island.peak * 1.7);
  const skirt = groundRing(state, island.x - island.r * 0.16, island.z + island.r * 0.1, island.r * 0.52, 4, 18);
  if (apex && skirt) {
    ctx.fillStyle = shade(island.hue, -30);
    ctx.beginPath(); ctx.moveTo(apex.x, apex.y);
    skirt.forEach((p) => ctx.lineTo(p.x, p.y));
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = shade(island.hue, 22);
    ctx.beginPath(); ctx.moveTo(apex.x, apex.y);
    skirt.slice(0, 10).forEach((p) => ctx.lineTo(p.x, p.y));
    ctx.closePath(); ctx.fill();
  }
  drawRunway(ctx, state, island, base);
  drawVillage(ctx, state, island, base);
  drawTargetRing(ctx, state, island, base);
  const tag = island.done ? "\u2713 " + island.name : island.name;
  label(ctx, tag, base.x, (apex ? apex.y : base.y) - 22,
    clamp(30 * base.scale + 12, 15, 30), island.done ? "#b8ffc9" : "#fff6df");
}

function drawRunway(ctx, state, island, base) {
  const dir = island.runway, len = island.r * 1.25, wid = island.r * 0.16;
  const corners = [[-len / 2, -wid / 2], [len / 2, -wid / 2],
    [len / 2, wid / 2], [-len / 2, wid / 2]].map(([a, b]) => {
    const x = island.x + a * Math.cos(dir) - b * Math.sin(dir);
    const z = island.z + a * Math.sin(dir) + b * Math.cos(dir);
    return project(state, x, z, 4);
  });
  if (corners.some((c) => !c)) return;
  ctx.fillStyle = "#4a4453";
  ctx.beginPath();
  corners.forEach((c, i) => i ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y));
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.9)"; ctx.lineWidth = Math.max(1, 3 * base.scale);
  ctx.setLineDash([10 * base.scale + 3, 8 * base.scale + 3]);
  ctx.beginPath();
  const a = project(state, island.x - Math.cos(dir) * len / 2,
    island.z - Math.sin(dir) * len / 2, 5);
  const b = project(state, island.x + Math.cos(dir) * len / 2,
    island.z + Math.sin(dir) * len / 2, 5);
  if (a && b) { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  ctx.setLineDash([]);
}

function drawVillage(ctx, state, island, base) {
  if (base.depth > 2600) return;
  const rand = seeded(island.name.length * 977 + island.r);
  for (let i = 0; i < 9; i++) {
    const a = rand() * Math.PI * 2, rr = island.r * (0.35 + rand() * 0.45);
    const p = project(state, island.x + Math.cos(a) * rr,
      island.z + Math.sin(a) * rr * 0.8, 10);
    if (!p) continue;
    const s = clamp(26 * p.scale, 3, 30);
    ctx.fillStyle = "#fff4e0"; ctx.fillRect(p.x - s / 2, p.y - s * 0.7, s, s * 0.7);
    ctx.fillStyle = "#c7432e";
    ctx.beginPath();
    ctx.moveTo(p.x - s * 0.62, p.y - s * 0.7);
    ctx.lineTo(p.x, p.y - s * 1.25); ctx.lineTo(p.x + s * 0.62, p.y - s * 0.7);
    ctx.closePath(); ctx.fill();
    // Lit windows: the village is waiting for its medicine.
    ctx.fillStyle = "#ffd76a";
    ctx.fillRect(p.x - s * 0.16, p.y - s * 0.45, s * 0.3, s * 0.3);
  }
  // Palms around the shore.
  ctx.strokeStyle = "#14532d"; ctx.lineWidth = Math.max(1, 3 * base.scale);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + rand() * 0.4;
    const p = project(state, island.x + Math.cos(a) * island.r * 0.88,
      island.z + Math.sin(a) * island.r * 0.7, 0);
    if (!p) continue;
    const hgt = clamp(52 * p.scale, 4, 64);
    ctx.beginPath(); ctx.moveTo(p.x, p.y);
    ctx.quadraticCurveTo(p.x + hgt * 0.18, p.y - hgt * 0.7, p.x + hgt * 0.3, p.y - hgt);
    ctx.stroke();
    for (let f = 0; f < 5; f++) {
      const fa = -0.4 - f * 0.55;
      ctx.beginPath(); ctx.moveTo(p.x + hgt * 0.3, p.y - hgt);
      ctx.quadraticCurveTo(
        p.x + hgt * 0.3 + Math.cos(fa) * hgt * 0.42,
        p.y - hgt + Math.sin(fa) * hgt * 0.3 - hgt * 0.12,
        p.x + hgt * 0.3 + Math.cos(fa) * hgt * 0.6,
        p.y - hgt + Math.sin(fa) * hgt * 0.42);
      ctx.stroke();
    }
  }
}

function drawTargetRing(ctx, state, island, base) {
  if (island.done) return;
  const pulse = 1 + Math.sin(state.t * 3.2) * 0.04;
  const ring = groundRing(state, island.x, island.z, island.r * 0.92 * pulse, 7, 36);
  if (ring) {
    ctx.strokeStyle = "#ffe45e"; ctx.lineWidth = clamp(7 * base.scale, 2, 8);
    poly(ctx, ring); ctx.stroke();
    ctx.strokeStyle = "rgba(255,228,94,0.4)"; ctx.lineWidth = 2;
    const outer = groundRing(state, island.x, island.z, island.r * 1.0 * pulse, 7, 36);
    if (outer) { poly(ctx, outer); ctx.stroke(); }
  }
  const beam = ctx.createLinearGradient(0, base.y - 300 * base.scale, 0, base.y);
  beam.addColorStop(0, "rgba(255,228,94,0)");
  beam.addColorStop(1, "rgba(255,228,94,0.34)");
  ctx.fillStyle = beam;
  const bw = clamp(46 * base.scale, 5, 52);
  ctx.fillRect(base.x - bw / 2, base.y - 300 * base.scale, bw, 300 * base.scale);
}

function drawStorm(ctx, state, storm) {
  const centre = project(state, storm.x, storm.z, 185);
  if (!centre || centre.depth > 4600) return;
  const w = Math.min(storm.r * 2 * centre.scale, 760);
  // Intent first: ghost cell + arrow where it will be in 12 seconds.
  const intent = stormIntent(storm);
  const ghost = project(state, intent.x, intent.z, 185);
  if (ghost) {
    ctx.strokeStyle = "rgba(255,120,90,0.95)"; ctx.lineWidth = 3;
    ctx.setLineDash([12, 9]);
    ctx.beginPath();
    ctx.ellipse(ghost.x, ghost.y, w * 0.46, w * 0.17, 0, 0, Math.PI * 2);
    ctx.stroke(); ctx.setLineDash([]);
    arrow(ctx, centre.x, centre.y - w * 0.24, ghost.x, ghost.y - w * 0.24, "#ff8a66");
    label(ctx, "BADAI → 12 dtk", ghost.x, ghost.y - w * 0.30, 16, "#ffb59d");
  }
  const rand = seeded(Math.round(storm.seed * 100));
  for (let i = 0; i < 11; i++) {
    const ox = (rand() - 0.5) * w * 0.82, oy = (rand() - 0.5) * w * 0.20;
    ctx.fillStyle = i % 3 ? "rgba(43,38,66,0.88)" : "rgba(84,72,116,0.88)";
    blob(ctx, centre.x + ox, centre.y + oy, w * (0.30 + rand() * 0.24), w * 0.17);
  }
  ctx.strokeStyle = "rgba(170,210,255,0.55)"; ctx.lineWidth = 2;
  for (let i = 0; i < 22; i++) {
    const rx = centre.x + (rand() - 0.5) * w * 0.8;
    const ry = centre.y + w * 0.08 + ((state.t * 240 + i * 37) % Math.max(30, w * 0.34));
    ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 7, ry + 24); ctx.stroke();
  }
  if (Math.sin(state.t * 2.7 + storm.seed * 9) > 0.965) {
    ctx.strokeStyle = "#fff6b0"; ctx.lineWidth = 4;
    ctx.beginPath();
    let lx = centre.x, ly = centre.y + w * 0.05;
    ctx.moveTo(lx, ly);
    for (let i = 0; i < 4; i++) { lx += (rand() - 0.5) * 46; ly += w * 0.09; ctx.lineTo(lx, ly); }
    ctx.stroke();
  }
}

function drawCrates(ctx, state) {
  for (const crate of state.crates) {
    const p = project(state, crate.x, crate.z, crate.altitude);
    if (!p) continue;
    const s = clamp(44 * p.scale, 6, 54);
    ctx.fillStyle = "#ffdf6b";
    ctx.beginPath(); ctx.arc(p.x, p.y - s * 0.8, s * 0.75, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = "rgba(60,40,20,0.8)"; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x - s * 0.72, p.y - s * 0.8); ctx.lineTo(p.x, p.y);
    ctx.moveTo(p.x + s * 0.72, p.y - s * 0.8); ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.fillStyle = "#b4622a"; ctx.fillRect(p.x - s * 0.42, p.y, s * 0.84, s * 0.66);
    ctx.fillStyle = "#fff";
    ctx.fillRect(p.x - s * 0.10, p.y + s * 0.10, s * 0.2, s * 0.46);
    ctx.fillRect(p.x - s * 0.26, p.y + s * 0.23, s * 0.52, s * 0.2);
  }
}

function drawRain(ctx, state) {
  ctx.fillStyle = `rgba(24,26,54,${0.34 * state.exposure})`;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  ctx.strokeStyle = "rgba(200,228,255,0.65)"; ctx.lineWidth = 2;
  const rand = seeded(Math.floor(state.t * 14));
  for (let i = 0; i < 130 * state.exposure; i++) {
    const x = rand() * VIEW.w, y = rand() * VIEW.h;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 13, y + 42); ctx.stroke();
  }
}

// The plane, seen from behind and slightly above: broad red-and-white
// wing, tail toward camera, spinning prop disc ahead of the nose.
function drawPlane(ctx, state) {
  const p = state.plane;
  const shake = state.exposure * 7;
  const x = VIEW.w / 2 + Math.sin(state.t * 31) * shake;
  const y = 548 - p.pitch * 42 + Math.cos(state.t * 27) * shake;
  // Shadow on the sea far below.
  ctx.fillStyle = "rgba(6,24,40,0.35)";
  blob(ctx, x + 26, 692, 300 - clamp(p.altitude, 0, 300) * 0.45, 34);
  ctx.save();
  ctx.translate(x, y); ctx.rotate(p.bank * 0.82);
  // Propeller disc + nose.
  ctx.fillStyle = "rgba(255,240,210,0.20)";
  ctx.beginPath(); ctx.ellipse(0, -86, 108, 20, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(255,240,210,0.5)"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(0, -86, 108, 20, 0, 0, Math.PI * 2); ctx.stroke();
  // Main wing: white with red tips, medicine crosses on each panel.
  wing(ctx, -1); wing(ctx, 1);
  // Fuselage tapering to the tail.
  const body = ctx.createLinearGradient(0, -96, 0, 96);
  body.addColorStop(0, "#ffffff"); body.addColorStop(0.6, "#f3e9dc");
  body.addColorStop(1, "#d8c9b4");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -98);
  ctx.quadraticCurveTo(40, -70, 34, -6);
  ctx.quadraticCurveTo(28, 52, 13, 92);
  ctx.lineTo(-13, 92);
  ctx.quadraticCurveTo(-28, 52, -34, -6);
  ctx.quadraticCurveTo(-40, -70, 0, -98);
  ctx.fill();
  ctx.fillStyle = "#d63a2c"; // red cheatline
  ctx.fillRect(-35, -18, 70, 13);
  // Canopy glass with sunset glint.
  const glass = ctx.createLinearGradient(-24, -72, 24, -30);
  glass.addColorStop(0, "#9fe4ff"); glass.addColorStop(0.55, "#2d6f9e");
  glass.addColorStop(1, "#173f63");
  ctx.fillStyle = glass;
  ctx.beginPath(); ctx.ellipse(0, -50, 25, 30, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.beginPath(); ctx.ellipse(-9, -62, 8, 15, -0.5, 0, Math.PI * 2); ctx.fill();
  // Tailplane + fin with registration.
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.moveTo(-96, 78); ctx.lineTo(-14, 62); ctx.lineTo(14, 62); ctx.lineTo(96, 78);
  ctx.lineTo(88, 94); ctx.lineTo(-88, 94); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#d63a2c";
  ctx.fillRect(-96, 76, 26, 17); ctx.fillRect(70, 76, 26, 17);
  ctx.beginPath();
  ctx.moveTo(-7, 92); ctx.lineTo(0, 34); ctx.lineTo(9, 92); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#fff"; ctx.font = "bold 12px Trebuchet MS, sans-serif";
  ctx.textAlign = "center"; ctx.fillText("PK-PRT", 0, 84);
  // Navigation lights, lit.
  ctx.fillStyle = "#ff4b3e"; ctx.beginPath(); ctx.arc(-252, -4, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#43ff7a"; ctx.beginPath(); ctx.arc(252, -4, 7, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function wing(ctx, side) {
  ctx.fillStyle = "#fdf8ef";
  ctx.beginPath();
  ctx.moveTo(side * 22, -34); ctx.lineTo(side * 258, -16);
  ctx.lineTo(side * 258, 8); ctx.lineTo(side * 24, 16);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#d63a2c";
  ctx.beginPath();
  ctx.moveTo(side * 196, -21); ctx.lineTo(side * 258, -16);
  ctx.lineTo(side * 258, 8); ctx.lineTo(side * 196, 10);
  ctx.closePath(); ctx.fill();
  // Red cross on the white panel: this plane carries medicine.
  ctx.fillRect(side * 118 - 6, -26, 12, 34);
  ctx.fillRect(side * 118 - 17, -15, 34, 12);
  ctx.strokeStyle = "rgba(90,60,40,0.35)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(side * 60, -31); ctx.lineTo(side * 60, 14); ctx.stroke();
}

function drawHud(ctx, state) {
  const p = state.plane;
  drawCompass(ctx, state);
  // Lit instrument cluster, top-left: altitude, speed, heading.
  panel(ctx, 18, 16, 318, 118);
  gauge(ctx, 78, 74, 46, p.altitude / WORLD.ceiling, "ALT", Math.round(p.altitude) + " m");
  gauge(ctx, 176, 74, 46, p.speedKt / 115, "SPD", Math.round(p.speedKt) + " kt");
  gauge(ctx, 274, 74, 46, headingDegrees(p) / 360, "HDG",
    String(headingDegrees(p)).padStart(3, "0") + "°");
  // Sun clock + villages, top-right.
  panel(ctx, 902, 16, 360, 118);
  ctx.fillStyle = "#fff6df"; ctx.font = "bold 19px Trebuchet MS, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("SEBELUM GELAP  " + clock(state.sunLeft), 922, 48);
  bar(ctx, 922, 60, 320, 16, state.sunLeft / WORLD.sunSeconds, "#ffb340");
  ctx.font = "bold 21px Trebuchet MS, sans-serif";
  ctx.fillText("Desa terlayani  " + state.delivered + " / " + WORLD.villagesToWin
    + "   " + state.islands.map((i) => i.done ? "●" : "○").join(" "), 922, 112);
  // Fuel, hull, cargo, wind layer — bottom corners, clear of the plane.
  panel(ctx, 18, 574, 300, 122);
  meter(ctx, 38, 606, "BENSIN", p.fuel / 100, p.fuel < 25 ? "#ff5a47" : "#ffd76a",
    Math.round(p.fuel) + "%");
  meter(ctx, 38, 648, "LAMBUNG", p.hull / 100, p.hull < 35 ? "#ff5a47" : "#7be495",
    Math.round(p.hull) + "%");
  panel(ctx, 962, 574, 300, 122);
  ctx.fillStyle = "#fff6df"; ctx.font = "bold 20px Trebuchet MS, sans-serif";
  ctx.fillText("Obat tersisa: " + p.cargo + " peti", 982, 608);
  const layer = windLayerAt(p.altitude);
  ctx.font = "bold 16px Trebuchet MS, sans-serif"; ctx.fillStyle = "#ffe9a8";
  wrapText(ctx, "Angin: " + layer.label, 982, 640, 262, 21);
  drawWindLayers(ctx, state);
  drawTargetPointer(ctx, state);
  if (state.message && state.t < state.messageUntil) {
    ctx.font = "bold 30px Trebuchet MS, sans-serif"; ctx.textAlign = "center";
    ctx.fillStyle = "rgba(24,12,44,0.72)";
    const w = ctx.measureText(state.message).width + 44;
    roundRect(ctx, VIEW.w / 2 - w / 2, 158, w, 52, 14); ctx.fill();
    ctx.fillStyle = "#fff3d6";
    ctx.fillText(state.message, VIEW.w / 2, 194);
  }
  if (state.paused) label(ctx, "⏸ JEDA — P untuk lanjut", VIEW.w / 2, 300, 34, "#fff6df");
}

function drawWindLayers(ctx, state) {
  // Left-edge layer stack: where you are in the wind, at a glance.
  const x = 18, y0 = 190, h = 56;
  [...WIND_LAYERS].reverse().forEach((layer, i) => {
    const y = y0 + i * (h + 8);
    const active = windLayerAt(state.plane.altitude).id === layer.id;
    ctx.fillStyle = active ? "rgba(255,183,64,0.92)" : "rgba(24,16,52,0.62)";
    roundRect(ctx, x, y, 196, h, 12); ctx.fill();
    ctx.fillStyle = active ? "#33190a" : "#ffe9c4";
    ctx.font = "bold 16px Trebuchet MS, sans-serif"; ctx.textAlign = "left";
    const arrows = layer.id === "high" ? "≫≫≫ cepat" : layer.id === "mid" ? "≫ netral" : "≫ thermal ↑";
    ctx.fillText((active ? "✈ " : "") + layer.id.toUpperCase() + "  " + arrows, x + 14, y + 34);
  });
}

function drawTargetPointer(ctx, state) {
  const next = state.islands.filter((i) => !i.done)
    .sort((a, b) => dist(state, a) - dist(state, b))[0];
  if (!next || state.mode !== "play") return;
  const bearing = Math.atan2(next.x - state.plane.x, next.z - state.plane.z);
  let rel = bearing - state.plane.heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  const cx = VIEW.w / 2, cy = 128;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(rel);
  ctx.fillStyle = "#ffe45e";
  ctx.beginPath(); ctx.moveTo(0, -26); ctx.lineTo(13, 12); ctx.lineTo(-13, 12);
  ctx.closePath(); ctx.fill(); ctx.restore();
  label(ctx, next.name + " · " + Math.round(dist(state, next)) + " m",
    cx, cy + 42, 19, "#fff6df");
}

function drawCompass(ctx, state) {
  const hdg = headingDegrees(state.plane);
  ctx.fillStyle = "rgba(24,16,52,0.62)";
  roundRect(ctx, VIEW.w / 2 - 190, 14, 380, 40, 12); ctx.fill();
  ctx.font = "bold 19px Trebuchet MS, sans-serif"; ctx.textAlign = "center";
  const points = [[0, "U"], [45, "TL"], [90, "T"], [135, "TG"],
    [180, "S"], [225, "BD"], [270, "B"], [315, "BL"]];
  for (const [deg, name] of points) {
    let rel = deg - hdg;
    while (rel > 180) rel -= 360;
    while (rel < -180) rel += 360;
    if (Math.abs(rel) > 78) continue;
    ctx.fillStyle = deg === 0 ? "#ffe45e" : "#fff0d0";
    ctx.fillText(name, VIEW.w / 2 + rel * 2.3, 42);
  }
  ctx.fillStyle = "#ffe45e";
  ctx.beginPath();
  ctx.moveTo(VIEW.w / 2, 58); ctx.lineTo(VIEW.w / 2 - 8, 70); ctx.lineTo(VIEW.w / 2 + 8, 70);
  ctx.closePath(); ctx.fill();
}

function gauge(ctx, x, y, r, frac, name, value) {
  ctx.fillStyle = "#14102e";
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#ffb340"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x, y, r - 2, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = "rgba(255,240,210,0.5)"; ctx.lineWidth = 2;
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI * 0.75 + (i / 8) * Math.PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * (r - 10), y + Math.sin(a) * (r - 10));
    ctx.lineTo(x + Math.cos(a) * (r - 4), y + Math.sin(a) * (r - 4));
    ctx.stroke();
  }
  const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = "#ffe45e"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(a) * (r - 13), y + Math.sin(a) * (r - 13)); ctx.stroke();
  ctx.fillStyle = "#fff6df"; ctx.textAlign = "center";
  ctx.font = "bold 13px Trebuchet MS, sans-serif"; ctx.fillText(name, x, y + 22);
  ctx.font = "bold 16px Trebuchet MS, sans-serif"; ctx.fillText(value, x, y + 40);
}

function meter(ctx, x, y, name, frac, colour, value) {
  ctx.fillStyle = "#fff6df"; ctx.font = "bold 17px Trebuchet MS, sans-serif";
  ctx.textAlign = "left"; ctx.fillText(name, x, y + 6);
  bar(ctx, x + 108, y - 9, 118, 17, frac, colour);
  ctx.fillText(value, x + 234, y + 6);
}

function bar(ctx, x, y, w, h, frac, colour) {
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  roundRect(ctx, x, y, w, h, h / 2); ctx.fill();
  ctx.fillStyle = colour;
  if (frac > 0.01) { roundRect(ctx, x, y, w * clamp(frac, 0, 1), h, h / 2); ctx.fill(); }
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = "rgba(24,16,52,0.66)";
  roundRect(ctx, x, y, w, h, 16); ctx.fill();
  ctx.strokeStyle = "rgba(255,200,110,0.45)"; ctx.lineWidth = 2;
  roundRect(ctx, x, y, w, h, 16); ctx.stroke();
}

function drawOverlay(ctx, state) {
  ctx.fillStyle = state.mode === "title" ? "rgba(26,12,48,0.42)" : "rgba(20,10,42,0.58)";
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const cx = VIEW.w / 2;
  ctx.textAlign = "center";
  if (state.mode === "title") {
    ctx.fillStyle = "#ffe9a8"; ctx.font = "bold 30px Trebuchet MS, sans-serif";
    ctx.fillText("PESAWAT PERINTIS · KEPULAUAN REMPAH", cx, 162);
    ctx.fillStyle = "#ffffff"; ctx.font = "900 78px Trebuchet MS, sans-serif";
    ctx.shadowColor = "rgba(0,0,0,0.45)"; ctx.shadowBlur = 18; ctx.shadowOffsetY = 5;
    ctx.fillText("PERINTIS", cx, 240);
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.fillStyle = "#ffd76a"; ctx.font = "bold 38px Trebuchet MS, sans-serif";
    ctx.fillText("Antar Obat Sebelum Gelap", cx, 288);
    ctx.fillStyle = "#fff6df"; ctx.font = "24px Trebuchet MS, sans-serif";
    ctx.fillText("Medicine run before dark — serve 4 of 5 island villages.", cx, 326);
    panel(ctx, cx - 430, 348, 860, 178);
    ctx.font = "23px Trebuchet MS, sans-serif"; ctx.fillStyle = "#fff6df";
    const lines = [
      "Pilih lapisan angin: atas cepat tapi boros, bawah ada thermal gratis.",
      "Badai menunjukkan arah gesernya 12 detik ke depan — hindari lebih awal.",
      "Di atas cincin kuning, turun <230 m, pelan <92 kt, lalu SPACE antar obat.",
      "←→ belok · ↑↓ naik/turun · W/S gas · mouse ikut mengemudi · P jeda · M suara",
    ];
    lines.forEach((line, i) => ctx.fillText(line, cx, 392 + i * 38));
    ctx.fillStyle = "#ffe45e"; ctx.font = "bold 32px Trebuchet MS, sans-serif";
    ctx.fillText("▶  ENTER — LEPAS LANDAS", cx, 596);
    return;
  }
  const win = state.mode === "win";
  ctx.fillStyle = win ? "#b8ffc9" : "#ffb59d";
  ctx.font = "900 76px Trebuchet MS, sans-serif";
  ctx.fillText(win ? "EMPAT DESA TERLAYANI!" : "GELAP MENANG", cx, 190);
  ctx.fillStyle = "#fff6df"; ctx.font = "28px Trebuchet MS, sans-serif";
  ctx.fillText(state.endLine, cx, 244);
  panel(ctx, cx - 330, 286, 660, 218);
  ctx.font = "bold 27px Trebuchet MS, sans-serif"; ctx.textAlign = "left";
  const rows = [
    ["Desa terlayani", state.delivered + " / 5  (×100)"],
    ["Sisa bensin", Math.round(state.plane.fuel) + "%"],
    ["Sisa lambung", Math.round(state.plane.hull) + "%"],
    ["Sisa cahaya", clock(state.sunLeft)],
  ];
  rows.forEach(([k, v], i) => {
    ctx.fillStyle = "#ffe9c4"; ctx.fillText(k, cx - 280, 342 + i * 44);
    ctx.fillStyle = "#ffffff"; ctx.textAlign = "right";
    ctx.fillText(v, cx + 280, 342 + i * 44); ctx.textAlign = "left";
  });
  ctx.textAlign = "center"; ctx.fillStyle = "#ffe45e";
  ctx.font = "900 44px Trebuchet MS, sans-serif";
  ctx.fillText("SKOR  " + state.score, cx, 580);
  ctx.font = "bold 26px Trebuchet MS, sans-serif"; ctx.fillStyle = "#fff6df";
  ctx.fillText("ENTER — TERBANG LAGI", cx, 634);
}

function label(ctx, text, x, y, size, colour) {
  ctx.font = `bold ${size}px Trebuchet MS, sans-serif`;
  ctx.textAlign = "center";
  ctx.lineWidth = 5; ctx.strokeStyle = "rgba(24,12,44,0.75)";
  ctx.strokeText(text, x, y);
  ctx.fillStyle = colour; ctx.fillText(text, x, y);
}

function arrow(ctx, x1, y1, x2, y2, colour) {
  ctx.strokeStyle = colour; ctx.fillStyle = colour; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  const a = Math.atan2(y2 - y1, x2 - x1);
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - Math.cos(a - 0.45) * 22, y2 - Math.sin(a - 0.45) * 22);
  ctx.lineTo(x2 - Math.cos(a + 0.45) * 22, y2 - Math.sin(a + 0.45) * 22);
  ctx.closePath(); ctx.fill();
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(" "); let line = "", yy = y;
  for (const word of words) {
    if (ctx.measureText(line + word).width > maxWidth && line) {
      ctx.fillText(line, x, yy); line = ""; yy += lineHeight;
    }
    line += word + " ";
  }
  ctx.fillText(line.trim(), x, yy);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function clock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp((n >> 16) + amt, 0, 255);
  const g = clamp(((n >> 8) & 255) + amt, 0, 255);
  const b = clamp((n & 255) + amt, 0, 255);
  return `rgb(${r},${g},${b})`;
}
