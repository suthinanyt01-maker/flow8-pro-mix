import { widthToOctaves } from '../protocol/constants';
import type { EqBand } from '../protocol/types';

/**
 * Smooth Constant-Q Analog-Style Console EQ Response (in dB)
 * - Peaking bands: rounded symmetrical bell dome (no pointy RBJ high-gain tent spike),
 *   smoothly controlled by FLOW Mix WIDTH (1.0 narrow .. 20.0 wide).
 * - Shelf bands: smooth 2nd-order musical Butterworth S-curve.
 * - Low Cut (HPF): authentic 12 dB/oct Butterworth roll-off (-3 dB at cutoff).
 */
export function bandResponseDb(band: EqBand, f: number): number {
  if (!Number.isFinite(band.gain) || Math.abs(band.gain) < 0.01) return 0;
  const f0 = Math.max(20, Math.min(20000, Number.isFinite(band.freq) ? band.freq : 1000));
  const freq = Math.max(10, f);

  if (band.type === 'lowshelf') {
    // Smooth musical 2nd-order low shelf transitioning cleanly around f0
    const ratio = freq / f0;
    const slope = 2.4;
    return band.gain / (1 + Math.pow(ratio, slope));
  }

  if (band.type === 'highshelf') {
    // Smooth musical 2nd-order high shelf transitioning cleanly around f0
    const ratio = f0 / freq;
    const slope = 2.4;
    return band.gain / (1 + Math.pow(ratio, slope));
  }

  // Peaking bell: smooth rounded top with natural analog skirts in log-frequency (octave) space
  const oct = Math.log2(freq / f0);
  const bw = widthToOctaves(Number.isFinite(band.width) ? band.width : 1.0);
  const x = (2 * oct) / Math.max(0.08, bw);
  const x2 = x * x;
  return band.gain / (1 + x2 * (0.72 + 0.28 * x2));
}

/** 2nd-order Butterworth High-Pass Filter (12 dB/oct Low Cut) response in dB */
export function lowCutResponseDb(lowCutHz: number, f: number): number {
  if (lowCutHz < 20) return 0;
  const ratio = lowCutHz / Math.max(1, f);
  const magSq = 1 / (1 + Math.pow(ratio, 4));
  return Math.max(-28, 10 * Math.log10(Math.max(1e-6, magSq)));
}

export function totalEqResponseDb(bands: EqBand[], lowCutHz: number, f: number): number {
  let db = lowCutResponseDb(lowCutHz, f);
  for (let i = 0; i < bands.length; i++) {
    db += bandResponseDb(bands[i], f);
  }
  return Math.max(-24, Math.min(24, db));
}

export const MIN_FREQ = 20;
export const MAX_FREQ = 20000;
const LOG_MIN = Math.log10(MIN_FREQ);
const LOG_MAX = Math.log10(MAX_FREQ);

export const freqToNormX = (hz: number): number => {
  const clamped = Math.max(MIN_FREQ, Math.min(MAX_FREQ, hz));
  return (Math.log10(clamped) - LOG_MIN) / (LOG_MAX - LOG_MIN);
};

export const normXToFreq = (x: number): number => {
  const clamped = Math.max(0, Math.min(1, x));
  return Math.round(Math.pow(10, LOG_MIN + clamped * (LOG_MAX - LOG_MIN)));
};
