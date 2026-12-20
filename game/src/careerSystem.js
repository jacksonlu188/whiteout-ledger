// careerSystem — the ledger itself: credits, rank, owned aircraft, upgrades, feats, save file.
import { FEATS, RANKS } from './data.js';

const KEY = 'whiteout-ledger-career-v1';
export function loadCareer() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...freshCareer(), ...JSON.parse(raw) };
  } catch (e) { /* private mode: fly without a ledger */ }
  return freshCareer();
}
export function freshCareer() {
  return { credits: 650, xp: 0, aircraft: 'ptarmigan', owned: ['ptarmigan'],
    upgrades: {}, feats: [], completed: [], rings: 0, distance: 0, flights: 0, landings: 0 };
}
export function saveCareer(c) {
  try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) { /* ignore */ }
}
export function rankOf(c) {
  let rank = RANKS[0][1];
  for (const [xp, name] of RANKS) if (c.xp >= xp) rank = name;
  return rank;
}
export function upgradeLevel(c, track) { return c.upgrades[track] || 0; }

// Evaluate all 24 feats against a finished flight report; returns newly earned feat objects.
export function awardFeats(c, r) {
  const checks = {
    first_flight: r.outcome === 'landed',
    greased: r.grade === 'S',
    a_grade: r.grade === 'S' || r.grade === 'A',
    soft_hands: r.outcome === 'landed' && r.sink < 1,
    centreline: r.outcome === 'landed' && Math.abs(r.lateral) < 4,
    fuel_miser: r.outcome === 'landed' && r.fuelPct > 40,
    on_fumes: r.outcome === 'landed' && r.fuelPct < 8,
    press_on: r.outcome === 'landed' && r.decision === 'press',
    reroute: r.outcome === 'landed' && r.decision === 'reroute',
    ice_runner: r.outcome === 'landed' && r.icing > 0.6,
    clean_wing: r.outcome === 'landed' && r.iceMission && r.icing < 0.1,
    dead_stick: r.outcome === 'landed' && r.ranDry,
    storm_beater: r.outcome === 'landed' && r.stormLeft < 20 && r.stormLeft > -999,
    early_bird: r.outcome === 'landed' && r.stormLeft > r.stormTotal / 2,
    bullseye: r.dropError !== null && r.dropError < 25,
    threader: c.rings >= 10,
    veteran: c.completed.length >= 5,
    all_routes: c.completed.length >= 9,
    rich: c.credits >= 5000,
    fleet: c.owned.length >= 4,
    tooled: Object.values(c.upgrades).reduce((a, b) => a + b, 0) >= 9,
    untouched: r.outcome === 'landed' && r.damage.total < 0.5,
    limping: r.outcome === 'landed' && r.damage.total > 50,
    night_owl: c.distance >= 25000,
  };
  const fresh = [];
  for (const f of FEATS) {
    if (checks[f.id] && !c.feats.includes(f.id)) { c.feats.push(f.id); fresh.push(f); }
  }
  return fresh;
}
