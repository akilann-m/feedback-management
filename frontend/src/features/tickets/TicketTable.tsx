import React from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import type { TicketRow } from '../../api/tickets';
import { useListRowRipple } from '../../lib/motion';
import { useLiveNow } from '../../lib/sla';
import { SlaBadge } from '../../components/SlaControls';

interface Props {
  isClient: boolean;
  isLoading: boolean;
  tickets: TicketRow[];
  visibleCols: string[];
  selectedIds: string[];
  setSelectedIds: React.Dispatch<React.SetStateAction<string[]>>;
  sortBy: string;
  sortDir: 'asc' | 'desc';
  onToggleSort: (field: string) => void;
  onSelectTicket: (id: string) => void;
}

export const TicketTable: React.FC<Props> = ({
  isClient,
  isLoading,
  tickets,
  visibleCols,
  selectedIds,
  setSelectedIds,
  sortBy,
  sortDir,
  onToggleSort,
  onSelectTicket,
}) => {
  const tableRef = useListRowRipple('tbody tr', [tickets.length, sortBy, sortDir]);
  const hasActiveSla = !isClient && tickets.some((t) => t.sla?.enabled && !t.status.is_closed);
  const nowMs = useLiveNow(hasActiveSla, 1000);

  const renderSortHeader = (label: string, field: string, minWidth?: string) => {
    const active = sortBy === field;
    return (
      <th
        onClick={() => onToggleSort(field)}
        title={`Sort by ${label} (${active && sortDir === 'asc' ? 'descending' : 'ascending'})`}
        style={{
          cursor: 'pointer',
          userSelect: 'none',
          whiteSpace: 'nowrap',
          minWidth,
        }}
      >
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            color: active ? 'var(--primary)' : 'inherit',
          }}
        >
          <span>{label}</span>
          {active ? (
            sortDir === 'asc' ? (
              <ArrowUp size={13} color="var(--primary)" />
            ) : (
              <ArrowDown size={13} color="var(--primary)" />
            )
          ) : (
            <ArrowUpDown size={12} style={{ opacity: 0.45 }} />
          )}
        </span>
      </th>
    );
  };

  return (
    <div ref={tableRef} className="ops-card fb-anim" style={{ padding: 0, overflowX: 'auto' }}>
      <table className="ops-table">
        <thead>
          <tr>
            {!isClient && (
              <th style={{ width: '36px' }}>
                <input
                  type="checkbox"
                  checked={tickets.length > 0 && tickets.every((t) => selectedIds.includes(t.id))}
                  onChange={() =>
                    setSelectedIds((prev) => (tickets.every((t) => prev.includes(t.id)) ? [] : tickets.map((t) => t.id)))
                  }
                />
              </th>
            )}
            {visibleCols.includes('serial') && renderSortHeader('ID / Sl No', 'serial_no')}
            {visibleCols.includes('project') && renderSortHeader('Project', 'project')}
            {visibleCols.includes('module') && renderSortHeader('Module', 'module')}
            {visibleCols.includes('category') && renderSortHeader('Category', 'category')}
            {visibleCols.includes('date') && renderSortHeader('Date', 'created_at')}
            {visibleCols.includes('severity') && renderSortHeader('Severity', 'severity')}
            {visibleCols.includes('raised_by') && !isClient && renderSortHeader('Raised By', 'raised_by')}
            {visibleCols.includes('description') && renderSortHeader('Observation / Description', 'subject', '280px')}
            {visibleCols.includes('status') && renderSortHeader('Status', 'status')}
            {visibleCols.includes('deadline') && renderSortHeader('Deadline', 'deadline_date')}
            {visibleCols.includes('owner') && !isClient && <th>Action Owner & Routing</th>}
          </tr>
        </thead>
        <tbody>
          {isLoading ? (
            <tr>
              <td colSpan={12} style={{ textAlign: 'center', padding: '28px', color: 'var(--text-subtle)' }}>
                Loading observations...
              </td>
            </tr>
          ) : tickets.length === 0 ? (
            <tr>
              <td colSpan={12} style={{ textAlign: 'center', padding: '28px', color: 'var(--text-subtle)' }}>
                No matching tickets found.
              </td>
            </tr>
          ) : (
            tickets.map((t) => (
              <tr key={t.id} className="clickable" onClick={() => onSelectTicket(t.id)}>
                {!isClient && (
                  <td onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(t.id)}
                      onChange={() =>
                        setSelectedIds((prev) => (prev.includes(t.id) ? prev.filter((x) => x !== t.id) : [...prev, t.id]))
                      }
                    />
                  </td>
                )}
                {visibleCols.includes('serial') && (
                  <td>
                    <div className="font-mono" style={{ fontWeight: 700, color: 'var(--primary)' }}>
                      {t.serial_no}
                    </div>
                    <div className="font-mono" style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>
                      {t.ticket_number}
                    </div>
                  </td>
                )}
                {visibleCols.includes('project') && (
                  <td>
                    <div style={{ fontWeight: 600 }}>{t.project.name}</div>
                    {!isClient && t.project.space_type && (
                      <div style={{ fontSize: '11px', color: 'var(--text-subtle)', textTransform: 'uppercase' }}>
                        {t.project.space_type}
                      </div>
                    )}
                  </td>
                )}
                {visibleCols.includes('module') && <td>{t.module?.name || '—'}</td>}
                {visibleCols.includes('category') && <td>{t.category?.name || '—'}</td>}
                {visibleCols.includes('date') && (
                  <td style={{ fontSize: '12px', color: 'var(--text-subtle)', whiteSpace: 'nowrap' }}>
                    {new Date(t.created_at).toLocaleDateString()}
                  </td>
                )}
                {visibleCols.includes('severity') && (
                  <td>
                    <span className={`badge badge-${t.severity}`}>
                      <span className="badge-dot" />
                      {t.severity}
                    </span>
                  </td>
                )}
                {visibleCols.includes('raised_by') && !isClient && <td>{t.raised_by_name}</td>}
                {visibleCols.includes('description') && (
                  <td>
                    <div style={{ fontWeight: 600, marginBottom: '2px' }}>{t.subject}</div>
                    <div
                      style={{
                        fontSize: '12px',
                        color: 'var(--text-muted)',
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {t.original_description}
                    </div>
                    {t.attachments.length > 0 && (
                      <div style={{ fontSize: '11px', color: 'var(--primary)', marginTop: '4px' }}>
                        {t.attachments.length} attachment(s)
                      </div>
                    )}
                  </td>
                )}
                {visibleCols.includes('status') && (
                  <td>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '4px' }}>
                      <span className={`badge ${t.status.is_closed ? 'badge-resolved' : 'badge-progress'}`}>
                        {t.status.name}
                      </span>
                      {!isClient && <SlaBadge sla={t.sla} isClosed={t.status.is_closed} nowMs={nowMs} />}
                      {t.is_blocked && !isClient && (
                        <div style={{ fontSize: '10.5px', color: '#ef4444', fontWeight: 600 }}>BLOCKED</div>
                      )}
                    </div>
                  </td>
                )}
                {visibleCols.includes('deadline') && (
                  <td style={{ fontSize: '12px', whiteSpace: 'nowrap' }}>{t.deadline_date || '—'}</td>
                )}
                {visibleCols.includes('owner') && !isClient && (
                  <td>
                    <div style={{ fontWeight: 600 }}>{t.action_owner?.name || 'Unassigned'}</div>
                    {t.routing_preview && (
                      <div style={{ fontSize: '10.5px', color: 'var(--text-subtle)', marginTop: '2px' }}>
                        <div>To: {t.routing_preview.to_emails.join(', ')}</div>
                        {t.routing_preview.cc_emails.length > 0 && (
                          <div>
                            CC: {t.routing_preview.cc_emails.slice(0, 2).join(', ')}
                            {t.routing_preview.cc_emails.length > 2 ? '…' : ''}
                          </div>
                        )}
                      </div>
                    )}
                  </td>
                )}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
};
