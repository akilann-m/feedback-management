import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Layers, Plus, Tag, Trash2 } from 'lucide-react';
import { apiFetch } from '../../api/client';
import type { ProjectCategoryItem, ProjectModuleItem } from '../../api/projects';
import type { Severity } from '../../api/tickets';

interface Props {
  projectId: string;
  onFlash: (msg: string) => void;
}

export const ProjectTaxonomiesTab: React.FC<Props> = ({ projectId, onFlash }) => {
  const queryClient = useQueryClient();

  const { data: modsRes, refetch: refetchMods } = useQuery({
    queryKey: ['modules', projectId],
    queryFn: () => apiFetch<{ data: ProjectModuleItem[] }>(`/projects/${projectId}/modules`),
  });

  const { data: catsRes, refetch: refetchCats } = useQuery({
    queryKey: ['categories', projectId],
    queryFn: () => apiFetch<{ data: ProjectCategoryItem[] }>(`/projects/${projectId}/categories`),
  });

  const [modName, setModName] = useState('');
  const [modVis, setModVis] = useState<'all' | 'internal_only'>('all');
  const [catName, setCatName] = useState('');
  const [catSev, setCatSev] = useState<Severity>('medium');

  const handleAddModule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modName.trim()) return;
    await apiFetch(`/projects/${projectId}/modules`, {
      method: 'POST',
      body: JSON.stringify({ name: modName, visibility: modVis }),
    });
    setModName('');
    await refetchMods();
    await queryClient.invalidateQueries({ queryKey: ['ticket-schema'] });
    onFlash('Module added');
  };

  const handleDeleteModule = async (m: ProjectModuleItem) => {
    if (!window.confirm(`Delete module "${m.name}"?`)) return;
    await apiFetch(`/projects/${projectId}/modules/${m.id}`, { method: 'DELETE' });
    await refetchMods();
    await queryClient.invalidateQueries({ queryKey: ['ticket-schema'] });
    onFlash('Module deleted');
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    await apiFetch(`/projects/${projectId}/categories`, {
      method: 'POST',
      body: JSON.stringify({ name: catName, visibility: 'all', default_severity: catSev }),
    });
    setCatName('');
    await refetchCats();
    await queryClient.invalidateQueries({ queryKey: ['ticket-schema'] });
    onFlash('Category added');
  };

  const handleDeleteCategory = async (c: ProjectCategoryItem) => {
    if (!window.confirm(`Delete category "${c.name}"?`)) return;
    await apiFetch(`/projects/${projectId}/categories/${c.id}`, { method: 'DELETE' });
    await refetchCats();
    await queryClient.invalidateQueries({ queryKey: ['ticket-schema'] });
    onFlash('Category deleted');
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '18px' }}>
      {/* Exclusive Modules */}
      <div className="ops-card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ fontWeight: 700, fontSize: '14px', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Layers size={15} color="var(--primary)" /> Exclusive Modules ({modsRes?.data.length || 0})
        </div>
        <form onSubmit={handleAddModule} style={{ display: 'flex', gap: '8px' }}>
          <input
            type="text"
            required
            value={modName}
            onChange={(e) => setModName(e.target.value)}
            placeholder="New module..."
            style={{ flex: 1, height: '36px', padding: '0 10px', fontSize: '13px' }}
          />
          <select value={modVis} onChange={(e) => setModVis(e.target.value as 'all' | 'internal_only')} style={{ height: '36px', padding: '0 8px', fontSize: '12.5px' }}>
            <option value="all">Public</option>
            <option value="internal_only">Internal</option>
          </select>
          <button type="submit" className="btn-primary" style={{ height: '36px' }}>
            <Plus size={14} /> Add
          </button>
        </form>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {(modsRes?.data || []).map((m) => (
            <div
              key={m.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '8px',
                padding: '9px 12px',
                borderRadius: '8px',
                backgroundColor: 'var(--bg-card-subtle)',
                fontSize: '13px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 600 }}>{m.name}</span>
                <span className="badge badge-medium" style={{ fontSize: '10.5px' }}>
                  {m.visibility === 'all' ? 'Client + Dev' : 'Internal'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleDeleteModule(m)}
                title={`Delete ${m.name}`}
                className="btn-secondary"
                style={{ padding: '4px 8px', color: 'var(--urgent-text)' }}
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Exclusive Categories */}
      <div className="ops-card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ fontWeight: 700, fontSize: '14px', display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Tag size={15} color="var(--primary)" /> Exclusive Categories ({catsRes?.data.length || 0})
        </div>
        <form onSubmit={handleAddCategory} style={{ display: 'flex', gap: '8px' }}>
          <input
            type="text"
            required
            value={catName}
            onChange={(e) => setCatName(e.target.value)}
            placeholder="New category..."
            style={{ flex: 1, height: '36px', padding: '0 10px', fontSize: '13px' }}
          />
          <select value={catSev} onChange={(e) => setCatSev(e.target.value as Severity)} style={{ height: '36px', padding: '0 8px', fontSize: '12.5px' }}>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          <button type="submit" className="btn-primary" style={{ height: '36px' }}>
            <Plus size={14} /> Add
          </button>
        </form>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {(catsRes?.data || []).map((c) => (
            <div
              key={c.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '8px',
                padding: '9px 12px',
                borderRadius: '8px',
                backgroundColor: 'var(--bg-card-subtle)',
                fontSize: '13px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontWeight: 600 }}>{c.name}</span>
                <span className={`badge badge-${c.default_severity}`} style={{ fontSize: '10.5px' }}>
                  {c.default_severity}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleDeleteCategory(c)}
                title={`Delete ${c.name}`}
                className="btn-secondary"
                style={{ padding: '4px 8px', color: 'var(--urgent-text)' }}
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
