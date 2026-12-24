import { useEffect, useState } from 'react';
import type { Severity, TicketSlaState } from '../api/tickets';

export const SEVERITY_ORDER: Severity[] = ['critical', 'high', 'medium', 'low'];
export type SlaUnit = 'days' | 'hours' | 'minutes';

export function inferBestUnit(minutesList: Array<number | undefined | null>): SlaUnit {
  const valid = minutesList.filter((v): v is number => typeof v === 'number' && v > 0);
  if (valid.length === 0) return 'hours';
  if (valid.every((v) => v % 1440 === 0)) return 'days';
  if (valid.every((v) => v % 60 === 0)) return 'hours';
  return 'minutes';
}

export function minutesToUnitValue(minutes: number | undefined | null, unit: SlaUnit): string {
  if (!minutes || minutes <= 0) return '';
  if (unit === 'days') return String(Math.max(1, Math.round(minutes / 1440)));
  if (unit === 'hours') return String(Math.max(1, Math.round(minutes / 60)));
  return String(minutes);
}

export function unitValueToMinutes(raw: string, unit: SlaUnit): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 1) return null;
  if (unit === 'days') return Math.round(num * 1440);
  if (unit === 'hours') return Math.round(num * 60);
  return Math.round(num);
}

export function useLiveNow(enabled: boolean, intervalMs = 1000): number {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [enabled, intervalMs]);
  return nowMs;
}

export function formatDurationSeconds(totalSeconds: number): string {
  const abs = Math.max(0, Math.floor(Math.abs(totalSeconds)));
  const d = Math.floor(abs / 86400);
  const h = Math.floor((abs % 86400) / 3600);
  const m = Math.floor((abs % 3600) / 60);
  const s = abs % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function formatMinutesLabel(minutes?: number | null): string {
  if (!minutes || minutes <= 0) return '—';
  if (minutes % 1440 === 0 && minutes >= 1440) return `${minutes / 1440}d`;
  if (minutes % 60 === 0 && minutes >= 60) return `${minutes / 60}h`;
  if (minutes >= 60) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  return `${minutes}m`;
}

export function computeLiveSlaState(
  sla: TicketSlaState | null | undefined,
  isClosed: boolean,
  nowMs: number
): { enabled: boolean; isBreached: boolean; status: TicketSlaState['status']; label: string; detail: string } {
  if (!sla || !sla.enabled || !sla.due_at) {
    return { enabled: false, isBreached: false, status: 'none', label: '', detail: '' };
  }
  const dueMs = new Date(sla.due_at).getTime();
  const remainingSec = Math.floor((dueMs - nowMs) / 1000);

  if (isClosed) {
    if (sla.is_breached) {
      return {
        enabled: true,
        isBreached: true,
        status: 'closed_breached',
        label: 'SLA BREACHED',
        detail: `Closed after ${formatMinutesLabel(sla.minutes)} SLA`,
      };
    }
    return {
      enabled: true,
      isBreached: false,
      status: 'met',
      label: 'SLA MET',
      detail: `Closed within ${formatMinutesLabel(sla.minutes)} SLA`,
    };
  }

  if (remainingSec <= 0) {
    return {
      enabled: true,
      isBreached: true,
      status: 'breached',
      label: 'BREACHED',
      detail: `Overtime +${formatDurationSeconds(Math.abs(remainingSec))}`,
    };
  }

  return {
    enabled: true,
    isBreached: false,
    status: 'active',
    label: `SLA ${formatDurationSeconds(remainingSec)}`,
    detail: `Target ${formatMinutesLabel(sla.minutes)}`,
  };
}
