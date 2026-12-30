import type { BusState, EqBand, EqPreset, InputChannelState, MixerState } from './types';

// Calibrated MIDI (0..127) -> BLE byte lookup tables measured on Behringer FLOW 8 hardware
export const BLE_TABLES = {
  level: [0, 10, 11, 11, 11, 12, 12, 12, 13, 13, 13, 14, 14, 14, 15, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 66, 68, 70, 72, 74, 76, 78, 80, 82, 84, 86, 88, 90, 92, 94, 96, 98, 100, 102, 104, 106, 108, 110, 112, 114, 116, 118, 120, 122, 124, 126, 130, 134, 138, 142, 146, 150, 154, 158, 162, 166, 170, 174, 178, 182, 186, 190, 194, 198, 202, 206, 210, 214, 218, 222, 226, 230, 234, 238, 242, 246, 250, 255],
  pan: [0, 0, 2, 4, 6, 6, 10, 10, 14, 16, 18, 20, 20, 24, 26, 28, 30, 32, 34, 36, 38, 40, 42, 44, 46, 48, 50, 52, 54, 56, 58, 60, 62, 64, 66, 68, 70, 72, 74, 76, 78, 80, 82, 84, 86, 86, 90, 92, 94, 96, 96, 100, 102, 104, 106, 108, 110, 110, 114, 116, 118, 120, 122, 124, 127, 129, 131, 133, 135, 135, 139, 141, 143, 145, 147, 149, 151, 153, 155, 157, 159, 161, 163, 165, 167, 169, 171, 173, 175, 177, 179, 181, 183, 185, 187, 189, 191, 193, 195, 197, 199, 201, 201, 205, 207, 207, 211, 213, 215, 215, 219, 221, 223, 225, 227, 229, 231, 233, 235, 237, 239, 241, 243, 245, 247, 249, 251, 254],
  eq: [0, 0, 2, 4, 6, 6, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 34, 36, 38, 40, 42, 44, 46, 48, 50, 52, 54, 56, 58, 60, 62, 65, 67, 69, 71, 73, 75, 77, 79, 81, 83, 85, 87, 89, 91, 93, 95, 97, 99, 101, 103, 105, 107, 109, 111, 113, 113, 117, 119, 121, 123, 125, 127, 129, 131, 133, 133, 137, 139, 141, 143, 145, 147, 149, 151, 153, 155, 157, 157, 161, 163, 165, 167, 169, 171, 173, 175, 177, 179, 181, 183, 185, 187, 189, 192, 194, 196, 198, 200, 202, 204, 206, 208, 210, 212, 214, 216, 218, 220, 222, 224, 226, 228, 230, 232, 234, 236, 238, 238, 242, 244, 246, 248, 250, 252, 254],
  gain: [80, 81, 83, 84, 85, 86, 88, 89, 90, 91, 91, 94, 95, 96, 98, 98, 100, 101, 103, 104, 105, 106, 108, 109, 110, 111, 113, 114, 115, 117, 118, 118, 118, 122, 122, 122, 125, 127, 128, 129, 130, 132, 132, 134, 135, 137, 138, 139, 140, 142, 143, 144, 146, 147, 148, 148, 151, 152, 153, 154, 156, 157, 158, 159, 161, 162, 163, 164, 166, 167, 168, 169, 171, 172, 173, 173, 176, 177, 177, 180, 180, 182, 182, 185, 186, 187, 188, 190, 190, 192, 193, 195, 196, 197, 198, 200, 201, 202, 203, 205, 206, 207, 209, 210, 211, 212, 212, 212, 212, 217, 219, 220, 221, 222, 224, 224, 226, 226, 229, 230, 230, 232, 232, 235, 236, 236, 239, 240],
  lowcut: [0, 20, 20, 21, 21, 22, 23, 24, 24, 24, 26, 26, 26, 28, 28, 29, 29, 31, 32, 33, 34, 35, 36, 37, 37, 39, 40, 41, 42, 43, 43, 43, 43, 43, 43, 49, 51, 52, 55, 56, 58, 59, 61, 63, 64, 66, 68, 70, 72, 74, 76, 78, 80, 82, 84, 87, 89, 92, 94, 97, 99, 102, 105, 108, 111, 114, 117, 120, 123, 126, 130, 133, 137, 141, 145, 149, 153, 157, 161, 165, 165, 175, 179, 184, 189, 194, 200, 205, 211, 216, 222, 228, 234, 241, 247, 254, 261, 268, 275, 283, 291, 299, 307, 315, 324, 332, 341, 351, 360, 370, 380, 390, 401, 412, 423, 435, 446, 459, 471, 484, 497, 510, 524, 539, 553, 568, 584, 600],
  comp: [0, 2, 5, 7, 10, 12, 15, 17, 20, 22, 25, 28, 30, 33, 35, 38, 40, 43, 45, 48, 51, 53, 56, 58, 61, 63, 63, 68, 71, 73, 76, 79, 81, 84, 86, 89, 91, 94, 96, 99, 102, 104, 107, 109, 112, 114, 117, 119, 122, 124, 127, 130, 132, 135, 137, 140, 142, 145, 147, 150, 153, 153, 158, 160, 163, 165, 168, 170, 173, 175, 178, 181, 183, 186, 188, 191, 193, 196, 196, 201, 204, 206, 209, 211, 214, 216, 219, 221, 224, 226, 229, 232, 234, 237, 239, 242, 244, 247, 249, 252, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255],
  limiter: [60, 60, 61, 61, 62, 62, 63, 63, 64, 64, 65, 65, 65, 66, 67, 67, 68, 68, 69, 69, 69, 70, 70, 71, 71, 72, 72, 73, 73, 74, 74, 75, 75, 76, 76, 77, 77, 77, 78, 78, 79, 79, 80, 80, 81, 81, 81, 82, 83, 83, 84, 84, 85, 85, 86, 86, 86, 87, 87, 88, 88, 89, 89, 90, 90, 91, 91, 92, 92, 93, 93, 94, 94, 94, 95, 95, 95, 96, 97, 97, 98, 98, 99, 99, 100, 100, 100, 101, 102, 102, 103, 103, 103, 104, 104, 105, 105, 106, 106, 107, 107, 108, 108, 108, 109, 110, 110, 111, 111, 111, 112, 112, 113, 113, 114, 114, 115, 115, 116, 116, 117, 117, 118, 118, 119, 119, 120, 120],
  fxparam: [0, 1, 2, 3, 4, 5, 6, 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 17, 19, 20, 20, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 31, 33, 34, 35, 36, 37, 38, 39, 40, 40, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94, 95, 95, 97, 98, 99, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100],
} as const;

