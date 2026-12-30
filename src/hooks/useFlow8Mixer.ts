import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createInitialMixerState,
  eqDbToMidi,
  lowCutHzToMidi,
} from '../protocol/constants';
import {
  decodeMeterByteToNorm,
  encodeBusEqBand,
  encodeBusLevel,
  encodeBusLimiter,
  encodeChannelLabel,
  encodeFxMute,
  encodeFxParams,
  encodeFxPreset,
  encodeFxTempo,
  encodeInputComp,
  encodeInputEqBand,
  encodeInputGain,
  encodeInputLevel,
  encodeInputLowCutHz,
  encodeInputMute,
  encodeInputPan,
  encodeInputSend,
  encodeInputSolo,
  encodeMainBalance,
  encodePhantom48v,
  encodeSnapshotLoad,
  encodeSnapshotSave,
  encodeUsbReturn,
  type HardwareUpdate,
} from '../protocol/bleCodec';
import { Flow8BleTransport } from '../protocol/bleTransport';
import { Flow8MidiTransport } from '../protocol/midiTransport';
import { UsbAudioRta, type AudioInputOption } from '../protocol/usbRta';
import type {
  BleStatus,
  BusId,
  EqBand,
  EqPreset,
  LogEntry,
  MidiStatus,
  MixerState,
  SavedScene,
} from '../protocol/types';

const STORAGE_STATE_KEY = 'flow8pro.state.v3';
const STORAGE_SCENES_KEY = 'flow8pro.scenes.v3';
const STORAGE_PRESETS_KEY = 'flow8pro.eqPresets.v3';

function normalizeEqBands(bands: EqBand[], fallbackWidth: number): EqBand[] {
  return bands.map((b) => ({
    ...b,
    freq: Number.isFinite(b.freq) ? b.freq : b.defaultFreq ?? 1000,
    gain: Number.isFinite(b.gain) ? b.gain : 0,
    width: Number.isFinite(b.width) ? b.width : fallbackWidth,
    defaultWidth: Number.isFinite(b.defaultWidth) ? b.defaultWidth : fallbackWidth,
  }));
}

function normalizeMixerState(raw: MixerState): MixerState {
  return {
    ...raw,
    inputs: raw.inputs.map((inp) => ({
      ...inp,
      eq: normalizeEqBands(inp.eq, 0.8),
    })),
    buses: {
      main: { ...raw.buses.main, eq: normalizeEqBands(raw.buses.main.eq, 1.0) },
      mon1: { ...raw.buses.mon1, eq: normalizeEqBands(raw.buses.mon1.eq, 1.0) },
      mon2: { ...raw.buses.mon2, eq: normalizeEqBands(raw.buses.mon2.eq, 1.0) },
      fx1: { ...raw.buses.fx1 },
      fx2: { ...raw.buses.fx2 },
    },
  };
}

function loadSavedState(): MixerState {
  try {
    const raw = localStorage.getItem(STORAGE_STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as MixerState;
      if (parsed && Array.isArray(parsed.inputs) && parsed.inputs.length === 7 && parsed.buses?.main) {
        return normalizeMixerState(parsed);
      }
    }
  } catch {
    /* fallback to initial */
  }
  return createInitialMixerState();
}

function loadSavedScenes(): SavedScene[] {
  try {
    const raw = localStorage.getItem(STORAGE_SCENES_KEY);
    if (raw) return JSON.parse(raw) as SavedScene[];
  } catch {
    /* ignore */
  }
  return [];
}

function loadCustomPresets(): EqPreset[] {
  try {
    const raw = localStorage.getItem(STORAGE_PRESETS_KEY);
    if (raw) return JSON.parse(raw) as EqPreset[];
  } catch {
    /* ignore */
  }
  return [];
}

