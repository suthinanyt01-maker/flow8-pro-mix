import {
  BLE_TABLES,
  bleByteToWidth,
  bleToEqDb,
  dbToGain,
  dbToLevel,
  dbToLimiter,
  eqDbToBle,
  gainToDb,
  levelToDb,
  levelToFaderPos,
  limiterToDb,
  widthToBleByte,
} from './constants';
import type { BusId, EqBandType } from './types';

export const BLE_SERVICE = '14839ad4-8d7e-415c-9a42-167340cf2339';
export const BLE_CHAR = '0034594a-a8e7-4b1a-a6b1-cd5243059a57';

type TableKind = keyof typeof BLE_TABLES;

/**
 * Exact 256-entry Mode 3 fader/meter dB LUT extracted from Behringer's `libcom_musicgroup_xairbt.so`
 */
export const FADER_DB_LUT: number[] = [
  -144.0, -88.12, -86.24, -84.35, -82.47, -80.59, -78.71, -76.82,
  -74.94, -73.06, -71.18, -69.29, -67.41, -65.53, -63.65, -61.76,
  -59.96, -59.33, -58.71, -58.08, -57.45, -56.82, -56.20, -55.57,
  -54.94, -54.31, -53.69, -53.06, -52.43, -51.80, -51.18, -50.55,
  -49.92, -49.29, -48.67, -48.04, -47.41, -46.78, -46.16, -45.53,
  -44.90, -44.27, -43.65, -43.02, -42.39, -41.76, -41.14, -40.51,
  -39.88, -39.25, -38.63, -38.00, -37.37, -36.75, -36.12, -35.49,
  -34.86, -34.24, -33.61, -32.98, -32.35, -31.73, -31.10, -30.47,
  -29.92, -29.61, -29.29, -28.98, -28.67, -28.35, -28.04, -27.73,
  -27.41, -27.10, -26.78, -26.47, -26.16, -25.84, -25.53, -25.22,
  -24.90, -24.59, -24.27, -23.96, -23.65, -23.33, -23.02, -22.71,
  -22.39, -22.08, -21.76, -21.45, -21.14, -20.82, -20.51, -20.20,
  -19.88, -19.57, -19.25, -18.94, -18.63, -18.31, -18.00, -17.69,
  -17.37, -17.06, -16.75, -16.43, -16.12, -15.80, -15.49, -15.18,
  -14.86, -14.55, -14.24, -13.92, -13.61, -13.29, -12.98, -12.67,
  -12.35, -12.04, -11.73, -11.41, -11.10, -10.78, -10.47, -10.16,
  -9.92, -9.76, -9.61, -9.45, -9.29, -9.14, -8.98, -8.82,
  -8.67, -8.51, -8.35, -8.20, -8.04, -7.88, -7.73, -7.57,
  -7.41, -7.25, -7.10, -6.94, -6.78, -6.63, -6.47, -6.31,
  -6.16, -6.00, -5.84, -5.69, -5.53, -5.37, -5.22, -5.06,
  -4.90, -4.75, -4.59, -4.43, -4.27, -4.12, -3.96, -3.80,
  -3.65, -3.49, -3.33, -3.18, -3.02, -2.86, -2.71, -2.55,
  -2.39, -2.24, -2.08, -1.92, -1.76, -1.61, -1.45, -1.29,
  -1.14, -0.98, -0.82, -0.67, -0.51, -0.35, -0.20, 0.0,
  0.12, 0.27, 0.43, 0.59, 0.75, 0.90, 1.06, 1.22,
  1.37, 1.53, 1.69, 1.84, 2.00, 2.16, 2.31, 2.47,
  2.63, 2.78, 2.94, 3.10, 3.25, 3.41, 3.57, 3.73,
  3.88, 4.04, 4.20, 4.35, 4.51, 4.67, 4.82, 4.98,
  5.14, 5.29, 5.45, 5.61, 5.76, 5.92, 6.08, 6.24,
  6.39, 6.55, 6.71, 6.86, 7.02, 7.18, 7.33, 7.49,
  7.65, 7.80, 7.96, 8.12, 8.27, 8.43, 8.59, 8.75,
  8.90, 9.06, 9.22, 9.37, 9.53, 9.69, 9.84, 10.0,
];

