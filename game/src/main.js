// main — WHITEOUT LEDGER state machine: title, missions, hangar, briefing, flight, debrief.
// One core loop, done deep: take off, navigate the beacons, mind fuel and ice, decide at the
// storm cell, land for a grade, then read the WHAT HAPPENED report.
import { AIRCRAFT, MISSIONS, UPGRADES, FEATS, STORM_LINES } from './data.js';
import { makeAircraftState, stepFlight, clamp, angleDiff, knots } from './flightModel.js';
import { makeWeather, stepWeather, applyDecision } from './weatherSystem.js';
import { makeDamage, hurt, touchdownDamage, isDestroyed } from './damageModel.js';
import { stepFuel, fuelPct } from './fuelSystem.js';
import { buildRoute, navTo } from './navigationSystem.js';
import { gradeLanding } from './landingGrader.js';
import { investigate } from './crashInvestigator.js';
import { loadCareer, saveCareer, rankOf, awardFeats } from './careerSystem.js';
import { ChaseCamera } from './chaseCamera.js';
import { drawScene, drawHUD, panel, wrapText, terrainHeight } from './renderer.js';
import { AudioSynth } from './audioSynth.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
let W = 1280, H = 720;
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize); resize();

const heroImg = new Image(); heroImg.src = './art/hero.jpg';
const hangarImg = new Image(); hangarImg.src = './art/hangar.jpg';
const audio = new AudioSynth();
const career = loadCareer();
const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');
const botMode = params.get('bot') === '1';

const G = {
  screen: 'title', time: 0, buttons: [], keys: {}, pointer: null, showHelp: false,
  missionIdx: 0, mission: MISSIONS[0], spec: AIRCRAFT[0], state: null, weather: null,
  damage: null, route: null, strips: [], stageIdx: 0, cargo: null, crates: 3,
  log: [], towerLine: '', towerUntil: 0, paused: false, report: null, freshFeats: [],
  camera: new ChaseCamera(), toast: '', toastUntil: 0, nav: null, dropError: null,
  ranDry: false, peakIcing: 0, landing: null, outcome: null, cause: '', score: 0,
};
window.__game = G;

function specOf() { return AIRCRAFT.find(a => a.id === career.aircraft) || AIRCRAFT[0]; }
function upgradesMap() {
  const m = {};
  for (const t of ['deice', 'engine', 'tank', 'skis', 'avionics', 'hull']) m[t] = career.upgrades[t] || 0;
  return m;
}
function logEvent(text, major = false) {
  const t = G.state ? `${Math.floor(G.state.airborneTime / 60)}:${String(Math.floor(G.state.airborneTime % 60)).padStart(2, '0')}` : '0:00';
  G.log.push({ t, text, major });
}
function tower(text) { G.towerLine = text; G.towerUntil = G.time + 6; }
function toast(text) { G.toast = text; G.toastUntil = G.time + 3.4; }

function startFlight(idx) {
  G.missionIdx = idx; G.mission = MISSIONS[idx]; G.spec = specOf();
  const up = upgradesMap();
  G.state = makeAircraftState(G.spec, up);
  G.weather = makeWeather(G.mission);
  G.damage = makeDamage(G.spec, up);
  G.route = buildRoute(G.mission, idx + 1);
  G.strips = [
    { x: 0, z: 0, heading: 0, length: 940, name: 'Resolute Bay' },
    { x: G.route.dest.x, z: G.route.dest.z, heading: G.route.destAngle, length: 860, name: G.mission.dest },
  ];
  G.stageIdx = 0; G.cargo = null; G.crates = 3; G.log = []; G.dropError = null;
  G.ranDry = false; G.peakIcing = 0; G.landing = null; G.outcome = null; G.cause = '';
  G.paused = false; G.camera.view = 'chase'; G.camera.heading = 0;
  G.screen = 'flight';
  logEvent(`Departed Resolute Bay for ${G.mission.dest}.`, true);
  tower(STORM_LINES[idx % STORM_LINES.length]);
  statusEl.textContent = `Flying ${G.mission.name}. Stage 1: ${G.mission.stages[0][1]}`;
}

// ---------------- flight update ----------------
function readControls() {
  const k = G.keys;
  let pitch = 0, roll = 0, throttleDelta = 0;
  if (k.ArrowUp || k.KeyI) pitch += 1;
  if (k.ArrowDown || k.KeyK) pitch -= 1;
  if (k.ArrowLeft || k.KeyA) roll -= 1;
  if (k.ArrowRight || k.KeyD) roll += 1;
  if (k.KeyW || k.ShiftLeft) throttleDelta += 1;
  if (k.KeyS || k.ControlLeft) throttleDelta -= 1;
  if (G.pointer && G.pointer.down) {
    roll += clamp((G.pointer.x - W / 2) / (W * 0.32), -1, 1);
    pitch += clamp((H * 0.46 - G.pointer.y) / (H * 0.3), -1, 1);
  }
  return { pitch: clamp(pitch, -1, 1), roll: clamp(roll, -1, 1), throttleDelta, brake: !!k.Space && G.state.onGround };
}

function autopilot() {
  // Test pilot: flies the whole loop so the game can be verified headless, zero hands.
  const s = G.state, pt = G.route.points[G.stageIdx];
  const nav = navTo(s, pt);
  let targetAlt = pt.kind === 'gate' ? pt.alt : pt.kind === 'drop' ? 130 : 90;
  if (pt.kind === 'land') targetAlt = clamp((nav.dist - 260) * 0.14, 0, 150);
  if (s.onGround && G.stageIdx < 2) targetAlt = 160;
  const roll = clamp(-angleDiff(nav.bearing, s.heading) * -1.6, -1, 1) * -1;
  let pitch = s.onGround ? (s.speed > G.spec.stall * 1.15 ? 0.75 : 0.15)
    : clamp((targetAlt - s.alt) / 90, -0.85, 0.85);
  if (pt.kind === 'land' && !s.onGround && nav.dist < 1900) {
    const targetSink = -clamp(s.alt * 0.075, 0.7, 4.2); // flare: sink eases as the ice rises
    pitch = clamp((targetSink - s.vspeed) / 11, -0.8, 0.8);
  }
  const wantSpeed = pt.kind === 'land' && nav.dist < 1900 ? G.spec.stall * 1.28 : G.spec.cruise * 0.92;
  const throttleTarget = clamp(0.52 + (wantSpeed - s.speed) * 0.045, 0, 0.95);
  const throttleDelta = s.throttle < throttleTarget ? 1 : -1;
  if (pt.kind === 'drop' && nav.dist < 120 && !G.cargo && G.crates > 0) dropCargo();
  if (pt.kind === 'land' && nav.dist < 1400) { s.flaps = 1; }
  if (G.weather.decision === 'pending') chooseDecision('press');
  return { pitch, roll: clamp(angleDiff(nav.bearing, s.heading) * 1.7, -1, 1), throttleDelta, brake: s.onGround && G.landing !== null };
}