function applyHardwareUpdates(prev: MixerState, updates: HardwareUpdate[]): MixerState {
  if (updates.length === 0) return prev;
  const next: MixerState = {
    ...prev,
    inputs: prev.inputs.map((inp) => ({
      ...inp,
      eq: inp.eq.map((b) => ({ ...b })),
      sends: { ...inp.sends },
    })),
    buses: {
      main: { ...prev.buses.main, eq: prev.buses.main.eq.map((b) => ({ ...b })) },
      mon1: { ...prev.buses.mon1, eq: prev.buses.mon1.eq.map((b) => ({ ...b })) },
      mon2: { ...prev.buses.mon2, eq: prev.buses.mon2.eq.map((b) => ({ ...b })) },
      fx1: { ...prev.buses.fx1 },
      fx2: { ...prev.buses.fx2 },
    },
    fx: {
      fx1: { ...prev.fx.fx1 },
      fx2: { ...prev.fx.fx2 },
    },
  };

  for (const u of updates) {
    switch (u.kind) {
      case 'inputLevel': {
        const ch = next.inputs[u.ch - 1];
        if (ch) ch.level = u.value;
        break;
      }
      case 'inputSend': {
        const ch = next.inputs[u.ch - 1];
        if (ch) ch.sends[u.target] = u.value;
        break;
      }
      case 'inputPan': {
        const ch = next.inputs[u.ch - 1];
        if (ch) ch.pan = u.value;
        break;
      }
      case 'inputMute': {
        const ch = next.inputs[u.ch - 1];
        if (ch) ch.mute = u.value;
        break;
      }
      case 'inputSolo': {
        const ch = next.inputs[u.ch - 1];
        if (ch) ch.solo = u.value;
        break;
      }
      case 'inputGain': {
        const ch = next.inputs[u.ch - 1];
        if (ch) ch.gain = u.value;
        break;
      }
      case 'inputLowCut': {
        const ch = next.inputs[u.ch - 1];
        if (ch) ch.lowCutHz = u.hz;
        break;
      }
      case 'inputComp': {
        const ch = next.inputs[u.ch - 1];
        if (ch) ch.comp = u.pct;
        break;
      }
      case 'inputPhantom': {
        const ch = next.inputs[u.ch - 1];
        if (ch) ch.phantom48v = u.on;
        break;
      }
      case 'inputUsbReturn': {
        const ch = next.inputs[u.ch - 1];
        if (ch) ch.usbReturn = u.on;
        break;
      }
      case 'inputLabel': {
        const ch = next.inputs[u.ch - 1];
        if (ch) ch.customName = u.text;
        break;
      }
      case 'inputEq': {
        const ch = next.inputs[u.ch - 1];
        const band = ch?.eq[u.band];
        if (band) {
          band.gain = u.gainDb;
          if (u.freq !== undefined) band.freq = u.freq;
          if (u.width !== undefined) band.width = u.width;
          if (u.eqType !== undefined) band.type = u.eqType;
        }
        break;
      }
      case 'busLevel':
        next.buses[u.bus].level = u.value;
        break;
      case 'mainBalance':
        next.buses.main.balance = u.value;
        break;
      case 'busLimiter':
        next.buses[u.bus].limiter = u.value;
        break;
      case 'busEq': {
        const band = next.buses[u.bus].eq[u.band];
        if (band) {
          band.gain = u.gainDb;
          if (u.freq !== undefined) band.freq = u.freq;
          if (u.width !== undefined) band.width = u.width;
        }
        break;
      }
      case 'fxParams':
        next.fx[u.fx].param1 = u.param1;
        next.fx[u.fx].param2 = u.param2;
        break;
      case 'fxPreset':
        next.fx[u.fx].preset = u.preset;
        break;
      case 'fxMute':
        next.fxMute = u.muted;
        break;
      case 'tempo':
        next.tempoBpm = u.bpm;
        break;
      case 'activeSnapshot':
        next.activeSnapshot = u.slot;
        break;
    }
  }
  return next;
}

