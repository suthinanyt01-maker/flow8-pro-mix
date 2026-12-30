import {
  BLE_CHAR,
  BLE_SERVICE,
  decodeBleDump,
  decodeBleNotification,
  decodeSnapshotNames,
  encodeMeterRequest,
  frame,
  type HardwareUpdate,
} from './bleCodec';
import type { BleStatus } from './types';

const CLIENT_ID_KEY = 'flow8pro.ble.clientId';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`${label} timeout (${ms}ms)`)), ms),
    ),
  ]);
}

const toHex = (data: Uint8Array) =>
  Array.from(data)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join(' ');

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function checksum(bytes: Uint8Array, len = bytes.length): number {
  let sum = 0;
  for (let i = 0; i < len; i++) sum = (sum + bytes[i]) & 0xff;
  return sum;
}

type DecodeResult =
  | { status: 'complete'; cmdId: number; payload: Uint8Array; rawSingle?: Uint8Array }
  | { status: 'fragment'; cmdId: number; idx: number; total: number }
  | { status: 'bad_checksum'; expected: number; actual: number }
  | { status: 'invalid' };

class BleFrameDecoder {
  private slots = new Map<string, { expected: number; chunks: Map<number, Uint8Array> }>();

  reset() {
    this.slots.clear();
  }

  push(packet: Uint8Array): DecodeResult {
    if (packet.length < 3) return { status: 'invalid' };
    const expectedSum = checksum(packet, packet.length - 1);
    const actualSum = packet[packet.length - 1];
    if (expectedSum !== actualSum) {
      return { status: 'bad_checksum', expected: expectedSum, actual: actualSum };
    }

    const cmdId = packet[0];
    const numPkts = packet[1];

    if (numPkts < 2) {
      return {
        status: 'complete',
        cmdId,
        payload: packet.slice(2, packet.length - 1),
        rawSingle: packet,
      };
    }

    if (packet.length < 5) return { status: 'invalid' };
    const seqId = packet[2];
    const pktIdx = packet[3];
    const chunk = packet.slice(4, packet.length - 1);
    if (pktIdx >= numPkts || numPkts > 33) return { status: 'invalid' };

    const slotKey = `${cmdId}:${seqId}`;
    let slot = this.slots.get(slotKey);
    if (!slot || slot.expected !== numPkts) {
      slot = { expected: numPkts, chunks: new Map() };
      this.slots.set(slotKey, slot);
    }
    slot.chunks.set(pktIdx, chunk);

    if (slot.chunks.size >= slot.expected) {
      const parts: Uint8Array[] = [];
      let total = 0;
      for (let i = 0; i < slot.expected; i++) {
        const c = slot.chunks.get(i);
        if (!c) return { status: 'fragment', cmdId, idx: pktIdx, total: numPkts };
        parts.push(c);
        total += c.length;
      }
      this.slots.delete(slotKey);
      const payload = new Uint8Array(total);
      let offset = 0;
      for (const p of parts) {
        payload.set(p, offset);
        offset += p.length;
      }
      return { status: 'complete', cmdId, payload };
    }

    return { status: 'fragment', cmdId, idx: pktIdx, total: numPkts };
  }
}

function getOrCreateClientId(forceNew = false): Uint8Array {
  if (!forceNew) {
    try {
      const saved = localStorage.getItem(CLIENT_ID_KEY);
      if (saved && /^[0-9a-f]{32}$/.test(saved)) {
        const parts = saved.match(/../g)!;
        return new Uint8Array(parts.map((h) => parseInt(h, 16)));
      }
    } catch {
      /* ignore */
    }
  }
  const id = crypto.getRandomValues(new Uint8Array(16));
  try {
    const hex = Array.from(id)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    localStorage.setItem(CLIENT_ID_KEY, hex);
  } catch {
    /* ignore */
  }
  return id;
}

function isNativeIosBridge(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.flow8NativeBle && window.webkit?.messageHandlers?.flow8Ble)
  );
}

export interface BleCallbacks {
  onStatus: (status: BleStatus, deviceName: string, notifySupported: boolean) => void;
  onUpdates: (updates: HardwareUpdate[], fromDump: boolean) => void;
  onSnapshotNames: (names: string[]) => void;
  onMeters: (raw: number[]) => void;
  onLog: (dir: 'tx' | 'rx' | 'info' | 'err', text: string) => void;
}

