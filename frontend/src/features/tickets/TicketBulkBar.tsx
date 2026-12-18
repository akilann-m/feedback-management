import React from 'react';
import { CheckSquare } from 'lucide-react';
import { useSlideReveal } from '../../lib/motion';
import type { WorkflowStatusItem } from '../../api/projects';
import type { StaffUserOption } from './types';

interface Props {
  selectedCount: number;
  staffUsers: StaffUserOption[];
  statuses: WorkflowStatusItem[];
  bulkOwnerId: string;
  setBulkOwnerId: (v: string) => void;
  bulkStatusId: string;
  setBulkStatusId: (v: string) => void;
  bulkDeadline: string;
  setBulkDeadline: (v: string) => void;
  onApply: () => Promise<void>;
  onClear: () => void;
}

export const TicketBulkBar: React.FC<Props> = ({
  selectedCount,
  staffUsers,
  statuses,
  bulkOwnerId,
  setBulkOwnerId,
  bulkStatusId,
  setBulkStatusId,
  bulkDeadline,
  setBulkDeadline,
  onApply,
  onClear,
}) => {
  const bulkBarRef = useSlideReveal(selectedCount > 0);

  if (selectedCount === 0) return null;

  return (
    <div
      ref={bulkBarRef}
      className="ops-card"
      style={{
        position: 'fixed',
        bottom: '20px',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 80,
        display: 'flex',
        alignItems: 'center',
        gap: '10px',
        boxShadow: 'var(--shadow-lg)',
        borderColor: 'var(--primary)',
      }}
    >
      <span style={{ fontSize: '12.5px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px' }}>
        <CheckSquare size={15} color="var(--primary)" /> {selectedCount} selected
      </span>
      <select value={bulkOwnerId} onChange={(e) => setBulkOwnerId(e.target.value)} style={{ height: '32px', padding: '0 8px', fontSize: '12px' }}>
        <option value="">Assign owner...</option>
        {staffUsers.map((u) => (
          <option key={u.id} value={u.id}>
            {u.name}
          </option>
        ))}
      </select>
      <select value={bulkStatusId} onChange={(e) => setBulkStatusId(e.target.value)} style={{ height: '32px', padding: '0 8px', fontSize: '12px' }}>
        <option value="">Set status...</option>
        {statuses.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
      <input type="date" value={bulkDeadline} onChange={(e) => setBulkDeadline(e.target.value)} style={{ height: '32px', padding: '0 8px', fontSize: '12px' }} />
      <button type="button" onClick={onApply} className="btn-primary">
        Apply Bulk
      </button>
      <button type="button" onClick={onClear} className="btn-secondary">
        Clear
      </button>
    </div>
  );
};
