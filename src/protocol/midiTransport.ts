import { BLE_TABLES, midiToEqDb } from './constants';
import { SYSEX_MAP, type SxEntry } from './sysexMap';
import type { HardwareUpdate } from './bleCodec';
import type { BusId, MidiStatus } from './types';

const clamp = (v: number, lo = 0, hi = 127) => Math.max(lo, Math.min(hi, Math.round(v)));

function isFlow8SysexDump(d: Uint8Array): boolean {
  return d.length > 3000 && d[0] === 0xf0 && d[1] === 0x00 && d[2] === 0x20 && d[3] === 0x32 && d[4] === 0x21;
}

function readSysexFloat(d: Uint8Array, e: Extract<SxEntry, { t: 'f' }>): number {
  const buf = new Uint8Array(4);
  e.p.forEach((pos, i) => {
    buf[i] = d[pos] | ((d[e.m] >> e.b[i]) & 1 ? 0x80 : 0);
  });
  return new DataView(buf.buffer).getFloat32(0, true);
}

function sysexFloatToMidi(kind: string, f: number): number {
  switch (kind) {
    case 'level':
      return f <= -70 ? 0 : clamp(((f + 70) * 126) / 80 + 1, 1, 127);
    case 'eq':
      return clamp(64 + (f / 15) * (f < 0 ? 64 : 63));
    case 'gain':
      return clamp(((f + 20) * 127) / 80);
    case 'pan':
      return clamp(64 + f * (f < 0 ? 64 : 63));
    case 'comp':
      return clamp(f * 100, 0, 100);
    case 'limiter':
      return clamp(127 * (1 - f / 15));
  }
  return 0;
}

function decodeSysexDump(d: Uint8Array): HardwareUpdate[] {
  const out: HardwareUpdate[] = [];
  const busMap: Record<number, BusId> = { 8: 'main', 9: 'mon1', 10: 'mon2', 11: 'fx1', 12: 'fx2' };

  for (const [key, e] of Object.entries(SYSEX_MAP)) {
    const [chS, ccS] = key.split(':');
    const ch = Number(chS);

    let midiVal: number | null = null;
    let lowCutHz: number | null = null;

    if (e.t === 'f') {
      const f = readSysexFloat(d, e);
      if (Number.isFinite(f)) midiVal = sysexFloatToMidi(e.k, f);
    } else if (e.t === 'lc') {
      const hz = (d[e.p] | ((d[e.m] >> e.bit) & 1 ? 0x80 : 0)) | (d[e.p + 1] << 8);
      lowCutHz = hz <= 20 ? 0 : Math.min(600, Math.round(hz));
    } else {
      const v = d[e.p];
      if (e.k === 'bool') midiVal = v ? 127 : 0;
      else if (e.k === 'fxparam') midiVal = clamp(v, 0, 100);
      else if (e.k === 'preset') midiVal = clamp(v, 1, 16);
    }

    if (ccS === 'pc' && midiVal !== null) {
      if (ch === 14) out.push({ kind: 'fxPreset', fx: 'fx1', preset: midiVal });
      if (ch === 15) out.push({ kind: 'fxPreset', fx: 'fx2', preset: midiVal });
      continue;
    }

    const cc = Number(ccS);
    if (ch >= 1 && ch <= 7) {
      if (cc === 9 && lowCutHz !== null) {
        out.push({ kind: 'inputLowCut', ch, hz: lowCutHz });
      } else if (midiVal !== null) {
        if (cc === 7) out.push({ kind: 'inputLevel', ch, value: midiVal });
        else if (cc === 10) out.push({ kind: 'inputPan', ch, value: midiVal });
        else if (cc === 5) out.push({ kind: 'inputMute', ch, value: midiVal > 0 });
        else if (cc === 6) out.push({ kind: 'inputSolo', ch, value: midiVal > 0 });
        else if (cc === 8) out.push({ kind: 'inputGain', ch, value: midiVal });
        else if (cc === 11) out.push({ kind: 'inputComp', ch, pct: Math.min(100, midiVal) });
        else if (cc === 12) out.push({ kind: 'inputPhantom', ch, on: midiVal > 0 });
        else if (cc >= 1 && cc <= 4) out.push({ kind: 'inputEq', ch, band: cc - 1, gainDb: midiToEqDb(midiVal) });
        else if (cc === 14) out.push({ kind: 'inputSend', ch, target: 'mon1', value: midiVal });
        else if (cc === 15) out.push({ kind: 'inputSend', ch, target: 'mon2', value: midiVal });
        else if (cc === 16) out.push({ kind: 'inputSend', ch, target: 'fx1', value: midiVal });
        else if (cc === 17) out.push({ kind: 'inputSend', ch, target: 'fx2', value: midiVal });
      }
    } else if (busMap[ch] && midiVal !== null) {
      const bus = busMap[ch];
      if (cc === 7) out.push({ kind: 'busLevel', bus, value: midiVal });
      else if (cc === 10 && bus === 'main') out.push({ kind: 'mainBalance', value: midiVal });
      else if (cc === 8) out.push({ kind: 'busLimiter', bus, value: midiVal });
      else if (cc >= 11 && cc <= 19) out.push({ kind: 'busEq', bus, band: cc - 11, gainDb: midiToEqDb(midiVal) });
    } else if (ch === 16 && cc === 1 && midiVal !== null) {
      out.push({ kind: 'fxMute', muted: midiVal > 0 });
    }
  }

  // Note: FX1/FX2 param1 & param2 handled cleanly if present
  const fx1p1 = SYSEX_MAP['14:1'];
  const fx1p2 = SYSEX_MAP['14:2'];
  if (fx1p1 && fx1p1.t === 'b' && fx1p2 && fx1p2.t === 'b') {
    out.push({ kind: 'fxParams', fx: 'fx1', param1: clamp(d[fx1p1.p], 0, 100), param2: d[fx1p2.p] !== 0 });
  }
  const fx2p1 = SYSEX_MAP['15:1'];
  const fx2p2 = SYSEX_MAP['15:2'];
  if (fx2p1 && fx2p1.t === 'b' && fx2p2 && fx2p2.t === 'b') {
    out.push({ kind: 'fxParams', fx: 'fx2', param1: clamp(d[fx2p1.p], 0, 100), param2: d[fx2p2.p] !== 0 });
  }

  // Silence unused warning if BLE_TABLES referenced later
  void BLE_TABLES;
  return out;
}