function updateFlight(dt) {
  const s = G.state, up = upgradesMap();
  const timeScale = G.weather.decision === 'pending' ? 0.1 : 1;
  dt *= timeScale;
  const controls = botMode ? autopilot() : readControls();
  const wasGround = s.onGround;
  const res = stepFlight(s, G.spec, up, controls, G.weather, dt);
  if (wasGround && !s.onGround) { logEvent('Wheels — skis — off the ice. Airborne.', true); audio.beep(660, 0.15); }
  const fuel = stepFuel(s, G.spec, dt);
  if (fuel.justRanDry) { G.ranDry = true; logEvent('Tanks dry. The silence is very loud.', true); tower('Tower: we see you gliding. The strip is yours, bring her in.'); }
  const routeProgress = clamp(1 - navTo(s, G.route.dest).dist / G.route.total, 0, 1);
  stepWeather(G.weather, s, G.spec, up, dt, routeProgress);
  G.peakIcing = Math.max(G.peakIcing, s.icing);
  if (G.weather.decision === 'pending' && !G.decisionAnnounced) {
    G.decisionAnnounced = true;
    logEvent('Storm cell dead ahead on the direct line.', true);
    tower('Tower: cell on your line. Reroute long, or press through — your call, Captain.');
    audio.beep(440, 0.2); setTimeout(() => audio.beep(440, 0.2), 260);
  }
  if (G.weather.decision !== 'pending') G.decisionAnnounced = false;

  // terrain contact
  const groundH = terrainHeight(s.x, s.z, G.strips);
  if (!s.onGround && s.alt <= groundH + 0.01) {
    handleTouchdown(-s.vspeed, groundH);
  } else if (res.touchedDown) {
    handleTouchdown(res.sink, 0);
  }
  if (s.onGround && groundH > 0) s.alt = groundH;

  // objectives
  const pt = G.route.points[G.stageIdx];
  if (pt && !pt.done) {
    const nav = navTo(s, pt);
    G.nav = { ...nav, altDiff: (pt.kind === 'gate' ? pt.alt : 60) - s.alt };
    if (pt.kind === 'gate' && !s.onGround) {
      const d3 = Math.hypot(nav.dist, pt.alt - s.alt);
      if (d3 < pt.radius) completeStage(`Threaded the beacon ring at ${knots(s.speed)} kt.`);
    }
  }
  // cargo physics
  if (G.cargo) {
    const c = G.cargo;
    c.vy -= 9.8 * dt * 0.55; // parachute
    c.y += c.vy * dt;
    c.x += (c.vx + G.weather.windX * 0.4) * dt;
    c.z += (c.vz + G.weather.windZ * 0.4) * dt;
    if (c.y <= terrainHeight(c.x, c.z, G.strips)) {
      const target = G.route.points[G.stageIdx];
      G.dropError = Math.hypot(c.x - target.x, c.z - target.z);
      G.cargo = null;
      if (G.dropError < 175) completeStage(`Cargo down ${Math.round(G.dropError)} m from the flare target.`);
      else {
        logEvent(`Cargo missed by ${Math.round(G.dropError)} m. ${G.crates} crates left.`, true);
        toast(`Missed by ${Math.round(G.dropError)} m — ${G.crates} crates left`);
        if (G.crates <= 0) completeStage('Out of crates. The target keeps its secret; fly on.');
      }
    }
  }
  // storm clock / destruction
  if (G.weather.stormClock <= 0 && G.screen === 'flight') {
    if (s.onGround && G.landing) finishFlight('landed');
    else finishFlight('storm', 'The storm sealed the strip.');
  }
  if (isDestroyed(G.damage) && G.screen === 'flight') finishFlight('crash', 'Airframe failure: the damage ledger came due.');
  // rollout stop after a graded landing
  if (G.landing && s.onGround && s.speed < 1.6 && G.screen === 'flight') finishFlight('landed');

  G.camera.update(s, dt);
  audio.engine(s.throttle, s.speed, s.onGround);
  if (s.stallWarn && Math.sin(G.time * 9) > 0.86) audio.beep(1180, 0.07, 0.05);
}

function completeStage(text) {
  const pt = G.route.points[G.stageIdx];
  pt.done = true;
  logEvent(text, true);
  audio.chord([659, 880]);
  if (pt.kind === 'gate') career.rings++;
  G.stageIdx = Math.min(2, G.stageIdx + 1);
  toast(`Stage complete — ${G.mission.stages[G.stageIdx][1]}`);
  statusEl.textContent = `Stage complete. Next: ${G.mission.stages[G.stageIdx][1]}`;
}

function dropCargo() {
  if (G.cargo || G.crates <= 0 || G.state.onGround) return;
  G.crates--;
  const s = G.state;
  G.cargo = { x: s.x, y: s.alt - 4, z: s.z, vy: -2,
    vx: Math.sin(s.heading) * s.speed * 0.55, vz: Math.cos(s.heading) * s.speed * 0.55 };
  logEvent('Cargo away under parachute.');
  audio.beep(520, 0.12);
}

