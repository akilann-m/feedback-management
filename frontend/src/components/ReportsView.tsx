import React, { useState } from 'react';
import { BarChart3, TrendingUp, Clock, CheckCircle2, ShieldCheck, Download, Calendar } from 'lucide-react';

export const ReportsView: React.FC = () => {
  const [downloadSuccess, setDownloadSuccess] = useState(false);
  const [timeRange, setTimeRange] = useState<'7d' | '30d' | '90d'>('30d');

  const rangeData = {
    '7d': {
      label: 'Last 7 Days',
      slaCompliance: '99.1%',
      avgResponse: '9 min',
      meanResolution: '1.4 hrs',
      csat: '99.2%',
      p1Count: 2,
      p1Pct: 6,
      p2Count: 6,
      p2Pct: 18,
      p3Count: 18,
      p3Pct: 53,
      p4Count: 8,
      p4Pct: 23,
      total: 34
    },
    '30d': {
      label: 'Last 30 Days',
      slaCompliance: '98.4%',
      avgResponse: '11 min',
      meanResolution: '1.8 hrs',
      csat: '97.8%',
      p1Count: 6,
      p1Pct: 5,
      p2Count: 24,
      p2Pct: 18,
      p3Count: 68,
      p3Pct: 52,
      p4Count: 32,
      p4Pct: 25,
      total: 130
    },
    '90d': {
      label: 'Last 90 Days',
      slaCompliance: '97.6%',
      avgResponse: '13 min',
      meanResolution: '2.1 hrs',
      csat: '96.5%',
      p1Count: 19,
      p1Pct: 5,
      p2Count: 78,
      p2Pct: 19,
      p3Count: 215,
      p3Pct: 52,
      p4Count: 100,
      p4Pct: 24,
      total: 412
    }
  };

  const current = rangeData[timeRange];

  const handleExportPDF = () => {
    const reportData = `Opsdesk Analytics & SLA Performance Report\n`
      + `Time Window: ${current.label}\n`
      + `Generated: ${new Date().toISOString()}\n`
      + `SLA Compliance: ${current.slaCompliance} (Target > 95%)\n`
      + `Avg First Response: ${current.avgResponse}\n`
      + `Mean Time to Resolve: ${current.meanResolution}\n`
      + `Customer Satisfaction (CSAT): ${current.csat}\n\n`
      + `Priority Breakdown:\n`
      + `Critical (P1): ${current.p1Count} tickets (${current.p1Pct}%)\n`
      + `High (P2): ${current.p2Count} tickets (${current.p2Pct}%)\n`
      + `Medium (P3): ${current.p3Count} tickets (${current.p3Pct}%)\n`
      + `Low (P4): ${current.p4Count} tickets (${current.p4Pct}%)\n\n`
      + `Specialist Workload:\n`
      + `Rohit: 6/8 active (75%)\n`
      + `Saravanan: 5/8 active (62%)\n`
      + `Dharshan: 4/8 active (50%)\n`
      + `Yokesh: 3/8 active (37%)\n`
      + `Keerthana: 1/8 active (12%)\n`;

    const blob = new Blob([reportData], { type: 'text/plain;charset=utf-8' });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `opsdesk_analytics_report_${timeRange}_${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setDownloadSuccess(true);
    setTimeout(() => setDownloadSuccess(false), 3000);
  };

  return (
    <div className="page-canvas">
      <div style={{ marginBottom: '24px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <div style={{ fontSize: '11px', fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--primary)', marginBottom: '4px' }}>
            • Performance & Analytics
          </div>
          <h1 style={{ fontSize: '26px', fontWeight: 600, letterSpacing: '-0.025em', color: 'var(--text-main)', marginBottom: '4px' }}>
            Reports & Metrics
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
            Service level agreements, average resolution times, and team workload distribution.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {/* Time range pills */}
          <div style={{ display: 'flex', backgroundColor: '#f1f5f9', padding: '3px', borderRadius: 'var(--radius-md)', gap: '4px' }}>
            {(['7d', '30d', '90d'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setTimeRange(r)}
                style={{
                  padding: '4px 10px',
                  borderRadius: '4px',
                  border: 'none',
                  backgroundColor: timeRange === r ? '#ffffff' : 'transparent',
                  color: timeRange === r ? 'var(--text-main)' : 'var(--text-muted)',
                  fontWeight: timeRange === r ? 600 : 500,
                  fontSize: '11px',
                  cursor: 'pointer',
                  boxShadow: timeRange === r ? '0 1px 2px rgba(0,0,0,0.06)' : 'none'
                }}
              >
                {r === '7d' ? '7 Days' : r === '30d' ? '30 Days' : '90 Days'}
              </button>
            ))}
          </div>

          {downloadSuccess && (
            <span style={{ fontSize: '12px', color: '#16a34a', fontWeight: 600 }}>
              ✔ Export Complete
            </span>
          )}
          <button onClick={handleExportPDF} className="btn-secondary" style={{ fontSize: '12px' }}>
            <Download size={14} />
            <span>Export Analytics</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '16px', marginBottom: '24px' }}>
        <div className="ops-card">
          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>SLA Compliance</span>
          <div style={{ fontSize: '28px', fontWeight: 700, color: 'var(--text-main)', margin: '6px 0' }}>{current.slaCompliance}</div>
          <span style={{ fontSize: '12px', color: '#16a34a', fontWeight: 600 }}>Optimal (Goal &gt; 95%)</span>
        </div>

        <div className="ops-card">
          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Avg First Response</span>
          <div style={{ fontSize: '28px', fontWeight: 700, color: 'var(--text-main)', margin: '6px 0' }}>{current.avgResponse}</div>
          <span style={{ fontSize: '12px', color: '#16a34a', fontWeight: 600 }}>Target: &lt; 15 min</span>
        </div>

        <div className="ops-card">
          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Mean Time to Resolve</span>
          <div style={{ fontSize: '28px', fontWeight: 700, color: 'var(--text-main)', margin: '6px 0' }}>{current.meanResolution}</div>
          <span style={{ fontSize: '12px', color: 'var(--primary)', fontWeight: 600 }}>Across P1–P4 tickets</span>
        </div>

        <div className="ops-card">
          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>Client Satisfaction (CSAT)</span>
          <div style={{ fontSize: '28px', fontWeight: 700, color: 'var(--text-main)', margin: '6px 0' }}>{current.csat}</div>
          <span style={{ fontSize: '12px', color: '#16a34a', fontWeight: 600 }}>Target: &gt; 95%</span>
        </div>
      </div>

      {/* Report Breakdown Grids */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
        <div className="ops-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-main)' }}>
              Ticket Volume by Priority Tier
            </h3>
            <span style={{ fontSize: '11px', color: 'var(--text-subtle)' }}>Total: {current.total} tickets</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '4px' }}>
                <span style={{ fontWeight: 600 }}>Critical Priority (P1)</span>
                <span>{current.p1Count} tickets ({current.p1Pct}%)</span>
              </div>
              <div style={{ width: '100%', height: '8px', backgroundColor: '#f1f5f9', borderRadius: '4px', overflow: 'hidden' }}>
                <div style={{ width: `${current.p1Pct}%`, height: '100%', backgroundColor: '#dc2626', transition: 'width 0.3s ease' }} />
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '4px' }}>
                <span style={{ fontWeight: 600 }}>High Priority (P2)</span>
                <span>{current.p2Count} tickets ({current.p2Pct}%)</span>
              </div>
              <div style={{ width: '100%', height: '8px', backgroundColor: '#f1f5f9', borderRadius: '4px', overflow: 'hidden' }}>
                <div style={{ width: `${current.p2Pct}%`, height: '100%', backgroundColor: '#f59e0b', transition: 'width 0.3s ease' }} />
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '4px' }}>
                <span style={{ fontWeight: 600 }}>Medium Priority (P3)</span>
                <span>{current.p3Count} tickets ({current.p3Pct}%)</span>
              </div>
              <div style={{ width: '100%', height: '8px', backgroundColor: '#f1f5f9', borderRadius: '4px', overflow: 'hidden' }}>
                <div style={{ width: `${current.p3Pct}%`, height: '100%', backgroundColor: 'var(--primary)', transition: 'width 0.3s ease' }} />
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '4px' }}>
                <span style={{ fontWeight: 600 }}>Low Priority (P4)</span>
                <span>{current.p4Count} tickets ({current.p4Pct}%)</span>
              </div>
              <div style={{ width: '100%', height: '8px', backgroundColor: '#f1f5f9', borderRadius: '4px', overflow: 'hidden' }}>
                <div style={{ width: `${current.p4Pct}%`, height: '100%', backgroundColor: '#94a3b8', transition: 'width 0.3s ease' }} />
              </div>
            </div>
          </div>
        </div>

        <div className="ops-card">
          <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-main)', marginBottom: '16px' }}>
            Workload Distribution by Specialist
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {[
              { name: 'Rohit', tickets: 6, max: 8, pct: '75%' },
              { name: 'Saravanan', tickets: 5, max: 8, pct: '62%' },
              { name: 'Dharshan', tickets: 4, max: 8, pct: '50%' },
              { name: 'Yokesh', tickets: 3, max: 8, pct: '37%' },
              { name: 'Keerthana', tickets: 1, max: 8, pct: '12%' }
            ].map(agent => (
              <div key={agent.name}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '4px' }}>
                  <span style={{ fontWeight: 600 }}>{agent.name}</span>
                  <span>{agent.tickets} active / max {agent.max}</span>
                </div>
                <div style={{ width: '100%', height: '8px', backgroundColor: '#f1f5f9', borderRadius: '4px', overflow: 'hidden' }}>
                  <div style={{ width: agent.pct, height: '100%', backgroundColor: 'var(--text-main)' }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
