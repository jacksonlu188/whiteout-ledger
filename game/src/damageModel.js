// damageModel — per-part airframe damage. The HUD diagram and the crash report both read this.
import { clamp } from './flightModel.js';

export const PARTS = ['engineL','engineR','wingL','wingR','tail','skis','props','fuselage'];
export const PART_LABEL = { engineL:'ENG L', engineR:'ENG R', wingL:'WING L', wingR:'WING R',
  tail:'TAIL', skis:'SKIS', props:'PROPS', fuselage:'HULL' };

export function makeDamage(spec, upgrades) {
  const d = { total: 0 };
  for (const p of PARTS) d[p] = 0;
  d.capacity = spec.hull * (1 + 0.16 * (upgrades.hull || 0));
  return d;
}

export function hurt(d, part, amount) {
  d[part] = clamp(d[part] + amount, 0, 100);
  d.total = PARTS.reduce((a, p) => a + d[p], 0) / PARTS.length;
  return d;
}

// A touchdown is graded here for damage, and by landingGrader for style.
export function touchdownDamage(d, sink, lateral, upgrades) {
  const skiBonus = 1 - 0.2 * (upgrades.skis || 0);
  if (sink > 3.2) { hurt(d, 'skis', (sink - 3.2) * 9 * skiBonus); hurt(d, 'fuselage', (sink - 3.2) * 4); }
  if (Math.abs(lateral) > 14) { hurt(d, lateral > 0 ? 'wingR' : 'wingL', (Math.abs(lateral) - 14) * 1.6); }
  return d;
}

export function worstPart(d) {
  return PARTS.reduce((a, p) => (d[p] > d[a] ? p : a), 'fuselage');
}
export const isDestroyed = d => d.total > 62 || d.fuselage >= 100;
