import type { Ticket, EmailMessage, TeamMember, AuditLogEntry, CoverageSlot, ShiftHandover } from './types';

export const INITIAL_TICKETS: Ticket[] = [
  {
    id: 'tck-142',
    ticketNumber: 'TCK-00142',
    subject: 'Payment checkout error during checkout webhook',
    client: 'Apex Global',
    clientContact: 'Sarah Jenkins',
    priority: 'critical',
    status: 'in_progress',
    assigneeName: 'Dharshan',
    assigneeInitials: 'DH',
    assigneeRole: 'Support Lead',
    slaMinutesRemaining: 18,
    slaDueLabel: '18m left',
    updatedAt: 'Just now',
    category: 'Checkout',
    description: 'When clients checkout via Visa or Mastercard 3D Secure, the response webhook from our EU gateway times out at exactly 30,000ms. Affected 14 checkout sessions between 09:00 and 11:30 UTC today.',
    extractedError: '504 Gateway Timeout',
    affectedModule: 'Checkout & Webhooks',
    stepsToReproduce: '1. Add items to cart on EU storefront\n2. Proceed to Visa/Mastercard 3D Secure verification\n3. Complete OTP challenge and await webhook callback',
    expectedBehavior: 'Upstream gateway responds with 200 OK within 500ms and confirms order.',
    actualBehavior: 'Webhook callback times out at 30,000ms with HTTP 504 Gateway Timeout.',
    aiConfidenceScore: 0.94,
    humanReviewed: false,
    isSlaWarning: true,
    subtasks: [
      {
        index: 1,
        title: 'EU Gateway 3DS Webhook 504 Timeout',
        priority: 'critical',
        category: 'Checkout',
        status: 'in_progress',
        affectedModule: 'Checkout & Webhooks'
      },
      {
        index: 2,
        title: 'Secondary Redundant Route Latency Verification',
        priority: 'high',
        category: 'Infrastructure',
        status: 'open',
        affectedModule: 'Infrastructure & TLS'
      }
    ],
    comments: [
      {
        id: 'c-1',
        authorName: 'Sarah Jenkins',
        authorRole: 'client',
        isInternal: false,
        content: 'We noticed multiple payment drop-offs on EU storefronts. The webhook payload contains status 504. Please investigate urgently as this is blocking active customers.',
        createdAt: 'Today, 09:12 AM'
      },
      {
        id: 'c-2',
        authorName: 'Dharshan',
        authorRole: 'agent',
        isInternal: true,
        content: 'Investigated gateway logs: found 504 Gateway Timeout from EU load balancer IP 194.28.12.4. Upstream gateway acknowledged packet queue backup. Preparing patch routing.',
        createdAt: 'Today, 09:35 AM'
      },
      {
        id: 'c-3',
        authorName: 'Dharshan',
        authorRole: 'agent',
        isInternal: false,
        content: 'Sarah, we have identified the bottleneck in the EU 3D Secure cluster and routed incoming webhook callbacks through our secondary redundant gateway. Could you please confirm if error rates have stabilized on your end?',
        createdAt: 'Today, 09:48 AM'
      }
    ],
    attachments: [
      {
        id: 'att-1',
        name: 'checkout_session_error_capture.png',
        size: '1.8 MB',
        type: 'image',
        url: '/checkout_session_error_capture.png',
        scanVerdict: 'clean',
        isolatedComplaintId: 1
      },
      {
        id: 'att-2',
        name: 'screen_recording_repro_full.mp4',
        size: '14.2 MB',
        type: 'video',
        url: '/checkout_session_error_capture.png',
        scanVerdict: 'clean',
        isolatedComplaintId: 1
      },
      {
        id: 'att-3',
        name: 'gateway_audit_statement_eur.pdf',
        size: '3.4 MB',
        type: 'pdf',
        url: '/gateway_audit_statement_eur.pdf',
        scanVerdict: 'clean',
        isolatedComplaintId: 1
      }
    ]
  },
  {
    id: 'tck-139',
    ticketNumber: 'TCK-00139',
    subject: 'Login issue with single sign-on redirect loop',
    client: 'Vanguard Financial',
    clientContact: 'Dominic H.',
    priority: 'high',
    status: 'assigned',
    assigneeName: 'Rohit',
    assigneeInitials: 'RO',
    assigneeRole: 'Technical Specialist',
    slaMinutesRemaining: 72,
    slaDueLabel: '1h 12m left',
    updatedAt: '24m ago',
    category: 'Access',
    description: 'Staff members using Okta SAML 2.0 receive an infinite redirect loop when accessing the analytics dashboard. Cleared browser cookies does not resolve.',
    comments: [
      {
        id: 'c-4',
        authorName: 'Dominic H.',
        authorRole: 'client',
        isInternal: false,
        content: 'SSO assertion is passing according to Okta logs, but the app lands back on /login?error=invalid_token.',
        createdAt: 'Today, 08:05 AM'
      },
      {
        id: 'c-5',
        authorName: 'Rohit',
        authorRole: 'agent',
        isInternal: true,
        content: 'Token clock skew mismatch detected: client IdP clock is 4.5 minutes ahead. Extending tolerance window.',
        createdAt: 'Today, 08:15 AM'
      }
    ],
    attachments: [
      {
        id: 'att-4',
        name: 'okta_saml_trace_dump.log',
        size: '420 KB',
        type: 'log',
        url: '#',
        scanVerdict: 'clean'
      }
    ]
  },
  {
    id: 'tck-138',
    ticketNumber: 'TCK-00138',
    subject: 'Security certificate expiration warning on API domain',
    client: 'Meridian Health',
    clientContact: 'Dr. Aris',
    priority: 'high',
    status: 'in_progress',
    assigneeName: 'Dharshan',
    assigneeInitials: 'DH',
    assigneeRole: 'Support Lead',
    slaMinutesRemaining: 165,
    slaDueLabel: '2h 45m left',
    updatedAt: '1h ago',
    category: 'Security',
    description: 'Automated monitoring detected that the wildcard TLS certificate for api.meridianhealth.com expires in 48 hours. Auto-renewal acme-challenge failed.',
    comments: [
      {
        id: 'c-6',
        authorName: 'Dr. Aris',
        authorRole: 'client',
        isInternal: false,
        content: 'Please verify DNS CAA records so Let\'s Encrypt can re-issue without manual DNS TXT propagation.',
        createdAt: 'Today, 07:30 AM'
      }
    ],
    attachments: []
  },
  {
    id: 'tck-135',
    ticketNumber: 'TCK-00135',
    subject: 'Request to increase daily webhook throughput limit',
    client: 'Nexus Logistics',
    clientContact: 'Lucas Z.',
    priority: 'medium',
    status: 'pending_client',
    assigneeName: 'Yokesh',
    assigneeInitials: 'YO',
    assigneeRole: 'Cloud & Security Specialist',
    slaMinutesRemaining: 1200,
    slaDueLabel: 'Tomorrow',
    updatedAt: '2h ago',
    category: 'Billing',
    description: 'Due to Black Friday shipping surges, Nexus Logistics needs webhook throughput expanded from 50 req/sec to 250 req/sec across fleet endpoints.',
    comments: [],
    attachments: []
  },
  {
    id: 'tck-131',
    ticketNumber: 'TCK-00131',
    subject: 'Quarterly activity report export failing with 500 error',
    client: 'Bluefin Data',
    clientContact: 'Ken M.',
    priority: 'low',
    status: 'open',
    assigneeName: 'Unassigned',
    assigneeInitials: '--',
    assigneeRole: 'Queue',
    slaMinutesRemaining: 4320,
    slaDueLabel: '3 days',
    updatedAt: 'Yesterday',
    category: 'Reports',
    description: 'Attempting to download the 50,000 row CSV export results in a timeout after 60 seconds.',
    comments: [],
    attachments: []
  },
  {
    id: 'tck-129',
    ticketNumber: 'TCK-00129',
    subject: 'Database connection lag after schema upgrade',
    client: 'HyperScale Cloud',
    clientContact: 'SRE Incident Lead',
    priority: 'critical',
    status: 'in_progress',
    assigneeName: 'Saravanan',
    assigneeInitials: 'SA',
    assigneeRole: 'Operations Lead',
    slaMinutesRemaining: 32,
    slaDueLabel: '32m left',
    updatedAt: '12m ago',
    category: 'Database',
    description: 'Query latency spiked to 2.4s following index creation on transaction_history table. Read replicas experiencing replication lag.',
    comments: [],
    attachments: []
  },
  {
    id: 'tck-125',
    ticketNumber: 'TCK-00125',
    subject: 'Customer account GDPR data wipe verification request',
    client: 'Vertex Therapeutics',
    clientContact: 'Legal / Compliance',
    priority: 'medium',
    status: 'pending_dev',
    assigneeName: 'Keerthana',
    assigneeInitials: 'KE',
    assigneeRole: 'Escalations Specialist',
    slaMinutesRemaining: 5760,
    slaDueLabel: '4 days',
    updatedAt: '3h ago',
    category: 'Privacy',
    description: 'Subject Access Request #EU-8841: verify irreversible erasure of patient identifiers across backup snapshots.',
    comments: [],
    attachments: []
  }
];

