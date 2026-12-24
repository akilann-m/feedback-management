export type Archetype = 'admin' | 'business_support' | 'developer' | 'client';

export interface RoleSummary {
  id: string;
  slug: string;
  name: string;
  dashboard_archetype: Archetype;
  ticket_form_mode: Archetype;
  hierarchy_rank: number;
}

export interface UserProfile {
  id: string;
  name: string;
  username?: string | null;
  email: string;
  initials: string;
  seniority: string;
  availability: 'available' | 'on_break' | 'offline' | 'on_leave';
  shift: string;
  reports_to_id?: string | null;
  reports_to_name?: string | null;
  backup_assignee_id?: string | null;
  backup_assignee_name?: string | null;
  preferences: {
    theme?: 'dark' | 'light';
    column_filters?: Record<string, string[]>;
    notify_on_assign?: boolean;
    notify_on_status_change?: boolean;
    profile?: {
      job_title?: string;
      phone?: string;
      timezone?: string;
      status_note?: string;
    };
  };
  project_flags?: number[];
  role: RoleSummary;
  permissions: string[];
  teams: Array<{ id: string; name: string; team_type: string; team_role: string }>;
}