export function decodeMeterByteToNorm(b: number): number {
  const db = FADER_DB_LUT[Math.max(0, Math.min(255, b))];
  if (db <= -60) return 0;
  // Align meter bar height with the console fader dB scale (-60 .. +10 dB)
  return Math.max(0, Math.min(1, levelToFaderPos(dbToLevel(Math.min(10, db)))));
}

/**
 * Decode 0x22 MeterUpdate payload (12 channel bytes for our 0x21 request:
 * 0x40 CH1, 0x41 CH2, 0x42 CH3, 0x43 CH4,
 * 0xC4 CH5/6 L+R, 0xC5 CH7/8 L+R, 0xC6 USB/BT L+R, 0xCF MAIN L+R).
 * Returns 8 normalized meter levels: [CH1, CH2, CH3, CH4, CH5/6, CH7/8, USB/BT, MAIN].
 */
export function decodeMeterUpdate(raw: number[]): number[] {
  if (raw.length < 12) return Array(8).fill(0);
  const stereoMax = (a: number, b: number) => Math.max(decodeMeterByteToNorm(a), decodeMeterByteToNorm(b));
  return [
    decodeMeterByteToNorm(raw[0]),     // CH 1
    decodeMeterByteToNorm(raw[1]),     // CH 2
    decodeMeterByteToNorm(raw[2]),     // CH 3
    decodeMeterByteToNorm(raw[3]),     // CH 4
    stereoMax(raw[4], raw[5]),         // CH 5/6 (L, R)
    stereoMax(raw[6], raw[7]),         // CH 7/8 (L, R)
    stereoMax(raw[8], raw[9]),         // USB/BT (L, R)
    stereoMax(raw[10], raw[11]),       // MAIN (L, R)
  ];
}

function faderByteToMidi(b: number): number {
  const db = FADER_DB_LUT[Math.max(0, Math.min(255, b))];
  return db <= -70 ? 0 : dbToLevel(db);
}

function midiToFaderByte(v: number): number {
  if (v <= 0) return 0;
  const db = levelToDb(Math.min(127, v));
  if (db <= FADER_DB_LUT[0]) return 0;
  if (db >= FADER_DB_LUT[255]) return 255;
  let best = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < 256; i++) {
    const diff = Math.abs(FADER_DB_LUT[i] - db);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = i;
    }
  }
  return best;
}

function halfDbToFloat(b: number): number {
  return b / 2.0 - 60.0;
}

function floatToHalfDb(db: number): number {
  return Math.max(0, Math.min(255, Math.round((db + 60.0) * 2.0)));
}

function panByteToMidi(b: number): number {
  const p = Math.max(-127, Math.min(127, b - 127)) / 127.0;
  return Math.max(0, Math.min(127, Math.round(64 + p * (p < 0 ? 64 : 63))));
}

function midiToPanByte(v: number): number {
  const p = (v - 64) / (v < 64 ? 64 : 63);
  return Math.max(0, Math.min(254, Math.round(p * 127) + 127));
}

export function frame(...bytes: number[]): Uint8Array {
  const sum = bytes.reduce((acc, b) => acc + b, 0) & 0xff;
  return new Uint8Array([...bytes, sum]);
}

export const toBle = (kind: TableKind, midiVal: number): number =>
  BLE_TABLES[kind][Math.max(0, Math.min(127, Math.round(midiVal)))];

export function fromBle(kind: TableKind, bleByte: number): number {
  const table = BLE_TABLES[kind];
  let best = 0;
  let bestDiff = Infinity;
  for (let m = 0; m < 128; m++) {
    const d = Math.abs(table[m] - bleByte);
    if (d < bestDiff) {
      bestDiff = d;
      best = m;
    }
  }
  return best;
}