export const INITIAL_EMAILS: EmailMessage[] = [
  {
    id: 'em-1',
    messageId: '<20261012.091218.apex.support@apexglobal.com>',
    fromName: 'Sarah Jenkins',
    fromEmail: 'sarah.jenkins@apexglobal.com',
    toEmail: 'support+tk-a7b9c1d2e3f4@opsdesk.internal',
    subject: 'Payment checkout error during checkout webhook',
    snippet: 'When clients checkout via Visa or Mastercard 3D Secure, the response webhook times out...',
    body: `Hi Support Team,\n\nWhen our clients attempt checkout via Visa or Mastercard 3D Secure, the response webhook from our EU gateway times out at exactly 30,000ms.\n\nAffected 14 checkout sessions between 09:00 and 11:30 UTC today.\n\nAPI Authorization Key: [API_KEY REDACTED]\nBearer Token: [BEARER_TOKEN REDACTED]\n\nAttached is the network trace and screenshot showing the 504 gateway response.\n\nBest regards,\nSarah Jenkins\nHead of Engineering, Apex Global`,
    receivedAt: 'Today, 09:12 AM',
    isUnread: true,
    hasAttachments: true,
    isDkimVerified: true,
    relatedTicketNumber: 'TCK-00142',
    attachments: [
      {
        id: 'att-1',
        name: 'checkout_session_error_capture.png',
        size: '1.8 MB',
        type: 'image',
        url: '/checkout_session_error_capture.png',
        scanVerdict: 'clean'
      },
      {
        id: 'att-2',
        name: 'screen_recording_repro_full.mp4',
        size: '14.2 MB',
        type: 'video',
        url: '/checkout_session_error_capture.png',
        scanVerdict: 'clean'
      }
    ]
  },
  {
    id: 'em-2',
    messageId: '<20261012.080511.vanguard.sso@vanguard.com>',
    fromName: 'Dominic H.',
    fromEmail: 'dominic.h@vanguardfinancial.com',
    toEmail: 'support@opsdesk.internal',
    subject: 'SSO login loop on analytics portal',
    snippet: 'Staff members using Okta SAML 2.0 receive an infinite redirect loop when accessing...',
    body: `Team,\n\nWe are seeing multiple login loop errors when employees authenticate via Okta.\nAssertion headers are attached.\n\nThanks,\nDominic`,
    receivedAt: 'Today, 08:05 AM',
    isUnread: false,
    hasAttachments: true,
    isDkimVerified: true,
    relatedTicketNumber: 'TCK-00139',
    attachments: [
      {
        id: 'att-4',
        name: 'okta_saml_trace_dump.log',
        size: '420 KB',
        type: 'log',
        url: '#',
        scanVerdict: 'clean'
      }
    ]
  },
  {
    id: 'em-3',
    messageId: '<20261012.071530.meridian.cert@meridianhealth.com>',
    fromName: 'Dr. Aris',
    fromEmail: 'aris.m@meridianhealth.com',
    toEmail: 'support@opsdesk.internal',
    subject: 'TLS Certificate Renewal Notice for API Gateway',
    snippet: 'Our automated compliance scan flagged the TLS certificate expiring in 48 hours...',
    body: `Hello Opsdesk,\n\nOur automated compliance audit flagged that api.meridianhealth.com has 48 hours before TLS cert expiration. Let us know when the renewed certificate is bound to production.\n\nDr. Aris`,
    receivedAt: 'Today, 07:15 AM',
    isUnread: false,
    hasAttachments: false,
    isDkimVerified: true,
    relatedTicketNumber: 'TCK-00138',
    attachments: []
  },
  {
    id: 'em-4',
    messageId: '<20261012.064012.nexus.billing@nexuslogistics.com>',
    fromName: 'Lucas Z.',
    fromEmail: 'lucas.z@nexuslogistics.com',
    toEmail: 'support@opsdesk.internal',
    subject: 'Request to increase daily webhook throughput',
    snippet: 'Due to peak season surge we are requesting a quota upgrade...',
    body: `Hi David,\n\nCan we please bump our webhook allowance before Thursday? Details inside.\n\nLucas`,
    receivedAt: 'Today, 06:40 AM',
    isUnread: false,
    hasAttachments: false,
    isDkimVerified: true,
    relatedTicketNumber: 'TCK-00135',
    attachments: []
  }
];

