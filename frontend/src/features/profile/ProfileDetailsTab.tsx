import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Clock } from 'lucide-react';
import type { UserProfile } from '../../api/auth';
import { useAuth } from '../../context/AuthContext';
import {
  AVAILABILITY_OPTIONS,
  SHIFT_PRESETS,
  TIMEZONE_OPTIONS,
  type StaffOption,
} from './constants';

interface ProfileDetailsTabProps {
  user: UserProfile;
  isClient: boolean;
  backupCandidates: StaffOption[];
}

export const ProfileDetailsTab: React.FC<ProfileDetailsTabProps> = ({
  user,
  isClient,
  backupCandidates,
}) => {
  const { updateProfile } = useAuth();

  const [name, setName] = useState(user.name);
  const [username, setUsername] = useState(user.username || '');
  const [email, setEmail] = useState(user.email);
  const [availability, setAvailability] = useState<UserProfile['availability']>(user.availability);
  const [shift, setShift] = useState(user.shift || 'Standard');
  const [backupAssigneeId, setBackupAssigneeId] = useState(user.backup_assignee_id || '');
  const [jobTitle, setJobTitle] = useState(user.preferences?.profile?.job_title || '');
  const [phone, setPhone] = useState(user.preferences?.profile?.phone || '');
  const [timezone, setTimezone] = useState(user.preferences?.profile?.timezone || 'Asia/Kolkata');
  const [statusNote, setStatusNote] = useState(user.preferences?.profile?.status_note || '');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleAvailabilityPick = async (next: UserProfile['availability']) => {
    setAvailability(next);
    setFeedback(null);
    try {
      await updateProfile({ availability: next });
      const label = AVAILABILITY_OPTIONS.find((o) => o.value === next)?.label || next;
      setFeedback({ type: 'ok', text: `Availability updated to ${label}.` });
    } catch (err) {
      setAvailability(user.availability);
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to update availability.',
      });
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSaving(true);
    try {
      const updated = await updateProfile({
        name: name.trim(),
        username: username.trim() || undefined,
        email: email.trim(),
        availability,
        shift: shift.trim() || 'Standard',
        backup_assignee_id: backupAssigneeId,
        job_title: jobTitle,
        phone,
        timezone,
        status_note: statusNote,
      });
      setName(updated.name);
      setUsername(updated.username || '');
      setEmail(updated.email);
      setAvailability(updated.availability);
      setFeedback({ type: 'ok', text: 'Profile information saved successfully.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not save profile changes.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {feedback && (
        <div
          className="ops-card profile-anim"
          style={{
            padding: '10px 14px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '13px',
            backgroundColor: feedback.type === 'ok' ? 'var(--resolved-bg)' : 'var(--urgent-bg)',
            color: feedback.type === 'ok' ? 'var(--resolved-text)' : 'var(--urgent-text)',
            borderColor: 'transparent',
          }}
        >
          {feedback.type === 'ok' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="ops-card profile-anim" style={{ padding: '22px 24px' }}>
        <div style={{ marginBottom: '14px' }}>
          <h2 style={{ fontSize: '16px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Clock size={16} color="var(--primary)" />
            <span>Availability Status</span>
          </h2>
          <p style={{ fontSize: '13px', color: 'var(--text-subtle)', marginTop: '3px' }}>
            Choose your current working state here. Your sidebar badge updates automatically without accidental clicks.
          </p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px' }}>
          {AVAILABILITY_OPTIONS.map((opt) => {
            const selected = availability === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => handleAvailabilityPick(opt.value)}
                style={{
                  textAlign: 'left',
                  padding: '15px 16px',
                  borderRadius: '10px',
                  border: selected ? '1.5px solid var(--primary)' : '1.5px solid var(--border-subtle)',
                  backgroundColor: selected ? 'var(--primary-subtle)' : 'var(--bg-card-subtle)',
                  cursor: 'pointer',
                  transition: 'border-color 0.15s ease, background-color 0.15s ease',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', fontWeight: 700, fontSize: '13.5px' }}>
                    <span style={{ width: '9px', height: '9px', borderRadius: '50%', backgroundColor: opt.dotColor }} />
                    {opt.label}
                  </span>
                  {selected && (
                    <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--primary)' }}>ACTIVE</span>
                  )}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text-subtle)', marginTop: '5px' }}>{opt.desc}</div>
              </button>
            );
          })}
        </div>
      </div>

      <form onSubmit={handleSaveProfile} className="ops-card profile-anim" style={{ padding: '24px' }}>
        <h2 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '4px' }}>Profile Information</h2>
        <p style={{ fontSize: '13px', color: 'var(--text-subtle)', marginBottom: '20px' }}>
          Keep your identity, contact handle, shift schedule, and backup coverage up to date.
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '18px 22px' }}>
          <div>
            <label className="ops-label">Full Name *</label>
            <input className="ops-input" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} />
          </div>

          <div>
            <label className="ops-label">User ID (Login Username)</label>
            <input
              className="ops-input font-mono"
              placeholder="e.g. akilan.m (3–64 lowercase chars)"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              minLength={3}
              maxLength={64}
            />
          </div>

          <div>
            <label className="ops-label">Work Email (Login Email) *</label>
            <input type="email" className="ops-input" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>

          <div>
            <label className="ops-label">Job Title / Focus</label>
            <input
              className="ops-input"
              placeholder="e.g. Backend Lead, Business Support SPOC"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
            />
          </div>

          <div>
            <label className="ops-label">Phone / Contact Handle</label>
            <input
              className="ops-input"
              placeholder="e.g. +91 98765 43210 or @slack-handle"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>

          <div>
            <label className="ops-label">Timezone</label>
            <select className="ops-select" value={timezone} onChange={(e) => setTimezone(e.target.value)}>
              {TIMEZONE_OPTIONS.map((tz) => (
                <option key={tz} value={tz}>{tz}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="ops-label">Shift Schedule</label>
            <select
              className="ops-select"
              value={SHIFT_PRESETS.includes(shift) ? shift : 'custom'}
              onChange={(e) => { if (e.target.value !== 'custom') setShift(e.target.value); }}
            >
              {SHIFT_PRESETS.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
              {!SHIFT_PRESETS.includes(shift) && <option value="custom">{shift}</option>}
            </select>
          </div>

          {!isClient && (
            <div>
              <label className="ops-label">Backup / Handoff Assignee</label>
              <select className="ops-select" value={backupAssigneeId} onChange={(e) => setBackupAssigneeId(e.target.value)}>
                <option value="">None configured</option>
                {backupCandidates.map((u) => (
                  <option key={u.id} value={u.id}>{u.name} ({u.role.name})</option>
                ))}
              </select>
            </div>
          )}

          <div style={{ gridColumn: '1 / -1' }}>
            <label className="ops-label">Status Note (visible on your profile)</label>
            <input
              className="ops-input"
              placeholder="e.g. Reviewing CAG release tickets until 4 PM"
              value={statusNote}
              onChange={(e) => setStatusNote(e.target.value)}
              maxLength={160}
            />
          </div>
        </div>

        <div style={{ marginTop: '22px', display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
          <button type="submit" className="btn-primary" style={{ padding: '10px 20px', fontSize: '13.5px' }} disabled={saving}>
            {saving ? 'Saving...' : 'Save Profile Changes'}
          </button>
        </div>
      </form>
    </div>
  );
};
