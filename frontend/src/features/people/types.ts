export interface UserRow {
  id: string;
  name: string;
  username?: string | null;
  email: string;
  seniority: string;
  reports_to_id?: string | null;
  reports_to_name?: string | null;
  active_tickets: number;
  is_active: boolean;
  project_flags?: number[];
  granted_permissions?: string[];
  role: { id: string; slug: string; name: string; dashboard_archetype: string };
}

export interface TeamRow {
  id: string;
  name: string;
  team_type: string;
  description?: string | null;
  lead_user_id?: string | null;
  project_flags?: number[];
  members: Array<{ user_id: string; name: string; team_role: string }>;
}

export interface RoleOption {
  id: string;
  slug: string;
  name: string;
}

export interface PermissionOption {
  id: string;
  key: string;
  description?: string;
}