export const INITIAL_TEAM: TeamMember[] = [
  {
    id: 'tm-1',
    name: 'Dharshan',
    email: 'dharshan@opsdesk.internal',
    initials: 'DH',
    role: 'Support Lead',
    shift: 'Morning Shift (8 AM – 4 PM)',
    availability: 'available',
    activeTickets: 4,
    avgResolutionMinutes: 18
  },
  {
    id: 'tm-2',
    name: 'Rohit',
    email: 'rohit@opsdesk.internal',
    initials: 'RO',
    role: 'Technical Specialist',
    shift: 'Morning Shift (8 AM – 4 PM)',
    availability: 'on_break',
    activeTickets: 6,
    avgResolutionMinutes: 24,
    breakMinutesRemaining: 15
  },
  {
    id: 'tm-3',
    name: 'Yokesh',
    email: 'yokesh@opsdesk.internal',
    initials: 'YO',
    role: 'Cloud & Security Specialist',
    shift: 'Afternoon Shift (12 PM – 8 PM)',
    availability: 'available',
    activeTickets: 3,
    avgResolutionMinutes: 32
  },
  {
    id: 'tm-4',
    name: 'Saravanan',
    email: 'saravanan@opsdesk.internal',
    initials: 'SA',
    role: 'Operations Lead',
    shift: 'Afternoon Shift (12 PM – 8 PM)',
    availability: 'available',
    activeTickets: 5,
    avgResolutionMinutes: 28
  },
  {
    id: 'tm-5',
    name: 'Keerthana',
    email: 'keerthana@opsdesk.internal',
    initials: 'KE',
    role: 'Escalations Specialist',
    shift: 'Night Shift (8 PM – 4 AM)',
    availability: 'offline',
    activeTickets: 1,
    avgResolutionMinutes: 19
  }
];

