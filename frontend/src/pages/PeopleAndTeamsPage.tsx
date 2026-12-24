import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit3, Settings2, Trash2, UserPlus, Users } from 'lucide-react';
import { apiFetch, ProjectItem } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useStaggerEntrance, useTabPanelTransition } from '../lib/motion';
import type { PermissionOption, RoleOption, TeamRow, UserRow } from '../features/people/types';
import { AddUserModal } from '../features/people/AddUserModal';
import { EditUserAccessModal } from '../features/people/EditUserAccessModal';
import { AddTeamModal } from '../features/people/AddTeamModal';
import { EditTeamModal } from '../features/people/EditTeamModal';

export const PeopleAndTeamsPage: React.FC = () => {
  const { user: currentUser } = useAuth();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'users' | 'teams'>('users');
  const [projectFlagFilter, setProjectFlagFilter] = useState<string>('all');
  const [showAddUser, setShowAddUser] = useState(false);
  const [showAddTeam, setShowAddTeam] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRow | null>(null);
  const [editingTeam, setEditingTeam] = useState<TeamRow | null>(null);
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  const { data: usersRes, refetch: refetchUsers } = useQuery({
    queryKey: ['rbac-users', 'all'],
    queryFn: () => apiFetch<{ data: UserRow[] }>('/rbac/users?include_inactive=true'),
  });
  const { data: teamsRes, refetch: refetchTeams } = useQuery({
    queryKey: ['rbac-teams'],
    queryFn: () => apiFetch<{ data: TeamRow[] }>('/rbac/teams'),
  });
  const { data: projectsRes } = useQuery({
    queryKey: ['projects', 'flags-ref'],
    queryFn: () => apiFetch<{ data: ProjectItem[] }>('/projects'),
  });
  const { data: rolesRes } = useQuery({
    queryKey: ['rbac-roles'],
    queryFn: () => apiFetch<{ data: RoleOption[] }>('/rbac/roles'),
  });
  const { data: permsRes } = useQuery({
    queryKey: ['rbac-perms-users'],
    queryFn: () => apiFetch<{ data: PermissionOption[] }>('/rbac/permissions'),
  });

  const users = usersRes?.data || [];
  const teams = teamsRes?.data || [];
  const projects = projectsRes?.data || [];
  const projectByFlag = new Map(projects.map((p) => [p.project_flag, p]));
  const selectedFlag = projectFlagFilter === 'all' ? null : Number(projectFlagFilter);
  const filteredUsers = selectedFlag === null
    ? users
    : users.filter((u) => (u.project_flags || []).includes(selectedFlag));
  const filteredTeams = selectedFlag === null
    ? teams
    : teams.filter((t) => (t.project_flags || []).includes(selectedFlag));
  const staffList = users.filter((u) => u.is_active && u.role.dashboard_archetype !== 'client');
  const userNameMap = new Map(users.map((u) => [u.id, u.name]));
  const roles = rolesRes?.data || [];
  const pendingUsers = users.filter((u) => !u.is_active);
  const animRef = useStaggerEntrance('.ppl-anim', []);
  const tabRef = useTabPanelTransition(tab);

  const handleToggleActive = async (userId: string, activate: boolean) => {
    setErrMsg('');
    await apiFetch(`/rbac/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: activate }),
    });
    await refetchUsers();
    setMsg(activate ? 'Account approved and activated.' : 'Account deactivated.');
  };

  const handleDeleteUser = async (u: UserRow) => {
    if (!window.confirm(`Delete user "${u.name}" (${u.email})?`)) return;
    setErrMsg('');
    try {
      await apiFetch(`/rbac/users/${u.id}`, { method: 'DELETE' });
      await refetchUsers();
      await queryClient.invalidateQueries({ queryKey: ['rbac-teams'] });
      setMsg(`Deleted user '${u.name}'.`);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to delete user');
    }
  };

  const handleDeleteTeam = async (t: TeamRow) => {
    if (!window.confirm(`Delete team "${t.name}"?`)) return;
    setErrMsg('');
    try {
      await apiFetch(`/rbac/teams/${t.id}`, { method: 'DELETE' });
      await refetchTeams();
      await refetchUsers();
      await queryClient.invalidateQueries({ queryKey: ['projects'] });
      setMsg(`Deleted team '${t.name}'.`);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to delete team');
    }
  };

  return (
    <div ref={animRef} className="page-canvas">
      <div
        className="ppl-anim"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
          marginBottom: '18px',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div>
          <h1 style={{ fontSize: '23px', fontWeight: 700 }}>People & Teams</h1>
        </div>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          {projects.length > 0 && (
            <select
              value={projectFlagFilter}
              onChange={(e) => setProjectFlagFilter(e.target.value)}
              aria-label="Filter by Project Flag"
              style={{ height: '36px', padding: '0 10px', fontSize: '12.5px' }}
            >
              <option value="all">All Project Flags</option>
              {projects.map((p) => (
                <option key={p.id} value={String(p.project_flag)}>
                  Flag {p.project_flag} — {p.name} ({p.code})
                </option>
              ))}
            </select>
          )}
          <div className="ops-tabs">
            <button type="button" onClick={() => setTab('users')} className={`ops-tab ${tab === 'users' ? 'active' : ''}`}>
              Users ({filteredUsers.length})
            </button>
            <button type="button" onClick={() => setTab('teams')} className={`ops-tab ${tab === 'teams' ? 'active' : ''}`}>
              <Users size={14} /> Teams ({filteredTeams.length})
            </button>
          </div>
          <button
            type="button"
            onClick={() => (tab === 'users' ? setShowAddUser(true) : setShowAddTeam(true))}
            className="btn-primary"
          >
            <UserPlus size={14} /> {tab === 'users' ? 'Add User' : 'New Team'}
          </button>
        </div>
      </div>

      {msg && (
        <div
          className="ops-card ppl-anim"
          style={{ marginBottom: '14px', padding: '10px 14px', borderColor: 'var(--resolved-dot)', fontSize: '12.5px', fontWeight: 600 }}
        >
          ✓ {msg}
        </div>
      )}

      {errMsg && (
        <div
          className="ops-card ppl-anim"
          style={{ marginBottom: '14px', padding: '10px 14px', borderColor: 'var(--urgent-dot)', color: 'var(--urgent-text)', fontSize: '12.5px', fontWeight: 600 }}
        >
          {errMsg}
        </div>
      )}

      {pendingUsers.length > 0 && (
        <div className="ops-card ppl-anim" style={{ marginBottom: '16px', borderColor: 'var(--high-dot)' }}>
          <div style={{ fontWeight: 700, fontSize: '13.5px', marginBottom: '8px', color: 'var(--high-text)' }}>
            Pending Staff Registrations ({pendingUsers.length})
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {pendingUsers.map((u) => (
              <div
                key={u.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '8px 10px',
                  borderRadius: '6px',
                  backgroundColor: 'var(--bg-card-subtle)',
                }}
              >
                <span style={{ fontSize: '13px' }}>
                  <strong>{u.name}</strong> ({u.email}) — requested <strong>{u.role.name}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => handleToggleActive(u.id, true)}
                  className="btn-primary"
                  style={{ padding: '4px 12px', fontSize: '12px' }}
                >
                  Approve & Activate
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div ref={tabRef}>
      {tab === 'users' ? (
        <div className="ops-card ppl-anim" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="ops-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>User ID</th>
                <th>Email</th>
                <th>Role</th>
                <th>Project Flags</th>
                <th>Seniority</th>
                <th>Reports To</th>
                <th>Status</th>
                <th>Active Tickets</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={10} style={{ textAlign: 'center', padding: '24px', color: 'var(--text-subtle)' }}>
                    No users match this project flag filter.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => (
                <tr key={u.id}>
                  <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{u.name}</td>
                  <td className="font-mono" style={{ fontSize: '12px', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                    {u.username || '—'}
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>{u.email}</td>
                  <td>
                    <span className="badge badge-progress">{u.role.name}</span>
                    {Boolean(u.granted_permissions?.length) && (
                      <div style={{ fontSize: '10.5px', color: 'var(--primary)', marginTop: '3px', whiteSpace: 'nowrap' }}>
                        +{u.granted_permissions?.length} direct grant(s)
                      </div>
                    )}
                  </td>
                  <td>
                    {u.project_flags && u.project_flags.length > 0 ? (
                      <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                        {u.project_flags.map((flag) => {
                          const proj = projectByFlag.get(flag);
                          return (
                            <span
                              key={flag}
                              title={proj ? `Flag ${flag}: ${proj.name} (${proj.code})` : `Project Flag ${flag}`}
                              className="badge badge-medium font-mono"
                              style={{ fontSize: '10.5px' }}
                            >
                              #{flag}{proj ? ` ${proj.code}` : ''}
                            </span>
                          );
                        })}
                      </div>
                    ) : (
                      <span style={{ color: 'var(--text-subtle)' }}>—</span>
                    )}
                  </td>
                  <td style={{ textTransform: 'capitalize', whiteSpace: 'nowrap' }}>{u.seniority}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{u.reports_to_name || '—'}</td>
                  <td>
                    <span className={`badge ${u.is_active ? 'badge-resolved' : 'badge-high'}`}>
                      {u.is_active ? 'Active' : 'Pending'}
                    </span>
                  </td>
                  <td className="font-mono" style={{ textAlign: 'center' }}>{u.active_tickets}</td>
                  <td style={{ textAlign: 'right' }}>
                    {u.role.slug !== 'super_admin' ? (
                      <div className="ops-table-actions">
                        <button
                          type="button"
                          onClick={() => setEditingUser(u)}
                          className="btn-secondary"
                          style={{ padding: '4px 10px', fontSize: '11.5px' }}
                        >
                          <Settings2 size={12} /> Access
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleActive(u.id, !u.is_active)}
                          className="btn-secondary"
                          style={{ padding: '4px 10px', fontSize: '11.5px' }}
                        >
                          {u.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                        {currentUser?.id !== u.id && (
                          <button
                            type="button"
                            onClick={() => handleDeleteUser(u)}
                            title={`Delete ${u.name}`}
                            className="btn-secondary"
                            style={{ padding: '4px 8px', fontSize: '11.5px', color: 'var(--urgent-text)' }}
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    ) : (
                      <span style={{ fontSize: '11.5px', color: 'var(--text-subtle)', whiteSpace: 'nowrap' }}>Protected</span>
                    )}
                  </td>
                </tr>
              ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="ops-card ppl-anim" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="ops-table">
            <thead>
              <tr>
                <th>Team Name</th>
                <th>Type</th>
                <th>Project Flags</th>
                <th>Lead</th>
                <th>Members</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredTeams.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '24px', color: 'var(--text-subtle)' }}>
                    {teams.length === 0 ? 'No teams created yet.' : 'No teams match this project flag filter.'}
                  </td>
                </tr>
              ) : (
                filteredTeams.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <div style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{t.name}</div>
                      {t.description && (
                        <div style={{ fontSize: '11.5px', color: 'var(--text-subtle)', marginTop: '2px' }}>{t.description}</div>
                      )}
                    </td>
                    <td>
                      <span className="badge badge-medium">{t.team_type}</span>
                    </td>
                    <td>
                      {t.project_flags && t.project_flags.length > 0 ? (
                        <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                          {t.project_flags.map((flag) => {
                            const proj = projectByFlag.get(flag);
                            return (
                              <span
                                key={flag}
                                title={proj ? `Flag ${flag}: ${proj.name} (${proj.code})` : `Project Flag ${flag}`}
                                className="badge badge-progress font-mono"
                                style={{ fontSize: '10.5px' }}
                              >
                                #{flag}{proj ? ` ${proj.code}` : ''}
                              </span>
                            );
                          })}
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-subtle)' }}>—</span>
                      )}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {(t.lead_user_id && userNameMap.get(t.lead_user_id)) || '—'}
                    </td>
                    <td>{t.members.map((m) => m.name).join(', ') || '—'}</td>
                    <td style={{ textAlign: 'right' }}>
                      <div className="ops-table-actions">
                        <button
                          type="button"
                          onClick={() => setEditingTeam(t)}
                          title={`Edit ${t.name}`}
                          className="btn-secondary"
                          style={{ padding: '4px 10px', fontSize: '11.5px' }}
                        >
                          <Edit3 size={12} /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteTeam(t)}
                          title={`Delete ${t.name}`}
                          className="btn-secondary"
                          style={{ padding: '4px 10px', fontSize: '11.5px', color: 'var(--urgent-text)' }}
                        >
                          <Trash2 size={12} /> Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
      </div>

      {showAddUser && (
        <AddUserModal
          roles={roles}
          managers={staffList}
          onClose={() => setShowAddUser(false)}
          onCreated={async () => {
            await refetchUsers();
            setShowAddUser(false);
            setMsg('User added.');
          }}
        />
      )}

      {showAddTeam && (
        <AddTeamModal
          staff={staffList}
          onClose={() => setShowAddTeam(false)}
          onCreated={async () => {
            await refetchTeams();
            await refetchUsers();
            await queryClient.invalidateQueries({ queryKey: ['projects'] });
            setShowAddTeam(false);
            setMsg('Team created.');
          }}
        />
      )}

      {editingTeam && (
        <EditTeamModal
          team={editingTeam}
          staff={staffList}
          onClose={() => setEditingTeam(null)}
          onSaved={async () => {
            await refetchTeams();
            await refetchUsers();
            await queryClient.invalidateQueries({ queryKey: ['projects'] });
            const savedName = editingTeam.name;
            setEditingTeam(null);
            setMsg(`Updated team '${savedName}'.`);
          }}
        />
      )}

      {editingUser && (
        <EditUserAccessModal
          targetUser={editingUser}
          roles={roles}
          managers={users.filter((u) => u.is_active && u.id !== editingUser.id && u.role.dashboard_archetype !== 'client')}
          permissions={permsRes?.data || []}
          onClose={() => setEditingUser(null)}
          onSaved={async () => {
            await refetchUsers();
            setEditingUser(null);
            setMsg(`Updated role & space permissions for ${editingUser.name}.`);
          }}
        />
      )}
    </div>
  );
};