export function useFlow8Mixer() {
  const [state, setState] = useState<MixerState>(loadSavedState);
  const [bleStatus, setBleStatus] = useState<BleStatus>(
    typeof window !== 'undefined' &&
      (window.flow8NativeBle || window.webkit?.messageHandlers?.flow8Ble || 'bluetooth' in navigator)
      ? 'off'
      : 'unsupported',
  );
  const [bleDeviceName, setBleDeviceName] = useState('');
  const [bleNotify, setBleNotify] = useState(false);
  const [midiStatus, setMidiStatus] = useState<MidiStatus>(
    typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator ? 'off' : 'unsupported',
  );
  const [midiPortName, setMidiPortName] = useState('');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [meters, setMeters] = useState<number[]>(() => Array(8).fill(0));
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [scenes, setScenes] = useState<SavedScene[]>(loadSavedScenes);
  const [customPresets, setCustomPresets] = useState<EqPreset[]>(loadCustomPresets);

  // Optional Direct USB Audio RTA state
  const [rtaActive, setRtaActive] = useState(false);
  const [rtaDeviceLabel, setRtaDeviceLabel] = useState('');
  const [rtaDevices, setRtaDevices] = useState<AudioInputOption[]>([]);

  const stateRef = useRef(state);
  stateRef.current = state;

  const logIdRef = useRef(1);
  const addLog = useCallback((dir: LogEntry['dir'], transport: LogEntry['transport'], text: string) => {
    const now = new Date();
    const time = now.toTimeString().slice(0, 8);
    setLogs((prev) => [{ id: logIdRef.current++, time, dir, transport, text }, ...prev].slice(0, 120));
  }, []);

  const bleRef = useRef<Flow8BleTransport | null>(null);
  const midiRef = useRef<Flow8MidiTransport | null>(null);
  const rtaRef = useRef<UsbAudioRta | null>(null);
  // Prevent BLE write-echoes from causing visual fader/EQ jitter while user is actively dragging
  const localTouchRef = useRef<Map<string, number>>(new Map());

  const markLocalTouch = useCallback((key: string) => {
    localTouchRef.current.set(key, performance.now());
  }, []);

  const updateKeyOf = (u: HardwareUpdate): string => {
    switch (u.kind) {
      case 'inputLevel': return `in:${u.ch}:lvl`;
      case 'inputSend': return `in:${u.ch}:send:${u.target}`;
      case 'inputPan': return `in:${u.ch}:pan`;
      case 'inputMute': return `in:${u.ch}:mute`;
      case 'inputSolo': return `in:${u.ch}:solo`;
      case 'inputGain': return `in:${u.ch}:gain`;
      case 'inputLowCut': return `in:${u.ch}:lc`;
      case 'inputComp': return `in:${u.ch}:comp`;
      case 'inputPhantom': return `in:${u.ch}:48v`;
      case 'inputUsbReturn': return `in:${u.ch}:usb`;
      case 'inputLabel': return `in:${u.ch}:lbl`;
      case 'inputEq': return `in:${u.ch}:eq:${u.band}`;
      case 'busLevel': return `bus:${u.bus}:lvl`;
      case 'mainBalance': return 'bus:main:bal';
      case 'busLimiter': return `bus:${u.bus}:lim`;
      case 'busEq': return `bus:${u.bus}:eq:${u.band}`;
      case 'fxParams': return `fx:${u.fx}:p`;
      case 'fxPreset': return `fx:${u.fx}:pc`;
      case 'fxMute': return 'fx:mute';
      case 'tempo': return 'fx:tempo';
      case 'activeSnapshot': return 'snap:active';
    }
  };

  if (!rtaRef.current) {
    rtaRef.current = new UsbAudioRta();
  }

  // Persist mixer state locally
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_STATE_KEY, JSON.stringify(state));
      } catch {
        /* ignore */
      }
    }, 300);
    return () => clearTimeout(t);
  }, [state]);

  // Initialize BLE & MIDI transports once
  useEffect(() => {
    const ble = new Flow8BleTransport({
      onStatus: (status, name, notify) => {
        setBleStatus(status);
        setBleDeviceName(name);
        setBleNotify(notify);
      },
      onUpdates: (updates, fromDump) => {
        const now = performance.now();
        const filtered = fromDump
          ? updates
          : updates.filter((u) => {
              const touchedAt = localTouchRef.current.get(updateKeyOf(u));
              return touchedAt === undefined || now - touchedAt > 280;
            });
        if (filtered.length > 0) {
          setState((prev) => applyHardwareUpdates(prev, filtered));
        }
        if (fromDump) {
          setLastSyncedAt(new Date().toTimeString().slice(0, 8));
        }
      },
      onSnapshotNames: (names) => {
        setState((prev) => ({
          ...prev,
          snapshotNames: Array.from({ length: 15 }, (_, i) => names[i] || prev.snapshotNames[i] || `Snapshot ${i + 1}`),
        }));
      },
      onMeters: (raw) => {
        // Official Mode 3 FADER_DB_LUT metering for 7 inputs + MAIN
        if (raw.length >= 8) {
          const levels = raw.slice(0, 8).map((b) => decodeMeterByteToNorm(b));
          setMeters(levels);
        }
      },
      onLog: (dir, text) => addLog(dir, 'ble', text),
    });

    const midi = new Flow8MidiTransport({
      onStatus: (status, port) => {
        setMidiStatus(status);
        setMidiPortName(port);
      },
      onDump: (updates) => {
        setState((prev) => applyHardwareUpdates(prev, updates));
        setLastSyncedAt(new Date().toTimeString().slice(0, 8));
      },
      onLog: (dir, text) => addLog(dir, 'midi', text),
    });

    bleRef.current = ble;
    midiRef.current = midi;

    return () => {
      ble.disconnect();
      midi.disconnect();
      rtaRef.current?.stop();
    };
  }, [addLog]);

  // Keep meters at 0 (silent) whenever real BLE metering is not actively connected
  useEffect(() => {
    if (bleStatus !== 'connected' || !bleNotify) {
      setMeters(Array(8).fill(0));
    }
  }, [bleStatus, bleNotify]);

  // ---- Hardware send helpers ----

  const sendBle = useCallback((coalesceKey: string | null, bytes: Uint8Array, echoKey?: string) => {
    const touchKey = echoKey || coalesceKey;
    if (touchKey) markLocalTouch(touchKey);
    const ble = bleRef.current;
    if (!ble?.isConnected) return;
    if (coalesceKey) ble.writeCoalesced(coalesceKey, bytes);
    else ble.writeImmediate(bytes);
  }, [markLocalTouch]);

  const sendMidiCC = useCallback((ch: number, cc: number, v: number) => {
    midiRef.current?.sendCC(ch, cc, v);
  }, []);

  // ---- Parameter actions ----

  const setInputLevel = useCallback((ch: number, value: number) => {
    const v = Math.max(0, Math.min(127, Math.round(value)));
    setState((prev) => ({
      ...prev,
      inputs: prev.inputs.map((inp) => (inp.ch === ch ? { ...inp, level: v } : inp)),
    }));
    sendBle(`in:${ch}:lvl`, encodeInputLevel(ch, v));
    sendMidiCC(ch, 7, v);
  }, [sendBle, sendMidiCC]);

  const setInputSend = useCallback((ch: number, target: 'mon1' | 'mon2' | 'fx1' | 'fx2', value: number) => {
    const v = Math.max(0, Math.min(127, Math.round(value)));
    const ccMap = { mon1: 14, mon2: 15, fx1: 16, fx2: 17 } as const;
    setState((prev) => ({
      ...prev,
      inputs: prev.inputs.map((inp) =>
        inp.ch === ch ? { ...inp, sends: { ...inp.sends, [target]: v } } : inp,
      ),
    }));
    sendBle(`in:${ch}:send:${target}`, encodeInputSend(ch, target, v));
    sendMidiCC(ch, ccMap[target], v);
  }, [sendBle, sendMidiCC]);

  const setInputPan = useCallback((ch: number, value: number) => {
    const v = Math.max(0, Math.min(127, Math.round(value)));
    setState((prev) => ({
      ...prev,
      inputs: prev.inputs.map((inp) => (inp.ch === ch ? { ...inp, pan: v } : inp)),
    }));
    sendBle(`in:${ch}:pan`, encodeInputPan(ch, v));
    sendMidiCC(ch, 10, v);
  }, [sendBle, sendMidiCC]);

  const setInputMute = useCallback((ch: number, muted: boolean) => {
    setState((prev) => ({
      ...prev,
      inputs: prev.inputs.map((inp) => (inp.ch === ch ? { ...inp, mute: muted } : inp)),
    }));
    sendBle(null, encodeInputMute(ch, muted));
    sendMidiCC(ch, 5, muted ? 127 : 0);
  }, [sendBle, sendMidiCC]);

  const setInputSolo = useCallback((ch: number, soloed: boolean) => {
    setState((prev) => ({
      ...prev,
      inputs: prev.inputs.map((inp) => (inp.ch === ch ? { ...inp, solo: soloed } : inp)),
    }));
    sendBle(null, encodeInputSolo(ch, soloed));
    sendMidiCC(ch, 6, soloed ? 127 : 0);
  }, [sendBle, sendMidiCC]);

  const setInputGain = useCallback((ch: number, value: number) => {
    const v = Math.max(0, Math.min(127, Math.round(value)));
    setState((prev) => ({
      ...prev,
      inputs: prev.inputs.map((inp) => (inp.ch === ch ? { ...inp, gain: v } : inp)),
    }));
    sendBle(`in:${ch}:gain`, encodeInputGain(ch, v));
    sendMidiCC(ch, 8, v);
  }, [sendBle, sendMidiCC]);

  const setInputLowCutHz = useCallback((ch: number, hz: number) => {
    const clean = hz < 20 ? 0 : Math.max(20, Math.min(600, Math.round(hz)));
    setState((prev) => ({
      ...prev,
      inputs: prev.inputs.map((inp) => (inp.ch === ch ? { ...inp, lowCutHz: clean } : inp)),
    }));
    sendBle(`in:${ch}:lc`, encodeInputLowCutHz(ch, clean));
    sendMidiCC(ch, 9, lowCutHzToMidi(clean));
  }, [sendBle, sendMidiCC]);

  const setInputComp = useCallback((ch: number, pct: number) => {
    const v = Math.max(0, Math.min(100, Math.round(pct)));
    setState((prev) => ({
      ...prev,
      inputs: prev.inputs.map((inp) => (inp.ch === ch ? { ...inp, comp: v } : inp)),
    }));
    sendBle(`in:${ch}:comp`, encodeInputComp(ch, v));
    sendMidiCC(ch, 11, v);
  }, [sendBle, sendMidiCC]);

  const setInputPhantom = useCallback((ch: number, on: boolean) => {
    setState((prev) => ({
      ...prev,
      inputs: prev.inputs.map((inp) => (inp.ch === ch ? { ...inp, phantom48v: on } : inp)),
    }));
    sendBle(null, encodePhantom48v(ch, on));
    sendMidiCC(ch, 12, on ? 127 : 0);
  }, [sendBle, sendMidiCC]);

  const setInputUsbReturn = useCallback((ch: number, on: boolean) => {
    setState((prev) => ({
      ...prev,
      inputs: prev.inputs.map((inp) => (inp.ch === ch ? { ...inp, usbReturn: on } : inp)),
    }));
    sendBle(null, encodeUsbReturn(ch, on));
  }, [sendBle]);

  const setInputCustomName = useCallback((ch: number, customName: string) => {
    setState((prev) => ({
      ...prev,
      inputs: prev.inputs.map((inp) => (inp.ch === ch ? { ...inp, customName } : inp)),
    }));
    sendBle(`in:${ch}:lbl`, encodeChannelLabel(ch, customName));
  }, [sendBle]);

  /** Update any property (exact freq Hz, gain dB, WIDTH/Q 0.3..10.0, type) of an input 4-band EQ band */
  const setInputEqBand = useCallback((ch: number, bandIdx: number, patch: Partial<EqBand>) => {
    let updatedBand: EqBand | null = null;
    setState((prev) => ({
      ...prev,
      inputs: prev.inputs.map((inp) => {
        if (inp.ch !== ch) return inp;
        const eq = inp.eq.map((b, idx) => {
          if (idx !== bandIdx) return b;
          const next: EqBand = {
            ...b,
            ...patch,
            freq: Math.max(20, Math.min(20000, Math.round(patch.freq ?? b.freq))),
            gain: Number(Math.max(-15, Math.min(15, patch.gain ?? b.gain)).toFixed(1)),
            width: Number(Math.max(0.3, Math.min(20.0, patch.width ?? b.width)).toFixed(1)),
          };
          updatedBand = next;
          return next;
        });
        return { ...inp, eq };
      }),
    }));

    // Read synchronously from ref fallback if needed
    const currentBand = updatedBand ?? {
      ...stateRef.current.inputs[ch - 1].eq[bandIdx],
      ...patch,
    };
    const freq = Math.max(20, Math.min(20000, Math.round(currentBand.freq)));
    const gain = Math.max(-15, Math.min(15, currentBand.gain));
    const width = Math.max(0.3, Math.min(20.0, currentBand.width));

    sendBle(`in:${ch}:eq:${bandIdx}`, encodeInputEqBand(ch, bandIdx, freq, width, currentBand.type, gain));
    sendMidiCC(ch, bandIdx + 1, eqDbToMidi(gain));
  }, [sendBle, sendMidiCC]);

  const applyEqPreset = useCallback((ch: number, preset: EqPreset) => {
    setInputLowCutHz(ch, preset.lowCutHz);
    preset.bands.forEach((b, idx) => {
      setInputEqBand(ch, idx, { freq: b.freq, gain: b.gain, width: b.width, type: b.type });
    });
  }, [setInputEqBand, setInputLowCutHz]);

  const setBusLevel = useCallback((bus: BusId, value: number) => {
    const v = Math.max(0, Math.min(127, Math.round(value)));
    const ch = stateRef.current.buses[bus].ch;
    setState((prev) => ({
      ...prev,
      buses: { ...prev.buses, [bus]: { ...prev.buses[bus], level: v } },
    }));
    sendBle(`bus:${bus}:lvl`, encodeBusLevel(bus, v));
    sendMidiCC(ch, 7, v);
  }, [sendBle, sendMidiCC]);

  const setMainBalance = useCallback((value: number) => {
    const v = Math.max(0, Math.min(127, Math.round(value)));
    setState((prev) => ({
      ...prev,
      buses: { ...prev.buses, main: { ...prev.buses.main, balance: v } },
    }));
    sendBle('bus:main:bal', encodeMainBalance(v));
    sendMidiCC(8, 10, v);
  }, [sendBle, sendMidiCC]);

  const setBusLimiter = useCallback((bus: BusId, value: number) => {
    const v = Math.max(0, Math.min(127, Math.round(value)));
    const ch = stateRef.current.buses[bus].ch;
    setState((prev) => ({
      ...prev,
      buses: { ...prev.buses, [bus]: { ...prev.buses[bus], limiter: v } },
    }));
    sendBle(`bus:${bus}:lim`, encodeBusLimiter(bus, v));
    sendMidiCC(ch, 8, v);
  }, [sendBle, sendMidiCC]);

  const setBusEqBand = useCallback((bus: BusId, bandIdx: number, patch: Partial<EqBand>) => {
    let updatedBand: EqBand | null = null;
    setState((prev) => {
      const target = prev.buses[bus];
      const eq = target.eq.map((b, idx) => {
        if (idx !== bandIdx) return b;
        const next: EqBand = {
          ...b,
          ...patch,
          freq: Math.max(20, Math.min(20000, Math.round(patch.freq ?? b.freq))),
          gain: Number(Math.max(-15, Math.min(15, patch.gain ?? b.gain)).toFixed(1)),
          width: Number(Math.max(0.3, Math.min(20.0, patch.width ?? b.width)).toFixed(1)),
        };
        updatedBand = next;
        return next;
      });
      return { ...prev, buses: { ...prev.buses, [bus]: { ...target, eq } } };
    });

    const cur = updatedBand ?? {
      ...stateRef.current.buses[bus].eq[bandIdx],
      ...patch,
    };
    const freq = Math.max(20, Math.min(20000, Math.round(cur.freq)));
    const gain = Math.max(-15, Math.min(15, cur.gain));
    const width = Math.max(0.3, Math.min(20.0, cur.width));
    const ch = stateRef.current.buses[bus].ch;

    sendBle(`bus:${bus}:eq:${bandIdx}`, encodeBusEqBand(bus, bandIdx, freq, width, gain));
    sendMidiCC(ch, 11 + bandIdx, eqDbToMidi(gain));
  }, [sendBle, sendMidiCC]);

  const resetBusEq = useCallback((bus: BusId, resetFreqs = false) => {
    const target = stateRef.current.buses[bus];
    target.eq.forEach((b, idx) => {
      setBusEqBand(bus, idx, {
        gain: 0,
        ...(resetFreqs ? { freq: b.defaultFreq, width: b.defaultWidth } : {}),
      });
    });
  }, [setBusEqBand]);

  const setFxPreset = useCallback((fxId: 'fx1' | 'fx2', preset: number) => {
    const p = Math.max(1, Math.min(16, Math.round(preset)));
    const slotCh = fxId === 'fx1' ? 14 : 15;
    setState((prev) => ({
      ...prev,
      fx: { ...prev.fx, [fxId]: { ...prev.fx[fxId], preset: p } },
    }));
    sendBle(null, encodeFxPreset(fxId, p));
    midiRef.current?.sendPC(slotCh, p);
  }, [sendBle]);

  const setFxParams = useCallback((fxId: 'fx1' | 'fx2', param1: number, param2: boolean) => {
    const p1 = Math.max(0, Math.min(100, Math.round(param1)));
    const slotCh = fxId === 'fx1' ? 14 : 15;
    setState((prev) => ({
      ...prev,
      fx: { ...prev.fx, [fxId]: { ...prev.fx[fxId], param1: p1, param2 } },
    }));
    sendBle(`fx:${fxId}:p`, encodeFxParams(fxId, p1, param2));
    sendMidiCC(slotCh, 1, p1);
    sendMidiCC(slotCh, 2, param2 ? 127 : 0);
  }, [sendBle, sendMidiCC]);

  const setFxMute = useCallback((muted: boolean) => {
    setState((prev) => ({ ...prev, fxMute: muted }));
    for (const pkt of encodeFxMute(muted)) sendBle(null, pkt);
    sendMidiCC(16, 1, muted ? 127 : 0);
  }, [sendBle, sendMidiCC]);

  const setTempoBpm = useCallback((bpm: number) => {
    const clamped = Math.max(50, Math.min(250, Math.round(bpm)));
    setState((prev) => ({ ...prev, tempoBpm: clamped }));
    sendBle('fx:tempo', encodeFxTempo(clamped));
  }, [sendBle]);

  const tapTimesRef = useRef<number[]>([]);
  const tapTempo = useCallback(() => {
    const now = performance.now();
    const recent = tapTimesRef.current.filter((t) => now - t < 2500);
    recent.push(now);
    tapTimesRef.current = recent.slice(-5);
    midiRef.current?.sendTapNote();
    if (recent.length >= 2) {
      let sum = 0;
      for (let i = 1; i < recent.length; i++) sum += recent[i] - recent[i - 1];
      const avgMs = sum / (recent.length - 1);
      const bpm = Math.round(60000 / avgMs);
      if (bpm >= 50 && bpm <= 250) setTempoBpm(bpm);
    }
  }, [setTempoBpm]);

  const loadHardwareSnapshot = useCallback((n1to16: number) => {
    setState((prev) => ({ ...prev, activeSnapshot: n1to16 === 16 ? null : n1to16 }));
    sendBle(null, encodeSnapshotLoad(n1to16));
    midiRef.current?.sendPC(16, n1to16);
    addLog('info', 'sys', n1to16 === 16 ? 'รีเซ็ตมิกเซอร์ (Snapshot 16 RESET)' : `โหลด Hardware Snapshot #${n1to16}`);
    setTimeout(() => bleRef.current?.requestStateDump(), 450);
  }, [sendBle, addLog]);

  const saveHardwareSnapshot = useCallback((n1to15: number, name: string) => {
    const cleanName = name.trim() || `Snapshot ${n1to15}`;
    setState((prev) => ({
      ...prev,
      activeSnapshot: n1to15,
      snapshotNames: prev.snapshotNames.map((s, idx) => (idx === n1to15 - 1 ? cleanName : s)),
    }));
    sendBle(null, encodeSnapshotSave(n1to15, cleanName));
    addLog('info', 'sys', `บันทึกค่าปัจจุบันลง Hardware Snapshot #${n1to15} ("${cleanName}") ในเครื่อง FLOW 8 แล้ว`);
  }, [sendBle, addLog]);

  // ---- Local scenes & custom EQ presets ----

  const saveLocalScene = useCallback((name: string) => {
    const scene: SavedScene = {
      id: `${Date.now()}`,
      name: name.trim() || `Scene ${scenes.length + 1}`,
      updatedAt: new Date().toLocaleString('th-TH'),
      state: structuredClone(stateRef.current),
    };
    setScenes((prev) => {
      const next = [scene, ...prev];
      try { localStorage.setItem(STORAGE_SCENES_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
    addLog('info', 'sys', `บันทึก Scene "${scene.name}" ลงเครื่องแล้ว`);
  }, [scenes.length, addLog]);

  const deleteLocalScene = useCallback((id: string) => {
    setScenes((prev) => {
      const next = prev.filter((s) => s.id !== id);
      try { localStorage.setItem(STORAGE_SCENES_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, []);

  const pushStateToMixer = useCallback((rawTargetState: MixerState) => {
    const targetState = normalizeMixerState(rawTargetState);
    setState(targetState);
    // Push all non-phantom parameters safely
    targetState.inputs.forEach((inp) => {
      sendBle(null, encodeInputLevel(inp.ch, inp.level));
      sendMidiCC(inp.ch, 7, inp.level);
      sendBle(null, encodeInputPan(inp.ch, inp.pan));
      sendMidiCC(inp.ch, 10, inp.pan);
      sendBle(null, encodeInputMute(inp.ch, inp.mute));
      sendMidiCC(inp.ch, 5, inp.mute ? 127 : 0);
      if (inp.pre) {
        sendBle(null, encodeInputGain(inp.ch, inp.gain));
        sendMidiCC(inp.ch, 8, inp.gain);
        sendBle(null, encodeInputLowCutHz(inp.ch, inp.lowCutHz));
        sendMidiCC(inp.ch, 9, lowCutHzToMidi(inp.lowCutHz));
        sendBle(null, encodeInputComp(inp.ch, inp.comp));
        sendMidiCC(inp.ch, 11, inp.comp);
      }
      inp.eq.forEach((b, idx) => {
        sendBle(null, encodeInputEqBand(inp.ch, idx, b.freq, b.width, b.type, b.gain));
        sendMidiCC(inp.ch, idx + 1, eqDbToMidi(b.gain));
      });
    });
    (['main', 'mon1', 'mon2'] as BusId[]).forEach((busId) => {
      const bus = targetState.buses[busId];
      sendBle(null, encodeBusLevel(busId, bus.level));
      sendMidiCC(bus.ch, 7, bus.level);
      sendBle(null, encodeBusLimiter(busId, bus.limiter));
      sendMidiCC(bus.ch, 8, bus.limiter);
      bus.eq.forEach((b, idx) => {
        sendBle(null, encodeBusEqBand(busId, idx, b.freq, b.width, b.gain));
        sendMidiCC(bus.ch, 11 + idx, eqDbToMidi(b.gain));
      });
    });
    addLog('info', 'sys', 'ส่งค่าทั้งหมดจาก Scene ไปยังเครื่อง FLOW 8 แล้ว (ยกเว้น 48V เพื่อความปลอดภัย)');
  }, [sendBle, sendMidiCC, addLog]);

  const saveCustomEqPreset = useCallback((name: string, ch: number) => {
    const inp = stateRef.current.inputs[ch - 1];
    if (!inp) return;
    const preset: EqPreset = {
      id: `custom-${Date.now()}`,
      name: name.trim() || `Custom EQ ${customPresets.length + 1}`,
      custom: true,
      lowCutHz: inp.lowCutHz,
      bands: inp.eq.map((b) => ({ freq: b.freq, gain: b.gain, width: b.width, type: b.type })),
    };
    setCustomPresets((prev) => {
      const next = [preset, ...prev];
      try { localStorage.setItem(STORAGE_PRESETS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, [customPresets.length]);

  const deleteCustomEqPreset = useCallback((id: string) => {
    setCustomPresets((prev) => {
      const next = prev.filter((p) => p.id !== id);
      try { localStorage.setItem(STORAGE_PRESETS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, []);

  // ---- Optional Direct USB Audio RTA actions ----

  const refreshAudioDevices = useCallback(async () => {
    const list = await rtaRef.current!.listUsbDevices();
    setRtaDevices(list);
    return list;
  }, []);

  const startUsbRta = useCallback(async (deviceId?: string) => {
    try {
      const label = await rtaRef.current!.start(deviceId);
      setRtaActive(true);
      setRtaDeviceLabel(label);
      const list = await rtaRef.current!.listUsbDevices();
      setRtaDevices(list);
      addLog('info', 'rta', `เปิด USB Audio RTA: ${label}`);
    } catch (err) {
      addLog('err', 'rta', `เปิด USB Audio RTA ไม่สำเร็จ: ${String(err)}`);
    }
  }, [addLog]);

  const stopUsbRta = useCallback(() => {
    rtaRef.current?.stop();
    setRtaActive(false);
    setRtaDeviceLabel('');
    addLog('info', 'rta', 'ปิด USB Audio RTA แล้ว');
  }, [addLog]);

  // ---- Transport controls ----

  const connectBle = useCallback(() => bleRef.current?.connect(), []);
  const disconnectBle = useCallback(() => bleRef.current?.disconnect(), []);
  const resetBlePairing = useCallback(() => bleRef.current?.resetClientId(), []);
  const requestSync = useCallback(() => {
    bleRef.current?.requestStateDump();
    addLog('info', 'sys', 'ส่งคำขอซิงก์ค่าปัจจุบันจาก FLOW 8 แล้ว');
  }, [addLog]);
  const connectMidi = useCallback(() => midiRef.current?.connect(), []);
  const disconnectMidi = useCallback(() => midiRef.current?.disconnect(), []);
  const clearLogs = useCallback(() => setLogs([]), []);

  return {
    state,
    bleStatus,
    bleDeviceName,
    bleNotify,
    midiStatus,
    midiPortName,
    lastSyncedAt,
    meters,
    logs,
    scenes,
    customPresets,
    rtaActive,
    rtaDeviceLabel,
    rtaDevices,
    rtaEngine: rtaRef.current,
    connectBle,
    disconnectBle,
    resetBlePairing,
    requestSync,
    connectMidi,
    disconnectMidi,
    clearLogs,
    setInputLevel,
    setInputSend,
    setInputPan,
    setInputMute,
    setInputSolo,
    setInputGain,
    setInputLowCutHz,
    setInputComp,
    setInputPhantom,
    setInputUsbReturn,
    setInputCustomName,
    setInputEqBand,
    applyEqPreset,
    setBusLevel,
    setMainBalance,
    setBusLimiter,
    setBusEqBand,
    resetBusEq,
    setFxPreset,
    setFxParams,
    setFxMute,
    setTempoBpm,
    tapTempo,
    loadHardwareSnapshot,
    saveHardwareSnapshot,
    saveLocalScene,
    deleteLocalScene,
    pushStateToMixer,
    saveCustomEqPreset,
    deleteCustomEqPreset,
    refreshAudioDevices,
    startUsbRta,
    stopUsbRta,
  };
}
