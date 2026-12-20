// flightModel — the one core loop's physics: throttle, pitch, roll, stall, icing drag,
// ground effect, touchdown. Everything else (weather, damage, fuel) feeds numbers in here.
export function makeAircraftState(spec, upgrades) {
  const tankBonus = 1 + 0.18 * (upgrades.tank || 0);
  return {
    x: 0, z: -420, alt: 0, heading: 0, pitch: 0, roll: 0,
    speed: 0, vspeed: 0, throttle: 0, onGround: true, gearDown: true, flaps: 0,
    fuel: spec.fuel * tankBonus, fuelMax: spec.fuel * tankBonus,
    icing: 0, stallWarn: false, airborneTime: 0, distance: 0,
  };
}

// controls: {pitch:-1..1, roll:-1..1, throttleDelta, brake}
export function stepFlight(s, spec, upgrades, controls, weather, dt) {
  const engineBonus = 1 + 0.07 * (upgrades.engine || 0);
  const maxSpeed = spec.cruise * engineBonus * (1 - 0.22 * s.icing);
  const stallSpeed = spec.stall * (1 + 0.55 * s.icing) * (1 - 0.12 * s.flaps);

  s.throttle = clamp(s.throttle + controls.throttleDelta * dt * 0.55, 0, 1);
  const power = s.fuel > 0 ? s.throttle : 0;

  // Pitch and roll ease toward the stick; a stalled wing stops listening.
  const authority = s.speed > stallSpeed * 0.8 ? 1 : Math.max(0.15, s.speed / stallSpeed);
  s.pitch += ((controls.pitch * 0.42 * authority) - s.pitch) * Math.min(1, dt * 2.6);
  s.roll += ((controls.roll * 0.85 * authority) - s.roll) * Math.min(1, dt * 2.2);
  if (!s.onGround) s.heading = wrapAngle(s.heading + Math.sin(s.roll) * 0.55 * spec.agility * dt * (46 / Math.max(28, s.speed)));
  else s.heading = wrapAngle(s.heading + controls.roll * 0.25 * dt * Math.min(1, s.speed / 18));

  // Energy: engine pushes, drag and climbing take it back.
  const thrust = power * 15.5 * engineBonus * (1 - 0.3 * s.icing);
  const drag = 0.0016 * s.speed * s.speed + 1.4 * s.flaps + (s.gearDown ? 0.5 : 0) + 2.2 * s.icing;
  const climbCost = Math.sin(s.pitch) * 9.8;
  s.speed = Math.max(0, s.speed + (thrust - drag - climbCost) * dt);
  if (s.onGround && controls.brake) s.speed = Math.max(0, s.speed - 9 * dt);
  if (s.onGround) s.speed = Math.max(0, s.speed - 0.7 * dt); // ski friction on snow

  s.stallWarn = !s.onGround && s.speed < stallSpeed * 1.12;
  const stalled = !s.onGround && s.speed < stallSpeed;

  // Vertical: pitch aims the nose; lift decides whether the sky agrees.
  let targetV = Math.sin(s.pitch) * s.speed * 0.62;
  if (stalled) targetV = -7 - (stallSpeed - s.speed) * 0.5;
  if (!s.onGround && s.alt < 14 && s.vspeed < 0) targetV *= 0.72; // ground effect cushion
  const climbCap = spec.climb * engineBonus * (0.35 + power);
  targetV = clamp(targetV, -26, climbCap);
  s.vspeed += (targetV - s.vspeed) * Math.min(1, dt * 1.8);

  // Wind pushes the airframe; turbulence shakes it.
  const turb = weather.turbulence * (s.onGround ? 0.15 : 1);
  const shake = Math.sin(performance.now() * 0.011) * turb + Math.sin(performance.now() * 0.023) * turb * 0.6;

  const vx = Math.sin(s.heading) * s.speed + weather.windX;
  const vz = Math.cos(s.heading) * s.speed + weather.windZ;
  s.x += vx * dt; s.z += vz * dt;
  s.distance += s.speed * dt;
  s.alt += (s.vspeed + shake * 0.35) * dt;
  s.shake = shake;

  if (s.onGround) {
    s.alt = 0; s.vspeed = Math.max(0, s.vspeed);
    if (s.speed > stallSpeed * 1.04 && s.pitch > 0.1) { s.onGround = false; s.alt = 0.6; }
  } else {
    s.airborneTime += dt;
    if (s.alt <= 0) { s.alt = 0; return { touchedDown: true, sink: -s.vspeed, speed: s.speed }; }
  }
  return { touchedDown: false, stallSpeed, maxSpeed };
}

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));
export const angleDiff = (a, b) => wrapAngle(a - b);
export const knots = ms => Math.round(ms * 1.94384);
export const feet = m => Math.round(m * 3.28084);
export const headingDeg = rad => Math.round(((rad * 180 / Math.PI) % 360 + 360) % 360);
