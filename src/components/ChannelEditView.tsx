import React, { useState } from 'react';
import {
  BookmarkPlus,
  RotateCcw,
  ShieldAlert,
  Trash2,
  Usb,
} from 'lucide-react';
import {
  BAND_COLORS,
  BUILTIN_EQ_PRESETS,
  formatHz,
  formatLevelDb,
  formatPan,
  gainToDb,
  dbToGain,
} from '../protocol/constants';
import type { EqBand, EqPreset, InputChannelState, MixerState } from '../protocol/types';
import type { AudioInputOption, UsbAudioRta } from '../protocol/usbRta';
import { EqGraphCanvas } from './EqGraphCanvas';
import { NumericControl } from './NumericControl';
import { RtaControlPill } from './RtaControlPill';

interface ChannelEditViewProps {
  state: MixerState;
  selectedChannel: number;
  customPresets: EqPreset[];
  rtaEngine: UsbAudioRta | null;
  rtaActive: boolean;
  rtaDeviceLabel: string;
  rtaDevices: AudioInputOption[];
  onRefreshRta: () => Promise<AudioInputOption[]>;
  onStartRta: (deviceId?: string) => Promise<void>;
  onStopRta: () => void;
  onSelectChannel: (ch: number) => void;
  onChangeName: (ch: number, name: string) => void;
  onChangeEqBand: (ch: number, bandIdx: number, patch: Partial<EqBand>) => void;
  onApplyPreset: (ch: number, preset: EqPreset) => void;
  onSaveCustomPreset: (name: string, ch: number) => void;
  onDeleteCustomPreset: (id: string) => void;
  onLowCutHz: (ch: number, hz: number) => void;
  onGain: (ch: number, v: number) => void;
  onComp: (ch: number, pct: number) => void;
  onPan: (ch: number, v: number) => void;
  onPhantom: (ch: number, on: boolean) => void;
  onUsbReturn: (ch: number, on: boolean) => void;
  onMute: (ch: number, muted: boolean) => void;
  onSolo: (ch: number, soloed: boolean) => void;
  onSend: (ch: number, target: 'mon1' | 'mon2' | 'fx1' | 'fx2', v: number) => void;
}

