// fuelSystem — burn by throttle, reserve warnings, and the silence when the tanks run dry.
export function stepFuel(state, spec, dt) {
  const burn = (0.55 + state.throttle * state.throttle * 2.6) * spec.burn;
  const before = state.fuel;
  state.fuel = Math.max(0, state.fuel - burn * dt);
  return {
    pct: state.fuel / state.fuelMax,
    reserve: state.fuel / state.fuelMax < 0.22,
    justRanDry: before > 0 && state.fuel === 0,
  };
}
export const fuelPct = s => Math.round(100 * s.fuel / s.fuelMax);
