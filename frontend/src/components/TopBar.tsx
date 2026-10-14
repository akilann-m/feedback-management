import React, { useState } from 'react';
import { Search, Shield, Bell, Plus, Lock } from 'lucide-react';

interface TopBarProps {
  onOpenNewTicket: () => void;
  onSearch: (query: string) => void;
  unreadCount: number;
}

export const TopBar: React.FC<TopBarProps> = ({
  onOpenNewTicket,
  onSearch,
  unreadCount
}) => {
  const [searchVal, setSearchVal] = useState('');
  const [showNotifications, setShowNotifications] = useState(false);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchVal(e.target.value);
    onSearch(e.target.value);
  };

  return (
    <header className="topbar">
      {/* Search Input */}
      <div style={{ display: 'flex', alignItems: 'center', width: '380px', position: 'relative' }}>
        <Search size={15} color="#94a3b8" style={{ position: 'absolute', left: '12px' }} />
        <input
          type="text"
          value={searchVal}
          onChange={handleInputChange}
          placeholder="Search tickets, emails, logs..."
          style={{
            width: '100%',
            height: '36px',
            paddingLeft: '34px',
            paddingRight: '44px',
            backgroundColor: '#f8fafc',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-md)',
            fontSize: '13px',
            color: 'var(--text-main)',
            outline: 'none',
            transition: 'border-color 0.15s ease, background-color 0.15s ease'
          }}
          onFocus={(e) => {
            e.currentTarget.style.borderColor = 'var(--primary)';
            e.currentTarget.style.backgroundColor = '#ffffff';
          }}
          onBlur={(e) => {
            e.currentTarget.style.borderColor = 'var(--border-subtle)';
            e.currentTarget.style.backgroundColor = '#f8fafc';
          }}
        />
        <span style={{ 
          position: 'absolute', 
          right: '8px', 
          fontSize: '11px', 
          fontFamily: 'JetBrains Mono, monospace', 
          color: '#94a3b8', 
          backgroundColor: '#e2e8f0', 
          padding: '1px 5px', 
          borderRadius: '3px' 
        }}>
          ⌘K
        </span>
      </div>

      {/* Right Controls */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
        {/* Zero Trust Security Badge */}
        <div style={{ 
          display: 'flex', 
          alignItems: 'center', 
          gap: '6px', 
          padding: '4px 10px', 
          backgroundColor: '#f1f5f9', 
          borderRadius: 'var(--radius-full)',
          fontSize: '12px',
          fontWeight: 500,
          color: '#475569'
        }}>
          <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#0ea5e9' }} />
          <span>Confidential • Zero Trust</span>
        </div>

        {/* Notification Bell */}
        <div style={{ position: 'relative' }}>
          <button 
            onClick={() => setShowNotifications(!showNotifications)}
            style={{ 
              position: 'relative', 
              background: showNotifications ? '#f1f5f9' : 'transparent', 
              border: 'none', 
              color: '#64748b', 
              cursor: 'pointer',
              padding: '6px',
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }} 
            title="Notifications"
          >
            <Bell size={18} />
            {unreadCount > 0 && (
              <span style={{ 
                position: 'absolute', 
                top: '4px', 
                right: '4px', 
                width: '8px', 
                height: '8px', 
                borderRadius: '50%', 
                backgroundColor: '#ef4444' 
              }} />
            )}
          </button>

          {/* Floating Notification Popover */}
          {showNotifications && (
            <div style={{
              position: 'absolute',
              top: '42px',
              right: 0,
              width: '320px',
              backgroundColor: '#ffffff',
              border: '1px solid var(--border-subtle)',
              borderRadius: 'var(--radius-lg)',
              boxShadow: 'var(--shadow-md)',
              zIndex: 100,
              padding: '16px'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-main)' }}>Notifications</span>
                <button 
                  onClick={() => setShowNotifications(false)}
                  style={{ background: 'none', border: 'none', color: 'var(--primary)', fontSize: '11px', cursor: 'pointer', fontWeight: 500 }}
                >
                  Mark all read
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '12px' }}>
                <div style={{ padding: '8px 10px', backgroundColor: '#fef2f2', borderRadius: '4px', borderLeft: '3px solid #ef4444' }}>
                  <div style={{ fontWeight: 600, color: '#991b1b', marginBottom: '2px' }}>P1 SLA Escalation Alert</div>
                  <div style={{ color: '#7f1d1d' }}>#TCK-00142 EU checkout timeout has 12m remaining.</div>
                </div>

                <div style={{ padding: '8px 10px', backgroundColor: '#eff6ff', borderRadius: '4px', borderLeft: '3px solid #3b82f6' }}>
                  <div style={{ fontWeight: 600, color: '#1e40af', marginBottom: '2px' }}>Auto-Assignment Active</div>
                  <div style={{ color: '#1d4ed8' }}>Dharshan assigned to handle incident #TCK-00142.</div>
                </div>

                <div style={{ padding: '8px 10px', backgroundColor: '#f0fdf4', borderRadius: '4px', borderLeft: '3px solid #22c55e' }}>
                  <div style={{ fontWeight: 600, color: '#166534', marginBottom: '2px' }}>Inbound Customer Email</div>
                  <div style={{ color: '#14532d' }}>Sarah Jenkins sent an incident report via Postmark.</div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Primary Action: New Ticket */}
        <button 
          onClick={onOpenNewTicket}
          className="btn-primary"
        >
          <Plus size={15} strokeWidth={2.2} />
          <span>New Ticket</span>
        </button>

        {/* User Pill */}
        <div style={{ 
          display: 'flex', 
          alignItems: 'center', 
          gap: '8px', 
          padding: '4px 8px 4px 6px',
          backgroundColor: '#f8fafc',
          border: '1px solid var(--border-subtle)',
          borderRadius: 'var(--radius-full)',
          fontSize: '12px',
          fontWeight: 600,
          color: 'var(--text-main)',
          cursor: 'pointer'
        }}
        title="Alex Mercer • Operations Lead (Online)"
        >
          <div style={{ 
            width: '24px', 
            height: '24px', 
            borderRadius: '50%', 
            backgroundColor: '#0f172a', 
            color: '#ffffff', 
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: 'center',
            fontSize: '11px'
          }}>
            AM
          </div>
          <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#22c55e' }} />
        </div>
      </div>
    </header>
  );
};
