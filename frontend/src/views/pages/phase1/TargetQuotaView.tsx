import React, { useEffect, useState, useCallback } from 'react';
import { Save } from 'lucide-react';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { ScoreboardTable } from './Phase1DashboardView';
import { fmtMoney } from '../../../models/salesPhase1';
import type { TargetQuotaSummary } from '../../../models/salesPhase1';

import { Input } from '@/components/ui/input';
export const TargetQuotaView: React.FC = () => {
  const { role, currentUser, can } = useAuth();
  const [summary, setSummary] = useState<TargetQuotaSummary | null>(null);
  const [quotas, setQuotas] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get<TargetQuotaSummary>('/users/target-summary');
      setSummary(data);
      const map: Record<string, number> = {};
      data.scoreboard.forEach(s => {
        map[s.username] = s.quota;
      });
      setQuotas(map);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, currentUser?.username]);

  const handleSaveQuotas = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      await api.put('/users/quotas', {
        quotas: Object.entries(quotas).map(([username, monthly_quota]) => ({
          username,
          monthly_quota: Math.max(0, Number(monthly_quota) || 0),
        })),
      });
      setFeedback('Monthly quotas saved.');
      await load();
    } catch (e: any) {
      setFeedback(e.message || 'Failed to save quotas.');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !summary) {
    return <div className="erp-content" style={{ padding: '24px', color: 'var(--erp-text-muted)' }}>Loading targets...</div>;
  }

  const pctTotal = summary.team_target > 0 ? Math.round((summary.achieved / summary.team_target) * 100) : 0;

  return (
    <div className="erp-content" style={{ padding: '20px 24px', overflowY: 'auto', flex: 1 }}>
      <div style={{ marginBottom: '16px' }}>
        <h1 style={{ fontSize: '21px', fontWeight: 700 }}>{role === 'Sales' ? 'My Target' : 'Target & Quota'}</h1>
        <p style={{ color: 'var(--erp-text-muted)', marginTop: '4px' }}>
          Monthly sales target per salesperson – {summary.month_label}. Achieved = confirmed sales orders (excl. VAT). Black line = expected pace today.
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '14px' }}>
        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
          <div style={{ fontSize: '13px', color: 'var(--erp-text-muted)' }}>{role === 'Sales' ? 'My' : 'Team'} target</div>
          <div style={{ fontSize: '22px', fontWeight: 700, marginTop: '6px' }}>{fmtMoney(summary.team_target)}</div>
        </div>
        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
          <div style={{ fontSize: '13px', color: 'var(--erp-text-muted)' }}>Achieved</div>
          <div style={{ fontSize: '22px', fontWeight: 700, marginTop: '6px', color: pctTotal >= summary.pace_pct * 0.95 ? '#16a34a' : '#d97706' }}>
            {fmtMoney(summary.achieved)}
          </div>
          <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)', marginTop: '4px' }}>
            {pctTotal}% · expected today {summary.pace_pct}%
          </div>
        </div>
        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
          <div style={{ fontSize: '13px', color: 'var(--erp-text-muted)' }}>Forecast by month end</div>
          <div style={{ fontSize: '22px', fontWeight: 700, marginTop: '6px' }}>{fmtMoney(summary.forecast)}</div>
          <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)', marginTop: '4px' }}>achieved + open quotes × chance</div>
        </div>
        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
          <div style={{ fontSize: '13px', color: 'var(--erp-text-muted)' }}>Gap to target</div>
          <div style={{ fontSize: '22px', fontWeight: 700, marginTop: '6px', color: summary.gap > 0 ? '#dc2626' : '#16a34a' }}>
            {fmtMoney(summary.gap)}
          </div>
        </div>
      </div>

      <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden', marginTop: '16px' }}>
        <ScoreboardTable summary={summary} />
      </div>

      {can('manage_quotas') && summary.scoreboard.length > 0 && (
        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px', marginTop: '16px' }}>
          <h3 style={{ fontSize: '15px', fontWeight: 700, marginBottom: '12px' }}>Set monthly quota</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
            {summary.scoreboard.map(s => (
              <div key={s.username}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--erp-text-muted)', marginBottom: '6px', textTransform: 'uppercase' }}>
                  {s.full_name}
                </label>
                <Input
                  type="number"
                  min={0}
                  className="erp-input"
                  value={quotas[s.username] ?? s.quota}
                  onChange={e => setQuotas(prev => ({ ...prev, [s.username]: Number(e.target.value) }))}
                />
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '14px' }}>
            <button type="button" className="erp-btn erp-btn-primary" disabled={saving} onClick={handleSaveQuotas}>
              <Save size={15} /> {saving ? 'Saving...' : 'Save quotas'}
            </button>
            {feedback && <span style={{ fontSize: '13px', color: '#16a34a', fontWeight: 600 }}>{feedback}</span>}
          </div>
        </div>
      )}
    </div>
  );
};
