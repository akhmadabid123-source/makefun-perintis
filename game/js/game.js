// game.js — state machine, input and the sortie loop for Perintis.
// Keyboard and mouse both fly; deterministic ?demo= states render the
// exact frames the screenshots were taken from.

import { ISLANDS, WORLD, dropVerdict, scoreFor, missionVerdict } from "./world.js";
import { newPlane, stepPlane, hazardDamage } from "./plane.js";
import { newStorms, stepStorms, stormExposure } from "./ai.js";
import { PerintisAudio } from "./audio.js";
import { drawScene } from "./render.js";

const canvas = document.getElementById("sky");
const ctx = canvas.getContext("2d");
const audio = new PerintisAudio();
const keys = new Set();
let mouse = null;

export function newGame() {
  return {
    mode: "title", paused: false, t: 0,
    plane: newPlane(),
    islands: ISLANDS.map((i) => ({ ...i, done: false })),
    storms: newStorms(), crates: [],
    sunLeft: WORLD.sunSeconds, delivered: 0,
    message: "", messageUntil: 0, exposure: 0,
    score: 0, endLine: "", warnedStorm: false, thermalSaid: false,
  };
}

let state = newGame();

function say(text, seconds = 3.2) {
  state.message = text;
  state.messageUntil = state.t + seconds;
}

function startSortie() {
  const keepMode = "play";
  state = newGame();
  state.mode = keepMode;
  say("Kenari di depan — cincin kuning, SPACE untuk antar obat!", 4.5);
  audio.ensure(); audio.blip(523, 0.2, "triangle", 0.1);
}

function endSortie(verdict) {
  state.mode = verdict === "win" ? "win" : "loss";
  state.score = scoreFor({
    delivered: state.delivered, fuel: state.plane.fuel,
    hull: state.plane.hull, sunLeft: state.sunLeft,
  });
  state.endLine = {
    win: "Obat sampai sebelum gelap. Lampu desa menyala satu-satu di bawahmu.",
    "loss-hull": "Lambung menyerah — pesawat perintis ditambatkan di pantai terdekat.",
    "loss-fuel": "Bensin habis di atas laut. Besok, pilih lapisan angin lebih hemat.",
    "loss-dark": "Matahari tenggelam dan desa yang belum terlayani menunggu pagi.",
  }[verdict];
  audio.fanfare(state.mode === "win");
}

