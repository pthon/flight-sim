import { expect, test } from "bun:test";
import { decodeState, encodeState, LanFlightLink, type NetAircraftState } from "../src/net/lanChannel";

const state: NetAircraftState = {
  x: 100, y: 200, z: -300, vx: 10, vy: -5, vz: 20,
  qx: 0, qy: 0, qz: 0, qw: 1, throttle: 0.5,
  map: "island", aircraft: "f22",
};

test("flight packets carry state, map, aircraft and sequence", () => {
  expect(decodeState(encodeState(state, 42))).toEqual({ state, sequence: 42 });
});

test("malformed and non-finite flight packets are rejected", () => {
  expect(decodeState(new ArrayBuffer(44))).toBeNull();
  const buffer = encodeState(state, 0);
  const view = new DataView(buffer);
  view.setFloat32(0, NaN, true);
  expect(decodeState(buffer)).toBeNull();
  view.setFloat32(0, 0, true);
  view.setUint8(48, 255);
  expect(decodeState(buffer)).toBeNull();
  view.setUint8(48, 1);
  view.setFloat32(36, 0, true);
  expect(decodeState(buffer)).toBeNull();
});

test("unordered channel discards older and duplicate packets, including across sequence wrap", () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, "RTCPeerConnection");
  let channel: RTCDataChannel;
  const pc = {
    createDataChannel(_label: string, options: RTCDataChannelInit) {
      expect(options).toEqual({ ordered: false, maxRetransmits: 0 });
      channel = { close() {} } as RTCDataChannel;
      return channel;
    },
    createOffer: async () => ({ type: "offer" as const, sdp: "test" }),
    setLocalDescription: async () => {},
    localDescription: { type: "offer", sdp: "test" },
    iceGatheringState: "complete",
    close() {},
  };
  Object.defineProperty(globalThis, "RTCPeerConnection", { configurable: true, value: class {
    constructor() { return pc; }
  } });
  const received: number[] = [];
  try {
    const link = new LanFlightLink({
      onState: (s) => received.push(s.x), onOpen() {}, onClose() {},
    });
    return link.createOfferJson().then(() => {
      const receive = (sequence: number, x: number) => channel.onmessage?.call(
        channel, { data: encodeState({ ...state, x }, sequence) } as MessageEvent
      );
      receive(0xfffffffe, 1);
      receive(0, 2);
      receive(0xffffffff, 3);
      receive(0, 4);
      receive(1, 5);
      expect(received).toEqual([1, 2, 5]);
      link.close();
    }).finally(() => {
      if (saved) Object.defineProperty(globalThis, "RTCPeerConnection", saved);
      else Reflect.deleteProperty(globalThis, "RTCPeerConnection");
    });
  } catch (error) {
    if (saved) Object.defineProperty(globalThis, "RTCPeerConnection", saved);
    else Reflect.deleteProperty(globalThis, "RTCPeerConnection");
    throw error;
  }
});
