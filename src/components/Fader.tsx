import React, { useRef } from 'react';
import { faderPosToLevel, LEVEL_0DB, levelToFaderPos } from '../protocol/constants';

interface FaderProps {
  value: number; // 0..127
  meter?: number; // 0..1
  accentColor?: string;
  muted?: boolean;
  onChange: (v: number) => void;
}

const SCALE_MARKS = [
  { label: '+10', pos: 1.0, major: true },
  { label: '+5', pos: 0.88, major: true },
  { label: '0', pos: 0.76, major: true, unity: true },
  { label: '-5', pos: 0.67, major: true },
  { label: '-10', pos: 0.58, major: true },
  { label: '-20', pos: 0.42, major: true },
  { label: '-30', pos: 0.30, major: true },
  { label: '-40', pos: 0.20, major: true },
  { label: '-∞', pos: 0.0, major: true },
];

// Fine FLOW Mix style horizontal tick marks along both sides of the fader slot
const TICK_POSITIONS: { pos: number; kind: 'unity' | 'major' | 'minor' }[] = [
  { pos: 1.0, kind: 'major' },
  { pos: 0.94, kind: 'minor' },
  { pos: 0.88, kind: 'major' },
  { pos: 0.82, kind: 'minor' },
  { pos: 0.76, kind: 'unity' },
  { pos: 0.715, kind: 'minor' },
  { pos: 0.67, kind: 'major' },
  { pos: 0.625, kind: 'minor' },
  { pos: 0.58, kind: 'major' },
  { pos: 0.50, kind: 'minor' },
  { pos: 0.42, kind: 'major' },
  { pos: 0.36, kind: 'minor' },
  { pos: 0.30, kind: 'major' },
  { pos: 0.25, kind: 'minor' },
  { pos: 0.20, kind: 'major' },
  { pos: 0.12, kind: 'minor' },
  { pos: 0.06, kind: 'minor' },
  { pos: 0.0, kind: 'major' },
];

export const Fader: React.FC<FaderProps> = ({
  value,
  meter = 0,
  accentColor = '#f59e0b',
  muted = false,
  onChange,
}) => {
  const railRef = useRef<HTMLDivElement | null>(null);
  const lastTapRef = useRef(0);

  const pos = levelToFaderPos(value); // 0..1

  const updateFromClientY = (clientY: number) => {
    const el = railRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const usable = Math.max(10, rect.height);
    const norm = 1 - (clientY - rect.top) / usable;
    onChange(faderPosToLevel(norm));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const now = performance.now();
    if (now - lastTapRef.current < 280) {
      onChange(LEVEL_0DB);
      lastTapRef.current = 0;
      return;
    }
    lastTapRef.current = now;

    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClientY(e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    updateFromClientY(e.clientY);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const step = e.shiftKey ? 1 : 2;
    const dir = e.deltaY < 0 ? 1 : -1;
    onChange(Math.max(0, Math.min(127, value + dir * step)));
  };

  const meterPct = Math.max(0, Math.min(100, meter * 100));

  return (
    <div className="fader-wrap">
      <div className="fader-scale">
        {SCALE_MARKS.map((m) => (
          <span
            key={m.label}
            className={`fader-mark ${m.unity ? 'is-unity' : ''}`}
            style={{ bottom: `${m.pos * 100}%` }}
          >
            {m.label}
          </span>
        ))}
      </div>

      <div
        className={`fader-track ${muted ? 'is-muted' : ''}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onWheel={handleWheel}
        role="slider"
        aria-valuemin={0}
        aria-valuemax={127}
        aria-valuenow={value}
      >
        <div ref={railRef} className="fader-rail-inner">
          {/* Console Tick Marks (like FLOW Mix app) */}
          <div className="fader-ticks" aria-hidden="true">
            {TICK_POSITIONS.map((tk) => (
              <div
                key={tk.pos}
                className={`fader-tick is-${tk.kind}`}
                style={{ bottom: `${tk.pos * 100}%` }}
              />
            ))}
          </div>

          <div className="fader-slot">
            <div
              className="fader-fill"
              style={{
                height: `${pos * 100}%`,
                background: muted ? '#475569' : accentColor,
              }}
            />
          </div>

          <div
            className="fader-cap"
            style={{
              bottom: `${pos * 100}%`,
              borderColor: muted ? '#64748b' : accentColor,
            }}
          >
            <div className="fader-cap-line" style={{ background: muted ? '#94a3b8' : accentColor }} />
          </div>
        </div>
      </div>

      <div className="meter-rail" aria-hidden="true">
        <div
          className="meter-bar"
          style={{
            height: `${muted ? 0 : meterPct}%`,
          }}
        />
      </div>
    </div>
  );
};
