import React from 'react';
import { Moon, Sun } from 'lucide-react';
import type { UserProfile } from '../../api/auth';
import { AVAILABILITY_OPTIONS } from './constants';

interface ProfileHeaderCardProps {
  user: UserProfile;
  theme: 'dark' | 'light';
  onToggleTheme: () => Promise<void>;
}

export const ProfileHeaderCard: React.FC<ProfileHeaderCardProps> = ({ user, theme, onToggleTheme }) => {
  const currentAvailMeta =
    AVAILABILITY_OPTIONS.find((o) => o.value === user.availability) || AVAILABILITY_OPTIONS[0];

  return (
    <div
      className="ops-card profile-anim"
      style={{
        marginBottom: '20px',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '18px',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '16px', minWidth: 0 }}>
        <div
          style={{
            width: '64px',
            height: '64px',
            borderRadius: '50%',
            backgroundColor: 'var(--bg-sidebar-active)',
            color: 'var(--text-on-dark)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '22px',
            fontWeight: 700,
            position: 'relative',
            flexShrink: 0,
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          {user.initials}
          <span
            style={{
              position: 'absolute',
              bottom: '2px',
              right: '2px',
              width: '14px',
              height: '14px',
              borderRadius: '50%',
              border: '2.5px solid var(--bg-card)',
              backgroundColor: currentAvailMeta.dotColor,
            }}
          />
        </div>

        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <h1 style={{ fontSize: '22px', fontWeight: 700 }}>{user.name}</h1>
            <span className="badge badge-progress">{user.role.name}</span>
            {user.seniority !== 'na' && (
              <span className="badge badge-medium" style={{ textTransform: 'capitalize' }}>
                {user.seniority}
              </span>
            )}
          </div>
          <div style={{ fontSize: '13px', color: 'var(--text-muted)', marginTop: '3px' }}>
            {user.preferences?.profile?.job_title ? `${user.preferences.profile.job_title} · ` : ''}
            {user.username ? `@${user.username} · ` : ''}
            {user.email}
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              flexWrap: 'wrap',
              fontSize: '12px',
              color: 'var(--text-subtle)',
              marginTop: '6px',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
              <span
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  backgroundColor: currentAvailMeta.dotColor,
                }}
              />
              <strong>{currentAvailMeta.label}</strong>
            </span>
            <span>· Shift: {user.shift || 'Standard'}</span>
            {user.preferences?.profile?.status_note && (
              <span>· "{user.preferences.profile.status_note}"</span>
            )}
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <button
          type="button"
          className="btn-secondary"
          onClick={onToggleTheme}
          title="Switch Light / Dark Appearance"
        >
          {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
          <span>{theme === 'dark' ? 'Warm Beige' : 'Espresso Dark'}</span>
        </button>
      </div>
    </div>
  );
};
