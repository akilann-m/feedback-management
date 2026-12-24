import type { UserProfile } from '../../api/auth';

export interface StaffOption {
  id: string;
  name: string;
  email: string;
  role: { name: string; dashboard_archetype: string };
}

export interface AvailabilityOption {
  value: UserProfile['availability'];
  label: string;
  desc: string;
  dotColor: string;
}

export const AVAILABILITY_OPTIONS: AvailabilityOption[] = [
  {
    value: 'available',
    label: 'Available',
    desc: 'Active & ready for ticket assignments',
    dotColor: 'var(--resolved-dot)',
  },
  {
    value: 'on_break',
    label: 'On Break',
    desc: 'Stepped away briefly during shift',
    dotColor: 'var(--high-dot)',
  },
  {
    value: 'offline',
    label: 'Offline',
    desc: 'Signed off / outside working hours',
    dotColor: 'var(--low-dot)',
  },
  {
    value: 'on_leave',
    label: 'On Leave',
    desc: 'Planned leave — route tickets to backup',
    dotColor: 'var(--urgent-dot)',
  },
];

export const SHIFT_PRESETS = [
  'Standard',
  'Morning (08:00–17:00)',
  'Afternoon (13:00–22:00)',
  'Night / On-Call',
  'Flexible',
];

export const TIMEZONE_OPTIONS = [
  'Asia/Kolkata',
  'UTC',
  'Europe/London',
  'America/New_York',
  'America/Los_Angeles',
  'Asia/Singapore',
  'Australia/Sydney',
];
