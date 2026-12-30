import React, { useState } from 'react';
import {
  Bluetooth,
  BluetoothConnected,
  Check,
  CheckCircle2,
  Copy,
  Info,
  RefreshCw,
  Terminal,
  Trash2,
  Usb,
  X,
} from 'lucide-react';
import type { BleStatus, LogEntry, MidiStatus } from '../protocol/types';

interface ConnectionModalProps {
  open: boolean;
  bleStatus: BleStatus;
  bleDeviceName: string;
  bleNotify: boolean;
  midiStatus: MidiStatus;
  midiPortName: string;
  lastSyncedAt: string | null;
  logs: LogEntry[];
  onClose: () => void;
  onConnectBle: () => void;
  onDisconnectBle: () => void;
  onResetBlePairing: () => void;
  onRequestSync: () => void;
  onConnectMidi: () => void;
  onDisconnectMidi: () => void;
  onClearLogs: () => void;
}

function detectIpadSafariWithoutBle(): boolean {
  if (typeof navigator === 'undefined') return false;
  if (typeof window !== 'undefined' && (window.flow8NativeBle || window.webkit?.messageHandlers?.flow8Ble)) return false;
  const ua = navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return isIos && !('bluetooth' in navigator);
}

export const ConnectionModal: React.FC<ConnectionModalProps> = ({
  open,
  bleStatus,
  bleDeviceName,
  bleNotify,
  midiStatus,
  midiPortName,
  lastSyncedAt,
  logs,
  onClose,
  onConnectBle,
  onDisconnectBle,
  onResetBlePairing,
  onRequestSync,
  onConnectMidi,
  onDisconnectMidi,
  onClearLogs,
}) => {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const copyLogs = async () => {
    const text = logs.map((l) => `${l.time} [${l.transport.toUpperCase()}] (${l.dir}) ${l.text}`).join('\n');
    try {
      await navigator.clipboard.writeText(text || '(empty)');
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore */
    }
  };

  const isIpadNoBle = detectIpadSafariWithoutBle();
  const isNativeIos = typeof window !== 'undefined' && Boolean(window.flow8NativeBle);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>การเชื่อมต่อ Behringer FLOW 8</h2>
          <button type="button" className="icon-mini-btn" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        {isIpadNoBle && (
          <div className="ipad-notice">
            <Info size={18} />
            <div>
              <strong>คำแนะนำสำหรับ iPad (สำคัญมาก):</strong>
              <p>
                Safari และ Chrome บน iPad ไม่รองรับ Web Bluetooth — เพื่อให้ต่อ Bluetooth กับ FLOW 8 ได้แบบไร้สาย
                ให้ดาวน์โหลดแอพฟรี <strong>Bluefy (Web BLE Browser)</strong> จาก App Store แล้วเปิดลิงก์เว็บนี้ใน Bluefy แทนครับ
              </p>
            </div>
          </div>
        )}

        <div className="conn-grid">
          {/* Bluetooth LE Card */}
          <div className="conn-card">
            <div className="conn-card-head">
              <div className="conn-title">
                {bleStatus === 'connected' ? <BluetoothConnected size={18} className="accent-cyan" /> : <Bluetooth size={18} />}
                <span>{isNativeIos ? 'Bluetooth LE (Native iPad CoreBluetooth)' : 'Bluetooth LE (ไร้สาย — iPad / Windows)'}</span>
              </div>
              <span className={`status-badge status-${bleStatus}`}>
                {bleStatus === 'connected' && 'เชื่อมต่อแล้ว'}
                {bleStatus === 'connecting' && 'กำลังเชื่อมต่อ...'}
                {bleStatus === 'pairing' && 'รอ PAIR APP บนเครื่อง'}
                {bleStatus === 'off' && 'ยังไม่เชื่อมต่อ'}
                {bleStatus === 'unsupported' && 'ไม่รองรับในเบราว์เซอร์นี้'}
              </span>
            </div>

            <p className="conn-desc">
              ใช้โปรโตคอล BLE เดียวกับแอพ FLOW Mix เดิม ค่าทุกอย่างบันทึกใน DSP ของเครื่อง FLOW 8 โดยตรง และซิงก์สองทาง (ขยับมือบนเครื่องแล้วเว็บขยับตามบน iPad Bluefy)
              <br />
              <span style={{ opacity: 0.8 }}>* หมายเหตุ: เครื่อง FLOW 8 จำ Bluetooth Pair ได้ครั้งละ 1 แอพ หากสลับกลับไปใช้แอพ FLOW Mix เดิม ค่าเสียงทุกอย่างยังอยู่ครบ แค่กด PAIR APP ใหม่ 1 ครั้งครับ</span>
            </p>

            {bleStatus === 'pairing' && (
              <div className="pairing-box">
                <strong>กำลังรอการจับคู่ (PAIR APP):</strong>
                <ol>
                  <li>บนตัวเครื่อง FLOW 8 กดปุ่ม <code>MENU</code></li>
                  <li>เลือก <code>PAIRING</code> → <code>PAIR APP</code> → กดยืนยัน</li>
                  <li>รอสักครู่ แอพจะเชื่อมต่อและจำเครื่องนี้อัตโนมัติ</li>
                </ol>
              </div>
            )}

            {bleStatus === 'connected' && (
              <>
                <div className="conn-meta-row">
                  <CheckCircle2 size={14} className="accent-green" />
                  <span>
                    {bleDeviceName} · {bleNotify ? '2-Way Sync + Live Meter (อ่านค่าจากเครื่องได้)' : 'TX-Only Mode (ส่งคำสั่งได้อย่างเดียว)'}
                  </span>
                </div>
                {!bleNotify && (
                  <div className="pairing-box">
                    <strong>ทำไมค่าบนหน้าจอยังไม่อัปเดตตามเครื่อง?</strong>
                    <p style={{ margin: '4px 0 0' }}>
                      Chrome/Edge บน Windows ไม่รองรับ BLE Notification ของ FLOW 8 (เนื่องจากชิปไม่มี CCCD) จึงส่งคำสั่งเข้าเครื่องได้อย่างเดียว —
                      <strong> วิธีดึงค่าจากเครื่อง:</strong> เสียบสาย <strong>USB</strong> แล้วกดเชื่อมต่อ <strong>USB MIDI</strong> ด้านขวา จากนั้นกด <strong>ดึงค่าปัจจุบัน (Sync)</strong> (หรือเปิดเว็บนี้บน <strong>iPad ผ่านแอพ Bluefy</strong> เพื่อซิงก์สองทางไร้สายครับ)
                    </p>
                  </div>
                )}
              </>
            )}

            <div className="conn-actions">
              {bleStatus === 'connected' || bleStatus === 'connecting' || bleStatus === 'pairing' ? (
                <>
                  <button type="button" className="btn-danger-sm" onClick={onDisconnectBle}>
                    ตัดการเชื่อมต่อ BLE
                  </button>
                  {bleStatus === 'connected' && (
                    <button type="button" className="btn-cyan-sm" onClick={onRequestSync}>
                      <RefreshCw size={13} />
                      <span>ดึงค่าปัจจุบัน (Sync)</span>
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  className="btn-cyan-sm"
                  disabled={bleStatus === 'unsupported'}
                  onClick={onConnectBle}
                >
                  <Bluetooth size={14} />
                  <span>เชื่อมต่อ FLOW 8 (Bluetooth)</span>
                </button>
              )}
              <button type="button" className="btn-ghost-sm" onClick={onResetBlePairing} title="ใช้เมื่อต้องการจับคู่ใหม่">
                สร้าง Pair ID ใหม่
              </button>
            </div>
          </div>

          {/* USB MIDI Card */}
          <div className="conn-card">
            <div className="conn-card-head">
              <div className="conn-title">
                <Usb size={18} className="accent-amber" />
                <span>USB MIDI (Notebook Windows)</span>
              </div>
              <span className={`status-badge status-${midiStatus}`}>
                {midiStatus === 'connected' && 'เชื่อมต่อแล้ว'}
                {midiStatus === 'off' && 'ยังไม่เชื่อมต่อ'}
                {midiStatus === 'unsupported' && 'ไม่รองรับ'}
              </span>
            </div>

            <p className="conn-desc">
              เสียบสาย USB จาก FLOW 8 เข้าคอม Windows (เปิดใน Chrome/Edge) ส่งคำสั่ง Fader/EQ/FX เข้าเครื่องได้ทันที
              <br />
              <span style={{ opacity: 0.85 }}>* วิธีดึงค่าทั้งหมดจากเครื่องเข้าเว็บผ่าน USB: กด <strong>MENU &gt; SNAPSHOTS &gt; MIDI DUMP</strong> บนตัวเครื่อง FLOW 8</span>
            </p>

            {midiStatus === 'connected' && (
              <div className="conn-meta-row">
                <CheckCircle2 size={14} className="accent-green" />
                <span>พอร์ต: {midiPortName}</span>
              </div>
            )}

            <div className="conn-actions">
              {midiStatus === 'connected' ? (
                <button type="button" className="btn-danger-sm" onClick={onDisconnectMidi}>
                  ตัดการเชื่อมต่อ USB MIDI
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-amber-sm"
                  disabled={midiStatus === 'unsupported'}
                  onClick={onConnectMidi}
                >
                  <Usb size={14} />
                  <span>เชื่อมต่อ USB MIDI</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {lastSyncedAt && (
          <div className="sync-banner">
            ซิงก์ข้อมูลล่าสุดจากเครื่อง FLOW 8 เมื่อ {lastSyncedAt}
          </div>
        )}

        {/* Live Protocol Debug Log */}
        <div className="log-box">
          <div className="log-head">
            <span>
              <Terminal size={13} style={{ display: 'inline', marginRight: 5 }} />
              Protocol Log (BLE / MIDI / RTA)
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="btn-ghost-sm" style={{ padding: '3px 8px', fontSize: 11 }} onClick={() => void copyLogs()}>
                {copied ? <Check size={12} /> : <Copy size={12} />}
                <span>{copied ? 'คัดลอกแล้ว' : 'คัดลอก Log'}</span>
              </button>
              <button type="button" className="icon-mini-btn" onClick={onClearLogs} title="ล้าง Log">
                <Trash2 size={13} />
              </button>
            </div>
          </div>
          <div className="log-scroll mono">
            {logs.length === 0 ? (
              <div className="log-empty">ยังไม่มีข้อมูลการสื่อสาร (กำลังทำงานในโหมด Demo จนกว่าจะกดเชื่อมต่อ)</div>
            ) : (
              logs.map((entry) => (
                <div key={entry.id} className={`log-line log-${entry.dir}`}>
                  <span className="log-time">{entry.time}</span>
                  <span className="log-tag">[{entry.transport.toUpperCase()}]</span>
                  <span>{entry.text}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
