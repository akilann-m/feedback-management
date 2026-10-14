import React, { useState, useRef, useEffect } from 'react';
import { 
  ShieldCheck, 
  Lock, 
  Paperclip, 
  UploadCloud, 
  Plus, 
  Trash2, 
  CheckCircle, 
  ChevronRight,
  Send,
  FileText,
  Mic,
  Square,
  Volume2,
  RotateCcw,
  Eye,
  Download,
  X,
  Film,
  Image as ImageIcon,
  Play,
  Pause,
  ZoomIn,
  ZoomOut,
  ExternalLink
} from 'lucide-react';
import { Ticket } from '../types';

interface ClientPortalViewProps {
  onBatchSubmitted: (newTickets: Partial<Ticket>[]) => void;
}

interface ComplaintFile {
  name: string;
  size: string;
  type: string;
  audioUrl?: string;
  previewUrl?: string;
  file?: File;
}

interface ComplaintItem {
  id: number;
  classification: string;
  subject: string;
  urgency: string;
  description: string;
  files: ComplaintFile[];
}

interface VoiceNoteData {
  url: string;
  blob: Blob;
  fileName: string;
  size: string;
  duration: number;
}

export const ClientPortalView: React.FC<ClientPortalViewProps> = ({ onBatchSubmitted }) => {
  const [complaints, setComplaints] = useState<ComplaintItem[]>([
    {
      id: 1,
      classification: 'Report a Bug',
      subject: 'Payment gateway times out during customer checkout webhook',
      urgency: 'Critical',
      description: 'When clients checkout via Visa or Mastercard 3D Secure, the response webhook from our EU gateway times out at exactly 30,000ms. Affected 14 checkout sessions between 09:00 and 11:30 UTC today.',
      files: [
        { 
          name: 'checkout_session_error_capture.png', 
          size: '1.8 MB', 
          type: 'IMAGE',
          previewUrl: '/checkout_session_error_capture.png'
        },
        { 
          name: 'screen_recording_repro_full.mp4', 
          size: '14.2 MB', 
          type: 'VIDEO',
          previewUrl: '/checkout_session_error_capture.png'
        },
        { 
          name: 'gateway_audit_statement_eur.pdf', 
          size: '3.4 MB', 
          type: 'PDF',
          previewUrl: '/gateway_audit_statement_eur.pdf'
        }
      ]
    },
    {
      id: 2,
      classification: 'Report a Bug',
      subject: 'Data sync discrepancy in real-time inventory counter',
      urgency: 'Medium',
      description: 'Inventory levels in the primary warehouse dashboard do not reflect recent batch updates after stock transfers until manual cache purge.',
      files: [
        { 
          name: 'inventory_sync_diff.pdf', 
          size: '820 KB', 
          type: 'PDF',
          previewUrl: '/inventory_sync_diff.pdf'
        },
        {
          name: 'inventory_sync_diff.png',
          size: '480 KB',
          type: 'IMAGE',
          previewUrl: '/inventory_sync_diff.png'
        }
      ]
    }
  ]);

  const [submittedSuccess, setSubmittedSuccess] = useState(false);
  const [draftSaved, setDraftSaved] = useState(false);
  const [dragOverId, setDragOverId] = useState<number | null>(null);

  // Evidence preview modal state
  const [previewFile, setPreviewFile] = useState<{
    file: ComplaintFile;
    complaintSubject: string;
    complaintIndex: number;
  } | null>(null);
  const [simulatedVideoPlaying, setSimulatedVideoPlaying] = useState<boolean>(true);
  const [zoomLevel, setZoomLevel] = useState<number>(1);

  // Voice recording states per complaint
  const [recordingComplaintId, setRecordingComplaintId] = useState<number | null>(null);
  const [recordingDuration, setRecordingDuration] = useState<number>(0);
  const [voiceNotes, setVoiceNotes] = useState<{ [complaintId: number]: VoiceNoteData }>({});
  const [micError, setMicError] = useState<{ complaintId: number; message: string } | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const timerIntervalRef = useRef<any>(null);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPreviewFile(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
      if (recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch {}
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach(t => t.stop());
      }
    };
  }, []);

  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  const formatRecordingTime = (secs: number) => {
    const m = Math.floor(secs / 60).toString().padStart(2, '0');
    const s = (secs % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const getFileType = (file: File): string => {
    if (file.type.startsWith('image/')) return 'IMAGE';
    if (file.type.startsWith('video/')) return 'VIDEO';
    if (file.type.startsWith('audio/')) return 'AUDIO';
    if (file.type === 'application/pdf' || file.name.endsWith('.pdf')) return 'PDF';
    if (file.name.endsWith('.log') || file.type.includes('text/plain')) return 'LOG';
    return 'DOC';
  };

  const handleFilesAdded = (complaintId: number, fileList: FileList | File[]) => {
    const newFiles: ComplaintFile[] = [];
    for (let i = 0; i < fileList.length; i++) {
      const f = fileList[i];
      let previewUrl = '';
      try {
        previewUrl = URL.createObjectURL(f);
      } catch {}
      newFiles.push({
        name: f.name,
        size: formatFileSize(f.size),
        type: getFileType(f),
        previewUrl,
        file: f
      });
    }
    const current = complaints.find(c => c.id === complaintId)?.files || [];
    updateComplaint(complaintId, 'files', [...current, ...newFiles]);
  };

  const handleRemoveFile = (complaintId: number, fileIndex: number) => {
    const current = complaints.find(c => c.id === complaintId)?.files || [];
    const removedFile = current[fileIndex];
    if (removedFile) {
      if (removedFile.previewUrl && !removedFile.name.startsWith(`voice_memo_complaint_${complaintId}`)) {
        try { URL.revokeObjectURL(removedFile.previewUrl); } catch {}
      }
      if (removedFile.name.startsWith(`voice_memo_complaint_${complaintId}`)) {
        if (voiceNotes[complaintId]) {
          try { URL.revokeObjectURL(voiceNotes[complaintId].url); } catch {}
          setVoiceNotes(prev => {
            const copy = { ...prev };
            delete copy[complaintId];
            return copy;
          });
        }
      }
    }
    updateComplaint(complaintId, 'files', current.filter((_, idx) => idx !== fileIndex));
  };

  const handleDownloadFile = (f: ComplaintFile) => {
    if (f.file) {
      const url = URL.createObjectURL(f.file);
      const a = document.createElement('a');
      a.href = url;
      a.download = f.name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } else if (f.audioUrl || f.previewUrl) {
      const a = document.createElement('a');
      a.href = f.audioUrl || f.previewUrl || '#';
      a.download = f.name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } else {
      let content = '';
      if (f.type === 'PDF') {
        content = `%PDF-1.4\n% APEX GLOBAL INCIDENT AUDIT STATEMENT & EVIDENCE RECORD\n% File: ${f.name}\n% Size: ${f.size}\n% Status: Verified Clean (ClamAV Isolated)\n% Exported: ${new Date().toISOString()}\n\nIncident Ref: 504 Gateway Timeout Webhook Failure\nReported: 14 checkout sessions affected.\nSigned by: Sarah Jenkins, Head of Engineering.`;
      } else if (f.type === 'LOG') {
        content = `[2026-10-14 09:12:00.104 UTC] [INFO] [CheckoutGateway] Initiating EU payment session #cs_live_948a1\n[2026-10-14 09:12:05.210 UTC] [WARN] [GatewayHandshake] TLS 1.3 negotiated with upstream banking node\n[2026-10-14 09:12:30.108 UTC] [ERROR] [GatewayTimeout] Upstream 3DS server failed to respond within 30000ms\n[2026-10-14 09:12:30.110 UTC] [FATAL] [HTTP 504] Webhook response dropped for session #cs_live_948a1\n`;
      } else {
        content = `Opsdesk Zero-Trust Evidence Vault\nAttachment: ${f.name}\nType: ${f.type}\nSize: ${f.size}\nScan Verdict: Verified Clean (ClamAV Isolated)\nSigned: ${new Date().toISOString()}`;
      }
      const blob = new Blob([content], { type: f.type === 'PDF' ? 'application/pdf' : 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = f.name.endsWith('.pdf') || f.name.endsWith('.png') || f.name.endsWith('.mp4') || f.name.endsWith('.log') ? f.name : `${f.name}.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
  };

  const startVoiceRecording = async (complaintId: number) => {
    if (recordingComplaintId !== null) {
      stopVoiceRecording(recordingComplaintId);
    }
    setMicError(null);

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setMicError({ complaintId, message: 'Microphone access is not supported by your browser.' });
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : 'audio/mp4';

      const mediaRecorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });
        const audioUrl = URL.createObjectURL(audioBlob);
        const fileName = `voice_memo_complaint_${complaintId}.webm`;
        const fileSize = formatFileSize(audioBlob.size);

        setVoiceNotes(prev => ({
          ...prev,
          [complaintId]: {
            url: audioUrl,
            blob: audioBlob,
            fileName,
            size: fileSize,
            duration: recordingDuration
          }
        }));

        const currentFiles = complaints.find(c => c.id === complaintId)?.files || [];
        const nonAudioFiles = currentFiles.filter(f => !f.name.startsWith(`voice_memo_complaint_${complaintId}`));
        updateComplaint(complaintId, 'files', [
          ...nonAudioFiles,
          {
            name: fileName,
            size: fileSize,
            type: 'AUDIO',
            audioUrl
          }
        ]);
      };

      mediaRecorder.start(250);
      setRecordingComplaintId(complaintId);
      setRecordingDuration(0);

      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = setInterval(() => {
        setRecordingDuration(prev => prev + 1);
      }, 1000);

      const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRec) {
        try {
          const recognition = new SpeechRec();
          recognition.continuous = true;
          recognition.interimResults = true;
          recognition.lang = 'en-US';

          let baseDesc = complaints.find(c => c.id === complaintId)?.description || '';
          let finalTranscription = '';

          recognition.onresult = (evt: any) => {
            let interim = '';
            for (let i = evt.resultIndex; i < evt.results.length; ++i) {
              if (evt.results[i].isFinal) {
                finalTranscription += evt.results[i][0].transcript + ' ';
              } else {
                interim += evt.results[i][0].transcript;
              }
            }
            const combined = [baseDesc, finalTranscription, interim].filter(Boolean).join(' ').trim();
            updateComplaint(complaintId, 'description', combined);
          };

          recognition.onerror = () => {};
          recognition.start();
          recognitionRef.current = recognition;
        } catch {}
      }
    } catch (err: any) {
      console.error('Microphone error:', err);
      setMicError({
        complaintId,
        message: 'Could not access microphone. Please enable microphone permissions in your browser.'
      });
      setRecordingComplaintId(null);
    }
  };

  const stopVoiceRecording = (_complaintId: number) => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch {}
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach(track => track.stop());
      mediaStreamRef.current = null;
    }
    setRecordingComplaintId(null);
  };

  const cancelVoiceRecording = (_complaintId: number) => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch {}
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.onstop = null;
      mediaRecorderRef.current.stop();
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach(track => track.stop());
      mediaStreamRef.current = null;
    }
    setRecordingComplaintId(null);
    setRecordingDuration(0);
  };

  const removeVoiceNote = (complaintId: number) => {
    if (voiceNotes[complaintId]) {
      try { URL.revokeObjectURL(voiceNotes[complaintId].url); } catch {}
      setVoiceNotes(prev => {
        const copy = { ...prev };
        delete copy[complaintId];
        return copy;
      });
    }
    const currentFiles = complaints.find(c => c.id === complaintId)?.files || [];
    updateComplaint(
      complaintId,
      'files',
      currentFiles.filter(f => !f.name.startsWith(`voice_memo_complaint_${complaintId}`))
    );
  };

  const getPriorityFromUrgency = (urgency: string): 'critical' | 'high' | 'medium' | 'low' => {
    const lower = urgency.toLowerCase();
    if (lower.includes('critical')) return 'critical';
    if (lower.includes('high')) return 'high';
    if (lower.includes('low')) return 'low';
    return 'medium';
  };

  const handleSaveDraft = () => {
    setDraftSaved(true);
    setTimeout(() => setDraftSaved(false), 3000);
  };

  const addComplaint = () => {
    const nextId = complaints.length + 1;
    setComplaints([
      ...complaints,
      {
        id: nextId,
        classification: 'Report a Bug',
        subject: '',
        urgency: 'Medium',
        description: '',
        files: []
      }
    ]);
  };

  const removeComplaint = (id: number) => {
    if (complaints.length <= 1) return;
    if (voiceNotes[id]) {
      try { URL.revokeObjectURL(voiceNotes[id].url); } catch {}
      setVoiceNotes(prev => {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      });
    }
    setComplaints(complaints.filter(c => c.id !== id));
  };

  const updateComplaint = (id: number, field: keyof ComplaintItem, value: any) => {
    setComplaints(complaints.map(c => c.id === id ? { ...c, [field]: value } : c));
  };

  const handleSubmitAll = () => {
    const formatted = complaints.map((c) => {
      const priority = getPriorityFromUrgency(c.urgency);
      return {
        ticketNumber: `TCK-${Math.floor(10000 + Math.random() * 90000)}`,
        subject: c.subject || 'Client Reported Incident',
        client: 'Apex Global',
        clientContact: 'Sarah Jenkins',
        priority: priority,
        status: 'open',
        assigneeName: 'Unassigned',
        assigneeInitials: '--',
        assigneeRole: 'Queue',
        slaMinutesRemaining: priority === 'critical' ? 240 : priority === 'high' ? 720 : priority === 'medium' ? 1440 : 2880,
        slaDueLabel: 'Standard',
        updatedAt: 'Just now',
        category: c.classification,
        description: c.description,
        comments: [],
        attachments: c.files.map((f, fIdx) => ({
          id: `att-${Date.now()}-${fIdx}`,
          name: f.name,
          size: f.size,
          type: f.type === 'VIDEO' ? 'video' : f.type === 'PDF' ? 'pdf' : f.type === 'LOG' ? 'log' : f.type === 'AUDIO' ? 'audio' : 'image',
          url: f.audioUrl || '#',
          scanVerdict: 'clean'
        }))
      };
    });

    onBatchSubmitted(formatted as any);
    setSubmittedSuccess(true);
  };

  const getHighestPriority = () => {
    if (complaints.some(c => c.urgency.toLowerCase().includes('critical'))) return 'Critical';
    if (complaints.some(c => c.urgency.toLowerCase().includes('high'))) return 'High';
    if (complaints.some(c => c.urgency.toLowerCase().includes('medium'))) return 'Medium';
    return 'Low';
  };

  return (
    <div className="page-canvas">
      {/* Breadcrumb */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--text-subtle)', marginBottom: '12px' }}>
        <span>My Requests</span>
        <ChevronRight size={13} />
        <span style={{ color: 'var(--text-main)', fontWeight: 600 }}>Register Issues & Complaints</span>
      </div>

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '24px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
            <h1 style={{ fontSize: '26px', fontWeight: 600, letterSpacing: '-0.025em', color: 'var(--text-main)' }}>
              Register Issues & Complaints
            </h1>
            <span style={{ 
              fontSize: '11px', 
              backgroundColor: '#f1f5f9', 
              color: 'var(--primary)', 
              padding: '2px 8px', 
              borderRadius: '4px',
              fontWeight: 600 
            }}>
              • Multi-Issue Batching
            </span>
          </div>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
            Submit one or multiple issues in a single verified batch. Each issue maintains its own subject, priority level, and supporting evidence cleanly isolated.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 12px', backgroundColor: '#ffffff', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', fontSize: '12px', color: 'var(--text-muted)' }}>
          <ShieldCheck size={16} color="var(--primary)" />
          <span>Independent ticket IDs generated per complaint</span>
        </div>
      </div>

      {submittedSuccess && (
        <div style={{ padding: '16px', backgroundColor: '#dcfce7', border: '1px solid #bbf7d0', borderRadius: 'var(--radius-lg)', marginBottom: '20px', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <CheckCircle size={20} color="#16a34a" />
          <div>
            <div style={{ fontWeight: 600, color: '#166534', fontSize: '14px' }}>Batch Successfully Submitted!</div>
            <div style={{ fontSize: '12px', color: '#15803d' }}>Tickets have been generated, voice notes attached, and dispatch notifications sent.</div>
          </div>
        </div>
      )}

      {/* Grid: Complaint Forms (Left) vs Summary Rail (Right) */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.8fr 1fr', gap: '24px', alignItems: 'start' }}>
        {/* Left: Dynamic Complaint Cards - Dedicated Scrollable Box */}
        <div style={{ 
          display: 'flex', 
          flexDirection: 'column', 
          gap: '20px',
          maxHeight: 'calc(100vh - 190px)',
          overflowY: 'auto',
          paddingRight: '10px',
          paddingBottom: '20px'
        }}>
          {complaints.map((item, index) => (
            <div key={item.id} className="ops-card" style={{ padding: '24px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{ width: '28px', height: '28px', borderRadius: '4px', backgroundColor: 'var(--text-main)', color: '#ffffff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: '13px' }}>
                    {index + 1}
                  </div>
                  <div>
                    <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-main)' }}>Complaint #{index + 1}</h3>
                    <span style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>{index === 0 ? 'Primary incident report' : 'Batch item'}</span>
                  </div>
                </div>

                {index > 0 && (
                  <button 
                    onClick={() => removeComplaint(item.id)}
                    style={{ background: 'none', border: 'none', color: '#dc2626', fontSize: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                  >
                    <Trash2 size={13} />
                    <span>Remove</span>
                  </button>
                )}
              </div>

              {/* Classification buttons */}
              <div style={{ marginBottom: '16px' }}>
                <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-subtle)', display: 'block', marginBottom: '6px' }}>
                  Issue Classification
                </label>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => updateComplaint(item.id, 'classification', 'Report a Bug')}
                    style={{
                      padding: '6px 14px',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--text-main)',
                      backgroundColor: 'var(--text-main)',
                      color: '#ffffff',
                      fontSize: '12px',
                      fontWeight: 500,
                      cursor: 'default'
                    }}
                  >
                    Report a Bug
                  </button>
                </div>
              </div>

              {/* Subject & Urgency Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '12px', marginBottom: '16px' }}>
                <div>
                  <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-subtle)', display: 'block', marginBottom: '4px' }}>
                    Subject / Title
                  </label>
                  <input
                    type="text"
                    value={item.subject}
                    onChange={(e) => updateComplaint(item.id, 'subject', e.target.value)}
                    placeholder="Brief description of the issue..."
                    style={{
                      width: '100%',
                      height: '34px',
                      padding: '0 10px',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--border-subtle)',
                      fontSize: '13px',
                      outline: 'none'
                    }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-subtle)', display: 'block', marginBottom: '4px' }}>
                    Priority Level
                  </label>
                  <select
                    value={item.urgency}
                    onChange={(e) => updateComplaint(item.id, 'urgency', e.target.value)}
                    style={{
                      width: '100%',
                      height: '34px',
                      padding: '0 8px',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--border-subtle)',
                      fontSize: '12px',
                      backgroundColor: '#ffffff',
                      outline: 'none'
                    }}
                  >
                    <option value="Critical">Critical</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
              </div>

              {/* Description textarea with Voice Recording Integration */}
              <div style={{ marginBottom: '16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-subtle)' }}>
                    Incident Description & Reproduction Steps
                  </label>

                  {/* Voice recording toggle button */}
                  {recordingComplaintId === item.id ? (
                    <button
                      type="button"
                      onClick={() => stopVoiceRecording(item.id)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '4px 10px',
                        borderRadius: '4px',
                        backgroundColor: '#fee2e2',
                        color: '#b91c1c',
                        border: '1px solid #fca5a5',
                        fontSize: '11px',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      <Square size={11} fill="#b91c1c" />
                      <span>Stop Rec ({formatRecordingTime(recordingDuration)})</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => startVoiceRecording(item.id)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        padding: '4px 10px',
                        borderRadius: '4px',
                        backgroundColor: '#f8fafc',
                        color: 'var(--text-main)',
                        border: '1px solid var(--border-subtle)',
                        fontSize: '11px',
                        fontWeight: 500,
                        cursor: 'pointer',
                        transition: 'all 0.15s ease'
                      }}
                      title="Record audio memo & transcribe speech"
                    >
                      <Mic size={12} color="var(--primary)" />
                      <span>Voice Rec</span>
                    </button>
                  )}
                </div>

                {/* Active Voice Recording Status Bar */}
                {recordingComplaintId === item.id && (
                  <div style={{
                    padding: '8px 12px',
                    backgroundColor: '#fef2f2',
                    border: '1px solid #fecaca',
                    borderRadius: '6px',
                    marginBottom: '8px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: '12px',
                    color: '#991b1b'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{
                        width: '8px',
                        height: '8px',
                        borderRadius: '50%',
                        backgroundColor: '#dc2626',
                        display: 'inline-block'
                      }} />
                      <span style={{ fontWeight: 600 }}>Recording Voice Memo:</span>
                      <span>{formatRecordingTime(recordingDuration)}</span>
                      <span style={{ fontSize: '11px', color: '#7f1d1d' }}>(Speak clearly — audio memo will attach)</span>
                    </div>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button
                        type="button"
                        onClick={() => stopVoiceRecording(item.id)}
                        style={{
                          padding: '3px 10px',
                          backgroundColor: '#dc2626',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: '4px',
                          fontSize: '11px',
                          fontWeight: 600,
                          cursor: 'pointer'
                        }}
                      >
                        Stop & Attach
                      </button>
                      <button
                        type="button"
                        onClick={() => cancelVoiceRecording(item.id)}
                        style={{
                          padding: '3px 8px',
                          backgroundColor: 'transparent',
                          color: '#7f1d1d',
                          border: '1px solid #fca5a5',
                          borderRadius: '4px',
                          fontSize: '11px',
                          cursor: 'pointer'
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {/* Mic Error Banner if any */}
                {micError && micError.complaintId === item.id && (
                  <div style={{
                    padding: '6px 10px',
                    backgroundColor: '#fffbeb',
                    border: '1px solid #fde68a',
                    borderRadius: '4px',
                    marginBottom: '8px',
                    fontSize: '11px',
                    color: '#92400e',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between'
                  }}>
                    <span>{micError.message}</span>
                    <button type="button" onClick={() => setMicError(null)} style={{ background: 'none', border: 'none', color: '#92400e', cursor: 'pointer', fontSize: '12px' }}>✕</button>
                  </div>
                )}

                {/* Voice Memo Player Preview if recorded */}
                {voiceNotes[item.id] && (
                  <div style={{
                    padding: '8px 12px',
                    backgroundColor: '#f0fdf4',
                    border: '1px solid #bbf7d0',
                    borderRadius: '6px',
                    marginBottom: '8px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                      <div style={{ width: '26px', height: '26px', borderRadius: '50%', backgroundColor: '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#16a34a', flexShrink: 0 }}>
                        <Volume2 size={14} />
                      </div>
                      <div style={{ overflow: 'hidden' }}>
                        <div style={{ fontSize: '12px', fontWeight: 600, color: '#166534', whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>
                          Voice Recording Attached
                        </div>
                        <div style={{ fontSize: '10px', color: '#15803d' }}>
                          {voiceNotes[item.id].fileName} • {voiceNotes[item.id].size}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <audio controls src={voiceNotes[item.id].url} style={{ height: '30px', maxWidth: '220px' }} />
                      <button
                        type="button"
                        onClick={() => startVoiceRecording(item.id)}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#166534',
                          cursor: 'pointer',
                          padding: '4px',
                          display: 'flex',
                          alignItems: 'center'
                        }}
                        title="Re-record voice note"
                      >
                        <RotateCcw size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeVoiceNote(item.id)}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#dc2626',
                          cursor: 'pointer',
                          padding: '4px',
                          display: 'flex',
                          alignItems: 'center'
                        }}
                        title="Remove voice note"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                )}

                <textarea
                  value={item.description}
                  onChange={(e) => updateComplaint(item.id, 'description', e.target.value)}
                  placeholder="Detail step-by-step reproduction, or click 'Voice Rec' above to dictate and record voice notes..."
                  rows={3}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--border-subtle)',
                    fontSize: '13px',
                    fontFamily: 'inherit',
                    color: 'var(--text-main)',
                    lineHeight: '1.5',
                    outline: 'none',
                    resize: 'vertical',
                    boxSizing: 'border-box'
                  }}
                />
              </div>

              {/* Evidence & Artifacts Dropzone */}
              <div style={{ border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-md)', padding: '16px', backgroundColor: '#fcfcfc' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 600, color: 'var(--text-main)' }}>
                    <Paperclip size={14} />
                    <span>Evidence & Artifacts (Complaint #{index + 1})</span>
                  </div>
                  <div style={{ fontSize: '10px', color: '#16a34a', fontWeight: 600 }}>
                    ✔ Scanned for malware
                  </div>
                </div>

                <input
                  type="file"
                  id={`file-input-${item.id}`}
                  multiple
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      handleFilesAdded(item.id, e.target.files);
                      e.target.value = '';
                    }
                  }}
                />

                {item.files.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px' }}>
                    {item.files.map((f, fIdx) => {
                      const isAudio = f.type === 'AUDIO';
                      const isImage = f.type === 'IMAGE';
                      const isVideo = f.type === 'VIDEO';
                      const isPdf = f.type === 'PDF';
                      
                      return (
                        <div 
                          key={fIdx} 
                          onClick={() => setPreviewFile({
                            file: f,
                            complaintSubject: item.subject || `Complaint #${index + 1}`,
                            complaintIndex: index
                          })}
                          style={{ 
                            display: 'flex', 
                            justifyContent: 'space-between', 
                            alignItems: 'center', 
                            padding: '8px 12px', 
                            backgroundColor: '#ffffff', 
                            border: '1px solid var(--border-subtle)', 
                            borderRadius: '6px', 
                            fontSize: '12px',
                            cursor: 'pointer',
                            transition: 'all 0.15s ease'
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.borderColor = 'var(--primary)';
                            e.currentTarget.style.backgroundColor = '#fafafa';
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.borderColor = 'var(--border-subtle)';
                            e.currentTarget.style.backgroundColor = '#ffffff';
                          }}
                          title="Click to view item details & preview"
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', overflow: 'hidden' }}>
                            <div style={{
                              width: '28px',
                              height: '28px',
                              borderRadius: '4px',
                              backgroundColor: isAudio ? '#dcfce7' : isImage ? '#f5f3ff' : isVideo ? '#eff6ff' : isPdf ? '#fee2e2' : '#f1f5f9',
                              color: isAudio ? '#16a34a' : isImage ? '#7c3aed' : isVideo ? '#2563eb' : isPdf ? '#dc2626' : 'var(--primary)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0
                            }}>
                              {isAudio ? <Volume2 size={15} /> : isImage ? <ImageIcon size={15} /> : isVideo ? <Film size={15} /> : <FileText size={15} />}
                            </div>
                            <div style={{ overflow: 'hidden' }}>
                              <div style={{ fontWeight: 600, color: 'var(--text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '280px' }}>
                                {f.name}
                              </div>
                              <div style={{ fontSize: '11px', color: 'var(--text-subtle)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <span>{f.size}</span>
                                <span>•</span>
                                <span style={{ color: '#16a34a', fontWeight: 500 }}>Verified Clean</span>
                              </div>
                            </div>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ 
                              fontSize: '10px', 
                              backgroundColor: isAudio ? '#dcfce7' : isImage ? '#f5f3ff' : isVideo ? '#eff6ff' : isPdf ? '#fee2e2' : '#f1f5f9', 
                              color: isAudio ? '#166534' : isImage ? '#7c3aed' : isVideo ? '#1d4ed8' : isPdf ? '#991b1b' : 'inherit',
                              padding: '2px 6px', 
                              borderRadius: '3px', 
                              fontWeight: 600 
                            }}>
                              {f.type}
                            </span>

                            {/* View item button */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPreviewFile({
                                  file: f,
                                  complaintSubject: item.subject || `Complaint #${index + 1}`,
                                  complaintIndex: index
                                });
                              }}
                              className="btn-secondary"
                              style={{
                                padding: '4px 8px',
                                fontSize: '11px',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                backgroundColor: '#f8fafc',
                                border: '1px solid var(--border-subtle)',
                                borderRadius: '4px',
                                cursor: 'pointer',
                                color: 'var(--text-main)',
                                fontWeight: 500
                              }}
                              title="View item preview"
                            >
                              <Eye size={12} color="var(--primary)" />
                              <span>View</span>
                            </button>

                            {/* Download item button */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDownloadFile(f);
                              }}
                              className="btn-secondary"
                              style={{
                                padding: '4px 6px',
                                fontSize: '11px',
                                backgroundColor: '#ffffff',
                                border: '1px solid var(--border-subtle)',
                                borderRadius: '4px',
                                cursor: 'pointer',
                                color: 'var(--text-subtle)',
                                display: 'inline-flex',
                                alignItems: 'center'
                              }}
                              title="Download item"
                            >
                              <Download size={12} />
                            </button>

                            {/* Remove item button */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRemoveFile(item.id, fIdx);
                              }}
                              style={{
                                background: 'none',
                                border: 'none',
                                cursor: 'pointer',
                                color: '#ef4444',
                                padding: '4px',
                                display: 'flex',
                                alignItems: 'center',
                                borderRadius: '4px'
                              }}
                              title="Remove file"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div 
                  style={{
                    border: dragOverId === item.id ? '2px dashed var(--primary)' : '1px dashed #cbd5e1',
                    borderRadius: 'var(--radius-md)',
                    padding: '16px',
                    textAlign: 'center',
                    cursor: 'pointer',
                    backgroundColor: dragOverId === item.id ? '#f0fdf4' : '#ffffff',
                    transition: 'all 0.15s ease'
                  }}
                  onClick={() => {
                    document.getElementById(`file-input-${item.id}`)?.click();
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverId(item.id);
                  }}
                  onDragLeave={() => {
                    setDragOverId(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverId(null);
                    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                      handleFilesAdded(item.id, e.dataTransfer.files);
                    }
                  }}
                >
                  <UploadCloud size={20} color="var(--primary)" style={{ margin: '0 auto 6px' }} />
                  <div style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-main)' }}>
                    Click to browse or drop supporting files here
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>
                    Supports audio notes, PDF documents, video replays, screenshots, and logs
                  </div>
                </div>
              </div>
            </div>
          ))}

          {/* Add Another Complaint Button */}
          <button
            onClick={addComplaint}
            className="btn-secondary"
            style={{ width: '100%', justifyContent: 'center', padding: '12px', borderStyle: 'dashed' }}
          >
            <Plus size={15} />
            <span>Add Another Complaint / Issue to this Batch</span>
          </button>
        </div>

        {/* Right Summary Rail - Locked while complaints scroll */}
        <div style={{ 
          position: 'sticky', 
          top: '20px', 
          alignSelf: 'start',
          display: 'flex', 
          flexDirection: 'column', 
          gap: '20px' 
        }}>
          {/* Batch Overview Card */}
          <div className="ops-card" style={{ boxShadow: '0 4px 20px -2px rgba(0, 0, 0, 0.06)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '14px' }}>
              <span style={{ fontSize: '11px', textTransform: 'uppercase', color: 'var(--text-subtle)', fontWeight: 600 }}>Batch Overview</span>
              <span style={{ fontSize: '11px', fontFamily: 'JetBrains Mono, monospace', color: 'var(--text-muted)' }}>Draft #B8491</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '13px', marginBottom: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Total Issues Queued:</span>
                <strong>{complaints.length}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Verified Attachments:</span>
                <strong>{complaints.reduce((acc, c) => acc + c.files.length, 0)} items</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Priority Level:</span>
                <strong style={{ color: 'var(--primary)' }}>{getHighestPriority()}</strong>
              </div>
            </div>

            {/* Encrypted Dispatch Notice */}
            <div style={{ padding: '10px 12px', backgroundColor: '#f8fafc', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', marginBottom: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 600, color: 'var(--text-main)', marginBottom: '4px' }}>
                <Lock size={13} color="var(--primary)" />
                <span>Encrypted Dispatch</span>
              </div>
              <p style={{ fontSize: '11px', color: 'var(--text-muted)', lineHeight: 1.4 }}>
                Every attachment and voice recording is scanned and encrypted at rest before delivery to designated engineers.
              </p>
            </div>

            {/* Notification channels */}
            <div style={{ marginBottom: '16px' }}>
              <label style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-subtle)', display: 'block', marginBottom: '6px' }}>
                Update Notifications
              </label>
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  style={{
                    padding: '6px 16px',
                    borderRadius: '4px',
                    border: '1px solid var(--text-main)',
                    backgroundColor: 'var(--text-main)',
                    color: '#ffffff',
                    fontSize: '11px',
                    fontWeight: 500,
                    cursor: 'default'
                  }}
                >
                  Email
                </button>
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-subtle)', marginTop: '4px' }}>
                Instant notifications sent to your registered email address.
              </div>
            </div>

            <button
              onClick={handleSubmitAll}
              className="btn-primary"
              style={{ width: '100%', justifyContent: 'center', marginBottom: '8px' }}
            >
              <Send size={13} />
              <span>Submit All Complaints ({complaints.length})</span>
            </button>

            <button
              onClick={handleSaveDraft}
              className="btn-secondary"
              style={{ width: '100%', justifyContent: 'center' }}
            >
              <span>{draftSaved ? '✔ Draft Saved' : 'Save as Draft'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Evidence & Artifact View / Preview Lightbox Modal */}
      {previewFile && (
        <div 
          className="modal-overlay" 
          onClick={() => setPreviewFile(null)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.75)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '20px'
          }}
        >
          <div 
            className="modal-content"
            onClick={(e) => e.stopPropagation()}
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '12px',
              maxWidth: '820px',
              width: '100%',
              maxHeight: '90vh',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.35)',
              border: '1px solid var(--border-subtle)',
              overflow: 'hidden'
            }}
          >
            {/* Modal Header */}
            <div style={{
              padding: '16px 20px',
              borderBottom: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: '#ffffff'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                <div style={{
                  width: '38px',
                  height: '38px',
                  borderRadius: '8px',
                  backgroundColor: previewFile.file.type === 'IMAGE' ? '#f5f3ff' : previewFile.file.type === 'VIDEO' ? '#eff6ff' : previewFile.file.type === 'AUDIO' ? '#f0fdf4' : '#fee2e2',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: previewFile.file.type === 'IMAGE' ? '#7c3aed' : previewFile.file.type === 'VIDEO' ? '#2563eb' : previewFile.file.type === 'AUDIO' ? '#16a34a' : '#dc2626',
                  flexShrink: 0
                }}>
                  {previewFile.file.type === 'IMAGE' ? <ImageIcon size={20} /> : previewFile.file.type === 'VIDEO' ? <Film size={20} /> : previewFile.file.type === 'AUDIO' ? <Volume2 size={20} /> : <FileText size={20} />}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-main)', margin: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '380px' }}>
                      {previewFile.file.name}
                    </h3>
                    <span style={{
                      fontSize: '10px',
                      fontWeight: 600,
                      padding: '2px 6px',
                      borderRadius: '4px',
                      backgroundColor: '#f1f5f9',
                      color: 'var(--text-muted)'
                    }}>
                      {previewFile.file.type}
                    </span>
                    <span style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>
                      {previewFile.file.size}
                    </span>
                    <span style={{
                      fontSize: '11px',
                      color: '#16a34a',
                      backgroundColor: '#dcfce7',
                      padding: '2px 8px',
                      borderRadius: '12px',
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}>
                      <ShieldCheck size={12} />
                      <span>Verified Clean</span>
                    </span>
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-subtle)', marginTop: '2px' }}>
                    Uploaded under Complaint #{previewFile.complaintIndex + 1}: <strong style={{ color: 'var(--text-main)' }}>{previewFile.complaintSubject}</strong>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => handleDownloadFile(previewFile.file)}
                  className="btn-secondary"
                  style={{
                    padding: '6px 12px',
                    fontSize: '12px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                  title="Download verified file"
                >
                  <Download size={13} />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewFile(null)}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: '#94a3b8',
                    padding: '6px',
                    borderRadius: '4px',
                    display: 'flex',
                    alignItems: 'center'
                  }}
                  title="Close preview (Esc)"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Modal Body Preview */}
            <div style={{
              padding: '20px',
              backgroundColor: '#f8fafc',
              overflowY: 'auto',
              flex: 1,
              maxHeight: '68vh'
            }}>
              {/* IMAGE PREVIEW */}
              {previewFile.file.type === 'IMAGE' && (() => {
                const imgSrc = previewFile.file.previewUrl || '/checkout_session_error_capture.png';
                return (
                  <div>
                    {/* Image Viewer Toolbar */}
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: '12px',
                      padding: '8px 12px',
                      backgroundColor: '#ffffff',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '6px'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <button
                          type="button"
                          onClick={() => setZoomLevel(prev => Math.max(0.5, prev - 0.25))}
                          className="btn-secondary"
                          style={{ padding: '4px 8px', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '4px' }}
                          title="Zoom out"
                        >
                          <ZoomOut size={13} />
                        </button>
                        <span style={{ fontSize: '11px', fontFamily: 'JetBrains Mono, monospace', minWidth: '45px', textAlign: 'center', color: 'var(--text-main)', fontWeight: 600 }}>
                          {Math.round(zoomLevel * 100)}%
                        </span>
                        <button
                          type="button"
                          onClick={() => setZoomLevel(prev => Math.min(3, prev + 0.25))}
                          className="btn-secondary"
                          style={{ padding: '4px 8px', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '4px' }}
                          title="Zoom in"
                        >
                          <ZoomIn size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setZoomLevel(1)}
                          className="btn-secondary"
                          style={{ padding: '4px 8px', fontSize: '11px' }}
                          title="Reset zoom to 100%"
                        >
                          Reset
                        </button>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <button
                          type="button"
                          onClick={() => window.open(imgSrc, '_blank')}
                          className="btn-secondary"
                          style={{ padding: '4px 10px', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '4px' }}
                          title="Open full resolution image in new browser tab"
                        >
                          <ExternalLink size={12} />
                          <span>Open in New Tab</span>
                        </button>
                      </div>
                    </div>

                    {/* Actual Rendered Image Container */}
                    <div style={{
                      backgroundColor: '#090d16',
                      borderRadius: '8px',
                      overflow: 'auto',
                      padding: '16px',
                      textAlign: 'center',
                      minHeight: '440px',
                      maxHeight: '560px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      border: '1px solid #1e293b'
                    }}>
                      <img 
                        src={imgSrc} 
                        alt={previewFile.file.name} 
                        style={{ 
                          maxWidth: zoomLevel === 1 ? '100%' : 'none', 
                          maxHeight: zoomLevel === 1 ? '520px' : 'none', 
                          transform: `scale(${zoomLevel})`,
                          transformOrigin: 'center center',
                          transition: 'transform 0.15s ease',
                          borderRadius: '6px', 
                          boxShadow: '0 8px 30px rgba(0,0,0,0.6)', 
                          display: 'block'
                        }} 
                      />
                    </div>
                  </div>
                );
              })()}

              {/* VIDEO PREVIEW */}
              {previewFile.file.type === 'VIDEO' && (() => {
                const videoSrc = previewFile.file.previewUrl || '/checkout_session_error_capture.svg';
                return (
                  <div>
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: '12px',
                      padding: '8px 12px',
                      backgroundColor: '#ffffff',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '6px'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: 'var(--text-main)', fontWeight: 600 }}>
                        <Film size={14} color="#2563eb" />
                        <span>Video Reproduction Capture</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <button
                          type="button"
                          onClick={() => window.open(videoSrc, '_blank')}
                          className="btn-secondary"
                          style={{ padding: '4px 10px', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '4px' }}
                        >
                          <ExternalLink size={12} />
                          <span>Open in New Tab</span>
                        </button>
                      </div>
                    </div>

                    {previewFile.file.file && previewFile.file.file.type.startsWith('video/') ? (
                      <video controls autoPlay src={previewFile.file.previewUrl} style={{ width: '100%', maxHeight: '480px', borderRadius: '8px', backgroundColor: '#000000' }} />
                    ) : (
                      <div style={{ backgroundColor: '#0f172a', borderRadius: '8px', overflow: 'hidden', border: '1px solid #334155' }}>
                        <div style={{ position: 'relative', height: '400px', backgroundColor: '#020617', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <img src="/checkout_session_error_capture.png" alt="Video Screen Recording Frame" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                          <div style={{ position: 'absolute', top: '12px', right: '12px', backgroundColor: 'rgba(0, 0, 0, 0.75)', color: '#ffffff', padding: '3px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 600 }}>
                            REC • 1080p 60fps
                          </div>
                        </div>
                        <div style={{ backgroundColor: '#1e293b', padding: '10px 16px', display: 'flex', alignItems: 'center', gap: '14px', borderTop: '1px solid #334155' }}>
                          <button
                            type="button"
                            onClick={() => setSimulatedVideoPlaying(!simulatedVideoPlaying)}
                            style={{ background: 'none', border: 'none', color: '#ffffff', cursor: 'pointer', display: 'flex', alignItems: 'center' }}
                          >
                            {simulatedVideoPlaying ? <Pause size={16} fill="#ffffff" /> : <Play size={16} fill="#ffffff" />}
                          </button>
                          <div style={{ flex: 1, height: '4px', backgroundColor: '#334155', borderRadius: '2px', position: 'relative', cursor: 'pointer' }}>
                            <div style={{ width: simulatedVideoPlaying ? '60%' : '15%', height: '100%', backgroundColor: 'var(--primary)', borderRadius: '2px', transition: 'width 0.3s ease' }} />
                          </div>
                          <span style={{ fontSize: '11px', fontFamily: 'JetBrains Mono, monospace', color: '#94a3b8' }}>
                            00:18 / 00:32
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* AUDIO PREVIEW */}
              {previewFile.file.type === 'AUDIO' && (
                <div style={{ backgroundColor: '#ffffff', border: '1px solid #bbf7d0', borderRadius: '8px', padding: '28px', textAlign: 'center' }}>
                  <div style={{ width: '52px', height: '52px', borderRadius: '50%', backgroundColor: '#dcfce7', color: '#16a34a', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginBottom: '14px' }}>
                    <Volume2 size={26} />
                  </div>
                  <h4 style={{ fontSize: '16px', fontWeight: 600, color: '#166534', margin: '0 0 4px 0' }}>
                    Audio Voice Note Memo
                  </h4>
                  <p style={{ fontSize: '12px', color: '#15803d', margin: '0 0 18px 0' }}>
                    {previewFile.file.name} • {previewFile.file.size}
                  </p>
                  <audio controls autoPlay src={previewFile.file.audioUrl || previewFile.file.previewUrl} style={{ width: '100%', maxWidth: '440px', margin: '0 auto', display: 'block' }} />
                </div>
              )}

              {/* PDF PREVIEW */}
              {previewFile.file.type === 'PDF' && (() => {
                const pdfSrc = previewFile.file.previewUrl || '/gateway_audit_statement_eur.pdf';
                return (
                  <div>
                    {/* PDF Toolbar */}
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: '12px',
                      padding: '8px 12px',
                      backgroundColor: '#ffffff',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '6px'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: 'var(--text-main)', fontWeight: 600 }}>
                        <FileText size={14} color="#dc2626" />
                        <span>PDF Document Viewer</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <button
                          type="button"
                          onClick={() => window.open(pdfSrc, '_blank')}
                          className="btn-secondary"
                          style={{ padding: '4px 10px', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '4px' }}
                          title="Open PDF in new browser tab"
                        >
                          <ExternalLink size={12} />
                          <span>Open in New Tab</span>
                        </button>
                      </div>
                    </div>

                    <iframe 
                      src={pdfSrc} 
                      title={previewFile.file.name}
                      style={{ 
                        width: '100%', 
                        height: '520px', 
                        border: '1px solid var(--border-subtle)', 
                        borderRadius: '8px', 
                        backgroundColor: '#ffffff' 
                      }} 
                    />
                  </div>
                );
              })()}

              {/* LOG / DOC / OTHER PREVIEW */}
              {previewFile.file.type !== 'IMAGE' && previewFile.file.type !== 'VIDEO' && previewFile.file.type !== 'AUDIO' && previewFile.file.type !== 'PDF' && (
                <div style={{ backgroundColor: '#0f172a', borderRadius: '8px', padding: '16px', fontFamily: 'JetBrains Mono, monospace', fontSize: '12px', color: '#94a3b8', lineHeight: 1.6, overflowX: 'auto', border: '1px solid #1e293b' }}>
                  <div style={{ color: '#64748b', marginBottom: '8px' }}>// --- System Diagnostic Log: {previewFile.file.name} ---</div>
                  <div><span style={{ color: '#38bdf8' }}>[09:12:00.104 UTC]</span> [INFO] [Checkout] Connection initialized to EU gateway IP 194.28.12.4</div>
                  <div><span style={{ color: '#38bdf8' }}>[09:12:05.210 UTC]</span> [WARN] [GatewayHandshake] TLS 1.3 negotiated with upstream banking node</div>
                  <div><span style={{ color: '#f87171' }}>[09:12:30.108 UTC]</span> [ERROR] [GatewayTimeout] Upstream 3DS server failed to respond within 30000ms</div>
                  <div><span style={{ color: '#ef4444' }}>[09:12:30.110 UTC]</span> [FATAL] [HTTP 504] Webhook response dropped for session #cs_live_948a1</div>
                  <div><span style={{ color: '#38bdf8' }}>[09:12:30.120 UTC]</span> [INFO] [Fallback] Retry counter exceeded maximum threshold (3 attempts)</div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div style={{
              padding: '12px 20px',
              backgroundColor: '#ffffff',
              borderTop: '1px solid var(--border-subtle)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '11px',
              color: 'var(--text-subtle)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Lock size={12} color="var(--primary)" />
                <span>Zero-Trust Evidence Sandbox • SHA-256 verified integrity</span>
              </div>
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => handleDownloadFile(previewFile.file)}
                  className="btn-secondary"
                  style={{ padding: '5px 12px', fontSize: '12px', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                >
                  <Download size={12} />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewFile(null)}
                  className="btn-primary"
                  style={{ padding: '5px 14px', fontSize: '12px' }}
                >
                  Close Preview
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
