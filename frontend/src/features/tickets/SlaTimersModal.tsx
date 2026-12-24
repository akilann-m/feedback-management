import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, X } from 'lucide-react';
import { apiFetch } from '../../api/client';
import type { ProjectItem } from '../../api/projects';
import type { Severity } from '../../api/tickets';
import { SlaSeverityEditor } from '../../components/SlaControls';
import { useModalEntrance } from '../../lib/motion';

interface Props {
  projectId: string;
  onClose: () => void;
}

export const SlaTimersModal: React.FC<Props> = ({ projectId, onClose }) => {
  const modalRef = useModalEntrance();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ['project-detail', projectId],
    queryFn: () => apiFetch<{ project: ProjectItem }>(`/projects/${projectId}`),
    enabled: Boolean(projectId),
    staleTime: 0,
  });

  const project = data?.project;

  const handleSave = async (slaMinutes: Partial<Record<Severity, number | null>>) => {
    setSaving(true);
    try {
      await apiFetch(`/projects/${projectId}`, {
        method: 'PATCH',
        body: JSON.stringify({ sla_minutes: slaMinutes }),
      });
      await queryClient.invalidateQueries({ queryKey: ['project-detail'] });
      await queryClient.invalidateQueries({ queryKey: ['ticket-schema', projectId] });
      await queryClient.invalidateQueries({ queryKey: ['projects'] });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        ref={modalRef}
        className="modal-content"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '580px', padding: '24px' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Clock size={18} color="var(--primary)" />
            <div>
              <h2 style={{ fontSize: '18px', fontWeight: 700 }}>SLA Timers</h2>
              {project && (
                <div style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>
                  {project.name} ({project.code})
                </div>
              )}
            </div>
          </div>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
            <X size={18} />
          </button>
        </div>

        {isLoading || !project ? (
          <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--text-subtle)', fontSize: '13px' }}>
            Loading SLA timers...
          </div>
        ) : (
          <SlaSeverityEditor
            key={JSON.stringify(project.sla_minutes || {})}
            initialMinutes={project.sla_minutes}
            saving={saving}
            onSave={handleSave}
          />
        )}
      </div>
    </div>
  );
};
