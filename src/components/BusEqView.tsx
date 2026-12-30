import React, { useState } from 'react';
import { Lock, RotateCcw, Unlock } from 'lucide-react';
import {
  dbToLimiter,
  formatHz,
  formatLevelDb,
  limiterToDb,
} from '../protocol/constants';
import type { BusId, EqBand, MixerState } from '../protocol/types';
import type { AudioInputOption, UsbAudioRta } from '../protocol/usbRta';
import { EqGraphCanvas } from './EqGraphCanvas';
import { NumericControl } from './NumericControl';
import { RtaControlPill } from './RtaControlPill';

interface BusEqViewProps {
  state: MixerState;
  selectedBus: 'main' | 'mon1' | 'mon2';
  rtaEngine: UsbAudioRta | null;
  rtaActive: boolean;
  rtaDeviceLabel: string;
  rtaDevices: AudioInputOption[];
  onRefreshRta: () => Promise<AudioInputOption[]>;
  onStartRta: (deviceId?: string) => Promise<void>;
  onStopRta: () => void;
  onSelectBus: (bus: 'main' | 'mon1' | 'mon2') => void;
  onChangeBand: (bus: BusId, bandIdx: number, patch: Partial<EqBand>) => void;
  onResetBusEq: (bus: BusId, resetFreqs?: boolean) => void;
  onLimiter: (bus: BusId, v: number) => void;
  onBusLevel: (bus: BusId, v: number) => void;
}

const BUS_META = {
  main: { label: 'MAIN BUS', color: '#f59e0b' },
  mon1: { label: 'MON 1 BUS', color: '#06b6d4' },
  mon2: { label: 'MON 2 BUS', color: '#14b8a6' },
} as const;