export interface MidiCallbacks {
  onStatus: (status: MidiStatus, portName: string) => void;
  onDump: (updates: HardwareUpdate[]) => void;
  onLog: (dir: 'tx' | 'rx' | 'info' | 'err', text: string) => void;
}

export class Flow8MidiTransport {
  status: MidiStatus =
    typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator ? 'off' : 'unsupported';
  portName = '';

  private access: MIDIAccess | null = null;
  private output: MIDIOutput | null = null;
  private input: MIDIInput | null = null;
  private cb: MidiCallbacks;

  constructor(callbacks: MidiCallbacks) {
    this.cb = callbacks;
  }

  get isConnected() {
    return this.status === 'connected' && this.output !== null;
  }

  async connect() {
    if (this.status === 'unsupported' || !navigator.requestMIDIAccess) {
      this.cb.onLog('info', 'เบราว์เซอร์นี้ไม่รองรับ Web MIDI (ใช้ได้บน Windows Chrome/Edge)');
      return;
    }
    try {
      try {
        this.access = await navigator.requestMIDIAccess({ sysex: true });
      } catch {
        this.access = await navigator.requestMIDIAccess({ sysex: false });
      }
      this.access.onstatechange = () => this.bindPorts();
      this.bindPorts();
    } catch (err) {
      this.cb.onLog('err', `Web MIDI เชื่อมต่อไม่สำเร็จ: ${String(err)}`);
    }
  }

  disconnect() {
    if (this.input) this.input.onmidimessage = null;
    this.input = null;
    this.output = null;
    this.portName = '';
    this.status = 'off';
    this.cb.onStatus('off', '');
  }

  private bindPorts() {
    if (!this.access) return;
    const outputs = Array.from(this.access.outputs.values());
    const inputs = Array.from(this.access.inputs.values());

    const matchOut = outputs.find((p) => /flow\s*8/i.test(p.name || '')) || outputs[0] || null;
    const matchIn = inputs.find((p) => /flow\s*8/i.test(p.name || '')) || inputs[0] || null;

    if (this.input && this.input !== matchIn) {
      this.input.onmidimessage = null;
    }

    this.output = matchOut;
    this.input = matchIn;

    if (this.input) {
      this.input.onmidimessage = (ev: MIDIMessageEvent) => {
        const data = ev.data;
        if (!data) return;
        if (isFlow8SysexDump(data)) {
          this.cb.onLog('rx', `USB SysEx State Dump (${data.length} bytes)`);
          this.cb.onDump(decodeSysexDump(data));
        }
      };
    }

    if (this.output) {
      this.portName = this.output.name || 'FLOW 8 USB MIDI';
      this.status = 'connected';
      this.cb.onStatus('connected', this.portName);
      this.cb.onLog('info', `เชื่อมต่อ USB MIDI: ${this.portName}`);
    } else {
      this.portName = '';
      this.status = 'off';
      this.cb.onStatus('off', '');
      this.cb.onLog('info', 'ยังไม่พบ FLOW 8 ทาง USB MIDI (ลองเสียบสาย USB แล้วกดเชื่อมต่ออีกครั้ง)');
    }
  }

  sendCC(midiCh1to16: number, cc: number, value: number) {
    if (!this.output) return;
    const status = 0xb0 | ((midiCh1to16 - 1) & 0x0f);
    const d1 = cc & 0x7f;
    const d2 = clamp(value);
    this.output.send([status, d1, d2]);
  }

  sendPC(midiCh1to16: number, program: number) {
    if (!this.output) return;
    const status = 0xc0 | ((midiCh1to16 - 1) & 0x0f);
    this.output.send([status, clamp(program, 1, 127)]);
  }

  sendTapNote() {
    if (!this.output) return;
    this.output.send([0x9f, 0x00, 0x7f]);
  }
}
