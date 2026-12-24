import React, { useState } from 'react';
import { X } from 'lucide-react';
import { apiFetch } from '../../api/client';
import { useModalEntrance } from '../../lib/motion';
import type { PermissionOption, RoleOption, UserRow } from './types';

interface Props {
  targetUser: UserRow;
  roles: RoleOption[];
  managers: UserRow[];
  permissions: PermissionOption[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export const EditUserAccessModal: React.FC<Props> = ({
  targetUser,
  roles,
  managers,
  permissions,
  onClose,
  onSaved,
}) => {
  const modalRef = useModalEntrance();
  const [roleId, setRoleId] = useState(targetUser.role.id);
  const [seniority, setSeniority] = useState(targetUser.seniority || 'junior');
  const [reportsTo, setReportsTo] = useState(targetUser.reports_to_id || '');
  const [grantedPerms, setGrantedPerms] = useState<string[]>(targetUser.granted_permissions || []);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const togglePerm = (key: string) => {
    setGrantedPerms((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await apiFetch(`/rbac/users/${targetUser.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          role_id: roleId,
          seniority,
          reports_to_id: reportsTo || null,
          granted_permissions: grantedPerms,
        }),
      });
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user access');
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
        style={{ maxWidth: '640px', padding: '24px', overflowY: 'auto' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
          <div>
            <h2 style={{ fontSize: '18px', fontWeight: 700 }}>Role & Space Permissions — {targetUser.name}</h2>
            <p style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>
              {targetUser.email} {targetUser.username ? `(@${targetUser.username})` : ''}
            </p>
          </div>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
            <X size={18} />
          </button>
        </div>

        {error && (
          <div
            style={{
              padding: '9px 12px',
              borderRadius: '6px',
              backgroundColor: 'var(--urgent-bg)',
              color: 'var(--urgent-text)',
              fontSize: '12.5px',
              marginBottom: '12px',
            }}
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '13px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
            <div>
              <label className="ops-label">Assigned Role</label>
              <select className="ops-select" value={roleId} onChange={(e) => setRoleId(e.target.value)}>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="ops-label">Seniority</label>
              <select className="ops-select" value={seniority} onChange={(e) => setSeniority(e.target.value)}>
                <option value="lead">Lead</option>
                <option value="senior">Senior</option>
                <option value="junior">Junior</option>
                <option value="na">N/A</option>
              </select>
            </div>
            <div>
              <label className="ops-label">Reports To</label>
              <select className="ops-select" value={reportsTo} onChange={(e) => setReportsTo(e.target.value)}>
                <option value="">Top-level / None</option>
                {managers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="ops-label">Direct Space & Permission Grants (Optional Overrides)</label>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))',
                gap: '8px',
                maxHeight: '220px',
                overflowY: 'auto',
                padding: '12px',
                borderRadius: '8px',
                backgroundColor: 'var(--bg-card-subtle)',
                fontSize: '12px',
              }}
            >
              {permissions.map((p) => (
                <label key={p.id} style={{ display: 'flex', alignItems: 'flex-start', gap: '7px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    style={{ marginTop: '3px' }}
                    checked={grantedPerms.includes(p.key)}
                    onChange={() => togglePerm(p.key)}
                  />
                  <div>
                    <div
                      className="font-mono"
                      style={{
                        fontWeight: p.key.startsWith('project:view') ? 700 : 500,
                        color: p.key.startsWith('project:view') ? 'var(--primary)' : 'inherit',
                      }}
                    >
                      {p.key}
                    </div>
                    {p.description && <div style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>{p.description}</div>}
                  </div>
                </label>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
            <button type="button" onClick={onClose} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Saving...' : 'Save Access'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