export class Flow8BleTransport {
  status: BleStatus =
    typeof window !== 'undefined' && (isNativeIosBridge() || 'bluetooth' in navigator)
      ? 'off'
      : 'unsupported';
  deviceName = '';
  notifySupported = false;

  private dev: BluetoothDevice | null = null;
  private char: BluetoothRemoteGATTCharacteristic | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private pendingCoalesced = new Map<string, Uint8Array>();
  private flushScheduled = false;
  private decoder = new BleFrameDecoder();
  private userClosed = false;
  private notifyPacketCount = 0;
  private lastReadHex = '';
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private isWriting = false;
  private isPolling = false;
  private cb: BleCallbacks;

  constructor(callbacks: BleCallbacks) {
    this.cb = callbacks;
    if (isNativeIosBridge()) {
      this.bindNativeBridge();
    }
  }

  private bindNativeBridge() {
    window.__flow8NativeRx = (b64: string) => {
      try {
        const raw = base64ToBytes(b64);
        if (raw.length < 3) return;
        this.notifyPacketCount++;
        this.processIncomingPacket(raw);
      } catch (err) {
        this.cb.onLog('err', `Native RX decode error: ${String(err)}`);
      }
    };

    window.__flow8NativeStatus = (st: string, name?: string, detail?: string) => {
      if (name) this.deviceName = name;
      if (st === 'connected') {
        this.notifySupported = true;
        this.setStatus('connected');
        this.cb.onLog('info', `Native CoreBluetooth เชื่อมต่อ ${this.deviceName} สำเร็จ (2-Way Sync)`);
        // Kick off initial state dump + snapshot names + live metering
        void (async () => {
          await sleep(300);
          this.writeImmediate(frame(0x37, 0x01)); // GetMixerState -> 0x38
          await sleep(350);
          this.writeImmediate(encodeMeterRequest()); // MeterRequest -> 0x22
          await sleep(300);
          this.writeImmediate(frame(0x07, 0x01)); // GetSnapshotList -> 0x27
        })();
      } else if (st === 'pairing') {
        this.setStatus('pairing');
      } else if (st === 'connecting') {
        this.setStatus('connecting');
      } else {
        this.notifySupported = false;
        this.setStatus('off');
      }
      if (detail) this.cb.onLog('info', detail);
    };

    window.__flow8NativeLog = (dir, text) => {
      this.cb.onLog(dir, text);
    };
  }

  private postNative(msg: Record<string, unknown>) {
    window.webkit?.messageHandlers?.flow8Ble?.postMessage(msg);
  }

  private setStatus(status: BleStatus) {
    this.status = status;
    this.cb.onStatus(status, this.deviceName, this.notifySupported);
  }

  get isConnected() {
    return this.status === 'connected';
  }

  resetClientId() {
    getOrCreateClientId(true);
    this.cb.onLog('info', 'สร้าง Client ID ใหม่แล้ว — พร้อมจับคู่ (PAIR APP) ใหม่');
  }

  async connect() {
    if (isNativeIosBridge()) {
      this.userClosed = false;
      this.decoder.reset();
      this.notifyPacketCount = 0;
      const hello = frame(0x39, 0x01, ...getOrCreateClientId());
      this.setStatus('connecting');
      this.postNative({
        action: 'connect',
        authB64: bytesToBase64(hello),
      });
      return;
    }

    if (this.status === 'unsupported' || !navigator.bluetooth) {
      this.cb.onLog('err', 'เบราว์เซอร์นี้ไม่รองรับ Web Bluetooth (บน iPad ให้เปิดผ่านแอพ FLOW 8 Pro หรือ Bluefy)');
      return;
    }
    try {
      this.dev = await navigator.bluetooth.requestDevice({
        filters: [{ namePrefix: 'FLOW 8' }],
        optionalServices: [BLE_SERVICE],
      });
    } catch (err) {
      if ((err as Error)?.name !== 'NotFoundError') {
        this.cb.onLog('err', `BLE เลือกอุปกรณ์ไม่สำเร็จ: ${String(err)}`);
      }
      return;
    }

    this.userClosed = false;
    this.deviceName = this.dev.name || 'FLOW 8 LE';
    this.dev.addEventListener('gattserverdisconnected', this.handleDisconnect);
    await this.openSession();
  }

