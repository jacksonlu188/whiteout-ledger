// weatherSystem — polar storm clock, crosswind, freezing fog, and the reroute/press-on decision.
import { clamp } from './flightModel.js';

export function makeWeather(mission) {
  return {
    windSpeed: mission.wind,               // m/s, mostly across the home strip
    windDir: 1.15,                          // radians, blowing toward
    windX: Math.sin(1.15) * mission.wind,
    windZ: Math.cos(1.15) * mission.wind * 0.35,
    fog: mission.ice,                       // freezing-fog density 0..1
    stormClock: mission.storm,              // seconds before the runway seals
    stormTotal: mission.storm,
    turbulence: 0.4 + mission.wind * 0.09,
    decision: null,                         // null | 'pending' | 'reroute' | 'press'
    decisionAt: 0.42,                       // fraction of route where the cell blocks the line
    whiteout: 0,
  };
}

export function stepWeather(w, state, spec, upgrades, dt, routeProgress) {
  w.stormClock -= dt;
  const closing = 1 - clamp(w.stormClock / w.stormTotal, 0, 1);
  w.whiteout = clamp(closing * 0.85 + (w.decision === 'press' ? 0.25 : 0), 0, 1);
  w.turbulence = 0.4 + w.windSpeed * 0.09 + closing * 1.5 + (w.decision === 'press' ? 1.6 : 0);

  // Icing: builds in freezing fog at altitude, sheds with de-ice boots / low warm air.
  if (!state.onGround) {
    const inFog = state.alt > 55 && state.alt < 420;
    const build = inFog ? w.fog * 0.016 * (w.decision === 'press' ? 1.9 : 1) : 0;
    const shed = (0.004 + 0.011 * (upgrades.deice || 0) + (spec.id === 'aurora' ? 0.014 : 0)) * (inFog ? 0.35 : 1);
    state.icing = clamp(state.icing + (build - shed) * dt * 3.2, 0, 1);
  }
  if (w.decision === null && routeProgress > w.decisionAt && !state.onGround) w.decision = 'pending';
  return w;
}

export function applyDecision(w, state, choice) {
  w.decision = choice;
  if (choice === 'reroute') {
    // The long way round the cell: burns clock and fuel, keeps the wing clean.
    w.stormClock -= 26;
    state.fuel = Math.max(0, state.fuel - state.fuelMax * 0.07);
    state.icing = Math.max(0, state.icing - 0.25);
  } else {
    // Press through: saves the clock, pays in ice and turbulence.
    state.icing = clamp(state.icing + 0.18, 0, 1);
  }
}
