import React from 'react';
import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useSlideReveal } from '../../lib/motion';
import { CHART_COLORS, type SurveyChartsData } from './types';

interface Props {
  data: SurveyChartsData;
}

export const TicketSurveyCharts: React.FC<Props> = ({ data }) => {
  const panelRef = useSlideReveal(true);

  return (
    <div ref={panelRef} className="ops-card fb-anim" style={{ marginBottom: '18px', display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: '18px' }}>
      <div>
        <div style={{ fontSize: '13px', fontWeight: 600, marginBottom: '10px' }}>
          By Project Module ({data.total} entries)
        </div>
        <div style={{ width: '100%', height: '200px' }}>
          <ResponsiveContainer>
            <BarChart data={data.by_module}>
              <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#94a3b8' }} />
              <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} />
              <Tooltip />
              <Bar dataKey="count" fill="#8B5A2B" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div>
        <div style={{ fontSize: '13px', fontWeight: 600, marginBottom: '10px' }}>By Severity</div>
        <div style={{ width: '100%', height: '200px' }}>
          <ResponsiveContainer>
            <PieChart>
              <Pie data={data.by_severity} dataKey="count" nameKey="name" outerRadius={72} label>
                {data.by_severity.map((_, idx) => (
                  <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div>
        <div style={{ fontSize: '13px', fontWeight: 600, marginBottom: '10px' }}>By Status</div>
        <div style={{ width: '100%', height: '200px' }}>
          <ResponsiveContainer>
            <BarChart data={data.by_status} layout="vertical">
              <XAxis type="number" tick={{ fontSize: 11, fill: '#94a3b8' }} />
              <YAxis dataKey="name" type="category" width={110} tick={{ fontSize: 10, fill: '#94a3b8' }} />
              <Tooltip />
              <Bar dataKey="count" fill="#587D44" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};
