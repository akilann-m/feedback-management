export type Priority = 'critical' | 'high' | 'medium' | 'low' | 'urgent' | 'normal';
export type Status = 'open' | 'assigned' | 'in_progress' | 'pending_client' | 'pending_dev' | 'resolved' | 'closed';
export type Availability = 'available' | 'on_break' | 'offline' | 'on_leave';

export interface Attachment {
  id: string;
  name: string;
  size: string;
  type: 'image' | 'video' | 'pdf' | 'log' | 'url' | 'audio';
  url: string;
  scanVerdict: 'clean' | 'infected' | 'unavailable' | 'rejected_mime';
  isolatedComplaintId?: number;
  isResolutionProof?: boolean;
}

export interface Comment {
  id: string;
  authorName: string;
  authorRole: 'client' | 'agent' | 'lead' | 'system';
  isInternal: boolean;
  content: string;
  createdAt: string;
  isMissingEvidenceRequest?: boolean;
}

export interface Subtask {
  index: number;
  title: string;
  priority: Priority;
  category: string;
  status: string;
  affectedModule?: string;
}

export interface TicketLink {
  targetTicketNumber: string;
  relationship: string; // 'relates_to', 'blocks', 'is_blocked_by', 'duplicate_of', 'caused_by'
  createdAt: string;
}

export interface Ticket {
  id: string;
  ticketNumber: string; // e.g. TCK-00142
  ticketToken?: string; // subaddress token tk-...
  subject: string;
  client: string;
  clientContact: string;
  priority: Priority;
  status: Status;
  assigneeName: string;
  assigneeInitials: string;
  assigneeRole: string;
  slaMinutesRemaining: number;
  slaDueLabel: string;
  isSlaWarning?: boolean;
  isSlaBreached?: boolean;
  updatedAt: string;
  description: string;
  category: string;
  comments: Comment[];
  attachments: Attachment[];
  hasPromptInjectionAlert?: boolean;
  
  // AI Intelligence & Human Review
  extractedError?: string;
  affectedModule?: string;
  stepsToReproduce?: string;
  expectedBehavior?: string;
  actualBehavior?: string;
  aiConfidenceScore?: number;
  humanReviewed?: boolean;
  
  // Multi-Issue & Linking
  subtasks?: Subtask[];
  links?: TicketLink[];
  mergedIntoTicketId?: string;
  
  // Handover & Quality Control
  handoverStatus?: 'pending_acknowledgement' | 'acknowledged';
  resolutionSummary?: string;
  notificationRecipients?: string[];
  handoverNotes?: string;
  backupAssigneeName?: string;
}

export interface EmailMessage {
  id: string;
  messageId: string;
  fromName: string;
  fromEmail: string;
  toEmail: string;
  subject: string;
  snippet: string;
  body: string;
  receivedAt: string;
  isUnread: boolean;
  hasAttachments: boolean;
  isDkimVerified: boolean;
  relatedTicketNumber?: string;
  attachments: Attachment[];
}

export interface TeamMember {
  id: string;
  name: string;
  email?: string;
  initials: string;
  role: string;
  shift: string;
  availability: Availability;
  activeTickets: number;
  avgResolutionMinutes: number;
  breakMinutesRemaining?: number;
  backupAssigneeId?: string;
  backupAssigneeName?: string;
  leaveReason?: string;
  isActive?: boolean;
}

export interface ShiftHandover {
  id: string;
  fromUser: string;
  toUser: string;
  ticketCount: number;
  tickets: string[];
  notes: string;
  status: 'pending_acknowledgement' | 'acknowledged';
  createdAt: string;
  acknowledgedAt?: string;
  isEscalated?: boolean;
}

export interface AuditLogEntry {
  id: string;
  time: string;
  personName: string;
  personRole: string;
  actionTaken: string;
  itemAffected: string;
  status: 'completed' | 'verified' | 'flagged';
  details?: string;
}

export interface CoverageSlot {
  timeRange: string;
  count: number;
  isCurrent: boolean;
}

export interface SuggestedReply {
  ticketNumber: string;
  suggestedReply: string;
  humanReviewRequired: boolean;
  disclaimer: string;
}
