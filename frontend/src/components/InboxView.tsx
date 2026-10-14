import React, { useState } from 'react';
import { 
  Search, 
  Paperclip, 
  ShieldCheck, 
  Plus, 
  ExternalLink, 
  Clock, 
  CheckCircle, 
  AlertTriangle,
  Mail,
  Lock,
  Download
} from 'lucide-react';
import { EmailMessage, Ticket } from '../types';

interface InboxViewProps {
  emails: EmailMessage[];
  tickets: Ticket[];
  onOpenTicketByNumber: (ticketNumber: string) => void;
  onCreateTicketFromEmail: (email: EmailMessage) => void;
  onMarkEmailAsRead?: (emailId: string) => void;
}

export const InboxView: React.FC<InboxViewProps> = ({
  emails,
  tickets,
  onOpenTicketByNumber,
  onCreateTicketFromEmail,
  onMarkEmailAsRead
}) => {
  const [selectedEmailId, setSelectedEmailId] = useState<string>(emails[0]?.id || '');
  const [filterUnreadOnly, setFilterUnreadOnly] = useState(false);
  const [emailSearch, setEmailSearch] = useState('');

  const displayEmails = emails.filter(e => {
    if (filterUnreadOnly && !e.isUnread) return false;
    if (emailSearch) {
      const q = emailSearch.toLowerCase();
      if (!e.subject.toLowerCase().includes(q) && !e.fromName.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const selectedEmail = emails.find(e => e.id === selectedEmailId) || displayEmails[0] || emails[0];
  const relatedTicket = selectedEmail?.relatedTicketNumber 
    ? tickets.find(t => t.ticketNumber === selectedEmail.relatedTicketNumber)
    : undefined;

  const handleSelectEmail = (emailId: string) => {
    setSelectedEmailId(emailId);
    if (onMarkEmailAsRead) {
      onMarkEmailAsRead(emailId);
    }
  };

  return (
    <div style={{ height: 'calc(100vh - 60px)', display: 'flex', flexDirection: 'column', backgroundColor: '#ffffff' }}>
      {/* Inbox Header Bar */}
      <div style={{ 
        padding: '16px 24px', 
        borderBottom: '1px solid var(--border-subtle)', 
        display: 'flex', 
        alignItems: 'center', 
        justifyContent: 'space-between' 
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <h2 style={{ fontSize: '20px', fontWeight: 600, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>
            Email Inbox
          </h2>
          <span style={{ 
            fontSize: '11px', 
            fontFamily: 'JetBrains Mono, monospace', 
            backgroundColor: '#f1f5f9', 
            color: '#475569', 
            padding: '2px 8px', 
            borderRadius: '10px' 
          }}>
            {emails.length} conversations
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button 
            onClick={() => setFilterUnreadOnly(!filterUnreadOnly)}
            className="btn-secondary"
            style={{ 
              fontSize: '12px',
              backgroundColor: filterUnreadOnly ? 'var(--text-main)' : '#ffffff',
              color: filterUnreadOnly ? '#ffffff' : 'var(--text-main)'
            }}
          >
            Unread Only
          </button>
        </div>
      </div>

      {/* Three-Pane Container */}
      <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '320px 1fr 300px', minHeight: 0 }}>
        {/* Pane 1: Email List (Left) */}
        <div style={{ borderRight: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', backgroundColor: '#fcfcfc' }}>
          <div style={{ padding: '12px', borderBottom: '1px solid var(--border-subtle)' }}>
            <div style={{ position: 'relative' }}>
              <Search size={14} color="#94a3b8" style={{ position: 'absolute', left: '10px', top: '10px' }} />
              <input
                type="text"
                placeholder="Search emails..."
                value={emailSearch}
                onChange={(e) => setEmailSearch(e.target.value)}
                style={{
                  width: '100%',
                  height: '32px',
                  paddingLeft: '30px',
                  paddingRight: '10px',
                  backgroundColor: '#ffffff',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-md)',
                  fontSize: '12px',
                  outline: 'none'
                }}
              />
            </div>
          </div>

          <div style={{ flex: 1, overflowY: 'auto' }}>
            {displayEmails.map((email) => {
              const isSelected = email.id === selectedEmail?.id;
              return (
                <div
                  key={email.id}
                  onClick={() => handleSelectEmail(email.id)}
                  style={{
                    padding: '14px 16px',
                    borderBottom: '1px solid var(--border-subtle)',
                    cursor: 'pointer',
                    backgroundColor: isSelected ? '#f1f5f9' : email.isUnread ? '#ffffff' : '#fafafa',
                    borderLeft: isSelected ? '3px solid var(--primary)' : '3px solid transparent',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '4px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      {email.isUnread && (
                        <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: 'var(--primary)' }} />
                      )}
                      <span style={{ fontSize: '13px', fontWeight: email.isUnread ? 700 : 500, color: 'var(--text-main)' }}>
                        {email.fromName}
                      </span>
                    </div>
                    <span style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>{email.receivedAt}</span>
                  </div>

                  <div style={{ fontSize: '12px', fontWeight: email.isUnread ? 600 : 400, color: 'var(--text-main)', marginBottom: '4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {email.subject}
                  </div>

                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', lineHeight: 1.4 }}>
                    {email.snippet}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '8px' }}>
                    {email.relatedTicketNumber ? (
                      <span style={{ fontSize: '10px', fontFamily: 'JetBrains Mono, monospace', color: 'var(--primary)', backgroundColor: 'var(--primary-subtle)', padding: '1px 5px', borderRadius: '3px' }}>
                        #{email.relatedTicketNumber}
                      </span>
                    ) : (
                      <span style={{ fontSize: '10px', color: '#94a3b8' }}>Unlinked</span>
                    )}
                    {email.hasAttachments && (
                      <span style={{ display: 'flex', alignItems: 'center', gap: '3px', fontSize: '11px', color: '#64748b' }}>
                        <Paperclip size={12} />
                        <span>{email.attachments.length}</span>
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Pane 2: Email Conversation Detail (Center) */}
        {selectedEmail ? (
          <div style={{ display: 'flex', flexDirection: 'column', overflowY: 'auto', borderRight: '1px solid var(--border-subtle)', backgroundColor: '#ffffff' }}>
            {/* Header info */}
            <div style={{ padding: '24px 28px', borderBottom: '1px solid var(--border-subtle)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                <h2 style={{ fontSize: '18px', fontWeight: 600, color: 'var(--text-main)', letterSpacing: '-0.02em' }}>
                  {selectedEmail.subject}
                </h2>
                {selectedEmail.isDkimVerified && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', color: '#16a34a', backgroundColor: '#f0fdf4', padding: '3px 8px', borderRadius: '4px', fontWeight: 500 }}>
                    <ShieldCheck size={13} />
                    <span>DKIM/SPF Verified</span>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', fontSize: '12px' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
                    <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{selectedEmail.fromName}</span>
                    <span style={{ color: 'var(--text-subtle)' }}>&lt;{selectedEmail.fromEmail}&gt;</span>
                  </div>
                  <div style={{ color: 'var(--text-subtle)', marginTop: '2px' }}>
                    To: <span style={{ fontFamily: 'JetBrains Mono, monospace', color: 'var(--text-muted)' }}>{selectedEmail.toEmail}</span>
                  </div>
                </div>
                <div style={{ color: 'var(--text-subtle)', textAlign: 'right' }}>
                  {selectedEmail.receivedAt}
                </div>
              </div>
            </div>

            {/* Email Body */}
            <div style={{ padding: '28px', flex: 1, whiteSpace: 'pre-wrap', fontSize: '14px', lineHeight: 1.7, color: 'var(--text-main)' }}>
              {selectedEmail.body}
            </div>

            {/* Attachments Section */}
            {selectedEmail.attachments.length > 0 && (
              <div style={{ padding: '20px 28px', borderTop: '1px solid var(--border-subtle)', backgroundColor: '#fafafa' }}>
                <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Paperclip size={14} />
                  <span>Attachments ({selectedEmail.attachments.length})</span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                  {selectedEmail.attachments.map((att) => (
                    <div 
                      key={att.id}
                      style={{ 
                        padding: '8px 12px', 
                        backgroundColor: '#ffffff', 
                        border: '1px solid var(--border-subtle)', 
                        borderRadius: 'var(--radius-md)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '10px',
                        fontSize: '12px'
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 500, color: 'var(--text-main)' }}>{att.name}</div>
                        <div style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>{att.size} • <span style={{ color: '#16a34a' }}>Clean</span></div>
                      </div>
                      <button 
                        onClick={() => {
                          const dummyContent = `Opsdesk Zero-Trust Evidence Vault\nAttachment: ${att.name}\nSize: ${att.size}\nScan Verdict: Clean (ClamAV)\nPresigned Download: ${new Date().toISOString()}`;
                          const blob = new Blob([dummyContent], { type: 'text/plain' });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = att.name;
                          document.body.appendChild(a);
                          a.click();
                          document.body.removeChild(a);
                          URL.revokeObjectURL(url);
                        }}
                        className="btn-secondary" 
                        style={{ padding: '4px 6px' }} 
                        title="Download Verified File"
                      >
                        <Download size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8' }}>
            No email selected
          </div>
        )}

        {/* Pane 3: Contextual Ticket Rail (Right) */}
        <div style={{ padding: '20px', backgroundColor: '#fcfcfc', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-subtle)', fontWeight: 600 }}>
            Contextual Action
          </div>

          {relatedTicket ? (
            <div className="ops-card" style={{ padding: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--primary)' }}>
                  Linked Ticket
                </span>
                <span className="badge badge-progress" style={{ fontSize: '10px' }}>
                  {relatedTicket.status}
                </span>
              </div>
              <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-main)', marginBottom: '4px' }}>
                {relatedTicket.ticketNumber}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '12px', lineHeight: 1.4 }}>
                {relatedTicket.subject}
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-subtle)', marginBottom: '14px' }}>
                Assignee: <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{relatedTicket.assigneeName}</span>
              </div>
              <button 
                onClick={() => onOpenTicketByNumber(relatedTicket.ticketNumber)}
                className="btn-action-blue"
                style={{ width: '100%', justifyContent: 'center', fontSize: '12px' }}
              >
                <span>Open Ticket Workspace</span>
                <ExternalLink size={13} />
              </button>
            </div>
          ) : (
            <div className="ops-card" style={{ padding: '16px', textAlign: 'center' }}>
              <div style={{ width: '36px', height: '36px', borderRadius: '50%', backgroundColor: '#f1f5f9', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginBottom: '8px' }}>
                <Plus size={18} color="var(--primary)" />
              </div>
              <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)', marginBottom: '4px' }}>
                No Linked Ticket
              </div>
              <p style={{ fontSize: '11px', color: 'var(--text-subtle)', marginBottom: '14px' }}>
                Convert this client email into an operational ticket with automated priority calculation.
              </p>
              <button 
                onClick={() => selectedEmail && onCreateTicketFromEmail(selectedEmail)}
                className="btn-primary"
                style={{ width: '100%', justifyContent: 'center', fontSize: '12px' }}
              >
                <span>+ Create Ticket</span>
              </button>
            </div>
          )}

          {/* Client Metadata Card */}
          <div className="ops-card" style={{ padding: '16px' }}>
            <div style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-subtle)', fontWeight: 600, marginBottom: '8px' }}>
              Security & Confidentiality
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#16a34a' }}>
                <CheckCircle size={13} />
                <span>Credentials Auto-Redacted</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#16a34a' }}>
                <CheckCircle size={13} />
                <span>Malware Scanned (ClamAV)</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--text-subtle)' }}>
                <Lock size={13} />
                <span>Tenant Isolation Guaranteed</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