export const INITIAL_AUDIT_LOGS: AuditLogEntry[] = [
  {
    id: 'aud-1',
    time: 'Today, 9:15 AM',
    personName: 'Dharshan',
    personRole: 'Support Lead',
    actionTaken: 'Updated ticket status to In Progress on #TCK-00142',
    itemAffected: '#TCK-00142 (Payment error)',
    status: 'completed'
  },
  {
    id: 'aud-2',
    time: 'Today, 8:42 AM',
    personName: 'Saravanan',
    personRole: 'Operations Lead',
    actionTaken: 'Handed over 3 active tickets to Rohit',
    itemAffected: 'Shift Handover',
    status: 'verified'
  },
  {
    id: 'aud-3',
    time: 'Today, 8:15 AM',
    personName: 'Rohit',
    personRole: 'Technical Specialist',
    actionTaken: 'Added internal team note on #TCK-00139 regarding SSO authentication',
    itemAffected: '#TCK-00139 (Staff login)',
    status: 'completed'
  },
  {
    id: 'aud-4',
    time: 'Yesterday, 4:30 PM',
    personName: 'Keerthana',
    personRole: 'Escalations Specialist',
    actionTaken: 'Resolved ticket #TCK-00125 after confirmation from client',
    itemAffected: '#TCK-00125 (Billing sync)',
    status: 'completed'
  },
  {
    id: 'aud-5',
    time: 'Yesterday, 2:10 PM',
    personName: 'Saravanan',
    personRole: 'Operations Lead',
    actionTaken: 'Adjusted automatic urgent ticket escalation threshold from 30m to 15m',
    itemAffected: 'Escalation Rules',
    status: 'verified'
  },
  {
    id: 'aud-6',
    time: 'May 14, 11:20 AM',
    personName: 'System',
    personRole: 'Automated Scheduler',
    actionTaken: 'Automatically reassigned unacknowledged ticket to on-call responder',
    itemAffected: '#TCK-00120 (Database lag)',
    status: 'completed'
  }
];

export const COVERAGE_SLOTS: CoverageSlot[] = [
  { timeRange: '00:00 - 04:00', count: 2, isCurrent: false },
  { timeRange: '04:00 - 08:00', count: 3, isCurrent: false },
  { timeRange: '08:00 - 12:00', count: 7, isCurrent: false },
  { timeRange: '12:00 - 16:00', count: 8, isCurrent: true },
  { timeRange: '16:00 - 20:00', count: 4, isCurrent: false },
  { timeRange: '20:00 - 24:00', count: 2, isCurrent: false }
];

export const INITIAL_HANDOVERS: ShiftHandover[] = [
  {
    id: 'hnd-101',
    fromUser: 'Dharshan',
    toUser: 'Rohit',
    ticketCount: 3,
    tickets: ['TCK-00142', 'TCK-00139', 'TCK-00138'],
    notes: 'Morning to afternoon shift rotation. High alert on TCK-00142 checkout webhook 504 and TCK-00138 SSL renewal.',
    status: 'pending_acknowledgement',
    createdAt: 'Today, 8:42 AM',
    isEscalated: false
  },
  {
    id: 'hnd-100',
    fromUser: 'Yokesh',
    toUser: 'Dharshan',
    ticketCount: 2,
    tickets: ['TCK-00135', 'TCK-00132'],
    notes: 'Night to morning rotation handover completed without incidents.',
    status: 'acknowledged',
    createdAt: 'Today, 8:00 AM',
    acknowledgedAt: 'Today, 8:05 AM',
    isEscalated: false
  }
];
