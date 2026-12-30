import { lapTime } from "@gravelday/shared";
import type { GameEngine } from "./GameEngine";
export class ClipRecorder {
  recorder?: MediaRecorder;
  canvas = document.createElement("canvas");
  start = 0;
  constructor(
    public g: GameEngine,
    public notify: (s: string) => void,
  ) {}
  get active() {
    return this.recorder?.state === "recording";
  }
  record(vertical: boolean, scale: number, sound: boolean) {
    if (this.active) {
      this.stop();
      return;
    }
    if (!window.MediaRecorder || !this.canvas.captureStream) {
      this.notify("Recording unavailable in this browser");
      return;
    }
    if (scale === 2 && this.g.renderer.gl.capabilities.maxTextureSize < 3840) {
      scale = 1;
      this.notify("4K unavailable • using 1080p");
    }
    const c = this.canvas;
    c.width = (vertical ? 1080 : 1920) * scale;
    c.height = (vertical ? 1920 : 1080) * scale;
    this.g.audio.unlock();
    const stream = c.captureStream(30),
      track = this.g.audio.stream?.stream.getAudioTracks()[0];
    if (sound && track) stream.addTrack(track.clone());
    try {
      const mimeType = [
        "video/mp4;codecs=avc1.42E01E",
        "video/webm;codecs=vp9,opus",
        "video/webm;codecs=vp8",
        "video/mp4",
      ].find((t) => MediaRecorder.isTypeSupported(t));
      const rec = (this.recorder = new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond: scale * 12000000,
      }));
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      rec.onerror = () =>
        this.notify("Video encoder failed. Try 1080p or another browser.");
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (!chunks.length) return;
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob(chunks, { type: rec.mimeType }));
        a.download =
          "GRAVELDAY-" +
          Date.now() +
          (rec.mimeType.includes("mp4") ? ".mp4" : ".webm");
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      };
      rec.start(500);
      this.start = performance.now();
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      if (scale === 2) {
        this.notify("4K unavailable • using 1080p");
        this.record(vertical, 1, sound);
      } else this.notify("No supported video encoder");
    }
  }
  draw() {
    if (!this.active) return;
    const c = this.canvas,
      g = this.g,
      src = g.canvas,
      ctx = c.getContext("2d")!,
      w = c.width,
      h = c.height;
    const scale = Math.max(w / src.width, h / src.height);
    ctx.drawImage(
      src,
      (w - src.width * scale) / 2,
      (h - src.height * scale) / 2,
      src.width * scale,
      src.height * scale,
    );
    const f = Math.min(w, h) / 29;
    ctx.fillStyle = "#14141bec";
    ctx.fillRect(w * 0.06, h * 0.06, w * 0.88, 2 * f);
    ctx.font = "italic 900 " + f + "px sans-serif";
    ctx.fillStyle = "#fff7ef";
    ctx.textAlign = "center";
    ctx.fillText(
      "GRAVELDAY.IO  ·  " +
        lapTime(g.sim.lapTimeMs) +
        "  ·  " +
        g.track.name.toUpperCase(),
      w / 2,
      h * 0.06 + 1.34 * f,
      w * 0.83,
    );
    if (g.sim.finished) this.stop();
  }
  stop() {
    if (this.active) this.recorder?.stop();
  }
}
