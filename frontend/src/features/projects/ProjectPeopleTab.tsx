import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2, Users } from 'lucide-react';
import { apiFetch } from '../../api/client';
import type { ProjectItem } from '../../api/projects';

interface Props {
  project: ProjectItem;
  onUpdated: () => Promise<void>;
  onFlash: (msg: string) => void;
}

export const ProjectPeopleTab: React.FC<Props> = ({ project, onUpdated, onFlash }) => {
  const queryClient = useQueryClient();
  const [assignUserId, setAssignUserId] = useState('');
  const [assignRoleOverrideId, setAssignRoleOverrideId] = useState('');
  const [assignTeamId, setAssignTeamId] = useState('');

  const { data: membersRes, refetch: refetchMembers } = useQuery({
    queryKey: ['project-members', project.id],
    queryFn: () =>
      apiFetch<{
        direct_members: Array<{
          user_id: string;
          name: string;
          email: string;
          global_role: string;
          project_role_name?: string | null;
        }>;
        team_members: Array<{ team_id: string; team_name: string; user_id: string; name: string }>;
      }>(`/projects/${project.id}/members`),
  });

  const { data: usersRes } = useQuery({
    queryKey: ['rbac-users', 'eligible', project.id],
    queryFn: () =>
      apiFetch<{
        data: Array<{ id: string; name: string; seniority: string; role: { id: string; name: string; dashboard_archetype: string } }>;
      }>(`/rbac/users?eligible_for_project_id=${project.id}`),
    staleTime: 0,
  });

  const { data: teamsRes, refetch: refetchTeams } = useQuery({
    queryKey: ['rbac-teams', 'unassigned', project.id],
    queryFn: () =>
      apiFetch<{ data: Array<{ id: string; name: string; team_type: string }> }>(
        `/rbac/teams?exclude_project_id=${project.id}`
      ),
    staleTime: 0,
  });

  const { data: rolesRes } = useQuery({
    queryKey: ['rbac-roles'],
    queryFn: () => apiFetch<{ data: Array<{ id: string; name: string }> }>('/rbac/roles'),
  });

  const handleAssignUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignUserId) return;
    await apiFetch(`/projects/${project.id}/members`, {
      method: 'POST',
      body: JSON.stringify({ user_id: assignUserId, project_role_id: assignRoleOverrideId || null }),
    });
    setAssignUserId('');
    setAssignRoleOverrideId('');
    await refetchMembers();
    await queryClient.invalidateQueries({ queryKey: ['rbac-users'] });
    onFlash('User assigned');
  };

  const handleRemoveUser = async (userId: string) => {
    await apiFetch(`/projects/${project.id}/members/${userId}`, { method: 'DELETE' });
    await refetchMembers();
    await queryClient.invalidateQueries({ queryKey: ['rbac-users'] });
    onFlash('User removed');
  };

  const handleAssignTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignTeamId) return;
    await apiFetch(`/projects/${project.id}/teams`, {
      method: 'POST',
      body: JSON.stringify({ team_id: assignTeamId }),
    });
    setAssignTeamId('');
    await refetchMembers();
    await refetchTeams();
    await onUpdated();
    await queryClient.invalidateQueries({ queryKey: ['projects'] });
    await queryClient.invalidateQueries({ queryKey: ['rbac-users'] });
    await queryClient.invalidateQueries({ queryKey: ['rbac-teams'] });
    onFlash('Team added to project');
  };

  const handleRemoveTeam = async (teamId: string) => {
    await apiFetch(`/projects/${project.id}/teams/${teamId}`, { method: 'DELETE' });
    await refetchMembers();
    await refetchTeams();
    await onUpdated();
    await queryClient.invalidateQueries({ queryKey: ['projects'] });
    await queryClient.invalidateQueries({ queryKey: ['rbac-users'] });
    await queryClient.invalidateQueries({ queryKey: ['rbac-teams'] });
    onFlash('Team removed from project');
  };

  const eligibleUsers = usersRes?.data || [];

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '18px' }}>
      {/* Individual Users */}
      <div className="ops-card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ fontWeight: 700, fontSize: '14px', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Users size={15} color="var(--primary)" /> Assign Individual User (Clients / Leads / Juniors)
        </div>
        <form onSubmit={handleAssignUser} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <select required value={assignUserId} onChange={(e) => setAssignUserId(e.target.value)} style={{ height: '36px', padding: '0 10px', fontSize: '13px' }}>
            <option value="">Select user...</option>
            {eligibleUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.role.name})
              </option>
            ))}
          </select>
          <div style={{ display: 'flex', gap: '8px' }}>
            <select value={assignRoleOverrideId} onChange={(e) => setAssignRoleOverrideId(e.target.value)} style={{ flex: 1, height: '36px', padding: '0 10px', fontSize: '12.5px' }}>
              <option value="">Use Global Role</option>
              {(rolesRes?.data || []).map((r) => (
                <option key={r.id} value={r.id}>
                  Override: {r.name}
                </option>
              ))}
            </select>
            <button type="submit" className="btn-primary" style={{ height: '36px' }}>
              Assign User
            </button>
          </div>
        </form>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '4px' }}>
          {(membersRes?.direct_members || []).length === 0 ? (
            <div style={{ fontSize: '12.5px', color: 'var(--text-subtle)' }}>No individual users assigned yet.</div>
          ) : (
            (membersRes?.direct_members || []).map((m) => (
              <div
                key={m.user_id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '9px 12px',
                  borderRadius: '8px',
                  backgroundColor: 'var(--bg-card-subtle)',
                  fontSize: '13px',
                }}
              >
                <div>
                  <strong>{m.name}</strong>
                  <span style={{ color: 'var(--text-subtle)', marginLeft: '8px', fontSize: '12px' }}>
                    {m.project_role_name || m.global_role}
                  </span>
                </div>
                <button type="button" onClick={() => handleRemoveUser(m.user_id)} className="btn-secondary" style={{ padding: '4px 8px', color: 'var(--urgent-text)' }}>
                  <Trash2 size={13} />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Teams */}
      <div className="ops-card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ fontWeight: 700, fontSize: '14px' }}>Assign Teams to Project</div>
        <form onSubmit={handleAssignTeam} style={{ display: 'flex', gap: '8px' }}>
          <select required value={assignTeamId} onChange={(e) => setAssignTeamId(e.target.value)} style={{ flex: 1, height: '36px', padding: '0 10px', fontSize: '13px' }}>
            <option value="">Select team...</option>
            {(teamsRes?.data || []).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.team_type})
              </option>
            ))}
          </select>
          <button type="submit" className="btn-primary" style={{ height: '36px' }}>
            Add Team
          </button>
        </form>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '4px' }}>
          {project.teams.length === 0 ? (
            <div style={{ fontSize: '12.5px', color: 'var(--text-subtle)' }}>No teams assigned yet.</div>
          ) : (
            project.teams.map((t) => (
              <div
                key={t.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '9px 12px',
                  borderRadius: '8px',
                  backgroundColor: 'var(--bg-card-subtle)',
                  fontSize: '13px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <strong>{t.name}</strong>
                  <span className="badge badge-medium" style={{ fontSize: '10.5px' }}>
                    {t.team_type}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveTeam(t.id)}
                  title={`Remove ${t.name}`}
                  className="btn-secondary"
                  style={{ padding: '4px 9px', fontSize: '12px', color: 'var(--urgent-text)' }}
                >
                  <Trash2 size={13} /> Remove
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
