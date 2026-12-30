import React from 'react';
import { Sliders, VolumeX } from 'lucide-react';
import {
  formatLevelDb,
  formatPan,
  gainToDb,
  limiterToDb,
} from '../protocol/constants';
import type { BusId, EqBand, InputChannelState, MixLayer, MixerState } from '../protocol/types';
import { freqToNormX, totalEqResponseDb } from '../utils/eqMath';
import { Fader } from './Fader';

interface MixViewProps {
  state: MixerState;
  layer: MixLayer;
  meters: number[];
  selectedChannel: number;
  onChangeLayer: (layer: MixLayer) => void;
  onSelectChannel: (ch: number) => void;
  onOpenChannelEdit: (ch: number) => void;
  onOpenBusEq: (bus: BusId) => void;
  onInputLevel: (ch: number, v: number) => void;
  onInputSend: (ch: number, target: 'mon1' | 'mon2' | 'fx1' | 'fx2', v: number) => void;
  onInputPan: (ch: number, v: number) => void;
  onInputMute: (ch: number, muted: boolean) => void;
  onInputSolo: (ch: number, soloed: boolean) => void;
  onBusLevel: (bus: BusId, v: number) => void;
  onMainBalance: (v: number) => void;
  onFxMute: (muted: boolean) => void;
}

const LAYER_META: Record<MixLayer, { label: string; color: string; desc: string }> = {
  main: { label: 'MAIN MIX', color: '#f59e0b', desc: 'มิกซ์หลักออกลำโพง PA (Main L/R)' },
  mon1: { label: 'MON 1', color: '#06b6d4', desc: 'ส่งสัญญาณออก Monitor 1' },
  mon2: { label: 'MON 2', color: '#14b8a6', desc: 'ส่งสัญญาณออก Monitor 2' },
  fx1: { label: 'FX 1 SEND', color: '#a855f7', desc: 'ส่งสัญญาณเข้าเอฟเฟกต์ 1 (Reverb/Mod)' },
  fx2: { label: 'FX 2 SEND', color: '#ec4899', desc: 'ส่งสัญญาณเข้าเอฟเฟกต์ 2 (Delay/Echo)' },
};