function dropCrate() {
  const p = state.plane;
  if (p.cargo <= 0) { say("Peti obat habis!"); audio.refused(); return; }
  const target = state.islands
    .filter((i) => !i.done)
    .sort((a, b) =>
      Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
  const verdict = dropVerdict(p, target);
  if (!verdict.ok) {
    say("Belum bisa antar ke " + target.name + ": " + verdict.why);
    audio.refused();
    return;
  }
  p.cargo -= 1;
  state.crates.push({
    x: p.x, z: p.z, altitude: p.altitude - 6,
    vx: Math.sin(p.heading) * 14, vz: Math.cos(p.heading) * 14,
    island: target,
  });
  say("Peti meluncur ke " + target.name + "…", 2.2);
  audio.blip(392, 0.18, "triangle", 0.1);
}

function stepCrates(dt) {
  for (const crate of state.crates) {
    crate.altitude -= dt * 26;
    crate.x += crate.vx * dt; crate.z += crate.vz * dt;
    crate.vx *= 1 - dt * 0.7; crate.vz *= 1 - dt * 0.7;
    if (crate.altitude <= 12 && !crate.landed) {
      crate.landed = true;
      crate.island.done = true;
      state.delivered += 1;
      say("✓ " + crate.island.name + " terlayani! (" + state.delivered
        + "/" + WORLD.villagesToWin + ") Pesawat makin ringan.", 4);
      audio.delivered();
    }
  }
  state.crates = state.crates.filter((c) => !c.landed);
}

function readInput() {
  const input = { turn: 0, pitch: 0, throttle: 0 };
  if (keys.has("arrowleft") || keys.has("a")) input.turn -= 1;
  if (keys.has("arrowright") || keys.has("d")) input.turn += 1;
  if (keys.has("arrowup")) input.pitch += 1;
  if (keys.has("arrowdown")) input.pitch -= 1;
  if (keys.has("w")) input.throttle += 1;
  if (keys.has("s")) input.throttle -= 1;
  if (mouse && state.mode === "play") {
    input.turn += clampInput((mouse.x - 0.5) * 2.4);
    input.pitch += clampInput((0.46 - mouse.y) * 2.2);
  }
  input.turn = clampInput(input.turn);
  input.pitch = clampInput(input.pitch);
  return input;
}

function clampInput(v) { return Math.max(-1, Math.min(1, v)); }

function step(dt) {
  state.t += dt;
  if (state.mode !== "play" || state.paused) {
    // Title and end screens still breathe: storms drift, sun holds.
    stepStorms(state.storms, state.plane, state.islands, dt * 0.4, state.t);
    audio.update(state.plane, 0, false);
    return;
  }
  const input = readInput();
  stepPlane(state.plane, input, dt);
  stepStorms(state.storms, state.plane, state.islands, dt, state.t);
  stepCrates(dt);
  state.sunLeft = Math.max(0, state.sunLeft - dt);

  state.exposure = stormExposure(state.storms, state.plane);
  if (state.exposure > 0.05) {
    state.plane.hull -= state.exposure * 11 * dt;
    state.plane.speedKt -= state.exposure * 16 * dt;
    if (!state.warnedStorm) {
      state.warnedStorm = true;
      say("⚠ Di dalam badai! Ikuti panah merah — keluar sebelum lambung habis.", 4);
      audio.thunder();
    }
  } else if (state.exposure === 0) state.warnedStorm = false;

  const hazard = hazardDamage(state.plane);
  if (hazard.rate > 0) {
    state.plane.hull -= hazard.rate * dt;
    if (hazard.rate >= 100) state.plane.hull = 0;
    else say("⚠ " + hazard.why + " — naik!", 1.6);
  }
  state.plane.hull = Math.max(0, state.plane.hull);

  const verdict = missionVerdict({
    delivered: state.delivered, hull: state.plane.hull,
    fuel: state.plane.fuel, sunLeft: state.sunLeft,
  });
  if (verdict) endSortie(verdict);
  audio.update(state.plane, state.exposure, true);
}

// Deterministic frames for screenshots: the game's own code renders
// each ?demo= state, frozen at a composed moment of a real sortie.
export function demoState(name) {
  const s = newGame();
  s.t = 42;
  if (name === "cover" || name === "title") {
    s.mode = "title";
    s.plane.x = -120; s.plane.z = 180; s.plane.altitude = 150;
    s.plane.heading = 0.10; s.plane.speedKt = 74; s.plane.bank = 0.18;
    s.plane.pitch = -0.45;
    s.sunLeft = 138;
    s.storms[0].x = 1750; s.storms[0].z = 2600;
    s.storms[1].x = -2100; s.storms[1].z = 3400;
    s.storms[2].x = 900; s.storms[2].z = 4700;
  } else if (name === "play") {
    s.mode = "play";
    s.plane.x = 330; s.plane.z = 1150; s.plane.altitude = 196;
    s.plane.heading = 0.88; s.plane.speedKt = 88; s.plane.throttle = 0.86;
    s.plane.bank = 0.42; s.plane.pitch = 0.12;
    s.plane.fuel = 71; s.plane.hull = 88; s.plane.cargo = 3;
    s.islands[0].done = true; s.islands[2].done = true;
    s.delivered = 2; s.sunLeft = 96; s.exposure = 0;
    s.storms[0].x = 2350; s.storms[0].z = 1650;
    s.storms[1].x = -1400; s.storms[1].z = 3600;
    s.message = "Lapis atas: angin buritan +22% — Sagu di depan kanan!";
    s.messageUntil = 99;
    s.crates.push({ x: 760, z: 1620, altitude: 120, vx: 0, vz: 0, island: s.islands[1] });
  } else if (name === "drop") {
    s.mode = "play";
    s.plane.x = -1280; s.plane.z = 1580; s.plane.altitude = 132;
    s.plane.heading = -0.42; s.plane.speedKt = 61; s.plane.bank = -0.22;
    s.plane.fuel = 54; s.plane.hull = 76; s.plane.cargo = 2;
    s.islands[0].done = true; s.islands[1].done = true;
    s.delivered = 2; s.sunLeft = 61;
    s.storms[0].x = 1500; s.storms[0].z = 3200;
    s.storms[1].x = -2600; s.storms[1].z = 4200;
    s.storms[2].x = 600; s.storms[2].z = 4800;
    s.message = "Cincin Cengkeh di bawah — SPACE antar obat!";
    s.messageUntil = 99;
    s.crates.push({ x: -1580, z: 2220, altitude: 74, vx: 0, vz: 0, island: s.islands[2] });
  } else if (name === "win") {
    s.mode = "win"; s.delivered = 4; s.sunLeft = 47;
    s.plane.x = 500; s.plane.z = 3050; s.plane.altitude = 210;
    s.plane.heading = 0.35; s.plane.speedKt = 82; s.plane.bank = 0.3;
    s.plane.fuel = 38; s.plane.hull = 81; s.plane.cargo = 1;
    s.islands.forEach((island, i) => { island.done = i < 4; });
    s.score = scoreFor({ delivered: 4, fuel: 38, hull: 81, sunLeft: 47 });
    s.endLine = "Obat sampai sebelum gelap. Lampu desa menyala satu-satu di bawahmu.";
  } else if (name === "loss") {
    s.mode = "loss"; s.delivered = 2; s.sunLeft = 0;
    s.plane.x = -600; s.plane.z = 2600; s.plane.altitude = 96;
    s.plane.heading = -0.4; s.plane.speedKt = 58; s.plane.bank = -0.35;
    s.plane.fuel = 12; s.plane.hull = 44; s.plane.cargo = 3;
    s.islands[0].done = true; s.islands[1].done = true;
    s.score = scoreFor({ delivered: 2, fuel: 12, hull: 44, sunLeft: 0 });
    s.endLine = "Matahari tenggelam dan desa yang belum terlayani menunggu pagi.";
  }
  return s;
}

const demo = new URLSearchParams(location.search).get("demo");
if (demo) {
  state = demoState(demo);
  drawScene(ctx, state);
} else {
  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    step(dt);
    drawScene(ctx, state);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) {
    event.preventDefault();
  }
  audio.ensure();
  if (key === "enter" && state.mode !== "play") { startSortie(); return; }
  if (key === " " && state.mode === "play" && !event.repeat) dropCrate();
  if (key === "p" && state.mode === "play") state.paused = !state.paused;
  if (key === "m") { audio.muted = !audio.muted; say(audio.muted ? "Suara mati" : "Suara hidup", 1.6); }
  keys.add(key);
});
addEventListener("keyup", (event) => keys.delete(event.key.toLowerCase()));
canvas.addEventListener("pointermove", (event) => {
  const rect = canvas.getBoundingClientRect();
  mouse = {
    x: (event.clientX - rect.left) / rect.width,
    y: (event.clientY - rect.top) / rect.height,
  };
});
canvas.addEventListener("pointerleave", () => { mouse = null; });
canvas.addEventListener("pointerdown", () => {
  audio.ensure();
  if (state.mode !== "play") startSortie();
  else dropCrate();
});