const BUS_BLE_ID: Record<BusId, number> = {
  main: 0x0f,
  mon1: 0x0a,
  mon2: 0x0b,
  fx1: 0x0c,
  fx2: 0x0d,
};

const BLE_ID_TO_BUS: Record<number, BusId> = {
  0x0f: 'main',
  0x0a: 'mon1',
  0x0b: 'mon2',
  0x0c: 'fx1',
  0x0d: 'fx2',
};

const SEND_BLE_TARGET: Record<'mon1' | 'mon2' | 'fx1' | 'fx2', number> = {
  mon1: 0x0a,
  mon2: 0x0b,
  fx1: 0x0c,
  fx2: 0x0d,
};

// ---- Official Bit-Exact BLE Encoders ----

export const encodeInputLevel = (ch: number, v: number) =>
  frame(0x06, 0x01, ch - 1, 0x0f, midiToFaderByte(v));

export const encodeInputSend = (ch: number, target: 'mon1' | 'mon2' | 'fx1' | 'fx2', v: number) =>
  frame(0x06, 0x01, ch - 1, SEND_BLE_TARGET[target], midiToFaderByte(v));

export const encodeInputPan = (ch: number, v: number) =>
  frame(0x00, 0x01, ch - 1, midiToPanByte(v));

export const encodeInputMute = (ch: number, muted: boolean) =>
  frame(0x08, 0x01, ch - 1, muted ? 1 : 0);

export const encodeInputSolo = (ch: number, soloed: boolean) =>
  frame(0x01, 0x01, ch - 1, soloed ? 1 : 0);

export const encodeInputGain = (ch: number, v: number) =>
  frame(0x02, 0x01, ch - 1, floatToHalfDb(gainToDb(v)));

/**
 * 0x04 ChannelHPF: [0x04, 0x01, id, on(bitflag 0/1), freqHi, freqLo, sum]
 */
export const encodeInputLowCutHz = (ch: number, hz: number) => {
  const isOn = hz >= 20 ? 1 : 0;
  const f = isOn ? Math.max(20, Math.min(600, Math.round(hz))) : 20;
  return frame(0x04, 0x01, ch - 1, isOn, (f >> 8) & 0xff, f & 0xff);
};

export const encodeInputComp = (ch: number, pct: number) =>
  frame(0x13, 0x01, ch - 1, Math.max(0, Math.min(255, Math.round((pct / 100) * 255))));

export const encodePhantom48v = (ch: number, on: boolean) =>
  frame(0x15, 0x01, ch - 1, on ? 1 : 0);

export const encodeUsbReturn = (ch: number, on: boolean) =>
  frame(0x25, 0x01, ch === 5 ? 0x09 : 0x0a, 0x01, on ? 1 : 0);

/** 0x05 ChannelLabel: saves channel name directly inside FLOW 8 hardware */
export const encodeChannelLabel = (ch: number, text: string, icon = 0) => {
  const bytes = Array.from(new TextEncoder().encode(text.slice(0, 16)));
  return frame(0x05, 0x01, ch - 1, (icon >> 8) & 0xff, icon & 0xff, bytes.length, ...bytes);
};

/**
 * 0x09 ChannelPEQ: [0x09, 0x01, id, peq_id, freqHi, freqLo, q(mode6), gain(mode4), sum]
 */
export const encodeInputEqBand = (
  ch: number,
  bandIndex: number,
  freqHz: number,
  q: number,
  type: EqBandType,
  gainDb: number,
) => {
  const f = Math.max(20, Math.min(20000, Math.round(freqHz)));
  const qByte = widthToBleByte(q, type);
  const gByte = eqDbToBle(gainDb);
  return frame(0x09, 0x01, ch - 1, bandIndex & 0x03, (f >> 8) & 0xff, f & 0xff, qByte, gByte);
};

export const encodeBusLevel = (bus: BusId, v: number) => {
  const b = BUS_BLE_ID[bus];
  return frame(0x06, 0x01, b, b, midiToFaderByte(v));
};

