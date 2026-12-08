import {
  BTN_FLARE_DROP,
  BTN_GUN_FIRE,
  BTN_LOCK_CYCLE,
  BTN_MISSILE_FIRE,
  BTN_THROTTLE_DN,
  BTN_THROTTLE_UP,
} from "./sim";
import { normalizeFlightControl } from "./flightControls";
import type { NormalizedFlightControls } from "./flightControls";
import { parseBoundedNumber } from "./flightSettings";

export interface ControlFrame extends NormalizedFlightControls {
  buttons: number;
  throttle: number | undefined;
  mouseControlEnabled: boolean;
  mouseFireRequested: boolean;
  mouseGunHeld: boolean;
  mouseGunRequested: boolean;
  mouseFlareRequested: boolean;
  touchFireRequested: boolean;
  touchFlareRequested: boolean;
  touchGunHeld: boolean;
  touchGunRequested: boolean;
  rearView: boolean;
  freeView: {
    active: boolean;
    yaw: number;
    pitch: number;
  };
}

export interface TouchControls {
  stick: HTMLElement;
  throttle: HTMLInputElement;
}

const PENDING_MISSILE = 1;
const PENDING_MOUSE_GUN = 2;
const PENDING_TOUCH_GUN = 4;
const PENDING_FLARE = 8;

export class PendingStepInput {
  private actions = 0;

  add(frame: ControlFrame): void {
    if (frame.mouseFireRequested || frame.touchFireRequested) this.actions |= PENDING_MISSILE;
    if (frame.mouseGunRequested) this.actions |= PENDING_MOUSE_GUN;
    if (frame.touchGunRequested) this.actions |= PENDING_TOUCH_GUN;
    if (frame.mouseFlareRequested || frame.touchFlareRequested) this.actions |= PENDING_FLARE;
  }

  cancelTouchGun(): void {
    this.actions &= ~PENDING_TOUCH_GUN;
  }

  clear(): void {
    this.actions = 0;
  }

  consume(frame: ControlFrame): number {
    let buttons = frame.buttons;
    if (this.actions & PENDING_MISSILE) buttons |= BTN_MISSILE_FIRE;
    if (this.actions & PENDING_FLARE) buttons |= BTN_FLARE_DROP;
    if (frame.mouseGunHeld || frame.touchGunHeld || (this.actions & (PENDING_MOUSE_GUN | PENDING_TOUCH_GUN))) {
      buttons |= BTN_GUN_FIRE;
    }
    this.clear();
    return buttons;
  }
}

const MOUSE_FULL_DEFLECTION_PIXELS_PER_SECOND = 500;
const TOUCH_STICK_RADIUS = 54;

export function isFlightControlShortcut(
  event: Pick<KeyboardEvent, "code" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey">
): boolean {
  return event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey &&
    ["KeyA", "KeyD", "KeyE", "KeyF", "KeyG", "KeyH", "KeyM", "KeyP",
      "KeyQ", "KeyR", "KeyS", "KeyT", "KeyW"].includes(event.code);
}

function isEditableTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement &&
    (target.isContentEditable || target instanceof HTMLInputElement ||
      target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement);
}

export function installFlightShortcuts(handlers: {
  isFlightEnded: () => boolean;
  restart: () => void;
  pause: () => void;
  help: () => void;
  blur: () => void;
}): void {
  window.addEventListener("keydown", (event) => {
    const target = event.target;
    if (event.repeat || (event.ctrlKey && (handlers.isFlightEnded() || !isFlightControlShortcut(event))) ||
        event.altKey || event.metaKey || isEditableTarget(target)) return;
    if (event.key === "Enter" && handlers.isFlightEnded() && !event.shiftKey &&
        !(target instanceof HTMLButtonElement) && !(target instanceof HTMLAnchorElement)) {
      event.preventDefault();
      handlers.restart();
    } else if (event.code === "KeyP" && !handlers.isFlightEnded()) {
      handlers.pause();
    } else if (event.code === "KeyH") {
      handlers.help();
    }
  });
  window.addEventListener("blur", handlers.blur);
}

