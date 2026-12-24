import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { X, Send, Paperclip, Download, ShieldAlert, Save, Trash2, Calendar, Clock, AlertOctagon } from 'lucide-react';
import { apiFetch, Severity, TicketRow, WorkflowStatusItem } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useModalEntrance } from '../lib/motion';
import {
  computeLiveSlaState,
  formatMinutesLabel,
  inferBestUnit,
  minutesToUnitValue,
  type SlaUnit,
  unitValueToMinutes,
  useLiveNow,
} from '../lib/sla';
import { SlaBadge, SlaTimerInput } from './SlaControls';

interface TicketDetailDrawerProps {
  ticketId: string;
  onClose: () => void;
  onChanged?: () => void;
}

export const TicketDetailDrawer: React.FC<TicketDetailDrawerProps> = ({
  ticketId,
  onClose,
  onChanged,
}) => {
  const { user, hasPermission } = useAuth();
  const modalRef = useModalEntrance();
  const queryClient = useQueryClient();
  const isClient = user?.role.dashboard_archetype === 'client';

  const { data: detailRes, refetch } = useQuery({
    queryKey: ['ticket-detail', ticketId],
    queryFn: () => apiFetch<{ ticket: TicketRow }>(`/tickets/${ticketId}`),
  });
  const ticket = detailRes?.ticket;

  const { data: schema } = useQuery({
    queryKey: ['ticket-schema', ticket?.project.id],
    queryFn: () =>
      apiFetch<{
        modules: Array<{ id: string; name: string }>;
        categories: Array<{ id: string; name: string }>;
        statuses: WorkflowStatusItem[];
        assignable_users: Array<{ id: string; name: string; role: string }>;
        sla_minutes?: Record<Severity, number> | null;
        capabilities?: { can_set_sla?: boolean };
      }>(`/projects/${ticket!.project.id}/ticket-schema`),
    enabled: Boolean(ticket?.project.id),
  });

  const [statusId, setStatusId] = useState('');
  const [moduleId, setModuleId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [severity, setSeverity] = useState<Severity>('medium');
  const [ownerId, setOwnerId] = useState('');
  const [deadlineDate, setDeadlineDate] = useState('');
  const [slaEnabled, setSlaEnabled] = useState(false);
  const [slaValueInput, setSlaValueInput] = useState('');
  const [slaUnitInput, setSlaUnitInput] = useState<SlaUnit>('hours');
  const [bsBrief, setBsBrief] = useState('');
  const [remarks, setRemarks] = useState('');
  const [clientNote, setClientNote] = useState('');
  const [isBlocked, setIsBlocked] = useState(false);
  const [blockerReason, setBlockerReason] = useState('');
  const [commentText, setCommentText] = useState('');
  const [commentVisibility, setCommentVisibility] = useState<'client_public' | 'bs_internal' | 'dev_internal'>('client_public');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (ticket) {
      setStatusId(ticket.status.id);
      setModuleId(ticket.module?.id || '');
      setCategoryId(ticket.category?.id || '');
      setSeverity(ticket.severity);
      setOwnerId(ticket.action_owner?.id || '');
      setDeadlineDate(ticket.deadline_date || '');
      setSlaEnabled(Boolean(ticket.sla?.enabled));
      const bestUnit = inferBestUnit([ticket.sla?.minutes]);
      setSlaUnitInput(bestUnit);
      setSlaValueInput(minutesToUnitValue(ticket.sla?.minutes, bestUnit));
      setBsBrief(ticket.bs_translated_brief || '');
      setRemarks(ticket.remarks || '');
      setClientNote(ticket.client_status_note || '');
      setIsBlocked(ticket.is_blocked);
      setBlockerReason(ticket.blocker_reason || '');
    }
  }, [ticket]);

  const nowMs = useLiveNow(Boolean(!isClient && ticket?.sla?.enabled && !ticket?.status.is_closed), 1000);
  const liveSla = ticket && !isClient ? computeLiveSlaState(ticket.sla, ticket.status.is_closed, nowMs) : null;

  const handleSaveTriage = async () => {
    if (!ticket) return;
    setError('');
    setSaving(true);
    try {
      const canSetSla = Boolean(schema?.capabilities?.can_set_sla);
      const parsedSlaMins = unitValueToMinutes(slaValueInput, slaUnitInput);
      const sevSlaMins = schema?.sla_minutes?.[severity] ?? null;
      await apiFetch(`/tickets/${ticket.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status_id: statusId || undefined,
          module_id: moduleId || undefined,
          category_id: categoryId || undefined,
          severity,
          action_owner_id: ownerId || undefined,
          deadline_date: deadlineDate || undefined,
          ...(canSetSla
            ? slaEnabled
              ? {
                  sla_enabled: true,
                  sla_minutes: parsedSlaMins ?? sevSlaMins ?? undefined,
                }
              : ticket.sla?.enabled
              ? { sla_enabled: false }
              : {}
            : {}),
          bs_translated_brief: bsBrief,
          remarks,
          client_status_note: clientNote,
          is_blocked: isBlocked,
          blocker_reason: blockerReason,
        }),
      });
      await refetch();
      await queryClient.invalidateQueries({ queryKey: ['tickets'] });
      await queryClient.invalidateQueries({ queryKey: ['sla-alerts'] });
      await queryClient.invalidateQueries({ queryKey: ['project-detail'] });
      await queryClient.invalidateQueries({ queryKey: ['bs-hub'] });
      onChanged?.();
    } catch (err: any) {
      setError(err.message || 'Failed to update ticket');
    } finally {
      setSaving(false);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticket || !commentText.trim()) return;
    setError('');
    try {
      await apiFetch(`/tickets/${ticket.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({
          content: commentText,
          visibility: isClient ? 'client_public' : commentVisibility,
        }),
      });
      setCommentText('');
      await refetch();
    } catch (err: any) {
      setError(err.message || 'Failed to post comment');
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!ticket || !window.confirm('Delete this comment?')) return;
    setError('');
    try {
      await apiFetch(`/tickets/${ticket.id}/comments/${commentId}`, { method: 'DELETE' });
      await refetch();
    } catch (err: any) {
      setError(err.message || 'Failed to delete comment');
    }
  };

  const handleUploadEvidence = async (file: File) => {
    if (!ticket) return;
    setError('');
    try {
      const fd = new FormData();
      fd.append('ticket_id', ticket.id);
      fd.append('file', file);
      await apiFetch('/evidence/upload', { method: 'POST', body: fd });
      await refetch();
    } catch (err: any) {
      setError(err.message || 'Upload rejected');
    }
  };

  const handleDownloadAttachment = async (attId: string) => {
    try {
      const res = await apiFetch<{ download_url: string }>(`/evidence/${attId}/download-url`);
      window.open(res.download_url, '_blank', 'noopener,noreferrer');
    } catch (err: any) {
      setError(err.message || 'Download blocked');
    }
  };

  const handleSoftDelete = async () => {
    if (!ticket) return;
    try {
      await apiFetch(`/tickets/${ticket.id}`, { method: 'DELETE' });
      await queryClient.invalidateQueries({ queryKey: ['tickets'] });
      await queryClient.invalidateQueries({ queryKey: ['project-detail'] });
      onClose();
    } catch (err: any) {
      setError(err.message || 'Delete failed');
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        ref={modalRef}
        className="modal-content"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '1040px', maxHeight: '92vh' }}
      >
        {!ticket ? (
          <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-subtle)' }}>Loading ticket...</div>
        ) : (
          <>
            {/* Header */}
            <div
              style={{
                padding: '18px 24px',
                borderBottom: '1px solid var(--border-subtle)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: '16px',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px', flexWrap: 'wrap' }}>
                  <span className="font-mono" style={{ fontSize: '12px', fontWeight: 700, color: 'var(--primary)' }}>
                    #{ticket.ticket_number} · Sl #{ticket.serial_no}
                  </span>
                  <span className="badge badge-progress">{ticket.project.name}</span>
                  <span className={`badge badge-${ticket.severity}`}>{ticket.severity.toUpperCase()}</span>
                  <span className={`badge ${ticket.status.is_closed ? 'badge-resolved' : 'badge-progress'}`}>
                    {ticket.status.name}
                  </span>
                  {ticket.is_blocked && !isClient && (
                    <span className="badge badge-critical">BLOCKED</span>
                  )}
                  {!isClient && <SlaBadge sla={ticket.sla} isClosed={ticket.status.is_closed} nowMs={nowMs} />}
                </div>
                <h2 style={{ fontSize: '17px', fontWeight: 700 }}>{ticket.subject}</h2>
                <div style={{ fontSize: '12px', color: 'var(--text-subtle)', marginTop: '2px' }}>
                  Raised by {ticket.raised_by_name} via {ticket.source.replace('_', ' ')} · Aging: {Math.floor(ticket.aging_minutes / 60)}h {ticket.aging_minutes % 60}m
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {!isClient && hasPermission('ticket:delete') && (
                  <button type="button" onClick={handleSoftDelete} className="btn-danger" title="Soft delete (recoverable in Audit Log)">
                    <Trash2 size={13} />
                    <span>Delete</span>
                  </button>
                )}
                <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
                  <X size={18} />
                </button>
              </div>
            </div>

            {error && (
              <div style={{ margin: '12px 24px 0', padding: '10px 12px', borderRadius: '6px', backgroundColor: 'var(--urgent-bg)', color: 'var(--urgent-text)', fontSize: '12.5px' }}>
                {error}
              </div>
            )}

            {liveSla?.isBreached && (
              <div
                className="sla-alert-banner"
                style={{ margin: '12px 24px 0', padding: '10px 14px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, fontSize: '13px' }}>
                  <AlertOctagon size={16} color="#DC2626" />
                  <span>SLA BREACHED — Ticket exceeded {formatMinutesLabel(ticket.sla?.minutes)} response target ({liveSla.detail})</span>
                </div>
                <span className="badge badge-breached">BREACHED</span>
              </div>
            )}

            {/* Body Split */}
            <div style={{ display: 'grid', gridTemplateColumns: isClient ? '1fr' : '1.35fr 1fr', overflowY: 'auto', flex: 1 }}>
              {/* Left: Descriptions, Translation & Thread */}
              <div style={{ padding: '20px 24px', borderRight: isClient ? 'none' : '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div className="ops-card" style={{ backgroundColor: 'var(--bg-card-subtle)', padding: '14px' }}>
                  <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-subtle)', marginBottom: '6px' }}>
                    Original Client / User Request
                  </div>
                  <div style={{ fontSize: '13.5px', whiteSpace: 'pre-wrap' }}>{ticket.original_description}</div>
                  {Boolean(ticket.custom_fields?.affected_office_or_url) && (
                    <div style={{ marginTop: '10px', paddingTop: '8px', borderTop: '1px solid var(--border-subtle)', fontSize: '12.5px' }}>
                      <strong style={{ color: 'var(--primary)' }}>Affected Office / State / URL:</strong>{' '}
                      <span>{String(ticket.custom_fields?.affected_office_or_url)}</span>
                    </div>
                  )}
                </div>

                {!isClient && ticket.bs_translated_brief && (
                  <div className="ops-card" style={{ borderColor: 'var(--primary)', padding: '14px' }}>
                    <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--primary)', marginBottom: '6px' }}>
                      Business Support Translated Brief (For Dev Team)
                    </div>
                    <div style={{ fontSize: '13.5px', whiteSpace: 'pre-wrap' }}>{ticket.bs_translated_brief}</div>
                  </div>
                )}

                {ticket.client_status_note && (
                  <div className="ops-card" style={{ borderColor: '#22c55e', padding: '14px' }}>
                    <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: '#22c55e', marginBottom: '6px' }}>
                      Curated Client Status Update
                    </div>
                    <div style={{ fontSize: '13.5px' }}>{ticket.client_status_note}</div>
                  </div>
                )}

                {/* Attachments */}
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-subtle)' }}>
                      Evidence & Attachments ({ticket.attachments.length})
                    </span>
                    <label className="btn-secondary" style={{ padding: '4px 10px', fontSize: '11.5px', cursor: 'pointer' }}>
                      <Paperclip size={13} />
                      <span>Upload File</span>
                      <input
                        type="file"
                        hidden
                        onChange={(e) => {
                          if (e.target.files?.[0]) handleUploadEvidence(e.target.files[0]);
                        }}
                      />
                    </label>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    {ticket.attachments.map((att) => (
                      <button
                        key={att.id}
                        type="button"
                        onClick={() => handleDownloadAttachment(att.id)}
                        className="btn-secondary"
                        style={{ padding: '6px 10px', fontSize: '12px' }}
                      >
                        <Download size={13} />
                        <span>{att.file_name}</span>
                        <span className="badge badge-resolved" style={{ fontSize: '10px' }}>{att.scan_verdict}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Conversation Thread */}
                <div>
                  <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-subtle)', marginBottom: '10px' }}>
                    Discussion Thread ({ticket.comments?.length || 0})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '14px' }}>
                    {(ticket.comments || []).map((c) => (
                      <div
                        key={c.id}
                        style={{
                          padding: '10px 12px',
                          borderRadius: '8px',
                          border: '1px solid var(--border-subtle)',
                          backgroundColor:
                            c.visibility === 'client_public'
                              ? 'var(--bg-card-subtle)'
                              : 'rgba(245, 158, 11, 0.1)',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11.5px', marginBottom: '4px', gap: '8px' }}>
                          <strong>
                            {c.author_name} · <span style={{ color: 'var(--text-subtle)', fontWeight: 500 }}>{c.author_role_label}</span>
                          </strong>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span className="badge badge-medium" style={{ fontSize: '10px' }}>
                              {c.visibility.replace('_', ' ')}
                            </span>
                            {(hasPermission('ticket:triage') || hasPermission('ticket:delete') || c.author_name === user?.name) && (
                              <button
                                type="button"
                                onClick={() => handleDeleteComment(c.id)}
                                title="Delete comment"
                                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--urgent-text)', padding: '2px' }}
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </div>
                        </div>
                        <div style={{ fontSize: '13px', whiteSpace: 'pre-wrap' }}>{c.content}</div>
                      </div>
                    ))}
                  </div>

                  <form onSubmit={handlePostComment} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {!isClient && (
                      <div style={{ display: 'flex', gap: '8px' }}>
                        {(['client_public', 'bs_internal', 'dev_internal'] as const).map((vis) => (
                          <button
                            key={vis}
                            type="button"
                            onClick={() => setCommentVisibility(vis)}
                            className={commentVisibility === vis ? 'btn-primary' : 'btn-secondary'}
                            style={{ padding: '4px 10px', fontSize: '11.5px' }}
                          >
                            {vis === 'client_public' ? 'Client Visible' : vis === 'bs_internal' ? 'BS Internal' : 'Dev Internal'}
                          </button>
                        ))}
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <input
                        type="text"
                        value={commentText}
                        onChange={(e) => setCommentText(e.target.value)}
                        placeholder={isClient ? 'Reply to support team...' : 'Add comment or internal engineering note...'}
                        style={{ flex: 1, height: '36px', padding: '0 12px', fontSize: '13px' }}
                      />
                      <button type="submit" className="btn-primary">
                        <Send size={13} />
                        <span>Send</span>
                      </button>
                    </div>
                  </form>
                </div>
              </div>

              {/* Right: Triage, Translation, Status & Routing Controls (Internal Only) */}
              {!isClient && schema && (
                <div style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '12.5px' }}>
                  <div style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-subtle)' }}>
                    Manual Triage & Translation Controls
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    <div>
                      <label style={{ fontSize: '11px', color: 'var(--text-subtle)', display: 'block', marginBottom: '3px' }}>Status</label>
                      <select value={statusId} onChange={(e) => setStatusId(e.target.value)} style={{ width: '100%', height: '34px', padding: '0 8px' }}>
                        {schema.statuses.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} {s.requires_remarks ? '(Remarks req)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: '11px', color: 'var(--text-subtle)', display: 'block', marginBottom: '3px' }}>Severity</label>
                      <select value={severity} onChange={(e) => setSeverity(e.target.value as Severity)} style={{ width: '100%', height: '34px', padding: '0 8px' }}>
                        {(['critical', 'high', 'medium', 'low'] as Severity[]).map((sv) => (
                          <option key={sv} value={sv}>{sv.toUpperCase()}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    <div>
                      <label style={{ fontSize: '11px', color: 'var(--text-subtle)', display: 'block', marginBottom: '3px' }}>Module</label>
                      <select value={moduleId} onChange={(e) => setModuleId(e.target.value)} style={{ width: '100%', height: '34px', padding: '0 8px' }}>
                        <option value="">Unassigned</option>
                        {schema.modules.map((m) => (
                          <option key={m.id} value={m.id}>{m.name}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: '11px', color: 'var(--text-subtle)', display: 'block', marginBottom: '3px' }}>Category</label>
                      <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} style={{ width: '100%', height: '34px', padding: '0 8px' }}>
                        <option value="">Unassigned</option>
                        {schema.categories.map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    <div>
                      <label style={{ fontSize: '11px', color: 'var(--text-subtle)', display: 'block', marginBottom: '3px' }}>Action Owner</label>
                      <select value={ownerId} onChange={(e) => setOwnerId(e.target.value)} style={{ width: '100%', height: '34px', padding: '0 8px' }}>
                        <option value="">Unassigned</option>
                        {schema.assignable_users.map((u) => (
                          <option key={u.id} value={u.id}>{u.name} ({u.role})</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: '11px', color: 'var(--text-subtle)', display: 'block', marginBottom: '3px' }}>Deadline Date</label>
                      <input type="date" value={deadlineDate} onChange={(e) => setDeadlineDate(e.target.value)} style={{ width: '100%', height: '34px', padding: '0 8px' }} />
                    </div>
                  </div>

                  {hasPermission('ticket:translate') && (
                    <div>
                      <label style={{ fontSize: '11px', color: 'var(--primary)', fontWeight: 600, display: 'block', marginBottom: '3px' }}>
                        Business Support Translated Brief
                      </label>
                      <textarea rows={2} value={bsBrief} onChange={(e) => setBsBrief(e.target.value)} style={{ width: '100%', padding: '8px' }} />
                    </div>
                  )}

                  {hasPermission('ticket:publish_client_update') && (
                    <div>
                      <label style={{ fontSize: '11px', color: '#22c55e', fontWeight: 600, display: 'block', marginBottom: '3px' }}>
                        Client-Facing Status Note
                      </label>
                      <textarea rows={2} value={clientNote} onChange={(e) => setClientNote(e.target.value)} style={{ width: '100%', padding: '8px' }} />
                    </div>
                  )}

                  <div>
                    <label style={{ fontSize: '11px', color: 'var(--text-subtle)', display: 'block', marginBottom: '3px' }}>Engineering / Triage Remarks</label>
                    <textarea rows={2} value={remarks} onChange={(e) => setRemarks(e.target.value)} style={{ width: '100%', padding: '8px' }} />
                  </div>

                  <div style={{ padding: '10px', borderRadius: '8px', border: '1px solid var(--border-subtle)', backgroundColor: 'var(--bg-card-subtle)' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: schema.capabilities?.can_set_sla ? 'pointer' : 'default', fontWeight: 600 }}>
                      <input
                        type="checkbox"
                        disabled={!schema.capabilities?.can_set_sla}
                        checked={slaEnabled}
                        onChange={(e) => {
                          setSlaEnabled(e.target.checked);
                          if (e.target.checked && !slaValueInput && schema.sla_minutes?.[severity]) {
                            const u = inferBestUnit([schema.sla_minutes[severity]]);
                            setSlaUnitInput(u);
                            setSlaValueInput(minutesToUnitValue(schema.sla_minutes[severity], u));
                          }
                        }}
                      />
                      <Clock size={14} color="var(--primary)" />
                      <span>
                        SLA Timer
                        {unitValueToMinutes(slaValueInput, slaUnitInput)
                          ? ` (${formatMinutesLabel(unitValueToMinutes(slaValueInput, slaUnitInput))})`
                          : schema.sla_minutes?.[severity]
                          ? ` (${severity.toUpperCase()}: ${formatMinutesLabel(schema.sla_minutes[severity])})`
                          : ''}
                      </span>
                    </label>
                    {slaEnabled && schema.capabilities?.can_set_sla && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '10px' }}>
                        <SlaTimerInput
                          value={slaValueInput}
                          unit={slaUnitInput}
                          onValueChange={setSlaValueInput}
                          onUnitChange={setSlaUnitInput}
                          placeholder={schema.sla_minutes?.[severity] ? formatMinutesLabel(schema.sla_minutes[severity]) : 'Duration'}
                        />
                        {liveSla?.enabled && (
                          <span style={{ fontSize: '11.5px', color: liveSla.isBreached ? '#DC2626' : 'var(--text-muted)', fontWeight: 600 }}>
                            {liveSla.detail}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div style={{ padding: '10px', borderRadius: '8px', border: '1px solid var(--border-subtle)', backgroundColor: 'var(--bg-card-subtle)' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 600 }}>
                      <input type="checkbox" checked={isBlocked} onChange={(e) => setIsBlocked(e.target.checked)} />
                      <ShieldAlert size={14} color="#ef4444" />
                      <span>Flag Ticket as Blocked</span>
                    </label>
                    {isBlocked && (
                      <input
                        type="text"
                        value={blockerReason}
                        onChange={(e) => setBlockerReason(e.target.value)}
                        placeholder="Blocker reason for Business Support..."
                        style={{ width: '100%', height: '32px', padding: '0 8px', marginTop: '8px' }}
                      />
                    )}
                  </div>

                  {ticket.routing_preview && (
                    <div style={{ fontSize: '11.5px', color: 'var(--text-subtle)', padding: '8px 10px', borderRadius: '6px', backgroundColor: 'var(--bg-card-subtle)' }}>
                      <div><strong>Email Route Leader:</strong> {ticket.routing_preview.leader}</div>
                      <div><strong>To:</strong> {ticket.routing_preview.to_emails.join(', ') || '-'}</div>
                      <div><strong>CC:</strong> {ticket.routing_preview.cc_emails.join(', ') || '-'}</div>
                    </div>
                  )}

                  {ticket.meeting_notes && ticket.meeting_notes.length > 0 && (
                    <div style={{ fontSize: '11.5px', padding: '8px 10px', borderRadius: '6px', border: '1px solid var(--border-subtle)' }}>
                      <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '4px' }}>
                        <Calendar size={12} /> Linked Meeting Notes
                      </div>
                      {ticket.meeting_notes.map((m) => (
                        <div key={m.id} style={{ color: 'var(--text-muted)' }}>• {m.title}</div>
                      ))}
                    </div>
                  )}

                  <button type="button" onClick={handleSaveTriage} disabled={saving} className="btn-primary" style={{ justifyContent: 'center', height: '36px' }}>
                    <Save size={14} />
                    <span>{saving ? 'Saving...' : 'Save Changes'}</span>
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
