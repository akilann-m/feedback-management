import React from 'react';
import { Filter, Search } from 'lucide-react';
import type { ProjectItem, WorkflowStatusItem } from '../../api/projects';
import type { ModuleOption } from './types';

interface OptionItem {
  value: string;
  label: string;
}

interface Props {
  isClient: boolean;
  hideProjectFilter?: boolean;
  projects: ProjectItem[];
  modules: ModuleOption[];
  statuses: WorkflowStatusItem[];
  severities: OptionItem[];
  sources: OptionItem[];
  activeModuleProjectId: string;
  search: string;
  setSearch: (v: string) => void;
  projectId: string;
  setProjectId: (v: string) => void;
  moduleId: string;
  setModuleId: (v: string) => void;
  severity: string;
  setSeverity: (v: string) => void;
  statusId: string;
  setStatusId: (v: string) => void;
  spaceType: string;
  setSpaceType: (v: string) => void;
  source: string;
  setSource: (v: string) => void;
  raisedBy: string;
  setRaisedBy: (v: string) => void;
  dateFrom: string;
  setDateFrom: (v: string) => void;
  dateTo: string;
  setDateTo: (v: string) => void;
  onlyMine: boolean;
  setOnlyMine: (v: boolean) => void;
  onClearFilters: () => void;
  ticketsCount: number;
  total: number;
  page: number;
  totalPages: number;
  pageSize: number;
  setPage: (updater: number | ((p: number) => number)) => void;
  setPageSize: (n: number) => void;
}

export const TicketFilterBar: React.FC<Props> = ({
  isClient,
  hideProjectFilter = false,
  projects,
  modules,
  statuses,
  severities,
  sources,
  activeModuleProjectId,
  search,
  setSearch,
  projectId,
  setProjectId,
  moduleId,
  setModuleId,
  severity,
  setSeverity,
  statusId,
  setStatusId,
  spaceType,
  setSpaceType,
  source,
  setSource,
  raisedBy,
  setRaisedBy,
  dateFrom,
  setDateFrom,
  dateTo,
  setDateTo,
  onlyMine,
  setOnlyMine,
  onClearFilters,
  ticketsCount,
  total,
  page,
  totalPages,
  pageSize,
  setPage,
  setPageSize,
}) => (
  <div className="ops-card fb-anim" style={{ marginBottom: '16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
    <div style={{ display: 'grid', gridTemplateColumns: hideProjectFilter ? '1.6fr 1fr 1fr 1fr' : '1.6fr 1fr 1fr 1fr 1fr', gap: '10px' }}>
      <div style={{ position: 'relative' }}>
        <Search size={14} color="#94a3b8" style={{ position: 'absolute', left: '10px', top: '10px' }} />
        <input
          type="text"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search observations, ticket #, raised by..."
          style={{ width: '100%', height: '34px', paddingLeft: '32px', paddingRight: '10px', fontSize: '12.5px' }}
        />
      </div>

      {!hideProjectFilter && (
        <select
          value={projectId}
          onChange={(e) => {
            setProjectId(e.target.value);
            setModuleId('');
            setPage(1);
          }}
          style={{ height: '34px', padding: '0 8px', fontSize: '12.5px' }}
        >
          <option value="">All accessible projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {!isClient && p.space_type ? `[${p.space_type.toUpperCase()}] ` : ''}
              {p.name}
            </option>
          ))}
        </select>
      )}

      <select
        value={moduleId}
        onChange={(e) => {
          setModuleId(e.target.value);
          setPage(1);
        }}
        disabled={!activeModuleProjectId}
        style={{ height: '34px', padding: '0 8px', fontSize: '12.5px' }}
      >
        <option value="">{activeModuleProjectId ? 'All modules' : 'Select project for modules'}</option>
        {modules.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </select>

      <select
        value={severity}
        onChange={(e) => {
          setSeverity(e.target.value);
          setPage(1);
        }}
        style={{ height: '34px', padding: '0 8px', fontSize: '12.5px' }}
      >
        <option value="">All severities</option>
        {severities.map((sv) => (
          <option key={sv.value} value={sv.value}>
            {sv.label}
          </option>
        ))}
      </select>

      <select
        value={statusId}
        onChange={(e) => {
          setStatusId(e.target.value);
          setPage(1);
        }}
        style={{ height: '34px', padding: '0 8px', fontSize: '12.5px' }}
      >
        <option value="">All statuses</option>
        {statuses.map((s) => (
          <option key={s.id} value={s.id}>
            {isClient ? s.client_label : s.name}
          </option>
        ))}
      </select>
    </div>

    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', fontSize: '12px' }}>
      {!isClient && (
        <>
          {!hideProjectFilter && (
            <select value={spaceType} onChange={(e) => setSpaceType(e.target.value)} style={{ height: '32px', padding: '0 8px' }}>
              <option value="">All spaces</option>
              <option value="internal">Internal</option>
              <option value="external">External</option>
            </select>
          )}
          <select value={source} onChange={(e) => setSource(e.target.value)} style={{ height: '32px', padding: '0 8px' }}>
            <option value="">All sources</option>
            {sources.map((src) => (
              <option key={src.value} value={src.value}>
                {src.label}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={raisedBy}
            onChange={(e) => setRaisedBy(e.target.value)}
            placeholder="Raised by..."
            style={{ height: '32px', padding: '0 10px', width: '140px' }}
          />
        </>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
        <span style={{ color: 'var(--text-subtle)' }}>From</span>
        <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} style={{ height: '32px', padding: '0 8px' }} />
        <span style={{ color: 'var(--text-subtle)' }}>To</span>
        <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} style={{ height: '32px', padding: '0 8px' }} />
      </div>

      <label style={{ display: 'flex', alignItems: 'center', gap: '5px', cursor: 'pointer' }}>
        <input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} />
        <span>Only mine</span>
      </label>

      <button type="button" onClick={onClearFilters} className="btn-secondary" style={{ padding: '4px 10px', fontSize: '12px' }}>
        <Filter size={12} /> Clear filters
      </button>

      <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-subtle)' }}>
        <span>
          Showing {ticketsCount} of {total}
        </span>
        <select
          value={pageSize}
          onChange={(e) => {
            setPageSize(Number(e.target.value));
            setPage(1);
          }}
          style={{ height: '30px', padding: '0 6px' }}
        >
          {[5, 10, 25, 50].map((n) => (
            <option key={n} value={n}>
              {n} rows
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn-secondary"
          disabled={page <= 1}
          onClick={() => setPage((p) => p - 1)}
          style={{ padding: '4px 8px' }}
        >
          Prev
        </button>
        <span>
          {page}/{totalPages}
        </span>
        <button
          type="button"
          className="btn-secondary"
          disabled={page >= totalPages}
          onClick={() => setPage((p) => p + 1)}
          style={{ padding: '4px 8px' }}
        >
          Next
        </button>
      </div>
    </div>
  </div>
);
