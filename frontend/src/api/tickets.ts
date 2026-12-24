import type { SpaceType } from './projects';

export type Severity = 'critical' | 'high' | 'medium' | 'low';

export interface TicketSlaState {
  enabled: boolean;
  minutes?: number | null;
  due_at?: string | null;
  breached_at?: string | null;
  is_breached: boolean;
  status: 'none' | 'active' | 'breached' | 'met' | 'closed_breached';
  remaining_seconds?: number;
}

export interface TicketRow {
  id: string;
  serial_no: number;
  ticket_number: string;
  ticket_token: string;
  project: { id: string; code: string; name: string; space_type?: SpaceType | null };
  module: { id: string; name: string } | null;
  category: { id: string; name: string } | null;
  status: {
    id: string;
    name: string;
    raw_name: string;
    client_label: string;
    is_closed: boolean;
    is_aging: boolean;
    requires_deadline: boolean;
    requires_remarks: boolean;
  };
  severity: Severity;
  source: string;
  raised_by_perspective: string;
  subject: string;
  original_description: string;
  bs_translated_brief?: string | null;
  remarks?: string | null;
  client_status_note?: string | null;
  is_client_visible: boolean;
  is_blocked: boolean;
  blocker_reason?: string | null;
  deadline_date?: string | null;
  raised_by_name: string;
  assigned_team_id?: string | null;
  custom_fields?: Record<string, unknown>;
  action_owner: { id: string; name: string; initials: string; email: string } | null;
  routing_preview?: { leader: string; to_emails: string[]; cc_emails: string[] } | null;
  attachments: Array<{
    id: string;
    file_name: string;
    mime_type: string;
    size_bytes: number;
    scan_verdict: string;
    is_resolution_proof: boolean;
  }>;
  sla?: TicketSlaState | null;
  aging_minutes: number;
  created_at: string;
  updated_at: string;
  comments?: Array<{
    id: string;
    author_name: string;
    author_role_label: string;
    visibility: string;
    content: string;
    is_clarification_request: boolean;
    created_at: string;
  }>;
  meeting_notes?: Array<{
    id: string;
    title: string;
    meeting_date: string;
    summary: string;
  }>;
}
