import React from 'react';
import { useNavigate } from 'react-router-dom';
import { FolderKanban, Users } from 'lucide-react';
import type { UserProfile } from '../../api/auth';
import type { ProjectItem } from '../../api/projects';

interface RoleTeamsProjectsTabProps {
  user: UserProfile;
  projects: ProjectItem[];
  isClient: boolean;
}

export const RoleTeamsProjectsTab: React.FC<RoleTeamsProjectsTabProps> = ({
  user,
  projects,
  isClient,
}) => {
  const navigate = useNavigate();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px' }}>
        <div className="ops-card profile-anim">
          <h2 style={{ fontSize: '15px', fontWeight: 700, marginBottom: '10px' }}>Role & Reporting Hierarchy</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '13px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-subtle)' }}>Assigned Role</span>
              <strong>{user.role.name}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-subtle)' }}>Portal Archetype</span>
              <span style={{ textTransform: 'capitalize' }}>{user.role.dashboard_archetype.replace('_', ' ')}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-subtle)' }}>Hierarchy Rank</span>
              <span className="font-mono">{user.role.hierarchy_rank}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-subtle)' }}>Reports To</span>
              <span>{user.reports_to_name || 'Top-level / Unassigned'}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-subtle)' }}>Backup Assignee</span>
              <span>{user.backup_assignee_name || 'None'}</span>
            </div>
          </div>
        </div>

        <div className="ops-card profile-anim">
          <h2 style={{ fontSize: '15px', fontWeight: 700, marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '7px' }}>
            <Users size={15} color="var(--primary)" />
            <span>My Teams ({user.teams.length})</span>
          </h2>
          {user.teams.length === 0 ? (
            <div style={{ fontSize: '13px', color: 'var(--text-subtle)' }}>You are not a member of any team yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {user.teams.map((t) => (
                <div
                  key={t.id}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: 'var(--bg-card-subtle)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: '13px',
                  }}
                >
                  <strong>{t.name}</strong>
                  <span className="badge badge-normal" style={{ textTransform: 'capitalize' }}>
                    {t.team_type.replace('_', ' ')} · {t.team_role}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="ops-card profile-anim">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
          <h2 style={{ fontSize: '15px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '7px' }}>
            <FolderKanban size={15} color="var(--primary)" />
            <span>Accessible Projects ({projects.length})</span>
          </h2>
          <button type="button" className="btn-secondary" onClick={() => navigate('/feedback')}>
            View Tickets →
          </button>
        </div>
        {projects.length === 0 ? (
          <div style={{ fontSize: '13px', color: 'var(--text-subtle)' }}>No projects currently assigned.</div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '10px' }}>
            {projects.map((p) => (
              <div
                key={p.id}
                style={{
                  padding: '10px 12px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border-subtle)',
                  backgroundColor: 'var(--bg-card-subtle)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="font-mono" style={{ fontSize: '11px', fontWeight: 700, color: 'var(--primary)' }}>
                    {p.code}
                  </span>
                  {!isClient && p.space_type && (
                    <span className={`badge ${p.space_type === 'internal' ? 'badge-medium' : 'badge-progress'}`}>
                      {p.space_type.toUpperCase()}
                    </span>
                  )}
                </div>
                <div style={{ fontWeight: 700, fontSize: '13.5px', marginTop: '4px' }}>{p.name}</div>
                <div style={{ fontSize: '11.5px', color: 'var(--text-subtle)', marginTop: '3px' }}>
                  {p.stats.open} open · {p.stats.closed} closed
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="ops-card profile-anim">
        <h2 style={{ fontSize: '15px', fontWeight: 700, marginBottom: '8px' }}>
          Effective Permissions ({user.permissions.length})
        </h2>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {user.permissions.map((perm) => (
            <span
              key={perm}
              className="font-mono"
              style={{
                fontSize: '11px',
                padding: '3px 8px',
                borderRadius: '4px',
                backgroundColor: 'var(--bg-card-subtle)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-muted)',
              }}
            >
              {perm}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
};
