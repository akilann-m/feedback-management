import React, { useState } from 'react';
import { Clock, Shield, Mail, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useStaggerEntrance, useTabPanelTransition } from '../lib/motion';
import { WorkflowStatusesTab } from '../features/settings/WorkflowStatusesTab';
import { RolesMatrixTab } from '../features/settings/RolesMatrixTab';
import { MailboxesTab } from '../features/settings/MailboxesTab';
import { AuditAndEmailLogsTab } from '../features/settings/AuditAndEmailLogsTab';

export const SettingsAndLogsPage: React.FC = () => {
  const { hasPermission } = useAuth();
  const [tab, setTab] = useState<'statuses' | 'roles' | 'mailboxes' | 'logs'>('statuses');
  const animRef = useStaggerEntrance('.set-anim', []);
  const tabRef = useTabPanelTransition(tab);

  return (
    <div ref={animRef} className="page-canvas">
      <div className="set-anim" style={{ marginBottom: '18px' }}>
        <h1 style={{ fontSize: '23px', fontWeight: 700 }}>Settings</h1>
      </div>

      <div className="set-anim" style={{ display: 'flex', gap: '8px', marginBottom: '16px', flexWrap: 'wrap' }}>
        <button type="button" onClick={() => setTab('statuses')} className={tab === 'statuses' ? 'btn-primary' : 'btn-secondary'}>
          <Clock size={14} /> Workflow Statuses
        </button>
        {hasPermission('role:manage') && (
          <button type="button" onClick={() => setTab('roles')} className={tab === 'roles' ? 'btn-primary' : 'btn-secondary'}>
            <Shield size={14} /> Roles & Permissions
          </button>
        )}
        <button type="button" onClick={() => setTab('mailboxes')} className={tab === 'mailboxes' ? 'btn-primary' : 'btn-secondary'}>
          <Mail size={14} /> Source Mailboxes
        </button>
        <button type="button" onClick={() => setTab('logs')} className={tab === 'logs' ? 'btn-primary' : 'btn-secondary'}>
          <ShieldCheck size={14} /> Audit & Email Logs
        </button>
      </div>

      <div ref={tabRef}>
        {tab === 'statuses' && <WorkflowStatusesTab />}
        {tab === 'roles' && <RolesMatrixTab />}
        {tab === 'mailboxes' && <MailboxesTab />}
        {tab === 'logs' && <AuditAndEmailLogsTab />}
      </div>
    </div>
  );
};
