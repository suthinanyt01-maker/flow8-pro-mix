export type EqBandType = 'lowshelf' | 'peaking' | 'highshelf';

export interface EqBand {
  /** Exact frequency in Hz (20..20000) */
  freq: number;
  /** Gain in dB (-15.0..+15.0) */
  gain: number;
  /** Official Behringer FLOW 8 Q / WIDTH (Fix8 Mode 6: 0.3 wide .. 10.0 narrow; default 0.8 on CH EQ, 1.0 on Bus 9-EQ) */
  width: number;
  type: EqBandType;
  /** Default ISO/factory frequency for quick reset */
  defaultFreq: number;
  defaultWidth: number;
  label: string;
}

export interface InputChannelState {
  id: string;
  /** MIDI channel 1..7 (BLE strip 0..6) */
  ch: number;
  name: string;
  customName: string;
  color: string;
  pre: boolean;
  phantomCapable: boolean;
  stereo: boolean;
  /** 0..127 (0 = OFF, 1..127 = -70..+10 dB) */
  level: number;
  /** 0..127 (64 = Center) */
  pan: number;
  mute: boolean;
  solo: boolean;
  /** 0..127 (-20..+60 dB) */
  gain: number;
  /** Exact Hz: 0 = OFF, 20..600 Hz */
  lowCutHz: number;
  /** 0..100 % */
  comp: number;
  phantom48v: boolean;
  /** CH 5/6 (id=in56) or CH 7/8 (id=in78) USB return routing */
  usbReturn: boolean;
  /** 4-band input EQ */
  eq: EqBand[];
  sends: {
    mon1: number;
    mon2: number;
    fx1: number;
    fx2: number;
  };
}

export type BusId = 'main' | 'mon1' | 'mon2' | 'fx1' | 'fx2';

export interface BusState {
  id: BusId;
  /** MIDI channel: main=8, mon1=9, mon2=10, fx1=11, fx2=12 */
  ch: number;
  /** BLE address: main=0x0f, mon1=0x0a, mon2=0x0b, fx1=0x0c, fx2=0x0d */
  bleId: number;
  name: string;
  /** 0..127 */
  level: number;
  /** MAIN only: 0..127 (64 = C) */
  balance: number;
  /** MAIN / MON1 / MON2: 0..127 (-30..0 dB) */
  limiter: number;
  /** 9-band EQ for MAIN / MON1 / MON2 */
  eq: EqBand[];
}

export interface FxSlotState {
  id: 'fx1' | 'fx2';
  /** MIDI channel: 14 or 15 */
  slotCh: number;
  /** BLE address: 0x0c or 0x0d */
  bleId: number;
  /** Preset 1..16 */
  preset: number;
  /** 0..100 % */
  param1: number;
  /** Option A (false) / Option B (true) */
  param2: boolean;
}

export interface MixerState {
  inputs: InputChannelState[];
  buses: Record<BusId, BusState>;
  fx: Record<'fx1' | 'fx2', FxSlotState>;
  fxMute: boolean;
  tempoBpm: number;
  activeSnapshot: number | null;
  snapshotNames: string[];
}

export interface SavedScene {
  id: string;
  name: string;
  updatedAt: string;
  state: MixerState;
}

export interface EqPreset {
  id: string;
  name: string;
  custom?: boolean;
  lowCutHz: number;
  bands: { freq: number; gain: number; width: number; type: EqBandType }[];
}

export type BleStatus = 'unsupported' | 'off' | 'connecting' | 'pairing' | 'connected';
export type MidiStatus = 'unsupported' | 'off' | 'connected';

export interface LogEntry {
  id: number;
  time: string;
  dir: 'tx' | 'rx' | 'info' | 'err';
  transport: 'ble' | 'midi' | 'rta' | 'sys';
  text: string;
}

export type MixLayer = 'main' | 'mon1' | 'mon2' | 'fx1' | 'fx2';
export type AppView = 'mix' | 'channel' | 'busEq' | 'fx' | 'snapshots';