function chooseDecision(choice) {
  applyDecision(G.weather, G.state, choice);
  logEvent(choice === 'reroute'
    ? 'Rerouted around the cell: clock and fuel spent, wing stays clean.'
    : 'Pressed through the cell: clock saved, ice and turbulence accepted.', true);
  tower(choice === 'reroute' ? 'Tower: copy, long way round. We will keep the lights on.' : 'Tower: copy, pressing through. Brave. Or arithmetic.');
  audio.beep(choice === 'reroute' ? 587 : 784, 0.18);
}

function stripFrame(strip, s) {
  const dx = s.x - strip.x, dz = s.z - strip.z;
  const along = dx * Math.sin(strip.heading) + dz * Math.cos(strip.heading);
  const lateral = dx * Math.cos(strip.heading) - dz * Math.sin(strip.heading);
  return { along, lateral };
}

function handleTouchdown(sink, groundH) {
  const s = G.state, up = upgradesMap();
  const dest = G.strips[1], home = G.strips[0];
  const fDest = stripFrame(dest, s), fHome = stripFrame(home, s);
  const onDest = Math.abs(fDest.along) < dest.length / 2 + 60 && Math.abs(fDest.lateral) < 42;
  const onHome = Math.abs(fHome.along) < home.length / 2 + 60 && Math.abs(fHome.lateral) < 42;
  const onStrip = onDest || onHome;
  s.alt = groundH; s.onGround = true;
  audio.thud();

  if (!onStrip && (sink > 6.5 || s.speed > G.spec.stall * 1.9)) {
    hurt(G.damage, 'fuselage', 85); hurt(G.damage, 'skis', 70); hurt(G.damage, 'wingL', 45); hurt(G.damage, 'wingR', 45);
    const cause = s.icing > 0.45 && s.speed < G.spec.stall * 1.3
      ? 'Icing stall: ice raised the stall speed until the wing quit over the ice.'
      : G.ranDry ? 'Fuel exhaustion: the glide ended short of any strip.'
      : groundH > 25 ? 'Terrain: the ridge was higher than the flight plan.'
      : 'Hard impact with rough ice at flying speed.';
    finishFlight('crash', cause);
    return;
  }
  if (!s.gearDown) { hurt(G.damage, 'fuselage', 26); hurt(G.damage, 'props', 40); logEvent('Belly landing — skis were up. The props are shorter now.', true); }
  touchdownDamage(G.damage, sink, onDest ? fDest.lateral : 0, up);
  if (sink > 4.6) logEvent(`Heavy touchdown at ${sink.toFixed(1)} m/s sink.`, true);

  if (onDest && G.stageIdx === 2) {
    const align = Math.abs(angleDiff(s.heading, dest.heading)) * 180 / Math.PI;
    G.landing = gradeLanding({ sink, lateral: fDest.lateral, alignmentDeg: Math.min(align, 360 - align),
      speed: s.speed, stallSpeed: G.spec.stall, flaps: s.flaps });
    G.landing.sink = sink; G.landing.lateral = fDest.lateral;
    G.route.points[2].done = true;
    logEvent(`Touchdown at ${G.mission.dest}: grade ${G.landing.grade} (${G.landing.total}/100).`, true);
    tower(`Tower: welcome to ${G.mission.dest}. Kettle's on.`);
    audio.chord([523, 659, 784, 1046]);
    toast(`Touchdown — grade ${G.landing.grade}. Brake to a stop (SPACE).`);
  } else if (onHome && G.stageIdx === 0 && s.airborneTime < 20) {
    logEvent('Settled back onto the home strip.');
  } else if (!onStrip) {
    logEvent('Rough-ice landing. She can fly again if you throttle up and climb out.', true);
    toast('Rough ice! Throttle up to climb out, or you are walking home.');
  } else {
    logEvent('Touchdown on a strip. Roll out, then take off again to continue the route.', true);
  }
  s.vspeed = 0;
}

function finishFlight(outcome, cause = '') {
  if (G.screen !== 'flight') return;
  G.outcome = outcome; G.cause = cause;
  const s = G.state;
  const stagesDone = G.route.points.filter(p => p.done).length;
  const gradeFactor = G.landing ? { S: 1.5, A: 1.3, B: 1.1, C: 0.9, D: 0.7 }[G.landing.grade] : 0;
  let pay = 0;
  if (outcome === 'landed') {
    pay = Math.round(G.mission.pay * gradeFactor
      + (G.weather.decision === 'press' ? 120 : 0)
      + Math.max(0, Math.round(G.weather.stormClock)) * 1.2
      - G.damage.total * 4);
    pay = Math.max(80, pay);
  } else if (stagesDone > 0) pay = stagesDone * 60;
  const xp = Math.round((outcome === 'landed' ? 320 : 70) + stagesDone * 60 + (G.landing ? G.landing.total * 1.6 : 0));
  career.credits += pay; career.xp += xp; career.flights++;
  career.distance += Math.round(s.distance);
  if (outcome === 'landed') {
    career.landings++;
    if (!career.completed.includes(G.mission.id)) career.completed.push(G.mission.id);
  }
  const report = {
    outcome, cause, log: G.log, damage: G.damage, icing: G.peakIcing,
    fuelPct: fuelPct(s), stormLeft: G.weather.stormClock, stormTotal: G.weather.stormTotal,
    grade: G.landing ? G.landing.grade : null, sink: G.landing ? G.landing.sink : 99,
    lateral: G.landing ? G.landing.lateral : 99, decision: G.weather.decision,
    iceMission: G.mission.ice >= 0.55, ranDry: G.ranDry, dropError: G.dropError,
    pay, xp, stagesDone, landing: G.landing,
  };
  G.report = report;
  G.freshFeats = awardFeats(career, report);
  saveCareer(career);
  G.screen = 'debrief';
  audio.engine(0, 0, true);
  if (outcome === 'landed') audio.chord([523, 659, 784, 1046]); else audio.beep(196, 0.5, 0.16);
  statusEl.textContent = outcome === 'landed' ? `Landed, grade ${report.grade}.` : `Flight ended: ${cause}`;
  if (botMode) window.__botResult = { outcome, grade: report.grade, stagesDone, pay };
}

