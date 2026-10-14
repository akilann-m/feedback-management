import React, { useState } from 'react';
import {
  Search,
  Download,
  Plus,
  RotateCw,
  Clock,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  HelpCircle,
  Users,
  Check,
  X
} from 'lucide-react';
import { Ticket, Priority, Status, TeamMember } from '../types';

interface TicketsViewProps {
  tickets: Ticket[];
  searchQuery?: string;
  onSearchQueryChange?: (query: string) => void;
  onSelectTicket: (ticket: Ticket) => void;
  onOpenNewTicket: () => void;
  teamMembers?: TeamMember[];
  onAssignTicket?: (ticketId: string, memberId: string) => void;
  onBulkAssignTickets?: (ticketIds: string[], memberId: string, handoverNotes?: string) => Promise<boolean>;
}

export const TicketsView: React.FC<TicketsViewProps> = ({
  tickets,
  searchQuery: externalSearchQuery,
  onSearchQueryChange,
  onSelectTicket,
  onOpenNewTicket,
  teamMembers = [],
  onAssignTicket,
  onBulkAssignTickets
}) => {
  const [activeTab, setActiveTab] = useState<'all' | 'me' | 'unassigned' | 'critical' | 'pending' | 'resolved'>('all');
  const [internalSearchQuery, setInternalSearchQuery] = useState('');
  const [quickAssignTicketId, setQuickAssignTicketId] = useState<string | null>(null);

  // Bulk Assignment State
  const [selectedTicketIds, setSelectedTicketIds] = useState<string[]>([]);
  const [bulkTargetMemberId, setBulkTargetMemberId] = useState<string>('');
  const [bulkHandoverNotes, setBulkHandoverNotes] = useState<string>('');
  const [showBulkConfirmModal, setShowBulkConfirmModal] = useState<boolean>(false);
  const [isBulkAssigning, setIsBulkAssigning] = useState<boolean>(false);

  // Close quick-assign popover on outside click or Escape
  React.useEffect(() => {
    const handleGlobalClick = () => setQuickAssignTicketId(null);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setQuickAssignTicketId(null);
    };
    window.addEventListener('click', handleGlobalClick);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('click', handleGlobalClick);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const searchQuery = externalSearchQuery !== undefined ? externalSearchQuery : internalSearchQuery;
  const setSearchQuery = (val: string) => {
    setInternalSearchQuery(val);
    if (onSearchQueryChange) onSearchQueryChange(val);
  };
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [clientFilter, setClientFilter] = useState<string>('all');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [showOnCallModal, setShowOnCallModal] = useState<boolean>(false);
  const [chatToast, setChatToast] = useState<string>('');

  const handleToggleSelectTicket = (id: string) => {
    setSelectedTicketIds(prev => 
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAll = (visibleTickets: Ticket[]) => {
    const visibleIds = visibleTickets.map(t => t.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every(id => selectedTicketIds.includes(id));
    if (allSelected) {
      setSelectedTicketIds(prev => prev.filter(id => !visibleIds.includes(id)));
    } else {
      setSelectedTicketIds(prev => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const handleExecuteBulkAssign = async () => {
    if (!bulkTargetMemberId || selectedTicketIds.length === 0) return;
    setIsBulkAssigning(true);
    try {
      if (onBulkAssignTickets) {
        const success = await onBulkAssignTickets(selectedTicketIds, bulkTargetMemberId, bulkHandoverNotes);
        if (success) {
          setSelectedTicketIds([]);
          setBulkTargetMemberId('');
          setBulkHandoverNotes('');
          setShowBulkConfirmModal(false);
        }
      }
    } finally {
      setIsBulkAssigning(false);
    }
  };

  // Filtered tickets
  const filteredTickets = tickets.filter(ticket => {
    // Tab filter
    if (activeTab === 'me' && ticket.assigneeName !== 'Dharshan') return false;
    if (activeTab === 'unassigned' && ticket.assigneeName && ticket.assigneeName !== 'Unassigned') return false;
    if (activeTab === 'critical' && ticket.priority !== 'critical' && ticket.priority !== 'urgent') return false;
    if (activeTab === 'pending' && ticket.status !== 'pending_client') return false;
    if (activeTab === 'resolved' && ticket.status !== 'resolved' && ticket.status !== 'closed') return false;
    if (activeTab === 'all' && (ticket.status === 'resolved' || ticket.status === 'closed')) return false;

    // Search filter
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const matchNumber = ticket.ticketNumber.toLowerCase().includes(q);
      const matchSubject = ticket.subject.toLowerCase().includes(q);
      const matchClient = ticket.client.toLowerCase().includes(q);
      if (!matchNumber && !matchSubject && !matchClient) return false;
    }

    // Priority filter
    if (priorityFilter !== 'all') {
      if (priorityFilter === 'critical' && ticket.priority !== 'critical' && ticket.priority !== 'urgent') return false;
      if (priorityFilter === 'high' && ticket.priority !== 'high') return false;
      if (priorityFilter === 'medium' && ticket.priority !== 'medium' && ticket.priority !== 'normal') return false;
      if (priorityFilter === 'low' && ticket.priority !== 'low') return false;
    }
    // Client filter
    if (clientFilter !== 'all' && ticket.client !== clientFilter) return false;
    // Assignee filter
    if (assigneeFilter !== 'all' && ticket.assigneeName !== assigneeFilter) return false;

    return true;
  });

  const getPriorityBadge = (p: Priority) => {
    switch (p) {
      case 'critical':
      case 'urgent':
        return (
          <span className="badge badge-critical">
            <span className="badge-dot" />
            <span>Critical</span>
          </span>
        );
      case 'high':
        return (
          <span className="badge badge-high">
            <span className="badge-dot" />
            <span>High</span>
          </span>
        );
      case 'medium':
      case 'normal':
        return (
          <span className="badge badge-medium">
            <span className="badge-dot" />
            <span>Medium</span>
          </span>
        );
      case 'low':
      default:
        return (
          <span className="badge badge-low">
            <span className="badge-dot" />
            <span>Low</span>
          </span>
        );
    }
  };

  const getStatusBadge = (s: Status) => {
    switch (s) {
      case 'in_progress':
        return (
          <span className="badge badge-progress">
            <span className="badge-dot" />
            <span>In Progress</span>
          </span>
        );
      case 'assigned':
        return (
          <span className="badge badge-normal">
            <span className="badge-dot" />
            <span>Assigned</span>
          </span>
        );
      case 'pending_client':
        return (
          <span className="badge badge-normal">
            <span className="badge-dot" style={{ backgroundColor: '#f97316' }} />
            <span>Pending Client</span>
          </span>
        );
      case 'resolved':
      case 'closed':
        return (
          <span className="badge badge-resolved">
            <span className="badge-dot" />
            <span>Resolved</span>
          </span>
        );
      default:
        return (
          <span className="badge badge-normal">
            <span className="badge-dot" />
            <span>Open</span>
          </span>
        );
    }
  };

  const clients = Array.from(new Set(tickets.map(t => t.client)));
  const assignees = Array.from(new Set(tickets.map(t => t.assigneeName).filter(a => a !== 'Unassigned')));

  const exportCSV = () => {
    const csvContent = "data:text/csv;charset=utf-8,"
      + ["Ticket ID,Client,Subject,Priority,Status,Assignee,Updated"].join(",") + "\n"
      + filteredTickets.map(t => `"${t.ticketNumber}","${t.client}","${t.subject}","${t.priority}","${t.status}","${t.assigneeName}","${t.updatedAt || 'Recently'}"`).join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `opsdesk_tickets_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const pageSize = 6;
  const totalPages = Math.max(1, Math.ceil(filteredTickets.length / pageSize));
  const paginatedTickets = filteredTickets.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div className="page-canvas">
      {/* Title & Actions */}
      <div style={{ marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 style={{ fontSize: '26px', fontWeight: 600, letterSpacing: '-0.025em', color: 'var(--text-main)', marginBottom: '4px' }}>
            Tickets
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
            All customer requests and support issues
          </p>
        </div>

        <div style={{ display: 'flex', gap: '10px' }}>
          <button 
            onClick={() => {
              setChatToast('Queue refreshed: All live ticket states synchronized.');
              setTimeout(() => setChatToast(''), 3000);
            }} 
            className="btn-secondary" 
            style={{ fontSize: '12px' }}
            title="Refresh tickets queue"
          >
            <RotateCw size={14} />
            <span>Refresh</span>
          </button>
          <button onClick={exportCSV} className="btn-secondary" style={{ fontSize: '12px' }}>
            <Download size={14} />
            <span>Export CSV</span>
          </button>
          <button onClick={onOpenNewTicket} className="btn-primary" style={{ fontSize: '12px' }}>
            <Plus size={14} />
            <span>New Ticket</span>
          </button>
        </div>
      </div>

      {chatToast && (
        <div style={{ padding: '10px 16px', backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 'var(--radius-md)', color: '#1d4ed8', fontSize: '13px', fontWeight: 500, marginBottom: '16px' }}>
          ✔ {chatToast}
        </div>
      )}

      {/* Filter Row: Search & Dropdowns */}
      <div className="ops-card" style={{ padding: '14px 18px', marginBottom: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          {/* Search Input */}
          <div style={{ flex: 1, minWidth: '280px', position: 'relative' }}>
            <Search size={14} color="#94a3b8" style={{ position: 'absolute', left: '10px', top: '10px' }} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tickets by title, client, or ID..."
              style={{
                width: '100%',
                height: '34px',
                paddingLeft: '32px',
                paddingRight: '36px',
                backgroundColor: '#f8fafc',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-md)',
                fontSize: '13px',
                color: 'var(--text-main)',
                outline: 'none'
              }}
            />
            <span style={{ position: 'absolute', right: '8px', top: '8px', fontSize: '10px', color: '#94a3b8', backgroundColor: '#e2e8f0', padding: '1px 4px', borderRadius: '3px' }}>
              ⌘F
            </span>
          </div>

          {/* Priority Dropdown */}
          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            style={{
              height: '34px',
              padding: '0 10px',
              backgroundColor: '#ffffff',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-md)',
              fontSize: '12px',
              color: 'var(--text-main)',
              outline: 'none'
            }}
          >
            <option value="all">Priority: All</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>

          {/* Client Dropdown */}
          <select
            value={clientFilter}
            onChange={(e) => setClientFilter(e.target.value)}
            style={{
              height: '34px',
              padding: '0 10px',
              backgroundColor: '#ffffff',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-md)',
              fontSize: '12px',
              color: 'var(--text-main)',
              outline: 'none'
            }}
          >
            <option value="all">Client: All Clients</option>
            {clients.map(c => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          {/* Assignee Dropdown */}
          <select
            value={assigneeFilter}
            onChange={(e) => setAssigneeFilter(e.target.value)}
            style={{
              height: '34px',
              padding: '0 10px',
              backgroundColor: '#ffffff',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-md)',
              fontSize: '12px',
              color: 'var(--text-main)',
              outline: 'none'
            }}
          >
            <option value="all">Assignee: Everyone</option>
            {assignees.map(a => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>

          <button
            onClick={() => {
              setSearchQuery('');
              setPriorityFilter('all');
              setClientFilter('all');
              setAssigneeFilter('all');
            }}
            className="btn-secondary"
            style={{ height: '34px', padding: '0 10px' }}
            title="Reset Filters"
          >
            <RotateCw size={13} />
          </button>
        </div>

        {/* Tab Pills */}
        <div style={{ display: 'flex', gap: '8px', marginTop: '14px', borderTop: '1px solid var(--border-subtle)', paddingTop: '12px', flexWrap: 'wrap' }}>
          <button
            onClick={() => setActiveTab('all')}
            style={{
              padding: '5px 12px',
              borderRadius: 'var(--radius-md)',
              border: 'none',
              backgroundColor: activeTab === 'all' ? 'var(--text-main)' : 'transparent',
              color: activeTab === 'all' ? '#ffffff' : 'var(--text-muted)',
              fontSize: '12px',
              fontWeight: 500,
              cursor: 'pointer'
            }}
          >
            All Open <span style={{ opacity: 0.8, marginLeft: '4px' }}>{tickets.filter(t => t.status !== 'resolved' && t.status !== 'closed').length}</span>
          </button>
          <button
            onClick={() => setActiveTab('unassigned')}
            style={{
              padding: '5px 12px',
              borderRadius: 'var(--radius-md)',
              border: 'none',
              backgroundColor: activeTab === 'unassigned' ? '#b45309' : 'transparent',
              color: activeTab === 'unassigned' ? '#ffffff' : 'var(--text-muted)',
              fontSize: '12px',
              fontWeight: 500,
              cursor: 'pointer'
            }}
          >
            ⚡ Unassigned / Triage <span style={{ color: activeTab === 'unassigned' ? '#ffffff' : '#b45309', marginLeft: '4px', fontWeight: 700 }}>{tickets.filter(t => t.assigneeName === 'Unassigned' && t.status !== 'resolved' && t.status !== 'closed').length}</span>
          </button>
          <button
            onClick={() => setActiveTab('me')}
            style={{
              padding: '5px 12px',
              borderRadius: 'var(--radius-md)',
              border: 'none',
              backgroundColor: activeTab === 'me' ? 'var(--text-main)' : 'transparent',
              color: activeTab === 'me' ? '#ffffff' : 'var(--text-muted)',
              fontSize: '12px',
              fontWeight: 500,
              cursor: 'pointer'
            }}
          >
            Assigned to Me <span style={{ opacity: 0.8, marginLeft: '4px' }}>{tickets.filter(t => t.assigneeName === 'Dharshan').length}</span>
          </button>
          <button
            onClick={() => setActiveTab('critical')}
            style={{
              padding: '5px 12px',
              borderRadius: 'var(--radius-md)',
              border: 'none',
              backgroundColor: activeTab === 'critical' ? 'var(--text-main)' : 'transparent',
              color: activeTab === 'critical' ? '#ffffff' : 'var(--text-muted)',
              fontSize: '12px',
              fontWeight: 500,
              cursor: 'pointer'
            }}
          >
            Critical <span style={{ color: activeTab === 'critical' ? '#fca5a5' : '#dc2626', marginLeft: '4px', fontWeight: 600 }}>{tickets.filter(t => t.priority === 'critical' || t.priority === 'urgent').length}</span>
          </button>
          <button
            onClick={() => setActiveTab('pending')}
            style={{
              padding: '5px 12px',
              borderRadius: 'var(--radius-md)',
              border: 'none',
              backgroundColor: activeTab === 'pending' ? 'var(--text-main)' : 'transparent',
              color: activeTab === 'pending' ? '#ffffff' : 'var(--text-muted)',
              fontSize: '12px',
              fontWeight: 500,
              cursor: 'pointer'
            }}
          >
            Pending Client <span style={{ opacity: 0.8, marginLeft: '4px' }}>{tickets.filter(t => t.status === 'pending_client').length}</span>
          </button>
          <button
            onClick={() => setActiveTab('resolved')}
            style={{
              padding: '5px 12px',
              borderRadius: 'var(--radius-md)',
              border: 'none',
              backgroundColor: activeTab === 'resolved' ? 'var(--text-main)' : 'transparent',
              color: activeTab === 'resolved' ? '#ffffff' : 'var(--text-muted)',
              fontSize: '12px',
              fontWeight: 500,
              cursor: 'pointer'
            }}
          >
            Resolved <span style={{ opacity: 0.8, marginLeft: '4px' }}>{tickets.filter(t => t.status === 'resolved' || t.status === 'closed').length}</span>
          </button>
        </div>
      </div>

      {/* Main Table Card */}
      <div className="ops-card" style={{ padding: '0', overflow: 'hidden', marginBottom: '20px' }}>
        <table className="ops-table">
          <thead>
            <tr>
              <th style={{ width: '38px', textAlign: 'center', padding: '10px 8px' }}>
                <input
                  id="checkbox-select-all"
                  type="checkbox"
                  aria-label="Select all visible complaints"
                  checked={paginatedTickets.length > 0 && paginatedTickets.every(t => selectedTicketIds.includes(t.id))}
                  onChange={() => handleToggleSelectAll(paginatedTickets)}
                  style={{ cursor: 'pointer', accentColor: 'var(--primary)' }}
                />
              </th>
              <th>Ticket ID</th>
              <th>Client & Contact</th>
              <th>Subject</th>
              <th>Priority</th>
              <th>Status</th>
              <th>Assignee</th>
              <th style={{ textAlign: 'right' }}>Updated</th>
            </tr>
          </thead>
          <tbody>
            {paginatedTickets.map((ticket) => {
              const isSelected = selectedTicketIds.includes(ticket.id);
              return (
              <tr
                key={ticket.id}
                className="clickable"
                style={{ backgroundColor: isSelected ? '#eff6ff' : undefined }}
                onClick={() => onSelectTicket(ticket)}
              >
                <td style={{ width: '38px', textAlign: 'center', padding: '10px 8px' }} onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    aria-label={`Select complaint ${ticket.ticketNumber}`}
                    checked={isSelected}
                    onChange={() => handleToggleSelectTicket(ticket.id)}
                    style={{ cursor: 'pointer', accentColor: 'var(--primary)' }}
                  />
                </td>
                <td style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '12px', fontWeight: 600, color: 'var(--text-main)' }}>
                  {ticket.ticketNumber}
                </td>
                <td>
                  <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{ticket.client}</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>{ticket.clientContact}</div>
                </td>
                <td>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span style={{ fontWeight: 500, color: 'var(--text-main)' }}>{ticket.subject}</span>
                    <span style={{
                      fontSize: '10px',
                      backgroundColor: '#f1f5f9',
                      color: '#475569',
                      padding: '1px 6px',
                      borderRadius: '4px',
                      textTransform: 'uppercase'
                    }}>
                      {ticket.category}
                    </span>
                    {ticket.subtasks && ticket.subtasks.length > 0 && (
                      <span style={{
                        fontSize: '10px',
                        backgroundColor: '#eff6ff',
                        color: '#1d4ed8',
                        padding: '1px 6px',
                        borderRadius: '4px',
                        fontWeight: 600
                      }}>
                        {ticket.subtasks.length} Subtasks
                      </span>
                    )}
                    {ticket.humanReviewed === false && (
                      <span style={{
                        fontSize: '10px',
                        backgroundColor: '#fffbeb',
                        color: '#b45309',
                        border: '1px solid #fde68a',
                        padding: '1px 6px',
                        borderRadius: '4px',
                        fontWeight: 600
                      }}>
                        ⚡ AI Triage
                      </span>
                    )}
                  </div>
                </td>
                <td>
                  {getPriorityBadge(ticket.priority)}
                </td>
                <td>
                  {getStatusBadge(ticket.status)}
                </td>
                <td style={{ position: 'relative' }}>
                  <div
                    onClick={(e) => {
                      e.stopPropagation();
                      setQuickAssignTicketId(quickAssignTicketId === ticket.id ? null : ticket.id);
                    }}
                    style={{
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '4px 8px',
                      borderRadius: '6px',
                      backgroundColor: quickAssignTicketId === ticket.id ? '#eff6ff' : 'transparent',
                      border: quickAssignTicketId === ticket.id ? '1px solid var(--primary)' : '1px solid transparent',
                      transition: 'all 0.15s ease'
                    }}
                    title="Click to quickly assign or reassign specialist"
                    onMouseEnter={(e) => {
                      if (quickAssignTicketId !== ticket.id) e.currentTarget.style.backgroundColor = '#f1f5f9';
                    }}
                    onMouseLeave={(e) => {
                      if (quickAssignTicketId !== ticket.id) e.currentTarget.style.backgroundColor = 'transparent';
                    }}
                  >
                    {ticket.assigneeName === 'Unassigned' ? (
                      <span style={{ 
                        color: '#b45309', 
                        fontWeight: 600, 
                        fontSize: '11px', 
                        display: 'flex', 
                        alignItems: 'center', 
                        gap: '4px',
                        backgroundColor: '#fef3c7',
                        padding: '2px 8px',
                        borderRadius: '4px'
                      }}>
                        <span>⚡</span> Assign ▾
                      </span>
                    ) : (
                      <>
                        <span style={{
                          width: '22px',
                          height: '22px',
                          borderRadius: '50%',
                          backgroundColor: '#0f172a',
                          color: '#ffffff',
                          fontSize: '10px',
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center'
                        }}>
                          {ticket.assigneeInitials}
                        </span>
                        <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-main)' }}>
                          {ticket.assigneeName}
                        </span>
                        <span style={{ fontSize: '10px', color: 'var(--text-subtle)' }}>▾</span>
                      </>
                    )}
                  </div>

                  {/* 1-Click Quick-Assign Popover */}
                  {quickAssignTicketId === ticket.id && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        position: 'absolute',
                        top: 'calc(100% + 4px)',
                        left: '8px',
                        zIndex: 100,
                        backgroundColor: '#ffffff',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: '8px',
                        boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.15), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
                        width: '270px',
                        padding: '6px',
                        textAlign: 'left'
                      }}
                    >
                      <div style={{
                        fontSize: '10px',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                        color: 'var(--text-subtle)',
                        padding: '4px 6px 6px',
                        borderBottom: '1px solid #f1f5f9',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center'
                      }}>
                        <span>Quick Assign Specialist</span>
                        <span style={{ color: '#16a34a', fontWeight: 600 }}>● 1-Click</span>
                      </div>
                      <div style={{ maxHeight: '220px', overflowY: 'auto', marginTop: '4px' }}>
                        {teamMembers.map(m => {
                          const isCurrent = m.name === ticket.assigneeName;
                          return (
                            <div
                              key={m.id}
                              onClick={() => {
                                if (onAssignTicket) onAssignTicket(ticket.id, m.id);
                                setQuickAssignTicketId(null);
                              }}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                padding: '6px 8px',
                                borderRadius: '5px',
                                cursor: 'pointer',
                                backgroundColor: isCurrent ? '#eff6ff' : 'transparent',
                                borderLeft: isCurrent ? '3px solid var(--primary)' : '3px solid transparent',
                                marginBottom: '2px',
                                transition: 'background-color 0.1s ease'
                              }}
                              onMouseEnter={(e) => {
                                if (!isCurrent) e.currentTarget.style.backgroundColor = '#f8fafc';
                              }}
                              onMouseLeave={(e) => {
                                if (!isCurrent) e.currentTarget.style.backgroundColor = 'transparent';
                              }}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <div style={{
                                  width: '24px',
                                  height: '24px',
                                  borderRadius: '50%',
                                  backgroundColor: isCurrent ? 'var(--primary)' : '#0f172a',
                                  color: '#fff',
                                  fontSize: '10px',
                                  fontWeight: 600,
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center'
                                }}>
                                  {m.initials}
                                </div>
                                <div>
                                  <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-main)' }}>{m.name}</div>
                                  <div style={{ fontSize: '10px', color: 'var(--text-subtle)' }}>{m.role}</div>
                                </div>
                              </div>
                              <div style={{ textAlign: 'right' }}>
                                <div style={{ 
                                  fontSize: '10px', 
                                  fontWeight: 600, 
                                  color: m.availability === 'available' ? '#16a34a' : m.availability === 'on_break' ? '#d97706' : '#94a3b8' 
                                }}>
                                  {m.availability === 'available' ? '● Ready' : m.availability === 'on_break' ? '◐ Break' : '○ Off'}
                                </div>
                                <div style={{ fontSize: '9px', color: '#64748b' }}>
                                  {m.activeTickets}/8 active
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </td>
                <td style={{ textAlign: 'right' }}>
                  <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                    {ticket.updatedAt || 'Recently'}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
        </table>

        {/* Pagination Footer */}
        <div style={{
          padding: '12px 20px',
          borderTop: '1px solid var(--border-subtle)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          backgroundColor: '#fafafa',
          fontSize: '12px'
        }}>
          <span style={{ color: 'var(--text-subtle)' }}>
            Showing {filteredTickets.length === 0 ? 0 : (currentPage - 1) * pageSize + 1}-{Math.min(currentPage * pageSize, filteredTickets.length)} of {filteredTickets.length} tickets
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <button
              onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
              disabled={currentPage <= 1}
              className="btn-secondary"
              style={{ padding: '4px 8px' }}
            >
              <ChevronLeft size={13} />
            </button>
            {Array.from({ length: totalPages }, (_, i) => i + 1).map(pageNum => (
              <button
                key={pageNum}
                onClick={() => setCurrentPage(pageNum)}
                style={{
                  padding: '4px 10px',
                  border: pageNum === currentPage ? '1px solid var(--text-main)' : '1px solid var(--border-subtle)',
                  backgroundColor: pageNum === currentPage ? 'var(--text-main)' : '#ffffff',
                  color: pageNum === currentPage ? '#ffffff' : 'var(--text-main)',
                  borderRadius: '4px',
                  fontSize: '11px',
                  fontWeight: pageNum === currentPage ? 600 : 400,
                  cursor: 'pointer'
                }}
              >
                {pageNum}
              </button>
            ))}
            <button
              onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages}
              className="btn-secondary"
              style={{ padding: '4px 8px' }}
            >
              <ChevronRight size={13} />
            </button>
          </div>
        </div>
      </div>

      {/* Sticky Bulk Action Toolbar */}
      {selectedTicketIds.length > 0 && (
        <div style={{
          position: 'sticky',
          bottom: '24px',
          zIndex: 90,
          backgroundColor: '#0f172a',
          color: '#ffffff',
          padding: '12px 20px',
          borderRadius: '8px',
          boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.4), 0 8px 10px -6px rgba(0, 0, 0, 0.2)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
          marginBottom: '20px',
          border: '1px solid rgba(255, 255, 255, 0.15)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <span style={{ fontSize: '13px', fontWeight: 600 }}>
              ⚡ {selectedTicketIds.length} complaints selected
            </span>
            <button
              onClick={() => setSelectedTicketIds([])}
              style={{
                background: 'none',
                border: 'none',
                color: '#94a3b8',
                fontSize: '12px',
                cursor: 'pointer',
                textDecoration: 'underline'
              }}
            >
              Clear Selection
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <select
              id="select-bulk-member"
              value={bulkTargetMemberId}
              onChange={(e) => setBulkTargetMemberId(e.target.value)}
              style={{
                height: '34px',
                padding: '0 10px',
                borderRadius: '6px',
                border: '1px solid #334155',
                backgroundColor: '#1e293b',
                color: '#ffffff',
                fontSize: '12px'
              }}
            >
              <option value="">Choose Specialist to Assign...</option>
              {teamMembers.filter(m => m.isActive !== false).map(m => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.role}) • {m.activeTickets}/8 active • {m.availability}
                </option>
              ))}
            </select>

            <button
              id="btn-trigger-bulk-assign"
              disabled={!bulkTargetMemberId || isBulkAssigning}
              onClick={() => setShowBulkConfirmModal(true)}
              className="btn-primary"
              style={{
                height: '34px',
                fontSize: '12px',
                opacity: !bulkTargetMemberId || isBulkAssigning ? 0.6 : 1,
                cursor: !bulkTargetMemberId || isBulkAssigning ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <Users size={14} />
              <span>Assign Selected ({selectedTicketIds.length})</span>
            </button>
          </div>
        </div>
      )}

      {/* Bulk Assignment Confirmation Modal */}
      {showBulkConfirmModal && (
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
              backgroundColor: '#eff6ff'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Users size={18} color="var(--primary)" />
                <h3 style={{ fontSize: '16px', fontWeight: 600, color: '#1e40af', margin: 0 }}>
                  Confirm Bulk Assignment
                </h3>
              </div>
              <button
                onClick={() => setShowBulkConfirmModal(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '20px' }}>
              <p style={{ fontSize: '13px', color: 'var(--text-main)', marginBottom: '14px', lineHeight: 1.5 }}>
                You are about to assign <strong>{selectedTicketIds.length} complaints</strong> to:
              </p>

              {(() => {
                const target = teamMembers.find(m => m.id === bulkTargetMemberId);
                if (!target) return null;
                return (
                  <div style={{
                    padding: '12px 14px',
                    backgroundColor: '#f8fafc',
                    borderRadius: '6px',
                    border: '1px solid var(--border-subtle)',
                    marginBottom: '16px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px'
                  }}>
                    <div style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '50%',
                      backgroundColor: '#0f172a',
                      color: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 700,
                      fontSize: '12px'
                    }}>
                      {target.initials}
                    </div>
                    <div>
                      <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>
                        {target.name}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>
                        {target.role} • {target.activeTickets}/8 active complaints • {target.availability.replace('_', ' ')}
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div style={{ marginBottom: '16px' }}>
                <label style={{ display: 'block', fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '5px' }}>
                  HANDOVER NOTES / DIRECTIVE (OPTIONAL)
                </label>
                <textarea
                  rows={2}
                  value={bulkHandoverNotes}
                  onChange={(e) => setBulkHandoverNotes(e.target.value)}
                  placeholder="e.g. Assigned in bulk during morning triage. Focus on webhook 504 errors..."
                  style={{ width: '100%', borderRadius: '6px', border: '1px solid var(--border-subtle)', padding: '8px 10px', fontSize: '12px', resize: 'vertical' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => setShowBulkConfirmModal(false)}
                  className="btn-secondary"
                  style={{ height: '36px', fontSize: '12px' }}
                >
                  Cancel
                </button>
                <button
                  id="btn-confirm-bulk-modal"
                  type="button"
                  disabled={isBulkAssigning}
                  onClick={handleExecuteBulkAssign}
                  className="btn-primary"
                  style={{ height: '36px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <Check size={14} />
                  <span>{isBulkAssigning ? 'Assigning in Database...' : `Confirm Assignment (${selectedTicketIds.length})`}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Attention Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px' }}>
        <div className="ops-card" style={{ padding: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
            <span style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-subtle)', fontWeight: 600 }}>Support Lead</span>
            <span style={{ fontSize: '11px', color: '#16a34a', fontWeight: 600 }}>Available</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ width: '32px', height: '32px', borderRadius: '50%', backgroundColor: '#0f172a', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600, fontSize: '12px' }}>
              DH
            </div>
            <div>
              <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>Dharshan</div>
              <div style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>Active Primary Responder</div>
            </div>
          </div>
        </div>

        <div className="ops-card" style={{ padding: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
            <span style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-subtle)', fontWeight: 600 }}>Attention Needed</span>
            <span style={{ fontSize: '11px', color: '#dc2626', fontWeight: 600 }}>• 2 Critical</span>
          </div>
          <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-main)' }}>
            #TCK-00142 <span style={{ fontSize: '12px', fontWeight: 400, color: 'var(--text-subtle)' }}>needs response soon</span>
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text-subtle)', marginTop: '2px' }}>
            Assigned to Dharshan
          </div>
        </div>

        <div className="ops-card" style={{ padding: '16px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-subtle)', fontWeight: 600 }}>Quick Actions</span>
            <HelpCircle size={14} color="#94a3b8" />
          </div>
          <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
            <button
              onClick={() => setShowOnCallModal(true)}
              className="btn-secondary"
              style={{ flex: 1, justifyContent: 'center', fontSize: '11px' }}
            >
              Contact Specialist
            </button>
            <button
              onClick={() => {
                setChatToast('Connected to internal engineering incident channel. Specialists alerted.');
                setTimeout(() => setChatToast(''), 4000);
              }}
              className="btn-secondary"
              style={{ flex: 1, justifyContent: 'center', fontSize: '11px' }}
            >
              Internal Chat
            </button>
          </div>
        </div>
      </div>

      {/* On-Call Duty Modal */}
      {showOnCallModal && (
        <div className="modal-overlay" onClick={() => setShowOnCallModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '480px', padding: '24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <h3 style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-main)' }}>Contact Senior Specialist</h3>
              <button onClick={() => setShowOnCallModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8' }}>
                <Plus size={18} style={{ transform: 'rotate(45deg)' }} />
              </button>
            </div>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '16px' }}>
              For urgent incident escalations, reach the designated secondary responder:
            </p>
            <div style={{ padding: '14px', backgroundColor: '#f8fafc', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', marginBottom: '16px', fontSize: '13px' }}>
              <div style={{ marginBottom: '8px' }}><strong>Lead:</strong> Rohit (Technical Specialist)</div>
              <div style={{ marginBottom: '8px' }}><strong>Direct Line:</strong> +1 (800) 555-0199 (Ext. 402)</div>
              <div style={{ marginBottom: '8px' }}><strong>Incident Pager:</strong> #pd-support-escalations</div>
              <div><strong>Internal Channel:</strong> #ops-critical</div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button onClick={() => setShowOnCallModal(false)} className="btn-primary">
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
