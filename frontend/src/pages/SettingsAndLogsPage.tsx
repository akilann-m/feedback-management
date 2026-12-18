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

      <div className="set-anim ops-tabs" style={{ marginBottom: '16px', flexWrap: 'wrap' }}>
        <button type="button" onClick={() => setTab('statuses')} className={`ops-tab ${tab === 'statuses' ? 'active' : ''}`}>
          <Clock size={14} /> Workflow Statuses
        </button>
        {hasPermission('role:manage') && (
          <button type="button" onClick={() => setTab('roles')} className={`ops-tab ${tab === 'roles' ? 'active' : ''}`}>
            <Shield size={14} /> Roles & Permissions
          </button>
        )}
        <button type="button" onClick={() => setTab('mailboxes')} className={`ops-tab ${tab === 'mailboxes' ? 'active' : ''}`}>
          <Mail size={14} /> Source Mailboxes
        </button>
        <button type="button" onClick={() => setTab('logs')} className={`ops-tab ${tab === 'logs' ? 'active' : ''}`}>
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