export const encodeMainBalance = (v: number) =>
  frame(0x00, 0x01, 0x0f, midiToPanByte(v));

export const encodeBusLimiter = (bus: BusId, v: number) =>
  frame(0x14, 0x01, BUS_BLE_ID[bus], floatToHalfDb(limiterToDb(v)));

/**
 * 0x03 ChannelGEQ: [0x03, 0x01, id, geq_id, freqHi, freqLo, q(mode6), gain(mode4), sum]
 */
export const encodeBusEqBand = (
  bus: BusId,
  bandIndex: number,
  freqHz: number,
  q: number,
  gainDb: number,
) => {
  const f = Math.max(20, Math.min(20000, Math.round(freqHz)));
  const qByte = widthToBleByte(q, 'peaking');
  const gByte = eqDbToBle(gainDb);
  return frame(0x03, 0x01, BUS_BLE_ID[bus], bandIndex & 0x0f, (f >> 8) & 0xff, f & 0xff, qByte, gByte);
};

export const encodeFxPreset = (fxId: 'fx1' | 'fx2', preset1to16: number) =>
  frame(0x31, 0x01, fxId === 'fx1' ? 0x0c : 0x0d, Math.max(0, Math.min(15, preset1to16 - 1)));

export const encodeFxParams = (fxId: 'fx1' | 'fx2', param1Pct: number, param2On: boolean) =>
  frame(
    0x11,
    0x01,
    fxId === 'fx1' ? 0x0c : 0x0d,
    Math.max(0, Math.min(100, Math.round(param1Pct))),
    param2On ? 1 : 0,
    0x00,
    0x01, // enable_main=1
  );

export const encodeFxMute = (muted: boolean): Uint8Array[] => [
  frame(0x08, 0x01, 0x0c, muted ? 1 : 0),
  frame(0x08, 0x01, 0x0d, muted ? 1 : 0),
];

/** 0x40 FXTempo: uint16_be (big-endian) */
export const encodeFxTempo = (bpm: number) => {
  const clamped = Math.max(50, Math.min(250, Math.round(bpm)));
  return frame(0x40, 0x01, (clamped >> 8) & 0xff, clamped & 0xff);
};

export const encodeSnapshotLoad = (n1to16: number) =>
  frame(0x20, 0x01, (n1to16 - 1) & 0x0f);

/** 0x19 SnapshotSave: saves current mixer state into hardware snapshot slot 1..15 */
export const encodeSnapshotSave = (n1to15: number, name: string) => {
  const bytes = Array.from(new TextEncoder().encode(name.slice(0, 20)));
  return frame(0x19, 0x01, (n1to15 - 1) & 0x0f, bytes.length, ...bytes);
};

export const encodeMeterRequest = () =>
  frame(0x21, 0x01, 0x08, 0x40, 0x41, 0x42, 0x43, 0xc4, 0xc5, 0xc6, 0xcf, 0, 0, 0, 0, 0, 0, 0);

// ---- Decoded Hardware Updates ----

export type HardwareUpdate =
  | { kind: 'inputLevel'; ch: number; value: number }
  | { kind: 'inputSend'; ch: number; target: 'mon1' | 'mon2' | 'fx1' | 'fx2'; value: number }
  | { kind: 'inputPan'; ch: number; value: number }
  | { kind: 'inputMute'; ch: number; value: boolean }
  | { kind: 'inputSolo'; ch: number; value: boolean }
  | { kind: 'inputGain'; ch: number; value: number }
  | { kind: 'inputLowCut'; ch: number; hz: number }
  | { kind: 'inputComp'; ch: number; pct: number }
  | { kind: 'inputPhantom'; ch: number; on: boolean }
  | { kind: 'inputUsbReturn'; ch: number; on: boolean }
  | { kind: 'inputLabel'; ch: number; text: string }
  | { kind: 'inputEq'; ch: number; band: number; freq?: number; width?: number; eqType?: EqBandType; gainDb: number }
  | { kind: 'busLevel'; bus: BusId; value: number }
  | { kind: 'mainBalance'; value: number }
  | { kind: 'busLimiter'; bus: BusId; value: number }
  | { kind: 'busEq'; bus: BusId; band: number; freq?: number; width?: number; gainDb: number }
  | { kind: 'fxParams'; fx: 'fx1' | 'fx2'; param1: number; param2: boolean }
  | { kind: 'fxPreset'; fx: 'fx1' | 'fx2'; preset: number }
  | { kind: 'fxMute'; muted: boolean }
  | { kind: 'tempo'; bpm: number }
  | { kind: 'activeSnapshot'; slot: number | null };

