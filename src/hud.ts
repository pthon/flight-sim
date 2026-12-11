import { CARRIER_DEFENSE_LAUNCH_M, LRASM_LAUNCH_RANGE_M, RADAR_GIMBAL_HALF_ANGLE_DEG } from "./combat";
import type { CombatFrame } from "./combat";
import { landingAttitude, MAX_LANDING_BANK_DEG, MAX_LANDING_DESCENT_MPS, MAX_LANDING_PITCH_DEG } from "./crash";
import { CARRIER_CATAPULT_THROTTLE, THROTTLE_MIL_DETENT } from "./sim";
import type { CarrierPose } from "./world";

export interface ResupplyHudData {
  fuelPercent: number;
  hasLowConsumable: boolean;
  siteName: string;
  maxSpeedKt: number;
  minHeightAglM: number;
  maxHeightAglM: number;
  radiusM: number;
}

export interface MissionHudMessage {
  text: string;
  type: "briefing" | "update" | "complete";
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
    resupply?: ResupplyHudData,
    hasAfterburner = false,
    missionMessage?: MissionHudMessage,
    carrierCatapultReady = false,
    gunAimPoint?: { x: number; y: number } | null,
    gunLeadPoint?: { x: number; y: number } | null,
    carrierPosition?: { x: number; y: number; z: number },
    carrierPose?: CarrierPose,
    carrierLandingStatus?: "arresting" | "missed"
  ): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const mobileLandscape = w > h && window.matchMedia("(pointer: coarse)").matches;
    const leftHudCy = cy - (mobileLandscape ? Math.min(72, h * 0.2) : 0);
    const rightHudCy = cy - (mobileLandscape ? Math.min(120, h * 0.3) : 0);
    const radarRadius = Math.min(64, Math.max(46, w * 0.075));
    const radarLeft = w - 2 * radarRadius - 24;
    const rightHudX = mobileLandscape ? radarLeft - 124 - 12 : w - 148;
    const ctx = this.ctx;

    const y = snap[1];
    const vy = snap[4];
    const speed = snap[10];
    const mach = snap[11];
    const aoaDeg = snap[12];
    const gLoad = snap[13];
    const maxMach = snap[16];

    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = "#34d399";
    ctx.fillStyle = "#34d399";
    ctx.lineWidth = 1.5;
    ctx.font = "12px ui-monospace, SFMono-Regular, Menlo, monospace";

    if (gunAimPoint !== null) {
      const aimX = gunAimPoint ? (gunAimPoint.x + 1) * cx : cx;
      const aimY = gunAimPoint ? (1 - gunAimPoint.y) * cy : cy;
      ctx.beginPath();
      ctx.moveTo(aimX - 16, aimY);
      ctx.lineTo(aimX - 5, aimY);
      ctx.moveTo(aimX + 5, aimY);
      ctx.lineTo(aimX + 16, aimY);
      ctx.moveTo(aimX, aimY - 10);
      ctx.lineTo(aimX, aimY - 4);
      ctx.stroke();
    }

    if (gunLeadPoint) {
      const leadX = (gunLeadPoint.x + 1) * cx;
      const leadY = (1 - gunLeadPoint.y) * cy;
      ctx.strokeStyle = "#fde047";
      ctx.fillStyle = "#fde047";
      ctx.beginPath();
      ctx.arc(leadX, leadY, 12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "center";
      ctx.fillText("GUN LEAD", leadX, leadY + 25);
      ctx.textAlign = "start";
      ctx.font = "12px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.strokeStyle = "#34d399";
      ctx.fillStyle = "#34d399";
    }

    const knots = speed * 1.94384;
    const leftHudTextY = leftHudCy - (resupply ? 28 : 18);
    ctx.strokeRect(24, leftHudCy - 55, 124, 110);
    ctx.textAlign = "center";
    ctx.fillText(`SPD ${knots.toFixed(0).padStart(4, " ")} KT`, 86, leftHudTextY);
    ctx.fillText(`MCH ${mach.toFixed(2)}`, 86, leftHudTextY + 20);
    ctx.fillText(`G   ${gLoad.toFixed(1)}`, 86, leftHudTextY + 40);
    if (resupply) {
      ctx.fillText(`FUEL ${resupply.fuelPercent.toFixed(0)}%`, 86, leftHudTextY + 60);
    }
    ctx.textAlign = "start";

    const altFt = y * 3.28084;
    const vsFpm = vy * 196.85;
    ctx.strokeRect(rightHudX, rightHudCy - 45, 124, 90);
    ctx.fillText(`ALT ${altFt.toFixed(0).padStart(5, " ")} FT`, rightHudX + 8, rightHudCy - 22);
    ctx.fillText(`V/S ${vsFpm >= 0 ? "+" : ""}${vsFpm.toFixed(0)}`, rightHudX + 8, rightHudCy - 2);
    ctx.fillText(`AOA ${aoaDeg.toFixed(1)}°`, rightHudX + 8, rightHudCy + 18);
    ctx.fillText(`MAX M${maxMach.toFixed(2)}`, rightHudX + 8, rightHudCy + 36);

    this.drawThrottle(snap[14], hasAfterburner, w, h);

    if (stalled && Math.floor(now / 500) % 2 === 0) {
      ctx.fillStyle = "#ff3030";
      ctx.font = "bold 20px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "center";
      ctx.fillText("STALL", cx, cy - 80);
      ctx.textAlign = "start";
    }

    const combatHudBottom = combat
      ? this.drawCombat(snap, combat, now, w, h, mobileLandscape, carrierPosition, carrierPose, carrierLandingStatus)
      : 0;
    if (resupply?.hasLowConsumable && !(combat?.carrierBattle?.enemy.health === 0 &&
        !combat.missionComplete && !combat.carrierBattle.failed)) {
      const guidanceY = mobileLandscape ? Math.max(160, combatHudBottom + 8) : 96;
      this.drawResupplyGuidance(resupply, w, guidanceY);
    }
    if (missionMessage) this.drawMissionMessage(missionMessage, w, h);
    if (carrierCatapultReady) this.drawCarrierCatapultStatus(w, h);
  }

  private drawCarrierCatapultStatus(width: number, height: number): void {
    const ctx = this.ctx;
    const message = `CATAPULT READY | THROTTLE >${Math.round(CARRIER_CATAPULT_THROTTLE * 100)}% TO LAUNCH`;
    const bannerWidth = Math.min(330, width - 24);
    const y = Math.max(120, height * 0.28);
    const fontSize = Math.min(10, (bannerWidth - 16) / (message.length * 0.62));
    ctx.fillStyle = "rgba(35, 28, 4, 0.9)";
    ctx.strokeStyle = "#fbbf24";
    ctx.lineWidth = 2;
    ctx.fillRect((width - bannerWidth) / 2, y - 17, bannerWidth, 26);
    ctx.strokeRect((width - bannerWidth) / 2, y - 17, bannerWidth, 26);
    ctx.fillStyle = "#fde047";
    ctx.font = `bold ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textAlign = "center";
    ctx.fillText(message, width / 2, y);
    ctx.textAlign = "start";
  }

  private drawMissionMessage(message: MissionHudMessage, width: number, height: number): void {
    const ctx = this.ctx;
    const isComplete = message.type === "complete";
    const bannerWidth = Math.min(620, width - 24);
    const fontSize = Math.max(
      7,
      Math.min(isComplete ? 26 : 16, (bannerWidth - 20) / (message.text.length * 0.62))
    );
    const bannerHeight = isComplete ? 58 : 42;
    const y = isComplete ? height * 0.38 : Math.max(8, height * 0.16);
    const x = (width - bannerWidth) / 2;
    const color = isComplete ? "#fde047" : "#6ee7b7";

    ctx.fillStyle = isComplete ? "rgba(35, 28, 4, 0.94)" : "rgba(5, 15, 24, 0.92)";
    ctx.strokeStyle = color;
    ctx.lineWidth = isComplete ? 2 : 1;
    ctx.fillRect(x, y, bannerWidth, bannerHeight);
    ctx.strokeRect(x, y, bannerWidth, bannerHeight);
    ctx.fillStyle = color;
    ctx.font = `bold ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textAlign = "center";
    ctx.fillText(message.text, width / 2, y + bannerHeight / 2 + fontSize * 0.35);
    ctx.textAlign = "start";
  }

  private drawThrottle(
    throttle: number,
    hasAfterburner: boolean,
    width: number,
    height: number
  ): void {
    const ctx = this.ctx;
    const barWidth = Math.min(250, Math.max(100, width - 32));
    const barHeight = 8;
    const x = (width - barWidth) / 2;
    const y = height - 43;
    const zeroX = x + barWidth / 2;
    const detentX = hasAfterburner
      ? x + barWidth * (1 + THROTTLE_MIL_DETENT) / 2
      : x + barWidth;
    const command = Math.max(-1, Math.min(1, throttle));
    const markerX = x + barWidth * (command + 1) / 2;

    ctx.fillStyle = "rgba(251, 113, 133, 0.22)";
    ctx.fillRect(x, y, barWidth / 2, barHeight);
    ctx.fillStyle = "rgba(52, 211, 153, 0.2)";
    ctx.fillRect(zeroX, y, detentX - zeroX, barHeight);
    if (hasAfterburner) {
      ctx.fillStyle = "rgba(251, 191, 36, 0.22)";
      ctx.fillRect(detentX, y, x + barWidth - detentX, barHeight);
    }

    ctx.fillStyle = command < 0 ? "#fb7185" : "#34d399";
    if (command < 0) {
      ctx.fillRect(markerX, y, zeroX - markerX, barHeight);
    } else {
      ctx.fillRect(zeroX, y, Math.max(0, Math.min(markerX, detentX) - zeroX), barHeight);
      if (hasAfterburner && command > THROTTLE_MIL_DETENT) {
        ctx.fillStyle = "#fbbf24";
        ctx.fillRect(detentX, y, markerX - detentX, barHeight);
      }
    }

    ctx.strokeStyle = "rgba(209, 250, 229, 0.8)";
    ctx.strokeRect(x, y, barWidth, barHeight);
    ctx.beginPath();
    ctx.moveTo(zeroX, y - 3);
    ctx.lineTo(zeroX, y + barHeight + 3);
    ctx.moveTo(detentX, y - 3);
    ctx.lineTo(detentX, y + barHeight + 3);
    ctx.moveTo(markerX, y - 4);
    ctx.lineTo(markerX, y + barHeight + 4);
    ctx.stroke();

    let label: string;
    if (command < 0) {
      label = `SPD BRK ${Math.round(-command * 100)}%`;
    } else if (command === 0) {
      label = "IDLE";
    } else if (hasAfterburner && command <= THROTTLE_MIL_DETENT) {
      label = `MIL ${Math.round(command / THROTTLE_MIL_DETENT * 100)}%`;
    } else if (hasAfterburner) {
      label = `A/B ${Math.round(command * 100)}%`;
    } else {
      label = `THROTTLE ${Math.round(command * 100)}%`;
    }
    ctx.fillStyle = "#d1fae5";
    ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "center";
    ctx.fillText(label, width / 2, y - 6);
    ctx.textAlign = "start";
  }

  private drawResupplyGuidance(resupply: ResupplyHudData, width: number, y: number): void {
    const ctx = this.ctx;
    const bannerWidth = Math.min(540, width - 24);
    const message =
      `RETURN TO RELOAD: ${resupply.siteName.toUpperCase()} | SLOW-AND-LOW PASS-BY | SPD<=${resupply.maxSpeedKt.toFixed(0)}KT | ` +
      `AGL ${resupply.minHeightAglM}-${resupply.maxHeightAglM}M | RANGE<=${resupply.radiusM}M FROM START`;
    const fontSize = Math.max(5.5, Math.min(9, (bannerWidth - 16) / (message.length * 0.6)));
    const bannerHeight = 24;
    ctx.fillStyle = "rgba(10, 20, 32, 0.94)";
    ctx.strokeStyle = "#fbbf24";
    ctx.fillRect((width - bannerWidth) / 2, y, bannerWidth, bannerHeight);
    ctx.strokeRect((width - bannerWidth) / 2, y, bannerWidth, bannerHeight);
    ctx.fillStyle = "#fde047";
    ctx.font = `bold ${fontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
    ctx.textAlign = "center";
    ctx.fillText(message, width / 2, y + 16);
    ctx.textAlign = "start";
  }

  private drawCombat(
    snap: Float64Array,
    combat: CombatFrame,
    now: number,
    width: number,
    height: number,
    mobileLandscape: boolean,
    carrierPosition?: { x: number; y: number; z: number },
    carrierPose?: CarrierPose,
    carrierLandingStatus?: "arresting" | "missed"
  ): number {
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
    const gimbal = RADAR_GIMBAL_HALF_ANGLE_DEG * Math.PI / 180;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx - radius * Math.sin(gimbal), cy - radius * Math.cos(gimbal));
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + radius * Math.sin(gimbal), cy - radius * Math.cos(gimbal));
    ctx.stroke();

    ctx.fillStyle = "#6ee7b7";
    ctx.beginPath();
    ctx.moveTo(cx, cy - 7);
    ctx.lineTo(cx - 5, cy + 5);
    ctx.lineTo(cx + 5, cy + 5);
    ctx.closePath();
    ctx.fill();

    if (carrierPosition) {
      const dx = carrierPosition.x - snap[0];
      const dy = carrierPosition.y - snap[1];
      const dz = carrierPosition.z - snap[2];
      const offsetX = (dx * rightX + dz * rightZ) / rangeM * radius;
      const offsetY = -(dx * forwardX + dy * forwardY + dz * forwardZ) / rangeM * radius;
      const distance = Math.hypot(offsetX, offsetY);
      const scale = distance > radius - 4 ? (radius - 4) / distance : 1;
      ctx.fillStyle = "#60a5fa";
      if (carrierLandingStatus) {
        ctx.fillText(carrierLandingStatus === "arresting" ? "WIRE CAUGHT | ARRESTING" : "MISSED WIRE | GO AROUND", width / 2, height - 104);
      }
      ctx.beginPath();
      ctx.arc(cx + offsetX * scale, cy + offsetY * scale, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    if (combat.carrierBattle) {
      const enemy = combat.carrierBattle.enemy;
      const dx = enemy.x - snap[0];
      const dy = enemy.y - snap[1];
      const dz = enemy.z - snap[2];
      const offsetX = (dx * rightX + dz * rightZ) / rangeM * radius;
      const offsetY = -(dx * forwardX + dy * forwardY + dz * forwardZ) / rangeM * radius;
      const distance = Math.hypot(offsetX, offsetY);
      const scale = distance > radius - 5 ? (radius - 5) / distance : 1;
      ctx.fillStyle = "#fb5b55";
      if (enemy.health > 0) {
        const x = cx + offsetX * scale;
        const y = cy + offsetY * scale;
        ctx.fillRect(x - 4, y - 4, 8, 8);
        if (combat.lockedTargetId === enemy.id) {
          ctx.strokeStyle = combat.lockProgress >= 1 ? "#fde047" : "#fbbf24";
          ctx.beginPath();
          ctx.arc(x, y, 9 + Math.sin(now / 120) * 1.5, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "center";
      if (enemy.health <= 0 && !combat.missionComplete && !combat.carrierBattle.failed &&
          carrierPosition && carrierPose) {
        const homeDx = carrierPosition.x - snap[0];
        const homeDz = carrierPosition.z - snap[2];
        const bearing = (Math.round(Math.atan2(homeDx, -homeDz) * 180 / Math.PI) + 360) % 360;
        const heading = (Math.round(-carrierPose.heading * 180 / Math.PI) % 360 + 360) % 360;
        const deckVx = carrierPose.velocityX + carrierPose.angularVelocity * (snap[2] - carrierPose.z);
        const deckVz = carrierPose.velocityZ - carrierPose.angularVelocity * (snap[0] - carrierPose.x);
        const relativeKt = Math.hypot(snap[3] - deckVx, snap[5] - deckVz) * 1.94384;
        const { pitch, bank } = landingAttitude(snap);
        const deckAft = Math.sin(carrierPose.heading) * (snap[0] - carrierPosition.x) +
          Math.cos(carrierPose.heading) * (snap[2] - carrierPosition.z);
        const deckLateral = Math.cos(carrierPose.heading) * (snap[0] - carrierPosition.x) -
          Math.sin(carrierPose.heading) * (snap[2] - carrierPosition.z);
        const deckHeight = snap[1] - carrierPosition.y - 2;
        const glideError = deckHeight - Math.max(0, deckAft) * Math.tan(4 * Math.PI / 180);
        const forwardX = -2 * (snap[7] * snap[9] + snap[6] * snap[8]);
        const forwardZ = -(1 - 2 * (snap[7] ** 2 + snap[8] ** 2));
        const ownHeading = (Math.round(Math.atan2(forwardX, -forwardZ) * 180 / Math.PI) + 360) % 360;
        ctx.fillStyle = "#60a5fa";
        ctx.fillText(
          `DECK HEIGHT ${deckHeight.toFixed(0)}M | ${deckAft >= 0 ? `4° PATH ${glideError >= 0 ? "+" : ""}${glideError.toFixed(0)}M` : "AHEAD OF DECK | GO AROUND"} | OFFSET ${deckLateral.toFixed(0)}M`,
          width / 2, height - 118
        );
        ctx.fillText(`RETURN ${(Math.hypot(homeDx, homeDz) / 1000).toFixed(1)}KM | BRG ${String(bearing).padStart(3, "0")}° | HDG ${String(ownHeading).padStart(3, "0")}° | DECK ${String(heading).padStart(3, "0")}°`, width / 2, height - 90);
        ctx.fillText(`LAND ON AFT DECK | ALIGN WITH SHIP | REL ${relativeKt.toFixed(0)} KT (49-175)`, width / 2, height - 76);
        ctx.fillText(`DESC ${Math.max(0, -snap[4]).toFixed(2)}/${MAX_LANDING_DESCENT_MPS} M/S | PITCH ${pitch.toFixed(1)}/±${MAX_LANDING_PITCH_DEG}° | BANK ${bank.toFixed(1)}/±${MAX_LANDING_BANK_DEG}°`, width / 2, height - 62);
      } else if (!combat.carrierBattle.landingPractice) {
        if (combat.carrierBattle.challenge) {
          const range = combat.carrierBattle.defenseRangeM ?? Math.hypot(dx, dy, dz);
          const launch = range > LRASM_LAUNCH_RANGE_M
            ? `LRASM ${((range - LRASM_LAUNCH_RANGE_M) / 1000).toFixed(1)}KM TO RANGE`
            : "LRASM IN RANGE";
          const sam = range > CARRIER_DEFENSE_LAUNCH_M
            ? `SAM ${((range - CARRIER_DEFENSE_LAUNCH_M) / 1000).toFixed(1)}KM AWAY`
            : `SAM INSIDE ${((CARRIER_DEFENSE_LAUNCH_M - range) / 1000).toFixed(1)}KM`;
          ctx.fillStyle = "#fbbf24";
          ctx.fillText(`${launch} | ${sam}`, width / 2, height - 132);
          if (combat.carrierBattle.defenseRangeM !== undefined) {
            ctx.fillText(
              `SHIP RADAR ${(range / 1000).toFixed(1)}KM | SAM ZONE 9KM | LOCK ${Math.round((combat.carrierBattle.defenseLockProgress ?? 0) * 100)}%`,
              width / 2, height - 118
            );
          }
        }
        if (combat.carrierBattle.attackerEtaSec !== undefined) {
          ctx.fillStyle = "#fb5b55";
          ctx.fillText(
            `CARRIER ATTACKERS BRG ${String(combat.carrierBattle.attackerBearingDeg).padStart(3, "0")}° | ETA ~${Math.ceil(combat.carrierBattle.attackerEtaSec)}S`,
            width / 2, height - 104
          );
        } else if (combat.carrierBattle.nextAttackerLaunchSec !== undefined) {
          ctx.fillStyle = "#fbbf24";
          ctx.fillText(
            `CARRIER ATTACKERS LAUNCH IN ${Math.ceil(combat.carrierBattle.nextAttackerLaunchSec)}S`,
            width / 2, height - 104
          );
        }
        ctx.fillText(
          `ENEMY CARRIER ${(Math.hypot(dx, dy, dz) / 1000).toFixed(1)}KM | LRASM ${combat.carrierBattle.lrasmAmmo}`,
          width / 2, height - 76
        );
        ctx.fillText(
          `CARRIERS: FRIENDLY ${combat.carrierBattle.friendly.health}/2 | ENEMY ${enemy.health}/2`,
          width / 2, height - 62
        );
      }
      if (combat.missiles.some((missile) => missile.targetId === "friendly-carrier")) {
        ctx.fillText("FRIENDLY CARRIER UNDER ATTACK", width / 2, height - 90);
      }
      ctx.textAlign = "start";
    }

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

    const hasIncomingMissile =
      combat.incomingBearingRad !== null && combat.nearestThreatDistM !== null;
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
      ctx.fillRect(width / 2 - 130, 16, 260, 31);
      ctx.strokeRect(width / 2 - 130, 16, 260, 31);
      ctx.fillStyle = "#ff735e";
      ctx.font = "bold 13px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "center";
      const type = combat.incomingMissileType === "infrared" ? "IR " :
        combat.incomingMissileType === "radar" ? "RADAR " : "";
      ctx.fillText(`MISSILE INCOMING ${type}${combat.nearestThreatDistM.toFixed(0)}m`, width / 2, 37);
      ctx.textAlign = "start";
    }

    const samThreat = combat.carrierBattle?.carrierSam;
    if (samThreat) {
      const phase = samThreat.phase === "supported" ? "SHIP-SUPPORTED" :
        samThreat.phase === "active" ? "ACTIVE HOMING" :
        samThreat.phase === "search" ? "SEEKER SEARCH" : "COASTING";
      const text = `SAM ${phase} | ${(samThreat.distanceM / 1000).toFixed(1)}KM | MAX LIFE ${Math.ceil(samThreat.remainingSec)}S`;
      ctx.fillStyle = "#ff735e";
      ctx.font = `bold ${Math.min(11, (width - 24) / (text.length * 0.62))}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.textAlign = "center";
      ctx.fillText(text, width / 2, height - 148);
      ctx.textAlign = "start";
    }

    const friendlyMissiles = combat.missiles.filter((missile) => missile.team === "player");
    const panelWidth = Math.min(mobileLandscape ? 240 : 280, width - 24);
    const panelY = mobileLandscape && !hasIncomingMissile ? 8 : 52;
    const panelHeight = 19 + friendlyMissiles.length * 15;
    if (friendlyMissiles.length > 0) {
      const panelX = (width - panelWidth) / 2;
      ctx.fillStyle = "rgba(5, 15, 24, 0.88)";
      ctx.strokeStyle = "rgba(52, 211, 153, 0.65)";
      ctx.fillRect(panelX, panelY, panelWidth, panelHeight);
      ctx.strokeRect(panelX, panelY, panelWidth, panelHeight);
      ctx.fillStyle = "#a7f3d0";
      ctx.font = "bold 9px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "center";
      ctx.fillText("MISSILE STATUS", width / 2, panelY + 12);
      ctx.font = "9px ui-monospace, SFMono-Regular, Menlo, monospace";
      for (const [index, missile] of friendlyMissiles.entries()) {
        const target = combat.enemies.find((enemy) => enemy.id === missile.targetId) ??
          (missile.targetId === "enemy-carrier" ? combat.carrierBattle?.enemy : undefined);
        if (!target) continue;
        const dx = target.x - missile.x;
        const dy = target.y - missile.y;
        const dz = target.z - missile.z;
        const rangeM = Math.hypot(dx, dy, dz);
        const closingSpeed = rangeM > 0
          ? (missile.vx * dx + missile.vy * dy + missile.vz * dz) / rangeM
          : 0;
        const timeToGo = closingSpeed > 0 ? rangeM / closingSpeed : null;
        const missileNumber = missile.id.replace(/^missile-/, "M");
        const phase = missile.deploying ? "DEPLOY"
          : missile.guidancePhase === "supported" ? "LINK"
          : missile.guidancePhase === "coast" ? "COAST"
          : missile.guidancePhase === "search" ? "PITBULL SEARCH"
          : missile.guidancePhase === "active" ? "PITBULL"
          : missile.guidancePhase === "infrared" ? "IR"
          : rangeM <= 3_000 ? "ACT" : "MIDCOURSE";
        const rangeLabel = rangeM >= 1_000
          ? `${(rangeM / 1_000).toFixed(1)}KM`
          : `${rangeM.toFixed(0)}M`;
        const tgoLabel = timeToGo === null ? "TGO --" : `TGO~${timeToGo.toFixed(1)}S`;
        ctx.fillStyle = phase === "ACT" || phase.startsWith("PITBULL") ? "#fde047" : "#6ee7b7";
        const chance = missile.type === "lrasm" && missile.hitChance !== undefined
          ? ` HIT ${Math.floor(missile.hitChance * 100)}%` : "";
        ctx.fillText(
          `${missileNumber} ${phase} ${rangeLabel} ${tgoLabel}${chance}`,
          width / 2,
          panelY + 27 + index * 15
        );
      }
      ctx.textAlign = "start";
    }

    if (combat.lockedTargetId) {
      const locked = combat.lockProgress >= 1;
      const lockStatusY = friendlyMissiles.length > 0
        ? panelY + panelHeight + 18
        : mobileLandscape ? (hasIncomingMissile ? 60 : 8) : 67;
      ctx.fillStyle = locked ? "#fde047" : "#6ee7b7";
      ctx.font = "bold 13px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "center";
      ctx.fillText(
        locked
          ? combat.lockedTargetId === "enemy-carrier"
            ? combat.carrierBattle?.lrasmAmmo
              ? "ENEMY CARRIER LOCKED | PRESS F FOR LRASM"
              : "ENEMY CARRIER LOCKED | MAINTAIN LOCK"
            : `LOCKED | TRACK ${Math.round(combat.lockTrackQuality * 100)}% | PRESS F`
          : combat.lockedTargetId === "enemy-carrier"
            ? `ENEMY CARRIER | ACQUIRING ${Math.round(combat.lockProgress * 100)}%`
            : `ACQUIRING LOCK ${Math.round(combat.lockProgress * 100)}%`,
        width / 2,
        lockStatusY
      );
      ctx.fillStyle = "rgba(10, 20, 32, 0.9)";
      ctx.fillRect(width / 2 - 86, lockStatusY + 7, 172, 5);
      ctx.fillStyle = locked ? "#fde047" : "#34d399";
      ctx.fillRect(width / 2 - 86, lockStatusY + 7, 172 * combat.lockProgress, 5);
      ctx.textAlign = "start";
    }

    let hudBottom = hasIncomingMissile ? 47 : 0;
    if (friendlyMissiles.length > 0) hudBottom = Math.max(hudBottom, panelY + panelHeight);
    if (combat.lockedTargetId) {
      const lockStatusY = friendlyMissiles.length > 0
        ? panelY + panelHeight + 18
        : mobileLandscape ? (hasIncomingMissile ? 60 : 8) : 67;
      hudBottom = Math.max(hudBottom, lockStatusY + 12);
    }

    if (combat.hitConfirmedRemainingSec > 0) {
      const pulse = (Math.sin(now / 70) + 1) / 2;
      const bannerWidth = 236;
      const bannerY = height - 109;
      ctx.fillStyle = "rgba(35, 28, 4, 0.9)";
      ctx.strokeStyle = pulse > 0.5 ? "#fde047" : "#fbbf24";
      ctx.lineWidth = 2;
      ctx.fillRect(width / 2 - bannerWidth / 2, bannerY, bannerWidth, 46);
      ctx.strokeRect(width / 2 - bannerWidth / 2, bannerY, bannerWidth, 46);
      ctx.fillStyle = "#fde047";
      ctx.font = "bold 18px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "center";
      ctx.fillText("HIT CONFIRMED", width / 2, bannerY + 29);
      ctx.textAlign = "start";
    }

    ctx.fillStyle = "#a7f3d0";
    ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "center";
    ctx.fillText("RADAR 15 KM", cx, cy + radius + 13);
    if (combat.enemyTrackingPlayer) {
      ctx.fillStyle = "#fbbf24";
      ctx.font = "bold 10px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText("ENEMY TRACKING", cx, cy + radius + 28);
      ctx.fillStyle = "#a7f3d0";
      ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
    }
    ctx.fillText(
      `${combat.lockedTargetId ? `LOCK ${Math.round(combat.lockProgress * 100)}%` : "NO LOCK"}${combat.gunCapacity > 0 ? `  GUN ${combat.gunAmmo}` : ""}  MSL ${combat.ammo}${combat.sidewinderAmmo !== undefined ? ` (AIM-9 ${combat.sidewinderAmmo})` : ""}  FLR ${combat.flares}  HULL ${combat.playerHealth}  KILLS ${combat.score}`,
      width / 2,
      height - 20
    );
    ctx.textAlign = "start";
    return hudBottom;
  }
}
