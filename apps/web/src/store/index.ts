import { language } from "../i18n";
import { create } from "zustand";
import type { Profile } from "@gravelday/shared";
import type { GameEngine } from "../engine/GameEngine";
import { best, GhostManager } from "../engine/GhostManager";
export const ui = create(() => ({
  frame: 0,
  mode: "home",
  photo: false,
  modal: "",
  notice: "",
  offline: false,
  me: null as Profile | null,
  newBest: false,
  previousMs: undefined as number | undefined,
  hidden: false,
}));
export const modal = (modal = "") => {
  if (game) game.modalOpen = Boolean(modal);
  ui.setState({ modal });
};
let timer = 0;
export function toast(notice: string) {
  ui.setState({ notice });
  clearTimeout(timer);
  timer = window.setTimeout(() => ui.setState({ notice: "" }), 3600);
}
import { ClipRecorder } from "../engine/ClipRecorder";
import { online, onlineFinish, onlineStep, onlineDraw } from "../api/online";
import { submit, report } from "../api/client";
import { saveClip } from "../storage/clips";
export let recorder: ClipRecorder;
export let game: GameEngine, ghost: GhostManager;
export function bind(g: GameEngine) {
  game = g;
  language(g.settings.language);
  recorder = new ClipRecorder(g, toast);
  g.afterDraw = () => recorder.draw();
  g.beforeDraw = () => {
    ghost.model?.applyLights(
      g.mood.state.beams,
      g.mood.state.lamps,
      g.settings.graphics,
    );
    onlineDraw();
  };
  ghost = new GhostManager(g);
  g.update = () =>
    ui.setState((s) => ({
      frame: s.frame + 1,
      mode: g.mode,
      photo: Boolean(g.photo),
    }));
  g.keyHook = (k) => {
    if (online.getState().racing && ["KeyR", "Escape", "KeyP"].includes(k))
      return true;
    if (k === "KeyH" && g.replay) {
      ui.setState((s) => ({ hidden: !s.hidden }));
      return true;
    }
    if (ui.getState().modal) {
      if (k === "Escape") modal();
      return true;
    }
    return false;
  };
  g.onStart = () => {
    ghost.reset();
    ui.setState({
      newBest: false,
      hidden: false,
      previousMs: g.custom ? undefined : best(g.track.date)?.claimedTimeMs,
    });
  };
  g.afterStep = onlineStep;
  g.afterSeek = () => ghost.seek();
  g.finish = (r) => {
    if (g.custom) return;
    if (!g.tuning && ui.getState().me) void submit(r).catch(report);
    void saveClip(r, g.track.name, g.tuning ? g.history : undefined).catch(() =>
      toast("Could not save clip"),
    );
    if (ghost.model) ghost.model.root.visible = false;
    try {
      if (!g.tuning && ghost.save(r)) ui.setState({ newBest: true });
    } catch {
      toast("Device storage full. Best time could not be saved.");
    }
    g.audio.reward(ui.getState().newBest ? "pb" : "finish");
    onlineFinish(r);
  };
}
export function settings(change: Partial<GameEngine["settings"]>) {
  Object.assign(game.settings, change);
  if (change.steering) game.input.listenForTilt(change.steering === "tilt");
  if (change.language) language(change.language);
  if (change.voiceRadio === false || change.muted === true)
    game.audio.stopRadio();
  localStorage.setItem("gd.settings", JSON.stringify(game.settings));
  if (change.graphics) game.resize();
  game.update();
}
