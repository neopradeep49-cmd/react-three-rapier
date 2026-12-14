// Shared shapes: bell profile and finger pusher motion.

/** Bell outline (radius, height) from the lip up to the crown, in units. */
export const BELL_PROFILE: [number, number][] = [
  [0.95, 0.0],
  [0.92, 0.08],
  [0.8, 0.22],
  [0.68, 0.45],
  [0.6, 0.75],
  [0.56, 1.05],
  [0.48, 1.25],
  [0.3, 1.38],
  [0.0, 1.42]
];
/** Bell lip sits this far below the pivot. */
export const BELL_DROP = 1.95;

/** Finger pusher: travel along its yaw (units) as a function of sim time. */
export function pusherTravel(t: number) {
  const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
  const push = 1.25;
  if (t < 0.4) return 0;
  if (t < 1.3) return push * smooth((t - 0.4) / 0.9);
  if (t < 2.2) return push * (1 - 0.8 * smooth((t - 1.3) / 0.9));
  return push * 0.2;
}
export const FINGER = { radius: 0.11, halfLength: 0.55, height: 0.82 };