export function decodeBleNotification(d: Uint8Array): HardwareUpdate[] {
  if (d.length < 4) return [];
  const t = d[0];
  const id = d[2];
  const inCh = id <= 6 ? id + 1 : 0;
  const bus = BLE_ID_TO_BUS[id];

  switch (t) {
    case 0x06: {
      const target = d[3];
      const v = faderByteToMidi(d[4]);
      if (inCh) {
        if (target === 0x0f) return [{ kind: 'inputLevel', ch: inCh, value: v }];
        if (target === 0x0a) return [{ kind: 'inputSend', ch: inCh, target: 'mon1', value: v }];
        if (target === 0x0b) return [{ kind: 'inputSend', ch: inCh, target: 'mon2', value: v }];
        if (target === 0x0c) return [{ kind: 'inputSend', ch: inCh, target: 'fx1', value: v }];
        if (target === 0x0d) return [{ kind: 'inputSend', ch: inCh, target: 'fx2', value: v }];
      } else if (bus && target === id) {
        return [{ kind: 'busLevel', bus, value: v }];
      }
      return [];
    }
    case 0x00:
      if (inCh) return [{ kind: 'inputPan', ch: inCh, value: panByteToMidi(d[3]) }];
      if (id === 0x0f) return [{ kind: 'mainBalance', value: panByteToMidi(d[3]) }];
      return [];
    case 0x08:
      if (inCh) return [{ kind: 'inputMute', ch: inCh, value: (d[3] & 0x01) !== 0 }];
      if (id === 0x0c || id === 0x0d) return [{ kind: 'fxMute', muted: (d[3] & 0x01) !== 0 }];
      return [];
    case 0x01:
      return inCh ? [{ kind: 'inputSolo', ch: inCh, value: (d[3] & 0x01) !== 0 }] : [];
    case 0x02:
      return inCh ? [{ kind: 'inputGain', ch: inCh, value: dbToGain(halfDbToFloat(d[3])) }] : [];
    case 0x04: {
      if (!inCh || d.length < 6) return [];
      const isOn = (d[3] & 0x01) !== 0;
      const hz = (d[4] << 8) | d[5];
      return [{ kind: 'inputLowCut', ch: inCh, hz: isOn ? Math.max(20, Math.min(600, hz)) : 0 }];
    }
    case 0x05: {
      if (!inCh || d.length < 6) return [];
      const len = d[5];
      if (6 + len <= d.length - 1) {
        const text = new TextDecoder().decode(d.slice(6, 6 + len));
        return [{ kind: 'inputLabel', ch: inCh, text }];
      }
      return [];
    }
    case 0x13:
      return inCh ? [{ kind: 'inputComp', ch: inCh, pct: Math.round((d[3] / 255) * 100) }] : [];
    case 0x15:
      return inCh ? [{ kind: 'inputPhantom', ch: inCh, on: (d[3] & 0x01) !== 0 }] : [];
    case 0x25: {
      if (d.length < 5) return [];
      if (d[2] === 0x09) return [{ kind: 'inputUsbReturn', ch: 5, on: d[4] !== 0 }];
      if (d[2] === 0x0a) return [{ kind: 'inputUsbReturn', ch: 6, on: d[4] !== 0 }];
      return [];
    }
    case 0x09: {
      if (!inCh || d.length < 8 || d[3] > 3) return [];
      const band = d[3];
      const freq = (d[4] << 8) | d[5];
      const isShelf = d[6] === 0 && (band === 0 || band === 3);
      const eqType: EqBandType = isShelf ? (band === 0 ? 'lowshelf' : 'highshelf') : 'peaking';
      const width = d[6] === 0 ? undefined : bleByteToWidth(d[6]);
      return [{
        kind: 'inputEq',
        ch: inCh,
        band,
        freq: freq >= 20 && freq <= 20000 ? freq : undefined,
        width,
        eqType,
        gainDb: bleToEqDb(d[7]),
      }];
    }
    case 0x03: {
      if (!bus || d.length < 8 || d[3] > 8) return [];
      const freq = (d[4] << 8) | d[5];
      const width = d[6] === 0 ? undefined : bleByteToWidth(d[6]);
      return [{
        kind: 'busEq',
        bus,
        band: d[3],
        freq: freq >= 20 && freq <= 20000 ? freq : undefined,
        width,
        gainDb: bleToEqDb(d[7]),
      }];
    }
    case 0x14:
      return bus ? [{ kind: 'busLimiter', bus, value: dbToLimiter(halfDbToFloat(d[3])) }] : [];
    case 0x11: {
      const fx = id === 0x0c ? 'fx1' : id === 0x0d ? 'fx2' : null;
      return fx ? [{ kind: 'fxParams', fx, param1: Math.min(100, d[3]), param2: d[4] !== 0 }] : [];
    }
    case 0x31: {
      const fx = id === 0x0c ? 'fx1' : id === 0x0d ? 'fx2' : null;
      return fx ? [{ kind: 'fxPreset', fx, preset: d[3] + 1 }] : [];
    }
    case 0x40: {
      if (d.length < 4) return [];
      const bpm = (d[2] << 8) | d[3];
      return bpm >= 40 && bpm <= 300 ? [{ kind: 'tempo', bpm }] : [];
    }
    case 0x25: {
      // Setting: [0x25, 0x01, tag, len, val, sum]
      if (d.length < 5) return [];
      const tag = d[2];
      const val = d[4] !== 0;
      if (tag === 0x09) return [{ kind: 'inputUsbReturn', ch: 5, on: val }];
      if (tag === 0x0a) return [{ kind: 'inputUsbReturn', ch: 6, on: val }];
      return [];
    }
  }
  return [];
}

