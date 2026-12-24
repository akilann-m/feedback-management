import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Calendar, CheckCircle2, Clock, Edit3, FolderGit2, MessageSquareWarning, Save } from 'lucide-react';
import { apiFetch } from '../../api/client';
import type { ProjectItem } from '../../api/projects';
import { SlaSeverityEditor } from '../../components/SlaControls';

interface Props {
  project: ProjectItem;
  canEdit: boolean;
  onUpdated: () => Promise<void>;
  onOpenTickets: () => void;
}

export const ProjectHealthTab: React.FC<Props> = ({ project, canEdit, onUpdated, onOpenTickets }) => {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [statusDraft, setStatusDraft] = useState(project.status);
  const [summaryDraft, setSummaryDraft] = useState(project.health_summary || '');
  const [saving, setSaving] = useState(false);
  const [savingSla, setSavingSla] = useState(false);

  const needsTranslation = project.stats.needs_translation || 0;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch(`/projects/${project.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: statusDraft, health_summary: summaryDraft }),
      });
      setEditing(false);
      await onUpdated();
      await queryClient.invalidateQueries({ queryKey: ['projects'] });
      await queryClient.invalidateQueries({ queryKey: ['bs-hub'] });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSla = async (slaMinutes: Partial<Record<'critical' | 'high' | 'medium' | 'low', number | null>>) => {
    setSavingSla(true);
    try {
      await apiFetch(`/projects/${project.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ sla_minutes: slaMinutes }),
      });
      await onUpdated();
      await queryClient.invalidateQueries({ queryKey: ['projects'] });
      await queryClient.invalidateQueries({ queryKey: ['ticket-schema', project.id] });
    } finally {
      setSavingSla(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Live Metric Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '14px' }}>
        <div className="ops-card" style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '26px', fontWeight: 700 }}>{project.stats.open}</div>
          <div style={{ fontSize: '12px', color: 'var(--text-subtle)', fontWeight: 600 }}>Open Tickets</div>
        </div>
        <div className="ops-card" style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '26px', fontWeight: 700, color: project.stats.blocked > 0 ? 'var(--urgent-dot)' : 'inherit' }}>
            {project.stats.blocked}
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-subtle)', fontWeight: 600 }}>Blocked</div>
        </div>
        <div className="ops-card" style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '26px', fontWeight: 700, color: needsTranslation > 0 ? 'var(--high-dot)' : 'inherit' }}>
            {needsTranslation}
          </div>
          <div style={{ fontSize: '12px', color: 'var(--text-subtle)', fontWeight: 600 }}>Needs Brief</div>
        </div>
        <div className="ops-card" style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '26px', fontWeight: 700, color: 'var(--resolved-dot)' }}>{project.stats.closed}</div>
          <div style={{ fontSize: '12px', color: 'var(--text-subtle)', fontWeight: 600 }}>Closed</div>
        </div>
      </div>

      {/* Status & Summary Card */}
      <div className="ops-card" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '15px', fontWeight: 700 }}>Project Health & Client Status</span>
            <span className={`badge ${project.status === 'at_risk' ? 'badge-critical' : 'badge-resolved'}`}>
              {project.status.replace('_', ' ')}
            </span>
          </div>
          {canEdit && !editing && (
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setStatusDraft(project.status);
                setSummaryDraft(project.health_summary || '');
                setEditing(true);
              }}
            >
              <Edit3 size={13} /> Update Status
            </button>
          )}
        </div>

        {editing ? (
          <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div>
              <label className="ops-label">Project Status</label>
              <select className="ops-select" value={statusDraft} onChange={(e) => setStatusDraft(e.target.value)} style={{ maxWidth: '240px' }}>
                <option value="active">Active</option>
                <option value="at_risk">At Risk</option>
                <option value="on_hold">On Hold</option>
                <option value="completed">Completed</option>
              </select>
            </div>
            <div>
              <label className="ops-label">Client-Facing Status Summary</label>
              <textarea
                rows={3}
                value={summaryDraft}
                onChange={(e) => setSummaryDraft(e.target.value)}
                placeholder="Summarize current project delivery state, release focus, or dependencies..."
                style={{ width: '100%', padding: '10px 12px', fontSize: '13.5px' }}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button type="button" className="btn-secondary" onClick={() => setEditing(false)}>
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn-primary">
                <Save size={13} /> {saving ? 'Saving...' : 'Save Health Update'}
              </button>
            </div>
          </form>
        ) : (
          <div style={{ padding: '14px', borderRadius: '8px', backgroundColor: 'var(--bg-card-subtle)', fontSize: '13.5px', color: 'var(--text-main)' }}>
            <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-subtle)', marginBottom: '4px', textTransform: 'uppercase' }}>
              Status Summary
            </div>
            {project.health_summary || 'No status summary published yet.'}
          </div>
        )}

        {/* Signals & Teams */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', justifyContent: 'space-between', alignItems: 'center', paddingTop: '8px', borderTop: '1px solid var(--border-subtle)', fontSize: '12.5px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {project.stats.blocked > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--urgent-text)', fontWeight: 600 }}>
                <AlertTriangle size={14} /> {project.stats.blocked} blocked ticket(s) need attention
              </div>
            )}
            {needsTranslation > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--high-text)', fontWeight: 600 }}>
                <MessageSquareWarning size={14} /> {needsTranslation} client ticket(s) awaiting BS brief
              </div>
            )}
            {project.stats.blocked === 0 && needsTranslation === 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--resolved-text)', fontWeight: 600 }}>
                <CheckCircle2 size={14} /> All client requests translated and unblocked
              </div>
            )}
          </div>

          <button type="button" className="btn-secondary" onClick={onOpenTickets}>
            View Project Tickets →
          </button>
        </div>
      </div>

      {/* SLA Policy Card (Admin Configurable) */}
      <div className="ops-card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          <div style={{ fontWeight: 700, fontSize: '14px', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Clock size={15} color="var(--primary)" /> SLA Severity Timers
          </div>
          {typeof project.stats.sla_breached === 'number' && project.stats.sla_breached > 0 && (
            <span className="badge badge-breached">
              {project.stats.sla_breached} BREACHED
            </span>
          )}
        </div>
        {canEdit ? (
          <SlaSeverityEditor
            key={JSON.stringify(project.sla_minutes || {})}
            initialMinutes={project.sla_minutes}
            saving={savingSla}
            onSave={handleSaveSla}
          />
        ) : (
          <div style={{ fontSize: '12.5px', color: 'var(--text-subtle)' }}>
            SLA timers can be configured by project Administrators.
          </div>
        )}
      </div>

      {/* Assigned Teams & Recent Meetings */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px' }}>
        <div className="ops-card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ fontWeight: 700, fontSize: '14px', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <FolderGit2 size={15} color="var(--primary)" /> Assigned Teams ({project.teams.length})
          </div>
          {project.teams.length === 0 ? (
            <div style={{ fontSize: '12.5px', color: 'var(--text-subtle)' }}>No teams assigned to this project yet.</div>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {project.teams.map((t) => (
                <span key={t.id} className="badge badge-medium" style={{ padding: '5px 11px', fontSize: '12px' }}>
                  {t.name} ({t.team_type})
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="ops-card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ fontWeight: 700, fontSize: '14px', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Calendar size={15} color="var(--primary)" /> Recent Meeting Notes ({project.recent_meetings?.length || 0})
          </div>
          {!project.recent_meetings?.length ? (
            <div style={{ fontSize: '12.5px', color: 'var(--text-subtle)' }}>No meeting notes recorded yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {project.recent_meetings.map((m) => (
                <div key={m.id} style={{ padding: '8px 10px', borderRadius: '6px', backgroundColor: 'var(--bg-card-subtle)', fontSize: '12.5px' }}>
                  <div style={{ fontWeight: 600 }}>{m.title}</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>{new Date(m.meeting_date).toLocaleString()}</div>
                  <div style={{ marginTop: '3px', color: 'var(--text-muted)' }}>{m.summary}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
