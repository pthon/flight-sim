export class FighterHud {
  private ctx: CanvasRenderingContext2D;

  constructor(private canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas context unavailable");
    this.ctx = ctx;
    this.resize();
    window.addEventListener("resize", () => this.resize());
  }

  private resize(): void {
    const dpr = Math.min(window.devicePixelRatio, 2);
    this.canvas.width = window.innerWidth * dpr;
    this.canvas.height = window.innerHeight * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public draw(snap: Float64Array, stalled: boolean, now: number): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const mobileLandscape = w > h && window.matchMedia("(pointer: coarse)").matches;
    const leftHudCy = cy - (mobileLandscape ? Math.min(72, h * 0.2) : 0);
    const rightHudCy = cy - (mobileLandscape ? Math.min(120, h * 0.3) : 0);
    const ctx = this.ctx;

    const y = snap[1];
    const vy = snap[4];
    const speed = snap[10];
    const mach = snap[11];
    const aoaDeg = snap[12];
    const gLoad = snap[13];
    const throttleEff = snap[15];
    const afterburner = snap[16] > 0.5;
    const maxMach = snap[17];

    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = "#34d399";
    ctx.fillStyle = "#34d399";
    ctx.lineWidth = 1.5;
    ctx.font = "12px ui-monospace, SFMono-Regular, Menlo, monospace";

    ctx.beginPath();
    ctx.moveTo(cx - 16, cy);
    ctx.lineTo(cx - 5, cy);
    ctx.moveTo(cx + 5, cy);
    ctx.lineTo(cx + 16, cy);
    ctx.moveTo(cx, cy - 10);
    ctx.lineTo(cx, cy - 4);
    ctx.stroke();

    const knots = speed * 1.94384;
    ctx.strokeRect(24, leftHudCy - 45, 124, 90);
    ctx.fillText(`SPD ${knots.toFixed(0).padStart(4, " ")} KT`, 32, leftHudCy - 22);
    ctx.fillText(`MCH ${mach.toFixed(2)}`, 32, leftHudCy - 2);
    ctx.fillText(`THR ${(throttleEff * 100).toFixed(0)}%${afterburner ? " AB" : ""}`, 32, leftHudCy + 18);
    ctx.fillText(`G   ${gLoad.toFixed(1)}`, 32, leftHudCy + 36);

    const altFt = y * 3.28084;
    const vsFpm = vy * 196.85;
    ctx.strokeRect(w - 148, rightHudCy - 45, 124, 90);
    ctx.fillText(`ALT ${altFt.toFixed(0).padStart(5, " ")} FT`, w - 140, rightHudCy - 22);
    ctx.fillText(`V/S ${vsFpm >= 0 ? "+" : ""}${vsFpm.toFixed(0)}`, w - 140, rightHudCy - 2);
    ctx.fillText(`AOA ${aoaDeg.toFixed(1)}°`, w - 140, rightHudCy + 18);
    ctx.fillText(`MAX M${maxMach.toFixed(2)}`, w - 140, rightHudCy + 36);

    if (stalled && Math.floor(now / 500) % 2 === 0) {
      ctx.fillStyle = "#ff3030";
      ctx.font = "bold 20px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "center";
      ctx.fillText("STALL", cx, cy - 80);
      ctx.textAlign = "start";
    }
  }
}
