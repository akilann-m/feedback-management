import React, { useState } from 'react';
import { 
  Download, 
  Search, 
  ShieldCheck, 
  Lock, 
  CheckCircle2, 
  Clock,
  Filter
} from 'lucide-react';
import { AuditLogEntry } from '../types';

interface AuditLogViewProps {
  logs: AuditLogEntry[];
}

export const AuditLogView: React.FC<AuditLogViewProps> = ({ logs }) => {
  const [filterCategory, setFilterCategory] = useState<'all' | 'tickets' | 'assignments' | 'settings'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  const filteredLogs = logs.filter(log => {
    if (filterCategory === 'tickets' && !log.actionTaken.toLowerCase().includes('ticket') && !log.actionTaken.toLowerCase().includes('status')) return false;
    if (filterCategory === 'assignments' && !log.actionTaken.toLowerCase().includes('assign')) return false;
    if (filterCategory === 'settings' && !log.itemAffected.toLowerCase().includes('rule') && !log.actionTaken.toLowerCase().includes('threshold') && !log.itemAffected.toLowerCase().includes('setting')) return false;

    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      if (!log.personName.toLowerCase().includes(q) && !log.actionTaken.toLowerCase().includes(q) && !log.itemAffected.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const pageSize = 6;
  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / pageSize));
  const paginatedLogs = filteredLogs.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const exportAuditCSV = () => {
    const csvContent = "data:text/csv;charset=utf-8," 
      + ["Time,Person,Role,Action Taken,Item Affected,Status"].join(",") + "\n"
      + filteredLogs.map(l => `"${l.time}","${l.personName}","${l.personRole}","${l.actionTaken}","${l.itemAffected}","${l.status}"`).join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `opsdesk_audit_log_${new Date().toISOString().slice(0,10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="page-canvas">
      {/* Header */}
      <div style={{ marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div>
          <div style={{ fontSize: '11px', fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--primary)', marginBottom: '4px' }}>
            • Activity History
          </div>
          <h1 style={{ fontSize: '26px', fontWeight: 600, letterSpacing: '-0.025em', color: 'var(--text-main)', marginBottom: '4px' }}>
            Audit Log
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
            A clear record of recent changes and team actions across tickets and accounts.
          </p>
        </div>

        <button onClick={exportAuditCSV} className="btn-secondary" style={{ fontSize: '12px' }}>
          <Download size={14} />
          <span>Download CSV</span>
        </button>
      </div>

      {/* Filter Row: Category pills & Search */}
      <div className="ops-card" style={{ padding: '12px 18px', marginBottom: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              onClick={() => setFilterCategory('all')}
              style={{
                padding: '5px 12px',
                borderRadius: 'var(--radius-md)',
                border: 'none',
                backgroundColor: filterCategory === 'all' ? 'var(--text-main)' : 'transparent',
                color: filterCategory === 'all' ? '#ffffff' : 'var(--text-muted)',
                fontSize: '12px',
                fontWeight: 500,
                cursor: 'pointer'
              }}
            >
              All actions
            </button>
            <button
              onClick={() => setFilterCategory('tickets')}
              style={{
                padding: '5px 12px',
                borderRadius: 'var(--radius-md)',
                border: 'none',
                backgroundColor: filterCategory === 'tickets' ? 'var(--text-main)' : 'transparent',
                color: filterCategory === 'tickets' ? '#ffffff' : 'var(--text-muted)',
                fontSize: '12px',
                fontWeight: 500,
                cursor: 'pointer'
              }}
            >
              Ticket updates
            </button>
            <button
              onClick={() => setFilterCategory('assignments')}
              style={{
                padding: '5px 12px',
                borderRadius: 'var(--radius-md)',
                border: 'none',
                backgroundColor: filterCategory === 'assignments' ? 'var(--text-main)' : 'transparent',
                color: filterCategory === 'assignments' ? '#ffffff' : 'var(--text-muted)',
                fontSize: '12px',
                fontWeight: 500,
                cursor: 'pointer'
              }}
            >
              Assignments
            </button>
            <button
              onClick={() => setFilterCategory('settings')}
              style={{
                padding: '5px 12px',
                borderRadius: 'var(--radius-md)',
                border: 'none',
                backgroundColor: filterCategory === 'settings' ? 'var(--text-main)' : 'transparent',
                color: filterCategory === 'settings' ? '#ffffff' : 'var(--text-muted)',
                fontSize: '12px',
                fontWeight: 500,
                cursor: 'pointer'
              }}
            >
              Settings changes
            </button>
          </div>

          <div style={{ minWidth: '280px', position: 'relative' }}>
            <Search size={14} color="#94a3b8" style={{ position: 'absolute', left: '10px', top: '10px' }} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search actions by person or ticket..."
              style={{
                width: '100%',
                height: '32px',
                paddingLeft: '32px',
                paddingRight: '12px',
                backgroundColor: '#f8fafc',
                border: '1px solid var(--border-subtle)',
                borderRadius: 'var(--radius-md)',
                fontSize: '12px',
                outline: 'none'
              }}
            />
          </div>
        </div>
      </div>

      {/* Audit Log Table */}
      <div className="ops-card" style={{ padding: '0', overflow: 'hidden', marginBottom: '20px' }}>
        <table className="ops-table">
          <thead>
            <tr>
              <th style={{ width: '150px' }}>Time</th>
              <th style={{ width: '200px' }}>Person</th>
              <th>Action Taken</th>
              <th>Item Affected</th>
              <th style={{ textAlign: 'right', width: '120px' }}>Status</th>
            </tr>
          </thead>
          <tbody>
            {paginatedLogs.map((log) => (
              <tr key={log.id}>
                <td style={{ color: 'var(--text-subtle)', fontSize: '12px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: 'var(--primary)' }} />
                    <span>{log.time}</span>
                  </div>
                </td>
                <td>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <div style={{ 
                      width: '26px', 
                      height: '26px', 
                      borderRadius: '50%', 
                      backgroundColor: '#0f172a', 
                      color: '#ffffff', 
                      fontSize: '10px', 
                      fontWeight: 600, 
                      display: 'flex', 
                      alignItems: 'center', 
                      justifyContent: 'center' 
                    }}>
                      {log.personName.slice(0, 2).toUpperCase()}
                    </div>
                    <div>
                      <div style={{ fontWeight: 600, color: 'var(--text-main)', fontSize: '13px' }}>{log.personName}</div>
                      <div style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>{log.personRole}</div>
                    </div>
                  </div>
                </td>
                <td style={{ color: 'var(--text-main)', fontWeight: 500 }}>
                  {log.actionTaken}
                </td>
                <td>
                  <span style={{ 
                    fontFamily: 'JetBrains Mono, monospace', 
                    fontSize: '11px', 
                    backgroundColor: '#f1f5f9', 
                    color: '#475569', 
                    padding: '2px 8px', 
                    borderRadius: '4px' 
                  }}>
                    {log.itemAffected}
                  </span>
                </td>
                <td style={{ textAlign: 'right' }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '12px', fontWeight: 600, color: '#16a34a' }}>
                    <span style={{ width: '5px', height: '5px', borderRadius: '50%', backgroundColor: '#16a34a' }} />
                    <span style={{ textTransform: 'capitalize' }}>{log.status}</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {/* Footer */}
        <div style={{ padding: '12px 20px', backgroundColor: '#fafafa', borderTop: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px' }}>
          <span style={{ color: 'var(--text-subtle)' }}>
            Showing {filteredLogs.length === 0 ? 0 : (currentPage - 1) * pageSize + 1}-{Math.min(currentPage * pageSize, filteredLogs.length)} of {filteredLogs.length} events (Page {currentPage} of {totalPages})
          </span>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button 
              onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
              disabled={currentPage <= 1}
              className="btn-secondary" 
              style={{ padding: '4px 10px', fontSize: '11px' }}
            >
              Previous
            </button>
            <button 
              onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages}
              className="btn-secondary" 
              style={{ padding: '4px 10px', fontSize: '11px' }}
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Immutable Record History Notice */}
      <div className="ops-card" style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'flex-start', gap: '14px' }}>
        <ShieldCheck size={22} color="var(--primary)" style={{ flexShrink: 0, marginTop: '2px' }} />
        <div>
          <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-main)', marginBottom: '4px' }}>
            Immutable Record History
          </div>
          <p style={{ fontSize: '12px', color: 'var(--text-muted)', lineHeight: 1.5 }}>
            Audit records are saved automatically and cannot be deleted or altered. Every modification across tickets, shift rosters, and platform settings is permanently retained for security and accountability.
          </p>
        </div>
      </div>
    </div>
  );
};
