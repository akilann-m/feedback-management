import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Settings2, Trash2 } from 'lucide-react';
import { apiFetch } from '../../api/client';
import type { Archetype } from '../../api/auth';

interface RoleRow {
  id: string;
  slug: string;
  name: string;
  dashboard_archetype: string;
  hierarchy_rank: number;
  is_system_default?: boolean;
  permissions: string[];
}

interface PermissionRow {
  id: string;
  key: string;
  category: string;
  description?: string;
}

const DEFAULT_ROLE_PERMS = ['ticket:create_internal', 'ticket:update_dev_status', 'ticket:comment_internal'];

export const RolesMatrixTab: React.FC = () => {
  const queryClient = useQueryClient();

  const { data: rolesRes, refetch: refetchRoles } = useQuery({
    queryKey: ['rbac-roles'],
    queryFn: () => apiFetch<{ data: RoleRow[] }>('/rbac/roles'),
  });

  const { data: permsRes } = useQuery({
    queryKey: ['rbac-perms'],
    queryFn: () => apiFetch<{ data: PermissionRow[] }>('/rbac/permissions'),
  });

  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [rSlug, setRSlug] = useState('');
  const [rName, setRName] = useState('');
  const [rArchetype, setRArchetype] = useState<Archetype>('developer');
  const [rRank, setRRank] = useState(30);
  const [rPerms, setRPerms] = useState<string[]>(DEFAULT_ROLE_PERMS);
  const [roleMsg, setRoleMsg] = useState('');
  const [roleErr, setRoleErr] = useState('');

  const resetRoleForm = () => {
    setEditingRoleId(null);
    setRSlug('');
    setRName('');
    setRArchetype('developer');
    setRRank(30);
    setRPerms(DEFAULT_ROLE_PERMS);
  };

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    setRoleMsg('');
    setRoleErr('');
    if (editingRoleId) {
      await apiFetch(`/rbac/roles/${editingRoleId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: rName,
          dashboard_archetype: rArchetype,
          ticket_form_mode: rArchetype,
          hierarchy_rank: rRank,
          permission_keys: rPerms,
        }),
      });
      setRoleMsg(`Updated role '${rName}' (${rPerms.length} permissions).`);
      resetRoleForm();
    } else {
      await apiFetch('/rbac/roles', {
        method: 'POST',
        body: JSON.stringify({
          slug: rSlug,
          name: rName,
          dashboard_archetype: rArchetype,
          ticket_form_mode: rArchetype,
          hierarchy_rank: rRank,
          permission_keys: rPerms,
        }),
      });
      setRoleMsg(`Created role '${rName}'.`);
      resetRoleForm();
    }
    await refetchRoles();
    await queryClient.invalidateQueries({ queryKey: ['projects'] });
  };

  const handleDeleteRole = async (r: RoleRow) => {
    if (!window.confirm(`Delete custom role "${r.name}"?`)) return;
    setRoleMsg('');
    setRoleErr('');
    try {
      await apiFetch(`/rbac/roles/${r.id}`, { method: 'DELETE' });
      if (editingRoleId === r.id) resetRoleForm();
      await refetchRoles();
      setRoleMsg(`Deleted role '${r.name}'.`);
    } catch (err) {
      setRoleErr(err instanceof Error ? err.message : 'Failed to delete role');
    }
  };

  return (
    <div className="set-anim" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {roleMsg && (
        <div
          className="ops-card"
          style={{ padding: '10px 14px', borderColor: 'var(--resolved-dot)', fontSize: '12.5px', fontWeight: 600 }}
        >
          ✓ {roleMsg}
        </div>
      )}
      {roleErr && (
        <div
          className="ops-card"
          style={{ padding: '10px 14px', borderColor: 'var(--urgent-dot)', color: 'var(--urgent-text)', fontSize: '12.5px', fontWeight: 600 }}
        >
          {roleErr}
        </div>
      )}

      <form onSubmit={handleSaveRole} className="ops-card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ fontSize: '14px' }}>
            {editingRoleId ? `Editing Role: ${rName}` : 'Create Custom Role'}
          </strong>
          {editingRoleId && (
            <button
              type="button"
              onClick={resetRoleForm}
              className="btn-secondary"
              style={{ padding: '4px 10px', fontSize: '12px' }}
            >
              Cancel Edit
            </button>
          )}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 90px', gap: '10px' }}>
          <input
            type="text"
            required
            disabled={Boolean(editingRoleId)}
            value={rSlug}
            onChange={(e) => setRSlug(e.target.value)}
            placeholder="Slug (e.g. qa_lead)"
            style={{ height: '36px', padding: '0 10px', opacity: editingRoleId ? 0.65 : 1 }}
          />
          <input
            type="text"
            required
            value={rName}
            onChange={(e) => setRName(e.target.value)}
            placeholder="Display Name"
            style={{ height: '36px', padding: '0 10px' }}
          />
          <select
            value={rArchetype}
            onChange={(e) => setRArchetype(e.target.value as Archetype)}
            style={{ height: '36px', padding: '0 8px' }}
          >
            <option value="developer">Dashboard: Developer</option>
            <option value="business_support">Dashboard: Business Support</option>
            <option value="admin">Dashboard: Admin</option>
            <option value="client">Dashboard: Client</option>
          </select>
          <input
            type="number"
            min={1}
            max={99}
            value={rRank}
            onChange={(e) => setRRank(Number(e.target.value))}
            style={{ height: '36px', padding: '0 8px' }}
          />
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
            gap: '8px',
            fontSize: '12px',
            maxHeight: '220px',
            overflowY: 'auto',
            padding: '12px',
            borderRadius: '8px',
            backgroundColor: 'var(--bg-card-subtle)',
          }}
        >
          {(permsRes?.data || []).map((p) => (
            <label
              key={p.id}
              title={p.description || p.key}
              style={{ display: 'flex', alignItems: 'flex-start', gap: '7px', cursor: 'pointer' }}
            >
              <input
                type="checkbox"
                style={{ marginTop: '3px' }}
                checked={rPerms.includes(p.key)}
                onChange={() =>
                  setRPerms((prev) => (prev.includes(p.key) ? prev.filter((k) => k !== p.key) : [...prev, p.key]))
                }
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
        <button type="submit" className="btn-primary" style={{ alignSelf: 'flex-end' }}>
          {editingRoleId ? 'Save Role Permissions' : 'Create Custom Role'}
        </button>
      </form>

      <div className="ops-card" style={{ padding: 0, overflowX: 'auto' }}>
        <table className="ops-table">
          <thead>
            <tr>
              <th>Role</th>
              <th>Dashboard View</th>
              <th>Rank</th>
              <th>Permissions</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {(rolesRes?.data || []).map((r) => (
              <tr key={r.id}>
                <td>
                  <strong>{r.name}</strong>
                  <div className="font-mono" style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>
                    {r.slug}
                  </div>
                </td>
                <td>
                  <span className="badge badge-progress">{r.dashboard_archetype}</span>
                </td>
                <td className="font-mono">{r.hierarchy_rank}</td>
                <td>
                  <span>{r.permissions.length}</span>
                  {(r.permissions.includes('project:view_internal') ||
                    r.permissions.includes('project:view_external') ||
                    r.permissions.includes('project:view_all')) && (
                    <div style={{ fontSize: '11px', color: 'var(--primary)', marginTop: '2px' }}>
                      {[
                        r.permissions.includes('project:view_all') && 'All Spaces',
                        r.permissions.includes('project:view_internal') && 'Internal',
                        r.permissions.includes('project:view_external') && 'External',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  )}
                </td>
                <td style={{ textAlign: 'right' }}>
                  {r.slug !== 'super_admin' ? (
                    <div className="ops-table-actions">
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: '4px 10px', fontSize: '11.5px' }}
                        onClick={() => {
                          setEditingRoleId(r.id);
                          setRSlug(r.slug);
                          setRName(r.name);
                          setRArchetype(r.dashboard_archetype as Archetype);
                          setRRank(r.hierarchy_rank);
                          setRPerms(r.permissions);
                          setRoleMsg('');
                          setRoleErr('');
                        }}
                      >
                        <Settings2 size={12} /> Edit Matrix
                      </button>
                      {!r.is_system_default && (
                        <button
                          type="button"
                          onClick={() => handleDeleteRole(r)}
                          title={`Delete ${r.name}`}
                          className="btn-secondary"
                          style={{ padding: '4px 8px', fontSize: '11.5px', color: 'var(--urgent-text)' }}
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  ) : (
                    <span style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>Full Governance</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
