import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, FolderPlus, Trash2, X } from 'lucide-react';
import { apiFetch, ProjectItem } from '../lib/api';
import { useModalEntrance, useStaggerEntrance } from '../lib/motion';
import { SlaBreachAlertsBanner } from '../features/tickets/SlaBreachAlertsBanner';

export const AdminConsolePage: React.FC<{ onSelectTicket?: (id: string) => void }> = ({ onSelectTicket }) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [spaceFilter, setSpaceFilter] = useState<'all' | 'external' | 'internal'>('all');
  const [showNewModal, setShowNewModal] = useState(false);

  const [pCode, setPCode] = useState('');
  const [pName, setPName] = useState('');
  const [pSpace, setPSpace] = useState<'internal' | 'external'>('external');
  const [pClient, setPClient] = useState('');
  const [pMods, setPMods] = useState('');
  const [pCats, setPCats] = useState('Pain Point, Bug Report, Feature Request');

  const { data: projectsRes, refetch } = useQuery({
    queryKey: ['projects', spaceFilter],
    queryFn: () =>
      apiFetch<{ data: ProjectItem[] }>(
        spaceFilter === 'all' ? '/projects' : `/projects?space_type=${spaceFilter}`
      ),
    staleTime: 0,
  });

  const projects = projectsRes?.data || [];
  const animRef = useStaggerEntrance('.adm-anim', [projects.length, spaceFilter]);

  const openProject = (projectSlug: string) => {
    navigate(`/projects/${projectSlug}`);
  };

  const handleDeleteProject = async (p: ProjectItem) => {
    if (!window.confirm(`Delete project "${p.name}" (${p.code}) and all its tickets?`)) return;
    await apiFetch(`/projects/${p.id}`, { method: 'DELETE' });
    await refetch();
    await queryClient.invalidateQueries({ queryKey: ['bs-hub'] });
    await queryClient.invalidateQueries({ queryKey: ['tickets'] });
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/projects', {
      method: 'POST',
      body: JSON.stringify({
        code: pCode,
        name: pName,
        space_type: pSpace,
        client_org_name: pSpace === 'external' ? pClient : null,
        initial_modules: pMods.split(',').map((s) => s.trim()).filter(Boolean),
        initial_categories: pCats.split(',').map((s) => s.trim()).filter(Boolean),
      }),
    });
    setPCode('');
    setPName('');
    setPClient('');
    setPMods('');
    setShowNewModal(false);
    await refetch();
    await queryClient.invalidateQueries({ queryKey: ['bs-hub'] });
  };

  return (
    <div ref={animRef} className="page-canvas">
      <div className="adm-anim" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 style={{ fontSize: '23px', fontWeight: 700 }}>Projects</h1>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {(['all', 'external', 'internal'] as const).map((sp) => (
            <button
              key={sp}
              type="button"
              onClick={() => setSpaceFilter(sp)}
              className={spaceFilter === sp ? 'btn-primary' : 'btn-secondary'}
            >
              {sp === 'all' ? 'All Spaces' : sp === 'external' ? 'External (Clients)' : 'Internal (Teams)'}
            </button>
          ))}
          <button type="button" onClick={() => setShowNewModal(true)} className="btn-primary">
            <FolderPlus size={14} /> New Project
          </button>
        </div>
      </div>

      <SlaBreachAlertsBanner onSelectTicket={onSelectTicket} onOpenProject={(slug) => openProject(slug)} />

      {projects.length === 0 ? (
        <div className="ops-card adm-anim" style={{ textAlign: 'center', padding: '42px 24px' }}>
          <div style={{ fontSize: '16px', fontWeight: 700, marginBottom: '6px' }}>No projects yet</div>
          <p style={{ fontSize: '13px', color: 'var(--text-subtle)', marginBottom: '16px' }}>
            Create your first External (client) or Internal (team) project to start adding modules and assigning teams.
          </p>
          <button type="button" onClick={() => setShowNewModal(true)} className="btn-primary">
            <FolderPlus size={14} /> Create First Project
          </button>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(330px, 1fr))', gap: '16px' }}>
          {projects.map((p) => (
            <div
              key={p.id}
              role="link"
              tabIndex={0}
              onClick={() => openProject(p.slug || p.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  openProject(p.slug || p.id);
                }
              }}
              className="ops-card ops-card-lift adm-anim"
              style={{ display: 'flex', flexDirection: 'column', gap: '12px', cursor: 'pointer' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '7px', marginBottom: '4px', flexWrap: 'wrap' }}>
                    <span className="badge badge-medium font-mono" style={{ fontSize: '10.5px' }}>Flag {p.project_flag}</span>
                    <span className="font-mono" style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--primary)' }}>{p.code}</span>
                    {p.space_type && (
                      <span className={`badge ${p.space_type === 'external' ? 'badge-progress' : 'badge-medium'}`}>
                        {p.space_type.toUpperCase()}
                      </span>
                    )}
                    <span className={`badge ${p.status === 'at_risk' ? 'badge-critical' : 'badge-resolved'}`}>
                      {p.status.replace('_', ' ')}
                    </span>
                  </div>
                  <h2 style={{ fontSize: '17px', fontWeight: 700 }}>{p.name}</h2>
                  {p.client_org_name && <div style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>{p.client_org_name}</div>}
                </div>

                <div style={{ display: 'flex', gap: '6px' }} onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => openProject(p.slug || p.id)}
                    className="btn-secondary"
                    style={{ padding: '5px 10px', fontSize: '12px' }}
                    title={`Open ${p.name}`}
                  >
                    Open <ArrowRight size={13} />
                  </button>
                  <button type="button" onClick={() => handleDeleteProject(p)} title={`Delete ${p.name}`} className="btn-secondary" style={{ padding: '5px 8px', color: 'var(--urgent-text)' }}>
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>

              <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                Teams: <strong>{p.teams.map((t) => t.name).join(', ') || 'None yet'}</strong>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', fontSize: '12px', paddingTop: '10px', borderTop: '1px solid var(--border-subtle)' }}>
                <span>
                  Open: <strong>{p.stats.open}</strong> · Blocked: <strong style={{ color: p.stats.blocked > 0 ? 'var(--urgent-dot)' : 'inherit' }}>{p.stats.blocked}</strong>
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  {(p.stats.sla_breached || 0) > 0 && (
                    <span className="badge badge-breached" style={{ fontSize: '10px', padding: '2px 7px' }}>
                      {p.stats.sla_breached} BREACHED
                    </span>
                  )}
                  <span style={{ color: 'var(--text-subtle)' }}>{p.stats.closed} closed</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {showNewModal && (
        <NewProjectModal
          pCode={pCode} setPCode={setPCode}
          pName={pName} setPName={setPName}
          pSpace={pSpace} setPSpace={setPSpace}
          pClient={pClient} setPClient={setPClient}
          pMods={pMods} setPMods={setPMods}
          pCats={pCats} setPCats={setPCats}
          onClose={() => setShowNewModal(false)}
          onSubmit={handleCreateProject}
        />
      )}
    </div>
  );
};

