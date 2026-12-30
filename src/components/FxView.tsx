import React from 'react';
import { Sparkles, Timer, VolumeX } from 'lucide-react';
import { FX_PARAMS, FX_PRESETS } from '../protocol/constants';
import type { MixerState } from '../protocol/types';
import { NumericControl } from './NumericControl';

interface FxViewProps {
  state: MixerState;
  onFxPreset: (fx: 'fx1' | 'fx2', preset: number) => void;
  onFxParams: (fx: 'fx1' | 'fx2', p1: number, p2: boolean) => void;
  onFxMute: (muted: boolean) => void;
  onTempoBpm: (bpm: number) => void;
  onTapTempo: () => void;
}

export const FxView: React.FC<FxViewProps> = ({
  state,
  onFxPreset,
  onFxParams,
  onFxMute,
  onTempoBpm,
  onTapTempo,
}) => {
  return (
    <div className="fx-view">
      {/* Global FX Header: Mute + Tap Tempo + Exact BPM */}
      <div className="panel fx-global-bar">
        <div className="fx-global-left">
          <Sparkles size={18} className="accent-violet" />
          <div>
            <h2>Dual Studio FX Engines</h2>
            <p className="panel-sub">ควบคุม Reverb, Delay, Echo, Chorus พร้อม Tap Tempo และตั้งค่า BPM ตรง ๆ</p>
          </div>
        </div>

        <div className="fx-global-controls">
          <button
            type="button"
            className="btn-tap-tempo"
            onClick={onTapTempo}
          >
            <Timer size={16} />
            <span>TAP TEMPO</span>
          </button>

          <div style={{ width: 155 }}>
            <NumericControl
              label="TEMPO"
              unit="BPM"
              value={state.tempoBpm}
              min={50}
              max={250}
              step={1}
              accentColor="#a855f7"
              onChange={onTempoBpm}
            />
          </div>

          <button
            type="button"
            className={`btn-fx-mute-lg ${state.fxMute ? 'is-muted' : ''}`}
            onClick={() => onFxMute(!state.fxMute)}
          >
            <VolumeX size={16} />
            <span>{state.fxMute ? 'FX MUTED' : 'MUTE ALL FX'}</span>
          </button>
        </div>
      </div>

      {/* FX 1 and FX 2 Engines Side-by-Side */}
      <div className="fx-engines-grid">
        {(['fx1', 'fx2'] as const).map((fxId) => {
          const slot = state.fx[fxId];
          const presets = FX_PRESETS[fxId];
          const [p1Label, optA, optB] = FX_PARAMS[fxId][Math.max(0, Math.min(15, slot.preset - 1))];
          const accent = fxId === 'fx1' ? '#a855f7' : '#ec4899';

          return (
            <section key={fxId} className="panel fx-card" style={{ borderTopColor: accent }}>
              <div className="fx-card-head">
                <div>
                  <span className="fx-badge" style={{ background: `${accent}24`, color: accent }}>
                    {fxId === 'fx1' ? 'FX 1 · REVERB / MOD' : 'FX 2 · DELAY / ECHO'}
                  </span>
                  <h3>{presets[slot.preset - 1]}</h3>
                </div>
              </div>

              {/* 16 Presets Grid */}
              <div className="fx-presets-grid">
                {presets.map((name, idx) => {
                  const num = idx + 1;
                  const active = slot.preset === num;
                  return (
                    <button
                      key={name}
                      type="button"
                      className={`fx-preset-btn ${active ? 'is-active' : ''}`}
                      style={active ? { borderColor: accent, background: `${accent}22`, color: '#fff' } : undefined}
                      onClick={() => onFxPreset(fxId, num)}
                    >
                      <span className="fx-preset-num">{num}</span>
                      <span className="fx-preset-name">{name}</span>
                    </button>
                  );
                })}
              </div>

              {/* Param 1 & Param 2 */}
              <div className="fx-params-row">
                <div className="control-card">
                  <div className="control-card-head">
                    <span className="control-title">{p1Label.toUpperCase()}</span>
                    <span className="mono">{slot.param1}%</span>
                  </div>
                  <NumericControl
                    unit="%"
                    value={slot.param1}
                    min={0}
                    max={100}
                    step={2}
                    accentColor={accent}
                    onChange={(p1) => onFxParams(fxId, p1, slot.param2)}
                  />
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={slot.param1}
                    onChange={(e) => onFxParams(fxId, Number(e.target.value), slot.param2)}
                    className="styled-range"
                  />
                </div>

                <div className="control-card">
                  <div className="control-card-head">
                    <span className="control-title">CHARACTER / MODE</span>
                  </div>
                  <div className="fx-ab-switch">
                    <button
                      type="button"
                      className={!slot.param2 ? 'is-active' : ''}
                      style={!slot.param2 ? { background: accent, color: '#0b0e14' } : undefined}
                      onClick={() => onFxParams(fxId, slot.param1, false)}
                    >
                      {optA}
                    </button>
                    <button
                      type="button"
                      className={slot.param2 ? 'is-active' : ''}
                      style={slot.param2 ? { background: accent, color: '#0b0e14' } : undefined}
                      onClick={() => onFxParams(fxId, slot.param1, true)}
                    >
                      {optB}
                    </button>
                  </div>
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};
