import React, { useEffect, useRef, useState } from 'react';
import { BAND_COLORS, formatHz } from '../protocol/constants';
import type { EqBand } from '../protocol/types';
import type { UsbAudioRta } from '../protocol/usbRta';
import {
  bandResponseDb,
  freqToNormX,
  normXToFreq,
  totalEqResponseDb,
} from '../utils/eqMath';

interface EqGraphCanvasProps {
  bands: EqBand[];
  lowCutHz?: number;
  selectedBand: number;
  onSelectBand: (index: number) => void;
  onChangeBand: (index: number, patch: Partial<EqBand>) => void;
  allowFreqDrag?: boolean;
  rtaEngine?: UsbAudioRta | null;
  rtaActive?: boolean;
  accentColor?: string;
  height?: number;
}

const GRID_FREQS = [20, 30, 50, 100, 200, 300, 500, 1000, 2000, 3000, 5000, 10000, 20000];
const LABELED_FREQS = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
const GRID_DBS = [15, 10, 5, 0, -5, -10, -15];

const PAD = { top: 20, right: 18, bottom: 28, left: 42 };
const DB_RANGE = 18;

export const EqGraphCanvas: React.FC<EqGraphCanvasProps> = ({
  bands,
  lowCutHz = 0,
  selectedBand,
  onSelectBand,
  onChangeBand,
  allowFreqDrag = true,
  rtaEngine = null,
  rtaActive = false,
  accentColor = '#22d3ee',
  height = 280,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingIdxRef = useRef<number | null>(null);
  const [dragReadout, setDragReadout] = useState<{ x: number; y: number; text: string } | null>(null);
  const [canvasWidth, setCanvasWidth] = useState(640);

  // Track container width responsively
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && w > 100) setCanvasWidth(Math.floor(w));
    });
    ro.observe(el);
    setCanvasWidth(Math.floor(el.clientWidth || 640));
    return () => ro.disconnect();
  }, []);

  const dbToY = (db: number, plotH: number) =>
    PAD.top + ((DB_RANGE - db) / (DB_RANGE * 2)) * plotH;

  const yToDb = (y: number, plotH: number) => {
    const norm = (y - PAD.top) / plotH;
    const db = DB_RANGE - norm * (DB_RANGE * 2);
    return Number(Math.max(-15, Math.min(15, db)).toFixed(1));
  };

  // Render loop (runs at 60fps when USB RTA is active; renders immediately on param changes when idle)
  useEffect(() => {
    let rafId = 0;

    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvasWidth;
      const h = height;

      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);

      const plotW = w - PAD.left - PAD.right;
      const plotH = h - PAD.top - PAD.bottom;

      // Background
      const bgGrad = ctx.createLinearGradient(0, PAD.top, 0, h - PAD.bottom);
      bgGrad.addColorStop(0, '#0a0f18');
      bgGrad.addColorStop(0.5, '#0d1421');
      bgGrad.addColorStop(1, '#090d15');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // Vertical frequency grid lines
      ctx.lineWidth = 1;
      for (const f of GRID_FREQS) {
        const x = PAD.left + freqToNormX(f) * plotW;
        ctx.strokeStyle = LABELED_FREQS.includes(f) ? 'rgba(148, 163, 184, 0.16)' : 'rgba(148, 163, 184, 0.07)';
        ctx.beginPath();
        ctx.moveTo(x, PAD.top);
        ctx.lineTo(x, PAD.top + plotH);
        ctx.stroke();

        if (LABELED_FREQS.includes(f)) {
          ctx.fillStyle = '#64748b';
          ctx.font = '10px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          const lbl = f >= 1000 ? `${f / 1000}k` : `${f}`;
          ctx.fillText(lbl, x, h - 10);
        }
      }

      // Horizontal dB grid lines
      for (const db of GRID_DBS) {
        const y = dbToY(db, plotH);
        ctx.strokeStyle = db === 0 ? 'rgba(226, 232, 240, 0.28)' : 'rgba(148, 163, 184, 0.12)';
        ctx.lineWidth = db === 0 ? 1.2 : 1;
        ctx.beginPath();
        ctx.moveTo(PAD.left, y);
        ctx.lineTo(PAD.left + plotW, y);
        ctx.stroke();

        ctx.fillStyle = db === 0 ? '#cbd5e1' : '#64748b';
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`${db > 0 ? '+' : ''}${db}`, PAD.left - 8, y + 3.5);
      }

      // Clip plotting area
      ctx.save();
      ctx.beginPath();
      ctx.rect(PAD.left, PAD.top, plotW, plotH);
      ctx.clip();

      // Optional Direct USB Audio RTA Spectrum Layer
      if (rtaActive && rtaEngine) {
        const spec = rtaEngine.readSpectrum();
        if (spec) {
          const { bins, peaks, sampleRate } = spec;
          const nyquist = sampleRate / 2;
          const binCount = bins.length;
          const cols = Math.min(180, Math.floor(plotW / 3));

          // Live FFT fill
          ctx.beginPath();
          ctx.moveTo(PAD.left, PAD.top + plotH);
          for (let i = 0; i <= cols; i++) {
            const norm = i / cols;
            const freq = normXToFreq(norm);
            const idx = Math.max(1, Math.min(binCount - 1, Math.round((freq / nyquist) * binCount)));
            const dbVal = bins[idx]; // -95..-5
            const magNorm = Math.max(0, Math.min(1, (dbVal + 92) / 86));
            const x = PAD.left + norm * plotW;
            const y = PAD.top + plotH - magNorm * plotH;
            ctx.lineTo(x, y);
          }
          ctx.lineTo(PAD.left + plotW, PAD.top + plotH);
          ctx.closePath();

          const rtaGrad = ctx.createLinearGradient(0, PAD.top, 0, PAD.top + plotH);
          rtaGrad.addColorStop(0, 'rgba(34, 211, 238, 0.42)');
          rtaGrad.addColorStop(0.65, 'rgba(14, 165, 233, 0.16)');
          rtaGrad.addColorStop(1, 'rgba(14, 165, 233, 0.02)');
          ctx.fillStyle = rtaGrad;
          ctx.fill();

          // Peak hold hairline
          ctx.beginPath();
          for (let i = 0; i <= cols; i++) {
            const norm = i / cols;
            const freq = normXToFreq(norm);
            const idx = Math.max(1, Math.min(binCount - 1, Math.round((freq / nyquist) * binCount)));
            const magNorm = Math.max(0, Math.min(1, (peaks[idx] + 92) / 86));
            const x = PAD.left + norm * plotW;
            const y = PAD.top + plotH - magNorm * plotH;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }

      // Low-cut shaded attenuation region
      if (lowCutHz >= 20) {
        const lcX = PAD.left + freqToNormX(lowCutHz) * plotW;
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.65)';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(lcX, PAD.top);
        ctx.lineTo(lcX, PAD.top + plotH);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = 'rgba(244, 63, 94, 0.09)';
        ctx.fillRect(PAD.left, PAD.top, lcX - PAD.left, plotH);

        ctx.fillStyle = '#fb7185';
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.fillText(`HPF ${lowCutHz}Hz`, Math.min(lcX + 5, PAD.left + plotW - 70), PAD.top + 14);
      }

      const samples = Math.min(640, Math.max(300, Math.floor(plotW / 1.5)));
      const zeroY = dbToY(0, plotH);

      // Subtle individual band curves for all active bands (so overlapping bells look clear & natural)
      bands.forEach((b, idx) => {
        if (Math.abs(b.gain) < 0.05) return;
        const bandColor = bands.length <= 4 ? BAND_COLORS[idx % BAND_COLORS.length] : accentColor;
        const isSel = idx === selectedBand;
        ctx.beginPath();
        ctx.moveTo(PAD.left, zeroY);
        for (let i = 0; i <= samples; i++) {
          const norm = i / samples;
          const freq = normXToFreq(norm);
          const db = bandResponseDb(b, freq);
          ctx.lineTo(PAD.left + norm * plotW, dbToY(db, plotH));
        }
        ctx.lineTo(PAD.left + plotW, zeroY);
        ctx.closePath();
        ctx.fillStyle = isSel ? `${bandColor}28` : `${bandColor}10`;
        ctx.fill();

        if (isSel) {
          ctx.beginPath();
          for (let i = 0; i <= samples; i++) {
            const norm = i / samples;
            const freq = normXToFreq(norm);
            const db = bandResponseDb(b, freq);
            const x = PAD.left + norm * plotW;
            const y = dbToY(db, plotH);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = `${bandColor}75`;
          ctx.lineWidth = 1.25;
          ctx.lineJoin = 'round';
          ctx.stroke();
        }
      });

      // Total EQ response fill & smooth glowing stroke
      ctx.beginPath();
      for (let i = 0; i <= samples; i++) {
        const norm = i / samples;
        const freq = normXToFreq(norm);
        const db = totalEqResponseDb(bands, lowCutHz, freq);
        const x = PAD.left + norm * plotW;
        const y = dbToY(db, plotH);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }

      ctx.save();
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 2.6;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.shadowColor = accentColor;
      ctx.shadowBlur = 10;
      ctx.stroke();
      ctx.restore();

      // Subtle fill under/over 0dB line
      ctx.lineTo(PAD.left + plotW, zeroY);
      ctx.lineTo(PAD.left, zeroY);
      ctx.closePath();
      ctx.fillStyle = `${accentColor}16`;
      ctx.fill();

      ctx.restore(); // end clip

      // Draw interactive band nodes
      bands.forEach((b, idx) => {
        const x = PAD.left + freqToNormX(b.freq) * plotW;
        const y = dbToY(b.gain, plotH);
        const isSelected = idx === selectedBand;
        const color = bands.length <= 4 ? BAND_COLORS[idx % BAND_COLORS.length] : accentColor;
        const r = isSelected ? 12 : 9.5;

        if (isSelected) {
          ctx.beginPath();
          ctx.arc(x, y, r + 6, 0, Math.PI * 2);
          ctx.fillStyle = `${color}2b`;
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = isSelected ? color : '#111827';
        ctx.fill();
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = color;
        ctx.stroke();

        ctx.fillStyle = isSelected ? '#090d15' : '#f8fafc';
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${idx + 1}`, x, y + 0.5);
      });

      ctx.restore();

      if (rtaActive && rtaEngine) {
        rafId = requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [bands, lowCutHz, selectedBand, canvasWidth, height, rtaActive, rtaEngine, accentColor]);

  // Pointer interaction (touch + mouse friendly)
  const getPlotCoords = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const plotW = rect.width - PAD.left - PAD.right;
    const plotH = rect.height - PAD.top - PAD.bottom;
    return { x, y, plotW, plotH };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getPlotCoords(e.clientX, e.clientY);
    if (!pt) return;

    // Hit-test nearest band node within generous touch radius (32px)
    let bestIdx = -1;
    let bestDist = 36;
    bands.forEach((b, idx) => {
      const bx = PAD.left + freqToNormX(b.freq) * pt.plotW;
      const by = dbToY(b.gain, pt.plotH);
      const dist = Math.hypot(pt.x - bx, pt.y - by);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = idx;
      }
    });

    if (bestIdx >= 0) {
      draggingIdxRef.current = bestIdx;
      onSelectBand(bestIdx);
      e.currentTarget.setPointerCapture(e.pointerId);
      const b = bands[bestIdx];
      setDragReadout({
        x: pt.x,
        y: Math.max(24, pt.y - 26),
        text: `#${bestIdx + 1} · ${formatHz(b.freq)} · ${b.gain > 0 ? '+' : ''}${b.gain.toFixed(1)} dB`,
      });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const idx = draggingIdxRef.current;
    if (idx === null || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const pt = getPlotCoords(e.clientX, e.clientY);
    if (!pt) return;

    const gain = yToDb(pt.y, pt.plotH);
    const patch: Partial<EqBand> = { gain };
    let freq = bands[idx].freq;

    if (allowFreqDrag) {
      const normX = Math.max(0, Math.min(1, (pt.x - PAD.left) / pt.plotW));
      freq = normXToFreq(normX);
      patch.freq = freq;
    }

    onChangeBand(idx, patch);
    setDragReadout({
      x: Math.max(70, Math.min(canvasWidth - 70, pt.x)),
      y: Math.max(24, pt.y - 26),
      text: `#${idx + 1} · ${formatHz(freq)} · ${gain > 0 ? '+' : ''}${gain.toFixed(1)} dB`,
    });
  };

  const handlePointerUp = () => {
    draggingIdxRef.current = null;
    setDragReadout(null);
  };

  return (
    <div ref={containerRef} className="eq-canvas-wrap">
      <canvas
        ref={canvasRef}
        className="eq-canvas"
        style={{ width: '100%', height: `${height}px` }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      />
      {dragReadout && (
        <div
          className="eq-drag-badge"
          style={{ left: `${dragReadout.x}px`, top: `${dragReadout.y}px` }}
        >
          {dragReadout.text}
        </div>
      )}
    </div>
  );
};
