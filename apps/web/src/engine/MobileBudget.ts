// Measure raw animation callbacks before the game applies its FPS limiter.
// A slow phone can shed fill cost without changing physics or HUD resolution.
export class MobileBudget {
  private last = 0;
  private elapsed = 0;
  private frames = 0;
  private recovering = 0;
  scale = 1;
  reset() {
    this.frames = this.elapsed = this.recovering = this.last = 0;
    this.scale = 1;
  }
  sample(now: number, limit: number, playing: boolean) {
    const delta = now - this.last;
    this.last = now;
    if (!playing) {
      this.reset();
      return this.scale;
    }
    if (delta <= 0 || delta > 350) return this.scale;
    this.elapsed += delta;
    this.frames++;
    if (this.elapsed < 1600) return this.scale;
    const hz = (1000 * this.frames) / this.elapsed;
    const target = Math.min(60, limit);
    this.frames = this.elapsed = 0;
    if (hz < target * 0.8) {
      this.scale = this.scale === 1 ? 0.85 : 0.72;
      this.recovering = 0;
    } else if (hz >= target * 0.97) {
      if (++this.recovering >= 3) {
        this.scale = this.scale === 0.72 ? 0.85 : 1;
        this.recovering = 0;
      }
    } else this.recovering = 0;
    return this.scale;
  }
}
