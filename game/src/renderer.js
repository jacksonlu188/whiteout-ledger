// renderer — polar-night scene: aurora sky, frozen-bay terrain mesh, lit strips, beacon rings,
// the skiplane in chase view, a real cockpit, and the full instrument HUD.
import { clamp, knots, feet, headingDeg } from './flightModel.js';
import { PARTS, PART_LABEL } from './damageModel.js';
import { fuelPct } from './fuelSystem.js';

export function terrainHeight(x, z, strips = []) {
  for (const s of strips) {
    const d = Math.hypot(x - s.x, z - s.z);
    if (d < 620) return 0; // graded flat around every strip
  }
  const ridge = Math.pow(Math.abs(Math.sin(x * 0.00032 + Math.sin(z * 0.00019) * 2.1)), 3) * 118;
  const hills = Math.max(0, Math.sin(x * 0.0011) * Math.cos(z * 0.0009)) * 34;
  const bay = Math.exp(-Math.pow((x * 0.6 + z * 0.8) / 2600, 2)); // frozen bay corridor stays low
  return (ridge + hills) * (1 - bay * 0.82);
}

const lerpC = (a, b, t) => [0, 1, 2].map(i => Math.round(a[i] + (b[i] - a[i]) * t));
const css = c => `rgb(${c[0]},${c[1]},${c[2]})`;

