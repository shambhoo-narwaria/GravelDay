export const takeover = { maxSpeed: 8, eject: 0.34, board: 0.59, bail: 5 };
export function stage(clock: number, occupied: boolean) {
  if (occupied && clock < takeover.eject) return "approach";
  if (clock < takeover.board) return occupied ? "eject" : "approach";
  return clock < 0.91 ? "driver" : "passenger";
}
export function driverReaction(seed: number) {
  const n = Math.abs(seed) % 100;
  return n < 55 ? "flee" : n < 85 ? "confront" : "shocked";
}
