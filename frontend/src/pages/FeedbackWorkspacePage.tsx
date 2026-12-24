import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertOctagon, BarChart3, Clock, Download, Columns3, Calendar } from 'lucide-react';
import { apiFetch } from '../api/client';
import type { ProjectItem, WorkflowStatusItem } from '../api/projects';
import type { TicketRow } from '../api/tickets';
import { useAuth } from '../context/AuthContext';
import { useStaggerEntrance } from '../lib/motion';
import { ALL_COLUMNS, type ModuleOption, type StaffUserOption, type SurveyChartsData } from '../features/tickets/types';
import { TicketSurveyCharts } from '../features/tickets/TicketSurveyCharts';
import { TicketFilterBar } from '../features/tickets/TicketFilterBar';
import { TicketTable } from '../features/tickets/TicketTable';
import { TicketBulkBar } from '../features/tickets/TicketBulkBar';
import { MeetingNotesModal } from '../features/tickets/MeetingNotesModal';
import { SlaBreachAlertsBanner } from '../features/tickets/SlaBreachAlertsBanner';
import { SlaTimersModal } from '../features/tickets/SlaTimersModal';

interface FeedbackWorkspacePageProps {
  onSelectTicket: (id: string) => void;
  defaultOnlyMine?: boolean;
  lockedProjectId?: string;
  embedded?: boolean;
}

