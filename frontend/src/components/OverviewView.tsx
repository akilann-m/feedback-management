import React, { useState } from 'react';
import { 
  Filter, 
  Download, 
  Clock, 
  ArrowRight, 
  Repeat, 
  ShieldCheck, 
  CheckCircle2, 
  AlertCircle,
  TrendingDown
} from 'lucide-react';
import { Ticket, TeamMember } from '../types';

interface OverviewViewProps {
  tickets: Ticket[];
  teamMembers: TeamMember[];
  onSelectTicket: (ticket: Ticket) => void;
  onViewAllTickets: () => void;
  onTakeTicket: (ticketId: string) => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  tickets,
  teamMembers,
  onSelectTicket,
  onViewAllTickets,
  onTakeTicket
}) => {
  const [clientFilter, setClientFilter] = useState<string>('all');
  const [showExportSuccess, setShowExportSuccess] = useState(false);

  const clients = ['all', ...Array.from(new Set(tickets.map(t => t.client)))];
  const displayTickets = clientFilter === 'all' ? tickets : tickets.filter(t => t.client === clientFilter);
  const urgentTickets = displayTickets.filter(t => t.priority === 'critical' || t.priority === 'urgent' || t.priority === 'high').slice(0, 4);
  const openCount = displayTickets.filter(t => t.status !== 'resolved' && t.status !== 'closed').length;

  const handleExportReport = () => {
    const csvContent = "data:text/csv;charset=utf-8,"
      + ["Ticket ID,Client,Subject,Priority,Status,Assignee"].join(",") + "\n"
      + displayTickets.map(t => `"${t.ticketNumber}","${t.client}","${t.subject}","${t.priority}","${t.status}","${t.assigneeName}"`).join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `opsdesk_executive_summary_${new Date().toISOString().slice(0,10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setShowExportSuccess(true);
    setTimeout(() => setShowExportSuccess(false), 3000);
  };

  return (
    <div className="page-canvas">
      {/* Top Header */}
      <div style={{ marginBottom: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <div style={{ 
            fontSize: '11px', 
            fontWeight: 600, 
            letterSpacing: '0.08em', 
            textTransform: 'uppercase', 
            color: 'var(--text-subtle)',
            marginBottom: '4px'
          }}>
            Customer Support / Today
          </div>
          <h1 style={{ fontSize: '26px', fontWeight: 600, letterSpacing: '-0.025em', color: 'var(--text-main)', marginBottom: '4px' }}>
            Overview
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
            Summary of customer support activity today.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {showExportSuccess && (
            <span style={{ fontSize: '11px', color: '#16a34a', fontWeight: 600 }}>
              ✔ Exported
            </span>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', backgroundColor: '#ffffff', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '0 8px', height: '34px' }}>
            <Filter size={13} color="#64748b" />
            <select
              value={clientFilter}
              onChange={(e) => setClientFilter(e.target.value)}
              style={{ border: 'none', background: 'transparent', fontSize: '12px', fontWeight: 500, outline: 'none', color: 'var(--text-main)', cursor: 'pointer' }}
            >
              <option value="all">Filter: All Clients</option>
              {clients.filter(c => c !== 'all').map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <button onClick={handleExportReport} className="btn-secondary" style={{ fontSize: '12px', height: '34px' }}>
            <Download size={14} />
            <span>Export Report</span>
          </button>
        </div>
      </div>

      {/* 4 Metric Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '16px', marginBottom: '24px' }}>
        {/* Open Tickets */}
        <div className="ops-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
            <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted)' }}>Open Tickets</span>
            <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#94a3b8' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginBottom: '8px' }}>
            <span style={{ fontSize: '32px', fontWeight: 700, letterSpacing: '-0.03em', color: 'var(--text-main)' }}>{openCount}</span>
            <span style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>active</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: '#dc2626' }}>
            <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#dc2626' }} />
            <span>4 need quick reply</span>
            <span style={{ color: 'var(--text-subtle)', marginLeft: '4px' }}>Normal flow</span>
          </div>
        </div>

        {/* Avg Response Time */}
        <div className="ops-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
            <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted)' }}>Average Response Time</span>
            <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: 'var(--primary)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginBottom: '8px' }}>
            <span style={{ fontSize: '32px', fontWeight: 700, letterSpacing: '-0.03em', color: 'var(--text-main)' }}>11 min</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: 'var(--text-subtle)' }}>
            <span>Goal: under 15 min</span>
            <span style={{ color: 'var(--primary)', fontWeight: 600 }}>On target</span>
          </div>
        </div>

        {/* Resolved Today */}
        <div className="ops-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
            <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted)' }}>Resolved Today</span>
            <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#94a3b8' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginBottom: '8px' }}>
            <span style={{ fontSize: '32px', fontWeight: 700, letterSpacing: '-0.03em', color: 'var(--text-main)' }}>96%</span>
            <span style={{ fontSize: '12px', color: '#16a34a', fontWeight: 600 }}>+1%</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: 'var(--text-subtle)' }}>
            <span>Past 7 days</span>
            <span>94 tickets closed</span>
          </div>
        </div>

        {/* Team Available */}
        <div className="ops-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
            <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-muted)' }}>Team Members Available</span>
            <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: 'var(--primary)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginBottom: '8px' }}>
            <span style={{ fontSize: '32px', fontWeight: 700, letterSpacing: '-0.03em', color: 'var(--text-main)' }}>8</span>
            <span style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>of 10 online</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', color: 'var(--text-subtle)' }}>
            <span>2 on break</span>
            <span style={{ color: 'var(--primary)', fontWeight: 600 }}>Full coverage</span>
          </div>
        </div>
      </div>

      {/* Main Split Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.8fr 1fr', gap: '20px', alignItems: 'start' }}>
        {/* Left Column: Urgent Tickets & Weekly Trend */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Urgent Tickets Table Card */}
          <div className="ops-card" style={{ padding: '0', overflow: 'hidden' }}>
            <div style={{ 
              padding: '16px 20px', 
              borderBottom: '1px solid var(--border-subtle)', 
              display: 'flex', 
              justifyContent: 'space-between', 
              alignItems: 'center' 
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-main)' }}>Urgent Tickets</h3>
                <span style={{ 
                  fontSize: '11px', 
                  backgroundColor: '#f1f5f9', 
                  color: 'var(--text-muted)', 
                  padding: '2px 8px', 
                  borderRadius: '10px',
                  fontWeight: 500
                }}>
                  {urgentTickets.length} need attention
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--primary)' }}>
                <span>Live updates</span>
                <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: 'var(--primary)' }} />
              </div>
            </div>

            <table className="ops-table">
              <thead>
                <tr>
                  <th>Issue & Customer</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Assigned To</th>
                </tr>
              </thead>
              <tbody>
                {urgentTickets.map((ticket) => (
                  <tr 
                    key={ticket.id} 
                    className="clickable"
                    onClick={() => onSelectTicket(ticket)}
                  >
                    <td>
                      <div style={{ fontWeight: 500, color: 'var(--text-main)', marginBottom: '2px' }}>
                        {ticket.subject}
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>
                        {ticket.client}
                      </div>
                    </td>
                    <td>
                      <span className={`badge ${ticket.priority === 'critical' || ticket.priority === 'urgent' ? 'badge-critical' : ticket.priority === 'high' ? 'badge-high' : ticket.priority === 'medium' ? 'badge-medium' : 'badge-low'}`}>
                        <span className="badge-dot" />
                        <span style={{ textTransform: 'capitalize' }}>{ticket.priority}</span>
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${ticket.status === 'resolved' || ticket.status === 'closed' ? 'badge-resolved' : ticket.status === 'in_progress' ? 'badge-progress' : 'badge-open'}`}>
                        <span className="badge-dot" />
                        <span style={{ textTransform: 'capitalize' }}>{ticket.status.replace('_', ' ')}</span>
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      {ticket.assigneeName === 'Unassigned' ? (
                        <button 
                          className="btn-secondary"
                          style={{ padding: '4px 10px', fontSize: '11px' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            onTakeTicket(ticket.id);
                          }}
                        >
                          Take Ticket
                        </button>
                      ) : (
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{ fontSize: '12px', color: 'var(--text-main)', fontWeight: 500 }}>{ticket.assigneeName}</span>
                          <span style={{ 
                            width: '22px', 
                            height: '22px', 
                            borderRadius: '50%', 
                            backgroundColor: '#f1f5f9', 
                            fontSize: '10px', 
                            fontWeight: 600, 
                            display: 'inline-flex', 
                            alignItems: 'center', 
                            justifyContent: 'center',
                            color: '#475569'
                          }}>
                            {ticket.assigneeInitials}
                          </span>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div style={{ 
              padding: '12px 20px', 
              borderTop: '1px solid var(--border-subtle)', 
              display: 'flex', 
              justifyContent: 'space-between', 
              alignItems: 'center',
              backgroundColor: '#fafafa',
              fontSize: '12px'
            }}>
              <span style={{ color: 'var(--text-subtle)' }}>Showing {urgentTickets.length} of {tickets.length} tickets</span>
              <button 
                onClick={onViewAllTickets}
                style={{ 
                  background: 'none', 
                  border: 'none', 
                  color: 'var(--primary)', 
                  fontWeight: 600, 
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px'
                }}
              >
                <span>View all tickets</span>
                <ArrowRight size={13} />
              </button>
            </div>
          </div>

          {/* Weekly Escalation Trend */}
          <div className="ops-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <div>
                <h4 style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>Weekly Escalation Trend</h4>
                <p style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>Down 14% compared to standard mid-quarter volume</p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '12px', color: '#16a34a', fontWeight: 600 }}>
                <TrendingDown size={14} />
                <span>-14%</span>
              </div>
            </div>

            {/* Simulated Clean Bar Chart */}
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: '10px', height: '60px', paddingTop: '10px' }}>
              <div style={{ flex: 1, height: '40%', backgroundColor: '#e2e8f0', borderRadius: '3px' }} title="Mon: 12" />
              <div style={{ flex: 1, height: '60%', backgroundColor: '#e2e8f0', borderRadius: '3px' }} title="Tue: 18" />
              <div style={{ flex: 1, height: '85%', backgroundColor: '#e2e8f0', borderRadius: '3px' }} title="Wed: 26" />
              <div style={{ flex: 1, height: '100%', backgroundColor: 'var(--primary)', borderRadius: '3px' }} title="Thu: 31 (Peak)" />
              <div style={{ flex: 1, height: '30%', backgroundColor: '#e2e8f0', borderRadius: '3px' }} title="Fri: 9" />
              <div style={{ flex: 1, height: '20%', backgroundColor: '#e2e8f0', borderRadius: '3px' }} title="Sat: 5" />
              <div style={{ flex: 1, height: '25%', backgroundColor: '#e2e8f0', borderRadius: '3px' }} title="Sun: 6" />
            </div>
          </div>
        </div>

        {/* Right Column: Support Specialists & System Security */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Support Specialists Card */}
          <div className="ops-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-main)' }}>Support Specialists</span>
              </div>
              <span style={{ fontSize: '11px', color: 'var(--primary)', fontWeight: 600 }}>Active ({teamMembers.length})</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginBottom: '20px' }}>
              {teamMembers.map((member) => (
                <div key={member.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span style={{ 
                      width: '6px', 
                      height: '6px', 
                      borderRadius: '50%', 
                      backgroundColor: member.availability === 'available' ? 'var(--primary)' : member.availability === 'on_break' ? '#eab308' : '#94a3b8' 
                    }} />
                    <div>
                      <div style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-main)' }}>{member.name}</div>
                      <div style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>{member.role}</div>
                    </div>
                  </div>
                  <span style={{ 
                    fontSize: '11px', 
                    fontFamily: 'JetBrains Mono, monospace', 
                    backgroundColor: '#f1f5f9', 
                    padding: '2px 6px', 
                    borderRadius: '4px',
                    color: '#475569'
                  }}>
                    {member.availability === 'on_break' ? 'Available soon' : `${member.activeTickets} assigned`}
                  </span>
                </div>
              ))}
            </div>

            <button 
              onClick={onViewAllTickets}
              className="btn-secondary" 
              style={{ width: '100%', justifyContent: 'center' }}
            >
              <span>View All Tickets ({tickets.length}) →</span>
            </button>
          </div>

          {/* System & Security Card */}
          <div className="ops-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <ShieldCheck size={16} color="#16a34a" />
                <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>System & Security</span>
              </div>
              <span style={{ fontSize: '11px', color: '#16a34a', fontWeight: 600 }}>Healthy</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                <CheckCircle2 size={14} color="#16a34a" style={{ flexShrink: 0, marginTop: '2px' }} />
                <div>
                  <div style={{ fontWeight: 500, color: 'var(--text-main)' }}>All systems normal</div>
                  <div style={{ color: 'var(--text-subtle)' }}>Everything running smoothly</div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                <CheckCircle2 size={14} color="#16a34a" style={{ flexShrink: 0, marginTop: '2px' }} />
                <div>
                  <div style={{ fontWeight: 500, color: 'var(--text-main)' }}>Security fully protected</div>
                  <div style={{ color: 'var(--text-subtle)' }}>Data encrypted and backed up</div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', borderTop: '1px solid var(--border-subtle)', paddingTop: '10px' }}>
                <Clock size={13} color="#94a3b8" style={{ flexShrink: 0, marginTop: '2px' }} />
                <span style={{ color: 'var(--text-subtle)', fontSize: '11px' }}>Last checked: Just a few minutes ago</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