export function drawScene(ctx, W, H, g) {
  const { state, weather, camera, time } = g;
  const horizon = H * 0.44 + camera.pitch * H * 0.55;
  // --- sky ---
  const sky = ctx.createLinearGradient(0, 0, 0, horizon * 1.25);
  sky.addColorStop(0, '#060d24'); sky.addColorStop(0.55, '#12294d'); sky.addColorStop(1, '#3d5a7d');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  // stars
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  for (let i = 0; i < 130; i++) {
    const sx = ((i * 173.3 - camera.heading * 320) % W + W) % W;
    const sy = (i * 97.7) % Math.max(60, horizon * 0.85);
    ctx.globalAlpha = 0.25 + ((i * 37) % 10) / 14;
    ctx.fillRect(sx, sy, i % 9 === 0 ? 2 : 1, i % 9 === 0 ? 2 : 1);
  }
  ctx.globalAlpha = 1;
  // aurora ribbons
  for (let band = 0; band < 3; band++) {
    ctx.beginPath();
    for (let x = 0; x <= W; x += 24) {
      const y = H * (0.08 + band * 0.055) + Math.sin(x * 0.004 + time * 0.35 + band * 1.7 - camera.heading * 2) * 26
        + Math.sin(x * 0.011 - time * 0.22) * 10;
      x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.strokeStyle = band === 1 ? 'rgba(94,234,190,0.34)' : 'rgba(64,196,170,0.20)';
    ctx.lineWidth = 26 - band * 6; ctx.lineCap = 'round'; ctx.stroke();
  }
  // moon
  const mx = W * 0.82 - Math.sin(camera.heading) * 60, my = H * 0.13;
  ctx.fillStyle = '#eef3f8'; ctx.beginPath(); ctx.arc(mx, my, 21, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(190,205,220,0.55)';
  ctx.beginPath(); ctx.arc(mx - 7, my - 4, 4, 0, 7); ctx.arc(mx + 6, my + 7, 3, 0, 7); ctx.fill();
  // distant peak silhouettes (parallax)
  ctx.fillStyle = '#1b2f4a';
  ctx.beginPath(); ctx.moveTo(0, horizon);
  for (let x = 0; x <= W; x += 32) {
    const p = Math.abs(Math.sin((x + camera.heading * 900) * 0.006)) * H * 0.16
      + Math.abs(Math.sin((x + camera.heading * 900) * 0.017)) * H * 0.05;
    ctx.lineTo(x, horizon - p);
  }
  ctx.lineTo(W, horizon); ctx.closePath(); ctx.fill();

  const project = camera.projector(state, W, H);
  drawTerrain(ctx, W, H, g, project);
  for (const strip of g.strips) drawStrip(ctx, g, project, strip);
  drawSettlement(ctx, g, project);
  drawObjectives(ctx, W, H, g, project);
  if (g.cargo) drawCargo(ctx, g, project);
  if (camera.view === 'chase') drawPlane(ctx, W, H, g);
  drawSnow(ctx, W, H, g);
  if (camera.view === 'cockpit') drawCockpit(ctx, W, H, g);
  // whiteout closes in as the storm clock dies
  if (weather.whiteout > 0.03) {
    ctx.fillStyle = `rgba(225,235,244,${weather.whiteout * 0.42})`;
    ctx.fillRect(0, 0, W, H);
  }
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(2,6,16,0.45)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
}

function drawTerrain(ctx, W, H, g, project) {
  const { state, camera, weather } = g;
  const fx = Math.sin(camera.heading), fz = Math.cos(camera.heading);
  const rx = fz, rz = -fx;
  const rows = [];
  const dists = [24, 48, 80, 125, 185, 265, 375, 520, 720, 980, 1320, 1760, 2350, 3150, 4200, 5600];
  for (const d of dists) {
    const row = [];
    const spread = d * 1.35 + 120;
    for (let i = -12; i <= 12; i++) {
      const lat = (i / 12) * spread;
      const x = state.x + fx * d + rx * lat, z = state.z + fz * d + rz * lat;
      const y = terrainHeight(x, z, g.strips);
      row.push({ p: project(x, y, z), y, x, z });
    }
    rows.push(row);
  }
  const fogC = [86, 112, 140];
  for (let r = rows.length - 2; r >= 0; r--) {
    for (let i = 0; i < 24; i++) {
      const a = rows[r][i], b = rows[r][i + 1], c = rows[r + 1][i + 1], d2 = rows[r + 1][i];
      if (!a.p || !b.p || !c.p || !d2.p) continue;
      const hgt = (a.y + b.y + c.y + d2.y) / 4;
      let col = hgt < 6 ? [30, 62, 88] : hgt < 34 ? [82, 116, 150] : hgt < 72 ? [112, 144, 178] : [142, 172, 200];
      if (hgt > 88) col = [86, 100, 120]; // bare rock shoulders
      const hash = Math.abs(Math.sin(a.x * 0.013 + a.z * 0.017)) % 1;
      const shade = 0.955 + hash * 0.05 + clamp(hgt / 500, 0, 0.1);
      col = col.map(v => Math.min(255, v * shade));
      const fog = clamp(dists[r] / 5600, 0, 1) * (0.55 + weather.whiteout * 0.4);
      ctx.fillStyle = css(lerpC(col, fogC, fog));
      ctx.beginPath();
      ctx.moveTo(a.p.x, a.p.y); ctx.lineTo(b.p.x, b.p.y); ctx.lineTo(c.p.x, c.p.y); ctx.lineTo(d2.p.x, d2.p.y);
      ctx.closePath(); ctx.fill();
    }
  }
  // pressure-ridge ice cracks near the bay
  ctx.strokeStyle = 'rgba(180,220,240,0.35)'; ctx.lineWidth = 1.4;
  for (let i = 0; i < 26; i++) {
    const x = ((i * 613) % 5200) - 2600 + Math.round(state.x / 2600) * 2600;
    const z = ((i * 887) % 5200) - 2600 + Math.round(state.z / 2600) * 2600;
    if (terrainHeight(x, z, g.strips) > 8) continue;
    const p1 = project(x, 0.4, z), p2 = project(x + 130, 0.4, z + 46);
    if (p1 && p2 && p1.depth < 2400) { ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke(); }
  }
}

function drawStrip(ctx, g, project, strip) {
  const dirx = Math.sin(strip.heading), dirz = Math.cos(strip.heading);
  const rx = dirz, rz = -dirx, half = strip.length / 2, wHalf = 17;
  const corner = (along, side) => project(strip.x + dirx * along + rx * side, 0.3, strip.z + dirz * along + rz * side);
  const c = [corner(-half, -wHalf), corner(-half, wHalf), corner(half, wHalf), corner(half, -wHalf)];
  if (c.some(p => !p)) return;
  ctx.fillStyle = '#39434f';
  ctx.beginPath(); c.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.closePath(); ctx.fill();
  // centreline dashes
  ctx.strokeStyle = 'rgba(245,248,250,0.85)'; ctx.lineWidth = Math.max(1, c[0].scale * 1.1);
  ctx.setLineDash([14, 12]);
  const m1 = corner(-half + 20, 0), m2 = corner(half - 20, 0);
  if (m1 && m2) { ctx.beginPath(); ctx.moveTo(m1.x, m1.y); ctx.lineTo(m2.x, m2.y); ctx.stroke(); }
  ctx.setLineDash([]);
  // orange edge lights — the lifeline in a whiteout
  for (let along = -half; along <= half; along += 55) {
    for (const side of [-wHalf - 3, wHalf + 3]) {
      const p = corner(along, side);
      if (!p || p.depth > 4200) continue;
      const r = clamp(p.scale * 1.5, 1.2, 5);
      const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 4);
      glow.addColorStop(0, 'rgba(255,170,60,0.9)'); glow.addColorStop(1, 'rgba(255,140,40,0)');
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(p.x, p.y, r * 4, 0, 7); ctx.fill();
      ctx.fillStyle = '#ffcf8a'; ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.55, 0, 7); ctx.fill();
    }
  }
  // threshold bars
  ctx.fillStyle = '#f4f7fa';
  for (let i = -3; i <= 3; i++) {
    const p = corner(-half + 26, i * 4.4);
    if (p) ctx.fillRect(p.x - 2, p.y - 1, Math.max(2, p.scale * 2.4), Math.max(1, p.scale * 0.9));
  }
}