// ---------------- drawing helpers ----------------
function button(x, y, w, h, label, action, opts = {}) {
  G.buttons.push({ x, y, w, h, action });
  const hover = G.pointer && G.pointer.x >= x && G.pointer.x <= x + w && G.pointer.y >= y && G.pointer.y <= y + h;
  ctx.fillStyle = opts.disabled ? 'rgba(40,52,66,0.85)' : hover ? 'rgba(31,111,139,0.95)' : 'rgba(10,26,44,0.88)';
  ctx.strokeStyle = opts.accent || 'rgba(126,240,201,0.55)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill(); ctx.stroke();
  ctx.fillStyle = opts.disabled ? '#7d8fa3' : '#ffffff';
  ctx.font = `800 ${opts.font || 16}px system-ui`; ctx.textAlign = 'center';
  ctx.fillText(label, x + w / 2, y + h / 2 + (opts.font || 16) * 0.36);
  ctx.textAlign = 'left';
}
function bgImage(img, dim = 0.35) {
  if (img.complete && img.naturalWidth) {
    const scale = Math.max(W / img.naturalWidth, H / img.naturalHeight);
    const w = img.naturalWidth * scale, h = img.naturalHeight * scale;
    ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
  } else { ctx.fillStyle = '#0a1830'; ctx.fillRect(0, 0, W, H); }
  ctx.fillStyle = `rgba(4,10,22,${dim})`; ctx.fillRect(0, 0, W, H);
}
function titleText(text, x, y, size, col = '#ffffff', align = 'center') {
  ctx.font = `900 ${size}px system-ui`; ctx.textAlign = align;
  ctx.shadowColor = 'rgba(0,0,0,0.65)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 3;
  ctx.fillStyle = col; ctx.fillText(text, x, y);
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; ctx.textAlign = 'left';
}
function careerStrip(y) {
  panel(ctx, W / 2 - 430, y, 860, 46);
  ctx.font = '700 15px system-ui'; ctx.textAlign = 'center'; ctx.fillStyle = '#eaf6ff';
  ctx.fillText(`${rankOf(career)} · ${career.credits.toLocaleString()} credits · ${career.completed.length}/9 routes · ` +
    `${career.feats.length}/24 feats · flying the ${specOf().name}`, W / 2, y + 29);
  ctx.textAlign = 'left';
}

function drawTitle() {
  bgImage(heroImg, 0.22);
  titleText('WHITEOUT LEDGER', W / 2, H * 0.20, Math.min(84, W * 0.066));
  ctx.font = '700 19px system-ui'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffd166';
  ctx.fillText('9 missions · 27 stages · 4 aircraft · 18 upgrades · 24 feats', W / 2, H * 0.20 + 40);
  ctx.fillStyle = '#eaf6ff'; ctx.font = '600 16.5px system-ui';
  ctx.fillText('Resolute Bay medevac — fly the polar night before the storm seals the runway.', W / 2, H * 0.20 + 68);
  ctx.textAlign = 'left';
  const bw = 380, bx = W / 2 - bw / 2;
  button(bx, H * 0.44, bw, 58, '✈  FLY — CHOOSE A MISSION', () => G.screen = 'missions', { font: 19, accent: '#ffd166' });
  button(bx, H * 0.44 + 72, bw, 50, 'HANGAR · AIRCRAFT & UPGRADES', () => G.screen = 'hangar');
  button(bx, H * 0.44 + 134, bw, 50, 'CAREER · THE LEDGER & FEATS', () => G.screen = 'feats');
  button(bx, H * 0.44 + 196, bw, 50, G.showHelp ? 'HIDE CONTROLS' : 'HOW TO FLY', () => G.showHelp = !G.showHelp);
  careerStrip(H - 74);
  if (G.showHelp) {
    panel(ctx, W / 2 - 430, H * 0.30, 860, 300);
    ctx.fillStyle = '#7ef0c9'; ctx.font = '900 20px system-ui'; ctx.textAlign = 'center';
    ctx.fillText('HOW TO FLY THE LEDGER', W / 2, H * 0.30 + 38); ctx.textAlign = 'left';
    ctx.fillStyle = '#eaf6ff'; ctx.font = '600 16px system-ui';
    const lines = [
      'W / S — throttle up / down        ↑ ↓ — climb / descend        ← → or A / D — bank & turn',
      'SPACE — drop cargo (air) · brake (ground)     F — flaps     G — skis up/down     C — cockpit / chase',
      'P — pause     M — mute     Drag the mouse to steer. Touch: drag to steer, tap buttons.',
      '',
      'The loop: take off from Resolute Bay, thread the beacon rings, drop cargo on the flare',
      'target, then land on the destination strip before the storm clock runs out.',
      'Freezing fog ices the wing and raises your stall speed. At the storm cell you choose:',
      'reroute (burns fuel + clock, clean wing) or press through (ice + turbulence, bonus pay).',
      'Every landing is graded S–D; every flight ends with a WHAT HAPPENED report.',
    ];
    lines.forEach((l, i) => ctx.fillText(l, W / 2 - 400, H * 0.30 + 76 + i * 27));
  }
}

function drawMissions() {
  bgImage(heroImg, 0.55);
  titleText('THE ROUTE LEDGER', W / 2, 64, 40);
  ctx.font = '700 15px system-ui'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffd166';
  ctx.fillText('Nine routes out of Resolute Bay. Each: beacon, cargo or beacon, then a graded landing against the storm clock.', W / 2, 92);
  ctx.textAlign = 'left';
  const cols = 3, cw = Math.min(400, (W - 90) / cols), ch = 168;
  MISSIONS.forEach((m, i) => {
    const x = W / 2 - (cols * cw + (cols - 1) * 16) / 2 + (i % cols) * (cw + 16);
    const y = 118 + Math.floor(i / cols) * (ch + 14);
    const done = career.completed.includes(m.id);
    panel(ctx, x, y, cw, ch);
    ctx.fillStyle = done ? '#7ef0c9' : '#ffd166'; ctx.font = '900 13px system-ui';
    ctx.fillText(`ROUTE ${i + 1}${done ? ' · ✓ IN THE LEDGER' : ''}`, x + 18, y + 28);
    ctx.fillStyle = '#ffffff'; ctx.font = '900 21px system-ui'; ctx.fillText(m.name, x + 18, y + 56);
    ctx.fillStyle = '#cfe8ff'; ctx.font = '600 13.5px system-ui';
    wrapText(ctx, m.brief, x + 18, y + 80, cw - 36, 18, 2);
    ctx.font = '700 13px system-ui'; ctx.fillStyle = '#9fc3dd';
    ctx.fillText(`→ ${m.dest} · pay ${m.pay} · wind ${Math.round(m.wind * 1.94)} kt · storm ${Math.floor(m.storm / 60)}:${String(m.storm % 60).padStart(2, '0')}`, x + 18, y + ch - 18);
    G.buttons.push({ x, y, w: cw, h: ch, action: () => { G.missionIdx = i; G.screen = 'briefing'; } });
  });
  button(24, H - 70, 170, 46, '← BACK', () => G.screen = 'title');
  careerStrip(H - 70);
}

