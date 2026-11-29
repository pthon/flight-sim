import { BTN_AB_TOGGLE, BTN_THROTTLE_DN, BTN_THROTTLE_UP } from "./sim";

export interface ControlFrame {
  buttons: number;
  pitch: number;
  roll: number;
  yaw: number;
}

export function getPitchInput(keys: ReadonlySet<string>): number {
  const pitchUp =
    keys.has("KeyW") || keys.has("ArrowUp");
  const pitchDn =
    keys.has("KeyS") || keys.has("ArrowDown");
  const pitch = (pitchUp ? 1 : 0) - (pitchDn ? 1 : 0);
  return pitch === 0 ? 0 : -pitch;
}

export function getYawInput(keys: ReadonlySet<string>): number {
  const yawL = keys.has("KeyQ") || keys.has("PageUp");
  const yawR = keys.has("KeyE") || keys.has("PageDown");
  return (yawL ? 1 : 0) - (yawR ? 1 : 0);
}

export class KeyboardStick {
  private keys = new Set<string>();
  private pitch = 0;
  private roll = 0;
  private yaw = 0;
  private abLatched = false;

  constructor(onReset?: () => void) {
    window.addEventListener("keydown", (e) => {
      if (
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Space"].includes(
          e.code
        )
      ) {
        e.preventDefault();
      }
      this.keys.add(e.code);
      if (e.code === "KeyB" && !this.abLatched) {
        this.abLatched = true;
      }
      if (e.code === "KeyR" && onReset) {
        onReset();
      }
    });

    window.addEventListener("keyup", (e) => {
      this.keys.delete(e.code);
      if (e.code === "KeyB") {
        this.abLatched = false;
      }
    });
  }

  public sample(dt: number): ControlFrame {
    const rollL = this.keys.has("KeyA") || this.keys.has("ArrowLeft");
    const rollR = this.keys.has("KeyD") || this.keys.has("ArrowRight");
    const thrUp = this.keys.has("ShiftLeft") || this.keys.has("ShiftRight");
    const thrDn = this.keys.has("ControlLeft") || this.keys.has("ControlRight");

    const targetPitch = getPitchInput(this.keys);
    const targetRoll = (rollR ? 1 : 0) - (rollL ? 1 : 0);
    const targetYaw = getYawInput(this.keys);
    const alpha = 1 - Math.exp(-6.5 * dt);
    this.pitch += (targetPitch - this.pitch) * alpha;
    this.roll += (targetRoll - this.roll) * alpha;
    this.yaw += (targetYaw - this.yaw) * alpha;

    let buttons = 0;
    if (thrUp) buttons |= BTN_THROTTLE_UP;
    if (thrDn) buttons |= BTN_THROTTLE_DN;
    if (this.abLatched) buttons |= BTN_AB_TOGGLE;

    return {
      buttons,
      pitch: this.pitch,
      roll: this.roll,
      yaw: this.yaw,
    };
  }
}
