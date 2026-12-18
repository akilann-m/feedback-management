import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { apiFetch } from '../../api/client';
import type { WorkflowStatusItem } from '../../api/projects';

export const WorkflowStatusesTab: React.FC = () => {
  const { data: statusesRes, refetch: refetchStatuses } = useQuery({
    queryKey: ['statuses', 'global'],
    queryFn: () => apiFetch<{ data: WorkflowStatusItem[] }>('/statuses'),
  });

  const [stName, setStName] = useState('');
  const [stClientLabel, setStClientLabel] = useState('In Progress');
  const [stClosed, setStClosed] = useState(false);
  const [stAging, setStAging] = useState(true);
  const [stRemarks, setStRemarks] = useState(false);
  const [stAutoHours, setStAutoHours] = useState('');
  const [error, setError] = useState('');

  const handleAddStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    await apiFetch('/statuses', {
      method: 'POST',
      body: JSON.stringify({
        name: stName,
        client_label: stClientLabel,
        is_closed: stClosed,
        is_aging: stAging,
        requires_remarks: stRemarks,
        auto_close_hours: stAutoHours ? Number(stAutoHours) : null,
        auto_target_status_name: stAutoHours ? 'Closed' : null,
      }),
    });
    setStName('');
    setStAutoHours('');
    await refetchStatuses();
  };

  const handleDeleteStatus = async (s: WorkflowStatusItem) => {
    if (!window.confirm(`Delete workflow status "${s.name}"?`)) return;
    setError('');
    try {
      await apiFetch(`/statuses/${s.id}`, { method: 'DELETE' });
      await refetchStatuses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete workflow status');
    }
  };

  return (
    <div className="set-anim" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {error && (
        <div
          className="ops-card"
          style={{ padding: '10px 14px', borderColor: 'var(--urgent-dot)', color: 'var(--urgent-text)', fontSize: '12.5px', fontWeight: 600 }}
        >
          {error}
        </div>
      )}
      <form onSubmit={handleAddStatus} className="ops-card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1.2fr 120px auto', gap: '10px' }}>
          <input
            type="text"
            required
            value={stName}
            onChange={(e) => setStName(e.target.value)}
            placeholder="Status Name (e.g. QA Review)"
            style={{ height: '34px', padding: '0 8px' }}
          />
          <input
            type="text"
            value={stClientLabel}
            onChange={(e) => setStClientLabel(e.target.value)}
            placeholder="Client Label"
            style={{ height: '34px', padding: '0 8px' }}
          />
          <input
            type="number"
            value={stAutoHours}
            onChange={(e) => setStAutoHours(e.target.value)}
            placeholder="Auto-close (h)"
            style={{ height: '34px', padding: '0 8px' }}
          />
          <button type="submit" className="btn-primary">
            <Plus size={14} /> Add Status
          </button>
        </div>
        <div style={{ display: 'flex', gap: '18px', fontSize: '12px' }}>
          <label style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
            <input type="checkbox" checked={stClosed} onChange={(e) => setStClosed(e.target.checked)} /> Closed
          </label>
          <label style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
            <input type="checkbox" checked={stAging} onChange={(e) => setStAging(e.target.checked)} /> Aging Active
          </label>
          <label style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
            <input type="checkbox" checked={stRemarks} onChange={(e) => setStRemarks(e.target.checked)} /> Require Remarks
          </label>
        </div>
      </form>

      <div className="ops-card" style={{ padding: 0, overflowX: 'auto' }}>
        <table className="ops-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Client Label</th>
              <th>Closed</th>
              <th>Aging</th>
              <th>Remarks Req</th>
              <th>Auto-Close</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {(statusesRes?.data || []).map((s) => (
              <tr key={s.id}>
                <td style={{ fontWeight: 600 }}>{s.name}</td>
                <td>{s.client_label}</td>
                <td>{s.is_closed ? 'Yes' : 'No'}</td>
                <td>{s.is_aging ? 'Yes' : 'No'}</td>
                <td>{s.requires_remarks ? 'Yes' : 'No'}</td>
                <td className="font-mono" style={{ fontSize: '11.5px' }}>
                  {s.auto_close_hours ? `${s.auto_close_hours}h` : '—'}
                </td>
                <td style={{ textAlign: 'right' }}>
                  <button
                    type="button"
                    onClick={() => handleDeleteStatus(s)}
                    title={`Delete ${s.name}`}
                    className="btn-secondary"
                    style={{ padding: '3px 8px', fontSize: '11.5px', color: 'var(--urgent-text)' }}
                  >
                    <Trash2 size={12} /> Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