function drawBriefing() {
  const m = MISSIONS[G.missionIdx];
  bgImage(hangarImg, 0.45);
  titleText(m.name.toUpperCase(), W / 2, 78, 44);
  ctx.font = '700 16px system-ui'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffd166';
  ctx.fillText(`Resolute Bay → ${m.dest} · ${(m.dist / 1000).toFixed(1)} km · base pay ${m.pay} credits`, W / 2, 108);
  ctx.textAlign = 'left';
  panel(ctx, W / 2 - 460, 140, 920, 330);
  ctx.fillStyle = '#eaf6ff'; ctx.font = '600 17px system-ui';
  wrapText(ctx, m.brief, W / 2 - 420, 182, 840, 24, 2);
  ctx.fillStyle = '#7ef0c9'; ctx.font = '900 15px system-ui';
  ctx.fillText('THE THREE STAGES', W / 2 - 420, 248);
  m.stages.forEach(([kind, label], i) => {
    ctx.fillStyle = '#ffd166'; ctx.font = '900 16px system-ui';
    ctx.fillText(`${i + 1}.`, W / 2 - 420, 282 + i * 34);
    ctx.fillStyle = '#ffffff'; ctx.font = '700 16px system-ui';
    ctx.fillText(`${label}  `, W / 2 - 392, 282 + i * 34);
    ctx.fillStyle = '#9fc3dd'; ctx.font = '600 13px system-ui';
    ctx.fillText(kind === 'gate' ? '(thread the ring)' : kind === 'drop' ? '(SPACE over the flare target)' : '(graded touchdown, brake to stop)',
      W / 2 - 392 + ctx.measureText(`${label}  `).width + 150, 282 + i * 34);
  });
  ctx.fillStyle = '#ffb340'; ctx.font = '700 15px system-ui';
  ctx.fillText(`Wind ${Math.round(m.wind * 1.94)} kt · freezing fog ${Math.round(m.ice * 100)}% · storm seals the strip in ${Math.floor(m.storm / 60)}:${String(m.storm % 60).padStart(2, '0')} · flying the ${specOf().name}`, W / 2 - 420, 282 + 3 * 34 + 14);
  button(W / 2 - 210, 510, 420, 62, '✈  LAUNCH INTO THE POLAR NIGHT', () => startFlight(G.missionIdx), { font: 19, accent: '#ffd166' });
  button(24, H - 70, 170, 46, '← ROUTES', () => G.screen = 'missions');
  button(W - 260, H - 70, 236, 46, 'CHANGE AIRCRAFT', () => G.screen = 'hangar');
}

function drawHangar() {
  bgImage(hangarImg, 0.42);
  titleText('THE HANGAR', W / 2, 58, 40);
  ctx.font = '700 15px system-ui'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffd166';
  ctx.fillText(`4 aircraft · 18 upgrades (6 systems × 3 tiers) · you hold ${career.credits.toLocaleString()} credits`, W / 2, 86);
  ctx.textAlign = 'left';
  const cw = Math.min(300, (W - 90) / 4);
  AIRCRAFT.forEach((a, i) => {
    const x = W / 2 - (4 * cw + 3 * 14) / 2 + i * (cw + 14), y = 108, h = 252;
    const owned = career.owned.includes(a.id), active = career.aircraft === a.id;
    panel(ctx, x, y, cw, h);
    // little plane silhouette in house colours
    ctx.save(); ctx.translate(x + cw / 2, y + 62); ctx.scale(0.42, 0.42);
    ctx.fillStyle = a.color;
    ctx.beginPath(); ctx.moveTo(-150, 0); ctx.lineTo(150, 0); ctx.lineTo(140, 20); ctx.lineTo(-140, 20); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 26, 30, 62, 0, 0, 7); ctx.fill();
    ctx.fillStyle = a.accent; ctx.fillRect(-30, 44, 60, 8);
    ctx.restore();
    ctx.fillStyle = '#ffffff'; ctx.font = '900 16px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(a.name, x + cw / 2, y + 122);
    ctx.fillStyle = '#9fc3dd'; ctx.font = '600 12px system-ui';
    ctx.fillText(a.role, x + cw / 2, y + 141);
    ctx.fillStyle = '#cfe8ff'; ctx.font = '600 12.5px system-ui';
    ctx.fillText(`cruise ${knots(a.cruise)} kt · stall ${knots(a.stall)} kt · hull ${a.hull}`, x + cw / 2, y + 162);
    ctx.textAlign = 'left';
    ctx.font = '600 12px system-ui'; ctx.fillStyle = '#a9c6dc';
    wrapText(ctx, a.blurb, x + 14, y + 182, cw - 28, 15, 3);
    const label = active ? '✓ FLYING HER' : owned ? 'FLY HER' : `BUY · ${a.cost.toLocaleString()}`;
    button(x + 14, y + h - 48, cw - 28, 38, label, () => {
      if (owned) { career.aircraft = a.id; }
      else if (career.credits >= a.cost) { career.credits -= a.cost; career.owned.push(a.id); career.aircraft = a.id; toast(`${a.name} joins the fleet.`); }
      else toast('Not enough credits yet — fly more routes.');
      saveCareer(career);
    }, { font: 14, disabled: active });
  });
  // upgrades: 6 tracks, tier pips, buy next
  const tracks = [...new Set(UPGRADES.map(u => u.track))];
  const uw = Math.min(400, (W - 90) / 3);
  tracks.forEach((track, i) => {
    const lvl = career.upgrades[track] || 0;
    const next = UPGRADES.find(u => u.track === track && u.tier === lvl + 1);
    const x = W / 2 - (3 * uw + 2 * 14) / 2 + (i % 3) * (uw + 14);
    const y = 382 + Math.floor(i / 3) * 118;
    panel(ctx, x, y, uw, 104);
    const sample = UPGRADES.find(u => u.track === track);
    ctx.fillStyle = '#ffffff'; ctx.font = '900 15px system-ui';
    ctx.fillText(sample.name.replace(/ (I|II|III)$/, ''), x + 16, y + 28);
    for (let t = 0; t < 3; t++) {
      ctx.fillStyle = t < lvl ? '#7ef0c9' : 'rgba(255,255,255,0.18)';
      ctx.beginPath(); ctx.roundRect(x + uw - 96 + t * 30, y + 14, 24, 12, 4); ctx.fill();
    }
    ctx.fillStyle = '#a9c6dc'; ctx.font = '600 12.5px system-ui';
    wrapText(ctx, sample.desc, x + 16, y + 50, uw - 32, 16, 2);
    if (next) button(x + 16, y + 64, 190, 32, `TIER ${next.tier} · ${next.cost.toLocaleString()} cr`, () => {
      if (career.credits >= next.cost) { career.credits -= next.cost; career.upgrades[track] = lvl + 1; toast(`${next.name} fitted.`); }
      else toast('Not enough credits yet.');
      saveCareer(career);
    }, { font: 13 });
    else { ctx.fillStyle = '#7ef0c9'; ctx.font = '900 14px system-ui'; ctx.fillText('✓ FULLY FITTED', x + 16, y + 86); }
  });
  button(24, H - 64, 170, 44, '← BACK', () => G.screen = 'title');
}

