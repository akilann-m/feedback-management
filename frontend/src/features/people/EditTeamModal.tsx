import React, { useState } from 'react';
import { X } from 'lucide-react';
import { apiFetch } from '../../api/client';
import { useModalEntrance } from '../../lib/motion';
import type { TeamRow, UserRow } from './types';

interface Props {
  team: TeamRow;
  staff: UserRow[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export const EditTeamModal: React.FC<Props> = ({ team, staff, onClose, onSaved }) => {
  const modalRef = useModalEntrance();
  const [name, setName] = useState(team.name);
  const [teamType, setTeamType] = useState(team.team_type || 'developer');
  const [description, setDescription] = useState(team.description || '');
  const [leadUserId, setLeadUserId] = useState(team.lead_user_id || '');
  const [memberIds, setMemberIds] = useState<string[]>(() =>
    team.members.map((m) => m.user_id)
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleLeadChange = (nextLeadId: string) => {
    setLeadUserId(nextLeadId);
    if (nextLeadId && !memberIds.includes(nextLeadId)) {
      setMemberIds((prev) => [...prev, nextLeadId]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await apiFetch(`/rbac/teams/${team.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: name.trim(),
          team_type: teamType,
          description: description.trim() || null,
          lead_user_id: leadUserId || null,
          member_user_ids: memberIds,
        }),
      });
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update team');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        ref={modalRef}
        className="modal-content"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '480px', padding: '24px' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
          <h2 style={{ fontSize: '18px', fontWeight: 700 }}>Edit Team</h2>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
            <X size={18} />
          </button>
        </div>

        {error && (
          <div
            style={{
              marginBottom: '12px',
              padding: '8px 10px',
              borderRadius: '6px',
              backgroundColor: 'var(--urgent-bg)',
              color: 'var(--urgent-text)',
              fontSize: '12.5px',
              fontWeight: 600,
            }}
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '13px' }}>
          <div>
            <label style={{ fontSize: '11px', color: 'var(--text-subtle)', display: 'block', marginBottom: '3px' }}>
              Team Name
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Team Name (e.g. Web Squad)"
              style={{ width: '100%', height: '36px', padding: '0 10px' }}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <div>
              <label style={{ fontSize: '11px', color: 'var(--text-subtle)', display: 'block', marginBottom: '3px' }}>
                Team Type
              </label>
              <select
                value={teamType}
                onChange={(e) => setTeamType(e.target.value)}
                style={{ width: '100%', height: '36px', padding: '0 8px' }}
              >
                <option value="developer">Developer Team</option>
                <option value="business_support">Business Support Team</option>
                <option value="qa">QA Team</option>
                <option value="admin">Admin Team</option>
                <option value="mixed">Mixed Team</option>
              </select>
            </div>

            <div>
              <label style={{ fontSize: '11px', color: 'var(--text-subtle)', display: 'block', marginBottom: '3px' }}>
                Team Lead
              </label>
              <select
                value={leadUserId}
                onChange={(e) => handleLeadChange(e.target.value)}
                style={{ width: '100%', height: '36px', padding: '0 8px' }}
              >
                <option value="">No dedicated lead</option>
                {staff.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label style={{ fontSize: '11px', color: 'var(--text-subtle)', display: 'block', marginBottom: '3px' }}>
              Description (Optional)
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short scope or responsibilities"
              style={{ width: '100%', height: '36px', padding: '0 10px' }}
            />
          </div>

          <div>
            <label style={{ fontSize: '11px', color: 'var(--text-subtle)', display: 'block', marginBottom: '4px' }}>
              Members ({memberIds.length} selected)
            </label>
            <div
              style={{
                maxHeight: '180px',
                overflowY: 'auto',
                padding: '8px',
                borderRadius: '6px',
                backgroundColor: 'var(--bg-card-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
              }}
            >
              {staff.map((u) => {
                const isLead = u.id === leadUserId;
                return (
                  <label key={u.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px' }}>
                    <input
                      type="checkbox"
                      checked={memberIds.includes(u.id)}
                      onChange={() => {
                        if (isLead && memberIds.includes(u.id)) {
                          setLeadUserId('');
                        }
                        setMemberIds((prev) =>
                          prev.includes(u.id) ? prev.filter((id) => id !== u.id) : [...prev, u.id]
                        );
                      }}
                    />
                    <span>
                      {u.name} ({u.role.name}){isLead ? ' · Lead' : ''}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
            <button type="button" onClick={onClose} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
