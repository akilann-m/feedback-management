import type { Severity } from './tickets';

export type SpaceType = 'internal' | 'external';

export interface ProjectItem {
  id: string;
  project_flag: number;
  code: string;
  slug: string;
  name: string;
  space_type?: SpaceType | null;
  client_org_name?: string | null;
  description?: string | null;
  status: string;
  health_summary?: string | null;
  custom_settings: Record<string, unknown>;
  sla_minutes?: Record<Severity, number> | null;
  stats: { total: number; open: number; blocked: number; closed: number; needs_translation?: number; sla_breached?: number };
  teams: Array<{ id: string; name: string; team_type: string }>;
  recent_meetings?: Array<{ id: string; title: string; meeting_date: string; summary: string; attendees: string[] }>;
  effective_role?: string;
  effective_permissions?: string[];
}

export interface ProjectModuleItem {
  id: string;
  project_id: string;
  name: string;
  description?: string | null;
  visibility: 'all' | 'internal_only';
  default_team_id?: string | null;
  default_assignee_id?: string | null;
  sort_order: number;
  status: 'active' | 'archived';
  created_at: string;
}

export interface ProjectCategoryItem {
  id: string;
  project_id: string;
  name: string;
  description?: string | null;
  visibility: 'all' | 'internal_only';
  default_severity: Severity;
  sort_order: number;
  status: 'active' | 'archived';
  created_at: string;
}

export interface WorkflowStatusItem {
  id: string;
  project_id?: string | null;
  name: string;
  description?: string | null;
  client_label: string;
  is_closed: boolean;
  is_aging: boolean;
  requires_deadline: boolean;
  requires_remarks: boolean;
  applies_to_feedback: boolean;
  auto_close_hours?: number | null;
  auto_target_status_name?: string | null;
  sort_order: number;
  status: 'active' | 'archived';
}
