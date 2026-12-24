import React, { useState } from 'react';
import { AlertOctagon, Clock, Save } from 'lucide-react';
import type { Severity, TicketSlaState } from '../api/tickets';
import { useStaggerEntrance } from '../lib/motion';
import {
  computeLiveSlaState,
  inferBestUnit,
  minutesToUnitValue,
  SEVERITY_ORDER,
  type SlaUnit,
  unitValueToMinutes,
} from '../lib/sla';

export const SlaBadge: React.FC<{
  sla?: TicketSlaState | null;
  isClosed: boolean;
  nowMs?: number;
}> = ({ sla, isClosed, nowMs }) => {
  const effectiveNow = nowMs ?? Date.now();
  const state = computeLiveSlaState(sla, isClosed, effectiveNow);
  if (!state.enabled) return null;

  if (state.isBreached) {
    return (
      <span className="badge badge-breached" title={state.detail} style={{ gap: '5px' }}>
        <AlertOctagon size={11} />
        <span>{state.label}</span>
      </span>
    );
  }

  if (state.status === 'met') {
    return (
      <span className="badge badge-resolved" title={state.detail}>
        {state.label}
      </span>
    );
  }

  return (
    <span className="badge badge-sla-active font-mono" title={state.detail} style={{ fontSize: '10.5px' }}>
      <Clock size={10} />
      <span>{state.label}</span>
    </span>
  );
};

interface SlaTimerInputProps {
  value: string;
  unit: SlaUnit;
  onValueChange: (val: string) => void;
  onUnitChange: (unit: SlaUnit) => void;
  placeholder?: string;
}

export const SlaTimerInput: React.FC<SlaTimerInputProps> = ({
  value,
  unit,
  onValueChange,
  onUnitChange,
  placeholder = 'Duration',
}) => {
  const maxVal = unit === 'days' ? 365 : unit === 'hours' ? 8760 : 525600;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
      <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-muted)' }}>Set Timer:</span>
      <div className="sla-timer-group">
        <input
          type="number"
          min={1}
          max={maxVal}
          value={value}
          onChange={(e) => onValueChange(e.target.value)}
          placeholder={placeholder}
          className="sla-timer-input"
        />
        <div className="sla-unit-track" role="group" aria-label="Timer unit">
          {(['days', 'hours', 'minutes'] as const).map((u) => (
            <button
              key={u}
              type="button"
              onClick={() => onUnitChange(u)}
              className={`sla-unit-pill ${unit === u ? 'active' : ''}`}
            >
              {u === 'days' ? 'Days' : u === 'hours' ? 'Hours' : 'Mins'}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

interface SlaSeverityEditorProps {
  initialMinutes?: Partial<Record<Severity, number>> | null;
  saving?: boolean;
  onSave: (minutesBySeverity: Partial<Record<Severity, number | null>>) => Promise<void>;
  compact?: boolean;
}

export const SlaSeverityEditor: React.FC<SlaSeverityEditorProps> = ({
  initialMinutes,
  saving = false,
  onSave,
  compact = false,
}) => {
  const [unit, setUnit] = useState<SlaUnit>(() =>
    inferBestUnit(SEVERITY_ORDER.map((s) => initialMinutes?.[s]))
  );

  const [draft, setDraft] = useState<Record<Severity, string>>(() => {
    const best = inferBestUnit(SEVERITY_ORDER.map((s) => initialMinutes?.[s]));
    return {
      critical: minutesToUnitValue(initialMinutes?.critical, best),
      high: minutesToUnitValue(initialMinutes?.high, best),
      medium: minutesToUnitValue(initialMinutes?.medium, best),
      low: minutesToUnitValue(initialMinutes?.low, best),
    };
  });

  const gridRef = useStaggerEntrance('.sla-sev-card', [compact]);

  const handleUnitSwitch = (nextUnit: SlaUnit) => {
    if (nextUnit === unit) return;
    setDraft((prev) => {
      const updated = { ...prev };
      for (const s of SEVERITY_ORDER) {
        const mins = unitValueToMinutes(prev[s], unit);
        updated[s] = minutesToUnitValue(mins, nextUnit);
      }
      return updated;
    });
    setUnit(nextUnit);
  };

  const handleSaveClick = async () => {
    const out: Partial<Record<Severity, number | null>> = {};
    for (const s of SEVERITY_ORDER) {
      out[s] = unitValueToMinutes(draft[s], unit);
    }
    await onSave(out);
  };

  const unitShort = unit === 'days' ? 'd' : unit === 'hours' ? 'hr' : 'min';
  const maxVal = unit === 'days' ? 365 : unit === 'hours' ? 8760 : 525600;

  return (
    <div ref={gridRef} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--text-muted)' }}>
          Configure SLA by Severity
        </span>
        <div className="sla-unit-track">
          {(['days', 'hours', 'minutes'] as const).map((u) => (
            <button
              key={u}
              type="button"
              onClick={() => handleUnitSwitch(u)}
              className={`sla-unit-pill ${unit === u ? 'active' : ''}`}
            >
              {u === 'days' ? 'Days' : u === 'hours' ? 'Hours' : 'Minutes'}
            </button>
          ))}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: compact ? 'repeat(2, 1fr)' : 'repeat(auto-fit, minmax(130px, 1fr))', gap: '10px' }}>
        {SEVERITY_ORDER.map((sev) => (
          <div
            key={sev}
            className="sla-sev-card"
            style={{
              padding: '10px 12px',
              borderRadius: '10px',
              border: '1px solid var(--border-subtle)',
              backgroundColor: 'var(--bg-card)',
              transition: 'border-color 0.2s ease, transform 0.2s ease',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '7px' }}>
              <span className={`badge badge-${sev}`} style={{ fontSize: '10px', padding: '2px 8px' }}>
                {sev.toUpperCase()}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <input
                type="number"
                min={1}
                max={maxVal}
                placeholder="Not set"
                value={draft[sev]}
                onChange={(e) => setDraft((prev) => ({ ...prev, [sev]: e.target.value }))}
                className="ops-input"
                style={{ minHeight: '34px', padding: '4px 10px', fontSize: '13.5px', fontWeight: 600 }}
              />
              <span style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--text-subtle)' }}>{unitShort}</span>
            </div>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button type="button" onClick={handleSaveClick} disabled={saving} className="btn-primary" style={{ padding: '6px 14px', fontSize: '12px' }}>
          <Save size={12} /> {saving ? 'Saving...' : 'Save SLA'}
        </button>
      </div>
    </div>
  );
};
