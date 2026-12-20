// landingGrader — touchdown judged on sink, centreline, alignment, speed and flare.
// The grade is the score; the breakdown is the lesson.
import { clamp } from './flightModel.js';

export function gradeLanding({ sink, lateral, alignmentDeg, speed, stallSpeed, flaps }) {
  const sinkScore = clamp(100 - Math.max(0, sink - 0.7) * 26, 0, 100);
  const lineScore = clamp(100 - Math.abs(lateral) * 3.4, 0, 100);
  const alignScore = clamp(100 - Math.abs(alignmentDeg) * 7, 0, 100);
  const speedScore = clamp(100 - Math.abs(speed - stallSpeed * 1.18) * 4.5, 0, 100);
  const flareScore = flaps > 0 ? 100 : 55;
  const total = Math.round(sinkScore * 0.34 + lineScore * 0.24 + alignScore * 0.18 + speedScore * 0.16 + flareScore * 0.08);
  const grade = total >= 90 ? 'S' : total >= 78 ? 'A' : total >= 62 ? 'B' : total >= 45 ? 'C' : 'D';
  const verdict = {
    S: 'Greased. The passengers applauded with their mittens.',
    A: 'A proper Arctic arrival. Tower logged it without comment, which is praise.',
    B: 'Firm, honest, home. The skis filed a mild complaint.',
    C: 'Arrived, technically. The ledger records a bounce and a wince.',
    D: 'The ice caught you more than you landed on it.',
  }[grade];
  return { total, grade, verdict, parts: [
    ['Sink rate', `${sink.toFixed(1)} m/s`, sinkScore],
    ['Centreline', `${Math.abs(lateral).toFixed(0)} m ${lateral >= 0 ? 'right' : 'left'}`, lineScore],
    ['Alignment', `${Math.abs(alignmentDeg).toFixed(0)}° off strip heading`, alignScore],
    ['Touchdown speed', `${Math.round(speed * 1.94)} kt`, speedScore],
    ['Flare & flaps', flaps > 0 ? 'flaps set' : 'no flaps', flareScore],
  ]};
}