export const FX_PRESETS: Record<'fx1' | 'fx2', string[]> = {
  fx1: [
    'Ambience', 'Perc. Reverb 1', 'Perc. Reverb 2', 'Guitar Reverb 1', 'Guitar Reverb 2',
    'Chamber', 'Room', 'Concert', 'Church', 'Cathedral', 'Temple', 'Stadium',
    'Flanger', 'Soft Chorus', 'Warm Chorus', 'Deep Chorus',
  ],
  fx2: [
    'Delay 1/1', 'Delay 1/2', 'Delay 1/3', 'Delay 2/1', 'Echo 1/1', 'Echo 1/2', 'Echo 1/3',
    'Echo 2/1', 'Wide Echo', 'Ping Pong', 'Ping Pong 1/3', 'Ping Pong R>L',
    'Flanger', 'Soft Chorus', 'Warm Chorus', 'Deep Chorus',
  ],
};

const IV: [string, string, string] = ['Decay', 'Instrument', 'Vocal'];
const PRE: [string, string, string] = ['Decay', 'Pre-delay off', 'Pre-delay on'];
const MOD: [string, string, string] = ['Mod speed', 'Mono', 'Stereo'];
const CHO: [string, string, string] = ['Density', 'Trem off', 'Trem on'];
const DLY: [string, string, string] = ['Feedback', 'Dull', 'Bright'];
const ECH: [string, string, string] = ['Filter', 'Soft', 'Strong'];
const WID: [string, string, string] = ['Filter', 'Wide', 'Narrow'];

