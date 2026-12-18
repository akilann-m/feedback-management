import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Trash2, X } from 'lucide-react';
import { apiFetch } from '../../api/client';
import type { ProjectItem } from '../../api/projects';
import { useModalEntrance } from '../../lib/motion';
import type { MeetingNoteSummary } from './types';

interface Props {
  projectId: string;
  projects: ProjectItem[];
  selectedIds: string[];
  onClose: () => void;
}

export const MeetingNotesModal: React.FC<Props> = ({ projectId, projects, selectedIds, onClose }) => {
  const modalRef = useModalEntrance();
  const [mnTitle, setMnTitle] = useState('');
  const [mnAttendees, setMnAttendees] = useState('');
  const [mnSummary, setMnSummary] = useState('');

  const targetProject = projectId || projects[0]?.id || '';

  const { data: meetingsRes, refetch: refetchMeetings } = useQuery({
    queryKey: ['meeting-notes', targetProject],
    queryFn: () => apiFetch<{ data: MeetingNoteSummary[] }>(`/projects/${targetProject}/meeting-notes`),
    enabled: Boolean(targetProject),
  });

  const handleSaveMeetingNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetProject || !mnTitle.trim()) return;
    await apiFetch(`/projects/${targetProject}/meeting-notes`, {
      method: 'POST',
      body: JSON.stringify({
        title: mnTitle,
        attendees: mnAttendees
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        summary: mnSummary,
        ticket_ids: selectedIds,
      }),
    });
    setMnTitle('');
    setMnAttendees('');
    setMnSummary('');
    refetchMeetings();
  };

  const handleDeleteNote = async (noteId: string, title: string) => {
    if (!targetProject || !window.confirm(`Delete meeting note "${title}"?`)) return;
    await apiFetch(`/projects/${targetProject}/meeting-notes/${noteId}`, { method: 'DELETE' });
    refetchMeetings();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        ref={modalRef}
        className="modal-content"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '640px', padding: '22px', overflowY: 'auto' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
          <h2 style={{ fontSize: '17px', fontWeight: 700 }}>Project Meeting Notes</h2>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
            <X size={18} />
          </button>
        </div>

        {!projectId && (
          <p style={{ fontSize: '12.5px', color: 'var(--text-subtle)', marginBottom: '10px' }}>
            Using project: <strong>{projects[0]?.name || 'None'}</strong> (select a project in filter bar to target a specific
            project).
          </p>
        )}

        <form onSubmit={handleSaveMeetingNote} style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '18px' }}>
          <input
            type="text"
            required
            value={mnTitle}
            onChange={(e) => setMnTitle(e.target.value)}
            placeholder="Meeting title (e.g. CAG Weekly Sync)"
            style={{ height: '34px', padding: '0 10px' }}
          />
          <input
            type="text"
            value={mnAttendees}
            onChange={(e) => setMnAttendees(e.target.value)}
            placeholder="Attendees (comma-separated)"
            style={{ height: '34px', padding: '0 10px' }}
          />
          <textarea
            rows={3}
            required
            value={mnSummary}
            onChange={(e) => setMnSummary(e.target.value)}
            placeholder="Summary & decisions (links automatically to any checked rows in table)"
            style={{ padding: '8px 10px' }}
          />
          <button type="submit" className="btn-primary" style={{ alignSelf: 'flex-end' }}>
            Save Meeting Note
          </button>
        </form>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {(meetingsRes?.data || []).map((m) => (
            <div key={m.id} className="ops-card" style={{ padding: '12px', backgroundColor: 'var(--bg-card-subtle)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                <div style={{ fontWeight: 600, fontSize: '13.5px' }}>{m.title}</div>
                <button
                  type="button"
                  onClick={() => handleDeleteNote(m.id, m.title)}
                  title="Delete meeting note"
                  className="btn-secondary"
                  style={{ padding: '2px 7px', color: 'var(--urgent-text)' }}
                >
                  <Trash2 size={12} />
                </button>
              </div>
              <div style={{ fontSize: '11.5px', color: 'var(--text-subtle)', marginBottom: '4px' }}>
                {new Date(m.meeting_date).toLocaleString()} · {m.attendees.join(', ')}
              </div>
              <div style={{ fontSize: '12.5px' }}>{m.summary}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
