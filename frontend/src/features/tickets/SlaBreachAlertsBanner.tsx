import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertOctagon, ArrowRight } from 'lucide-react';
import { apiFetch } from '../../api/client';
import type { Severity, TicketSlaState } from '../../api/tickets';
import { useAuth } from '../../context/AuthContext';
import { computeLiveSlaState, useLiveNow } from '../../lib/sla';

interface BreachedTicketAlert {
  id: string;
  serial_no: number;
  ticket_number: string;
  subject: string;
  severity: Severity;
  project: { id: string; code: string; slug: string; name: string };
  module_name?: string | null;
  status_name: string;
  action_owner_name?: string | null;
  sla: TicketSlaState;
}

interface Props {
  projectId?: string;
  onSelectTicket?: (id: string) => void;
  onOpenProject?: (slug: string) => void;
}

export const SlaBreachAlertsBanner: React.FC<Props> = ({ projectId, onSelectTicket, onOpenProject }) => {
  const { user } = useAuth();
  const isClient = user?.role.dashboard_archetype === 'client';

  const { data } = useQuery({
    queryKey: ['sla-alerts', projectId || 'all'],
    queryFn: () =>
      apiFetch<{ total: number; alerts: BreachedTicketAlert[] }>(
        projectId ? `/tickets/sla-alerts?project_id=${projectId}` : '/tickets/sla-alerts'
      ),
    enabled: Boolean(user) && !isClient,
    staleTime: 0,
    refetchInterval: 15_000,
  });

  const alerts = data?.alerts || [];
  const nowMs = useLiveNow(alerts.length > 0, 1000);

  if (isClient || alerts.length === 0) return null;

  return (
    <div className="sla-alert-banner" style={{ marginBottom: '16px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, fontSize: '13.5px' }}>
          <AlertOctagon size={16} color="#DC2626" />
          <span>
            SLA BREACHED ALERT: {alerts.length} open ticket{alerts.length === 1 ? '' : 's'} exceeded configured response time
          </span>
        </div>
        <span className="badge badge-breached" style={{ fontSize: '10.5px' }}>
          <span className="badge-dot" />
          ACTION REQUIRED
        </span>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
        {alerts.slice(0, 6).map((a) => {
          const live = computeLiveSlaState(a.sla, false, nowMs);
          return (
            <button
              key={a.id}
              type="button"
              onClick={() => {
                if (onSelectTicket) onSelectTicket(a.id);
                else if (onOpenProject) onOpenProject(a.project.slug || a.project.id);
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '5px 10px',
                borderRadius: '8px',
                backgroundColor: 'var(--bg-card)',
                border: '1px solid rgba(220, 38, 38, 0.45)',
                color: 'var(--text-main)',
                fontSize: '12px',
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <span className="badge badge-breached" style={{ fontSize: '10px', padding: '1px 6px' }}>
                BREACHED
              </span>
              <span className="font-mono" style={{ fontWeight: 700, color: '#DC2626' }}>
                #{a.ticket_number}
              </span>
              <span style={{ fontWeight: 600, maxWidth: '220px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {a.subject}
              </span>
              <span className="font-mono" style={{ fontSize: '10.5px', color: '#DC2626' }}>
                {live.detail}
              </span>
              <ArrowRight size={12} color="#DC2626" />
            </button>
          );
        })}
      </div>
    </div>
  );
};
