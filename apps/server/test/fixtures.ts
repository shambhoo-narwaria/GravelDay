import {
  bot,
  capture,
  race,
  generate,
  type Input,
  type Platform,
} from "@gravelday/shared";
export function drive(platform: Platform = "desktop", skill = 0.83) {
  const s = race(generate()),
    frames: Input[] = [];
  while (!s.finished && s.tick < 7200) {
    const i = bot(s, skill);
    frames.push(i);
    s.step(i);
  }
  return capture(s, frames, 0, 1, platform);
}
export function profile(name: string) {
  return {
    email: name + "@example.org",
    username: name,
    password: "test-gravel-301",
    countryCode: "IN",
  };
}
