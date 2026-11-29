import { BTN_AB_TOGGLE, BTN_THROTTLE_DN, BTN_THROTTLE_UP } from "./sim";
import { normalizeFlightControls } from "./flightControls";
import type { NormalizedFlightControls } from "./flightControls";

export interface ControlFrame extends NormalizedFlightControls {
  buttons: number;
  mouseControlEnabled: boolean;
  freeView: {
    active: boolean;
    yaw: number;
    pitch: number;
  };
}

const FREE_VIEW_PITCH_LIMIT = Math.PI * 0.4;
const MOUSE_FULL_DEFLECTION_PIXELS_PER_SECOND = 500;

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
  private freeViewYaw = 0;
  private freeViewPitch = 0;
  private mouseDeltaX = 0;
  private mouseDeltaY = 0;
  private mouseControlEnabled = false;
  private onMouseControlChange: (enabled: boolean) => void;

  constructor(
    onReset?: () => void,
    mouseTarget: HTMLElement | Window = window,
    onMouseControlChange: (enabled: boolean) => void = () => {}
  ) {
    this.onMouseControlChange = onMouseControlChange;
    window.addEventListener("keydown", (e) => {
      if (
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Space"].includes(
          e.code
        )
      ) {
        e.preventDefault();
      }
      this.keys.add(e.code);
      if (e.code === "Space") this.resetFreeView();
      if (e.code === "KeyM" && !e.repeat) this.toggleMouseControl();
      if (e.code === "KeyB" && !this.abLatched) {
        this.abLatched = true;
      }
      if (e.code === "KeyR" && onReset) {
        onReset();
      }
    });

    window.addEventListener("keyup", (e) => {
      this.keys.delete(e.code);
      if (e.code === "Space") {
        e.preventDefault();
        this.resetFreeView();
      }
      if (e.code === "KeyB") {
        this.abLatched = false;
      }
    });

    mouseTarget.addEventListener("mousemove", (event) => {
      const e = event as MouseEvent;
      if (this.freeViewActive) {
        this.freeViewYaw += e.movementX * 0.004;
        this.freeViewPitch = Math.max(
          -FREE_VIEW_PITCH_LIMIT,
          Math.min(FREE_VIEW_PITCH_LIMIT, this.freeViewPitch - e.movementY * 0.004)
        );
      } else if (this.mouseControlEnabled) {
        this.mouseDeltaX += e.movementX;
        this.mouseDeltaY += e.movementY;
      }
    });

    window.addEventListener("blur", () => {
      this.keys.clear();
      this.pitch = 0;
      this.roll = 0;
      this.yaw = 0;
      this.abLatched = false;
      this.mouseDeltaX = 0;
      this.mouseDeltaY = 0;
      this.resetFreeView();
    });
  }

  private get freeViewActive(): boolean {
    return this.keys.has("Space");
  }

  public toggleMouseControl(): void {
    this.mouseControlEnabled = !this.mouseControlEnabled;
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
    this.onMouseControlChange(this.mouseControlEnabled);
  }

  private resetFreeView(): void {
    this.freeViewYaw = 0;
    this.freeViewPitch = 0;
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;
  }

  public sample(dt: number): ControlFrame {
    const rollL = this.keys.has("KeyA") || this.keys.has("ArrowLeft");
    const rollR = this.keys.has("KeyD") || this.keys.has("ArrowRight");
    const thrUp = this.keys.has("ShiftLeft") || this.keys.has("ShiftRight");
    const thrDn = this.keys.has("ControlLeft") || this.keys.has("ControlRight");

    const freeView = this.freeViewActive;
    const hasElapsed = dt > 0;
    const mousePitch = hasElapsed
      ? this.mouseDeltaY / dt / MOUSE_FULL_DEFLECTION_PIXELS_PER_SECOND
      : 0;
    const mouseRoll = hasElapsed
      ? this.mouseDeltaX / dt / MOUSE_FULL_DEFLECTION_PIXELS_PER_SECOND
      : 0;
    if (hasElapsed) {
      this.mouseDeltaX = 0;
      this.mouseDeltaY = 0;
    }
    const normalized = normalizeFlightControls({
      pitch: getPitchInput(this.keys) + (freeView ? 0 : mousePitch),
      roll: (rollR ? 1 : 0) - (rollL ? 1 : 0) + (freeView ? 0 : mouseRoll),
      yaw: getYawInput(this.keys),
    });
    const targetPitch = normalized.pitch;
    const targetRoll = normalized.roll;
    const targetYaw = normalized.yaw;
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
      mouseControlEnabled: this.mouseControlEnabled,
      ...normalizeFlightControls({ pitch: this.pitch, roll: this.roll, yaw: this.yaw }),
      freeView: {
        active: freeView,
        yaw: this.freeViewYaw,
        pitch: this.freeViewPitch,
      },
    };
  }

}
