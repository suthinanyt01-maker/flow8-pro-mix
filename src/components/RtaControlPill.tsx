import React, { useState } from 'react';
import { Activity, RefreshCw, Usb, X } from 'lucide-react';
import type { AudioInputOption } from '../protocol/usbRta';

interface RtaControlPillProps {
  rtaActive: boolean;
  rtaDeviceLabel: string;
  rtaDevices: AudioInputOption[];
  onRefresh: () => Promise<AudioInputOption[]>;
  onStart: (deviceId?: string) => Promise<void>;
  onStop: () => void;
}

export const RtaControlPill: React.FC<RtaControlPillProps> = ({
  rtaActive,
  rtaDeviceLabel,
  rtaDevices,
  onRefresh,
  onStart,
  onStop,
}) => {
  const [open, setOpen] = useState(false);

  const toggleOpen = async () => {
    const next = !open;
    setOpen(next);
    if (next) {
      await onRefresh();
    }
  };

  return (
    <div className="rta-pill-wrap">
      <button
        type="button"
        className={`rta-toggle-btn ${rtaActive ? 'is-active' : ''}`}
        onClick={() => void toggleOpen()}
        title="RTA กราฟคลื่นความถี่สด (เฉพาะต่อสาย USB Audio จาก FLOW 8 เท่านั้น)"
      >
        <Activity size={14} />
        <span>{rtaActive ? 'USB RTA: ON' : 'USB RTA'}</span>
      </button>

      {open && (
        <div className="rta-popover">
          <div className="rta-pop-head">
            <div className="rta-pop-title">
              <Usb size={14} />
              <span>USB Audio RTA (Direct)</span>
            </div>
            <button type="button" className="icon-mini-btn" onClick={() => setOpen(false)}>
              <X size={14} />
            </button>
          </div>
          <p className="rta-pop-desc">
            ดึงสัญญาณเสียงดิจิทัลตรงจากสาย <strong>USB ของ FLOW 8</strong> (ไม่ใช่ไมโครโฟน) เหมาะสำหรับต่อคอม Windows หรือ iPad USB-C
          </p>

          {rtaActive ? (
            <div className="rta-active-box">
              <div className="rta-active-label">กำลังรับสัญญาณ: {rtaDeviceLabel}</div>
              <button type="button" className="btn-danger-sm" onClick={() => { onStop(); setOpen(false); }}>
                ปิด USB RTA
              </button>
            </div>
          ) : (
            <div className="rta-device-list">
              <div className="rta-list-bar">
                <span>เลือกอุปกรณ์ USB Audio Input</span>
                <button type="button" className="icon-mini-btn" onClick={() => void onRefresh()} title="รีเฟรชรายการ">
                  <RefreshCw size={13} />
                </button>
              </div>
              {rtaDevices.length === 0 ? (
                <button
                  type="button"
                  className="rta-dev-item is-primary"
                  onClick={async () => {
                    await onStart();
                    setOpen(false);
                  }}
                >
                  ขอสิทธิ์ค้นหาอุปกรณ์ USB Audio (FLOW 8)
                </button>
              ) : (
                rtaDevices.map((d) => (
                  <button
                    key={d.deviceId}
                    type="button"
                    className={`rta-dev-item ${d.isFlow8 ? 'is-flow8' : ''}`}
                    onClick={async () => {
                      await onStart(d.deviceId);
                      setOpen(false);
                    }}
                  >
                    <span>{d.label}</span>
                    {d.isFlow8 && <span className="flow8-tag">FLOW 8</span>}
                  </button>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
