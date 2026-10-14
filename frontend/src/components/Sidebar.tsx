import React from 'react';
import { 
  LayoutDashboard, 
  Inbox, 
  Ticket as TicketIcon, 
  Users, 
  ShieldCheck, 
  BarChart3, 
  Settings, 
  User, 
  ExternalLink 
} from 'lucide-react';

interface SidebarProps {
  currentView: string;
  onNavigate: (view: string) => void;
  openTicketCount: number;
  unreadEmailCount: number;
  userAvailability: 'available' | 'on_break' | 'offline';
  onToggleAvailability: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentView,
  onNavigate,
  openTicketCount,
  unreadEmailCount,
  userAvailability,
  onToggleAvailability
}) => {
  const navItems = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'inbox', label: 'Inbox', icon: Inbox, badge: unreadEmailCount > 0 ? unreadEmailCount : undefined },
    { id: 'tickets', label: 'Tickets', icon: TicketIcon, badge: openTicketCount > 0 ? openTicketCount : undefined },
    { id: 'team', label: 'Team', icon: Users },
    { id: 'audit', label: 'Audit Log', icon: ShieldCheck },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <aside className="sidebar">
      {/* Brand Header */}
      <div style={{ padding: '24px 20px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-sidebar)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div style={{ 
            fontSize: '18px', 
            fontWeight: 700, 
            letterSpacing: '-0.02em', 
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            gap: '6px'
          }}>
            Opsdesk
            <span style={{ display: 'inline-block', width: '6px', height: '6px', borderRadius: '50%', backgroundColor: 'var(--primary)' }}></span>
          </div>
        </div>
        <span style={{ 
          fontSize: '11px', 
          fontFamily: 'JetBrains Mono, monospace', 
          backgroundColor: '#1e293b', 
          color: '#94a3b8', 
          padding: '2px 6px', 
          borderRadius: '4px' 
        }}>
          v2.4
        </span>
      </div>

      {/* Main Navigation */}
      <nav style={{ flex: 1, padding: '16px 12px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
        <div style={{ fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.08em', color: '#64748b', fontWeight: 600, padding: '8px 10px 4px' }}>
          Menu
        </div>
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = currentView === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '9px 12px',
                borderRadius: '6px',
                border: 'none',
                backgroundColor: isActive ? 'var(--bg-sidebar-active)' : 'transparent',
                color: isActive ? '#ffffff' : '#94a3b8',
                fontSize: '13px',
                fontWeight: isActive ? 600 : 500,
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'background-color 0.15s ease, color 0.15s ease',
                width: '100%'
              }}
              onMouseEnter={(e) => {
                if (!isActive) {
                  e.currentTarget.style.backgroundColor = 'var(--bg-sidebar-hover)';
                  e.currentTarget.style.color = '#f1f5f9';
                }
              }}
              onMouseLeave={(e) => {
                if (!isActive) {
                  e.currentTarget.style.backgroundColor = 'transparent';
                  e.currentTarget.style.color = '#94a3b8';
                }
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Icon size={16} strokeWidth={isActive ? 2.2 : 1.8} color={isActive ? 'var(--primary)' : '#94a3b8'} />
                <span>{item.label}</span>
              </div>
              {item.badge && (
                <span style={{
                  fontSize: '11px',
                  fontFamily: 'JetBrains Mono, monospace',
                  backgroundColor: isActive ? 'var(--primary)' : '#1e293b',
                  color: '#ffffff',
                  padding: '1px 6px',
                  borderRadius: '10px',
                  fontWeight: 600
                }}>
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}

        <div style={{ marginTop: '20px', paddingTop: '16px', borderTop: '1px solid var(--border-sidebar)' }}>
          <div style={{ fontSize: '10px', textTransform: 'uppercase', letterSpacing: '0.08em', color: '#64748b', fontWeight: 600, padding: '0 10px 8px' }}>
            Portals
          </div>
          <button
            onClick={() => onNavigate('portal')}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '9px 12px',
              borderRadius: '6px',
              border: '1px dashed #334155',
              backgroundColor: currentView === 'portal' ? 'var(--bg-sidebar-active)' : 'transparent',
              color: currentView === 'portal' ? '#ffffff' : '#cbd5e1',
              fontSize: '12px',
              fontWeight: 500,
              cursor: 'pointer',
              width: '100%',
              transition: 'all 0.15s ease'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <ExternalLink size={14} color="#38bdf8" />
              <span>Client Portal (Sarah)</span>
            </div>
            <span style={{ fontSize: '10px', color: '#38bdf8', backgroundColor: '#0c4a6e', padding: '1px 5px', borderRadius: '3px' }}>Live</span>
          </button>
        </div>
      </nav>

      {/* Bottom Profile Footer */}
      <div style={{ 
        padding: '16px', 
        borderTop: '1px solid var(--border-sidebar)', 
        backgroundColor: '#090d16',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{ 
            width: '34px', 
            height: '34px', 
            borderRadius: '50%', 
            backgroundColor: '#1e293b', 
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: 'center',
            fontWeight: 600,
            fontSize: '13px',
            color: '#f8fafc',
            position: 'relative'
          }}>
            AM
            <span 
              onClick={onToggleAvailability}
              title={`Status: ${userAvailability}. Click to toggle.`}
              style={{
                position: 'absolute',
                bottom: '-1px',
                right: '-1px',
                width: '10px',
                height: '10px',
                borderRadius: '50%',
                backgroundColor: userAvailability === 'available' ? '#22c55e' : userAvailability === 'on_break' ? '#eab308' : '#64748b',
                border: '2px solid #090d16',
                cursor: 'pointer'
              }}
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: '13px', fontWeight: 600, color: '#f8fafc' }}>Alex Mercer</span>
            <span style={{ fontSize: '11px', color: '#94a3b8' }}>Operations Lead</span>
          </div>
        </div>
        <button 
          onClick={() => onNavigate('settings')}
          style={{ background: 'transparent', border: 'none', color: '#64748b', cursor: 'pointer', padding: '4px' }}
          title="Account Settings"
        >
          <Settings size={16} />
        </button>
      </div>
    </aside>
  );
};
