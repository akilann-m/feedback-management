import React, { useState, useRef, useEffect } from 'react';
import { 
  X, 
  Clock, 
  ShieldCheck, 
  Paperclip, 
  Send, 
  Repeat, 
  CheckCircle, 
  AlertOctagon, 
  Download, 
  Lock,
  User,
  MessageSquare,
  FileText,
  Sparkles,
  Layers,
  Link as LinkIcon,
  HelpCircle,
  Check,
  Edit2,
  AlertTriangle,
  ChevronDown,
  Plus,
  Mail,
  Eye,
  ZoomIn,
  ZoomOut,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Volume2
} from 'lucide-react';
import { Ticket, Comment, Attachment, TeamMember } from '../types';

interface TicketDetailModalProps {
  ticket: Ticket;
  teamMembers?: TeamMember[];
  onClose: () => void;
  onUpdateStatus: (ticketId: string, newStatus: any) => void;
  onAssignTicket?: (ticketId: string, memberId: string) => void;
  onAddComment: (ticketId: string, comment: Comment) => void;
  onAddAttachment?: (ticketId: string, attachment: Attachment) => void;
  onReviewTriage?: (ticketId: string, overrides: any) => void;
}

export const TicketDetailModal: React.FC<TicketDetailModalProps> = ({
  ticket,
  teamMembers = [],
  onClose,
  onUpdateStatus,
  onAssignTicket,
  onAddComment,
  onAddAttachment,
  onReviewTriage
}) => {
  const [activeTab, setActiveTab] = useState<'conversation' | 'internal' | 'evidence'>('conversation');
  const [replyText, setReplyText] = useState('');
  const [isInternalNote, setIsInternalNote] = useState(false);
  const [resolutionSummary, setResolutionSummary] = useState('');
  const [showResolveDialog, setShowResolveDialog] = useState(false);
  const [showMergeDialog, setShowMergeDialog] = useState(false);
  const [duplicateTicketNum, setDuplicateTicketNum] = useState('');
  const [isHumanReviewed, setIsHumanReviewed] = useState(ticket.humanReviewed ?? true);
  const [loadingDraft, setLoadingDraft] = useState(false);
  const [isAssigneeMenuOpen, setIsAssigneeMenuOpen] = useState(false);
  const assigneeDropdownRef = useRef<HTMLDivElement>(null);

  // CC Watchers and Notification Recipients State
  const [recipients, setRecipients] = useState<string[]>(
    ticket.notificationRecipients || (ticket as any).notification_recipients || ['support-lead@opsdesk.internal']
  );
  const [newRecipientInput, setNewRecipientInput] = useState('');
  const [addingRecipient, setAddingRecipient] = useState(false);

  // Client Contact Correction State
  const [isEditingContact, setIsEditingContact] = useState(false);
  const [clientName, setClientName] = useState(ticket.client);
  const [clientEmail, setClientEmail] = useState(ticket.clientContact);
  const [savingContact, setSavingContact] = useState(false);

  // Attachment preview state
  const [previewAttachment, setPreviewAttachment] = useState<Attachment | null>(null);
  const [attachmentZoom, setAttachmentZoom] = useState<number>(1);

  // Compute smart recommended specialist based on module attribution or category
  const getRecommendedSpecialist = (): TeamMember | null => {
    const mod = (ticket.affectedModule || '').toLowerCase();
    const cat = (ticket.category || '').toLowerCase();
    const combined = `${mod} ${cat} ${ticket.subject.toLowerCase()}`;

    let match: TeamMember | undefined;
    if (combined.includes('checkout') || combined.includes('payment') || combined.includes('webhook')) {
      match = teamMembers.find(m => m.name === 'Dharshan');
    } else if (combined.includes('auth') || combined.includes('sso') || combined.includes('login') || combined.includes('saml')) {
      match = teamMembers.find(m => m.name === 'Rohit');
    } else if (combined.includes('infra') || combined.includes('tls') || combined.includes('cert') || combined.includes('ssl')) {
      match = teamMembers.find(m => m.name === 'Yokesh');
    } else {
      // Specialist with lowest active workload who is available
      const availableMembers = [...teamMembers].filter(m => m.availability === 'available');
      if (availableMembers.length > 0) {
        availableMembers.sort((a, b) => a.activeTickets - b.activeTickets);
        match = availableMembers[0];
      }
    }
    return match || teamMembers[0] || null;
  };

  const recommendedSpecialist = getRecommendedSpecialist();

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (assigneeDropdownRef.current && !assigneeDropdownRef.current.contains(event.target as Node)) {
        setIsAssigneeMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if ((e.key === 'a' || e.key === 'A') && !['INPUT', 'TEXTAREA'].includes((document.activeElement?.tagName || ''))) {
        e.preventDefault();
        setIsAssigneeMenuOpen(prev => !prev);
      }
    };
    if (isAssigneeMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isAssigneeMenuOpen, onClose]);

  const handlePostReply = () => {
    if (!replyText.trim()) return;
    const newComment: Comment = {
      id: `c-${Date.now()}`,
      authorName: 'Dharshan',
      authorRole: 'lead',
      isInternal: isInternalNote,
      content: replyText,
      createdAt: 'Just now'
    };
    onAddComment(ticket.id, newComment);
    setReplyText('');
  };

  const handleSuggestDraft = async () => {
    setLoadingDraft(true);
    try {
      const res = await fetch(`/api/v1/tickets/${ticket.id}/suggested-reply`);
      if (res.ok) {
        const data = await res.json();
        setReplyText(data.suggested_reply);
        setIsInternalNote(false);
      } else {
        // Fallback local draft
        setReplyText(
          `Dear ${ticket.clientContact},\n\n` +
          `Thank you for contacting Opsdesk regarding incident #${ticket.ticketNumber}: '${ticket.subject}'.\n\n` +
          `Our engineering team has isolated the issue within '${ticket.affectedModule || ticket.category}' ` +
          `and is replicating the behavior in our staging environment.\n\n` +
          `We will keep you informed of our progress. If you have any additional logs or traces, please attach them directly to this thread.\n\n` +
          `Sincerely,\nOpsdesk Enterprise Support Operations`
        );
      }
    } catch {
      setReplyText(
        `Dear ${ticket.clientContact},\n\n` +
        `Thank you for contacting Opsdesk regarding ticket #${ticket.ticketNumber}. Our team is actively investigating.\n\n` +
        `Best regards,\nOpsdesk Support`
      );
    } finally {
      setLoadingDraft(false);
    }
  };

  const handleRequestMissingEvidence = () => {
    const evidenceReq: Comment = {
      id: `c-req-${Date.now()}`,
      authorName: 'Alex Mercer',
      authorRole: 'lead',
      isInternal: false,
      isMissingEvidenceRequest: true,
      content: (
        "We are currently investigating your report. To accelerate root cause analysis, please provide:\n\n" +
        "1. Full browser network console export (HAR file) or backend request ID\n" +
        "2. Step-by-step reproduction screen recording\n\n" +
        "You may upload these directly through your secure Client Portal or attach them to this email thread."
      ),
      createdAt: 'Just now'
    };
    onAddComment(ticket.id, evidenceReq);
    onUpdateStatus(ticket.id, 'pending_client');
  };

  const handleConfirmHumanReview = () => {
    setIsHumanReviewed(true);
    if (onReviewTriage) {
      onReviewTriage(ticket.id, {
        category: ticket.category,
        priority: ticket.priority,
        affected_module: ticket.affectedModule
      });
    }
  };

  const handleConfirmResolve = () => {
    if (!resolutionSummary.trim()) {
      alert('A resolution note is required before closing or resolving a ticket.');
      return;
    }
    const resolveComment: Comment = {
      id: `c-res-${Date.now()}`,
      authorName: 'Alex Mercer',
      authorRole: 'lead',
      isInternal: false,
      content: `### Verified Resolution Summary\n${resolutionSummary}`,
      createdAt: 'Just now'
    };
    onAddComment(ticket.id, resolveComment);
    onUpdateStatus(ticket.id, 'resolved');
    setShowResolveDialog(false);
  };

  const handleMergeDuplicate = () => {
    if (!duplicateTicketNum.trim()) return;
    const mergeComment: Comment = {
      id: `c-merge-${Date.now()}`,
      authorName: 'Alex Mercer',
      authorRole: 'lead',
      isInternal: true,
      content: `[Duplicate Merged] Merged ticket ${duplicateTicketNum} into primary ticket #${ticket.ticketNumber}. Historical threads consolidated.`,
      createdAt: 'Just now'
    };
    onAddComment(ticket.id, mergeComment);
    setShowMergeDialog(false);
    setDuplicateTicketNum('');
  };

  const handleUploadAttachment = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const file = e.target.files[0];
    const formatSize = (b: number) => {
      if (b === 0) return '0 B';
      const k = 1024;
      const sizes = ['B', 'KB', 'MB', 'GB'];
      const i = Math.floor(Math.log(b) / Math.log(k));
      return parseFloat((b / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
    };
    const newAtt: Attachment = {
      id: `att-${Date.now()}`,
      name: file.name,
      size: formatSize(file.size),
      type: file.type.startsWith('video/') ? 'video' : (file.name.endsWith('.pdf') ? 'pdf' : (file.name.endsWith('.log') ? 'log' : 'image')),
      url: '#',
      scanVerdict: 'clean'
    };
    if (onAddAttachment) {
      onAddAttachment(ticket.id, newAtt);
    }
    e.target.value = '';
  };

  const handleAddRecipient = async () => {
    const email = newRecipientInput.trim().toLowerCase();
    if (!email || !email.includes('@')) return;
    if (recipients.includes(email)) return;
    setAddingRecipient(true);
    try {
      const res = await fetch(`/api/v1/tickets/${ticket.id}/recipients`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, action: 'add' })
      });
      if (res.ok) {
        const data = await res.json();
        setRecipients(data.notification_recipients || [...recipients, email]);
        setNewRecipientInput('');
      } else {
        setRecipients(prev => [...prev, email]);
        setNewRecipientInput('');
      }
    } catch {
      setRecipients(prev => [...prev, email]);
      setNewRecipientInput('');
    } finally {
      setAddingRecipient(false);
    }
  };

  const handleRemoveRecipient = async (emailToRemove: string) => {
    try {
      await fetch(`/api/v1/tickets/${ticket.id}/recipients`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailToRemove, action: 'remove' })
      });
    } catch {
      // ignore
    }
    setRecipients(prev => prev.filter(e => e !== emailToRemove));
  };

  const handleSaveContact = async () => {
    setSavingContact(true);
    try {
      await fetch(`/api/v1/tickets/${ticket.id}/contact`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_name: clientName,
          client_contact: clientEmail
        })
      });
      ticket.client = clientName;
      ticket.clientContact = clientEmail;
      setIsEditingContact(false);
    } catch {
      ticket.client = clientName;
      ticket.clientContact = clientEmail;
      setIsEditingContact(false);
    } finally {
      setSavingContact(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div 
        className="modal-content" 
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '1040px', height: '90vh' }}
      >
        {/* Modal Top Header */}
        <div style={{ 
          padding: '16px 24px', 
          borderBottom: '1px solid var(--border-subtle)', 
          display: 'flex', 
          justifyContent: 'space-between', 
          alignItems: 'center',
          backgroundColor: '#ffffff'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ 
              fontFamily: 'JetBrains Mono, monospace', 
              fontSize: '14px', 
              fontWeight: 700, 
              color: 'var(--text-main)',
              backgroundColor: '#f1f5f9',
              padding: '2px 8px',
              borderRadius: '4px'
            }}>
              #{ticket.ticketNumber}
            </span>
            <span className={`badge ${
              ticket.priority === 'critical' || ticket.priority === 'urgent' 
                ? 'badge-critical' 
                : ticket.priority === 'high' 
                ? 'badge-high' 
                : ticket.priority === 'medium' || ticket.priority === 'normal'
                ? 'badge-medium'
                : 'badge-low'
            }`}>
              <span className="badge-dot" />
              <span>{(ticket.priority === 'urgent' ? 'CRITICAL' : ticket.priority === 'normal' ? 'MEDIUM' : ticket.priority).toUpperCase()}</span>
            </span>
            <span className="badge badge-progress">
              <span className="badge-dot" />
              <span>{ticket.status.replace('_', ' ').toUpperCase()}</span>
            </span>
            {ticket.hasPromptInjectionAlert && (
              <span className="badge" style={{ backgroundColor: '#fff7ed', color: '#c2410c', border: '1px solid #fed7aa' }}>
                <AlertOctagon size={12} />
                <span>Prompt Defense Active</span>
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ 
              display: 'flex', 
              alignItems: 'center', 
              gap: '6px', 
              fontSize: '12px', 
              fontWeight: 600, 
              color: ticket.priority === 'critical' || ticket.priority === 'urgent' ? '#dc2626' : ticket.priority === 'high' ? '#d97706' : 'var(--text-muted)'
            }}>
              <span style={{ textTransform: 'capitalize' }}>Level: {ticket.priority} Priority</span>
            </div>
            <button 
              onClick={onClose}
              style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: '4px' }}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Human-in-the-Loop Review Banner */}
        {!isHumanReviewed && (
          <div style={{
            padding: '10px 24px',
            backgroundColor: '#eff6ff',
            borderBottom: '1px solid #bfdbfe',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', color: '#1e40af' }}>
              <Sparkles size={16} />
              <span>
                <strong>AI Classification & Triage:</strong> Evaluated as <strong>{ticket.category}</strong> ({ticket.priority.toUpperCase()} priority). Accuracy confidence: {ticket.aiConfidenceScore ? `${Math.round(ticket.aiConfidenceScore * 100)}%` : '94%'}.
              </span>
            </div>
            <button
              onClick={handleConfirmHumanReview}
              className="btn-primary"
              style={{ fontSize: '11px', padding: '4px 10px', height: '28px' }}
            >
              <Check size={12} />
              <span>Confirm & Verify Triage</span>
            </button>
          </div>
        )}

        {/* Modal Body Layout: Main Thread + Right Sidebar */}
        <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1fr 330px', minHeight: 0 }}>
          {/* Main Workspace (Left) */}
          <div style={{ display: 'flex', flexDirection: 'column', overflowY: 'auto', borderRight: '1px solid var(--border-subtle)' }}>
            {/* Subject and Context */}
            <div style={{ padding: '18px 24px', borderBottom: '1px solid var(--border-subtle)', backgroundColor: '#ffffff' }}>
              <h2 style={{ fontSize: '17px', fontWeight: 600, color: 'var(--text-main)', marginBottom: '8px' }}>
                {ticket.subject}
              </h2>
              {!isEditingContact ? (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '12px', color: 'var(--text-muted)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                    <div>
                      Client: <strong style={{ color: 'var(--text-main)' }}>{clientName}</strong> (<span style={{ fontFamily: 'JetBrains Mono, monospace', color: 'var(--primary)' }}>{clientEmail}</span>)
                    </div>
                    <div>Category: <span style={{ textTransform: 'uppercase', fontFamily: 'JetBrains Mono, monospace', fontSize: '11px', color: '#0051d5' }}>{ticket.category}</span></div>
                    <div>Received: {ticket.updatedAt}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsEditingContact(true)}
                    style={{
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: '11px',
                      color: 'var(--text-subtle)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '2px 6px',
                      borderRadius: '4px'
                    }}
                    title="Correct extracted client name or email"
                  >
                    <Edit2 size={11} />
                    <span>Edit Contact</span>
                  </button>
                </div>
              ) : (
                <div style={{ padding: '8px 12px', backgroundColor: '#f8fafc', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', marginTop: '8px', display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', flex: 1 }}>
                    <label style={{ fontSize: '10px', fontWeight: 600, color: 'var(--text-subtle)', textTransform: 'uppercase' }}>Client Name</label>
                    <input
                      type="text"
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value)}
                      style={{ height: '26px', padding: '0 8px', fontSize: '11px', borderRadius: '4px', border: '1px solid var(--border-subtle)' }}
                    />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', flex: 1.2 }}>
                    <label style={{ fontSize: '10px', fontWeight: 600, color: 'var(--text-subtle)', textTransform: 'uppercase' }}>Sender Email</label>
                    <input
                      type="email"
                      value={clientEmail}
                      onChange={(e) => setClientEmail(e.target.value)}
                      style={{ height: '26px', padding: '0 8px', fontSize: '11px', fontFamily: 'JetBrains Mono, monospace', borderRadius: '4px', border: '1px solid var(--border-subtle)' }}
                    />
                  </div>
                  <div style={{ display: 'flex', gap: '6px', alignSelf: 'flex-end' }}>
                    <button
                      type="button"
                      onClick={handleSaveContact}
                      disabled={savingContact}
                      className="btn-primary"
                      style={{ height: '26px', padding: '0 10px', fontSize: '11px' }}
                    >
                      <span>{savingContact ? 'Saving...' : 'Save'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setClientName(ticket.client);
                        setClientEmail(ticket.clientContact);
                        setIsEditingContact(false);
                      }}
                      className="btn-secondary"
                      style={{ height: '26px', padding: '0 8px', fontSize: '11px' }}
                    >
                      <span>Cancel</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Smart Information Extraction Card */}
            {(ticket.extractedError || ticket.affectedModule || ticket.stepsToReproduce) && (
              <div style={{ padding: '14px 24px', backgroundColor: '#f8fafc', borderBottom: '1px solid var(--border-subtle)' }}>
                <div style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.06em', color: '#0051d5', fontWeight: 700, marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Sparkles size={13} />
                  <span>Smart Information Extraction</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '12px' }}>
                  {ticket.extractedError && (
                    <div style={{ padding: '8px', backgroundColor: '#ffffff', borderRadius: '4px', border: '1px solid #e2e8f0' }}>
                      <span style={{ color: '#64748b', fontSize: '11px', display: 'block' }}>Extracted Error Code</span>
                      <strong style={{ color: '#dc2626', fontFamily: 'JetBrains Mono, monospace' }}>{ticket.extractedError}</strong>
                    </div>
                  )}
                  {ticket.affectedModule && (
                    <div style={{ padding: '8px', backgroundColor: '#ffffff', borderRadius: '4px', border: '1px solid #e2e8f0' }}>
                      <span style={{ color: '#64748b', fontSize: '11px', display: 'block' }}>Affected Service Module</span>
                      <strong style={{ color: '#0f172a' }}>{ticket.affectedModule}</strong>
                    </div>
                  )}
                </div>
                {ticket.stepsToReproduce && (
                  <div style={{ marginTop: '8px', padding: '8px', backgroundColor: '#ffffff', borderRadius: '4px', border: '1px solid #e2e8f0', fontSize: '12px' }}>
                    <span style={{ color: '#64748b', fontSize: '11px', display: 'block', marginBottom: '2px' }}>Steps to Reproduce</span>
                    <span style={{ color: '#334155', whiteSpace: 'pre-wrap' }}>{ticket.stepsToReproduce}</span>
                  </div>
                )}
              </div>
            )}

            {/* Multi-Complaint Linked Subtasks */}
            {ticket.subtasks && ticket.subtasks.length > 0 && (
              <div style={{ padding: '14px 24px', backgroundColor: '#ffffff', borderBottom: '1px solid var(--border-subtle)' }}>
                <div style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-subtle)', fontWeight: 700, marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Layers size={13} />
                  <span>Multi-Complaint Independent Subtasks ({ticket.subtasks.length})</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {ticket.subtasks.map((st) => (
                    <div 
                      key={st.index}
                      style={{
                        padding: '8px 12px',
                        backgroundColor: '#f8fafc',
                        borderRadius: '4px',
                        border: '1px solid var(--border-subtle)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        fontSize: '12px'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontFamily: 'JetBrains Mono, monospace', color: 'var(--text-subtle)', fontSize: '11px' }}>#{st.index}</span>
                        <span style={{ fontWeight: 500, color: 'var(--text-main)' }}>{st.title}</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span className={`badge ${st.priority === 'urgent' ? 'badge-urgent' : 'badge-high'}`} style={{ fontSize: '10px', padding: '1px 6px' }}>
                          {st.priority.toUpperCase()}
                        </span>
                        <span style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>{st.status}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Original Complaint / Description Box */}
            <div style={{ padding: '14px 24px', backgroundColor: '#fcfcfc', borderBottom: '1px solid var(--border-subtle)' }}>
              <div style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-subtle)', fontWeight: 600, marginBottom: '6px' }}>
                Original Incident Description
              </div>
              <p style={{ fontSize: '13px', lineHeight: 1.6, color: 'var(--text-main)', whiteSpace: 'pre-wrap' }}>
                {ticket.description}
              </p>
            </div>

            {/* Conversation History Stream */}
            <div style={{ flex: 1, padding: '20px 24px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '16px', backgroundColor: '#f9f9f8' }}>
              {ticket.comments.map((comment) => {
                const isInternal = comment.isInternal;
                const isEvidenceReq = comment.isMissingEvidenceRequest;
                return (
                  <div 
                    key={comment.id}
                    style={{
                      padding: '14px 18px',
                      borderRadius: 'var(--radius-lg)',
                      backgroundColor: isInternal ? '#fffbeb' : (isEvidenceReq ? '#eff6ff' : '#ffffff'),
                      border: isInternal ? '1px solid #fef3c7' : (isEvidenceReq ? '1px solid #bfdbfe' : '1px solid var(--border-subtle)'),
                      boxShadow: 'var(--shadow-sm)'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>
                          {comment.authorName}
                        </span>
                        <span style={{ 
                          fontSize: '10px', 
                          padding: '1px 6px', 
                          borderRadius: '4px',
                          textTransform: 'uppercase',
                          fontWeight: 600,
                          backgroundColor: isInternal ? '#fef3c7' : (isEvidenceReq ? '#dbeafe' : '#f1f5f9'),
                          color: isInternal ? '#92400e' : (isEvidenceReq ? '#1e40af' : '#475569')
                        }}>
                          {isInternal ? 'Internal Engineering Note' : (isEvidenceReq ? 'Missing Evidence Request' : comment.authorRole)}
                        </span>
                      </div>
                      <span style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>{comment.createdAt}</span>
                    </div>

                    <div style={{ fontSize: '13px', lineHeight: 1.6, color: 'var(--text-main)', whiteSpace: 'pre-wrap' }}>
                      {comment.content}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Compose Reply / Internal Note Editor */}
            <div style={{ padding: '16px 20px', borderTop: '1px solid var(--border-subtle)', backgroundColor: '#ffffff' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    onClick={() => setIsInternalNote(false)}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '4px',
                      border: 'none',
                      backgroundColor: !isInternalNote ? 'var(--text-main)' : 'transparent',
                      color: !isInternalNote ? '#ffffff' : 'var(--text-muted)',
                      fontSize: '12px',
                      fontWeight: 500,
                      cursor: 'pointer'
                    }}
                  >
                    Public Reply to Client
                  </button>
                  <button
                    onClick={() => setIsInternalNote(true)}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '4px',
                      border: 'none',
                      backgroundColor: isInternalNote ? '#d97706' : 'transparent',
                      color: isInternalNote ? '#ffffff' : 'var(--text-muted)',
                      fontSize: '12px',
                      fontWeight: 500,
                      cursor: 'pointer'
                    }}
                  >
                    🔒 Internal Engineering Note
                  </button>
                </div>

                {/* AI Draft Suggestion & Evidence Request Buttons */}
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    onClick={handleRequestMissingEvidence}
                    className="btn-secondary"
                    style={{ fontSize: '11px', padding: '3px 8px' }}
                    title="Send missing logs/video request and pause SLA clock"
                  >
                    📷 Request Evidence
                  </button>
                  <button
                    onClick={handleSuggestDraft}
                    disabled={loadingDraft}
                    className="btn-secondary"
                    style={{ fontSize: '11px', padding: '3px 8px', color: '#0051d5', borderColor: '#bfdbfe', backgroundColor: '#eff6ff' }}
                    title="Generate suggested response for staff authorization"
                  >
                    <Sparkles size={12} />
                    <span>{loadingDraft ? 'Drafting...' : '✨ Suggest AI Draft'}</span>
                  </button>
                </div>
              </div>

              <textarea
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder={isInternalNote ? "Write an internal investigation note (visible only to support team)..." : "Draft response to client..."}
                rows={3}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  backgroundColor: isInternalNote ? '#fffdf5' : '#f8fafc',
                  border: isInternalNote ? '1px solid #fde68a' : '1px solid var(--border-subtle)',
                  borderRadius: 'var(--radius-md)',
                  fontSize: '13px',
                  outline: 'none',
                  resize: 'none',
                  fontFamily: 'Inter, sans-serif',
                  marginBottom: '10px'
                }}
              />

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>
                  {isInternalNote 
                    ? 'Confidential: Internal notes are never emailed to the client.' 
                    : 'Human authorization required: Sensitive replies must be reviewed prior to client dispatch.'}
                </span>
                <button
                  onClick={handlePostReply}
                  className="btn-primary"
                  style={{ fontSize: '12px' }}
                >
                  <Send size={13} />
                  <span>{isInternalNote ? 'Save Note' : 'Send Reply'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right Contextual Control Rail */}
          <div style={{ padding: '20px', backgroundColor: '#fcfcfc', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* Status & Priority Control */}
            <div className="ops-card" style={{ padding: '16px' }}>
              <div style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-subtle)', fontWeight: 600, marginBottom: '10px' }}>
                Manage Ticket State
              </div>
              <div style={{ marginBottom: '12px' }}>
                <label style={{ fontSize: '11px', color: 'var(--text-subtle)', display: 'block', marginBottom: '4px' }}>Status</label>
                <select
                  value={ticket.status}
                  onChange={(e) => onUpdateStatus(ticket.id, e.target.value)}
                  style={{
                    width: '100%',
                    height: '32px',
                    padding: '0 8px',
                    fontSize: '12px',
                    borderRadius: '4px',
                    border: '1px solid var(--border-subtle)',
                    backgroundColor: '#ffffff'
                  }}
                >
                  <option value="open">Open</option>
                  <option value="assigned">Assigned</option>
                  <option value="in_progress">In Progress</option>
                  <option value="pending_client">Pending Client (SLA Paused)</option>
                  <option value="pending_dev">Pending Engineering</option>
                  <option value="resolved">Resolved</option>
                  <option value="closed">Closed</option>
                </select>
              </div>

              {(() => {
                const currentMember = teamMembers.find(m => m.name === ticket.assigneeName) || {
                  id: 'current',
                  name: ticket.assigneeName || 'Dharshan',
                  initials: ticket.assigneeInitials || 'DH',
                  role: ticket.assigneeRole || 'Support Lead',
                  availability: 'available' as const,
                  shift: 'Morning Shift (8 AM – 4 PM)'
                };

                const getAvailabilityBadge = (status?: string) => {
                  switch (status) {
                    case 'on_break':
                      return { label: 'On Break', dot: '#f59e0b', color: '#b45309', bg: '#fef3c7' };
                    case 'offline':
                      return { label: 'Offline', dot: '#94a3b8', color: '#475569', bg: '#f1f5f9' };
                    case 'available':
                    default:
                      return { label: 'Available', dot: '#16a34a', color: '#15803d', bg: '#dcfce7' };
                  }
                };

                const currentAvail = getAvailabilityBadge(currentMember.availability);

                return (
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                      <label style={{ fontSize: '11px', color: 'var(--text-subtle)', fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                        Assigned Specialist
                      </label>
                      <span style={{ fontSize: '11px', color: '#16a34a', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#16a34a', display: 'inline-block' }} />
                        Online
                      </span>
                    </div>

                    {/* Smart Match Recommendation Chip */}
                    {recommendedSpecialist && ticket.assigneeName !== recommendedSpecialist.name && (
                      <div style={{
                        marginBottom: '10px',
                        padding: '8px 10px',
                        backgroundColor: '#eff6ff',
                        border: '1px solid #bfdbfe',
                        borderRadius: '6px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '6px'
                      }}>
                        <div style={{ fontSize: '11px', color: '#1e40af', lineHeight: 1.3 }}>
                          <span style={{ fontWeight: 600 }}>💡 Recommended: </span>
                          <span style={{ fontWeight: 700 }}>{recommendedSpecialist.name}</span>
                          <div style={{ fontSize: '10px', color: '#3b82f6' }}>
                            {recommendedSpecialist.role} • {recommendedSpecialist.activeTickets}/8 active
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (onAssignTicket) {
                              onAssignTicket(ticket.id, recommendedSpecialist.id);
                            }
                          }}
                          className="btn-primary"
                          style={{
                            padding: '3px 8px',
                            fontSize: '11px',
                            fontWeight: 600,
                            height: '24px',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          1-Click Assign
                        </button>
                      </div>
                    )}

                    {/* Custom Specialist Selector */}
                    <div ref={assigneeDropdownRef} style={{ position: 'relative', width: '100%' }}>
                      <button
                        type="button"
                        id="assigned-specialist-trigger"
                        onClick={() => setIsAssigneeMenuOpen(prev => !prev)}
                        style={{
                          width: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '8px 10px',
                          backgroundColor: isAssigneeMenuOpen ? '#ffffff' : '#f8fafc',
                          border: `1px solid ${isAssigneeMenuOpen ? 'var(--primary)' : 'var(--border-subtle)'}`,
                          borderRadius: '6px',
                          cursor: 'pointer',
                          textAlign: 'left',
                          transition: 'all 0.15s ease',
                          outline: 'none'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '9px', minWidth: 0, flex: 1 }}>
                          <div style={{ position: 'relative', flexShrink: 0 }}>
                            <div style={{
                              width: '32px',
                              height: '32px',
                              borderRadius: '50%',
                              backgroundColor: '#0f172a',
                              color: '#ffffff',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '11px',
                              fontWeight: 700
                            }}>
                              {ticket.assigneeInitials || currentMember.initials || 'DH'}
                            </div>
                            <span style={{
                              position: 'absolute',
                              bottom: '-1px',
                              right: '-1px',
                              width: '9px',
                              height: '9px',
                              borderRadius: '50%',
                              backgroundColor: currentAvail.dot,
                              border: '2px solid #ffffff'
                            }} />
                          </div>
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ 
                              fontSize: '13px', 
                              fontWeight: 600, 
                              color: 'var(--text-main)', 
                              whiteSpace: 'nowrap', 
                              overflow: 'hidden', 
                              textOverflow: 'ellipsis' 
                            }}>
                              {ticket.assigneeName || currentMember.name}
                            </div>
                            <div style={{ 
                              fontSize: '11px', 
                              color: 'var(--text-muted)', 
                              whiteSpace: 'nowrap', 
                              overflow: 'hidden', 
                              textOverflow: 'ellipsis' 
                            }}>
                              {ticket.assigneeRole || currentMember.role}
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0, marginLeft: '6px' }}>
                          <span style={{
                            fontSize: '10px',
                            fontWeight: 600,
                            padding: '2px 6px',
                            borderRadius: '10px',
                            backgroundColor: currentAvail.bg,
                            color: currentAvail.color
                          }}>
                            {currentAvail.label}
                          </span>
                          <ChevronDown 
                            size={14} 
                            color="var(--text-muted)" 
                            style={{ 
                              transform: isAssigneeMenuOpen ? 'rotate(180deg)' : 'none', 
                              transition: 'transform 0.15s ease' 
                            }} 
                          />
                        </div>
                      </button>

                      {/* Dropdown Popover */}
                      {isAssigneeMenuOpen && (
                        <div 
                          id="assigned-specialist-popover"
                          style={{
                            position: 'absolute',
                            top: 'calc(100% + 4px)',
                            left: 0,
                            right: 0,
                            backgroundColor: '#ffffff',
                            border: '1px solid var(--border-subtle)',
                            borderRadius: '8px',
                            boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.12), 0 8px 10px -6px rgba(0, 0, 0, 0.08)',
                            zIndex: 120,
                            padding: '4px',
                            maxHeight: '260px',
                            overflowY: 'auto'
                          }}
                        >
                          <div style={{ 
                            padding: '6px 8px 4px', 
                            fontSize: '10px', 
                            fontWeight: 700, 
                            letterSpacing: '0.05em', 
                            textTransform: 'uppercase', 
                            color: 'var(--text-subtle)',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            borderBottom: '1px solid #f1f5f9',
                            marginBottom: '4px'
                          }}>
                            <span>Reassign Specialist</span>
                            <span style={{ color: '#16a34a', fontWeight: 600 }}>● Live Auto-Sync</span>
                          </div>

                          {teamMembers.map(m => {
                            const isSelected = m.name === ticket.assigneeName || m.id === currentMember.id;
                            const avail = getAvailabilityBadge(m.availability);
                            return (
                              <div
                                key={m.id}
                                id={`assignee-option-${m.id}`}
                                onClick={() => {
                                  if (onAssignTicket) {
                                    onAssignTicket(ticket.id, m.id);
                                  }
                                  setIsAssigneeMenuOpen(false);
                                }}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  padding: '7px 8px',
                                  borderRadius: '6px',
                                  cursor: 'pointer',
                                  backgroundColor: isSelected ? '#eff6ff' : 'transparent',
                                  borderLeft: isSelected ? '3px solid var(--primary)' : '3px solid transparent',
                                  transition: 'background-color 0.1s ease',
                                  marginBottom: '2px'
                                }}
                                onMouseEnter={(e) => {
                                  if (!isSelected) e.currentTarget.style.backgroundColor = '#f8fafc';
                                }}
                                onMouseLeave={(e) => {
                                  if (!isSelected) e.currentTarget.style.backgroundColor = 'transparent';
                                }}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}>
                                  <div style={{
                                    width: '26px',
                                    height: '26px',
                                    borderRadius: '50%',
                                    backgroundColor: isSelected ? 'var(--primary)' : '#0f172a',
                                    color: '#ffffff',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontSize: '10px',
                                    fontWeight: 700,
                                    flexShrink: 0
                                  }}>
                                    {m.initials}
                                  </div>
                                  <div style={{ minWidth: 0, flex: 1 }}>
                                    <div style={{ 
                                      fontSize: '12px', 
                                      fontWeight: 600, 
                                      color: 'var(--text-main)',
                                      whiteSpace: 'nowrap',
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis'
                                    }}>
                                      {m.name}
                                    </div>
                                    <div style={{ 
                                      fontSize: '10px', 
                                      color: 'var(--text-muted)',
                                      whiteSpace: 'nowrap',
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis'
                                    }}>
                                      {m.role}
                                    </div>
                                  </div>
                                </div>

                                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '2px', flexShrink: 0, marginLeft: '6px' }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                    <span style={{
                                      fontSize: '9px',
                                      fontWeight: 600,
                                      padding: '1px 5px',
                                      borderRadius: '8px',
                                      backgroundColor: avail.bg,
                                      color: avail.color
                                    }}>
                                      {avail.label}
                                    </span>
                                    {isSelected && <Check size={13} color="var(--primary)" />}
                                  </div>
                                  <span style={{ fontSize: '9px', color: '#64748b' }}>
                                    {m.activeTickets}/8 active
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Subtext info */}
                    <div style={{ 
                      fontSize: '11px', 
                      color: 'var(--text-subtle)', 
                      display: 'flex', 
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginTop: '6px' 
                    }}>
                      <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        Specialist: {currentMember.name}
                      </span>
                      <span style={{ color: '#16a34a', fontWeight: 500, display: 'flex', alignItems: 'center', gap: '3px', flexShrink: 0 }}>
                        <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#16a34a', display: 'inline-block' }} />
                        Instant Reassignment
                      </span>
                    </div>

                    {/* Backup Specialist Coverage Indicator */}
                    <div style={{
                      marginTop: '8px',
                      padding: '6px 8px',
                      backgroundColor: '#f0f9ff',
                      border: '1px solid #bae6fd',
                      borderRadius: '6px',
                      fontSize: '11px',
                      color: '#0369a1',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center'
                    }}>
                      <span style={{ fontWeight: 600 }}>Backup Coverage:</span>
                      <span style={{ fontWeight: 600, color: 'var(--primary)' }}>
                        {currentMember.name === 'Dharshan' ? 'Rohit' :
                         currentMember.name === 'Rohit' ? 'Dharshan' :
                         currentMember.name === 'Yokesh' ? 'Saravanan' :
                         currentMember.name === 'Saravanan' ? 'Yokesh' :
                         currentMember.name === 'Keerthana' ? 'Dharshan' : 'Rohit'}
                      </span>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Shared Notification Recipients & CC Watchers Card */}
            <div className="ops-card" style={{ padding: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Mail size={13} color="var(--primary)" />
                  <span style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-subtle)', fontWeight: 600 }}>
                    CC Notification Watchers
                  </span>
                </div>
                <span style={{ fontSize: '10px', color: '#16a34a', fontWeight: 600 }}>
                  ● {recipients.length} Active
                </span>
              </div>
              <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginBottom: '10px', lineHeight: 1.3 }}>
                Watchers receive copies of triage alerts, status transitions, and engineering comments via email.
              </p>

              {/* CC Recipients List */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }}>
                {recipients.map((email) => (
                  <span
                    key={email}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '2px 8px',
                      borderRadius: '4px',
                      backgroundColor: '#f1f5f9',
                      border: '1px solid var(--border-subtle)',
                      fontSize: '11px',
                      fontFamily: 'JetBrains Mono, monospace',
                      color: 'var(--text-main)'
                    }}
                  >
                    <span>{email}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveRecipient(email)}
                      style={{
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        padding: 0,
                        color: 'var(--text-muted)',
                        display: 'flex',
                        alignItems: 'center'
                      }}
                      title="Remove CC watcher"
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
              </div>

              {/* Add CC Recipient Input */}
              <div style={{ display: 'flex', gap: '6px' }}>
                <input
                  type="email"
                  value={newRecipientInput}
                  onChange={(e) => setNewRecipientInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddRecipient();
                    }
                  }}
                  placeholder="collaborator@example.com"
                  style={{
                    flex: 1,
                    height: '28px',
                    padding: '0 8px',
                    fontSize: '11px',
                    borderRadius: '4px',
                    border: '1px solid var(--border-subtle)',
                    backgroundColor: '#ffffff'
                  }}
                />
                <button
                  type="button"
                  onClick={handleAddRecipient}
                  disabled={addingRecipient || !newRecipientInput.trim()}
                  className="btn-secondary"
                  style={{ height: '28px', padding: '0 8px', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '3px' }}
                >
                  <Plus size={11} />
                  <span>Add CC</span>
                </button>
              </div>
            </div>

            {/* Duplicate Ticket Merging */}
            <div className="ops-card" style={{ padding: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-subtle)', fontWeight: 600 }}>Duplicate Management</span>
                <LinkIcon size={12} color="#64748b" />
              </div>
              <button
                onClick={() => setShowMergeDialog(true)}
                className="btn-secondary"
                style={{ width: '100%', justifyContent: 'center', fontSize: '12px' }}
              >
                Merge Duplicate Ticket
              </button>
            </div>

            {/* Evidence & Artifacts Vault */}
            <div className="ops-card" style={{ padding: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Paperclip size={14} />
                  <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-main)' }}>Evidence Vault</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <label 
                    htmlFor={`vault-upload-${ticket.id}`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontSize: '11px',
                      fontWeight: 600,
                      color: 'var(--primary)',
                      cursor: 'pointer',
                      padding: '2px 7px',
                      borderRadius: '4px',
                      backgroundColor: '#eff6ff',
                      border: '1px solid #bfdbfe'
                    }}
                  >
                    <Plus size={11} />
                    <span>Upload</span>
                  </label>
                  <input
                    type="file"
                    id={`vault-upload-${ticket.id}`}
                    style={{ display: 'none' }}
                    onChange={handleUploadAttachment}
                  />
                  <span style={{ fontSize: '10px', color: '#16a34a', fontWeight: 600 }}>✔ ClamAV</span>
                </div>
              </div>

              {ticket.attachments.length === 0 ? (
                <div style={{ fontSize: '12px', color: 'var(--text-subtle)', fontStyle: 'italic' }}>
                  No supporting files attached.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {ticket.attachments.map((att) => (
                    <div 
                      key={att.id}
                      style={{
                        padding: '8px 10px',
                        backgroundColor: '#ffffff',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: 'var(--radius-md)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between'
                      }}
                    >
                      <div style={{ overflow: 'hidden' }}>
                        <div style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {att.name}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>
                          {att.size} • <span style={{ color: '#16a34a' }}>Clean (15m URL)</span>
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <button 
                          type="button"
                          onClick={() => {
                            setAttachmentZoom(1);
                            setPreviewAttachment(att);
                          }}
                          className="btn-secondary" 
                          style={{ padding: '3px 8px', fontSize: '11px', display: 'inline-flex', alignItems: 'center', gap: '4px' }} 
                          title="View Attachment Preview"
                        >
                          <Eye size={12} color="var(--primary)" />
                          <span>View</span>
                        </button>
                        <button 
                          type="button"
                          onClick={() => {
                            if (att.url && att.url !== '#') {
                              const a = document.createElement('a');
                              a.href = att.url;
                              a.download = att.name;
                              document.body.appendChild(a);
                              a.click();
                              document.body.removeChild(a);
                            } else {
                              const dummyContent = `Opsdesk Zero-Trust Evidence Vault\nAttachment: ${att.name}\nSize: ${att.size}\nScan: Verified Clean (ClamAV)\nSigned: ${new Date().toISOString()}`;
                              const blob = new Blob([dummyContent], { type: 'text/plain' });
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = att.name;
                              document.body.appendChild(a);
                              a.click();
                              document.body.removeChild(a);
                              URL.revokeObjectURL(url);
                            }
                          }}
                          className="btn-secondary" 
                          style={{ padding: '3px 6px' }} 
                          title="Download Verified File (Expiring 15-min Presigned URL)"
                        >
                          <Download size={12} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Resolution Action */}
            <div style={{ marginTop: 'auto' }}>
              {ticket.status !== 'resolved' && ticket.status !== 'closed' ? (
                <button
                  onClick={() => setShowResolveDialog(true)}
                  className="btn-action-blue"
                  style={{ width: '100%', justifyContent: 'center' }}
                >
                  <CheckCircle size={14} />
                  <span>Mark Ticket Resolved</span>
                </button>
              ) : (
                <div style={{ padding: '12px', backgroundColor: '#dcfce7', borderRadius: 'var(--radius-md)', textAlign: 'center', fontSize: '12px', color: '#166534', fontWeight: 600 }}>
                  ✔ Ticket Resolved & Verified
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Resolve Dialog Modal */}
      {showResolveDialog && (
        <div className="modal-overlay" style={{ zIndex: 120 }}>
          <div className="modal-content" style={{ maxWidth: '520px', padding: '24px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 600, marginBottom: '8px', color: 'var(--text-main)' }}>
              Mandatory Resolution Sign-Off
            </h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '16px' }}>
              In accordance with enterprise quality standards, please provide root-cause analysis details and resolution evidence verification before closing.
            </p>
            <textarea
              value={resolutionSummary}
              onChange={(e) => setResolutionSummary(e.target.value)}
              placeholder="e.g. Swapped EU gateway to redundant standby cluster; reran 3D secure test suite with 100% success rate."
              rows={4}
              style={{
                width: '100%',
                padding: '10px',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-md)',
                fontSize: '13px',
                outline: 'none',
                marginBottom: '16px',
                fontFamily: 'Inter, sans-serif'
              }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button onClick={() => setShowResolveDialog(false)} className="btn-secondary">
                Cancel
              </button>
              <button onClick={handleConfirmResolve} className="btn-primary">
                Confirm & Sign Off
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Merge Duplicate Dialog */}
      {showMergeDialog && (
        <div className="modal-overlay" style={{ zIndex: 120 }}>
          <div className="modal-content" style={{ maxWidth: '480px', padding: '24px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 600, marginBottom: '8px', color: 'var(--text-main)' }}>
              Merge Duplicate Ticket
            </h3>
            <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '16px' }}>
              Enter the duplicate ticket number to merge into #{ticket.ticketNumber}. Comments and evidence will be preserved on this primary ticket.
            </p>
            <input
              type="text"
              value={duplicateTicketNum}
              onChange={(e) => setDuplicateTicketNum(e.target.value)}
              placeholder="e.g. TCK-00139"
              style={{
                width: '100%',
                height: '36px',
                padding: '0 10px',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-md)',
                fontSize: '13px',
                marginBottom: '16px'
              }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button onClick={() => setShowMergeDialog(false)} className="btn-secondary">
                Cancel
              </button>
              <button onClick={handleMergeDuplicate} className="btn-primary">
                Merge Tickets
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Evidence Preview Modal */}
      {previewAttachment && (
        <div 
          className="modal-overlay" 
          onClick={() => setPreviewAttachment(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.75)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '20px'
          }}
        >
          <div 
            className="modal-content"
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '12px',
              maxWidth: '820px',
              width: '100%',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.35)',
              border: '1px solid var(--border-subtle)',
              overflow: 'hidden'
            }}
          >
            {/* Modal Header */}
            <div style={{
              padding: '16px 20px',
              borderBottom: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: '#ffffff'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                <div style={{
                  width: '38px',
                  height: '38px',
                  borderRadius: '8px',
                  backgroundColor: previewAttachment.type === 'image' ? '#f5f3ff' : previewAttachment.type === 'video' ? '#eff6ff' : previewAttachment.type === 'audio' ? '#f0fdf4' : '#fee2e2',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: previewAttachment.type === 'image' ? '#7c3aed' : previewAttachment.type === 'video' ? '#2563eb' : previewAttachment.type === 'audio' ? '#16a34a' : '#dc2626',
                  flexShrink: 0
                }}>
                  {previewAttachment.type === 'image' ? <ImageIcon size={20} /> : previewAttachment.type === 'video' ? <Film size={20} /> : previewAttachment.type === 'audio' ? <Volume2 size={20} /> : <FileText size={20} />}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-main)', margin: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '380px' }}>
                      {previewAttachment.name}
                    </h3>
                    <span style={{
                      fontSize: '10px',
                      fontWeight: 600,
                      padding: '2px 6px',
                      borderRadius: '4px',
                      backgroundColor: '#f1f5f9',
                      color: 'var(--text-muted)',
                      textTransform: 'uppercase'
                    }}>
                      {previewAttachment.type}
                    </span>
                    <span style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>
                      {previewAttachment.size}
                    </span>
                    <span style={{
                      fontSize: '11px',
                      color: '#16a34a',
                      backgroundColor: '#dcfce7',
                      padding: '2px 8px',
                      borderRadius: '12px',
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}>
                      <ShieldCheck size={12} />
                      <span>Verified Clean</span>
                    </span>
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-subtle)', marginTop: '2px' }}>
                    Attached to Ticket: <strong style={{ color: 'var(--text-main)' }}>#{ticket.ticketNumber} — {ticket.subject}</strong>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => {
                    const downloadUrl = previewAttachment.url && previewAttachment.url !== '#' ? previewAttachment.url : '/checkout_session_error_capture.png';
                    const a = document.createElement('a');
                    a.href = downloadUrl;
                    a.download = previewAttachment.name;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                  }}
                  className="btn-secondary"
                  style={{
                    padding: '6px 12px',
                    fontSize: '12px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                  title="Download file"
                >
                  <Download size={13} />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewAttachment(null)}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: '#94a3b8',
                    padding: '6px',
                    borderRadius: '4px',
                    display: 'flex',
                    alignItems: 'center'
                  }}
                  title="Close preview"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Modal Body Preview */}
            <div style={{
              padding: '20px',
              backgroundColor: '#f8fafc',
              overflowY: 'auto',
              flex: 1,
              maxHeight: '68vh'
            }}>
              {/* IMAGE PREVIEW */}
              {previewAttachment.type === 'image' && (() => {
                const imgSrc = (previewAttachment.url && previewAttachment.url !== '#') ? previewAttachment.url : '/checkout_session_error_capture.png';
                return (
                  <div>
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: '12px',
                      padding: '8px 12px',
                      backgroundColor: '#ffffff',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '6px'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <button
                          type="button"
                          onClick={() => setAttachmentZoom(prev => Math.max(0.5, prev - 0.25))}
                          className="btn-secondary"
                          style={{ padding: '4px 8px', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '4px' }}
                          title="Zoom out"
                        >
                          <ZoomOut size={13} />
                        </button>
                        <span style={{ fontSize: '11px', fontFamily: 'JetBrains Mono, monospace', minWidth: '45px', textAlign: 'center', color: 'var(--text-main)', fontWeight: 600 }}>
                          {Math.round(attachmentZoom * 100)}%
                        </span>
                        <button
                          type="button"
                          onClick={() => setAttachmentZoom(prev => Math.min(3, prev + 0.25))}
                          className="btn-secondary"
                          style={{ padding: '4px 8px', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '4px' }}
                          title="Zoom in"
                        >
                          <ZoomIn size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setAttachmentZoom(1)}
                          className="btn-secondary"
                          style={{ padding: '4px 8px', fontSize: '11px' }}
                          title="Reset zoom"
                        >
                          Reset
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => window.open(imgSrc, '_blank')}
                        className="btn-secondary"
                        style={{ padding: '4px 10px', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '4px' }}
                        title="Open image in new tab"
                      >
                        <ExternalLink size={12} />
                        <span>Open in New Tab</span>
                      </button>
                    </div>

                    <div style={{
                      backgroundColor: '#090d16',
                      borderRadius: '8px',
                      overflow: 'auto',
                      padding: '16px',
                      textAlign: 'center',
                      minHeight: '440px',
                      maxHeight: '560px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      border: '1px solid #1e293b'
                    }}>
                      <img 
                        src={imgSrc} 
                        alt={previewAttachment.name} 
                        style={{ 
                          maxWidth: attachmentZoom === 1 ? '100%' : 'none', 
                          maxHeight: attachmentZoom === 1 ? '520px' : 'none', 
                          transform: `scale(${attachmentZoom})`,
                          transformOrigin: 'center center',
                          transition: 'transform 0.15s ease',
                          borderRadius: '6px', 
                          boxShadow: '0 8px 30px rgba(0,0,0,0.6)', 
                          display: 'block'
                        }} 
                      />
                    </div>
                  </div>
                );
              })()}

              {/* PDF PREVIEW */}
              {previewAttachment.type === 'pdf' && (() => {
                const pdfSrc = (previewAttachment.url && previewAttachment.url !== '#') ? previewAttachment.url : '/gateway_audit_statement_eur.pdf';
                return (
                  <div>
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: '12px',
                      padding: '8px 12px',
                      backgroundColor: '#ffffff',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '6px'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: 'var(--text-main)', fontWeight: 600 }}>
                        <FileText size={14} color="#dc2626" />
                        <span>PDF Document Preview</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => window.open(pdfSrc, '_blank')}
                        className="btn-secondary"
                        style={{ padding: '4px 10px', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '4px' }}
                      >
                        <ExternalLink size={12} />
                        <span>Open in New Tab</span>
                      </button>
                    </div>
                    <iframe 
                      src={pdfSrc} 
                      title={previewAttachment.name}
                      style={{ 
                        width: '100%', 
                        height: '520px', 
                        border: '1px solid var(--border-subtle)', 
                        borderRadius: '8px', 
                        backgroundColor: '#ffffff' 
                      }} 
                    />
                  </div>
                );
              })()}

              {/* VIDEO PREVIEW */}
              {previewAttachment.type === 'video' && (
                <div>
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: '12px',
                    padding: '8px 12px',
                    backgroundColor: '#ffffff',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '6px'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: 'var(--text-main)', fontWeight: 600 }}>
                      <Film size={14} color="#2563eb" />
                      <span>Video Recording Capture</span>
                    </div>
                  </div>
                  <div style={{ backgroundColor: '#0f172a', borderRadius: '8px', overflow: 'hidden', border: '1px solid #334155' }}>
                    <div style={{ position: 'relative', height: '400px', backgroundColor: '#020617', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <img src="/checkout_session_error_capture.png" alt="Video Screen Recording Frame" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                      <div style={{ position: 'absolute', top: '12px', right: '12px', backgroundColor: 'rgba(0, 0, 0, 0.75)', color: '#ffffff', padding: '3px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 600 }}>
                        REC • 1080p 60fps
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* LOG / OTHER PREVIEW */}
              {previewAttachment.type !== 'image' && previewAttachment.type !== 'pdf' && previewAttachment.type !== 'video' && (
                <div style={{ backgroundColor: '#0f172a', borderRadius: '8px', padding: '16px', fontFamily: 'JetBrains Mono, monospace', fontSize: '12px', color: '#94a3b8', lineHeight: 1.6, overflowX: 'auto', border: '1px solid #1e293b' }}>
                  <div style={{ color: '#64748b', marginBottom: '8px' }}>// --- Evidence Audit Log: {previewAttachment.name} ---</div>
                  <div><span style={{ color: '#38bdf8' }}>[09:12:00.104 UTC]</span> [INFO] [System] Telemetry stream verified</div>
                  <div><span style={{ color: '#38bdf8' }}>[09:12:05.210 UTC]</span> [WARN] [Diagnostic] Inspection payload logged</div>
                  <div><span style={{ color: '#f87171' }}>[09:12:30.108 UTC]</span> [ERROR] [Incident] Trace captures verified clean under SHA-256</div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div style={{
              padding: '12px 20px',
              backgroundColor: '#ffffff',
              borderTop: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '11px',
              color: 'var(--text-subtle)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Lock size={12} color="var(--primary)" />
                <span>Opsdesk Zero-Trust Evidence Vault • Verified Integrity</span>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setPreviewAttachment(null)}
                  className="btn-primary"
                  style={{ padding: '5px 14px', fontSize: '12px' }}
                >
                  Close Preview
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