function drawFeats() {
  bgImage(heroImg, 0.62);
  titleText('CAREER LEDGER', W / 2, 58, 40);
  careerStrip(76);
  ctx.font = '700 14px system-ui'; ctx.textAlign = 'center'; ctx.fillStyle = '#9fc3dd';
  ctx.fillText(`${career.flights} flights · ${career.landings} landings · ${career.rings} rings threaded · ${(career.distance / 1000).toFixed(1)} km flown · ${career.xp} XP`, W / 2, 148);
  ctx.textAlign = 'left';
  const cols = 4, cw = Math.min(310, (W - 80) / cols), ch = 72;
  FEATS.forEach((f, i) => {
    const x = W / 2 - (cols * cw + (cols - 1) * 12) / 2 + (i % cols) * (cw + 12);
    const y = 168 + Math.floor(i / cols) * (ch + 10);
    const got = career.feats.includes(f.id);
    panel(ctx, x, y, cw, ch);
    ctx.fillStyle = got ? '#ffd166' : '#5c7186'; ctx.font = '900 15px system-ui';
    ctx.fillText(`${got ? '★' : '☆'} ${f.name}`, x + 14, y + 26);
    ctx.fillStyle = got ? '#cfe8ff' : '#7d8fa3'; ctx.font = '600 12.5px system-ui';
    wrapText(ctx, f.desc, x + 14, y + 47, cw - 28, 15, 2);
  });
  button(24, H - 64, 170, 44, '← BACK', () => G.screen = 'title');
}

function drawFlightScreen() {
  drawScene(ctx, W, H, G);
  drawHUD(ctx, W, H, G);
  // stage banner at start
  if (G.state.onGround && G.state.airborneTime === 0 && G.state.speed < 4) {
    panel(ctx, W / 2 - 360, H * 0.24, 720, 86);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd166'; ctx.font = '900 21px system-ui';
    ctx.fillText(`${G.mission.name} — Resolute Bay, −38°C, polar night`, W / 2, H * 0.24 + 34);
    ctx.fillStyle = '#eaf6ff'; ctx.font = '700 16px system-ui';
    ctx.fillText('Hold W for full throttle, then ↑ to rotate at ~55 kt. Follow the gold diamond.', W / 2, H * 0.24 + 62);
    ctx.textAlign = 'left';
  }
  if (G.weather.decision === 'pending') {
    panel(ctx, W / 2 - 430, H * 0.30, 860, 210);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffb340'; ctx.font = '900 26px system-ui';
    ctx.fillText('⚠ STORM CELL ON THE DIRECT LINE', W / 2, H * 0.30 + 46);
    ctx.fillStyle = '#eaf6ff'; ctx.font = '600 16px system-ui';
    ctx.fillText('Freezing fog and turbulence inside. The clock is not waiting. Choose, Captain:', W / 2, H * 0.30 + 76);
    ctx.textAlign = 'left';
    button(W / 2 - 400, H * 0.30 + 100, 390, 76, '1 · REROUTE AROUND', () => chooseDecision('reroute'), { font: 19 });
    button(W / 2 + 10, H * 0.30 + 100, 390, 76, '2 · PRESS THROUGH', () => chooseDecision('press'), { font: 19, accent: '#ffb340' });
    ctx.font = '600 13.5px system-ui'; ctx.textAlign = 'center'; ctx.fillStyle = '#9fc3dd';
    ctx.fillText('−26 s clock, −7% fuel, wing stays clean', W / 2 - 205, H * 0.30 + 196);
    ctx.fillText('clock saved, +ice & turbulence, +120 cr bonus', W / 2 + 205, H * 0.30 + 196);
    ctx.textAlign = 'left';
  }
  if (G.paused) {
    ctx.fillStyle = 'rgba(4,10,22,0.55)'; ctx.fillRect(0, 0, W, H);
    titleText('PAUSED — THE STORM WAITS, POLITELY', W / 2, H * 0.42, 34);
    button(W / 2 - 180, H * 0.48, 360, 54, 'RESUME (P)', () => G.paused = false);
    button(W / 2 - 180, H * 0.48 + 68, 360, 54, 'ABANDON FLIGHT', () => { G.screen = 'missions'; audio.engine(0, 0, true); });
  }
  // touch / mouse helpers
  button(W - 118, 118, 102, 40, G.camera.view === 'chase' ? 'COCKPIT (C)' : 'CHASE (C)',
    () => G.camera.view = G.camera.view === 'chase' ? 'cockpit' : 'chase', { font: 13 });
  if (G.route.points[G.stageIdx].kind === 'drop' && !G.state.onGround)
    button(W / 2 - 110, H - 150, 220, 48, `DROP CARGO (${G.crates})`, () => dropCargo(), { font: 16, accent: '#ffd166' });
}