const NewProjectModal: React.FC<{
  pCode: string; setPCode: (v: string) => void;
  pName: string; setPName: (v: string) => void;
  pSpace: 'internal' | 'external'; setPSpace: (v: 'internal' | 'external') => void;
  pClient: string; setPClient: (v: string) => void;
  pMods: string; setPMods: (v: string) => void;
  pCats: string; setPCats: (v: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}> = ({ pCode, setPCode, pName, setPName, pSpace, setPSpace, pClient, setPClient, pMods, setPMods, pCats, setPCats, onClose, onSubmit }) => {
  const modalRef = useModalEntrance();
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div ref={modalRef} className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '520px', padding: '24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <h2 style={{ fontSize: '18px', fontWeight: 700 }}>Create New Project</h2>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><X size={18} /></button>
        </div>
        <form onSubmit={onSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '13px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: '10px' }}>
            <div>
              <label style={{ fontSize: '11px', color: 'var(--text-subtle)', display: 'block', marginBottom: '3px' }}>Code</label>
              <input type="text" required value={pCode} onChange={(e) => setPCode(e.target.value)} placeholder="e.g. CAG" style={{ width: '100%', height: '36px', padding: '0 10px' }} />
            </div>
            <div>
              <label style={{ fontSize: '11px', color: 'var(--text-subtle)', display: 'block', marginBottom: '3px' }}>Project Name</label>
              <input type="text" required value={pName} onChange={(e) => setPName(e.target.value)} placeholder="e.g. CAG Website" style={{ width: '100%', height: '36px', padding: '0 10px' }} />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <div>
              <label style={{ fontSize: '11px', color: 'var(--text-subtle)', display: 'block', marginBottom: '3px' }}>Space</label>
              <select value={pSpace} onChange={(e) => setPSpace(e.target.value as any)} style={{ width: '100%', height: '36px', padding: '0 8px' }}>
                <option value="external">External (Client Project)</option>
                <option value="internal">Internal (Team Project)</option>
              </select>
            </div>
            <div>
              <label style={{ fontSize: '11px', color: 'var(--text-subtle)', display: 'block', marginBottom: '3px' }}>Client Org (if External)</label>
              <input type="text" disabled={pSpace === 'internal'} value={pClient} onChange={(e) => setPClient(e.target.value)} placeholder="Optional client name" style={{ width: '100%', height: '36px', padding: '0 10px' }} />
            </div>
          </div>

          <div>
            <label style={{ fontSize: '11px', color: 'var(--text-subtle)', display: 'block', marginBottom: '3px' }}>Initial Exclusive Modules (comma-separated)</label>
            <input type="text" value={pMods} onChange={(e) => setPMods(e.target.value)} placeholder="e.g. Checkout, Login, Map Grid" style={{ width: '100%', height: '36px', padding: '0 10px' }} />
          </div>

          <div>
            <label style={{ fontSize: '11px', color: 'var(--text-subtle)', display: 'block', marginBottom: '3px' }}>Initial Exclusive Categories (comma-separated)</label>
            <input type="text" value={pCats} onChange={(e) => setPCats(e.target.value)} style={{ width: '100%', height: '36px', padding: '0 10px' }} />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
            <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Create Project</button>
          </div>
        </form>
      </div>
    </div>
  );
};
