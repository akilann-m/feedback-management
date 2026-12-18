import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { RotateCcw, RefreshCw, Download } from 'lucide-react';
import { apiFetch } from '../../api/client';
import { useAuth } from '../../context/AuthContext';

export const AuditAndEmailLogsTab: React.FC = () => {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();

  const { data: auditRes, refetch: refetchAudit } = useQuery({
    queryKey: ['audit-logs', 'settings'],
    queryFn: () =>
      apiFetch<{
        data: Array<{
          id: string;
          ticket_id?: string | null;
          ticket_serial_no?: number | null;
          actor_name: string;
          action: string;
          what_changed: string;
          can_recover: boolean;
          created_at: string;
        }>;
      }>('/audit-logs'),
    enabled: hasPermission('audit:view'),
  });

  const { data: emailLogsRes, refetch: refetchEmailLogs } = useQuery({
    queryKey: ['email-logs'],
    queryFn: () =>
      apiFetch<{
        data: Array<{ id: string; direction: string; event_type: string; to_emails: string[]; subject: string; status: string; created_at: string }>;
      }>('/notifications/email-logs'),
    enabled: hasPermission('email_log:view'),
  });

  const handleRecover = async (ticketId: string) => {
    await apiFetch(`/audit-logs/recover/${ticketId}`, { method: 'POST' });
    await refetchAudit();
    await queryClient.invalidateQueries({ queryKey: ['tickets'] });
  };

  return (
    <div className="set-anim" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontWeight: 700, fontSize: '14px' }}>Recent Audit Events & Soft-Delete Recovery</div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            type="button"
            onClick={() => {
              refetchAudit();
              refetchEmailLogs();
            }}
            className="btn-secondary"
          >
            <RefreshCw size={13} /> Refresh
          </button>
          <a href="/api/v1/audit-logs/export.csv" className="btn-secondary" style={{ textDecoration: 'none' }}>
            <Download size={13} /> CSV
          </a>
        </div>
      </div>

      <div className="ops-card" style={{ padding: 0, overflowX: 'auto' }}>
        <table className="ops-table">
          <thead>
            <tr>
              <th>Time</th>
              <th>User</th>
              <th>Action</th>
              <th>Details</th>
              <th style={{ textAlign: 'right' }}></th>
            </tr>
          </thead>
          <tbody>
            {(auditRes?.data || []).slice(0, 15).map((r) => (
              <tr key={r.id}>
                <td style={{ fontSize: '12px', whiteSpace: 'nowrap' }}>{new Date(r.created_at).toLocaleString()}</td>
                <td>{r.actor_name}</td>
                <td>
                  <span className="badge badge-progress">{r.action}</span>
                </td>
                <td>{r.what_changed}</td>
                <td>
                  {r.can_recover && r.ticket_id && hasPermission('audit:recover') && (
                    <button
                      type="button"
                      onClick={() => handleRecover(r.ticket_id!)}
                      className="btn-primary"
                      style={{ padding: '3px 9px', fontSize: '11.5px' }}
                    >
                      <RotateCcw size={12} /> Recover
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div style={{ fontWeight: 700, fontSize: '14px' }}>Email Delivery Log</div>
      <div className="ops-card" style={{ padding: 0, overflowX: 'auto' }}>
        <table className="ops-table">
          <thead>
            <tr>
              <th>Time</th>
              <th>Event</th>
              <th>To</th>
              <th>Subject</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {(emailLogsRes?.data || []).slice(0, 10).map((e) => (
              <tr key={e.id}>
                <td style={{ fontSize: '12px' }}>{new Date(e.created_at).toLocaleString()}</td>
                <td className="font-mono" style={{ fontSize: '11.5px' }}>
                  {e.event_type}
                </td>
                <td style={{ fontSize: '12px' }}>{e.to_emails.join(', ')}</td>
                <td>{e.subject}</td>
                <td>
                  <span className="badge badge-resolved">{e.status}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
