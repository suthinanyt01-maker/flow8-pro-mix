import React, { useEffect, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { parseFrequencyInput } from '../protocol/constants';

interface NumericControlProps {
  label?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  mode?: 'number' | 'frequency';
  decimals?: number;
  disabled?: boolean;
  accentColor?: string;
  onChange: (next: number) => void;
  onReset?: () => void;
}

export const NumericControl: React.FC<NumericControlProps> = ({
  label,
  value,
  min,
  max,
  step,
  unit = '',
  mode = 'number',
  decimals = 0,
  disabled = false,
  accentColor,
  onChange,
  onReset,
}) => {
  const safeValue = Number.isFinite(value) ? value : min;

  const formatVal = (v: number) => {
    const clean = Number.isFinite(v) ? v : min;
    if (mode === 'frequency') return `${Math.round(clean)}`;
    return decimals > 0 ? clean.toFixed(decimals) : `${Math.round(clean)}`;
  };

  const [draft, setDraft] = useState(formatVal(safeValue));
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!editing) {
      setDraft(formatVal(safeValue));
    }
  }, [safeValue, editing, mode, decimals]);

  const commit = (raw: string) => {
    setEditing(false);
    if (mode === 'frequency') {
      const parsed = parseFrequencyInput(raw, min, max);
      if (parsed !== null) {
        onChange(parsed);
        setDraft(formatVal(parsed));
      } else {
        setDraft(formatVal(safeValue));
      }
      return;
    }
    const parsed = parseFloat(raw.replace(',', '.'));
    if (!Number.isNaN(parsed)) {
      const clamped = Math.max(min, Math.min(max, parsed));
      const rounded = Number(clamped.toFixed(decimals));
      onChange(rounded);
      setDraft(formatVal(rounded));
    } else {
      setDraft(formatVal(safeValue));
    }
  };

  const nudge = (dir: -1 | 1) => {
    if (disabled) return;
    let delta = step;
    if (mode === 'frequency') {
      if (safeValue >= 5000) delta = 100;
      else if (safeValue >= 1000) delta = 50;
      else if (safeValue >= 200) delta = 10;
      else delta = 5;
    }
    const next = Math.max(min, Math.min(max, Number((safeValue + dir * delta).toFixed(decimals))));
    onChange(next);
  };

  return (
    <div className={`num-ctrl ${disabled ? 'is-disabled' : ''}`}>
      {label && (
        <div className="num-ctrl-label" onDoubleClick={onReset} title={onReset ? 'ดับเบิลคลิกเพื่อรีเซ็ต' : undefined}>
          <span>{label}</span>
          {unit && <span className="num-ctrl-unit">{unit}</span>}
        </div>
      )}
      <div className="num-ctrl-row" style={accentColor ? { borderColor: `${accentColor}55` } : undefined}>
        <button
          type="button"
          className="num-btn"
          disabled={disabled || safeValue <= min}
          onClick={() => nudge(-1)}
          aria-label={`ลด ${label || ''}`}
        >
          <Minus size={14} />
        </button>
        <input
          type="text"
          inputMode={mode === 'frequency' ? 'text' : 'decimal'}
          className="num-input"
          disabled={disabled}
          value={draft}
          onFocus={(e) => {
            setEditing(true);
            e.target.select();
          }}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => commit(draft)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              commit(draft);
              (e.target as HTMLInputElement).blur();
            } else if (e.key === 'Escape') {
              setEditing(false);
              setDraft(formatVal(safeValue));
              (e.target as HTMLInputElement).blur();
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              nudge(1);
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              nudge(-1);
            }
          }}
          onDoubleClick={onReset}
        />
        <button
          type="button"
          className="num-btn"
          disabled={disabled || safeValue >= max}
          onClick={() => nudge(1)}
          aria-label={`เพิ่ม ${label || ''}`}
        >
          <Plus size={14} />
        </button>
      </div>
    </div>
  );
};
