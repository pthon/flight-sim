import { AIRCRAFT_PRESET_IDS, type AircraftPresetId } from "../aircraftConfig";
import type { MapPresetId } from "../maps";

const MAPS: readonly MapPresetId[] = ["ocean", "island", "manhattan", "moon", "carrier"];
const PACKET_SIZE = 50;

export interface NetAircraftState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  throttle: number;
  map: MapPresetId;
  aircraft: AircraftPresetId;
}

export function encodeState(state: NetAircraftState, sequence: number): ArrayBuffer {
  const buffer = new ArrayBuffer(PACKET_SIZE);
  const view = new DataView(buffer);
  const values = [state.x, state.y, state.z, state.vx, state.vy, state.vz,
    state.qx, state.qy, state.qz, state.qw, state.throttle];
  values.forEach((value, i) => view.setFloat32(i * 4, value, true));
  view.setUint32(44, sequence, true);
  view.setUint8(48, MAPS.indexOf(state.map));
  view.setUint8(49, AIRCRAFT_PRESET_IDS.indexOf(state.aircraft));
  return buffer;
}

export function decodeState(buffer: ArrayBuffer): { state: NetAircraftState; sequence: number } | null {
  if (buffer.byteLength !== PACKET_SIZE) return null;
  const view = new DataView(buffer);
  const values = Array.from({ length: 11 }, (_, i) => view.getFloat32(i * 4, true));
  const map = MAPS[view.getUint8(48)];
  const aircraft = AIRCRAFT_PRESET_IDS[view.getUint8(49)];
  if (!map || !aircraft || !values.every(Number.isFinite) ||
      Math.hypot(values[6], values[7], values[8], values[9]) < 0.001 ||
      values[10] < 0 || values[10] > 1) return null;
  return {
    state: {
      x: values[0], y: values[1], z: values[2],
      vx: values[3], vy: values[4], vz: values[5],
      qx: values[6], qy: values[7], qz: values[8], qw: values[9],
      throttle: values[10], map, aircraft,
    },
    sequence: view.getUint32(44, true),
  };
}

export class LanFlightLink {
  private readonly pc = new RTCPeerConnection({ iceServers: [] });
  private channel: RTCDataChannel | null = null;
  private sequence = 0;
  private lastSequence: number | undefined;
  private closed = false;

  constructor(private readonly callbacks: {
    onState: (state: NetAircraftState) => void;
    onOpen: () => void;
    onClose: (reason: string) => void;
  }) {
    this.pc.ondatachannel = (event) => {
      if (this.channel || event.channel.label !== "flight" ||
          event.channel.ordered || event.channel.maxRetransmits !== 0) {
        event.channel.close();
        return;
      }
      this.attachChannel(event.channel);
    };
    this.pc.onconnectionstatechange = () => {
      if (this.pc.connectionState === "failed" || this.pc.connectionState === "closed") {
        this.finish(`Connection ${this.pc.connectionState}.`);
      } else if (this.pc.connectionState === "disconnected") {
        this.finish("Connection interrupted. Try connecting again.");
      }
    };
  }

  private attachChannel(channel: RTCDataChannel): void {
    this.channel = channel;
    channel.binaryType = "arraybuffer";
    channel.onopen = () => {
      if (!this.closed) this.callbacks.onOpen();
    };
    channel.onclose = () => this.finish("Connection closed.");
    channel.onerror = () => this.finish("Data channel failed.");
    channel.onmessage = (event: MessageEvent<unknown>) => {
      if (!(event.data instanceof ArrayBuffer)) return;
      const packet = decodeState(event.data);
      if (!packet) return;
      if (this.lastSequence !== undefined &&
          (packet.sequence === this.lastSequence ||
            ((packet.sequence - this.lastSequence) >>> 0) >= 0x80000000)) return;
      this.lastSequence = packet.sequence;
      this.callbacks.onState(packet.state);
    };
  }

  private finish(reason: string): void {
    if (this.closed) return;
    this.close();
    this.callbacks.onClose(reason);
  }

  private waitForIceComplete(): Promise<void> {
    if (this.pc.iceGatheringState === "complete") return Promise.resolve();
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timeout);
        this.pc.removeEventListener("icegatheringstatechange", check);
        this.pc.removeEventListener("connectionstatechange", check);
      };
      const check = () => {
        if (this.pc.iceGatheringState === "complete") {
          cleanup();
          resolve();
        } else if (this.closed) {
          cleanup();
          reject(new Error("Connection cancelled."));
        }
      };
      const timeout = setTimeout(() => {
        cleanup();
        reject(new Error("ICE gathering timed out. Try again."));
      }, 15000);
      this.pc.addEventListener("icegatheringstatechange", check);
      this.pc.addEventListener("connectionstatechange", check);
      check();
    });
  }

  private async localDescription(): Promise<string> {
    await this.waitForIceComplete();
    if (!this.pc.localDescription) throw new Error("No local session description.");
    return JSON.stringify(this.pc.localDescription);
  }

  public async createOfferJson(): Promise<string> {
    this.attachChannel(this.pc.createDataChannel("flight", { ordered: false, maxRetransmits: 0 }));
    await this.pc.setLocalDescription(await this.pc.createOffer());
    return this.localDescription();
  }

  public async acceptOfferAndCreateAnswerJson(json: string): Promise<string> {
    await this.setRemote(json, "offer");
    await this.pc.setLocalDescription(await this.pc.createAnswer());
    return this.localDescription();
  }

  public async acceptAnswerJson(json: string): Promise<void> {
    await this.setRemote(json, "answer");
  }

  private async setRemote(json: string, type: "offer" | "answer"): Promise<void> {
    let description: unknown;
    try {
      description = JSON.parse(json);
    } catch {
      throw new Error(`Invalid ${type}: paste the complete JSON.`);
    }
    if (!description || typeof description !== "object" ||
        !("type" in description) || description.type !== type ||
        !("sdp" in description) || typeof description.sdp !== "string" || !description.sdp) {
      throw new Error(`Invalid ${type}: expected a WebRTC ${type} description.`);
    }
    await this.pc.setRemoteDescription({ type, sdp: description.sdp });
  }

  public sendState(state: NetAircraftState): void {
    if (!this.channel || this.channel.readyState !== "open" || this.channel.bufferedAmount > 65536) return;
    this.channel.send(encodeState(state, this.sequence++));
  }

  public close(): void {
    if (this.closed) return;
    this.closed = true;
    this.channel?.close();
    this.pc.close();
  }
}