function drawSettlement(ctx, g, project) {
  // Lit cabins + beacon tower beside each strip: recognisable landmark, warm windows.
  for (const strip of g.strips) {
    for (let i = 0; i < 14; i++) {
      const a = i * 2.39996, rad = 190 + (i % 5) * 74;
      const x = strip.x + Math.sin(a) * rad + 130, z = strip.z + Math.cos(a) * rad;
      const p = project(x, 0, z);
      if (!p || p.depth > 3400) continue;
      const w = clamp(p.scale * 13, 2, 46), h = w * 0.62;
      ctx.fillStyle = i % 3 ? '#2c3542' : '#43302c';
      ctx.fillRect(p.x - w / 2, p.y - h, w, h);
      ctx.fillStyle = '#e8eef4';
      ctx.beginPath(); ctx.moveTo(p.x - w * 0.58, p.y - h); ctx.lineTo(p.x, p.y - h * 1.5); ctx.lineTo(p.x + w * 0.58, p.y - h); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffd98a';
      ctx.fillRect(p.x - w * 0.28, p.y - h * 0.66, Math.max(1.4, w * 0.16), Math.max(1.4, h * 0.24));
      ctx.fillRect(p.x + w * 0.12, p.y - h * 0.66, Math.max(1.4, w * 0.16), Math.max(1.4, h * 0.24));
    }
    // red-white beacon tower with rotating light
    const tx = strip.x - 150, tz = strip.z + 90;
    const base = project(tx, 0, tz), top = project(tx, 46, tz);
    if (base && top && base.depth < 4200) {
      const w = clamp(base.scale * 5, 2, 20);
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = i % 2 ? '#e8e3d8' : '#c8402e';
        const y1 = base.y + (top.y - base.y) * i / 5, y2 = base.y + (top.y - base.y) * (i + 1) / 5;
        ctx.fillRect(base.x - w / 2 * (1 - i * 0.1), y2, w * (1 - i * 0.1), y1 - y2);
      }
      const blink = Math.sin(g.time * 2.4) > 0.2;
      if (blink) {
        const glow = ctx.createRadialGradient(top.x, top.y, 0, top.x, top.y, 26);
        glow.addColorStop(0, 'rgba(255,90,70,0.95)'); glow.addColorStop(1, 'rgba(255,60,40,0)');
        ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(top.x, top.y, 26, 0, 7); ctx.fill();
      }
    }
  }
}

function drawBeaconCamp(ctx, g, project, pt) {
  const base = project(pt.x, 0, pt.z);
  if (!base || base.depth > 3600) return;
  for (let i = 0; i < 5; i++) {
    const p = project(pt.x + (i - 2) * 46, 0, pt.z + (i % 2) * 38 - 14);
    if (!p) continue;
    const w = clamp(p.scale * 17, 3, 54), h = w * 0.55;
    ctx.fillStyle = i % 2 ? '#7a3b2a' : '#2e4a5a';
    ctx.beginPath(); ctx.moveTo(p.x - w / 2, p.y); ctx.lineTo(p.x, p.y - h); ctx.lineTo(p.x + w / 2, p.y); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd98a';
    ctx.fillRect(p.x - w * 0.09, p.y - h * 0.42, Math.max(1.6, w * 0.18), Math.max(1.6, h * 0.3));
  }
  const top = project(pt.x, 34, pt.z);
  if (top) {
    ctx.strokeStyle = '#c8d6e2'; ctx.lineWidth = Math.max(1.4, base.scale * 1.6);
    ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
    if (Math.sin(g.time * 2.8) > 0) {
      const glow = ctx.createRadialGradient(top.x, top.y, 0, top.x, top.y, 22);
      glow.addColorStop(0, 'rgba(126,240,201,0.95)'); glow.addColorStop(1, 'rgba(126,240,201,0)');
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(top.x, top.y, 22, 0, 7); ctx.fill();
    }
  }
}
function drawObjectives(ctx, W, H, g, project) {
  g.route.points.forEach((pt, i) => {
    const active = i === g.stageIdx && !pt.done;
    if (pt.done) return;
    if (pt.kind === 'gate') {
      drawBeaconCamp(ctx, g, project, pt);
      const p = project(pt.x, pt.alt, pt.z);
      if (!p) return;
      const r = clamp(pt.radius * p.scale, 6, H * 0.62);
      ctx.strokeStyle = active ? '#7ef0c9' : 'rgba(126,240,201,0.35)';
      ctx.lineWidth = active ? 5 : 2.5;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * 0.92, 0, 0, 7); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,209,102,0.8)'; ctx.lineWidth = 2;
      ctx.setLineDash([7, 9]); ctx.lineDashOffset = -g.time * 26;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 0.86, r * 0.79, 0, 0, 7); ctx.stroke();
      ctx.setLineDash([]);
      beaconLights(ctx, p, r, g.time);
      if (active) label(ctx, p.x, p.y - r - 14, `BEACON ${i + 1} · ${Math.round(Math.hypot(pt.x - g.state.x, pt.z - g.state.z))} m`);
    } else if (pt.kind === 'drop') {
      const p = project(pt.x, 0, pt.z);
      if (!p) return;
      const r = clamp(52 * p.scale, 5, 240);
      ctx.strokeStyle = active ? '#ffd166' : 'rgba(255,209,102,0.4)';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * 0.34, 0, 0, 7); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 0.45, r * 0.15, 0, 0, 7); ctx.stroke();
      // flare smoke column so the target reads from altitude
      for (let i = 0; i < 7; i++) {
        const yy = p.y - i * clamp(p.scale * 9, 3, 30) - ((g.time * 14 + i * 9) % 18);
        ctx.fillStyle = `rgba(255,120,70,${0.5 - i * 0.06})`;
        ctx.beginPath(); ctx.arc(p.x + Math.sin(g.time + i) * 5, yy, clamp(p.scale * (3 + i), 2, 20), 0, 7); ctx.fill();
      }
      if (active) label(ctx, p.x, p.y - r * 0.5 - 34, `DROP TARGET · ${Math.round(Math.hypot(pt.x - g.state.x, pt.z - g.state.z))} m — SPACE to drop`);
    } else if (active) {
      const p = project(pt.x, 26, pt.z);
      if (p) label(ctx, p.x, p.y - 30, `${g.mission.dest.toUpperCase()} · ${Math.round(Math.hypot(pt.x - g.state.x, pt.z - g.state.z))} m`);
    }
  });
}
function beaconLights(ctx, p, r, time) {
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2 + time * 0.7;
    ctx.fillStyle = i % 2 ? '#ffd166' : '#7ef0c9';
    ctx.beginPath(); ctx.arc(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r * 0.92, 3.2, 0, 7); ctx.fill();
  }
}
function label(ctx, x, y, text) {
  ctx.font = '700 13px system-ui, sans-serif'; ctx.textAlign = 'center';
  const w = ctx.measureText(text).width + 18;
  ctx.fillStyle = 'rgba(6,16,30,0.72)';
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - 13, w, 22, 6); ctx.fill();
  ctx.fillStyle = '#eaf6ff'; ctx.fillText(text, x, y + 3);
}
function drawCargo(ctx, g, project) {
  const p = project(g.cargo.x, g.cargo.y, g.cargo.z);
  if (!p) return;
  const s = clamp(p.scale * 3.4, 3, 26);
  ctx.fillStyle = '#d98a3a'; ctx.fillRect(p.x - s / 2, p.y, s, s * 0.8);
  ctx.strokeStyle = '#f3ead8'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(p.x - s, p.y - s * 1.15); ctx.lineTo(p.x, p.y); ctx.lineTo(p.x + s, p.y - s * 1.15); ctx.stroke();
  ctx.fillStyle = '#c8402e';
  ctx.beginPath(); ctx.ellipse(p.x, p.y - s * 1.2, s * 1.05, s * 0.36, 0, Math.PI, 0); ctx.fill();
}

