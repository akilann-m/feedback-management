import React, { useState } from 'react';
import { X } from 'lucide-react';
import { apiFetch } from '../../api/client';
import { useModalEntrance } from '../../lib/motion';
import type { UserRow } from './types';

interface Props {
  staff: UserRow[];
  onClose: () => void;
  onCreated: () => Promise<void>;
}

export const AddTeamModal: React.FC<Props> = ({ staff, onClose, onCreated }) => {
  const modalRef = useModalEntrance();
  const [name, setName] = useState('');
  const [teamType, setTeamType] = useState('developer');
  const [memberIds, setMemberIds] = useState<string[]>([]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/rbac/teams', {
      method: 'POST',
      body: JSON.stringify({ name, team_type: teamType, member_user_ids: memberIds }),
    });
    await onCreated();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        ref={modalRef}
        className="modal-content"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '460px', padding: '24px' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
          <h2 style={{ fontSize: '18px', fontWeight: 700 }}>Create Team</h2>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
            <X size={18} />
          </button>
        </div>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '13px' }}>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Team Name (e.g. Web Squad)"
            style={{ height: '36px', padding: '0 10px' }}
          />
          <select value={teamType} onChange={(e) => setTeamType(e.target.value)} style={{ height: '36px', padding: '0 8px' }}>
            <option value="developer">Developer Team</option>
            <option value="business_support">Business Support Team</option>
            <option value="qa">QA Team</option>
            <option value="admin">Admin Team</option>
          </select>
          <div
            style={{
              maxHeight: '160px',
              overflowY: 'auto',
              padding: '8px',
              borderRadius: '6px',
              backgroundColor: 'var(--bg-card-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
            }}
          >
            {staff.map((u) => (
              <label key={u.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px' }}>
                <input
                  type="checkbox"
                  checked={memberIds.includes(u.id)}
                  onChange={() =>
                    setMemberIds((prev) => (prev.includes(u.id) ? prev.filter((id) => id !== u.id) : [...prev, u.id]))
                  }
                />
                <span>
                  {u.name} ({u.role.name})
                </span>
              </label>
            ))}
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
            <button type="button" onClick={onClose} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              Create Team
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
