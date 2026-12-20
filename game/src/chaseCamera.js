// chaseCamera — a camera that follows without fighting the pilot: lagged heading, soft roll,
// speed-based pullback. Cockpit view pins the camera to the nose instead.
import { angleDiff } from './flightModel.js';

export class ChaseCamera {
  constructor() { this.heading = 0; this.roll = 0; this.pitch = 0; this.view = 'chase'; }
  update(state, dt) {
    const lag = 1 - Math.exp(-dt * 2.4);
    this.heading += angleDiff(state.heading, this.heading) * lag;
    this.roll += (state.roll * 0.55 - this.roll) * Math.min(1, dt * 2.0);
    this.pitch += (state.pitch - this.pitch) * Math.min(1, dt * 2.2);
  }
  // Project a world point to screen. Returns null behind the camera.
  projector(state, W, H) {
    const cockpit = this.view === 'cockpit';
    const back = cockpit ? 0 : 34 + state.speed * 0.22;
    const up = cockpit ? 3.2 : 10.5;
    const camX = state.x - Math.sin(this.heading) * back;
    const camZ = state.z - Math.cos(this.heading) * back;
    const camY = state.alt + up;
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const rx = fz, rz = -fx; // right vector
    const focal = H * 0.92;
    const horizon = H * 0.44 + this.pitch * H * 0.55;
    const cosR = Math.cos(-this.roll), sinR = Math.sin(-this.roll);
    return (x, y, z) => {
      const dx = x - camX, dz = z - camZ;
      const depth = dx * fx + dz * fz;
      if (depth < 4) return null;
      const side = dx * rx + dz * rz;
      let sx = W / 2 + (side / depth) * focal;
      let sy = horizon - ((y - camY) / depth) * focal;
      const ox = sx - W / 2, oy = sy - H / 2;
      sx = W / 2 + ox * cosR - oy * sinR;
      sy = H / 2 + ox * sinR + oy * cosR;
      return { x: sx, y: sy, depth, scale: focal / depth };
    };
  }
}
