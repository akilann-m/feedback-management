import React, { useState, useEffect } from 'react';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { OverviewView } from './components/OverviewView';
import { TicketsView } from './components/TicketsView';
import { InboxView } from './components/InboxView';
import { AuditLogView } from './components/AuditLogView';
import { ClientPortalView } from './components/ClientPortalView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { TeamShiftsView } from './components/TeamShiftsView';
import { TicketDetailModal } from './components/TicketDetailModal';
import { NewTicketModal } from './components/NewTicketModal';
import { 
  INITIAL_TICKETS, 
  INITIAL_EMAILS, 
  INITIAL_TEAM, 
  INITIAL_AUDIT_LOGS 
} from './mockData';
import { Ticket, EmailMessage, TeamMember, AuditLogEntry, Comment, Attachment, Status } from './types';

export const App: React.FC = () => {
  const [currentView, setCurrentView] = useState<string>('overview');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [tickets, setTickets] = useState<Ticket[]>(INITIAL_TICKETS);
  const [emails, setEmails] = useState<EmailMessage[]>(INITIAL_EMAILS);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>(INITIAL_TEAM);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(INITIAL_AUDIT_LOGS);
  
  // Modals & Selection
  const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);
  const [showNewTicketModal, setShowNewTicketModal] = useState(false);

  // User state
  const [userAvailability, setUserAvailability] = useState<'available' | 'on_break' | 'offline'>('available');

  // Floating Toast Notification State
  interface ToastNotification {
    id: number;
    message: string;
    type?: 'success' | 'info' | 'warning';
  }
  const [toast, setToast] = useState<ToastNotification | null>(null);

  const showToast = (message: string, type: 'success' | 'info' | 'warning' = 'success') => {
    setToast({ id: Date.now(), message, type });
  };

  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 3500);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  const mapBackendTicket = (data: any): Ticket => ({
    id: data.id,
    ticketNumber: data.ticket_number,
    ticketToken: data.ticket_token,
    subject: data.subject,
    client: data.client,
    clientContact: data.client_contact,
    priority: data.priority || 'normal',
    status: data.status || 'open',
    assigneeName: data.assignee_name,
    assigneeInitials: data.assignee_initials,
    assigneeRole: data.assignee_role,
    slaMinutesRemaining: data.sla_minutes_remaining ?? 120,
    slaDueLabel: data.sla_due_label ?? '2h left',
    isSlaWarning: data.is_sla_warning,
    isSlaBreached: data.is_sla_breached,
    updatedAt: data.updated_at || 'Just now',
    description: data.description || '',
    category: data.category || 'General',
    comments: (data.comments || []).map((c: any) => ({
      id: c.id,
      authorName: c.author_name,
      authorRole: c.author_role,
      isInternal: c.is_internal,
      content: c.content,
      createdAt: c.created_at,
      isMissingEvidenceRequest: c.is_missing_evidence_request
    })),
    attachments: (data.attachments || []).map((a: any) => ({
      id: a.id,
      name: a.name,
      size: a.size,
      type: a.type,
      url: '#',
      scanVerdict: a.scan_verdict || a.scanVerdict || 'clean'
    })),
    extractedError: data.extracted_error,
    affectedModule: data.affected_module,
    stepsToReproduce: data.steps_to_reproduce,
    expectedBehavior: data.expected_behavior,
    actualBehavior: data.actual_behavior,
    aiConfidenceScore: data.ai_confidence_score,
    humanReviewed: data.human_reviewed,
    notificationRecipients: data.notification_recipients || [],
    handoverNotes: data.handover_notes,
    backupAssigneeName: data.backup_assignee_name
  });

  // Support direct complaint deep links and sync live backend state
  useEffect(() => {
    // 1. Fetch persistent team roster from backend database
    fetch('/api/v1/team')
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if (data && data.data && data.data.length > 0) {
          setTeamMembers(data.data.map((m: any) => ({
            id: m.id,
            name: m.name,
            email: m.email || '',
            initials: m.initials || m.name.substring(0, 2).toUpperCase(),
            role: m.role,
            shift: m.shift || 'Morning Shift (8 AM – 4 PM)',
            availability: m.availability || 'available',
            activeTickets: m.active_tickets ?? 0,
            avgResolutionMinutes: 42,
            backupAssigneeId: m.backup_assignee_id,
            backupAssigneeName: m.backup_assignee_name,
            isActive: m.is_active ?? true
          })));
        }
      })
      .catch(() => {});

    // 1b. Fetch persistent audit logs from backend
    fetch('/api/v1/audit-logs')
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if (data && data.data && data.data.length > 0) {
          setAuditLogs(data.data.map((l: any) => ({
            id: l.id || `aud-${Date.now()}`,
            time: l.time || 'Just now',
            personName: l.person_name || 'Alex Mercer',
            personRole: l.person_role || 'Operations Lead',
            actionTaken: l.action_taken || '',
            itemAffected: l.item_affected || '',
            status: l.status || 'completed'
          })));
        }
      })
      .catch(() => {});

    // 2. Fetch tickets from backend
    fetch('/api/v1/tickets')
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if (data && data.data && data.data.length > 0) {
          setTickets(prev => {
            const existingIds = new Set(prev.map(t => t.id).concat(prev.map(t => t.ticketNumber)));
            const newBackendTickets = data.data
              .filter((d: any) => !existingIds.has(d.id) && !existingIds.has(d.ticket_number))
              .map(mapBackendTicket);
            if (newBackendTickets.length > 0) {
              return [...newBackendTickets, ...prev];
            }
            return prev;
          });
        }
      })
      .catch(() => {});

    // 3. Support direct complaint deep links (e.g. ?ticket=TCK-00142)
    const params = new URLSearchParams(window.location.search);
    const ticketParam = params.get('ticket');
    if (ticketParam) {
      const match = tickets.find(
        t => t.ticketNumber.toLowerCase() === ticketParam.toLowerCase() || t.id.toLowerCase() === ticketParam.toLowerCase()
      );
      if (match) {
        setSelectedTicket(match);
      } else {
        fetch(`/api/v1/tickets/${ticketParam}`)
          .then(res => res.ok ? res.json() : null)
          .then(data => {
            if (data) {
              setSelectedTicket(mapBackendTicket(data));
            }
          })
          .catch(() => {});
      }
    }
  }, []);


  const addAuditLog = (action: string, item: string, status: 'completed' | 'verified' = 'completed') => {
    const newEntry: AuditLogEntry = {
      id: `aud-${Date.now()}`,
      time: 'Just now',
      personName: 'Alex Mercer',
      personRole: 'Operations Lead',
      actionTaken: action,
      itemAffected: item,
      status: status
    };
    setAuditLogs(prev => [newEntry, ...prev]);
  };

  const handleSelectTicket = (ticket: Ticket) => {
    setSelectedTicket(ticket);
  };

  const handleUpdateTicketStatus = (ticketId: string, newStatus: Status) => {
    setTickets(prev => prev.map(t => {
      if (t.id === ticketId) {
        return { ...t, status: newStatus, updatedAt: 'Just now' };
      }
      return t;
    }));
    if (selectedTicket && selectedTicket.id === ticketId) {
      setSelectedTicket(prev => prev ? { ...prev, status: newStatus, updatedAt: 'Just now' } : null);
    }
    const t = tickets.find(x => x.id === ticketId);
    addAuditLog(`Updated ticket status to ${newStatus.replace('_', ' ')} on #${t?.ticketNumber || ticketId}`, `#${t?.ticketNumber || 'Ticket'}`);
    showToast(`Updated ticket #${t?.ticketNumber || ''} status to ${newStatus.replace('_', ' ').toUpperCase()}`);
  };

  const handleAddComment = (ticketId: string, newComment: Comment) => {
    setTickets(prev => prev.map(t => {
      if (t.id === ticketId) {
        return { 
          ...t, 
          comments: [...t.comments, newComment],
          updatedAt: 'Just now'
        };
      }
      return t;
    }));
    if (selectedTicket && selectedTicket.id === ticketId) {
      setSelectedTicket(prev => prev ? { 
        ...prev, 
        comments: [...prev.comments, newComment],
        updatedAt: 'Just now'
      } : null);
    }
    const t = tickets.find(x => x.id === ticketId);
    addAuditLog(
      newComment.isInternal ? `Added internal engineering note on #${t?.ticketNumber}` : `Sent public customer response on #${t?.ticketNumber}`, 
      `#${t?.ticketNumber}`
    );
    showToast(newComment.isInternal ? 'Internal engineering note saved' : 'Customer response dispatched');
  };

  const handleAddAttachment = (ticketId: string, attachment: Attachment) => {
    setTickets(prev => prev.map(t => {
      if (t.id === ticketId) {
        return { 
          ...t, 
          attachments: [...t.attachments, attachment],
          updatedAt: 'Just now'
        };
      }
      return t;
    }));
    if (selectedTicket && selectedTicket.id === ticketId) {
      setSelectedTicket(prev => prev ? { 
        ...prev, 
        attachments: [...prev.attachments, attachment],
        updatedAt: 'Just now'
      } : null);
    }
    const t = tickets.find(x => x.id === ticketId);
    addAuditLog(`Uploaded evidence "${attachment.name}" to ticket #${t?.ticketNumber || ticketId}`, `#${t?.ticketNumber || 'Ticket'}`);
  };

  const handleReviewTriage = (ticketId: string, overrides: any) => {
    setTickets(prev => prev.map(t => {
      if (t.id === ticketId) {
        return {
          ...t,
          humanReviewed: true,
          category: overrides.category || t.category,
          priority: overrides.priority || t.priority,
          affectedModule: overrides.affected_module || t.affectedModule,
          updatedAt: 'Just now'
        };
      }
      return t;
    }));
    if (selectedTicket && selectedTicket.id === ticketId) {
      setSelectedTicket(prev => prev ? {
        ...prev,
        humanReviewed: true,
        category: overrides.category || prev.category,
        priority: overrides.priority || prev.priority,
        affectedModule: overrides.affected_module || prev.affectedModule,
        updatedAt: 'Just now'
      } : null);
    }
    const target = tickets.find(t => t.id === ticketId);
    addAuditLog(`Human verified AI triage on #${target?.ticketNumber || ticketId}`, `#${target?.ticketNumber || 'Ticket'}`);
  };

  const handleCreateTicket = (ticketData: Partial<Ticket>, syncEmail: boolean = true) => {
    const ticketNum = ticketData.ticketNumber || `TCK-${Math.floor(10000 + Math.random() * 90000)}`;
    const fullTicket: Ticket = {
      id: `tck-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      ticketNumber: ticketNum,
      subject: ticketData.subject || 'New Support Incident',
      client: ticketData.client || 'Apex Global',
      clientContact: ticketData.clientContact || 'Sarah Jenkins',
      priority: ticketData.priority || 'medium',
      status: ticketData.status || 'open',
      assigneeName: ticketData.assigneeName || 'Dharshan',
      assigneeInitials: ticketData.assigneeInitials || 'DH',
      assigneeRole: ticketData.assigneeRole || 'Support Lead',
      slaMinutesRemaining: ticketData.slaMinutesRemaining || 1440,
      slaDueLabel: ticketData.slaDueLabel || 'Standard',
      updatedAt: 'Just now',
      category: ticketData.category || 'General',
      description: ticketData.description || '',
      comments: ticketData.comments || [],
      attachments: ticketData.attachments || []
    };

    setTickets(prev => [fullTicket, ...prev]);
    addAuditLog(`Created new support ticket #${fullTicket.ticketNumber} from incident report`, `#${fullTicket.ticketNumber}`);

    if (syncEmail) {
      const newEmail: EmailMessage = {
        id: `em-inbound-${fullTicket.ticketNumber.toLowerCase()}-${Date.now()}`,
        messageId: `<inbound.${fullTicket.ticketNumber.toLowerCase()}@client.apexglobal.com>`,
        fromName: fullTicket.clientContact || 'Sarah Jenkins',
        fromEmail: `${(fullTicket.clientContact || 'sarah.jenkins').toLowerCase().replace(/\s+/g, '.')}@apexglobal.com`,
        toEmail: 'support-desk@opsdesk.internal',
        subject: fullTicket.subject,
        snippet: fullTicket.description.slice(0, 110) + (fullTicket.description.length > 110 ? '...' : ''),
        body: `Client Portal Incident Registration:\n\nClient: ${fullTicket.client}\nContact: ${fullTicket.clientContact}\nPriority: ${fullTicket.priority.toUpperCase()}\nCategory: ${fullTicket.category}\n\nDescription:\n${fullTicket.description}`,
        receivedAt: 'Just now',
        isUnread: true,
        hasAttachments: (fullTicket.attachments && fullTicket.attachments.length > 0) || false,
        isDkimVerified: true,
        relatedTicketNumber: fullTicket.ticketNumber,
        attachments: fullTicket.attachments || []
      };
      setEmails(prev => [newEmail, ...prev]);
    }

    // Persist to backend database
    fetch('/api/v1/tickets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subject: fullTicket.subject,
        client: fullTicket.client,
        client_contact: fullTicket.clientContact,
        priority: fullTicket.priority,
        category: fullTicket.category,
        description: fullTicket.description,
        ticket_number: fullTicket.ticketNumber,
        status: fullTicket.status,
        assignee_name: fullTicket.assigneeName,
        attachments: fullTicket.attachments
      })
    }).catch(err => {
      console.warn('Backend ticket creation sync failed (will rely on local state):', err);
    });

    return fullTicket;
  };

  const handleCreateTicketFromEmail = (email: EmailMessage) => {
    const newNum = `TCK-${Math.floor(10000 + Math.random() * 90000)}`;
    const newTicket: Ticket = {
      id: `tck-${Date.now()}`,
      ticketNumber: newNum,
      subject: email.subject,
      client: email.fromName.includes('Sarah') ? 'Apex Global' : 'Enterprise Client',
      clientContact: email.fromName,
      priority: 'high',
      status: 'assigned',
      assigneeName: 'Dharshan',
      assigneeInitials: 'DH',
      assigneeRole: 'Support Lead',
      slaMinutesRemaining: 60,
      slaDueLabel: '1h left',
      updatedAt: 'Just now',
      category: 'Inbound Email',
      description: email.body,
      comments: [
        {
          id: `c-init-${Date.now()}`,
          authorName: email.fromName,
          authorRole: 'client',
          isInternal: false,
          content: email.body,
          createdAt: email.receivedAt
        }
      ],
      attachments: email.attachments
    };

    setTickets(prev => [newTicket, ...prev]);
    setEmails(prev => prev.map(e => e.id === email.id ? { ...e, relatedTicketNumber: newNum, isUnread: false } : e));
    addAuditLog(`Converted client email "${email.subject}" into ticket #${newNum}`, `#${newNum}`);
    setSelectedTicket(newTicket);
  };

  const handleTakeTicket = (ticketId: string) => {
    setTickets(prev => prev.map(t => {
      if (t.id === ticketId || t.ticketNumber === ticketId) {
        return {
          ...t,
          assigneeName: 'Alex Mercer',
          assigneeInitials: 'AM',
          assigneeRole: 'Operations Lead',
          status: 'in_progress',
          updatedAt: 'Just now'
        };
      }
      return t;
    }));
    if (selectedTicket && (selectedTicket.id === ticketId || selectedTicket.ticketNumber === ticketId)) {
      setSelectedTicket(prev => prev ? {
        ...prev,
        assigneeName: 'Alex Mercer',
        assigneeInitials: 'AM',
        assigneeRole: 'Operations Lead',
        status: 'in_progress',
        updatedAt: 'Just now'
      } : null);
    }
    const target = tickets.find(t => t.id === ticketId || t.ticketNumber === ticketId);
    addAuditLog(`Self-assigned ticket #${target?.ticketNumber || ticketId} to Alex Mercer`, `#${target?.ticketNumber || 'Ticket'}`);
  };

  const handleAssignTicket = (ticketId: string, toMemberId: string) => {
    const targetMember = teamMembers.find(m => m.id === toMemberId);
    if (!targetMember) return;

    const previousTicket = tickets.find(t => t.id === ticketId || t.ticketNumber === ticketId);
    const previousAssigneeName = previousTicket?.assigneeName;

    setTickets(prev => prev.map(t => {
      if (t.id === ticketId || t.ticketNumber === ticketId) {
        return {
          ...t,
          assigneeName: targetMember.name,
          assigneeInitials: targetMember.initials,
          assigneeRole: targetMember.role,
          status: t.status === 'open' ? 'assigned' : t.status,
          updatedAt: 'Just now'
        };
      }
      return t;
    }));

    if (selectedTicket && (selectedTicket.id === ticketId || selectedTicket.ticketNumber === ticketId)) {
      setSelectedTicket(prev => prev ? {
        ...prev,
        assigneeName: targetMember.name,
        assigneeInitials: targetMember.initials,
        assigneeRole: targetMember.role,
        status: prev.status === 'open' ? 'assigned' : prev.status,
        updatedAt: 'Just now'
      } : null);
    }

    // Update active workload count for team members
    setTeamMembers(prev => prev.map(m => {
      if (m.id === toMemberId) {
        return { ...m, activeTickets: m.activeTickets + 1 };
      }
      if (previousAssigneeName && m.name === previousAssigneeName && m.activeTickets > 0) {
        return { ...m, activeTickets: m.activeTickets - 1 };
      }
      return m;
    }));

    addAuditLog(
      `Assigned ticket #${previousTicket?.ticketNumber || ticketId} to ${targetMember.name} (${targetMember.role})`,
      `#${previousTicket?.ticketNumber || 'Ticket'}`
    );

    // Sync assignment to backend to trigger teammate email notifications
    fetch(`/api/v1/tickets/${ticketId}/assign`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        member_id: toMemberId,
        member_name: targetMember.name,
        member_role: targetMember.role
      })
    }).catch(err => console.warn('Backend notification dispatch error:', err));

    showToast(`✓ #${previousTicket?.ticketNumber || ticketId} assigned to ${targetMember.name}`);
  };

  const handleBulkAssignTickets = async (ticketIds: string[], memberId: string, handoverNotes?: string): Promise<boolean> => {
    const targetMember = teamMembers.find(m => m.id === memberId);
    if (!targetMember) return false;

    try {
      const res = await fetch('/api/v1/tickets/bulk-assign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticket_ids: ticketIds,
          member_id: memberId,
          handover_notes: handoverNotes
        })
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        showToast(`Bulk assignment failed: ${errorData.detail || 'Server error'}`, 'warning');
        return false;
      }

      // Update state for all assigned tickets
      setTickets(prev => prev.map(t => {
        if (ticketIds.includes(t.id) || ticketIds.includes(t.ticketNumber)) {
          return {
            ...t,
            assigneeName: targetMember.name,
            assigneeInitials: targetMember.initials,
            assigneeRole: targetMember.role,
            status: t.status === 'open' ? 'assigned' : t.status,
            handoverNotes: handoverNotes || t.handoverNotes,
            updatedAt: 'Just now'
          };
        }
        return t;
      }));

      // Update selectedTicket if it was in the bulk selection
      if (selectedTicket && (ticketIds.includes(selectedTicket.id) || ticketIds.includes(selectedTicket.ticketNumber))) {
        setSelectedTicket(prev => prev ? {
          ...prev,
          assigneeName: targetMember.name,
          assigneeInitials: targetMember.initials,
          assigneeRole: targetMember.role,
          status: prev.status === 'open' ? 'assigned' : prev.status,
          handoverNotes: handoverNotes || prev.handoverNotes,
          updatedAt: 'Just now'
        } : null);
      }

      // Recalculate team members active tickets
      setTeamMembers(prev => prev.map(m => {
        if (m.id === memberId) {
          return { ...m, activeTickets: m.activeTickets + ticketIds.length };
        }
        const ticketsPreviouslyWithM = tickets.filter(
          t => (ticketIds.includes(t.id) || ticketIds.includes(t.ticketNumber)) && t.assigneeName === m.name
        ).length;
        if (ticketsPreviouslyWithM > 0) {
          return { ...m, activeTickets: Math.max(0, m.activeTickets - ticketsPreviouslyWithM) };
        }
        return m;
      }));

      addAuditLog(
        `Bulk assigned ${ticketIds.length} complaints to ${targetMember.name} (${targetMember.role})`,
        `${ticketIds.length} Complaints`
      );
      showToast(`✓ Assigned ${ticketIds.length} complaints to ${targetMember.name}`);
      return true;
    } catch (err) {
      console.error('Bulk assignment error:', err);
      showToast('Network error during bulk assignment', 'warning');
      return false;
    }
  };

  const handleAddTeammate = async (teammate: Partial<TeamMember>): Promise<boolean> => {
    try {
      const res = await fetch('/api/v1/team', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: teammate.name,
          email: teammate.email,
          role: teammate.role,
          shift: teammate.shift,
          backup_assignee_id: teammate.backupAssigneeId,
          availability: teammate.availability || 'available'
        })
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        showToast(errorData.detail || 'Failed to create teammate', 'warning');
        return false;
      }

      const result = await res.json();
      const created = result.data;
      const newMember: TeamMember = {
        id: created.id,
        name: created.name,
        email: created.email,
        initials: created.initials,
        role: created.role,
        shift: created.shift,
        availability: created.availability || 'available',
        activeTickets: created.active_tickets ?? 0,
        avgResolutionMinutes: 40,
        backupAssigneeId: created.backup_assignee_id,
        backupAssigneeName: created.backup_assignee_name,
        isActive: created.is_active ?? true
      };

      setTeamMembers(prev => [...prev, newMember]);
      addAuditLog(`Added teammate ${newMember.name} (${newMember.role})`, 'Team Roster');
      showToast(`✓ Added ${newMember.name} to team roster`);
      return true;
    } catch (err) {
      console.error('Add teammate error:', err);
      showToast('Network error adding teammate', 'warning');
      return false;
    }
  };

  const handleEditTeammate = async (memberId: string, updates: Partial<TeamMember>): Promise<boolean> => {
    try {
      const res = await fetch(`/api/v1/team/${memberId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: updates.name,
          email: updates.email,
          role: updates.role,
          shift: updates.shift,
          backup_assignee_id: updates.backupAssigneeId,
          availability: updates.availability
        })
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        showToast(errorData.detail || 'Failed to update teammate', 'warning');
        return false;
      }

      const result = await res.json();
      const updated = result.data;

      setTeamMembers(prev => prev.map(m => {
        if (m.id === memberId) {
          return {
            ...m,
            name: updated.name ?? m.name,
            email: updated.email ?? m.email,
            initials: updated.initials ?? m.initials,
            role: updated.role ?? m.role,
            shift: updated.shift ?? m.shift,
            backupAssigneeId: updated.backup_assignee_id,
            backupAssigneeName: updated.backup_assignee_name,
            availability: updated.availability ?? m.availability,
            isActive: updated.is_active ?? m.isActive
          };
        }
        return m;
      }));

      addAuditLog(`Updated profile and shift settings for ${updated.name || memberId}`, 'Team Roster');
      showToast(`✓ Updated ${updated.name || 'teammate'}`);
      return true;
    } catch (err) {
      console.error('Edit teammate error:', err);
      showToast('Network error updating teammate', 'warning');
      return false;
    }
  };

  const handleDeactivateTeammate = async (memberId: string, reassignToMemberId?: string): Promise<boolean> => {
    try {
      const res = await fetch(`/api/v1/team/${memberId}/deactivate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reassign_to_member_id: reassignToMemberId || null
        })
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        showToast(errorData.detail || 'Failed to deactivate teammate', 'warning');
        return false;
      }

      const targetDeactivated = teamMembers.find(m => m.id === memberId);
      const replacementMember = reassignToMemberId ? teamMembers.find(m => m.id === reassignToMemberId) : null;

      // Update tickets if reassigned
      if (replacementMember && targetDeactivated) {
        setTickets(prev => prev.map(t => {
          if (t.assigneeName === targetDeactivated.name) {
            return {
              ...t,
              assigneeName: replacementMember.name,
              assigneeInitials: replacementMember.initials,
              assigneeRole: replacementMember.role,
              updatedAt: 'Just now'
            };
          }
          return t;
        }));
      }

      // Update team member status
      setTeamMembers(prev => prev.map(m => {
        if (m.id === memberId) {
          return { ...m, isActive: false, activeTickets: 0, availability: 'offline' };
        }
        if (replacementMember && m.id === reassignToMemberId && targetDeactivated) {
          return { ...m, activeTickets: m.activeTickets + targetDeactivated.activeTickets };
        }
        return m;
      }));

      addAuditLog(
        `Deactivated specialist ${targetDeactivated?.name || memberId}${replacementMember ? ` (Reassigned active workload to ${replacementMember.name})` : ''}`,
        'Team Roster'
      );
      showToast(`✓ Deactivated ${targetDeactivated?.name || 'specialist'}`);
      return true;
    } catch (err) {
      console.error('Deactivate teammate error:', err);
      showToast('Network error deactivating teammate', 'warning');
      return false;
    }
  };

  const handleToggleAvailability = () => {
    const next: 'available' | 'on_break' | 'offline' = 
      userAvailability === 'available' ? 'on_break' : userAvailability === 'on_break' ? 'offline' : 'available';
    setUserAvailability(next);
    addAuditLog(`Updated personal availability to ${next}`, 'Shift Roster');
    showToast(`Personal shift availability: ${next.replace('_', ' ').toUpperCase()}`, 'info');
  };

  const handleBatchSubmitted = (newTickets: Partial<Ticket>[]) => {
    const createdTickets: Ticket[] = [];
    const newEmails: EmailMessage[] = [];

    newTickets.forEach((ticketData, idx) => {
      const ticketNum = ticketData.ticketNumber || `TCK-${Math.floor(10000 + Math.random() * 90000)}`;
      const fullTicket: Ticket = {
        id: `tck-${Date.now()}-${idx}-${Math.floor(Math.random() * 1000)}`,
        ticketNumber: ticketNum,
        subject: ticketData.subject || 'Client Reported Incident',
        client: ticketData.client || 'Apex Global',
        clientContact: ticketData.clientContact || 'Sarah Jenkins',
        priority: ticketData.priority || 'medium',
        status: ticketData.status || 'open',
        assigneeName: ticketData.assigneeName || 'Unassigned',
        assigneeInitials: ticketData.assigneeInitials || '--',
        assigneeRole: ticketData.assigneeRole || 'Queue',
        slaMinutesRemaining: ticketData.slaMinutesRemaining || 1440,
        slaDueLabel: ticketData.slaDueLabel || 'Standard',
        updatedAt: 'Just now',
        category: ticketData.category || 'General',
        description: ticketData.description || '',
        comments: ticketData.comments || [],
        attachments: ticketData.attachments || []
      };
      createdTickets.push(fullTicket);

      const newEmail: EmailMessage = {
        id: `em-inbound-${fullTicket.ticketNumber.toLowerCase()}-${Date.now()}-${idx}`,
        messageId: `<inbound.${fullTicket.ticketNumber.toLowerCase()}@client.apexglobal.com>`,
        fromName: fullTicket.clientContact || 'Sarah Jenkins',
        fromEmail: `${(fullTicket.clientContact || 'sarah.jenkins').toLowerCase().replace(/\s+/g, '.')}@apexglobal.com`,
        toEmail: 'support-desk@opsdesk.internal',
        subject: fullTicket.subject,
        snippet: fullTicket.description.slice(0, 110) + (fullTicket.description.length > 110 ? '...' : ''),
        body: `Client Portal Incident Registration:\n\nClient: ${fullTicket.client}\nContact: ${fullTicket.clientContact}\nPriority: ${fullTicket.priority.toUpperCase()}\nCategory: ${fullTicket.category}\n\nDescription:\n${fullTicket.description}`,
        receivedAt: 'Just now',
        isUnread: true,
        hasAttachments: (fullTicket.attachments && fullTicket.attachments.length > 0) || false,
        isDkimVerified: true,
        relatedTicketNumber: fullTicket.ticketNumber,
        attachments: fullTicket.attachments || []
      };
      newEmails.push(newEmail);

      addAuditLog(`Created ticket #${fullTicket.ticketNumber} from client portal submission`, `#${fullTicket.ticketNumber}`);

      // Async backend sync
      fetch('/api/v1/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: fullTicket.subject,
          client: fullTicket.client,
          client_contact: fullTicket.clientContact,
          priority: fullTicket.priority,
          category: fullTicket.category,
          description: fullTicket.description,
          ticket_number: fullTicket.ticketNumber,
          status: fullTicket.status,
          assignee_name: fullTicket.assigneeName,
          attachments: fullTicket.attachments
        })
      }).catch(err => console.warn('Backend ticket sync error:', err));
    });

    setTickets(prev => [...createdTickets, ...prev]);
    setEmails(prev => [...newEmails, ...prev]);

    if (createdTickets.length === 1) {
      showToast(`✓ Registered ticket #${createdTickets[0].ticketNumber} & new message in Inbox`);
    } else {
      showToast(`✓ Registered ${createdTickets.length} tickets & synced to Inbox`);
    }

    setCurrentView('tickets');
  };

  const unreadEmailsCount = emails.filter(e => e.isUnread).length;
  const openTicketsCount = tickets.filter(t => t.status !== 'resolved' && t.status !== 'closed').length;

  return (
    <div className="app-container">
      {/* Pinned Dark Navy Sidebar */}
      <Sidebar 
        currentView={currentView}
        onNavigate={(view) => setCurrentView(view)}
        openTicketCount={openTicketsCount}
        unreadEmailCount={unreadEmailsCount}
        userAvailability={userAvailability}
        onToggleAvailability={handleToggleAvailability}
      />

      {/* Main Content Area */}
      <div className="main-wrapper">
        <TopBar 
          onOpenNewTicket={() => setShowNewTicketModal(true)}
          onSearch={(q) => {
            setSearchQuery(q);
            if (q.trim()) {
              setCurrentView('tickets');
            }
          }}
          unreadCount={unreadEmailsCount}
        />

        <main style={{ flex: 1 }}>
          {currentView === 'overview' && (
            <OverviewView 
              tickets={tickets}
              teamMembers={teamMembers}
              onSelectTicket={handleSelectTicket}
              onViewAllTickets={() => setCurrentView('tickets')}
              onTakeTicket={handleTakeTicket}
            />
          )}

          {currentView === 'inbox' && (
            <InboxView 
              emails={emails}
              tickets={tickets}
              onOpenTicketByNumber={(num) => {
                const found = tickets.find(t => t.ticketNumber === num);
                if (found) setSelectedTicket(found);
              }}
              onCreateTicketFromEmail={handleCreateTicketFromEmail}
              onMarkEmailAsRead={(emailId) => {
                setEmails(prev => prev.map(e => e.id === emailId ? { ...e, isUnread: false } : e));
              }}
            />
          )}

          {currentView === 'tickets' && (
            <TicketsView 
              tickets={tickets}
              searchQuery={searchQuery}
              onSearchQueryChange={setSearchQuery}
              onSelectTicket={handleSelectTicket}
              onOpenNewTicket={() => setShowNewTicketModal(true)}
              teamMembers={teamMembers}
              onAssignTicket={handleAssignTicket}
              onBulkAssignTickets={handleBulkAssignTickets}
            />
          )}

          {(currentView === 'team' || currentView === 'shifts') && (
            <TeamShiftsView 
              teamMembers={teamMembers}
              tickets={tickets}
              onExecuteHandover={(toMemberId, notes) => {
                const target = teamMembers.find(m => m.id === toMemberId);
                addAuditLog(`Executed shift handover to ${target?.name || toMemberId}`, 'Shift Roster');
                showToast(`Shift handover dispatched to ${target?.name || 'teammate'}`);
              }}
              onAssignTicket={handleAssignTicket}
              onToggleUserAvailability={handleToggleAvailability}
              userAvailability={userAvailability}
              onAddTeammate={handleAddTeammate}
              onEditTeammate={handleEditTeammate}
              onDeactivateTeammate={handleDeactivateTeammate}
            />
          )}

          {currentView === 'audit' && (
            <AuditLogView logs={auditLogs} />
          )}

          {currentView === 'reports' && (
            <ReportsView />
          )}

          {currentView === 'settings' && (
            <SettingsView />
          )}

          {currentView === 'portal' && (
            <ClientPortalView onBatchSubmitted={handleBatchSubmitted} />
          )}
        </main>
      </div>

      {/* Deep Ticket Detail Modal */}
      {selectedTicket && (
        <TicketDetailModal 
          ticket={selectedTicket}
          teamMembers={teamMembers}
          onClose={() => setSelectedTicket(null)}
          onUpdateStatus={handleUpdateTicketStatus}
          onAssignTicket={handleAssignTicket}
          onAddComment={handleAddComment}
          onAddAttachment={handleAddAttachment}
          onReviewTriage={handleReviewTriage}
        />
      )}

      {/* New Ticket Modal */}
      {showNewTicketModal && (
        <NewTicketModal 
          onClose={() => setShowNewTicketModal(false)}
          teamMembers={teamMembers}
          onCreateTicket={handleCreateTicket}
        />
      )}

      {/* Floating Toast Notification Container */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: 'fixed',
            bottom: '24px',
            right: '24px',
            zIndex: 9999,
            backgroundColor: '#0f172a',
            color: '#ffffff',
            padding: '12px 18px',
            borderRadius: '8px',
            boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.3), 0 8px 10px -6px rgba(0, 0, 0, 0.2)',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            fontSize: '13px',
            fontWeight: 500,
            border: '1px solid rgba(255, 255, 255, 0.12)'
          }}
        >
          <span style={{ color: toast.type === 'warning' ? '#f59e0b' : '#10b981', fontWeight: 700, fontSize: '14px' }}>
            {toast.type === 'warning' ? '⚠️' : '✓'}
          </span>
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
};

export default App;
