import React, { useState } from 'react';
import { X } from 'lucide-react';
import { apiFetch } from '../../api/client';
import { useModalEntrance } from '../../lib/motion';
import type { RoleOption, UserRow } from './types';

interface Props {
  roles: Array<Pick<RoleOption, 'id' | 'name'>>;
  managers: UserRow[];
  onClose: () => void;
  onCreated: () => Promise<void>;
}

export const AddUserModal: React.FC<Props> = ({ roles, managers, onClose, onCreated }) => {
  const modalRef = useModalEntrance();
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('Opsdesk@2026');
  const [roleId, setRoleId] = useState(roles[0]?.id || '');
  const [seniority, setSeniority] = useState('junior');
  const [reportsTo, setReportsTo] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/rbac/users', {
      method: 'POST',
      body: JSON.stringify({
        name,
        username: username.trim() || undefined,
        email,
        password,
        role_id: roleId || roles[0]?.id,
        seniority,
        reports_to_id: reportsTo || null,
      }),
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
          <h2 style={{ fontSize: '18px', fontWeight: 700 }}>Add User</h2>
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
            placeholder="Full Name"
            style={{ height: '36px', padding: '0 10px' }}
          />
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="User ID (optional login username)"
            style={{ height: '36px', padding: '0 10px' }}
          />
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email"
            style={{ height: '36px', padding: '0 10px' }}
          />
          <input
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Initial Password"
            style={{ height: '36px', padding: '0 10px' }}
          />
          <select value={roleId} onChange={(e) => setRoleId(e.target.value)} style={{ height: '36px', padding: '0 8px' }}>
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <select value={seniority} onChange={(e) => setSeniority(e.target.value)} style={{ height: '36px', padding: '0 8px' }}>
              <option value="lead">Lead</option>
              <option value="senior">Senior</option>
              <option value="junior">Junior</option>
              <option value="na">N/A</option>
            </select>
            <select value={reportsTo} onChange={(e) => setReportsTo(e.target.value)} style={{ height: '36px', padding: '0 8px' }}>
              <option value="">Reports to (Top)</option>
              {managers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
            <button type="button" onClick={onClose} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              Create User
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