// ---- Exact Sequential WireReader for 0x38 MixerState Dump ----

class WireReader {
  private pos = 0;
  private bitBuf = 0;
  private bitPos = 8;
  private data: Uint8Array;

  constructor(data: Uint8Array) {
    this.data = data;
  }

  get remaining() {
    return this.data.length - this.pos;
  }

  flushBits() {
    this.bitPos = 8;
  }

  u8(): number {
    this.flushBits();
    return this.pos < this.data.length ? this.data[this.pos++] : 0;
  }

  i8(): number {
    const v = this.u8();
    return v > 127 ? v - 256 : v;
  }

  u16be(): number {
    this.flushBits();
    const hi = this.u8();
    const lo = this.u8();
    return (hi << 8) | lo;
  }

  u32be(): number {
    this.flushBits();
    const b0 = this.u8();
    const b1 = this.u8();
    const b2 = this.u8();
    const b3 = this.u8();
    return ((b0 << 24) | (b1 << 16) | (b2 << 8) | b3) >>> 0;
  }

  bit(): boolean {
    if (this.bitPos >= 8) {
      this.bitBuf = this.pos < this.data.length ? this.data[this.pos++] : 0;
      this.bitPos = 0;
    }
    const res = ((this.bitBuf >> this.bitPos) & 1) !== 0;
    this.bitPos++;
    return res;
  }

  str(): string {
    this.flushBits();
    const len = this.u8();
    const end = Math.min(this.data.length, this.pos + len);
    const txt = new TextDecoder().decode(this.data.slice(this.pos, end));
    this.pos = end;
    return txt;
  }
}

