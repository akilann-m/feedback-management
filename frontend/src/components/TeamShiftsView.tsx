import React, { useState } from 'react';
import { 
  CheckCircle, 
  AlertCircle,
  X,
  UserPlus,
  Edit,
  UserX,
  Search,
  Shield,
  Briefcase,
  AlertTriangle,
  Mail,
  Check,
  UserCheck
} from 'lucide-react';
import { TeamMember, Ticket } from '../types';

interface TeamShiftsViewProps {
  teamMembers: TeamMember[];
  tickets?: Ticket[];
  onExecuteHandover?: (toMemberId: string, notes: string) => void;
  onAssignTicket?: (ticketId: string, memberId: string) => void;
  onToggleUserAvailability: () => void;
  userAvailability: 'available' | 'on_break' | 'offline';
  onAddTeammate?: (teammate: Partial<TeamMember>) => Promise<boolean>;
  onEditTeammate?: (memberId: string, updates: Partial<TeamMember>) => Promise<boolean>;
  onDeactivateTeammate?: (memberId: string, reassignToMemberId?: string) => Promise<boolean>;
}

export const TeamShiftsView: React.FC<TeamShiftsViewProps> = ({
  teamMembers,
  tickets = [],
  onAssignTicket,
  onToggleUserAvailability,
  userAvailability,
  onAddTeammate,
  onEditTeammate,
  onDeactivateTeammate
}) => {
  const [availabilityFilter, setAvailabilityFilter] = useState<'all' | 'available' | 'on_break' | 'offline'>('all');
  const [activeOnlyFilter, setActiveOnlyFilter] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [reassignModalMember, setReassignModalMember] = useState<TeamMember | null>(null);

  // Modals for Team Management
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [editingMember, setEditingMember] = useState<TeamMember | null>(null);
  const [deactivatingMember, setDeactivatingMember] = useState<TeamMember | null>(null);
  const [deactivationReassignTo, setDeactivationReassignTo] = useState<string>('');

  // Add Form State
  const [addName, setAddName] = useState('');
  const [addEmail, setAddEmail] = useState('');
  const [addRole, setAddRole] = useState('Support Specialist');
  const [addAvailability, setAddAvailability] = useState<'available' | 'on_break' | 'offline'>('available');
  const [addBackupId, setAddBackupId] = useState('');
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Edit Form State
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editRole, setEditRole] = useState('');
  const [editAvailability, setEditAvailability] = useState<'available' | 'on_break' | 'offline' | 'on_leave'>('available');
  const [editBackupId, setEditBackupId] = useState('');

  const handleOpenEdit = (m: TeamMember) => {
    setEditingMember(m);
    setEditName(m.name);
    setEditEmail(m.email || `${m.name.toLowerCase()}@opsdesk.internal`);
    setEditRole(m.role);
    setEditAvailability(m.availability);
    setEditBackupId(m.backupAssigneeId || '');
    setFormError('');
  };

  const handleOpenDeactivate = (m: TeamMember) => {
    setDeactivatingMember(m);
    const fallback = teamMembers.find(other => other.id !== m.id && other.isActive !== false);
    setDeactivationReassignTo(fallback?.id || '');
    setFormError('');
  };

  const handleSaveAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!addName.trim()) {
      setFormError('Please enter full name.');
      return;
    }
    if (!addEmail.trim() || !addEmail.includes('@')) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (teamMembers.some(m => m.email?.toLowerCase() === addEmail.trim().toLowerCase())) {
      setFormError(`A teammate with email "${addEmail}" already exists.`);
      return;
    }

    setIsSubmitting(true);
    try {
      if (onAddTeammate) {
        const success = await onAddTeammate({
          name: addName.trim(),
          email: addEmail.trim(),
          role: addRole,
          shift: 'Standard',
          availability: addAvailability,
          backupAssigneeId: addBackupId || undefined
        });
        if (success) {
          setShowAddModal(false);
          setAddName('');
          setAddEmail('');
          setAddRole('Support Specialist');
          setAddBackupId('');
        }
      }
    } catch (err: any) {
      setFormError(err.message || 'Failed to add teammate.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    setFormError('');
    if (!editName.trim()) {
      setFormError('Please enter full name.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (onEditTeammate) {
        const success = await onEditTeammate(editingMember.id, {
          name: editName.trim(),
          email: editEmail.trim(),
          role: editRole.trim(),
          shift: 'Standard',
          availability: editAvailability,
          backupAssigneeId: editBackupId || undefined
        });
        if (success) {
          setEditingMember(null);
        }
      }
    } catch (err: any) {
      setFormError(err.message || 'Failed to update teammate.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDeactivate = async () => {
    if (!deactivatingMember) return;
    setFormError('');

    const activeTicketsCount = tickets.filter(
      t => t.assigneeName === deactivatingMember.name && t.status !== 'resolved' && t.status !== 'closed'
    ).length;

    if (activeTicketsCount > 0 && !deactivationReassignTo) {
      setFormError(`Please select a replacement teammate to inherit ${activeTicketsCount} active complaints.`);
      return;
    }

    setIsSubmitting(true);
    try {
      if (onDeactivateTeammate) {
        const success = await onDeactivateTeammate(
          deactivatingMember.id, 
          activeTicketsCount > 0 ? deactivationReassignTo : undefined
        );
        if (success) {
          setDeactivatingMember(null);
        }
      }
    } catch (err: any) {
      setFormError(err.message || 'Failed to deactivate teammate.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredMembers = teamMembers.filter(m => {
    if (activeOnlyFilter && m.isActive === false) return false;
    if (availabilityFilter !== 'all' && m.availability !== availabilityFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = m.name.toLowerCase().includes(q);
      const matchEmail = (m.email || '').toLowerCase().includes(q);
      const matchRole = m.role.toLowerCase().includes(q);
      if (!matchName && !matchEmail && !matchRole) return false;
    }
    return true;
  });

  const availableCount = teamMembers.filter(m => m.isActive !== false && m.availability === 'available').length;
  const activeSpecialists = teamMembers.filter(m => m.isActive !== false).length;
  const totalAssignedComplaints = teamMembers.reduce((sum, m) => sum + (m.activeTickets || 0), 0);

  return (
    <div className="page-canvas">
      {/* Header */}
      <div style={{ marginBottom: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <div style={{ fontSize: '11px', fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--primary)', marginBottom: '4px' }}>
            • Operations & Administration
          </div>
          <h1 style={{ fontSize: '26px', fontWeight: 600, letterSpacing: '-0.025em', color: 'var(--text-main)', marginBottom: '4px' }}>
            Team Management
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
            Manage database-backed specialists, roles, availability presence, and direct ticket assignments.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <button
            id="btn-add-teammate"
            onClick={() => {
              setFormError('');
              setShowAddModal(true);
            }}
            className="btn-primary"
            style={{ fontSize: '13px', padding: '8px 16px', display: 'flex', alignItems: 'center', gap: '8px' }}
          >
            <UserPlus size={16} />
            <span>Add Teammate</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px', marginBottom: '24px' }}>
        {/* Ready for Assignment */}
        <div className="ops-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted)' }}>Ready for Assignment</span>
            <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: '#22c55e' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginBottom: '12px' }}>
            <span style={{ fontSize: '32px', fontWeight: 700, letterSpacing: '-0.03em', color: 'var(--text-main)' }}>
              {availableCount}
            </span>
            <span style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>
              of {activeSpecialists} active specialists
            </span>
          </div>
          <div style={{ width: '100%', height: '4px', backgroundColor: '#e2e8f0', borderRadius: '2px', overflow: 'hidden' }}>
            <div style={{ 
              width: `${Math.min(100, (availableCount / Math.max(1, activeSpecialists)) * 100)}%`, 
              height: '100%', 
              backgroundColor: '#22c55e' 
            }} />
          </div>
        </div>

        {/* Total Roster in DB */}
        <div className="ops-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted)' }}>Database Roster</span>
            <Shield size={14} color="var(--primary)" />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginBottom: '12px' }}>
            <span style={{ fontSize: '32px', fontWeight: 700, letterSpacing: '-0.03em', color: 'var(--text-main)' }}>
              {teamMembers.length}
            </span>
            <span style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>
              registered specialists ({teamMembers.filter(m => m.isActive === false).length} deactivated)
            </span>
          </div>
          <div style={{ fontSize: '11px', color: '#16a34a', fontWeight: 600 }}>
            ● Persistent SQLite database synchronized
          </div>
        </div>

        {/* Assigned Complaints Workload */}
        <div className="ops-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted)' }}>Assigned Complaints</span>
            <Briefcase size={14} color="var(--primary)" />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginBottom: '12px' }}>
            <span style={{ fontSize: '32px', fontWeight: 700, letterSpacing: '-0.03em', color: 'var(--text-main)' }}>
              {totalAssignedComplaints}
            </span>
            <span style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>
              active tickets in progress
            </span>
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>
            Average {activeSpecialists > 0 ? (totalAssignedComplaints / activeSpecialists).toFixed(1) : 0} complaints per specialist
          </div>
        </div>
      </div>

      {/* Main Full-Width Team Specialists Card */}
      <div className="ops-card" style={{ padding: 0, overflow: 'hidden' }}>
        {/* Header with Search and Filters */}
        <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-subtle)', backgroundColor: '#ffffff' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-main)', margin: 0 }}>
                Team Specialists Roster
              </h3>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                Live database records. Click to edit profile, manage availability, or assign tasks.
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <label style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--text-muted)', cursor: 'pointer' }}>
                <input 
                  type="checkbox" 
                  checked={activeOnlyFilter} 
                  onChange={(e) => setActiveOnlyFilter(e.target.checked)}
                  style={{ accentColor: 'var(--primary)' }}
                />
                <span>Active Only</span>
              </label>
            </div>
          </div>

          {/* Search & Availability Filter Row */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', flex: 1, minWidth: '220px' }}>
              <Search size={14} style={{ position: 'absolute', left: '10px', top: '9px', color: 'var(--text-subtle)' }} />
              <input
                id="input-search-team"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name, email, or role..."
                style={{
                  width: '100%',
                  height: '32px',
                  paddingLeft: '32px',
                  paddingRight: '10px',
                  borderRadius: '6px',
                  border: '1px solid var(--border-subtle)',
                  backgroundColor: '#f8fafc',
                  fontSize: '12px',
                  outline: 'none'
                }}
              />
            </div>

            <div style={{ display: 'flex', gap: '4px' }}>
              {(['all', 'available', 'on_break', 'offline'] as const).map(tab => (
                <button
                  key={tab}
                  onClick={() => setAvailabilityFilter(tab)}
                  style={{
                    padding: '4px 10px',
                    borderRadius: '4px',
                    border: 'none',
                    backgroundColor: availabilityFilter === tab ? 'var(--text-main)' : 'transparent',
                    color: availabilityFilter === tab ? '#ffffff' : 'var(--text-muted)',
                    fontSize: '11px',
                    fontWeight: 500,
                    cursor: 'pointer',
                    textTransform: 'capitalize',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                >
                  {tab === 'available' && <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#22c55e' }} />}
                  {tab === 'on_break' && <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#f59e0b' }} />}
                  {tab === 'offline' && <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#94a3b8' }} />}
                  <span>{tab === 'on_break' ? 'On Break' : tab}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Teammates List */}
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          {filteredMembers.length === 0 ? (
            <div style={{ padding: '36px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
              No team members match the search query or availability filter.
            </div>
          ) : (
            filteredMembers.map((member) => {
              const isInactive = member.isActive === false;
              return (
                <div 
                  key={member.id}
                  style={{
                    padding: '16px 20px',
                    borderBottom: '1px solid var(--border-subtle)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    opacity: isInactive ? 0.6 : 1,
                    backgroundColor: isInactive ? '#fafafa' : '#ffffff',
                    transition: 'background-color 0.15s ease'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '14px', minWidth: 0, flex: 1 }}>
                    <div style={{ 
                      width: '42px', 
                      height: '42px', 
                      borderRadius: '50%', 
                      backgroundColor: isInactive ? '#64748b' : '#0f172a', 
                      color: '#ffffff', 
                      display: 'flex', 
                      alignItems: 'center', 
                      justifyContent: 'center', 
                      fontWeight: 700, 
                      fontSize: '13px',
                      flexShrink: 0
                    }}>
                      {member.initials}
                    </div>

                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-main)' }}>
                          {member.name}
                        </span>
                        {isInactive ? (
                          <span className="badge" style={{ backgroundColor: '#f1f5f9', color: '#64748b', fontSize: '10px' }}>
                            Deactivated
                          </span>
                        ) : (
                          <span className={`badge ${member.availability === 'available' ? 'badge-resolved' : member.availability === 'on_break' ? 'badge-high' : 'badge-normal'}`}>
                            <span className="badge-dot" />
                            <span>{member.availability === 'available' ? 'Available' : member.availability === 'on_break' ? 'On break' : 'Offline'}</span>
                          </span>
                        )}
                        {member.backupAssigneeName && (
                          <span style={{ fontSize: '10px', color: '#475569', backgroundColor: '#f1f5f9', padding: '1px 6px', borderRadius: '4px' }}>
                            Backup: <strong>{member.backupAssigneeName}</strong>
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-subtle)', marginTop: '3px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontWeight: 500, color: 'var(--text-main)' }}>{member.role}</span>
                        <span>•</span>
                        <span style={{ fontFamily: 'JetBrains Mono, monospace' }}>{member.email || `${member.name.toLowerCase()}@opsdesk.internal`}</span>
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '20px', flexShrink: 0, marginLeft: '16px' }}>
                    <div style={{ textAlign: 'right', minWidth: '90px' }}>
                      <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>
                        {member.activeTickets} active
                      </div>
                      <div style={{ width: '80px', height: '4px', backgroundColor: '#e2e8f0', borderRadius: '2px', overflow: 'hidden', marginTop: '4px' }}>
                        <div style={{
                          width: `${Math.min(100, (member.activeTickets / 8) * 100)}%`,
                          height: '100%',
                          backgroundColor: member.activeTickets >= 6 ? '#dc2626' : member.activeTickets >= 4 ? '#f59e0b' : '#22c55e'
                        }} />
                      </div>
                    </div>

                    {/* Actions */}
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button 
                        onClick={() => handleOpenEdit(member)}
                        className="btn-secondary" 
                        style={{ padding: '5px 10px', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '4px' }}
                        title="Edit specialist profile"
                      >
                        <Edit size={12} />
                        <span>Edit</span>
                      </button>

                      {!isInactive ? (
                        <button 
                          onClick={() => handleOpenDeactivate(member)}
                          className="btn-secondary" 
                          style={{ padding: '5px 10px', fontSize: '11px', color: '#dc2626', borderColor: '#fecaca', display: 'flex', alignItems: 'center', gap: '4px' }}
                          title="Safely deactivate specialist"
                        >
                          <UserX size={12} />
                          <span>Deactivate</span>
                        </button>
                      ) : (
                        <button
                          onClick={() => {
                            if (onEditTeammate) {
                              onEditTeammate(member.id, { isActive: true, availability: 'available' });
                            }
                          }}
                          className="btn-secondary" 
                          style={{ padding: '5px 10px', fontSize: '11px', color: '#16a34a', borderColor: '#bbf7d0' }}
                          title="Reactivate specialist"
                        >
                          Reactivate
                        </button>
                      )}

                      <button 
                        onClick={() => setReassignModalMember(member)}
                        className="btn-secondary" 
                        style={{ padding: '5px 10px', fontSize: '11px' }}
                        title={`Assign complaints directly to ${member.name}`}
                      >
                        Assign
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* ================= MODAL: ADD NEW TEAM MEMBER ================= */}
      {showAddModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.65)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          backdropFilter: 'blur(3px)'
        }}>
          <div style={{
            backgroundColor: '#ffffff',
            borderRadius: '10px',
            width: '480px',
            maxWidth: '95vw',
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)',
            overflow: 'hidden'
          }}>
            <div style={{
              padding: '16px 20px',
              borderBottom: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: '#f8fafc'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <UserPlus size={18} color="var(--primary)" />
                <h3 style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-main)', margin: 0 }}>
                  Add New Team Member
                </h3>
              </div>
              <button 
                onClick={() => setShowAddModal(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8' }}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveAdd} style={{ padding: '20px' }}>
              {formError && (
                <div style={{ padding: '10px 12px', backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: '6px', color: '#b91c1c', fontSize: '12px', marginBottom: '14px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <AlertCircle size={14} />
                  <span>{formError}</span>
                </div>
              )}

              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-main)', marginBottom: '5px' }}>
                  Full Name <span style={{ color: '#dc2626' }}>*</span>
                </label>
                <input
                  id="input-teammate-name"
                  type="text"
                  required
                  value={addName}
                  onChange={(e) => setAddName(e.target.value)}
                  placeholder="e.g. Priya Sharma"
                  style={{ width: '100%', height: '36px', padding: '0 10px', borderRadius: '6px', border: '1px solid var(--border-subtle)', fontSize: '13px' }}
                />
              </div>

              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-main)', marginBottom: '5px' }}>
                  Corporate Email <span style={{ color: '#dc2626' }}>*</span>
                </label>
                <input
                  id="input-teammate-email"
                  type="email"
                  required
                  value={addEmail}
                  onChange={(e) => setAddEmail(e.target.value)}
                  placeholder="e.g. priya.sharma@opsdesk.internal"
                  style={{ width: '100%', height: '36px', padding: '0 10px', borderRadius: '6px', border: '1px solid var(--border-subtle)', fontSize: '13px' }}
                />
              </div>

              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-main)', marginBottom: '5px' }}>
                  Role / Title
                </label>
                <select
                  id="select-teammate-role"
                  value={addRole}
                  onChange={(e) => setAddRole(e.target.value)}
                  style={{ width: '100%', height: '36px', padding: '0 8px', borderRadius: '6px', border: '1px solid var(--border-subtle)', fontSize: '12px' }}
                >
                  <option value="Support Specialist">Support Specialist</option>
                  <option value="Technical Specialist">Technical Specialist</option>
                  <option value="Support Lead">Support Lead</option>
                  <option value="Operations Lead">Operations Lead</option>
                  <option value="Cloud & Security Specialist">Cloud & Security Specialist</option>
                  <option value="Escalations Specialist">Escalations Specialist</option>
                  <option value="Integration Specialist">Integration Specialist</option>
                  <option value="Billing & Invoicing Lead">Billing & Invoicing Lead</option>
                </select>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '20px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-main)', marginBottom: '5px' }}>
                    Initial Availability
                  </label>
                  <select
                    id="select-teammate-availability"
                    value={addAvailability}
                    onChange={(e) => setAddAvailability(e.target.value as any)}
                    style={{ width: '100%', height: '36px', padding: '0 8px', borderRadius: '6px', border: '1px solid var(--border-subtle)', fontSize: '12px' }}
                  >
                    <option value="available">Available (🟢 Active)</option>
                    <option value="on_break">On Break (🟡)</option>
                    <option value="offline">Offline (⚪)</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-main)', marginBottom: '5px' }}>
                    Designated Backup Teammate
                  </label>
                  <select
                    id="select-teammate-backup"
                    value={addBackupId}
                    onChange={(e) => setAddBackupId(e.target.value)}
                    style={{ width: '100%', height: '36px', padding: '0 8px', borderRadius: '6px', border: '1px solid var(--border-subtle)', fontSize: '12px' }}
                  >
                    <option value="">Choose Backup...</option>
                    {teamMembers.filter(m => m.isActive !== false).map(m => (
                      <option key={m.id} value={m.id}>{m.name} ({m.role})</option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', borderTop: '1px solid var(--border-subtle)', paddingTop: '16px' }}>
                <button
                  id="btn-cancel-teammate"
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="btn-secondary"
                  style={{ height: '36px', fontSize: '12px' }}
                >
                  Cancel
                </button>
                <button
                  id="btn-save-teammate"
                  type="submit"
                  disabled={isSubmitting}
                  className="btn-primary"
                  style={{ height: '36px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <Check size={14} />
                  <span>{isSubmitting ? 'Saving to Database...' : 'Save Teammate'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: EDIT TEAMMATE ================= */}
      {editingMember && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.65)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          backdropFilter: 'blur(3px)'
        }}>
          <div style={{
            backgroundColor: '#ffffff',
            borderRadius: '10px',
            width: '480px',
            maxWidth: '95vw',
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)',
            overflow: 'hidden'
          }}>
            <div style={{
              padding: '16px 20px',
              borderBottom: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: '#f8fafc'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Edit size={18} color="var(--primary)" />
                <h3 style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-main)', margin: 0 }}>
                  Edit Specialist: {editingMember.name}
                </h3>
              </div>
              <button 
                onClick={() => setEditingMember(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8' }}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} style={{ padding: '20px' }}>
              {formError && (
                <div style={{ padding: '10px 12px', backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: '6px', color: '#b91c1c', fontSize: '12px', marginBottom: '14px' }}>
                  {formError}
                </div>
              )}

              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-main)', marginBottom: '5px' }}>
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  style={{ width: '100%', height: '36px', padding: '0 10px', borderRadius: '6px', border: '1px solid var(--border-subtle)', fontSize: '13px' }}
                />
              </div>

              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-main)', marginBottom: '5px' }}>
                  Corporate Email
                </label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  style={{ width: '100%', height: '36px', padding: '0 10px', borderRadius: '6px', border: '1px solid var(--border-subtle)', fontSize: '13px' }}
                />
              </div>

              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-main)', marginBottom: '5px' }}>
                  Role / Title
                </label>
                <input
                  type="text"
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value)}
                  style={{ width: '100%', height: '36px', padding: '0 10px', borderRadius: '6px', border: '1px solid var(--border-subtle)', fontSize: '12px' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '20px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-main)', marginBottom: '5px' }}>
                    Availability
                  </label>
                  <select
                    value={editAvailability}
                    onChange={(e) => setEditAvailability(e.target.value as any)}
                    style={{ width: '100%', height: '36px', padding: '0 8px', borderRadius: '6px', border: '1px solid var(--border-subtle)', fontSize: '12px' }}
                  >
                    <option value="available">Available (🟢)</option>
                    <option value="on_break">On Break (🟡)</option>
                    <option value="offline">Offline (⚪)</option>
                    <option value="on_leave">On Leave (🔴)</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-main)', marginBottom: '5px' }}>
                    Backup Teammate
                  </label>
                  <select
                    value={editBackupId}
                    onChange={(e) => setEditBackupId(e.target.value)}
                    style={{ width: '100%', height: '36px', padding: '0 8px', borderRadius: '6px', border: '1px solid var(--border-subtle)', fontSize: '12px' }}
                  >
                    <option value="">None</option>
                    {teamMembers.filter(m => m.id !== editingMember.id && m.isActive !== false).map(m => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', borderTop: '1px solid var(--border-subtle)', paddingTop: '16px' }}>
                <button
                  type="button"
                  onClick={() => setEditingMember(null)}
                  className="btn-secondary"
                  style={{ height: '36px', fontSize: '12px' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="btn-primary"
                  style={{ height: '36px', fontSize: '12px' }}
                >
                  {isSubmitting ? 'Updating...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: DEACTIVATE TEAMMATE ================= */}
      {deactivatingMember && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.65)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          backdropFilter: 'blur(3px)'
        }}>
          <div style={{
            backgroundColor: '#ffffff',
            borderRadius: '10px',
            width: '460px',
            maxWidth: '95vw',
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)',
            overflow: 'hidden'
          }}>
            <div style={{
              padding: '16px 20px',
              borderBottom: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: '#fef2f2'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <AlertTriangle size={18} color="#dc2626" />
                <h3 style={{ fontSize: '16px', fontWeight: 600, color: '#991b1b', margin: 0 }}>
                  Confirm Teammate Deactivation
                </h3>
              </div>
              <button 
                onClick={() => setDeactivatingMember(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '20px' }}>
              <p style={{ fontSize: '13px', color: 'var(--text-main)', marginBottom: '12px' }}>
                Are you sure you want to deactivate <strong>{deactivatingMember.name}</strong>?
              </p>

              {tickets.filter(t => t.assigneeName === deactivatingMember.name && t.status !== 'resolved' && t.status !== 'closed').length > 0 ? (
                <div style={{
                  padding: '12px 14px',
                  backgroundColor: '#fff7ed',
                  border: '1px solid #fed7aa',
                  borderRadius: '6px',
                  marginBottom: '16px'
                }}>
                  <div style={{ fontSize: '12px', fontWeight: 600, color: '#c2410c', marginBottom: '6px' }}>
                    ⚠️ Active Workload Warning
                  </div>
                  <div style={{ fontSize: '12px', color: '#9a3412', marginBottom: '10px' }}>
                    {deactivatingMember.name} currently holds <strong>{tickets.filter(t => t.assigneeName === deactivatingMember.name && t.status !== 'resolved' && t.status !== 'closed').length} active complaints</strong>. To avoid orphaned tickets, select a teammate to inherit this workload:
                  </div>

                  <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: '#7c2d12', marginBottom: '4px' }}>
                    REASSIGN WORKLOAD TO:
                  </label>
                  <select
                    value={deactivationReassignTo}
                    onChange={(e) => setDeactivationReassignTo(e.target.value)}
                    style={{ width: '100%', height: '34px', padding: '0 8px', borderRadius: '4px', border: '1px solid #fdba74', fontSize: '12px', backgroundColor: '#ffffff' }}
                  >
                    <option value="">Select Replacement Specialist...</option>
                    {teamMembers.filter(m => m.id !== deactivatingMember.id && m.isActive !== false).map(m => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({m.role}) • {m.activeTickets}/8 active
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <p style={{ fontSize: '12px', color: 'var(--text-subtle)', marginBottom: '16px' }}>
                  This specialist has 0 active tickets. They will be marked as inactive and removed from assignment dropdowns while preserving historical audit logs.
                </p>
              )}

              {formError && (
                <div style={{ padding: '8px 12px', backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: '4px', color: '#b91c1c', fontSize: '12px', marginBottom: '12px' }}>
                  {formError}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setDeactivatingMember(null)}
                  className="btn-secondary"
                  style={{ height: '34px', fontSize: '12px' }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleConfirmDeactivate}
                  style={{
                    height: '34px',
                    padding: '0 14px',
                    borderRadius: 'var(--radius-md)',
                    border: 'none',
                    backgroundColor: '#dc2626',
                    color: '#ffffff',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  {isSubmitting ? 'Deactivating...' : 'Confirm Deactivation'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODAL: INDIVIDUAL TICKET REASSIGN FROM TEAM VIEW ================= */}
      {reassignModalMember && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.65)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          backdropFilter: 'blur(3px)'
        }}>
          <div style={{
            backgroundColor: '#ffffff',
            borderRadius: '10px',
            width: '520px',
            maxWidth: '95vw',
            maxHeight: '85vh',
            display: 'flex',
            flexDirection: 'column',
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)',
            overflow: 'hidden'
          }}>
            <div style={{
              padding: '16px 20px',
              borderBottom: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: '#f8fafc'
            }}>
              <div>
                <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-main)', margin: 0 }}>
                  Assign Complaints to {reassignModalMember.name}
                </h3>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                  {reassignModalMember.role} • Current workload: {reassignModalMember.activeTickets} tickets
                </span>
              </div>
              <button 
                onClick={() => setReassignModalMember(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '16px 20px', flex: 1, overflowY: 'auto' }}>
              <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '8px' }}>
                SELECT COMPLAINT TO ASSIGN:
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {tickets.filter(t => t.status !== 'resolved' && t.status !== 'closed').map(t => {
                  const isCurrentAssignee = t.assigneeName === reassignModalMember.name;
                  return (
                    <div 
                      key={t.id}
                      style={{
                        padding: '10px 12px',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: '6px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        backgroundColor: isCurrentAssignee ? '#f0fdf4' : '#ffffff'
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '11px', fontWeight: 700, color: 'var(--primary)' }}>
                            #{t.ticketNumber}
                          </span>
                          <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-main)' }}>
                            {t.subject.slice(0, 40)}...
                          </span>
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-subtle)', marginTop: '2px' }}>
                          Client: {t.client} • Current: <strong>{t.assigneeName}</strong>
                        </div>
                      </div>

                      <button
                        disabled={isCurrentAssignee}
                        onClick={() => {
                          if (onAssignTicket) {
                            onAssignTicket(t.id, reassignModalMember.id);
                            setReassignModalMember(null);
                          }
                        }}
                        className={isCurrentAssignee ? 'btn-secondary' : 'btn-primary'}
                        style={{ fontSize: '11px', padding: '3px 8px', height: '26px' }}
                      >
                        {isCurrentAssignee ? 'Assigned' : 'Assign'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'flex-end', backgroundColor: '#fafafa' }}>
              <button 
                onClick={() => setReassignModalMember(null)}
                className="btn-secondary"
                style={{ fontSize: '12px' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