function drawDebrief() {
  const r = G.report;
  bgImage(r.outcome === 'landed' ? heroImg : hangarImg, 0.58);
  const head = r.outcome === 'landed' ? `HOME — GRADE ${r.grade}` : r.outcome === 'storm' ? 'THE SKY CLOSED' : 'WHAT HAPPENED';
  titleText(head, W / 2, 66, 46, r.outcome === 'landed' ? '#7ef0c9' : '#ffb340');
  ctx.font = '700 16px system-ui'; ctx.textAlign = 'center'; ctx.fillStyle = '#eaf6ff';
  ctx.fillText(`${G.mission.name} · stages ${r.stagesDone}/3 · pay ${r.pay} credits · +${r.xp} XP · ${rankOf(career)}`, W / 2, 96);
  ctx.textAlign = 'left';
  const leftW = 600;
  panel(ctx, W / 2 - 640, 122, leftW, 430);
  ctx.fillStyle = '#ffd166'; ctx.font = '900 17px system-ui';
  ctx.fillText('WHAT HAPPENED — FLIGHT REPORT', W / 2 - 612, 154);
  let y = 184;
  for (const [tag, text] of investigate(r)) {
    ctx.fillStyle = '#7ef0c9'; ctx.font = '900 12.5px system-ui';
    ctx.fillText(tag, W / 2 - 612, y);
    ctx.fillStyle = '#eaf6ff'; ctx.font = '600 14.5px system-ui';
    const used = wrapText(ctx, text, W / 2 - 612, y + 20, leftW - 56, 19, 3);
    y += 30 + used * 19;
    if (y > 520) break;
  }
  panel(ctx, W / 2 + 40, 122, 600, 430);
  if (r.landing) {
    ctx.fillStyle = '#ffd166'; ctx.font = '900 17px system-ui';
    ctx.fillText(`LANDING GRADE ${r.landing.grade} · ${r.landing.total}/100`, W / 2 + 68, 154);
    ctx.fillStyle = '#eaf6ff'; ctx.font = 'italic 600 15px system-ui';
    wrapText(ctx, r.landing.verdict, W / 2 + 68, 182, 540, 20, 2);
    r.landing.parts.forEach(([name, val, score], i) => {
      const yy = 240 + i * 52;
      ctx.fillStyle = '#ffffff'; ctx.font = '800 15px system-ui'; ctx.fillText(name, W / 2 + 68, yy);
      ctx.fillStyle = '#9fc3dd'; ctx.font = '600 13.5px system-ui'; ctx.fillText(val, W / 2 + 68, yy + 19);
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.beginPath(); ctx.roundRect(W / 2 + 330, yy - 12, 230, 13, 6); ctx.fill();
      ctx.fillStyle = score >= 78 ? '#5ee88a' : score >= 50 ? '#ffd166' : '#ff6b57';
      ctx.beginPath(); ctx.roundRect(W / 2 + 330, yy - 12, 230 * clamp(score / 100, 0, 1), 13, 6); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.font = '800 13px system-ui';
      ctx.fillText(String(Math.round(score)), W / 2 + 330 + 238, yy);
    });
  } else {
    ctx.fillStyle = '#ffd166'; ctx.font = '900 17px system-ui';
    ctx.fillText('NO LANDING TO GRADE', W / 2 + 68, 154);
    ctx.fillStyle = '#eaf6ff'; ctx.font = '600 15.5px system-ui';
    wrapText(ctx, r.cause || 'The flight ended before a touchdown could be judged. The report on the left explains the chain; the next route is already waiting.', W / 2 + 68, 190, 540, 22, 5);
  }
  if (G.freshFeats.length) {
    ctx.fillStyle = '#ffd166'; ctx.font = '900 15px system-ui';
    wrapText(ctx, `★ NEW FEATS: ${G.freshFeats.map(f => f.name).join(' · ')}`, W / 2 + 68, 516, 540, 19, 2);
  }
  button(W / 2 - 560, H - 92, 340, 56, 'FLY THIS ROUTE AGAIN', () => startFlight(G.missionIdx), { font: 16 });
  button(W / 2 - 200, H - 92, 340, 56, 'ROUTE LEDGER', () => G.screen = 'missions', { font: 16, accent: '#ffd166' });
  button(W / 2 + 160, H - 92, 340, 56, 'HANGAR & UPGRADES', () => G.screen = 'hangar', { font: 16 });
}