/**
 * Decode full 0x38 MixerState payload (struct-exact from `libcom_musicgroup_xairbt.so`):
 * Reads ALL 7 inputs (incl. custom PEQ freq + Q + label), 3 outputs (incl. custom GEQ freq + Q),
 * 2 FX channels, USB routing, tempo, and active snapshot!
 */
export function decodeBleDump(d: Uint8Array): HardwareUpdate[] {
  const out: HardwareUpdate[] = [];
  if (d.length < 180) return out;
  const r = new WireReader(d);

  // 1. 7 InputChannelState records
  for (let i = 0; i < 7; i++) {
    if (r.remaining < 24) return out;
    const id = r.u8();
    const ch = id <= 6 ? id + 1 : i + 1;
    const muted = r.bit();
    const hpfOn = r.bit();
    /* phase */ r.bit();
    const phantom = r.bit();
    /* connected_l */ r.bit();
    /* connected_r */ r.bit();
    const solo = r.bit();
    /* reserved */ r.bit();
    const gainDb = halfDbToFloat(r.u8());
    const compPct = Math.round((r.u8() / 255) * 100);
    const hpfFreq = r.u16be();
    const panMidi = panByteToMidi(r.u8());

    const peqGain = [0, 0, 0, 0].map(() => bleToEqDb(r.u8()));
    const peqFreq = [0, 0, 0, 0].map(() => r.u16be());
    const peqQBytes = [0, 0, 0, 0].map(() => r.u8());

    // ChannelLabel: id, icon(u16be), text(u8len)
    r.u8();
    r.u16be();
    const labelText = r.str();

    out.push({ kind: 'inputMute', ch, value: muted });
    out.push({ kind: 'inputSolo', ch, value: solo });
    if (ch <= 2) out.push({ kind: 'inputPhantom', ch, on: phantom });
    if (ch <= 6) {
      out.push({ kind: 'inputGain', ch, value: dbToGain(gainDb) });
      out.push({ kind: 'inputComp', ch, pct: compPct });
      out.push({ kind: 'inputLowCut', ch, hz: hpfOn ? Math.max(20, Math.min(600, hpfFreq)) : 0 });
    }
    out.push({ kind: 'inputPan', ch, value: panMidi });
    if (labelText.trim()) out.push({ kind: 'inputLabel', ch, text: labelText });

    for (let b = 0; b < 4; b++) {
      const qByte = peqQBytes[b];
      const isShelf = qByte === 0 && (b === 0 || b === 3);
      const eqType: EqBandType = isShelf ? (b === 0 ? 'lowshelf' : 'highshelf') : 'peaking';
      const width = qByte === 0 ? undefined : bleByteToWidth(qByte);
      out.push({
        kind: 'inputEq',
        ch,
        band: b,
        freq: peqFreq[b] >= 20 && peqFreq[b] <= 20000 ? peqFreq[b] : undefined,
        width,
        eqType,
        gainDb: peqGain[b],
      });
    }
  }

  // 2. 3 OutputChannelState records (MON1=0x0a, MON2=0x0b, MAIN=0x0f — order read by id!)
  for (let i = 0; i < 3; i++) {
    if (r.remaining < 48) return out;
    const id = r.u8();
    const bus: BusId = BLE_ID_TO_BUS[id] || (i === 0 ? 'main' : i === 1 ? 'mon1' : 'mon2');
    /* muted */ r.bit();
    /* solo */ r.bit();
    const volMidi = faderByteToMidi(r.u8());
    const panMidi = panByteToMidi(r.u8());
    const limMidi = dbToLimiter(halfDbToFloat(r.u8()));

    const inGains = Array.from({ length: 7 }, () => faderByteToMidi(r.u8()));
    const geqGain = Array.from({ length: 9 }, () => bleToEqDb(r.u8()));
    const geqFreq = Array.from({ length: 9 }, () => r.u16be());
    const geqQBytes = Array.from({ length: 9 }, () => r.u8());
    /* delay */ r.u32be();

    out.push({ kind: 'busLevel', bus, value: volMidi });
    if (bus === 'main') out.push({ kind: 'mainBalance', value: panMidi });
    out.push({ kind: 'busLimiter', bus, value: limMidi });

    for (let s = 0; s < 7; s++) {
      if (bus === 'main') out.push({ kind: 'inputLevel', ch: s + 1, value: inGains[s] });
      else if (bus === 'mon1' || bus === 'mon2') out.push({ kind: 'inputSend', ch: s + 1, target: bus, value: inGains[s] });
    }

    for (let b = 0; b < 9; b++) {
      const qByte = geqQBytes[b];
      out.push({
        kind: 'busEq',
        bus,
        band: b,
        freq: geqFreq[b] >= 20 && geqFreq[b] <= 20000 ? geqFreq[b] : undefined,
        width: qByte === 0 ? undefined : bleByteToWidth(qByte),
        gainDb: geqGain[b],
      });
    }
  }

  // 3. 2 FxChannelState records (FX1=0x0c, FX2=0x0d)
  let anyFxMuted = false;
  for (let i = 0; i < 2; i++) {
    if (r.remaining < 17) return out;
    const id = r.u8();
    const fx: 'fx1' | 'fx2' = id === 0x0d ? 'fx2' : 'fx1';
    const muted = r.bit();
    /* enable_main */ r.bit();
    /* enable_mon1 */ r.bit();
    /* enable_mon2 */ r.bit();
    if (muted) anyFxMuted = true;
    const volMidi = faderByteToMidi(r.u8());
    /* pan */ r.u8();
    const val1 = Math.min(100, r.u8());
    const val2 = r.u8() !== 0;
    /* val3 */ r.u8();
    const preset = Math.max(1, Math.min(16, r.u8() + 1));
    const inGains = Array.from({ length: 7 }, () => faderByteToMidi(r.u8()));
    /* aux gains */ r.u8(); r.u8();

    out.push({ kind: 'busLevel', bus: fx, value: volMidi });
    out.push({ kind: 'fxParams', fx, param1: val1, param2: val2 });
    out.push({ kind: 'fxPreset', fx, preset });
    for (let s = 0; s < 7; s++) {
      out.push({ kind: 'inputSend', ch: s + 1, target: fx, value: inGains[s] });
    }
  }
  out.push({ kind: 'fxMute', muted: anyFxMuted });

  // 4. Global mixer flags + tempo + active snapshot
  if (r.remaining >= 7) {
    /* headphone_volume_db */ r.u8();
    /* btusb */ r.bit();
    /* phones_only */ r.bit();
    /* foot_pedal_switch */ r.bit();
    /* mute_inputs */ r.bit();
    /* usb_streaming_mode */ r.bit();
    const ch56Usb = r.bit();
    const ch78Usb = r.bit();
    /* mon_stereo_link */ r.bit();
    /* hp_use_mon */ r.bit();
    /* hp_use_post */ r.bit();
    /* main_10dbv_pad */ r.bit();
    /* mon_10dbv_pad */ r.bit();
    /* mon_use_post */ r.bit();
    const fxTempo = r.u16be();
    /* selected_output_channel */ r.u8();
    const lastSnap = r.i8();

    out.push({ kind: 'inputUsbReturn', ch: 5, on: ch56Usb });
    out.push({ kind: 'inputUsbReturn', ch: 6, on: ch78Usb });
    if (fxTempo >= 50 && fxTempo <= 250) out.push({ kind: 'tempo', bpm: fxTempo });
    out.push({ kind: 'activeSnapshot', slot: lastSnap >= 0 && lastSnap < 15 ? lastSnap + 1 : null });
  }

  return out;
}

export function decodeSnapshotNames(d: Uint8Array): string[] {
  const names: string[] = [];
  let i = 2;
  while (i < d.length - 1) {
    const len = d[i++];
    if (i + len > d.length - 1) break;
    names.push(new TextDecoder().decode(d.slice(i, i + len)));
    i += len;
  }
  return names;
}
