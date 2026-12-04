export class FrameRateCounter {
  private sampleStart: number | undefined;
  private frames = 0;

  public reset(): void {
    this.sampleStart = undefined;
    this.frames = 0;
  }

  public recordFrame(now: number): number | undefined {
    if (this.sampleStart === undefined) {
      this.sampleStart = now;
      return undefined;
    }
    this.frames++;
    const elapsed = now - this.sampleStart;
    if (elapsed < 1000) return undefined;
    const fps = Math.round(this.frames * 1000 / elapsed);
    this.sampleStart = now;
    this.frames = 0;
    return fps;
  }
}
