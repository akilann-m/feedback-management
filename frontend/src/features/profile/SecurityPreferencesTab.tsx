import React, { useState } from 'react';
import { AlertCircle, Bell, CheckCircle2, KeyRound, Moon, Sun } from 'lucide-react';
import type { UserProfile } from '../../api/auth';
import { apiFetch } from '../../api/client';
import { useAuth } from '../../context/AuthContext';

export const SecurityPreferencesTab: React.FC<{ user: UserProfile }> = ({ user }) => {
  const { theme, toggleTheme, updateProfile } = useAuth();

  const [notifyOnAssign, setNotifyOnAssign] = useState(user.preferences?.notify_on_assign ?? true);
  const [notifyOnStatusChange, setNotifyOnStatusChange] = useState(
    user.preferences?.notify_on_status_change ?? true
  );
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefFeedback, setPrefFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleSavePreferences = async () => {
    setPrefFeedback(null);
    setSavingPrefs(true);
    try {
      await updateProfile({
        notify_on_assign: notifyOnAssign,
        notify_on_status_change: notifyOnStatusChange,
      });
      setPrefFeedback({ type: 'ok', text: 'Notification preferences updated.' });
    } catch (err) {
      setPrefFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to update preferences.',
      });
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordFeedback(null);
    if (newPassword.length < 6) {
      setPasswordFeedback({ type: 'err', text: 'New password must be at least 6 characters.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordFeedback({ type: 'err', text: 'New password and confirmation do not match.' });
      return;
    }
    setSavingPassword(true);
    try {
      await apiFetch('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordFeedback({ type: 'ok', text: 'Password updated cleanly.' });
    } catch (err) {
      setPasswordFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Password update failed.',
      });
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '18px' }}>
      <form onSubmit={handleChangePassword} className="ops-card profile-anim" style={{ padding: '24px' }}>
        <h2 style={{ fontSize: '16px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
          <KeyRound size={16} color="var(--primary)" />
          <span>Change Password</span>
        </h2>
        <p style={{ fontSize: '13px', color: 'var(--text-subtle)', margin: '4px 0 18px' }}>
          Use at least 6 characters. Password updates are recorded in the workspace audit log.
        </p>

        {passwordFeedback && (
          <div
            style={{
              padding: '9px 12px',
              borderRadius: 'var(--radius-md)',
              marginBottom: '12px',
              fontSize: '12.5px',
              display: 'flex',
              alignItems: 'center',
              gap: '7px',
              backgroundColor: passwordFeedback.type === 'ok' ? 'var(--resolved-bg)' : 'var(--urgent-bg)',
              color: passwordFeedback.type === 'ok' ? 'var(--resolved-text)' : 'var(--urgent-text)',
            }}
          >
            {passwordFeedback.type === 'ok' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
            <span>{passwordFeedback.text}</span>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div>
            <label className="ops-label">Current Password</label>
            <input type="password" className="ops-input" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required />
          </div>
          <div>
            <label className="ops-label">New Password</label>
            <input type="password" className="ops-input" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} minLength={6} required />
          </div>
          <div>
            <label className="ops-label">Confirm New Password</label>
            <input type="password" className="ops-input" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} minLength={6} required />
          </div>
        </div>

        <div style={{ marginTop: '20px', display: 'flex', justifyContent: 'flex-end' }}>
          <button type="submit" className="btn-primary" style={{ padding: '10px 20px', fontSize: '13.5px' }} disabled={savingPassword}>
            {savingPassword ? 'Updating...' : 'Update Password'}
          </button>
        </div>
      </form>

      <div className="ops-card profile-anim" style={{ padding: '24px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
        <div>
          <h2 style={{ fontSize: '16px', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Bell size={16} color="var(--primary)" />
            <span>Appearance & Notifications</span>
          </h2>
          <p style={{ fontSize: '13px', color: 'var(--text-subtle)', margin: '4px 0 14px' }}>
            Customize how Opsdesk looks and which ticket alerts you receive.
          </p>

          {prefFeedback && (
            <div
              style={{
                padding: '9px 12px',
                borderRadius: 'var(--radius-md)',
                marginBottom: '12px',
                fontSize: '12.5px',
                backgroundColor: prefFeedback.type === 'ok' ? 'var(--resolved-bg)' : 'var(--urgent-bg)',
                color: prefFeedback.type === 'ok' ? 'var(--resolved-text)' : 'var(--urgent-text)',
              }}
            >
              {prefFeedback.text}
            </div>
          )}

          <div
            style={{
              padding: '12px',
              borderRadius: 'var(--radius-md)',
              backgroundColor: 'var(--bg-card-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '12px',
            }}
          >
            <div>
              <div style={{ fontSize: '13px', fontWeight: 600 }}>Interface Theme</div>
              <div style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>
                Currently using {theme === 'dark' ? 'Espresso Dark' : 'Warm Beige'}
              </div>
            </div>
            <button type="button" className="btn-secondary" onClick={toggleTheme}>
              {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
              <span>Switch</span>
            </button>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 0', borderBottom: '1px solid var(--border-subtle)', cursor: 'pointer', fontSize: '13px' }}>
            <input type="checkbox" checked={notifyOnAssign} onChange={(e) => setNotifyOnAssign(e.target.checked)} />
            <span>Notify me when a ticket is assigned to me</span>
          </label>

          <label style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 0', cursor: 'pointer', fontSize: '13px' }}>
            <input type="checkbox" checked={notifyOnStatusChange} onChange={(e) => setNotifyOnStatusChange(e.target.checked)} />
            <span>Notify me on ticket status updates</span>
          </label>
        </div>

        <div style={{ marginTop: '16px', display: 'flex', justifyContent: 'flex-end' }}>
          <button type="button" className="btn-primary" style={{ padding: '10px 20px', fontSize: '13.5px' }} onClick={handleSavePreferences} disabled={savingPrefs}>
            {savingPrefs ? 'Saving...' : 'Save Preferences'}
          </button>
        </div>
      </div>
    </div>
  );
};