const MiniEqSparkline: React.FC<{ bands: EqBand[]; lowCutHz: number; color: string }> = ({
  bands,
  lowCutHz,
  color,
}) => {
  const pts: string[] = [];
  const w = 84;
  const h = 28;
  for (let i = 0; i <= 64; i++) {
    const norm = i / 64;
    const freq = Math.pow(10, Math.log10(20) + norm * (Math.log10(20000) - Math.log10(20)));
    const db = totalEqResponseDb(bands, lowCutHz, freq);
    const x = (norm * w).toFixed(1);
    const y = (h / 2 - (db / 18) * (h / 2 - 2)).toFixed(1);
    pts.push(`${i === 0 ? 'M' : 'L'}${x},${y}`);
  }
  const lcX = lowCutHz >= 20 ? freqToNormX(lowCutHz) * w : -1;
  return (
    <svg className="mini-eq-svg" viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <line x1="0" y1={h / 2} x2={w} y2={h / 2} stroke="rgba(148,163,184,0.22)" strokeWidth="1" />
      {lcX > 0 && <line x1={lcX} y1="2" x2={lcX} y2={h - 2} stroke="#fb7185" strokeWidth="1" strokeDasharray="2,2" />}
      <path d={pts.join(' ')} fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
};

export const MixView: React.FC<MixViewProps> = ({
  state,
  layer,
  meters,
  selectedChannel,
  onChangeLayer,
  onSelectChannel,
  onOpenChannelEdit,
  onOpenBusEq,
  onInputLevel,
  onInputSend,
  onInputPan,
  onInputMute,
  onInputSolo,
  onBusLevel,
  onMainBalance,
  onFxMute,
}) => {
  const activeLayer = LAYER_META[layer];
  const activeBus = state.buses[layer];

  const getStripLevel = (inp: InputChannelState) => {
    if (layer === 'main') return inp.level;
    return inp.sends[layer];
  };

  const setStripLevel = (inp: InputChannelState, v: number) => {
    if (layer === 'main') onInputLevel(inp.ch, v);
    else onInputSend(inp.ch, layer, v);
  };

  return (
    <div className="mix-view">
      {/* Layer Switcher Bar (just like FLOW Mix app) */}
      <div className="layer-bar">
        <div className="layer-pills">
          {(Object.keys(LAYER_META) as MixLayer[]).map((key) => {
            const meta = LAYER_META[key];
            const active = layer === key;
            return (
              <button
                key={key}
                type="button"
                className={`layer-pill ${active ? 'is-active' : ''}`}
                style={active ? { borderColor: meta.color, color: meta.color, background: `${meta.color}1c` } : undefined}
                onClick={() => onChangeLayer(key)}
              >
                <span className="layer-dot" style={{ background: meta.color }} />
                {meta.label}
              </button>
            );
          })}
        </div>
        <div className="layer-hint">
          <span>{activeLayer.desc}</span>
          <button
            type="button"
            className={`fx-mute-chip ${state.fxMute ? 'is-muted' : ''}`}
            onClick={() => onFxMute(!state.fxMute)}
          >
            <VolumeX size={14} />
            {state.fxMute ? 'FX MUTED' : 'FX ON'}
          </button>
        </div>
      </div>

      {/* Console Strip Deck */}
      <div className="console-deck">
        <div className="strips-scroll">
          {state.inputs.map((inp, idx) => {
            const val = getStripLevel(inp);
            const isSelected = selectedChannel === inp.ch;
            return (
              <div
                key={inp.id}
                className={`channel-strip ${isSelected ? 'is-selected' : ''} ${inp.mute ? 'is-muted' : ''}`}
                onClick={() => onSelectChannel(inp.ch)}
              >
                <div className="strip-top-block">
                  {/* Top scribble header */}
                  <button
                    type="button"
                    className="strip-header"
                    style={{ borderTopColor: inp.color }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenChannelEdit(inp.ch);
                    }}
                    title="แตะเพื่อเปิดหน้าปรับแต่ง EQ / Gain / Comp"
                  >
                    <div className="strip-ch-row">
                      <span className="strip-ch-id">{inp.name}</span>
                      <Sliders size={12} className="strip-edit-icon" />
                    </div>
                    <div className="strip-custom-name">{inp.customName || inp.name}</div>
                  </button>

                  {/* Mini EQ curve preview (tap to jump straight into Custom EQ) */}
                  <button
                    type="button"
                    className="strip-eq-preview"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenChannelEdit(inp.ch);
                    }}
                    title="เปิดหน้าปรับ Custom EQ"
                  >
                    <MiniEqSparkline bands={inp.eq} lowCutHz={inp.lowCutHz} color={inp.color} />
                    <div className="strip-badges">
                      {inp.usbReturn ? (
                        <span className="mini-tag is-comp">{inp.ch === 5 ? 'USB 1/2' : 'USB 3/4'}</span>
                      ) : inp.pre ? (
                        <span className="mini-tag">G{Math.round(gainToDb(inp.gain))}</span>
                      ) : (
                        <span className="mini-tag">BT/USB</span>
                      )}
                      {inp.phantom48v && <span className="mini-tag is-48v">48V</span>}
                      {inp.lowCutHz >= 20 && <span className="mini-tag is-lc">LC</span>}
                      {inp.comp > 0 && <span className="mini-tag is-comp">C</span>}
                    </div>
                  </button>

                  {/* Pan slider on MAIN layer */}
                  {layer === 'main' ? (
                    <div className="strip-pan" onClick={(e) => e.stopPropagation()}>
                      <div className="strip-pan-row">
                        <span>PAN</span>
                        <span className="mono">{formatPan(inp.pan)}</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={127}
                        value={inp.pan}
                        onChange={(e) => onInputPan(inp.ch, Number(e.target.value))}
                        onDoubleClick={() => onInputPan(inp.ch, 64)}
                        className="pan-slider"
                      />
                    </div>
                  ) : (
                    <div className="strip-send-tag" style={{ color: activeLayer.color }}>
                      SEND → {activeLayer.label}
                    </div>
                  )}

                  {/* Mute & Solo */}
                  <div className="strip-buttons" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className={`strip-btn btn-mute ${inp.mute ? 'is-on' : ''}`}
                      onClick={() => onInputMute(inp.ch, !inp.mute)}
                    >
                      MUTE
                    </button>
                    <button
                      type="button"
                      className={`strip-btn btn-solo ${inp.solo ? 'is-on' : ''}`}
                      onClick={() => onInputSolo(inp.ch, !inp.solo)}
                    >
                      SOLO
                    </button>
                  </div>
                </div>

                {/* Fader + LED Meter */}
                <div className="strip-fader-area" onClick={(e) => e.stopPropagation()}>
                  <Fader
                    value={val}
                    meter={meters[idx] ?? 0}
                    accentColor={layer === 'main' ? inp.color : activeLayer.color}
                    muted={inp.mute}
                    onChange={(v) => setStripLevel(inp, v)}
                  />
                </div>

                {/* Exact integer dB readout */}
                <div className="strip-db-readout mono">
                  {val <= 0 ? (
                    'OFF'
                  ) : (
                    <>
                      {formatLevelDb(val)} <span className="db-unit">dB</span>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Master Bus Strip pinned on the right */}
        <div className="master-strip" style={{ borderTopColor: activeLayer.color }}>
          <div className="strip-top-block master-top-block">
            <div className="master-header">
              <span className="master-badge" style={{ background: `${activeLayer.color}22`, color: activeLayer.color }}>
                MASTER
              </span>
              <div className="master-title">{activeBus.name}</div>
            </div>

            {activeBus.eq.length > 0 ? (
              <button
                type="button"
                className="master-eq-btn"
                onClick={() => onOpenBusEq(activeBus.id)}
              >
                <Sliders size={14} />
                <span>9-Band EQ</span>
              </button>
            ) : (
              <div className="master-fx-info">
                <span>{state.fx[activeBus.id as 'fx1' | 'fx2']?.preset ? `Preset #${state.fx[activeBus.id as 'fx1' | 'fx2'].preset}` : 'FX Return'}</span>
              </div>
            )}

            {activeBus.id === 'main' ? (
              <div className="strip-pan">
                <div className="strip-pan-row">
                  <span>BAL</span>
                  <span className="mono">{formatPan(activeBus.balance)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={127}
                  value={activeBus.balance}
                  onChange={(e) => onMainBalance(Number(e.target.value))}
                  onDoubleClick={() => onMainBalance(64)}
                  className="pan-slider"
                />
              </div>
            ) : (
              <div className="master-spacer" />
            )}

            {activeBus.eq.length > 0 ? (
              <div className="master-lim-tag">
                LIM <span className="mono">{Math.round(limiterToDb(activeBus.limiter))} dB</span>
              </div>
            ) : (
              <button
                type="button"
                className={`strip-btn btn-mute ${state.fxMute ? 'is-on' : ''}`}
                onClick={() => onFxMute(!state.fxMute)}
              >
                {state.fxMute ? 'FX MUTED' : 'MUTE FX'}
              </button>
            )}
          </div>

          <div className="strip-fader-area">
            <Fader
              value={activeBus.level}
              meter={activeBus.id === 'main' ? (meters[7] ?? 0) : 0}
              accentColor={activeLayer.color}
              muted={(activeBus.id === 'fx1' || activeBus.id === 'fx2') && state.fxMute}
              onChange={(v) => onBusLevel(activeBus.id, v)}
            />
          </div>

          <div className="strip-db-readout mono" style={{ color: activeLayer.color }}>
            {activeBus.level <= 0 ? (
              'OFF'
            ) : (
              <>
                {formatLevelDb(activeBus.level)} <span className="db-unit">dB</span>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