  disconnect() {
    this.userClosed = true;
    this.stopPollLoop();
    this.decoder.reset();
    if (isNativeIosBridge()) {
      this.postNative({ action: 'disconnect' });
      this.notifySupported = false;
      this.setStatus('off');
      this.cb.onLog('info', 'ตัดการเชื่อมต่อ Bluetooth แล้ว');
      return;
    }
    this.char = null;
    try {
      this.dev?.gatt?.disconnect();
    } catch {
      /* ignore */
    }
    this.setStatus('off');
    this.cb.onLog('info', 'ตัดการเชื่อมต่อ Bluetooth แล้ว');
  }

  private stopPollLoop() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.isPolling = false;
  }

  private startPollLoop() {
    this.stopPollLoop();
    this.cb.onLog('info', 'เปิดโหมดอ่านค่าสดผ่าน BLE Read Poll');
    this.pollTimer = setInterval(() => {
      if (!this.isConnected || !this.char || this.isWriting || this.isPolling) return;
      if (this.notifyPacketCount > 0) {
        this.stopPollLoop();
        return;
      }
      void this.drainViaReadValue(4, false);
    }, 320);
  }

  private async drainViaReadValue(maxReads = 12, verbose = true): Promise<number> {
    const c = this.char;
    if (!c || typeof c.readValue !== 'function' || c.properties?.read === false || this.isPolling) return 0;
    this.isPolling = true;
    let received = 0;

    try {
      for (let i = 0; i < maxReads; i++) {
        if (!this.char || this.userClosed) break;
        const dv = await new Promise<DataView | null>((resolve) => {
          this.queue = this.queue
            .then(() => withTimeout(c.readValue(), 1800, 'readValue'))
            .then((v) => resolve(v))
            .catch((err) => {
              if (verbose) this.cb.onLog('err', `BLE readValue error: ${String(err)}`);
              resolve(null);
            });
        });

        if (!dv || dv.byteLength < 3) break;
        const raw = new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
        const hex = toHex(raw);

        if (hex === this.lastReadHex && raw[0] !== 0x22) {
          break;
        }
        this.lastReadHex = hex;
        received++;

        if (verbose && received <= 6) {
          this.cb.onLog('rx', `BLE READ (${raw.length} B): ${toHex(raw.slice(0, 14))}${raw.length > 14 ? ' ...' : ''}`);
        }
        this.processIncomingPacket(raw);
      }
    } finally {
      this.isPolling = false;
    }
    return received;
  }

  /** Trigger full state dump (0x37 -> BLE 0x38; 0x4B -> USB MIDI SysEx fallback) */
  requestStateDump() {
    if (!this.isConnected) return;
    this.decoder.reset();
    this.lastReadHex = '';
    this.cb.onLog('info', 'ส่งคำขอ 0x37 GetMixerState + 0x07 SnapshotList...');
    this.writeImmediate(frame(0x37, 0x01));
    if (!isNativeIosBridge()) {
      setTimeout(() => {
        if (this.isConnected && this.notifyPacketCount === 0) {
          void this.drainViaReadValue(16, true);
        }
      }, 350);
    }
    setTimeout(() => {
      if (this.isConnected) this.writeImmediate(encodeMeterRequest());
    }, 650);
    this.writeImmediate(frame(0x4b, 0x01));
  }

  /** Coalesced write for rapid slider/EQ dragging so BLE never backs up on iPad */
  writeCoalesced(coalesceKey: string, bytes: Uint8Array) {
    if (!this.isConnected) return;
    if (!isNativeIosBridge() && !this.char) return;
    this.pendingCoalesced.set(coalesceKey, bytes);
    if (!this.flushScheduled) {
      this.flushScheduled = true;
      setTimeout(() => this.flushCoalesced(), 20);
    }
  }

  private flushCoalesced() {
    this.flushScheduled = false;
    if (this.pendingCoalesced.size === 0) return;
    const batch = Array.from(this.pendingCoalesced.values());
    this.pendingCoalesced.clear();
    for (const pkt of batch) {
      this.writeImmediate(pkt);
    }
  }

  private async writeCommand(c: BluetoothRemoteGATTCharacteristic, bytes: Uint8Array) {
    try {
      await c.writeValueWithResponse(bytes as BufferSource);
    } catch {
      await c.writeValueWithoutResponse(bytes as BufferSource);
    }
  }

  writeImmediate(bytes: Uint8Array) {
    if (isNativeIosBridge()) {
      if (!this.isConnected) return;
      this.postNative({ action: 'write', b64: bytesToBase64(bytes) });
      if (bytes[0] !== 0x4b && bytes[0] !== 0x21) {
        this.cb.onLog('tx', `BLE ${toHex(bytes)}`);
      }
      return;
    }

    const c = this.char;
    if (!c) return;
    this.isWriting = true;
    this.queue = this.queue
      .then(() => this.writeCommand(c, bytes))
      .then(() => {
        if (bytes[0] !== 0x4b && bytes[0] !== 0x21) {
          this.cb.onLog('tx', `BLE ${toHex(bytes)}`);
        }
      })
      .catch((err) => {
        this.cb.onLog('err', `BLE write error: ${String(err)}`);
      })
      .finally(() => {
        this.isWriting = false;
      });
  }

  private handleNotify = (ev: Event) => {
    const target = (ev.target as BluetoothRemoteGATTCharacteristic | null) || this.char;
    const val = target?.value;
    if (!val) return;
    const raw = new Uint8Array(val.buffer, val.byteOffset, val.byteLength);
    if (raw.length < 3) return;
    this.notifyPacketCount++;
    this.processIncomingPacket(raw);
  };

  private processIncomingPacket(raw: Uint8Array) {
    const decoded = this.decoder.push(raw);
    if (decoded.status === 'bad_checksum') {
      this.cb.onLog(
        'err',
        `BLE RX checksum mismatch (exp=${decoded.expected.toString(16)}, got=${decoded.actual.toString(16)}): ${toHex(raw.slice(0, 16))}`,
      );
      return;
    }
    if (decoded.status === 'invalid') {
      this.cb.onLog('err', `BLE RX invalid packet (${raw.length} B): ${toHex(raw.slice(0, 16))}`);
      return;
    }
    if (decoded.status === 'fragment') {
      if (decoded.cmdId === 0x38) {
        this.cb.onLog('rx', `BLE 0x38 chunk ${decoded.idx + 1}/${decoded.total} (${raw.length} B)`);
      }
      return;
    }

    const { cmdId, payload, rawSingle } = decoded;

    if (cmdId === 0x22) {
      this.cb.onMeters(Array.from(payload));
      return;
    }

    if (cmdId === 0x35) {
      this.cb.onLog('rx', 'BLE 0x35 HandshakeHost');
      return;
    }

    if (cmdId === 0x36) {
      this.cb.onLog('rx', 'BLE 0x36 HandshakeReply (จับคู่สำเร็จ)');
      return;
    }

    if (cmdId === 0x38) {
      const updates = decodeBleDump(payload);
      this.cb.onLog('rx', `BLE 0x38 MixerState (${payload.length} B → ซิงก์ครบ ${updates.length} ค่า)`);
      if (updates.length > 0) {
        this.cb.onUpdates(updates, true);
      }
      return;
    }

    if (cmdId === 0x27) {
      const wrapped = new Uint8Array(payload.length + 3);
      wrapped[0] = 0x27;
      wrapped[1] = 0x01;
      wrapped.set(payload, 2);
      const names = decodeSnapshotNames(wrapped);
      if (names.length) {
        this.cb.onLog('rx', `BLE 0x27 SnapshotList (${names.length} รายการ)`);
        this.cb.onSnapshotNames(names);
      }
      return;
    }

    const pkt = rawSingle ?? (() => {
      const w = new Uint8Array(payload.length + 3);
      w[0] = cmdId;
      w[1] = 0x01;
      w.set(payload, 2);
      return w;
    })();
    const updates = decodeBleNotification(pkt);
    if (updates.length) {
      this.cb.onLog('rx', `BLE 0x${cmdId.toString(16).padStart(2, '0')} → ${updates.map((u) => u.kind).join(',')}`);
      this.cb.onUpdates(updates, false);
    } else {
      this.cb.onLog('rx', `BLE cmd=0x${cmdId.toString(16).padStart(2, '0')} (${payload.length} B): ${toHex(payload.slice(0, 12))}`);
    }
  }

  private handleDisconnect = () => {
    this.stopPollLoop();
    this.char = null;
    this.decoder.reset();
    if (!this.userClosed && this.status === 'connected') {
      this.cb.onLog('info', 'Bluetooth หลุดการเชื่อมต่อ กำลังเชื่อมต่อใหม่...');
      this.setStatus('connecting');
      setTimeout(() => {
        if (!this.userClosed) void this.openSession();
      }, 1500);
    } else if (this.userClosed) {
      this.setStatus('off');
    }
  };

  private async openSession() {
    const dev = this.dev;
    if (!dev?.gatt) return;
    this.setStatus('connecting');
    this.stopPollLoop();
    this.decoder.reset();
    this.notifyPacketCount = 0;
    this.lastReadHex = '';

    const hello = frame(0x39, 0x01, ...getOrCreateClientId());
    const deadline = Date.now() + 180_000;

    while (!this.userClosed && Date.now() < deadline) {
      let step = 'connect';
      try {
        const server = dev.gatt.connected
          ? dev.gatt
          : await withTimeout(dev.gatt.connect(), 10_000, 'GATT connect');

        step = 'service';
        const svc = await withTimeout(server.getPrimaryService(BLE_SERVICE), 8000, 'Service');

        step = 'characteristic';
        const ch = await withTimeout(svc.getCharacteristic(BLE_CHAR), 5000, 'Characteristic');
        this.char = ch;
        this.queue = Promise.resolve();

        if (ch.properties) {
          const p = ch.properties;
          this.cb.onLog(
            'info',
            `GATT props: R=${p.read ? 1 : 0} W=${p.write ? 1 : 0} WNR=${p.writeWithoutResponse ? 1 : 0} N=${p.notify ? 1 : 0} I=${p.indicate ? 1 : 0}`,
          );
        }

        step = 'handshake';
        try {
          await withTimeout(ch.writeValueWithResponse(hello as BufferSource), 5000, 'Handshake');
          this.cb.onLog('tx', 'BLE 0x39 HandshakeClient — มิกเซอร์ตอบรับแล้ว!');
        } catch (err) {
          if (this.status !== 'pairing') {
            this.cb.onLog(
              'info',
              `เครื่อง FLOW 8 ยังไม่รู้จักเบราว์เซอร์นี้ — กด MENU > PAIRING > PAIR APP บนตัวเครื่อง (${String(err)})`,
            );
          }
          this.setStatus('pairing');
          await sleep(2200);
          continue;
        }

        await sleep(300);
        step = 'notifications';
        ch.removeEventListener('characteristicvaluechanged', this.handleNotify);
        ch.addEventListener('characteristicvaluechanged', this.handleNotify);
        try {
          await withTimeout(ch.startNotifications(), 3000, 'Notifications');
          this.notifySupported = true;
          this.cb.onLog('info', 'BLE Notifications เปิดหลัง Auth สำเร็จ');
        } catch (nErr) {
          this.notifySupported = false;
          this.cb.onLog('info', `BLE Notifications ไม่เปิด (${String(nErr)})`);
        }

        this.setStatus('connected');
        this.cb.onLog('info', `เชื่อมต่อ ${this.deviceName} สำเร็จ`);

        await sleep(300);
        this.writeImmediate(frame(0x37, 0x01));

        await sleep(750);
        if (this.notifyPacketCount === 0) {
          if (ch.properties?.read) {
            const got = await this.drainViaReadValue(16, true);
            if (got > 0) {
              this.notifySupported = true;
              this.setStatus('connected');
              this.writeImmediate(frame(0x07, 0x01));
              await sleep(250);
              await this.drainViaReadValue(4, true);
              this.writeImmediate(encodeMeterRequest());
              this.startPollLoop();
            }
          } else {
            this.notifySupported = false;
            this.setStatus('connected');
            this.cb.onLog(
              'info',
              'เชื่อมต่อสำเร็จ! (เบราว์เซอร์บล็อก BLE Notify เนื่องจากเฟิร์มแวร์ FLOW 8 ไม่มี CCCD 0x2902 — สั่งงานจากเว็บเข้ามิกเซอร์ได้ 100%)',
            );
          }
        } else {
          this.writeImmediate(frame(0x07, 0x01));
          await sleep(250);
          this.writeImmediate(encodeMeterRequest());
        }
        return;
      } catch (err) {
        this.cb.onLog('err', `BLE (${step}): ${String(err)}`);
        if (step === 'connect' || step === 'service') {
          try {
            dev.gatt.disconnect();
          } catch {
            /* ignore */
          }
        }
        await sleep(2200);
      }
    }

    if (!this.isConnected) {
      this.setStatus('off');
      this.cb.onLog('err', 'หมดเวลารอจับคู่ Bluetooth');
    }
  }
}
