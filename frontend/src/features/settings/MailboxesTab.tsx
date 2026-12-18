import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { apiFetch } from '../../api/client';

export const MailboxesTab: React.FC = () => {
  const { data: mailboxesRes, refetch: refetchMailboxes } = useQuery({
    queryKey: ['mailboxes'],
    queryFn: () =>
      apiFetch<{ data: Array<{ id: string; provider: string; mailbox_address: string; last_sync_status: string }> }>(
        '/notifications/mailboxes'
      ),
  });

  const [mbAddress, setMbAddress] = useState('');
  const [mbProvider, setMbProvider] = useState('gmail_oauth');

  const handleSaveMailbox = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/notifications/mailboxes', {
      method: 'POST',
      body: JSON.stringify({ provider: mbProvider, mailbox_address: mbAddress }),
    });
    setMbAddress('');
    await refetchMailboxes();
  };

  const handleDeleteMailbox = async (id: string, addr: string) => {
    if (!window.confirm(`Delete source mailbox "${addr}"?`)) return;
    await apiFetch(`/notifications/mailboxes/${id}`, { method: 'DELETE' });
    await refetchMailboxes();
  };

  return (
    <div className="ops-card set-anim" style={{ display: 'flex', flexDirection: 'column', gap: '12px', overflowX: 'auto' }}>
      <form onSubmit={handleSaveMailbox} style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr auto', gap: '10px' }}>
        <input
          type="email"
          required
          value={mbAddress}
          onChange={(e) => setMbAddress(e.target.value)}
          placeholder="support@company.com"
          style={{ height: '34px', padding: '0 10px' }}
        />
        <select value={mbProvider} onChange={(e) => setMbProvider(e.target.value)} style={{ height: '34px', padding: '0 8px' }}>
          <option value="gmail_oauth">Google Workspace / Gmail</option>
          <option value="ms_graph">Microsoft 365</option>
          <option value="webhook">Inbound Webhook</option>
        </select>
        <button type="submit" className="btn-primary">
          Save Mailbox
        </button>
      </form>
      <table className="ops-table">
        <thead>
          <tr>
            <th>Mailbox</th>
            <th>Provider</th>
            <th>Status</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {(mailboxesRes?.data || []).map((m) => (
            <tr key={m.id}>
              <td className="font-mono">{m.mailbox_address}</td>
              <td>{m.provider}</td>
              <td>
                <span className="badge badge-resolved">{m.last_sync_status}</span>
              </td>
              <td style={{ textAlign: 'right' }}>
                <button
                  type="button"
                  onClick={() => handleDeleteMailbox(m.id, m.mailbox_address)}
                  title={`Delete ${m.mailbox_address}`}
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
  );
};
