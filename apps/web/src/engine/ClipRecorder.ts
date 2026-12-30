import { lapTime } from "@gravelday/shared";
import type { GameEngine } from "./GameEngine";
export class ClipRecorder {
  recorder?: MediaRecorder;
  pending?: File;
  download(file = this.pending) {
    if (!file) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    this.pending = undefined;
  }
  async share() {
    const file = this.pending;
    if (!file) return;
    try {
      await navigator.share({ files: [file], title: "GRAVELDAY.IO" });
      this.pending = undefined;
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError"))
        this.download(file);
    }
  }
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
        "video/mp4",
        "video/webm;codecs=vp9,opus",
        "video/webm;codecs=vp8",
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
        const type = (rec.mimeType || chunks[0].type).split(";")[0];
        const file = new File(
          chunks,
          "GRAVELDAY-" +
            Date.now() +
            (type === "video/mp4" ? ".mp4" : ".webm"),
          { type },
        );
        // onstop has no reliable transient user activation. Offer a fresh tap.
        try {
          if (
            this.g.mode === "replay" &&
            typeof navigator.share === "function" &&
            navigator.canShare?.({ files: [file] })
          ) {
            this.pending = file;
            this.g.update();
            return;
          }
        } catch {
          /* Fall back if the platform disallows file sharing. */
        }
        this.download(file);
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