export const FeedbackWorkspacePage: React.FC<FeedbackWorkspacePageProps> = ({
  onSelectTicket,
  defaultOnlyMine = false,
  lockedProjectId,
  embedded = false,
}) => {
  const { user, hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const isClient = user?.role.dashboard_archetype === 'client';
  const canConfigureSla = !isClient && (hasPermission('project:configure') || user?.role.dashboard_archetype === 'admin');

  const [projectId, setProjectId] = useState(lockedProjectId || '');
  const effectiveProjectId = lockedProjectId || projectId;
  const [spaceType, setSpaceType] = useState('');
  const [moduleId, setModuleId] = useState('');
  const [severity, setSeverity] = useState('');
  const [statusId, setStatusId] = useState('');
  const [source, setSource] = useState('');
  const [raisedBy, setRaisedBy] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');
  const [onlyMine, setOnlyMine] = useState(defaultOnlyMine);
  const [onlyBreached, setOnlyBreached] = useState(false);
  const [sortBy, setSortBy] = useState<string>('serial_no');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [showCharts, setShowCharts] = useState(false);
  const [showColumnsMenu, setShowColumnsMenu] = useState(false);
  const [showMeetingModal, setShowMeetingModal] = useState(false);
  const [showSlaTimersModal, setShowSlaTimersModal] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkOwnerId, setBulkOwnerId] = useState('');
  const [bulkStatusId, setBulkStatusId] = useState('');
  const [bulkDeadline, setBulkDeadline] = useState('');

  const defaultCols = useMemo(
    () =>
      isClient
        ? ['serial', 'project', 'module', 'category', 'date', 'severity', 'description', 'status']
        : ALL_COLUMNS.map((c) => c.key),
    [isClient]
  );
  const [visibleCols, setVisibleCols] = useState<string[]>(
    user?.preferences?.column_filters?.feedback || defaultCols
  );

  const headerRef = useStaggerEntrance('.fb-anim', []);

  const { data: projectsRes } = useQuery({
    queryKey: ['projects'],
    queryFn: () => apiFetch<{ data: ProjectItem[] }>('/projects'),
    enabled: !lockedProjectId,
  });
  const projects = projectsRes?.data || [];

  const { data: statusesRes } = useQuery({
    queryKey: ['statuses', effectiveProjectId],
    queryFn: () => apiFetch<{ data: WorkflowStatusItem[] }>(effectiveProjectId ? `/statuses?project_id=${effectiveProjectId}` : '/statuses'),
  });
  const statuses = statusesRes?.data || [];

  const activeModuleProjectId = effectiveProjectId || (projects.length === 1 ? projects[0].id : '');

  const { data: modulesRes } = useQuery({
    queryKey: ['modules', activeModuleProjectId],
    queryFn: () => apiFetch<{ data: ModuleOption[] }>(`/projects/${activeModuleProjectId}/modules`),
    enabled: Boolean(activeModuleProjectId),
  });
  const modules = modulesRes?.data || [];

  const { data: usersRes } = useQuery({
    queryKey: ['rbac-users', 'staff'],
    queryFn: () => apiFetch<{ data: StaffUserOption[] }>('/rbac/users?exclude_archetype=client'),
    enabled: !isClient,
    staleTime: 0,
  });
  const staffUsers = usersRes?.data || [];

  const { data: metaRes } = useQuery({
    queryKey: ['ticket-meta'],
    queryFn: () =>
      apiFetch<{
        severities: Array<{ value: string; label: string }>;
        sources: Array<{ value: string; label: string }>;
      }>('/tickets/meta'),
  });

  const queryString = useMemo(() => {
    const p = new URLSearchParams();
    if (effectiveProjectId) p.set('project_id', effectiveProjectId);
    if (spaceType && !lockedProjectId) p.set('space_type', spaceType);
    if (moduleId) p.set('module_id', moduleId);
    if (severity) p.set('severity', severity);
    if (statusId) p.set('status_id', statusId);
    if (source) p.set('source', source);
    if (raisedBy) p.set('raised_by', raisedBy);
    if (dateFrom) p.set('date_from', dateFrom);
    if (dateTo) p.set('date_to', dateTo);
    if (search) p.set('search', search);
    if (onlyMine) p.set('only_mine', 'true');
    if (onlyBreached && !isClient) p.set('sla_breached', 'true');
    p.set('sort_by', sortBy);
    p.set('sort_dir', sortDir);
    p.set('page', String(page));
    p.set('page_size', String(pageSize));
    return p.toString();
  }, [effectiveProjectId, lockedProjectId, spaceType, moduleId, severity, statusId, source, raisedBy, dateFrom, dateTo, search, onlyMine, onlyBreached, isClient, sortBy, sortDir, page, pageSize]);

  const { data: ticketsRes, isLoading } = useQuery({
    queryKey: ['tickets', queryString],
    queryFn: () => apiFetch<{ data: TicketRow[]; total: number }>(`/tickets?${queryString}`),
    staleTime: 0,
  });
  const tickets = ticketsRes?.data || [];
  const total = ticketsRes?.total || 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  const { data: chartsRes } = useQuery({
    queryKey: ['survey-charts', queryString],
    queryFn: () => apiFetch<SurveyChartsData>(`/tickets/survey-charts?${queryString}`),
    enabled: showCharts,
  });

  const toggleCol = async (key: string) => {
    const next = visibleCols.includes(key) ? visibleCols.filter((c) => c !== key) : [...visibleCols, key];
    setVisibleCols(next);
    await apiFetch('/auth/preferences', {
      method: 'PATCH',
      body: JSON.stringify({ column_filters: { feedback: next } }),
    }).catch(() => {});
  };

  const clearFilters = () => {
    setProjectId(lockedProjectId || '');
    setSpaceType('');
    setModuleId('');
    setSeverity('');
    setStatusId('');
    setSource('');
    setRaisedBy('');
    setDateFrom('');
    setDateTo('');
    setSearch('');
    setOnlyBreached(false);
    setSortBy('serial_no');
    setSortDir('desc');
    setPage(1);
  };

  const toggleSort = (field: string) => {
    if (sortBy === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir(field === 'serial_no' || field === 'created_at' || field === 'severity' ? 'desc' : 'asc');
    }
    setPage(1);
  };

  const handleBulkApply = async () => {
    if (selectedIds.length === 0) return;
    await apiFetch('/tickets/bulk-update', {
      method: 'POST',
      body: JSON.stringify({
        ticket_ids: selectedIds,
        action_owner_id: bulkOwnerId || undefined,
        status_id: bulkStatusId || undefined,
        deadline_date: bulkDeadline || undefined,
      }),
    });
    setSelectedIds([]);
    setBulkOwnerId('');
    setBulkStatusId('');
    setBulkDeadline('');
    await queryClient.invalidateQueries({ queryKey: ['tickets'] });
    await queryClient.invalidateQueries({ queryKey: ['project-detail'] });
  };

  return (
    <div ref={headerRef} className={embedded ? '' : 'page-canvas'}>
      <div
        className="fb-anim"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
          marginBottom: '18px',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div>
          {embedded ? (
            <h2 style={{ fontSize: '17px', fontWeight: 700 }}>Project Tickets ({total})</h2>
          ) : (
            <h1 style={{ fontSize: '23px', fontWeight: 700 }}>{isClient ? 'My Feedback' : 'Tickets'}</h1>
          )}
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', position: 'relative' }}>
          {!isClient && (
            <button
              type="button"
              onClick={() => {
                setOnlyBreached((v) => !v);
                setPage(1);
              }}
              className={onlyBreached ? 'btn-danger' : 'btn-secondary'}
              title="Filter tickets whose SLA timer has breached"
            >
              <AlertOctagon size={14} />
              <span>{onlyBreached ? 'Breached Only (On)' : 'SLA Breached'}</span>
            </button>
          )}

          {canConfigureSla && effectiveProjectId && (
            <button
              type="button"
              onClick={() => setShowSlaTimersModal(true)}
              className="btn-secondary"
              title="Configure universal SLA timers by severity for this project"
            >
              <Clock size={14} />
              <span>SLA Timers</span>
            </button>
          )}

          <button type="button" onClick={() => setShowCharts((s) => !s)} className="btn-primary">
            <BarChart3 size={14} />
            <span>{showCharts ? 'Hide Survey Charts' : 'Survey Charts'}</span>
          </button>

          {!isClient && (
            <button type="button" onClick={() => setShowMeetingModal(true)} className="btn-secondary">
              <Calendar size={14} />
              <span>Meeting Notes</span>
            </button>
          )}

          <button type="button" onClick={() => setShowColumnsMenu((s) => !s)} className="btn-secondary">
            <Columns3 size={14} />
            <span>Column filter ({visibleCols.length}/{ALL_COLUMNS.length})</span>
          </button>

          {showColumnsMenu && (
            <div
              className="ops-card"
              style={{
                position: 'absolute',
                top: '42px',
                right: '130px',
                zIndex: 60,
                width: '230px',
                padding: '12px',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
              }}
            >
              {ALL_COLUMNS.filter((c) => !(isClient && (c.key === 'owner' || c.key === 'raised_by'))).map((col) => (
                <label key={col.key} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', cursor: 'pointer' }}>
                  <input type="checkbox" checked={visibleCols.includes(col.key)} onChange={() => toggleCol(col.key)} />
                  <span>{col.label}</span>
                </label>
              ))}
            </div>
          )}

          <a href={`/api/v1/tickets/export.xlsx?${queryString}`} className="btn-secondary" style={{ textDecoration: 'none' }}>
            <Download size={14} />
            <span>Export Excel</span>
          </a>
        </div>
      </div>

      {!isClient && (
        <SlaBreachAlertsBanner
          projectId={effectiveProjectId || undefined}
          onSelectTicket={onSelectTicket}
        />
      )}

      {showCharts && chartsRes && <TicketSurveyCharts data={chartsRes} />}

      <TicketFilterBar
        isClient={isClient}
        hideProjectFilter={Boolean(lockedProjectId)}
        projects={projects}
        modules={modules}
        statuses={statuses}
        severities={metaRes?.severities || []}
        sources={metaRes?.sources || []}
        activeModuleProjectId={activeModuleProjectId}
        search={search}
        setSearch={setSearch}
        projectId={effectiveProjectId}
        setProjectId={setProjectId}
        moduleId={moduleId}
        setModuleId={setModuleId}
        severity={severity}
        setSeverity={setSeverity}
        statusId={statusId}
        setStatusId={setStatusId}
        spaceType={spaceType}
        setSpaceType={setSpaceType}
        source={source}
        setSource={setSource}
        raisedBy={raisedBy}
        setRaisedBy={setRaisedBy}
        dateFrom={dateFrom}
        setDateFrom={setDateFrom}
        dateTo={dateTo}
        setDateTo={setDateTo}
        onlyMine={onlyMine}
        setOnlyMine={setOnlyMine}
        onClearFilters={clearFilters}
        ticketsCount={tickets.length}
        total={total}
        page={page}
        totalPages={totalPages}
        pageSize={pageSize}
        setPage={setPage}
        setPageSize={setPageSize}
      />

      <TicketTable
        isClient={isClient}
        isLoading={isLoading}
        tickets={tickets}
        visibleCols={visibleCols}
        selectedIds={selectedIds}
        setSelectedIds={setSelectedIds}
        sortBy={sortBy}
        sortDir={sortDir}
        onToggleSort={toggleSort}
        onSelectTicket={onSelectTicket}
      />

      {!isClient && (
        <TicketBulkBar
          selectedCount={selectedIds.length}
          staffUsers={staffUsers}
          statuses={statuses}
          bulkOwnerId={bulkOwnerId}
          setBulkOwnerId={setBulkOwnerId}
          bulkStatusId={bulkStatusId}
          setBulkStatusId={setBulkStatusId}
          bulkDeadline={bulkDeadline}
          setBulkDeadline={setBulkDeadline}
          onApply={handleBulkApply}
          onClear={() => setSelectedIds([])}
        />
      )}

      {showMeetingModal && (
        <MeetingNotesModal
          projectId={effectiveProjectId}
          projects={projects}
          selectedIds={selectedIds}
          onClose={() => setShowMeetingModal(false)}
        />
      )}

      {showSlaTimersModal && effectiveProjectId && (
        <SlaTimersModal
          projectId={effectiveProjectId}
          onClose={() => setShowSlaTimersModal(false)}
        />
      )}
    </div>
  );
};
