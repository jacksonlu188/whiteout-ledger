// navigationSystem — beacon chain, bearing/distance to the active objective, route progress.
import { angleDiff } from './flightModel.js';

// The route is a chain of points from the home strip to the destination strip,
// bowed sideways so the flight crosses bay, ridge and shoreline — not a straight ruler line.
export function buildRoute(mission, seed) {
  const destAngle = -0.5 + (seed % 5) * 0.24;
  const dest = { x: Math.sin(destAngle) * mission.dist, z: Math.cos(destAngle) * mission.dist };
  const bow = (seed % 2 === 0 ? 1 : -1) * mission.dist * 0.16;
  const mid = { x: dest.x / 2 + Math.cos(destAngle) * bow, z: dest.z / 2 - Math.sin(destAngle) * bow };
  const gate1 = lerp({ x: 0, z: 0 }, mid, 0.55);
  const gate2 = lerp(mid, dest, 0.45);
  const points = mission.stages.map(([kind, label], i) => {
    const base = [gate1, gate2, dest][i];
    return {
      kind, label, x: base.x, z: base.z,
      alt: kind === 'gate' ? 150 + i * 55 : kind === 'drop' ? 0 : 0,
      radius: kind === 'gate' ? 95 : kind === 'drop' ? 150 : 60,
      done: false,
    };
  });
  return { dest, destAngle, points, total: mission.dist };
}
const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });

export function navTo(state, point) {
  const dx = point.x - state.x, dz = point.z - state.z;
  const dist = Math.hypot(dx, dz);
  const bearing = Math.atan2(dx, dz);
  return { dist, bearing, offBy: angleDiff(bearing, state.heading) };
}
