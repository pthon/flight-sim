import type { CombatFrame } from "./combat";

export interface ResupplyHudData {
  fuelPercent: number;
  hasLowConsumable: boolean;
  siteName: string;
  maxSpeedKt: number;
  minHeightAglM: number;
  maxHeightAglM: number;
  radiusM: number;
}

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

  public draw(
    snap: Float64Array,
    stalled: boolean,
    now: number,
    combat?: CombatFrame,
    resupply?: ResupplyHudData
  ): void {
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
    ctx.strokeRect(24, leftHudCy - 55, 124, 110);
    ctx.fillText(`SPD ${knots.toFixed(0).padStart(4, " ")} KT`, 32, leftHudCy - 22);
    ctx.fillText(`MCH ${mach.toFixed(2)}`, 32, leftHudCy - 2);
    ctx.fillText(`THR ${(throttleEff * 100).toFixed(0)}%${afterburner ? " AB" : ""}`, 32, leftHudCy + 18);
    ctx.fillText(`G   ${gLoad.toFixed(1)}`, 32, leftHudCy + 36);
    if (resupply) {
      ctx.fillText(`FUEL ${resupply.fuelPercent.toFixed(0)}%`, 32, leftHudCy + 53);
    }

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

    if (combat) {
      this.drawCombat(snap, combat, now, w, h);
    }
    if (resupply?.hasLowConsumable) {
      this.drawResupplyGuidance(resupply, w);
    }
  }

  private drawResupplyGuidance(resupply: ResupplyHudData, width: number): void {
    const ctx = this.ctx;
    const y = 96;
    const bannerWidth = Math.min(540, width - 24);
    const bannerHeight = 60;
    ctx.fillStyle = "rgba(10, 20, 32, 0.94)";
    ctx.strokeStyle = "#fbbf24";
    ctx.fillRect((width - bannerWidth) / 2, y, bannerWidth, bannerHeight);
    ctx.strokeRect((width - bannerWidth) / 2, y, bannerWidth, bannerHeight);
    ctx.fillStyle = "#fde047";
    ctx.font = "bold 10px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "center";
    ctx.fillText(
      `LOW STORES - RESUPPLY VIA SLOW PASS OVER ${resupply.siteName.toUpperCase()}`,
      width / 2,
      y + 16
    );
    ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText(
      `SPD <= ${resupply.maxSpeedKt.toFixed(0)} KT | AGL ${resupply.minHeightAglM}-${resupply.maxHeightAglM} M`,
      width / 2,
      y + 35
    );
    ctx.fillText(
      `RANGE <= ${resupply.radiusM} M FROM START`,
      width / 2,
      y + 52
    );
    ctx.textAlign = "start";
  }

  private drawCombat(
    snap: Float64Array,
    combat: CombatFrame,
    now: number,
    width: number,
    height: number
  ): void {
    const ctx = this.ctx;
    const radius = Math.min(64, Math.max(46, width * 0.075));
    const cx = width - radius - 24;
    const cy = radius + 24;
    const rangeM = 15_000;
    const qw = snap[6];
    const qx = snap[7];
    const qy = snap[8];
    const qz = snap[9];
    const rightX = 1 - 2 * (qy * qy + qz * qz);
    const rightZ = 2 * (qx * qz - qw * qy);
    const forwardX = -2 * (qx * qz + qw * qy);
    const forwardY = -2 * (qy * qz - qw * qx);
    const forwardZ = -(1 - 2 * (qx * qx + qy * qy));

    ctx.fillStyle = "rgba(5, 15, 24, 0.86)";
    ctx.strokeStyle = "rgba(52, 211, 153, 0.75)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "rgba(52, 211, 153, 0.32)";
    for (const fraction of [1 / 3, 2 / 3]) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius * fraction, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx, cy - radius);
    ctx.lineTo(cx, cy + radius);
    ctx.moveTo(cx - radius, cy);
    ctx.lineTo(cx + radius, cy);
    ctx.stroke();

    ctx.fillStyle = "#6ee7b7";
    ctx.beginPath();
    ctx.moveTo(cx, cy - 7);
    ctx.lineTo(cx - 5, cy + 5);
    ctx.lineTo(cx + 5, cy + 5);
    ctx.closePath();
    ctx.fill();

    for (const enemy of combat.enemies) {
      const dx = enemy.x - snap[0];
      const dy = enemy.y - snap[1];
      const dz = enemy.z - snap[2];
      const x = cx + (dx * rightX + dz * rightZ) / rangeM * radius;
      const y = cy - (dx * forwardX + dy * forwardY + dz * forwardZ) / rangeM * radius;
      const distance = Math.hypot(x - cx, y - cy);
      if (distance > radius - 4) continue;
      ctx.fillStyle = "#fb5b55";
      ctx.beginPath();
      ctx.moveTo(x, y - 4);
      ctx.lineTo(x + 4, y);
      ctx.lineTo(x, y + 4);
      ctx.lineTo(x - 4, y);
      ctx.closePath();
      ctx.fill();
      if (enemy.id === combat.lockedTargetId) {
        ctx.strokeStyle = combat.lockProgress >= 1 ? "#fde047" : "#fbbf24";
        ctx.beginPath();
        ctx.arc(x, y, 7 + Math.sin(now / 120) * 1.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    if (combat.incomingBearingRad !== null && combat.nearestThreatDistM !== null) {
      const x = cx + Math.sin(combat.incomingBearingRad) * (radius - 2);
      const y = cy - Math.cos(combat.incomingBearingRad) * (radius - 2);
      ctx.fillStyle = Math.floor(now / 180) % 2 === 0 ? "#fb5b35" : "#fbbf24";
      ctx.beginPath();
      ctx.moveTo(x, y - 6);
      ctx.lineTo(x + 5, y + 5);
      ctx.lineTo(x - 5, y + 5);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "rgba(56, 10, 8, 0.94)";
      ctx.strokeStyle = "#fb5b35";
      ctx.fillRect(width / 2 - 112, 16, 224, 31);
      ctx.strokeRect(width / 2 - 112, 16, 224, 31);
      ctx.fillStyle = "#ff735e";
      ctx.font = "bold 15px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "center";
      ctx.fillText(`MISSILE INCOMING  ${combat.nearestThreatDistM.toFixed(0)}m`, width / 2, 37);
      ctx.textAlign = "start";
    }

    if (combat.lockedTargetId) {
      const locked = combat.lockProgress >= 1;
      ctx.fillStyle = locked ? "#fde047" : "#6ee7b7";
      ctx.font = "bold 13px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "center";
      ctx.fillText(
        locked ? "MISSILE LOCKED - PRESS F" : `ACQUIRING LOCK ${Math.round(combat.lockProgress * 100)}%`,
        width / 2,
        67
      );
      ctx.fillStyle = "rgba(10, 20, 32, 0.9)";
      ctx.fillRect(width / 2 - 86, 74, 172, 5);
      ctx.fillStyle = locked ? "#fde047" : "#34d399";
      ctx.fillRect(width / 2 - 86, 74, 172 * combat.lockProgress, 5);
      ctx.textAlign = "start";
    }

    if (combat.hitConfirmedRemainingSec > 0) {
      const pulse = (Math.sin(now / 70) + 1) / 2;
      const bannerWidth = 224 + pulse * 24;
      ctx.fillStyle = "rgba(35, 28, 4, 0.9)";
      ctx.strokeStyle = pulse > 0.5 ? "#fde047" : "#fbbf24";
      ctx.lineWidth = 2;
      ctx.fillRect(width / 2 - bannerWidth / 2, height / 2 + 88, bannerWidth, 46);
      ctx.strokeRect(width / 2 - bannerWidth / 2, height / 2 + 88, bannerWidth, 46);
      ctx.fillStyle = "#fde047";
      ctx.font = "bold 18px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "center";
      ctx.fillText("HIT CONFIRMED", width / 2, height / 2 + 117);
      ctx.textAlign = "start";
    }

    ctx.fillStyle = "#a7f3d0";
    ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "center";
    ctx.fillText("RADAR 15 KM", cx, cy + radius + 13);
    ctx.fillText(
      `${combat.lockedTargetId ? `LOCK ${Math.round(combat.lockProgress * 100)}%` : "NO LOCK"}  MSL ${combat.ammo}  FLR ${combat.flares}  HULL ${combat.playerHealth}  KILLS ${combat.score}`,
      width / 2,
      height - 20
    );
    ctx.textAlign = "start";
  }
}