export const FX_PARAMS: Record<'fx1' | 'fx2', [string, string, string][]> = {
  fx1: [
    IV, ['Decay', 'Dull', 'Bright'], ['Decay', 'Dull', 'Bright'],
    ['Decay', 'Less bass', 'More bass'], ['Decay', 'Less bass', 'More bass'],
    PRE, IV, IV, IV, ['Decay', 'Small', 'Large'], PRE, PRE, MOD, CHO, CHO, CHO,
  ],
  fx2: [
    DLY, DLY, DLY, DLY, ECH, ECH, ECH, ECH, WID, WID, WID, WID, MOD, CHO, CHO, CHO,
  ],
};

export const BAND_COLORS = ['#f97316', '#facc15', '#22d3ee', '#a78bfa'];
export const GEQ_BAND_FREQS = [63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
export const GEQ_BAND_LABELS = ['63', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'];

export function createDefaultChannelEq(): EqBand[] {
  return [
    { freq: 100, gain: 0, width: 0.8, type: 'lowshelf', defaultFreq: 100, defaultWidth: 0.8, label: 'LOW' },
    { freq: 500, gain: 0, width: 0.8, type: 'peaking', defaultFreq: 500, defaultWidth: 0.8, label: 'LO-MID' },
    { freq: 2000, gain: 0, width: 0.8, type: 'peaking', defaultFreq: 2000, defaultWidth: 0.8, label: 'HI-MID' },
    { freq: 12000, gain: 0, width: 0.8, type: 'highshelf', defaultFreq: 12000, defaultWidth: 0.8, label: 'HIGH' },
  ];
}

export function createDefaultBusEq(): EqBand[] {
  return GEQ_BAND_FREQS.map((freq, idx) => ({
    freq,
    gain: 0,
    width: 1.0,
    type: 'peaking',
    defaultFreq: freq,
    defaultWidth: 1.0,
    label: GEQ_BAND_LABELS[idx],
  }));
}

export const BUILTIN_EQ_PRESETS: EqPreset[] = [
  {
    id: 'flat',
    name: 'Flat (รีเซ็ต)',
    lowCutHz: 0,
    bands: [
      { freq: 100, gain: 0, width: 0.8, type: 'lowshelf' },
      { freq: 500, gain: 0, width: 0.8, type: 'peaking' },
      { freq: 2000, gain: 0, width: 0.8, type: 'peaking' },
      { freq: 12000, gain: 0, width: 0.8, type: 'highshelf' },
    ],
  },
  {
    id: 'vocal-clear',
    name: 'Vocal Clear (ร้องใสชัด)',
    lowCutHz: 100,
    bands: [
      { freq: 120, gain: -2.0, width: 0.8, type: 'lowshelf' },
      { freq: 320, gain: -2.5, width: 2.2, type: 'peaking' },
      { freq: 3200, gain: 2.8, width: 1.4, type: 'peaking' },
      { freq: 10000, gain: 2.0, width: 0.8, type: 'highshelf' },
    ],
  },
  {
    id: 'vocal-warm',
    name: 'Vocal Warm (ร้องนุ่มอุ่น)',
    lowCutHz: 85,
    bands: [
      { freq: 180, gain: 1.5, width: 0.8, type: 'lowshelf' },
      { freq: 450, gain: -2.0, width: 2.0, type: 'peaking' },
      { freq: 2600, gain: 1.8, width: 1.2, type: 'peaking' },
      { freq: 11000, gain: 1.2, width: 0.8, type: 'highshelf' },
    ],
  },
  {
    id: 'acoustic-gtr',
    name: 'Acoustic Guitar',
    lowCutHz: 90,
    bands: [
      { freq: 140, gain: -1.5, width: 0.8, type: 'lowshelf' },
      { freq: 260, gain: -3.0, width: 2.5, type: 'peaking' },
      { freq: 4200, gain: 2.5, width: 1.4, type: 'peaking' },
      { freq: 12000, gain: 3.0, width: 0.8, type: 'highshelf' },
    ],
  },
  {
    id: 'speech',
    name: 'Speech / MC (พูดชัดเจน)',
    lowCutHz: 120,
    bands: [
      { freq: 150, gain: -3.0, width: 0.8, type: 'lowshelf' },
      { freq: 400, gain: -2.5, width: 2.0, type: 'peaking' },
      { freq: 2800, gain: 3.5, width: 1.6, type: 'peaking' },
      { freq: 8000, gain: 1.5, width: 0.8, type: 'highshelf' },
    ],
  },
  {
    id: 'kick-bass',
    name: 'Kick / Bass Punch',
    lowCutHz: 35,
    bands: [
      { freq: 80, gain: 3.5, width: 0.8, type: 'lowshelf' },
      { freq: 350, gain: -4.0, width: 2.4, type: 'peaking' },
      { freq: 2500, gain: 2.5, width: 1.5, type: 'peaking' },
      { freq: 10000, gain: -1.5, width: 0.8, type: 'highshelf' },
    ],
  },
];

export function createInitialMixerState(): MixerState {
  const inputs: InputChannelState[] = [
    { id: 'in1', ch: 1, name: 'CH 1', customName: 'Vocal 1', color: '#ef4444', pre: true, phantomCapable: true, stereo: false, level: 112, pan: 64, mute: false, solo: false, gain: 48, lowCutHz: 80, comp: 18, phantom48v: false, usbReturn: false, eq: createDefaultChannelEq(), sends: { mon1: 92, mon2: 0, fx1: 72, fx2: 0 } },
    { id: 'in2', ch: 2, name: 'CH 2', customName: 'Vocal 2', color: '#f97316', pre: true, phantomCapable: true, stereo: false, level: 104, pan: 64, mute: false, solo: false, gain: 44, lowCutHz: 80, comp: 15, phantom48v: false, usbReturn: false, eq: createDefaultChannelEq(), sends: { mon1: 84, mon2: 0, fx1: 68, fx2: 0 } },
    { id: 'in3', ch: 3, name: 'CH 3', customName: 'Acoustic', color: '#eab308', pre: true, phantomCapable: false, stereo: false, level: 108, pan: 58, mute: false, solo: false, gain: 38, lowCutHz: 90, comp: 12, phantom48v: false, usbReturn: false, eq: createDefaultChannelEq(), sends: { mon1: 78, mon2: 0, fx1: 54, fx2: 0 } },
    { id: 'in4', ch: 4, name: 'CH 4', customName: 'Guitar/Mic', color: '#22c55e', pre: true, phantomCapable: false, stereo: false, level: 96, pan: 70, mute: false, solo: false, gain: 32, lowCutHz: 0, comp: 0, phantom48v: false, usbReturn: false, eq: createDefaultChannelEq(), sends: { mon1: 0, mon2: 0, fx1: 0, fx2: 0 } },
    { id: 'in56', ch: 5, name: 'CH 5/6', customName: 'Keys L/R', color: '#06b6d4', pre: true, phantomCapable: false, stereo: true, level: 100, pan: 64, mute: false, solo: false, gain: 32, lowCutHz: 0, comp: 0, phantom48v: false, usbReturn: false, eq: createDefaultChannelEq(), sends: { mon1: 60, mon2: 0, fx1: 40, fx2: 0 } },
    { id: 'in78', ch: 6, name: 'CH 7/8', customName: 'Playback', color: '#3b82f6', pre: true, phantomCapable: false, stereo: true, level: 92, pan: 64, mute: false, solo: false, gain: 32, lowCutHz: 0, comp: 0, phantom48v: false, usbReturn: false, eq: createDefaultChannelEq(), sends: { mon1: 0, mon2: 0, fx1: 0, fx2: 0 } },
    { id: 'usb', ch: 7, name: 'USB/BT', customName: 'BT Audio', color: '#a855f7', pre: false, phantomCapable: false, stereo: true, level: 98, pan: 64, mute: false, solo: false, gain: 32, lowCutHz: 0, comp: 0, phantom48v: false, usbReturn: false, eq: createDefaultChannelEq(), sends: { mon1: 0, mon2: 0, fx1: 0, fx2: 0 } },
  ];

  const buses: Record<BusState['id'], BusState> = {
    main: { id: 'main', ch: 8, bleId: 0x0f, name: 'MAIN', level: 112, balance: 64, limiter: 120, eq: createDefaultBusEq() },
    mon1: { id: 'mon1', ch: 9, bleId: 0x0a, name: 'MON 1', level: 100, balance: 64, limiter: 120, eq: createDefaultBusEq() },
    mon2: { id: 'mon2', ch: 10, bleId: 0x0b, name: 'MON 2', level: 90, balance: 64, limiter: 120, eq: createDefaultBusEq() },
    fx1: { id: 'fx1', ch: 11, bleId: 0x0c, name: 'FX 1', level: 100, balance: 64, limiter: 127, eq: [] },
    fx2: { id: 'fx2', ch: 12, bleId: 0x0d, name: 'FX 2', level: 90, balance: 64, limiter: 127, eq: [] },
  };

  return {
    inputs,
    buses,
    fx: {
      fx1: { id: 'fx1', slotCh: 14, bleId: 0x0c, preset: 8, param1: 52, param2: true },
      fx2: { id: 'fx2', slotCh: 15, bleId: 0x0d, preset: 2, param1: 38, param2: false },
    },
    fxMute: false,
    tempoBpm: 120,
    activeSnapshot: null,
    snapshotNames: Array.from({ length: 15 }, (_, i) => `Snapshot ${i + 1}`),
  };
}

// ---- Value scaling & formatting ----

export const levelToDb = (v: number): number => (v <= 0 ? -Infinity : -70 + ((v - 1) * 80) / 126);
export const dbToLevel = (db: number): number => (db <= -70 ? 0 : Math.max(1, Math.min(127, Math.round(((db + 70) * 126) / 80 + 1))));
export const LEVEL_0DB = dbToLevel(0); // 112

export const formatLevelDb = (v: number): string => {
  if (v <= 0) return 'OFF';
  const rounded = Math.round(levelToDb(v));
  if (rounded === 0) return '0';
  return `${rounded > 0 ? '+' : ''}${rounded}`;
};

export const levelToPercent = (v: number): number =>
  Math.max(0, Math.min(100, Math.round((Math.max(0, Math.min(127, v)) / 127) * 100)));

export const percentToLevel = (pct: number): number =>
  Math.max(0, Math.min(127, Math.round((Math.max(0, Math.min(100, pct)) / 100) * 127)));

export const gainToDb = (v: number): number => -20 + (v * 80) / 127;
export const dbToGain = (db: number): number => Math.max(0, Math.min(127, Math.round(((db + 20) * 127) / 80)));

export const limiterToDb = (v: number): number => -30 + (v * 30) / 127;
export const dbToLimiter = (db: number): number => Math.max(0, Math.min(127, Math.round(((db + 30) * 127) / 30)));

export const eqDbToMidi = (db: number): number => {
  const clamped = Math.max(-15, Math.min(15, db));
  return Math.round(64 + (clamped / 15) * (clamped < 0 ? 64 : 63));
};

export const midiToEqDb = (v: number): number => {
  const clamped = Math.max(0, Math.min(127, v));
  return Number((((clamped - 64) / (clamped < 64 ? 64 : 63)) * 15).toFixed(1));
};

export const eqDbToBle = (db: number): number => {
  const clamped = Math.max(-15, Math.min(15, db));
  return Math.max(0, Math.min(254, Math.round(127 + (clamped / 15) * 127)));
};

export const bleToEqDb = (byte: number): number => {
  const clamped = Math.max(0, Math.min(254, byte));
  return Number((((clamped - 127) / 127) * 15).toFixed(1));
};

export const lowCutHzToMidi = (hz: number): number => {
  if (hz < 20) return 0;
  let best = 1;
  let bestDiff = Infinity;
  for (let i = 1; i < 128; i++) {
    const diff = Math.abs(BLE_TABLES.lowcut[i] - hz);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = i;
    }
  }
  return best;
};

export const midiToLowCutHz = (v: number): number => {
  if (v <= 0) return 0;
  return BLE_TABLES.lowcut[Math.max(1, Math.min(127, Math.round(v)))];
};

export const formatPan = (v: number): string => {
  const p = (v - 64) / (v < 64 ? 64 : 63);
  if (Math.abs(p) < 0.02) return 'C';
  return `${p < 0 ? 'L' : 'R'}${Math.round(Math.abs(p) * 100)}`;
};

export const formatHz = (hz: number): string => {
  if (hz <= 0) return 'OFF';
  if (hz >= 1000) {
    const k = hz / 1000;
    return Number.isInteger(k) ? `${k} kHz` : `${k.toFixed(2).replace(/\.?0+$/, '')} kHz`;
  }
  return `${Math.round(hz)} Hz`;
};

/** Parse user typed frequency string like "245", "1.2k", "3.5 kHz", "80hz" -> integer Hz */
export function parseFrequencyInput(raw: string, min = 20, max = 20000): number | null {
  const cleaned = raw.trim().toLowerCase().replace(/hz/g, '').replace(/\s+/g, '');
  if (!cleaned) return null;
  let value: number;
  if (cleaned.endsWith('k')) {
    const num = parseFloat(cleaned.slice(0, -1));
    if (Number.isNaN(num)) return null;
    value = num * 1000;
  } else {
    const num = parseFloat(cleaned);
    if (Number.isNaN(num)) return null;
    value = num;
  }
  return Math.max(min, Math.min(max, Math.round(value)));
}

/**
 * Official Behringer FLOW 8 EQ WIDTH / Q encoding (`Fix8Mode::EqQ` = Mode 6
 * extracted directly from `libcom_musicgroup_xairbt.so`):
 * - b = 0          -> 0.0 (SHELF)
 * - b = 1..101     -> 0.3 + (b - 1) * 0.1  (0.3 .. 10.3; lower = wider, higher = narrower!)
 * - b = 102..255   -> b - 91               (11 .. 164)
 * Hardware verified defaults:
 * - CH 4-band mid (0x06) -> Q = 0.8 (wide musical bell)
 * - Bus 9-band GEQ (0x08) -> Q = 1.0 (standard 9-band bell)
 */
export const widthToBleByte = (q: number, type: EqBand['type']): number => {
  if (type === 'lowshelf' || type === 'highshelf') return 0x00;
  const v = Math.max(0.3, Math.min(20.0, Number.isFinite(q) ? q : 1.0));
  if (v < 10.35) {
    return Math.max(1, Math.min(101, Math.round((v - 0.3) * 10) + 1));
  }
  return Math.max(102, Math.min(255, Math.round(v) + 91));
};

export const bleByteToWidth = (b: number): number => {
  if (b === 0) return 0.0;
  if (b < 102) {
    return Number((0.3 + (b - 1) * 0.1).toFixed(1));
  }
  return Math.min(20.0, b - 91);
};

/** Exact acoustic conversion from standard Q factor (0.3 wide .. 20.0 narrow) to octave bandwidth */
export const widthToOctaves = (q: number): number => {
  const safeQ = Math.max(0.3, Math.min(20.0, Number.isFinite(q) ? q : 1.0));
  return (2 / Math.LN2) * Math.asinh(1 / (2 * safeQ));
};

export const widthToBiquadQ = (q: number): number =>
  Math.max(0.3, Math.min(20.0, Number.isFinite(q) ? q : 1.0));

// Console fader taper (high resolution around 0 dB like a real hardware desk)
const TAPER: [number, number][] = [
  [-71, 0], [-70, 0.03], [-50, 0.12], [-40, 0.2], [-30, 0.3], [-20, 0.42],
  [-10, 0.58], [-5, 0.67], [0, 0.76], [5, 0.88], [10, 1],
];

function interpTaper(x: number, from: 0 | 1, to: 0 | 1): number {
  const t = from === 0 ? TAPER : [...TAPER].sort((a, b) => a[1] - b[1]);
  if (x <= t[0][from]) return t[0][to];
  for (let i = 1; i < t.length; i++) {
    if (x <= t[i][from]) {
      const [a, b] = [t[i - 1], t[i]];
      return a[to] + ((x - a[from]) / (b[from] - a[from])) * (b[to] - a[to]);
    }
  }
  return t[t.length - 1][to];
}

export const levelToFaderPos = (v: number): number =>
  interpTaper(v <= 0 ? -71 : levelToDb(Math.min(127, v)), 0, 1);

export const faderPosToLevel = (pos: number): number => {
  const db = interpTaper(Math.max(0, Math.min(1, pos)), 1, 0);
  if (db < -70.2) return 0;
  return Math.max(1, Math.min(127, dbToLevel(Math.round(db))));
};
