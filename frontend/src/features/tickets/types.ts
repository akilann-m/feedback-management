export const ALL_COLUMNS = [
  { key: 'serial', label: 'ID / Sl No' },
  { key: 'project', label: 'Project' },
  { key: 'module', label: 'Module' },
  { key: 'category', label: 'Category' },
  { key: 'date', label: 'Date' },
  { key: 'severity', label: 'Severity' },
  { key: 'raised_by', label: 'Raised By' },
  { key: 'description', label: 'Description' },
  { key: 'status', label: 'Status' },
  { key: 'deadline', label: 'Deadline' },
  { key: 'owner', label: 'Action Owner & To/CC' },
] as const;

export const CHART_COLORS = ['#8B5A2B', '#B88655', '#587D44', '#C04A2F', '#A37B56', '#6E451F'];

export interface SurveyChartsData {
  total: number;
  by_module: Array<{ name: string; count: number }>;
  by_severity: Array<{ name: string; count: number }>;
  by_status: Array<{ name: string; count: number }>;
}

export interface MeetingNoteSummary {
  id: string;
  title: string;
  meeting_date: string;
  summary: string;
  attendees: string[];
}

export interface StaffUserOption {
  id: string;
  name: string;
  role: { name: string };
}

export interface ModuleOption {
  id: string;
  name: string;
}