export const BusEqView: React.FC<BusEqViewProps> = ({
  state,
  selectedBus,
  rtaEngine,
  rtaActive,
  rtaDeviceLabel,
  rtaDevices,
  onRefreshRta,
  onStartRta,
  onStopRta,
  onSelectBus,
  onChangeBand,
  onResetBusEq,
  onLimiter,
  onBusLevel,
}) => {
  const [selectedBand, setSelectedBand] = useState(4); // 1kHz default
  const [customFreqUnlocked, setCustomFreqUnlocked] = useState(true);

  const bus = state.buses[selectedBus];
  const meta = BUS_META[selectedBus];
  const activeBand = bus.eq[selectedBand] || bus.eq[0];

  return (
    <div className="bus-eq-view">
      {/* Bus Switcher */}
      <div className="ch-tabs-bar">
        {(['main', 'mon1', 'mon2'] as const).map((id) => {
          const m = BUS_META[id];
          const active = selectedBus === id;
          return (
            <button
              key={id}
              type="button"
              className={`ch-tab-pill ${active ? 'is-active' : ''}`}
              style={active ? { borderColor: m.color, background: `${m.color}20`, color: m.color } : undefined}
              onClick={() => onSelectBus(id)}
            >
              <span className="ch-tab-dot" style={{ background: m.color }} />
              <span className="ch-tab-main">{m.label}</span>
              <span className="ch-tab-sub mono">{formatLevelDb(state.buses[id].level)} dB</span>
            </button>
          );
        })}
      </div>

      <section className="panel">
        <div className="panel-head">
          <div className="panel-title-group">
            <span className="ch-color-bar" style={{ background: meta.color }} />
            <div>
              <h2>{meta.label} — 9-Band EQ &amp; Limiter</h2>
              <p className="panel-sub">
                ปรับ Gain ทุกย่านแบบพิมพ์ตัวเลขได้ตรง ๆ หรือปลดล็อกเพื่อกรอกความถี่ (Hz) และ WIDTH / Q (0.3 กว้าง – 20.0 แคบ) แบบ Custom ผ่าน BLE
              </p>
            </div>
          </div>

          <div className="panel-actions">
            <RtaControlPill
              rtaActive={rtaActive}
              rtaDeviceLabel={rtaDeviceLabel}
              rtaDevices={rtaDevices}
              onRefresh={onRefreshRta}
              onStart={onStartRta}
              onStop={onStopRta}
            />
            <button
              type="button"
              className={`btn-ghost-sm ${customFreqUnlocked ? 'is-active-amber' : ''}`}
              onClick={() => setCustomFreqUnlocked((v) => !v)}
            >
              {customFreqUnlocked ? <Unlock size={14} /> : <Lock size={14} />}
              <span>{customFreqUnlocked ? 'Custom Freq: ON' : 'ISO Fixed Freq'}</span>
            </button>
            <button type="button" className="btn-ghost-sm" onClick={() => onResetBusEq(selectedBus, false)}>
              <RotateCcw size={14} />
              <span>Flat Gain</span>
            </button>
            <button type="button" className="btn-ghost-sm" onClick={() => onResetBusEq(selectedBus, true)}>
              <span>Reset ISO</span>
            </button>
          </div>
        </div>

        {/* 9-Band Graph */}
        <EqGraphCanvas
          bands={bus.eq}
          selectedBand={selectedBand}
          onSelectBand={setSelectedBand}
          onChangeBand={(idx, patch) => onChangeBand(selectedBus, idx, patch)}
          allowFreqDrag={customFreqUnlocked}
          rtaEngine={rtaEngine}
          rtaActive={rtaActive}
          accentColor={meta.color}
          height={250}
        />

        {/* Selected Band Precision Editor Bar */}
        {activeBand && (
          <div className="selected-bus-band-bar">
            <div className="sbb-title">
              <span className="band-num-badge" style={{ background: meta.color }}>
                {selectedBand + 1}
              </span>
              <div>
                <div className="sbb-name">Band #{selectedBand + 1} ({formatHz(activeBand.freq)})</div>
                <div className="sbb-sub">พิมพ์ค่าความถี่/เกน/WIDTH ได้แม่นยำ</div>
              </div>
            </div>

            <div className="sbb-controls">
              <NumericControl
                label="FREQ"
                unit="Hz"
                mode="frequency"
                value={activeBand.freq}
                min={20}
                max={20000}
                step={10}
                disabled={!customFreqUnlocked}
                accentColor={meta.color}
                onChange={(freq) => onChangeBand(selectedBus, selectedBand, { freq })}
                onReset={() => onChangeBand(selectedBus, selectedBand, { freq: activeBand.defaultFreq })}
              />
              <NumericControl
                label="GAIN"
                unit="dB"
                value={activeBand.gain}
                min={-15}
                max={15}
                step={0.5}
                decimals={1}
                accentColor={meta.color}
                onChange={(gain) => onChangeBand(selectedBus, selectedBand, { gain })}
                onReset={() => onChangeBand(selectedBus, selectedBand, { gain: 0 })}
              />
              <NumericControl
                label="WIDTH (Q)"
                unit="0.3–20.0"
                value={activeBand.width}
                min={0.3}
                max={20.0}
                step={0.1}
                decimals={1}
                disabled={!customFreqUnlocked}
                accentColor={meta.color}
                onChange={(width) => onChangeBand(selectedBus, selectedBand, { width })}
                onReset={() => onChangeBand(selectedBus, selectedBand, { width: activeBand.defaultWidth })}
              />
            </div>
          </div>
        )}

        {/* 9-Band Vertical Sliders + Direct dB Readout */}
        <div className="geq-sliders-grid">
          {bus.eq.map((band, idx) => {
            const active = selectedBand === idx;
            return (
              <div
                key={idx}
                className={`geq-col ${active ? 'is-selected' : ''}`}
                style={active ? { borderColor: meta.color } : undefined}
                onClick={() => setSelectedBand(idx)}
              >
                <span className="geq-band-idx">#{idx + 1}</span>
                <div className="geq-slider-box">
                  <input
                    type="range"
                    min={-15}
                    max={15}
                    step={0.1}
                    value={band.gain}
                    onChange={(e) => onChangeBand(selectedBus, idx, { gain: Number(e.target.value) })}
                    onDoubleClick={() => onChangeBand(selectedBus, idx, { gain: 0 })}
                    className="geq-vertical-range"
                  />
                </div>
                <input
                  type="number"
                  step={0.5}
                  min={-15}
                  max={15}
                  value={band.gain}
                  onChange={(e) => {
                    const n = parseFloat(e.target.value);
                    if (!Number.isNaN(n)) onChangeBand(selectedBus, idx, { gain: n });
                  }}
                  className="geq-db-input mono"
                />
                <div className="geq-freq-label mono">{formatHz(band.freq).replace(' Hz', '')}</div>
              </div>
            );
          })}
        </div>

        {/* Bus Limiter & Master Level Footer */}
        <div className="bus-bottom-grid">
          <div className="control-card">
            <div className="control-card-head">
              <span className="control-title">BRICKWALL LIMITER THRESHOLD</span>
              <span className="mono accent-amber">{limiterToDb(bus.limiter).toFixed(1)} dB</span>
            </div>
            <div className="bus-ctrl-row">
              <input
                type="range"
                min={0}
                max={127}
                value={bus.limiter}
                onChange={(e) => onLimiter(selectedBus, Number(e.target.value))}
                className="styled-range range-amber"
              />
              <NumericControl
                unit="dB"
                value={Number(limiterToDb(bus.limiter).toFixed(1))}
                min={-30}
                max={0}
                step={0.5}
                decimals={1}
                accentColor="#f59e0b"
                onChange={(db) => onLimiter(selectedBus, dbToLimiter(db))}
              />
            </div>
          </div>

          <div className="control-card">
            <div className="control-card-head">
              <span className="control-title">{meta.label} OUTPUT LEVEL</span>
              <span className="mono" style={{ color: meta.color }}>{formatLevelDb(bus.level)} dB</span>
            </div>
            <input
              type="range"
              min={0}
              max={127}
              value={bus.level}
              onChange={(e) => onBusLevel(selectedBus, Number(e.target.value))}
              className="styled-range"
            />
          </div>
        </div>
      </section>
    </div>
  );
};