export function isBrowserShortcut(
  event: Pick<KeyboardEvent, "code" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey">
): boolean {
  if (isFlightControlShortcut(event)) return false;
  if (["ControlLeft", "ControlRight", "ShiftLeft", "ShiftRight", "AltLeft", "AltRight",
    "MetaLeft", "MetaRight"].includes(event.code)) return false;
  return event.ctrlKey || event.altKey || event.metaKey ||
    (event.shiftKey && ["Tab", "F10"].includes(event.code));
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

export function createMousePointerLock(
  target: HTMLElement,
  onLockLost: () => void,
  onError: (error: unknown) => void
): (enabled: boolean) => void {
  const document = target.ownerDocument;
  let enabled = false;
  let pending = false;
  let locked = false;
  let requestId = 0;

  function fail(error: unknown, id: number): void {
    if (!pending || id !== requestId) return;
    pending = false;
    if (!enabled) return;
    enabled = false;
    onLockLost();
    onError(error);
  }

  document.addEventListener("pointerlockchange", () => {
    if (document.pointerLockElement === target) {
      pending = false;
      locked = true;
      if (!enabled) document.exitPointerLock();
    } else if (locked) {
      locked = false;
      if (enabled) {
        enabled = false;
        onLockLost();
      }
    }
  });
  document.addEventListener("pointerlockerror", () => {
    fail(new Error("Unable to lock the mouse pointer"), requestId);
  });

  return (value) => {
    enabled = value;
    if (!enabled) {
      if (document.pointerLockElement === target) document.exitPointerLock();
      return;
    }
    if (pending || document.pointerLockElement === target) return;
    pending = true;
    const id = ++requestId;
    try {
      if (!target.requestPointerLock) throw new Error("Pointer lock is not supported by this browser");
      const request = target.requestPointerLock();
      if (request) void request.catch((error: unknown) => fail(error, id));
    } catch (error) {
      fail(error, id);
    }
  };
}

export class KeyboardStick {
  private keys = new Set<string>();
  private pitch = 0;
  private roll = 0;
  private yaw = 0;
  private freeViewYaw = 0;
  private freeViewPitch = 0;
  private mouseDeltaX = 0;
  private mouseDeltaY = 0;
  private mouseFireRequested = false;
  private mouseGunHeld = false;
  private mouseGunRequested = false;
  private mouseFlareRequested = false;
  private touchFireRequested = false;
  private touchGunHeld = false;
  private touchGunRequested = false;
  private touchFlareRequested = false;
  private pendingTargetCycles = 0;
  private previousCyclePressed = false;
  private mouseControlEnabled = false;
  private touchPitch = 0;
  private touchRoll = 0;
  private touchThrottle: number | undefined;
  private onMouseControlChange: (enabled: boolean) => void;

  constructor(
    mouseTarget: HTMLElement | Window = window,
    onMouseControlChange: (enabled: boolean) => void = () => {},
    touchControls?: TouchControls,
    shouldInterceptBrowserShortcuts: () => boolean = () => true,
    hasMouseGun: () => boolean = () => false,
    onError: (error: unknown) => void = console.error
  ) {
    this.onMouseControlChange = onMouseControlChange;
    window.addEventListener("keydown", (e) => {
      if (e.target && e.target instanceof HTMLTextAreaElement) return;
      if (e.code === "Space" && e.target && e.target instanceof HTMLInputElement && e.target.type === "checkbox") return;
      if (isFlightControlShortcut(e)) {
        if (!shouldInterceptBrowserShortcuts() || (e.target && isEditableTarget(e.target))) return;
        e.preventDefault();
      } else if (isBrowserShortcut(e)) return;
      if (
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Space"].includes(
          e.code
        )
      ) {
        e.preventDefault();
      }
      this.keys.add(e.code);
      if (e.code === "Space" && !e.repeat) this.resetFreeView();
      if (e.code === "KeyM" && !e.repeat) this.toggleMouseControl();
    });

    window.addEventListener("keyup", (e) => {
      const wasPressed = this.keys.has(e.code);
      this.keys.delete(e.code);
      if (e.code === "Space") {
        if (wasPressed && !isBrowserShortcut(e) &&
          !(e.target && e.target instanceof HTMLInputElement && e.target.type === "checkbox")) e.preventDefault();
        this.resetFreeView();
      }
    });

    mouseTarget.addEventListener("mousemove", (event) => {
      const e = event as MouseEvent;
      if (!Number.isFinite(e.movementX) || !Number.isFinite(e.movementY)) {
        onError(new RangeError("Mouse movement must be finite"));
        return;
      }
      if (this.freeViewActive) {
        this.freeViewYaw -= e.movementX * 0.004;
        this.freeViewPitch -= e.movementY * 0.004;
      } else if (this.mouseControlEnabled) {
        this.mouseDeltaX += e.movementX;
        this.mouseDeltaY += e.movementY;
      }
    });
    mouseTarget.addEventListener("mousedown", (event) => {
      const e = event as MouseEvent;
      if (hasMouseGun()) {
        if (e.button === 0) {
          this.mouseGunHeld = true;
          this.mouseGunRequested = true;
        } else if (e.button === 1) {
          e.preventDefault();
          this.mouseFlareRequested = true;
        } else if (e.button === 2) {
          this.mouseFireRequested = true;
        }
      } else if (e.button === 0) this.mouseFireRequested = true;
    });

    window.addEventListener("mouseup", (event) => {
      if (event.button === 0) this.mouseGunHeld = false;
    });

    window.addEventListener("blur", () => {
      this.keys.clear();
      this.pitch = 0;
      this.roll = 0;
      this.yaw = 0;
      this.mouseDeltaX = 0;
      this.mouseDeltaY = 0;
      this.mouseFireRequested = false;
      this.mouseGunHeld = false;
      this.mouseGunRequested = false;
      this.mouseFlareRequested = false;
      this.cancelTouchGun();
      this.resetFreeView();
    });

    if (touchControls) {
      let pointerId: number | undefined;
      const handle = touchControls.stick.querySelector<HTMLElement>(".thumbstick-handle");
      if (!handle) throw new Error("Touch thumbstick handle unavailable");

      const releaseStick = () => {
        pointerId = undefined;
        this.touchPitch = 0;
        this.touchRoll = 0;
        handle.style.transform = "";
      };
      const updateStick = (event: PointerEvent) => {
        const bounds = touchControls.stick.getBoundingClientRect();
        if (!Number.isFinite(event.clientX) || !Number.isFinite(event.clientY) ||
            !Number.isFinite(bounds.left) || !Number.isFinite(bounds.top) ||
            !Number.isFinite(bounds.width) || !Number.isFinite(bounds.height)) {
          onError(new RangeError("Touch position must be finite"));
          return;
        }
        const dx = event.clientX - (bounds.left + bounds.width / 2);
        const dy = event.clientY - (bounds.top + bounds.height / 2);
        const distance = Math.hypot(dx, dy);
        const scale = distance > TOUCH_STICK_RADIUS ? TOUCH_STICK_RADIUS / distance : 1;
        const x = dx * scale;
        const y = dy * scale;
        this.touchRoll = x / TOUCH_STICK_RADIUS;
        this.touchPitch = y / TOUCH_STICK_RADIUS;
        handle.style.transform = `translate(calc(-50% + ${x}px), calc(-50% + ${y}px))`;
      };

      touchControls.stick.addEventListener("pointerdown", (event) => {
        if (pointerId !== undefined) return;
        pointerId = event.pointerId;
        touchControls.stick.setPointerCapture(pointerId);
        updateStick(event);
        event.preventDefault();
      });
      touchControls.stick.addEventListener("pointermove", (event) => {
        if (event.pointerId === pointerId) updateStick(event);
      });
      touchControls.stick.addEventListener("pointerup", (event) => {
        if (event.pointerId === pointerId) releaseStick();
      });
      touchControls.stick.addEventListener("pointercancel", releaseStick);
      touchControls.stick.addEventListener("lostpointercapture", releaseStick);

      const updateThrottle = () => {
        try {
          this.touchThrottle = parseBoundedNumber(touchControls.throttle.value, "Touch throttle", -100, 100) / 100;
        } catch (error) {
          onError(error);
        }
      };
      touchControls.throttle.addEventListener("input", updateThrottle);
      touchControls.throttle.addEventListener("change", updateThrottle);
    }
  }

  public setTouchThrottle(value: number): void {
    if (!Number.isFinite(value)) throw new RangeError("Touch throttle must be finite");
    this.touchThrottle = Math.max(-1, Math.min(1, value));
  }

  public requestFlareDrop(): void {
    this.touchFlareRequested = true;
  }

  public requestMissileFire(): void {
    this.touchFireRequested = true;
  }

  public setTouchGunFiring(firing: boolean): void {
    if (firing && !this.touchGunHeld) this.touchGunRequested = true;
    this.touchGunHeld = firing;
  }

  public cancelTouchGun(): void {
    this.touchGunHeld = false;
    this.touchGunRequested = false;
  }

  public requestTargetCycle(): void {
    this.pendingTargetCycles++;
  }

  public resetTargetCycles(): void {
    this.pendingTargetCycles = 0;
    this.previousCyclePressed = false;
  }

  public consumeTargetCycle(buttons: number): number {
    if (this.pendingTargetCycles > 0 && !this.previousCyclePressed && !(buttons & BTN_LOCK_CYCLE)) {
      buttons |= BTN_LOCK_CYCLE;
      this.pendingTargetCycles--;
    }
    this.previousCyclePressed = (buttons & BTN_LOCK_CYCLE) !== 0;
    return buttons;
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
    const mouseFireRequested = this.mouseFireRequested;
    this.mouseFireRequested = false;
    const mouseGunRequested = this.mouseGunRequested;
    this.mouseGunRequested = false;
    const mouseFlareRequested = this.mouseFlareRequested;
    this.mouseFlareRequested = false;
    const touchFireRequested = this.touchFireRequested;
    this.touchFireRequested = false;
    const touchGunRequested = this.touchGunRequested;
    this.touchGunRequested = false;
    const touchFlareRequested = this.touchFlareRequested;
    this.touchFlareRequested = false;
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
    const targetPitch = normalizeFlightControl(getPitchInput(this.keys) + this.touchPitch + (freeView ? 0 : mousePitch));
    const targetRoll = normalizeFlightControl((rollR ? 1 : 0) - (rollL ? 1 : 0) + this.touchRoll + (freeView ? 0 : mouseRoll));
    const targetYaw = normalizeFlightControl(getYawInput(this.keys));
    const alpha = 1 - Math.exp(-6.5 * dt);
    this.pitch += (targetPitch - this.pitch) * alpha;
    this.roll += (targetRoll - this.roll) * alpha;
    this.yaw += (targetYaw - this.yaw) * alpha;

    let buttons = 0;
    if (thrUp) buttons |= BTN_THROTTLE_UP;
    if (thrDn) buttons |= BTN_THROTTLE_DN;
    if (this.keys.has("KeyT")) buttons |= BTN_LOCK_CYCLE;
    if (this.keys.has("KeyF")) buttons |= BTN_MISSILE_FIRE;
    if (this.keys.has("KeyG") || touchFlareRequested) buttons |= BTN_FLARE_DROP;

    return {
      buttons,
      throttle: this.touchThrottle,
      mouseControlEnabled: this.mouseControlEnabled,
      mouseFireRequested,
      mouseGunHeld: this.mouseGunHeld,
      mouseGunRequested,
      mouseFlareRequested,
      touchFireRequested,
      touchFlareRequested,
      touchGunHeld: this.touchGunHeld,
      touchGunRequested,
      rearView: this.keys.has("KeyR"),
      pitch: normalizeFlightControl(this.pitch),
      roll: normalizeFlightControl(this.roll),
      yaw: normalizeFlightControl(this.yaw),
      freeView: {
        active: freeView,
        yaw: this.freeViewYaw,
        pitch: this.freeViewPitch,
      },
    };
  }

}
