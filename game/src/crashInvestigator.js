// crashInvestigator — the WHAT HAPPENED report. Reads the telemetry log the flight recorded
// and explains the chain: what happened, which step went wrong, what to do next time.
import { PART_LABEL, worstPart } from './damageModel.js';

export function investigate(report) {
  const lines = [];
  const { outcome, log, damage, icing, fuelPct, stormLeft } = report;
  if (outcome === 'crash') {
    lines.push(['FINDING', report.cause || 'The aircraft met terrain it could not outclimb.']);
  } else if (outcome === 'storm') {
    lines.push(['FINDING', 'The storm sealed the strip before touchdown. The ledger waits for spring.']);
  } else {
    lines.push(['FINDING', 'Flight completed. The ledger balances; the kettle is on.']);
  }
  const key = log.filter(e => e.major).slice(-5);
  for (const e of key) lines.push([e.t, e.text]);
  if (icing > 0.45) lines.push(['ICE', `Wing icing peaked near ${Math.round(icing * 100)}%. Stall speed rose with it — that is the quiet killer up here.`]);
  if (fuelPct < 10) lines.push(['FUEL', `Tanks at ${Math.round(fuelPct)}% on arrival. The reserve is not decoration.`]);
  if (damage.total > 8) lines.push(['AIRFRAME', `Worst damage: ${PART_LABEL[worstPart(damage)]} at ${Math.round(damage[worstPart(damage)])}%. The mechanics have been notified and are sighing.`]);
  if (stormLeft < 30 && outcome === 'landed') lines.push(['CLOCK', 'You beat the storm by under half a minute. Dramatic. Do not make it a habit.']);
  lines.push(['NEXT TIME', advice(report)]);
  return lines;
}

function advice(r) {
  if (r.cause && r.cause.includes('stall')) return 'Keep speed above the stall with ice on the wing: nose down first, pride later. De-ice boots earn their keep.';
  if (r.cause && r.cause.includes('fuel')) return 'Rerouting burns fuel and clock. Budget both before choosing the long way round.';
  if (r.cause && r.cause.includes('terrain')) return 'The ridge does not move. Climb early, thread the beacon, then descend.';
  if (r.outcome === 'storm') return 'Press through when the clock is short; reroute when the wing is already icing. That arithmetic is the whole job.';
  if (r.grade === 'S' || r.grade === 'A') return 'Same again, in worse weather. The ledger has nine routes and all of them are dark.';
  return 'Flaps for the flare, eyes on the edge lights, small corrections early instead of big ones late.';
}
