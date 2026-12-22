import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Mail, Save, Trash2 } from 'lucide-react';
import { apiFetch } from '../../api/client';
import type { ProjectModuleItem } from '../../api/projects';

interface Props {
  projectId: string;
  onFlash: (msg: string) => void;
}

export const ProjectEmailRoutesTab: React.FC<Props> = ({ projectId, onFlash }) => {
  const { data: modsRes } = useQuery({
    queryKey: ['modules', projectId],
    queryFn: () => apiFetch<{ data: ProjectModuleItem[] }>(`/projects/${projectId}/modules`),
  });

  const { data: routesRes, refetch: refetchRoutes } = useQuery({
    queryKey: ['email-routes', projectId],
    queryFn: () =>
      apiFetch<{
        data: Array<{
          id: string;
          module_name: string;
          leader_name: string;
          to_emails: string[];
          cc_emails: string[];
        }>;
      }>(`/projects/${projectId}/email-routes`),
  });

  const [routeModId, setRouteModId] = useState('');
  const [routeLeader, setRouteLeader] = useState('');
  const [routeTo, setRouteTo] = useState('');
  const [routeCc, setRouteCc] = useState('');

  const handleSaveRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!routeLeader.trim()) return;
    await apiFetch(`/projects/${projectId}/email-routes`, {
      method: 'PUT',
      body: JSON.stringify({
        module_id: routeModId || null,
        leader_name: routeLeader,
        to_emails: routeTo.split(',').map((s) => s.trim()).filter(Boolean),
        cc_emails: routeCc.split(',').map((s) => s.trim()).filter(Boolean),
        notify_on_new_feedback: true,
        notify_on_status_change: true,
      }),
    });
    setRouteLeader('');
    setRouteTo('');
    setRouteCc('');
    await refetchRoutes();
    onFlash('Email alert rule saved');
  };

  const handleDeleteRoute = async (ruleId: string) => {
    if (!window.confirm('Delete this email alert rule?')) return;
    await apiFetch(`/projects/${projectId}/email-routes/${ruleId}`, { method: 'DELETE' });
    await refetchRoutes();
    onFlash('Email alert rule deleted');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <form onSubmit={handleSaveRoute} className="ops-card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ fontWeight: 700, fontSize: '14px', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Mail size={15} color="var(--primary)" /> Module Email Routing (To / CC)
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
          <select value={routeModId} onChange={(e) => setRouteModId(e.target.value)} style={{ height: '36px', padding: '0 10px', fontSize: '13px' }}>
            <option value="">Project Default (All Modules)</option>
            {(modsRes?.data || []).map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            required
            value={routeLeader}
            onChange={(e) => setRouteLeader(e.target.value)}
            placeholder="Owner / Leader Name"
            style={{ height: '36px', padding: '0 10px', fontSize: '13px' }}
          />
        </div>
        <input
          type="text"
          value={routeTo}
          onChange={(e) => setRouteTo(e.target.value)}
          placeholder="To emails (comma-separated)"
          style={{ height: '36px', padding: '0 10px', fontSize: '13px' }}
        />
        <div style={{ display: 'flex', gap: '10px' }}>
          <input
            type="text"
            value={routeCc}
            onChange={(e) => setRouteCc(e.target.value)}
            placeholder="CC emails (comma-separated)"
            style={{ flex: 1, height: '36px', padding: '0 10px', fontSize: '13px' }}
          />
          <button type="submit" className="btn-primary">
            <Save size={14} /> Save Rule
          </button>
        </div>
      </form>

      <div className="ops-card" style={{ padding: 0, overflowX: 'auto' }}>
        <table className="ops-table">
          <thead>
            <tr>
              <th>Module</th>
              <th>Leader</th>
              <th>To</th>
              <th>CC</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {(routesRes?.data || []).length === 0 ? (
              <tr>
                <td colSpan={5} style={{ textAlign: 'center', padding: '24px', color: 'var(--text-subtle)' }}>
                  No email alert rules configured for this project yet.
                </td>
              </tr>
            ) : (
              (routesRes?.data || []).map((r) => (
                <tr key={r.id}>
                  <td style={{ fontWeight: 600 }}>{r.module_name}</td>
                  <td>{r.leader_name}</td>
                  <td style={{ fontSize: '12.5px' }}>{r.to_emails.join(', ') || '—'}</td>
                  <td style={{ fontSize: '12.5px' }}>{r.cc_emails.join(', ') || '—'}</td>
                  <td style={{ textAlign: 'right' }}>
                    <div className="ops-table-actions">
                      <button
                        type="button"
                        onClick={() => handleDeleteRoute(r.id)}
                        title="Delete rule"
                        className="btn-secondary"
                        style={{ padding: '4px 8px', color: 'var(--urgent-text)' }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