export function drawPlane(ctx, W, H, g) {
  const { state, spec, time } = g;
  const cx = W / 2, cy = H * 0.63 + Math.sin(time * 2.1) * 2.2 + (state.shake || 0) * 2.4;
  const s = H / 720;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(-state.roll * 0.5); ctx.scale(s, s);
  // exhaust vapour trailing from both nacelles
  ctx.fillStyle = 'rgba(220,232,242,0.18)';
  for (const ex of [-132, 132]) for (let i = 0; i < 4; i++) {
    ctx.beginPath(); ctx.ellipse(ex + (ex < 0 ? -i * 6 : i * 6), 34 + i * 15, 13 + i * 9, 6 + i * 4, 0, 0, 7); ctx.fill();
  }
  // main wing: broad chord, tapered tips, slight dihedral
  const wingGrad = ctx.createLinearGradient(-300, 0, 300, 0);
  wingGrad.addColorStop(0, '#8c2f22'); wingGrad.addColorStop(0.28, spec.color);
  wingGrad.addColorStop(0.5, spec.accent); wingGrad.addColorStop(0.72, spec.color); wingGrad.addColorStop(1, '#8c2f22');
  ctx.fillStyle = wingGrad;
  ctx.beginPath();
  ctx.moveTo(-298, -52); ctx.lineTo(-46, -34); ctx.lineTo(46, -34); ctx.lineTo(298, -52);
  ctx.lineTo(286, -6); ctx.lineTo(46, 14); ctx.lineTo(-46, 14); ctx.lineTo(-286, -6); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(20,26,36,0.35)'; ctx.lineWidth = 2; ctx.stroke();
  // aileron lines + wing walkway stripes
  ctx.strokeStyle = 'rgba(20,26,36,0.4)'; ctx.lineWidth = 2.4;
  for (const sx of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(sx * 286, -14); ctx.lineTo(sx * 170, -2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(sx * 96, -28); ctx.lineTo(sx * 96, 8); ctx.stroke();
  }
  if (state.icing > 0.05) {
    ctx.fillStyle = `rgba(214,238,252,${state.icing * 0.8})`;
    ctx.beginPath(); ctx.moveTo(-298, -52); ctx.lineTo(298, -52); ctx.lineTo(292, -40); ctx.lineTo(-292, -40); ctx.closePath(); ctx.fill();
  }
  const blink = Math.sin(time * 5) > 0;
  ctx.fillStyle = '#ff4d4d'; ctx.beginPath(); ctx.arc(-294, -30, blink ? 6.5 : 3.5, 0, 7); ctx.fill();
  ctx.fillStyle = '#4dff88'; ctx.beginPath(); ctx.arc(294, -30, blink ? 6.5 : 3.5, 0, 7); ctx.fill();
  // engine nacelles with prop blur
  for (const ex of [-132, 132]) {
    ctx.fillStyle = 'rgba(24,30,40,0.32)';
    ctx.beginPath(); ctx.ellipse(ex, -16, 16, 58, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(205,220,235,0.55)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(ex, -16, 16, 58, 0, 0, 7); ctx.stroke();
    const grad = ctx.createLinearGradient(ex - 24, 0, ex + 24, 0);
    grad.addColorStop(0, '#6e2418'); grad.addColorStop(0.5, spec.color); grad.addColorStop(1, '#5c1d13');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.ellipse(ex, 2, 25, 40, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#141c28'; ctx.beginPath(); ctx.ellipse(ex, -24, 10, 13, 0, 0, 7); ctx.fill();
    ctx.fillStyle = spec.accent; ctx.fillRect(ex - 25, 16, 50, 6);
  }
  // fuselage: nose away from us, canopy glass, cabin windows, cheatline
  const fus = ctx.createLinearGradient(-40, 0, 40, 0);
  fus.addColorStop(0, '#6e2418'); fus.addColorStop(0.38, spec.color);
  fus.addColorStop(0.58, '#efe4cd'); fus.addColorStop(1, '#6e2418');
  ctx.fillStyle = fus;
  ctx.beginPath();
  ctx.moveTo(0, -104); ctx.bezierCurveTo(27, -98, 36, -52, 34, 6);
  ctx.bezierCurveTo(32, 52, 16, 88, 0, 96);
  ctx.bezierCurveTo(-16, 88, -32, 52, -34, 6);
  ctx.bezierCurveTo(-36, -52, -27, -98, 0, -104); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(20,26,36,0.35)'; ctx.lineWidth = 2; ctx.stroke();
  // canopy
  const can = ctx.createLinearGradient(0, -104, 0, -52);
  can.addColorStop(0, '#9fd4ee'); can.addColorStop(1, '#1c3a56');
  ctx.fillStyle = can;
  ctx.beginPath(); ctx.ellipse(0, -76, 21, 27, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = '#e8ddc9'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(0, -103); ctx.lineTo(0, -50); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath(); ctx.ellipse(-8, -86, 6, 12, 0.3, 0, 7); ctx.fill();
  // cabin windows
  ctx.fillStyle = '#16283e';
  for (let i = 0; i < 4; i++) {
    ctx.beginPath(); ctx.ellipse(-26, -36 + i * 22, 6, 8.5, 0.12, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(26, -36 + i * 22, 6, 8.5, -0.12, 0, 7); ctx.fill();
  }
  ctx.fillStyle = spec.accent; ctx.fillRect(-34, 40, 68, 7);
  // tailplane + fin
  ctx.fillStyle = spec.color;
  ctx.beginPath(); ctx.moveTo(-104, 82); ctx.lineTo(104, 82); ctx.lineTo(92, 100); ctx.lineTo(-92, 100); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-8, 98); ctx.lineTo(0, 34); ctx.lineTo(8, 98); ctx.closePath(); ctx.fill();
  ctx.fillStyle = spec.accent;
  ctx.beginPath(); ctx.moveTo(-5.5, 58); ctx.lineTo(0, 34); ctx.lineTo(5.5, 58); ctx.closePath(); ctx.fill();
  if (blink) { ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(0, 36, 4.5, 0, 7); ctx.fill(); }
  // skis + struts
  for (const sx of [-56, 56]) {
    ctx.strokeStyle = '#232c38'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(sx * 0.5, 30); ctx.lineTo(sx, 88); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(sx * 0.5, 68); ctx.lineTo(sx, 88); ctx.stroke();
    ctx.strokeStyle = '#39434f'; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(sx, 56); ctx.lineTo(sx, 122);
    ctx.quadraticCurveTo(sx, 136, sx + (sx < 0 ? -9 : 9), 133); ctx.stroke();
  }
  ctx.restore();
}

function drawCockpit(ctx, W, H, g) {
  const { state, time } = g;
  // windshield frame
  ctx.fillStyle = '#141a23';
  ctx.beginPath(); ctx.moveTo(0, H); ctx.lineTo(0, H * 0.68); ctx.quadraticCurveTo(W * 0.5, H * 0.565, W, H * 0.68);
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  ctx.fillRect(0, 0, W * 0.045, H); ctx.fillRect(W * 0.955, 0, W * 0.045, H);
  ctx.fillRect(W * 0.494, 0, W * 0.012, H * 0.40);
  // glareshield + panel
  ctx.fillStyle = '#1d2632'; ctx.fillRect(W * 0.06, H * 0.735, W * 0.88, H * 0.265);
  ctx.strokeStyle = '#39485c'; ctx.lineWidth = 2; ctx.strokeRect(W * 0.06, H * 0.735, W * 0.88, H * 0.265);
  const gauges = [
    ['AIRSPEED', knots(state.speed), 0, 200, 'kt'],
    ['ALTITUDE', feet(state.alt), 0, 3000, 'ft'],
    ['HEADING', headingDeg(state.heading), 0, 360, '°'],
    ['VERT SPEED', Math.round(state.vspeed * 197), -2000, 2000, 'fpm'],
    ['FUEL', fuelPct(state), 0, 100, '%'],
    ['THROTTLE', Math.round(state.throttle * 100), 0, 100, '%'],
  ];
  gauges.forEach(([name, val, lo, hi, unit], i) => {
    const gx = W * (0.155 + i * 0.138), gy = H * 0.862, r = H * 0.068;
    ctx.fillStyle = '#0a111c'; ctx.beginPath(); ctx.arc(gx, gy, r, 0, 7); ctx.fill();
    ctx.strokeStyle = '#7ef0c9'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(gx, gy, r, 0, 7); ctx.stroke();
    for (let t = 0; t <= 10; t++) {
      const a = Math.PI * 0.75 + t / 10 * Math.PI * 1.5;
      ctx.strokeStyle = 'rgba(200,225,245,0.7)'; ctx.lineWidth = t % 5 ? 1 : 2.4;
      ctx.beginPath();
      ctx.moveTo(gx + Math.cos(a) * r * 0.82, gy + Math.sin(a) * r * 0.82);
      ctx.lineTo(gx + Math.cos(a) * r * 0.95, gy + Math.sin(a) * r * 0.95); ctx.stroke();
    }
    const frac = clamp((val - lo) / (hi - lo), 0, 1);
    const na = Math.PI * 0.75 + frac * Math.PI * 1.5;
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx + Math.cos(na) * r * 0.78, gy + Math.sin(na) * r * 0.78); ctx.stroke();
    ctx.fillStyle = '#eaf6ff'; ctx.beginPath(); ctx.arc(gx, gy, 4.5, 0, 7); ctx.fill();
    ctx.font = `700 ${Math.max(10, H * 0.017)}px system-ui`; ctx.textAlign = 'center';
    ctx.fillStyle = '#9fc3dd'; ctx.fillText(name, gx, gy + r + 17);
    ctx.fillStyle = '#ffffff'; ctx.font = `800 ${Math.max(12, H * 0.024)}px system-ui`;
    ctx.fillText(`${val}${unit}`, gx, gy + r * 0.52);
  });
  // warning lamps row
  const lamps = [['STALL', state.stallWarn, '#ff5544'], ['ICE', state.icing > 0.35, '#7ec8f0'],
    ['FUEL LO', fuelPct(state) < 22, '#ffb340'], ['GEAR', state.gearDown, '#5ee88a']];
  lamps.forEach(([name, on, col], i) => {
    const lx = W * (0.36 + i * 0.09), ly = H * 0.757;
    ctx.fillStyle = on && Math.sin(time * 6) > -0.4 ? col : '#26313f';
    ctx.beginPath(); ctx.roundRect(lx - 34, ly - 11, 68, 22, 5); ctx.fill();
    ctx.fillStyle = on ? '#10161f' : '#5c7186';
    ctx.font = '800 11px system-ui'; ctx.textAlign = 'center'; ctx.fillText(name, lx, ly + 4);
  });
}

function drawSnow(ctx, W, H, g) {
  const { weather, state, time } = g;
  const n = Math.round(90 + weather.whiteout * 260 + weather.windSpeed * 4);
  ctx.strokeStyle = 'rgba(240,248,255,0.75)'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
  const drift = weather.windX * 6 - Math.sin(state.heading) * state.speed * 2.2;
  for (let i = 0; i < n; i++) {
    const seed = i * 7919;
    const x = ((seed % W) + time * (60 + drift) * (0.5 + (i % 5) / 6)) % (W + 60) - 30;
    const y = ((seed * 1.37 % H) + time * (150 + (i % 7) * 26)) % (H + 40) - 20;
    const len = 5 + (i % 4) * 3 + state.speed * 0.08;
    ctx.globalAlpha = 0.25 + (i % 5) / 8;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - drift * 0.05 - len * 0.4, y + len); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

// ---------------- HUD ----------------
export function drawHUD(ctx, W, H, g) {
  const { state, weather, mission, stageIdx, nav, damage } = g;
  ctx.textAlign = 'left';
  // mission card top-left
  panel(ctx, 16, 14, 330, 92);
  ctx.fillStyle = '#7ef0c9'; ctx.font = '800 12px system-ui';
  ctx.fillText(`STAGE ${stageIdx + 1} / 3 · ${mission.name.toUpperCase()}`, 30, 38);
  ctx.fillStyle = '#ffffff'; ctx.font = '700 16px system-ui';
  wrapText(ctx, mission.stages[stageIdx][1], 30, 60, 302, 19, 2);
  ctx.fillStyle = '#ffd166'; ctx.font = '700 13px system-ui';
  ctx.fillText(nav ? `▸ ${Math.round(nav.dist)} m · bearing ${headingDeg(nav.bearing)}°` : '', 30, 97);
  // storm clock top-right
  const clock = Math.max(0, weather.stormClock);
  const mm = Math.floor(clock / 60), ss = Math.floor(clock % 60);
  panel(ctx, W - 252, 14, 236, 92);
  ctx.fillStyle = clock < 45 ? '#ff6b57' : '#ffb340'; ctx.font = '800 12px system-ui'; ctx.textAlign = 'right';
  ctx.fillText('STORM SEALS THE STRIP IN', W - 30, 38);
  ctx.font = '900 38px system-ui'; ctx.fillStyle = clock < 45 && Math.sin(g.time * 6) > 0 ? '#ff6b57' : '#ffffff';
  ctx.fillText(`${mm}:${String(ss).padStart(2, '0')}`, W - 30, 78);
  ctx.font = '700 12px system-ui'; ctx.fillStyle = '#9fc3dd';
  ctx.fillText(`wind ${Math.round(weather.windSpeed * 1.94)} kt · −38°C`, W - 30, 97);
  ctx.textAlign = 'left';
  // compass tape top-centre
  const cw = 340, cx0 = W / 2 - cw / 2;
  panel(ctx, cx0, 14, cw, 44);
  ctx.save(); ctx.beginPath(); ctx.rect(cx0 + 4, 16, cw - 8, 40); ctx.clip();
  const hdg = headingDeg(state.heading);
  for (let d = -60; d <= 60; d += 1) {
    const deg = ((hdg + d) % 360 + 360) % 360;
    if (deg % 5 !== 0) continue;
    const x = W / 2 + d * 2.6;
    ctx.strokeStyle = 'rgba(200,225,245,0.75)'; ctx.lineWidth = deg % 30 === 0 ? 2.4 : 1.2;
    ctx.beginPath(); ctx.moveTo(x, 46); ctx.lineTo(x, deg % 30 === 0 ? 34 : 40); ctx.stroke();
    if (deg % 30 === 0) {
      ctx.fillStyle = '#eaf6ff'; ctx.font = '800 13px system-ui'; ctx.textAlign = 'center';
      ctx.fillText({ 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[deg] || String(deg / 10), x, 30);
    }
  }
  ctx.restore();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath(); ctx.moveTo(W / 2 - 7, 14); ctx.lineTo(W / 2 + 7, 14); ctx.lineTo(W / 2, 25); ctx.closePath(); ctx.fill();
  ctx.font = '900 17px system-ui'; ctx.textAlign = 'center'; ctx.fillStyle = '#ffffff';
  ctx.fillText(`${String(hdg).padStart(3, '0')}°`, W / 2, 80);
  ctx.textAlign = 'left';
  // speed tape left, altitude tape right
  tape(ctx, 26, H * 0.30, H * 0.40, knots(state.speed), 20, 'KT', '#7ef0c9');
  tape(ctx, W - 92, H * 0.30, H * 0.40, feet(state.alt), 200, 'FT', '#ffd166');
  // centre reticle + nav diamond
  ctx.strokeStyle = 'rgba(126,240,201,0.9)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(W / 2, H * 0.44, 17, 0, 7); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(W / 2 - 34, H * 0.44); ctx.lineTo(W / 2 - 20, H * 0.44);
  ctx.moveTo(W / 2 + 20, H * 0.44); ctx.lineTo(W / 2 + 34, H * 0.44); ctx.stroke();
  if (nav) {
    const dx = clamp(nav.offBy, -1.1, 1.1) * W * 0.30;
    const dy = clamp((nav.altDiff || 0) / 260, -1, 1) * -H * 0.20;
    ctx.save(); ctx.translate(W / 2 + dx, H * 0.44 + dy); ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2.6; ctx.strokeRect(-9, -9, 18, 18); ctx.restore();
  }
  // bottom-left: throttle / fuel / icing bars (cockpit gauges replace these)
  if (g.camera.view !== 'cockpit') { panel(ctx, 16, H - 128, 252, 112);
  bar(ctx, 30, H - 104, 224, 'THROTTLE', state.throttle, '#7ef0c9', `${Math.round(state.throttle * 100)}%`);
  bar(ctx, 30, H - 74, 224, 'FUEL', state.fuel / state.fuelMax, fuelPct(state) < 22 ? '#ff6b57' : '#ffd166', `${fuelPct(state)}%`);
  bar(ctx, 30, H - 44, 224, 'WING ICE', state.icing, '#7ec8f0', `${Math.round(state.icing * 100)}%`); }
  // bottom-right: damage diagram
  if (g.camera.view !== 'cockpit') panel(ctx, W - 268, H - 128, 252, 112);
  if (g.camera.view !== 'cockpit') { ctx.fillStyle = '#9fc3dd'; ctx.font = '800 11px system-ui';
  ctx.fillText('AIRFRAME', W - 254, H - 106);
  PARTS.forEach((p, i) => {
    const x = W - 254 + (i % 4) * 60, y = H - 92 + Math.floor(i / 4) * 40;
    const v = damage[p];
    ctx.fillStyle = v < 18 ? '#2e7d5b' : v < 45 ? '#c98a2d' : '#c8402e';
    ctx.beginPath(); ctx.roundRect(x, y, 52, 30, 5); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.font = '800 10px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(PART_LABEL[p], x + 26, y + 13);
    ctx.font = '700 10px system-ui'; ctx.fillText(`${Math.round(v)}%`, x + 26, y + 25);
    ctx.textAlign = 'left';
  }); }
  // warnings
  const warns = [];
  if (state.stallWarn) warns.push(['STALL — NOSE DOWN', '#ff5544']);
  if (state.icing > 0.55) warns.push(['SEVERE ICING', '#7ec8f0']);
  if (fuelPct(state) < 15 && state.fuel > 0) warns.push(['FUEL RESERVE', '#ffb340']);
  if (state.fuel <= 0 && !state.onGround) warns.push(['TANKS DRY — GLIDE', '#ff5544']);
  warns.forEach(([text, col], i) => {
    if (Math.sin(g.time * 7) < -0.55) return;
    ctx.font = '900 21px system-ui'; ctx.textAlign = 'center';
    const w = ctx.measureText(text).width + 34;
    ctx.fillStyle = 'rgba(10,8,8,0.66)';
    ctx.beginPath(); ctx.roundRect(W / 2 - w / 2, H * 0.155 + i * 36, w, 30, 7); ctx.fill();
    ctx.fillStyle = col; ctx.fillText(text, W / 2, H * 0.155 + i * 36 + 22);
  });
  ctx.textAlign = 'left';
  if (g.towerLine && g.time < g.towerUntil) {
    ctx.font = 'italic 700 15px system-ui'; ctx.textAlign = 'center';
    const w = ctx.measureText(g.towerLine).width + 30;
    ctx.fillStyle = 'rgba(6,16,30,0.72)';
    ctx.beginPath(); ctx.roundRect(W / 2 - w / 2, H - 54, w, 30, 8); ctx.fill();
    ctx.fillStyle = '#cfe8ff'; ctx.fillText(`📻 ${g.towerLine}`, W / 2, H - 34);
    ctx.textAlign = 'left';
  }
}

export function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(6,15,28,0.66)';
  ctx.strokeStyle = 'rgba(126,240,201,0.28)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill(); ctx.stroke();
}
function bar(ctx, x, y, w, name, frac, col, val) {
  ctx.fillStyle = '#9fc3dd'; ctx.font = '800 10.5px system-ui'; ctx.fillText(name, x, y - 3);
  ctx.fillStyle = 'rgba(255,255,255,0.13)';
  ctx.beginPath(); ctx.roundRect(x + 74, y - 12, w - 116, 11, 5); ctx.fill();
  ctx.fillStyle = col;
  ctx.beginPath(); ctx.roundRect(x + 74, y - 12, Math.max(3, (w - 116) * clamp(frac, 0, 1)), 11, 5); ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.font = '800 12px system-ui'; ctx.fillText(val, x + w - 36, y - 2);
}
function tape(ctx, x, y, h, value, step, unit, col) {
  panel(ctx, x, y, 66, h);
  ctx.save(); ctx.beginPath(); ctx.rect(x + 2, y + 2, 62, h - 4); ctx.clip();
  const mid = y + h / 2;
  const base = Math.round(value / step) * step;
  for (let i = -6; i <= 6; i++) {
    const v = base + i * step;
    const yy = mid - (v - value) / step * 34;
    ctx.strokeStyle = 'rgba(200,225,245,0.6)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x + 8, yy); ctx.lineTo(x + 20, yy); ctx.stroke();
    ctx.fillStyle = '#cfe8ff'; ctx.font = '700 12px system-ui'; ctx.textAlign = 'left';
    if (v >= 0) ctx.fillText(String(v), x + 24, yy + 4);
  }
  ctx.restore();
  ctx.fillStyle = col;
  ctx.beginPath(); ctx.roundRect(x - 3, mid - 16, 72, 32, 6); ctx.fill();
  ctx.fillStyle = '#08131f'; ctx.font = '900 17px system-ui'; ctx.textAlign = 'center';
  ctx.fillText(String(value), x + 33, mid + 2);
  ctx.font = '800 9.5px system-ui'; ctx.fillText(unit, x + 33, mid + 13);
  ctx.textAlign = 'left';
}
export function wrapText(ctx, text, x, y, maxW, lineH, maxLines = 4) {
  const words = text.split(' '); let line = '', lines = 0;
  for (const word of words) {
    if (ctx.measureText(line + word).width > maxW && line) {
      ctx.fillText(line.trim(), x, y + lines * lineH); lines++; line = '';
      if (lines >= maxLines) return lines;
    }
    line += word + ' ';
  }
  if (line && lines < maxLines) { ctx.fillText(line.trim(), x, y + lines * lineH); lines++; }
  return lines;
}
