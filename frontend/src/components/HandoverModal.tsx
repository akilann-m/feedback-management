import React, { useState } from 'react';
import { X, Repeat, CheckCircle } from 'lucide-react';
import { TeamMember, Ticket } from '../types';

interface HandoverModalProps {
  onClose: () => void;
  teamMembers: TeamMember[];
  tickets: Ticket[];
  onExecuteHandover: (toMemberId: string, notes: string) => void;
}

export const HandoverModal: React.FC<HandoverModalProps> = ({
  onClose,
  teamMembers,
  tickets,
  onExecuteHandover
}) => {
  const [targetId, setTargetId] = useState(teamMembers[1]?.id || '');
  const [note, setNote] = useState('Handing over afternoon shift. Prioritize #TCK-00142 EU checkout timeout.');
  const [isSuccess, setIsSuccess] = useState(false);

  const activeTickets = tickets.filter(t => t.status !== 'resolved' && t.status !== 'closed');

  const handleExecute = () => {
    onExecuteHandover(targetId, note);
    setIsSuccess(true);
    setTimeout(() => {
      onClose();
    }, 1500);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '520px', padding: '24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Repeat size={16} color="var(--primary)" />
            <h2 style={{ fontSize: '17px', fontWeight: 600, color: 'var(--text-main)' }}>Execute Shift Handover</h2>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8' }}>
            <X size={18} />
          </button>
        </div>

        {isSuccess ? (
          <div style={{ padding: '24px', textAlign: 'center' }}>
            <CheckCircle size={36} color="#16a34a" style={{ margin: '0 auto 12px' }} />
            <div style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-main)', marginBottom: '4px' }}>
              Handover Completed Successfully
            </div>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
              All tickets, notes, and SLAs have been atomically transferred.
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', fontSize: '13px' }}>
            <p style={{ color: 'var(--text-muted)', lineHeight: 1.5 }}>
              Handover transfers all currently active tickets under your shift to the designated on-duty lead without resetting conversation threads or SLA clocks.
            </p>

            <div>
              <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-subtle)', display: 'block', marginBottom: '4px' }}>
                Incoming Shift Lead
              </label>
              <select
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                style={{ width: '100%', height: '34px', padding: '0 10px', borderRadius: '4px', border: '1px solid var(--border-subtle)', backgroundColor: '#ffffff', outline: 'none' }}
              >
                {teamMembers.map(m => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.role} - {m.shift})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-subtle)', display: 'block', marginBottom: '4px' }}>
                Handover Briefing Notes
              </label>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={3}
                style={{ width: '100%', padding: '8px 10px', borderRadius: '4px', border: '1px solid var(--border-subtle)', outline: 'none', resize: 'none' }}
              />
            </div>

            <div style={{ padding: '10px 14px', backgroundColor: '#f8fafc', borderRadius: '4px', border: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Open tickets in scope:</span>
              <strong>{activeTickets.length} tickets</strong>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '8px' }}>
              <button onClick={onClose} className="btn-secondary">
                Cancel
              </button>
              <button onClick={handleExecute} className="btn-primary">
                <Repeat size={14} />
                <span>Confirm & Transfer Shift</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
