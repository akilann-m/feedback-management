import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Briefcase, Shield, User as UserIcon } from 'lucide-react';
import type { UserProfile } from '../api/auth';
import { apiFetch } from '../api/client';
import type { ProjectItem } from '../api/projects';
import { useAuth } from '../context/AuthContext';
import { useStaggerEntrance, useTabPanelTransition } from '../lib/motion';
import { ProfileDetailsTab } from '../features/profile/ProfileDetailsTab';
import { ProfileHeaderCard } from '../features/profile/ProfileHeaderCard';
import { RoleTeamsProjectsTab } from '../features/profile/RoleTeamsProjectsTab';
import { SecurityPreferencesTab } from '../features/profile/SecurityPreferencesTab';
import type { StaffOption } from '../features/profile/constants';

const ProfileInner: React.FC<{ user: UserProfile }> = ({ user }) => {
  const { theme, toggleTheme } = useAuth();
  const [tab, setTab] = useState<'profile' | 'security' | 'access'>('profile');
  const isClient = user.role.dashboard_archetype === 'client';

  const { data: usersRes } = useQuery({
    queryKey: ['rbac-users-profile-lookup'],
    queryFn: () => apiFetch<{ data: StaffOption[] }>('/rbac/users'),
    enabled: !isClient,
  });

  const { data: projectsRes } = useQuery({
    queryKey: ['projects'],
    queryFn: () => apiFetch<{ data: ProjectItem[] }>('/projects'),
  });

  const backupCandidates = (usersRes?.data || []).filter(
    (u) => u.id !== user.id && u.role.dashboard_archetype !== 'client'
  );
  const projects = projectsRes?.data || [];
  const ref = useStaggerEntrance('.profile-anim', []);
  const tabRef = useTabPanelTransition(tab);

  return (
    <div ref={ref} className="page-canvas" style={{ maxWidth: '1080px' }}>
      <ProfileHeaderCard user={user} theme={theme} onToggleTheme={toggleTheme} />

      <div className="profile-anim" style={{ display: 'flex', gap: '8px', marginBottom: '18px', flexWrap: 'wrap' }}>
        <button type="button" className={tab === 'profile' ? 'btn-primary' : 'btn-secondary'} onClick={() => setTab('profile')}>
          <UserIcon size={14} />
          <span>Profile & Availability</span>
        </button>
        <button type="button" className={tab === 'security' ? 'btn-primary' : 'btn-secondary'} onClick={() => setTab('security')}>
          <Shield size={14} />
          <span>Security & Preferences</span>
        </button>
        <button type="button" className={tab === 'access' ? 'btn-primary' : 'btn-secondary'} onClick={() => setTab('access')}>
          <Briefcase size={14} />
          <span>Role, Teams & Projects</span>
        </button>
      </div>

      <div ref={tabRef}>
        {tab === 'profile' && (
          <ProfileDetailsTab user={user} isClient={isClient} backupCandidates={backupCandidates} />
        )}
        {tab === 'security' && <SecurityPreferencesTab user={user} />}
        {tab === 'access' && <RoleTeamsProjectsTab user={user} projects={projects} isClient={isClient} />}
      </div>
    </div>
  );
};

export const ProfilePage: React.FC = () => {
  const { user } = useAuth();
  if (!user) return null;
  return <ProfileInner key={user.id} user={user} />;
};
