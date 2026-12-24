import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Activity, ArrowLeft, Layers, ListChecks, Mail, Plus, Users } from 'lucide-react';
import { apiFetch } from '../api/client';
import type { ProjectItem } from '../api/projects';
import { useAuth } from '../context/AuthContext';
import { useStaggerEntrance, useTabPanelTransition } from '../lib/motion';
import { FeedbackWorkspacePage } from './FeedbackWorkspacePage';
import { ProjectHealthTab } from '../features/projects/ProjectHealthTab';
import { ProjectTaxonomiesTab } from '../features/projects/ProjectTaxonomiesTab';
import { ProjectPeopleTab } from '../features/projects/ProjectPeopleTab';
import { ProjectEmailRoutesTab } from '../features/projects/ProjectEmailRoutesTab';

interface Props {
  onSelectTicket: (id: string) => void;
  onRaiseForProject: (projectId: string) => void;
}

type ProjectTab = 'tickets' | 'health' | 'taxonomies' | 'people' | 'email';

export const ProjectDetailPage: React.FC<Props> = ({ onSelectTicket, onRaiseForProject }) => {
  const { projectSlug } = useParams<{ projectSlug: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isClient = user?.role.dashboard_archetype === 'client';

  const [tab, setTab] = useState<ProjectTab>('tickets');
  const [flashMsg, setFlashMsg] = useState('');

  const { data: projectRes, isLoading, error, refetch } = useQuery({
    queryKey: ['project-detail', projectSlug],
    queryFn: () => apiFetch<{ project: ProjectItem }>(`/projects/${projectSlug}`),
    enabled: Boolean(projectSlug),
    staleTime: 0,
  });

  const project = projectRes?.project;

  useEffect(() => {
    if (project?.slug && projectSlug && project.slug !== projectSlug) {
      navigate(`/projects/${project.slug}`, { replace: true });
    }
  }, [project?.slug, projectSlug, navigate]);
  const effPerms = new Set(project?.effective_permissions || []);
  const canConfigure = !isClient && effPerms.has('project:configure');
  const canManageTaxonomy = !isClient && effPerms.has('taxonomy:manage');
  const canAssignPeople = !isClient && effPerms.has('project:assign_members');
  const canManageEmail = !isClient && effPerms.has('email_route:manage');

  const animRef = useStaggerEntrance('.pd-anim', [project?.id]);
  const tabRef = useTabPanelTransition(tab);

  const flash = (msg: string) => {
    setFlashMsg(msg);
    setTimeout(() => setFlashMsg(''), 2500);
  };

  if (isLoading) {
    return (
      <div className="page-canvas" style={{ color: 'var(--text-subtle)' }}>
        Loading project workspace...
      </div>
    );
  }

  if (error || !project) {
    return (
      <div className="page-canvas">
        <div className="ops-card" style={{ padding: '28px', textAlign: 'center' }}>
          <div style={{ fontWeight: 700, fontSize: '16px', marginBottom: '8px' }}>Project unavailable</div>
          <p style={{ fontSize: '13px', color: 'var(--text-subtle)', marginBottom: '14px' }}>
            {error instanceof Error ? error.message : 'This project could not be loaded or you do not have access.'}
          </p>
          <button type="button" className="btn-secondary" onClick={() => navigate(-1)}>
            <ArrowLeft size={14} /> Go Back
          </button>
        </div>
      </div>
    );
  }

  return (
    <div ref={animRef} className="page-canvas">
      {/* Project Header */}
      <div
        className="pd-anim"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          marginBottom: '16px',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => navigate(user?.role.dashboard_archetype === 'admin' ? '/admin' : -1 as never)}
              className="btn-secondary"
              style={{ padding: '4px 10px', fontSize: '12px' }}
            >
              <ArrowLeft size={13} /> Projects
            </button>
            <span className="badge badge-medium font-mono" style={{ fontSize: '11px' }}>
              Flag {project.project_flag}
            </span>
            <span className="font-mono" style={{ fontSize: '12px', fontWeight: 700, color: 'var(--primary)' }}>
              {project.code}
            </span>
            {project.space_type && (
              <span className={`badge ${project.space_type === 'external' ? 'badge-progress' : 'badge-medium'}`}>
                {project.space_type.toUpperCase()}
              </span>
            )}
            <span className={`badge ${project.status === 'at_risk' ? 'badge-critical' : 'badge-resolved'}`}>
              {project.status.replace('_', ' ')}
            </span>
          </div>

          <h1 style={{ fontSize: '23px', fontWeight: 700 }}>{project.name}</h1>
          {project.client_org_name && (
            <div style={{ fontSize: '12.5px', color: 'var(--text-subtle)' }}>{project.client_org_name}</div>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {flashMsg && (
            <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--resolved-text)' }}>✓ {flashMsg}</span>
          )}
          <button type="button" onClick={() => onRaiseForProject(project.id)} className="btn-primary">
            <Plus size={14} /> {isClient ? 'Submit Feedback' : `Raise ${project.code} Ticket`}
          </button>
        </div>
      </div>

      {/* Project Workspace Tabs */}
      <div className="pd-anim ops-tabs" style={{ marginBottom: '18px', flexWrap: 'wrap' }}>
        <button type="button" onClick={() => setTab('tickets')} className={`ops-tab ${tab === 'tickets' ? 'active' : ''}`}>
          <ListChecks size={14} /> Tickets ({project.stats.total})
        </button>
        {!isClient && (
          <button type="button" onClick={() => setTab('health')} className={`ops-tab ${tab === 'health' ? 'active' : ''}`}>
            <Activity size={14} /> Project Health
          </button>
        )}
        {canManageTaxonomy && (
          <button type="button" onClick={() => setTab('taxonomies')} className={`ops-tab ${tab === 'taxonomies' ? 'active' : ''}`}>
            <Layers size={14} /> Modules & Categories
          </button>
        )}
        {canAssignPeople && (
          <button type="button" onClick={() => setTab('people')} className={`ops-tab ${tab === 'people' ? 'active' : ''}`}>
            <Users size={14} /> People & Teams ({project.teams.length})
          </button>
        )}
        {canManageEmail && (
          <button type="button" onClick={() => setTab('email')} className={`ops-tab ${tab === 'email' ? 'active' : ''}`}>
            <Mail size={14} /> Email Alerts
          </button>
        )}
      </div>

      {/* Tab Body */}
      <div ref={tabRef}>
        {tab === 'tickets' && (
          <FeedbackWorkspacePage
            lockedProjectId={project.id}
            embedded
            onSelectTicket={onSelectTicket}
          />
        )}
        {tab === 'health' && !isClient && (
          <ProjectHealthTab
            project={project}
            canEdit={canConfigure}
            onUpdated={async () => {
              await refetch();
            }}
            onOpenTickets={() => setTab('tickets')}
          />
        )}
        {tab === 'taxonomies' && canManageTaxonomy && (
          <ProjectTaxonomiesTab projectId={project.id} onFlash={flash} />
        )}
        {tab === 'people' && canAssignPeople && (
          <ProjectPeopleTab
            project={project}
            onUpdated={async () => {
              await refetch();
            }}
            onFlash={flash}
          />
        )}
        {tab === 'email' && canManageEmail && (
          <ProjectEmailRoutesTab projectId={project.id} onFlash={flash} />
        )}
      </div>
    </div>
  );
};
