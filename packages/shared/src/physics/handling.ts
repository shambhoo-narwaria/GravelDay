import { clamp, mix } from "../prng";
import { FIXED_DT } from "../constants";

// All times in seconds, angles in radians unless marked. These constants are
// shared by the browser and replay verifier. Runtime settings live in vehicleSpecs.
export const handling = {
  steering: {
    // Seconds from centre to lock, before the soft stop. Faster on corrections.
    city: 0.145,
    highway: 0.19,
    center: 0.095,
    reversal: 0.062,
    counter: 0.085,
    centerSoftness: 0.18,
    highwaySoftness: 0.32,
    assistStartDeg: 4,
    assistFullDeg: 15,
    driftLimitDeg: 27,
    highwayDriftLimitDeg: 17,
  },
  tires: {
    peakGrip: 1.52,
    lateralStiffness: 11.4,
    wetStiffness: 0.89,
    loadSensitivity: 0.12,
    tcsStart: 0.9,
    absStart: 0.86,
    handbrakeForce: 0.177,
    handbrakeApply: 0.05,
    handbrakeRelease: 0.11,
    frontBite: 1.14,
    trailBite: 0.14,
    cornerScrub: 0.39,
    scrubStartDeg: 6.5,
    scrubPeakDeg: 10,
    squealDeg: 12,
    throttleApply: 0.08,
    brakeApply: 0.085,
    brakeRelease: 0.05,
  },
  suspension: {
    // Natural frequencies (rad/s), damping ratio, radians of travel per m/s².
    wheel: 28,
    pitch: 19,
    roll: 18,
    damping: 0.92,
    pitchGain: 0.0045,
    rollGain: 0.0058,
    antiRoll: 0.22,
    frontRollBias: 0.04,
    loadResponse: 0.105,
  },
  shifts: {
    cruiseRpm: 4200,
    powerRpm: 6900,
    downRpm: 1900,
    kickdownRpm: 3400,
    bufferRpm: 500,
    hold: 0.36,
    liftDecay: 0.55,
    upTime: 0.09,
    downTime: 0.065,
    torqueFloor: 0.09,
  },
} as const;

export const substep = FIXED_DT / 2;
const rad = Math.PI / 180;
export const approach = (a: number, b: number, seconds: number) =>
  a + clamp(b - a, -substep / seconds, substep / seconds);

export function steerRack(
  previous: number,
  request: number,
  slip: number,
  highway: number,
) {
  const t = handling.steering;
  const crossing = previous * request < 0;
  const counter = request * slip > 0 && Math.abs(slip) > t.assistStartDeg * rad;
  const rate = crossing
    ? t.reversal
    : !request
      ? t.center
      : counter
        ? t.counter
        : mix(t.city, t.highway, highway);
  // Bound large steps, with a short ease-out for small movements and release.
  const delta = request - previous;
  if (Math.abs(delta) < 0.0005) return request;
  const limit = substep / rate;
  return previous + clamp(delta * 0.39, -limit, limit);
}

// Follow the direction of travel when the rear breaks away. Limit the rate
// at which the body can rotate farther OUT of line, leaving recovery free.
export function catchSlide(
  yawRate: number,
  slip: number,
  forward: number,
  lateralAcc: number,
  highway: number,
  pro: boolean,
  easy: boolean,
) {
  if (forward < 5) return yawRate;
  const t = handling.steering;
  const limit =
    rad *
    (mix(t.driftLimitDeg, t.highwayDriftLimitDeg, highway) +
      (pro ? 11 : easy ? -5 : 0));
  const rotation = lateralAcc / forward;
  const bounded = clamp(
    yawRate,
    rotation + (slip - limit) * 5,
    rotation + (slip + limit) * 5,
  );
  return mix(yawRate, bounded, clamp((forward - 5) / 5, 0, 1));
}

// Smoothly saturate longitudinal force over the last part of available grip.
// Pass through small demands exactly to keep coasting and top speed unchanged.
export function softLimit(force: number, limit: number, onset: number) {
  const extra = force - onset * limit;
  if (extra <= 0) return force;
  const span = (1 - onset) * limit;
  return onset * limit + (span * extra) / (span + extra);
}

// Peak at roughly 10 degrees. Preserve lateral authority as the rear slides.
export function gripCurve(slip: number) {
  const x = handling.tires.lateralStiffness * slip;
  return Math.sin(1.48 * Math.atan(x - 0.18 * (x - Math.atan(x))));
}

// Feedback is separate from the drift scoring threshold. A loaded front
// tyre can start scrubbing long before the body rotates into a drift.
export function axleScrub(lateral: number, left: number, right: number) {
  const t = handling.tires;
  const deg = Math.abs(lateral) / rad;
  const whisper =
    0.22 *
    clamp((deg - t.scrubStartDeg) / (t.scrubPeakDeg - t.scrubStartDeg), 0, 1);
  const slide = clamp(
    (deg - t.scrubPeakDeg) / (t.squealDeg - t.scrubPeakDeg),
    0,
    1,
  );
  const spin = (Math.max(Math.abs(left), Math.abs(right)) - 0.11) / 0.48;
  return Math.min(
    1,
    Math.max(whisper + 0.78 * slide * slide * (3 - 2 * slide), spin),
  );
}

export function spring(
  current: number,
  rate: number,
  target: number,
  w: number,
) {
  return (
    rate +
    substep *
      (w * w * (target - current) - 2 * handling.suspension.damping * w * rate)
  );
}