export const ChannelEditView: React.FC<ChannelEditViewProps> = ({
  state,
  selectedChannel,
  customPresets,
  rtaEngine,
  rtaActive,
  rtaDeviceLabel,
  rtaDevices,
  onRefreshRta,
  onStartRta,
  onStopRta,
  onSelectChannel,
  onChangeName,
  onChangeEqBand,
  onApplyPreset,
  onSaveCustomPreset,
  onDeleteCustomPreset,
  onLowCutHz,
  onGain,
  onComp,
  onPan,
  onPhantom,
  onUsbReturn,
  onMute,
  onSolo,
  onSend,
}) => {
  const [selectedBand, setSelectedBand] = useState(1);
  const [presetNameDraft, setPresetNameDraft] = useState('');
  const [showPresetSave, setShowPresetSave] = useState(false);

  const ch: InputChannelState =
    state.inputs.find((i) => i.ch === selectedChannel) || state.inputs[0];

  const resetAllEq = () => {
    ch.eq.forEach((b, idx) => {
      onChangeEqBand(ch.ch, idx, {
        freq: b.defaultFreq,
        gain: 0,
        width: b.defaultWidth,
      });
    });
  };

  const toggleLowCut = () => {
    if (ch.lowCutHz >= 20) onLowCutHz(ch.ch, 0);
    else onLowCutHz(ch.ch, 80);
  };

  return (
    <div className="channel-edit-view">
      {/* Channel Selector Strip */}
      <div className="ch-tabs-bar">
        {state.inputs.map((inp) => {
          const active = inp.ch === ch.ch;
          return (
            <button
              key={inp.id}
              type="button"
              className={`ch-tab-pill ${active ? 'is-active' : ''}`}
              style={active ? { borderColor: inp.color, background: `${inp.color}20` } : undefined}
              onClick={() => onSelectChannel(inp.ch)}
            >
              <span className="ch-tab-dot" style={{ background: inp.color }} />
              <span className="ch-tab-main">{inp.name}</span>
              {inp.customName && <span className="ch-tab-sub">{inp.customName}</span>}
            </button>
          );
        })}
      </div>

      {/* Main Content Grid */}
      <div className="ch-edit-layout">
        {/* Left/Top: Interactive 4-Band EQ + Precision Numeric Controls */}
        <section className="panel eq-main-panel">
          <div className="panel-head">
            <div className="panel-title-group">
              <span className="ch-color-bar" style={{ background: ch.color }} />
              <div>
                <div className="panel-title-row">
                  <h2>{ch.name} — 4-Band Parametric EQ</h2>
                  <input
                    type="text"
                    className="inline-name-input"
                    value={ch.customName}
                    placeholder="ตั้งชื่อช่อง..."
                    onChange={(e) => onChangeName(ch.ch, e.target.value)}
                  />
                </div>
                <p className="panel-sub">
                  พิมพ์ตัวเลขความถี่ (เช่น <code>245</code> หรือ <code>2.4k</code>), Gain (dB) และ WIDTH / Q (<code>0.3</code> กว้าง – <code>20.0</code> แคบ ตามโปรโตคอล FLOW 8 จริง) ได้ตรง ๆ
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
              <button type="button" className="btn-ghost-sm" onClick={resetAllEq}>
                <RotateCcw size={14} />
                <span>Flat EQ</span>
              </button>
            </div>
          </div>

          {/* Interactive EQ Graph */}
          <EqGraphCanvas
            bands={ch.eq}
            lowCutHz={ch.pre ? ch.lowCutHz : 0}
            selectedBand={selectedBand}
            onSelectBand={setSelectedBand}
            onChangeBand={(idx, patch) => onChangeEqBand(ch.ch, idx, patch)}
            allowFreqDrag
            rtaEngine={rtaEngine}
            rtaActive={rtaActive}
            accentColor={ch.color}
            height={265}
          />

          {/* 4-Band Direct Numeric Input Matrix (STAR FEATURE!) */}
          <div className="eq-bands-grid">
            {ch.eq.map((band, idx) => {
              const color = BAND_COLORS[idx % BAND_COLORS.length];
              const isSelected = selectedBand === idx;
              return (
                <div
                  key={band.label}
                  className={`eq-band-card ${isSelected ? 'is-selected' : ''}`}
                  style={isSelected ? { borderColor: color, boxShadow: `0 0 0 1px ${color}40` } : undefined}
                  onClick={() => setSelectedBand(idx)}
                >
                  <div className="eq-band-head">
                    <div className="eq-band-title">
                      <span className="band-num-badge" style={{ background: color }}>
                        {idx + 1}
                      </span>
                      <span>{band.label}</span>
                    </div>

                    {/* Shelf / Peak mode toggle on Low (0) and High (3) bands */}
                    {idx === 0 || idx === 3 ? (
                      <button
                        type="button"
                        className="band-type-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          const shelfType = idx === 0 ? 'lowshelf' : 'highshelf';
                          const nextType = band.type === 'peaking' ? shelfType : 'peaking';
                          onChangeEqBand(ch.ch, idx, {
                            type: nextType,
                            width: 0.8,
                          });
                        }}
                        title="สลับโหมด Shelf / Peak"
                      >
                        {band.type === 'peaking' ? 'PEAK' : 'SHELF'}
                      </button>
                    ) : (
                      <span className="band-type-tag">PEAK</span>
                    )}
                  </div>

                  {/* Direct Frequency (Hz) Numeric Input */}
                  <NumericControl
                    label="FREQ"
                    unit="Hz"
                    mode="frequency"
                    value={band.freq}
                    min={20}
                    max={20000}
                    step={10}
                    accentColor={color}
                    onChange={(freq) => onChangeEqBand(ch.ch, idx, { freq })}
                    onReset={() => onChangeEqBand(ch.ch, idx, { freq: band.defaultFreq })}
                  />

                  {/* Direct Gain (dB) Numeric Input */}
                  <NumericControl
                    label="GAIN"
                    unit="dB"
                    value={band.gain}
                    min={-15}
                    max={15}
                    step={0.5}
                    decimals={1}
                    accentColor={color}
                    onChange={(gain) => onChangeEqBand(ch.ch, idx, { gain })}
                    onReset={() => onChangeEqBand(ch.ch, idx, { gain: 0 })}
                  />

                  {/* Official FLOW 8 WIDTH / Q (Fix8 Mode 6: 0.3 wide .. 20.0 narrow) */}
                  <NumericControl
                    label="WIDTH (Q)"
                    unit="0.3–20.0"
                    value={band.width}
                    min={0.3}
                    max={20.0}
                    step={0.1}
                    decimals={1}
                    disabled={band.type !== 'peaking'}
                    accentColor={color}
                    onChange={(width) => onChangeEqBand(ch.ch, idx, { width })}
                    onReset={() => onChangeEqBand(ch.ch, idx, { width: band.defaultWidth })}
                  />

                  <div className="band-footer-info mono">
                    <span>{formatHz(band.freq)}</span>
                    <button
                      type="button"
                      className="band-zero-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        onChangeEqBand(ch.ch, idx, { gain: 0 });
                      }}
                    >
                      0 dB
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Presets Bar */}
          <div className="presets-bar">
            <div className="presets-list">
              {BUILTIN_EQ_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="preset-chip"
                  onClick={() => onApplyPreset(ch.ch, p)}
                >
                  {p.name}
                </button>
              ))}
              {customPresets.map((p) => (
                <div key={p.id} className="preset-chip is-custom">
                  <button type="button" onClick={() => onApplyPreset(ch.ch, p)}>
                    {p.name}
                  </button>
                  <button
                    type="button"
                    className="preset-del-btn"
                    onClick={() => onDeleteCustomPreset(p.id)}
                    title="ลบพรีเซ็ต"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              ))}
            </div>

            {showPresetSave ? (
              <div className="preset-save-form">
                <input
                  type="text"
                  placeholder="ชื่อพรีเซ็ต EQ..."
                  value={presetNameDraft}
                  onChange={(e) => setPresetNameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && presetNameDraft.trim()) {
                      onSaveCustomPreset(presetNameDraft, ch.ch);
                      setPresetNameDraft('');
                      setShowPresetSave(false);
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn-amber-sm"
                  onClick={() => {
                    onSaveCustomPreset(presetNameDraft, ch.ch);
                    setPresetNameDraft('');
                    setShowPresetSave(false);
                  }}
                >
                  บันทึก
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn-ghost-sm"
                onClick={() => setShowPresetSave(true)}
              >
                <BookmarkPlus size={14} />
                <span>บันทึก Preset</span>
              </button>
            )}
          </div>
        </section>

        {/* Right/Bottom: Preamp, Low-Cut Exact Hz, Comp, Sends */}
        <aside className="panel preamp-panel">
          <div className="panel-head-compact">
            <h3>Preamp &amp; Dynamics</h3>
            <div className="ch-quick-flags">
              <button
                type="button"
                className={`strip-btn btn-mute ${ch.mute ? 'is-on' : ''}`}
                onClick={() => onMute(ch.ch, !ch.mute)}
              >
                MUTE
              </button>
              <button
                type="button"
                className={`strip-btn btn-solo ${ch.solo ? 'is-on' : ''}`}
                onClick={() => onSolo(ch.ch, !ch.solo)}
              >
                SOLO
              </button>
            </div>
          </div>

          {ch.pre ? (
            <>
              {/* Low Cut (HPF) with Exact Hz Numeric Input */}
              <div className="control-card">
                <div className="control-card-head">
                  <span className="control-title">LOW CUT (HPF)</span>
                  <button
                    type="button"
                    className={`toggle-pill ${ch.lowCutHz >= 20 ? 'is-on-rose' : ''}`}
                    onClick={toggleLowCut}
                  >
                    {ch.lowCutHz >= 20 ? `ON (${ch.lowCutHz} Hz)` : 'OFF'}
                  </button>
                </div>
                <NumericControl
                  mode="frequency"
                  unit="Hz (20–600)"
                  value={ch.lowCutHz >= 20 ? ch.lowCutHz : 80}
                  min={20}
                  max={600}
                  step={5}
                  disabled={ch.lowCutHz < 20}
                  accentColor="#fb7185"
                  onChange={(hz) => onLowCutHz(ch.ch, hz)}
                />
                <input
                  type="range"
                  min={20}
                  max={600}
                  value={ch.lowCutHz >= 20 ? ch.lowCutHz : 20}
                  disabled={ch.lowCutHz < 20}
                  onChange={(e) => onLowCutHz(ch.ch, Number(e.target.value))}
                  className="styled-range range-rose"
                />
              </div>

              {/* Preamp Gain + 48V */}
              <div className="control-card">
                <div className="control-card-head">
                  <span className="control-title">PREAMP GAIN</span>
                  {ch.phantomCapable && (
                    <button
                      type="button"
                      className={`toggle-pill ${ch.phantom48v ? 'is-on-red' : ''}`}
                      onClick={() => {
                        if (!ch.phantom48v) {
                          if (window.confirm(`เปิดไฟ Phantom +48V ที่ ${ch.name} หรือไม่?`)) {
                            onPhantom(ch.ch, true);
                          }
                        } else {
                          onPhantom(ch.ch, false);
                        }
                      }}
                    >
                      <ShieldAlert size={12} />
                      <span>+48V {ch.phantom48v ? 'ON' : 'OFF'}</span>
                    </button>
                  )}
                </div>
                <NumericControl
                  unit="dB"
                  value={Number(gainToDb(ch.gain).toFixed(1))}
                  min={-20}
                  max={60}
                  step={1}
                  decimals={1}
                  accentColor="#f59e0b"
                  onChange={(db) => onGain(ch.ch, dbToGain(db))}
                  onReset={() => onGain(ch.ch, dbToGain(0))}
                />
                <input
                  type="range"
                  min={0}
                  max={127}
                  value={ch.gain}
                  onChange={(e) => onGain(ch.ch, Number(e.target.value))}
                  className="styled-range range-amber"
                />
              </div>

              {/* Compressor */}
              <div className="control-card">
                <div className="control-card-head">
                  <span className="control-title">COMPRESSOR</span>
                  <span className="mono accent-cyan">{ch.comp}%</span>
                </div>
                <NumericControl
                  unit="%"
                  value={ch.comp}
                  min={0}
                  max={100}
                  step={2}
                  accentColor="#22d3ee"
                  onChange={(pct) => onComp(ch.ch, pct)}
                  onReset={() => onComp(ch.ch, 0)}
                />
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={ch.comp}
                  onChange={(e) => onComp(ch.ch, Number(e.target.value))}
                  className="styled-range range-cyan"
                />
              </div>

              {/* CH 5/6 and 7/8 USB Return Routing */}
              {(ch.ch === 5 || ch.ch === 6) && (
                <div className="control-card">
                  <div className="control-card-head">
                    <span className="control-title">
                      <Usb size={13} /> INPUT SOURCE
                    </span>
                    <button
                      type="button"
                      className={`toggle-pill ${ch.usbReturn ? 'is-on-cyan' : ''}`}
                      onClick={() => onUsbReturn(ch.ch, !ch.usbReturn)}
                    >
                      {ch.usbReturn ? (ch.ch === 5 ? 'USB 1/2' : 'USB 3/4') : 'LINE IN'}
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="control-card">
              <p className="panel-sub">ช่อง USB/BT ไม่มี Preamp Gain, Low Cut และ Compressor ในฮาร์ดแวร์ FLOW 8</p>
            </div>
          )}

          {/* Pan / Balance */}
          <div className="control-card">
            <div className="control-card-head">
              <span className="control-title">{ch.stereo ? 'BALANCE' : 'PAN'}</span>
              <button type="button" className="mono reset-link" onClick={() => onPan(ch.ch, 64)}>
                {formatPan(ch.pan)}
              </button>
            </div>
            <input
              type="range"
              min={0}
              max={127}
              value={ch.pan}
              onChange={(e) => onPan(ch.ch, Number(e.target.value))}
              onDoubleClick={() => onPan(ch.ch, 64)}
              className="styled-range"
            />
          </div>

          {/* Bus Sends */}
          <div className="control-card">
            <div className="control-card-head">
              <span className="control-title">SENDS</span>
            </div>
            <div className="sends-list">
              {(
                [
                  { key: 'mon1', label: 'MON 1', color: '#06b6d4' },
                  { key: 'mon2', label: 'MON 2', color: '#14b8a6' },
                  { key: 'fx1', label: 'FX 1', color: '#a855f7' },
                  { key: 'fx2', label: 'FX 2', color: '#ec4899' },
                ] as const
              ).map((s) => (
                <div key={s.key} className="send-row">
                  <div className="send-row-head">
                    <span style={{ color: s.color }}>{s.label}</span>
                    <span className="mono">{formatLevelDb(ch.sends[s.key])} dB</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={127}
                    value={ch.sends[s.key]}
                    onChange={(e) => onSend(ch.ch, s.key, Number(e.target.value))}
                    className="styled-range"
                  />
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