// ---------------- input ----------------
window.addEventListener('keydown', e => {
  audio.ensure();
  G.keys[e.code] = true;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (G.screen === 'flight') {
    if (e.code === 'Space' && !G.state.onGround) dropCargo();
    if (e.code === 'KeyF') { G.state.flaps = G.state.flaps ? 0 : 1; toast(G.state.flaps ? 'Flaps set — slower stall, more drag.' : 'Flaps up.'); }
    if (e.code === 'KeyG') { G.state.gearDown = !G.state.gearDown; toast(G.state.gearDown ? 'Skis down.' : 'Skis up — less drag, belly landing if you forget.'); }
    if (e.code === 'KeyC') G.camera.view = G.camera.view === 'chase' ? 'cockpit' : 'chase';
    if (e.code === 'KeyP') G.paused = !G.paused;
    if (e.code === 'Digit1' && G.weather.decision === 'pending') chooseDecision('reroute');
    if (e.code === 'Digit2' && G.weather.decision === 'pending') chooseDecision('press');
    if (e.code === 'Escape') G.paused = true;
  }
  if (e.code === 'KeyM') toast(audio.toggleMute() ? 'Sound off.' : 'Sound on.');
  if (e.code === 'Enter' && G.screen === 'title') G.screen = 'missions';
});
window.addEventListener('keyup', e => { G.keys[e.code] = false; });
canvas.addEventListener('pointerdown', e => {
  audio.ensure();
  G.pointer = { x: e.clientX, y: e.clientY, down: true };
  for (let i = G.buttons.length - 1; i >= 0; i--) {
    const b = G.buttons[i];
    if (e.clientX >= b.x && e.clientX <= b.x + b.w && e.clientY >= b.y && e.clientY <= b.y + b.h) {
      audio.beep(740, 0.07, 0.07); b.action(); break;
    }
  }
});
canvas.addEventListener('pointermove', e => {
  if (!G.pointer) G.pointer = { x: e.clientX, y: e.clientY, down: false };
  G.pointer.x = e.clientX; G.pointer.y = e.clientY;
});
window.addEventListener('pointerup', () => { if (G.pointer) G.pointer.down = false; });

// ---------------- screenshot staging ----------------
function stageShot(kind) {
  if (kind === 'title') { G.screen = 'title'; return; }
  if (kind === 'hangar') { career.credits = Math.max(career.credits, 4200); G.screen = 'hangar'; return; }
  if (kind === 'debrief') {
    startFlight(3);
    const s = G.state;
    s.onGround = false; s.alt = 0; s.speed = 31; s.airborneTime = 214; s.distance = 8400;
    s.fuel = s.fuelMax * 0.34; s.icing = 0.42; G.peakIcing = 0.58;
    G.weather.decision = 'press'; G.weather.stormClock = 74;
    G.route.points.forEach(p => p.done = true); G.stageIdx = 2;
    G.dropError = 38;
    G.landing = gradeLanding({ sink: 1.1, lateral: 3, alignmentDeg: 2, speed: 31, stallSpeed: G.spec.stall, flaps: 1 });
    G.landing.sink = 1.1; G.landing.lateral = 3;
    hurt(G.damage, 'skis', 14); hurt(G.damage, 'wingL', 9);
    logEvent('Pressed through the cell: clock saved, ice and turbulence accepted.', true);
    logEvent('Cargo down 38 m from the flare target.', true);
    logEvent('Touchdown at Resolute Bay (home): grade A (86/100).', true);
    finishFlight('landed');
    return;
  }
  // flight / cockpit: airborne, banking toward the beacon ring over the bay, storm closing
  startFlight(3);
  const s = G.state, pt = G.route.points[0];
  s.onGround = false; s.alt = 156; s.speed = 54; s.throttle = 0.82; s.flaps = 0;
  s.x = pt.x - Math.sin(0.35) * 430; s.z = pt.z - Math.cos(0.35) * 430;
  s.heading = 0.33; s.roll = 0.26; s.pitch = 0.06; s.icing = 0.38; s.airborneTime = 96;
  s.fuel = s.fuelMax * 0.61;
  G.camera.heading = 0.33; G.camera.roll = 0.14; G.camera.pitch = 0.06;
  G.weather.stormClock = 132; G.weather.whiteout = 0.28;
  hurt(G.damage, 'wingL', 12); hurt(G.damage, 'skis', 6);
  G.nav = { ...navTo(s, pt), altDiff: pt.alt - s.alt };
  tower('Tower: blowing snow on the strip. Edge lights are your friends.');
  G.towerUntil = 1e9;
  if (kind === 'cockpit') {
    // on final for the destination strip, instruments lit, runway ahead
    const dest = G.strips[1];
    G.stageIdx = 2; G.route.points[0].done = true; G.route.points[1].done = true;
    s.x = dest.x - Math.sin(dest.heading) * 760; s.z = dest.z - Math.cos(dest.heading) * 760;
    s.heading = dest.heading; s.alt = 58; s.speed = 36; s.throttle = 0.42; s.flaps = 1;
    s.roll = 0.05; s.pitch = -0.05; s.icing = 0.22;
    G.camera.heading = dest.heading; G.camera.roll = 0.03; G.camera.pitch = -0.05;
    G.camera.view = 'cockpit';
    G.nav = { ...navTo(s, G.route.points[2]), altDiff: -72 };
  }
}
if (shotMode) stageShot(shotMode);
if (botMode) startFlight(0);

// ---------------- main loop ----------------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  G.time += shotMode ? dt * 0.35 : dt;
  G.buttons = [];
  if (G.screen === 'flight' && !G.paused && !shotMode) { const steps = botMode ? 4 : 1; for (let i = 0; i < steps && G.screen === 'flight'; i++) updateFlight(dt); }
  if (G.screen === 'title') drawTitle();
  else if (G.screen === 'missions') drawMissions();
  else if (G.screen === 'briefing') drawBriefing();
  else if (G.screen === 'hangar') drawHangar();
  else if (G.screen === 'feats') drawFeats();
  else if (G.screen === 'flight') drawFlightScreen();
  else if (G.screen === 'debrief') drawDebrief();
  if (G.toast && G.time < G.toastUntil && G.screen !== 'flight') {
    ctx.font = '800 16px system-ui'; ctx.textAlign = 'center';
    const w = ctx.measureText(G.toast).width + 36;
    panel(ctx, W / 2 - w / 2, H - 128, w, 38);
    ctx.fillStyle = '#ffd166'; ctx.fillText(G.toast, W / 2, H - 104);
    ctx.textAlign = 'left';
  } else if (G.toast && G.time < G.toastUntil) {
    ctx.font = '800 16px system-ui'; ctx.textAlign = 'center';
    const w = ctx.measureText(G.toast).width + 36;
    panel(ctx, W / 2 - w / 2, H * 0.20, w, 38);
    ctx.fillStyle = '#ffd166'; ctx.fillText(G.toast, W / 2, H * 0.20 + 24);
    ctx.textAlign = 'left';
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
