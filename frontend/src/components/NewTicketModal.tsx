import React, { useState } from 'react';
import { X, Plus, ShieldCheck, UserCheck } from 'lucide-react';
import { Ticket, Priority, TeamMember } from '../types';

interface NewTicketModalProps {
  onClose: () => void;
  teamMembers?: TeamMember[];
  onCreateTicket: (ticket: Partial<Ticket>) => void;
}

export const NewTicketModal: React.FC<NewTicketModalProps> = ({ 
  onClose, 
  teamMembers = [], 
  onCreateTicket 
}) => {
  const [subject, setSubject] = useState('');
  const [client, setClient] = useState('Apex Global');
  const [contact, setContact] = useState('');
  const [priority, setPriority] = useState<Priority>('medium');
  const [category, setCategory] = useState('Checkout');
  const [description, setDescription] = useState('');
  const [assigneeId, setAssigneeId] = useState<string>(teamMembers[0]?.id || '');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim()) return;

    const targetMember = teamMembers.find(m => m.id === assigneeId);

    const newTicket: Partial<Ticket> = {
      ticketNumber: `TCK-${Math.floor(10000 + Math.random() * 90000)}`,
      subject,
      client,
      clientContact: contact || 'Primary Contact',
      priority,
      status: targetMember ? 'assigned' : 'open',
      assigneeName: targetMember ? targetMember.name : 'Unassigned',
      assigneeInitials: targetMember ? targetMember.initials : '--',
      assigneeRole: targetMember ? targetMember.role : 'Queue',
      slaMinutesRemaining: (priority === 'critical' || priority === 'urgent') ? 30 : priority === 'high' ? 72 : priority === 'medium' ? 240 : 1440,
      slaDueLabel: (priority === 'critical' || priority === 'urgent') ? '30m left' : priority === 'high' ? '1h 12m left' : priority === 'medium' ? '4h left' : 'Tomorrow',
      updatedAt: 'Just now',
      category,
      description,
      comments: [
        {
          id: `c-init-${Date.now()}`,
          authorName: 'Alex Mercer',
          authorRole: 'lead',
          isInternal: true,
          content: targetMember 
            ? `Ticket created manually via Operations desk and assigned to ${targetMember.name} (${targetMember.role}).`
            : 'Ticket created manually via Operations desk into unassigned triage queue.',
          createdAt: 'Just now'
        }
      ],
      attachments: []
    };

    onCreateTicket(newTicket);
    onClose();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '580px', padding: '24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <h2 style={{ fontSize: '18px', fontWeight: 600, color: 'var(--text-main)' }}>Create Support Ticket</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8' }}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px', fontSize: '13px' }}>
          <div>
            <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-subtle)', display: 'block', marginBottom: '4px' }}>Subject</label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g. Payment gateway timeout on European cluster"
              style={{ width: '100%', height: '34px', padding: '0 10px', borderRadius: '4px', border: '1px solid var(--border-subtle)', outline: 'none' }}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-subtle)', display: 'block', marginBottom: '4px' }}>Client Organization</label>
              <select
                value={client}
                onChange={(e) => setClient(e.target.value)}
                style={{ width: '100%', height: '34px', padding: '0 8px', borderRadius: '4px', border: '1px solid var(--border-subtle)', outline: 'none', backgroundColor: '#ffffff' }}
              >
                <option value="Apex Global">Apex Global</option>
                <option value="Vanguard Financial">Vanguard Financial</option>
                <option value="Meridian Health">Meridian Health</option>
                <option value="Nexus Logistics">Nexus Logistics</option>
                <option value="HyperScale Cloud">HyperScale Cloud</option>
              </select>
            </div>

            <div>
              <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-subtle)', display: 'block', marginBottom: '4px' }}>Contact Name / Email</label>
              <input
                type="text"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="e.g. sarah.j@apexglobal.com"
                style={{ width: '100%', height: '34px', padding: '0 10px', borderRadius: '4px', border: '1px solid var(--border-subtle)', outline: 'none' }}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-subtle)', display: 'block', marginBottom: '4px' }}>Priority Tier</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority)}
                style={{ width: '100%', height: '34px', padding: '0 8px', borderRadius: '4px', border: '1px solid var(--border-subtle)', outline: 'none', backgroundColor: '#ffffff' }}
              >
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>

            <div>
              <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-subtle)', display: 'block', marginBottom: '4px' }}>Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                style={{ width: '100%', height: '34px', padding: '0 8px', borderRadius: '4px', border: '1px solid var(--border-subtle)', outline: 'none', backgroundColor: '#ffffff' }}
              >
                <option value="Checkout">Checkout / Payment</option>
                <option value="Access">Access / SSO</option>
                <option value="Security">Security & SSL</option>
                <option value="Billing">Billing & Quota</option>
                <option value="Database">Database & Infra</option>
              </select>
            </div>
          </div>

          <div>
            <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-subtle)', display: 'block', marginBottom: '4px' }}>
              Assign to Specialist
            </label>
            <select
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
              style={{
                width: '100%',
                height: '34px',
                padding: '0 8px',
                borderRadius: '4px',
                border: '1px solid var(--border-subtle)',
                outline: 'none',
                backgroundColor: '#ffffff'
              }}
            >
              <option value="">-- Unassigned (General Queue) --</option>
              {teamMembers.map(m => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.role}) — {m.availability} ({m.activeTickets} active tickets)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-subtle)', display: 'block', marginBottom: '4px' }}>Incident Description</label>
            <textarea
              required
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Detailed description of symptoms, error codes, and business impact..."
              style={{ width: '100%', padding: '8px 10px', borderRadius: '4px', border: '1px solid var(--border-subtle)', outline: 'none', resize: 'vertical', fontFamily: 'inherit', fontSize: '13px', color: 'var(--text-main)', lineHeight: '1.5' }}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '10px' }}>
            <button type="button" onClick={onClose} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              <Plus size={14} />
              <span>Create Ticket</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
