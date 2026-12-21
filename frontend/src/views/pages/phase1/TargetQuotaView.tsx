import React, { useEffect, useState, useCallback } from 'react';
import { Save } from 'lucide-react';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { StatusBadge } from '../../components/StatusBadge';
import { fmtMoney } from '../../../models/salesPhase1';
import type { TargetHistoryMonth, TargetQuotaSummary } from '../../../models/salesPhase1';

import { Input } from '@/components/ui/input';
import { MonthPicker, type MonthYear } from '@/components/ui/month-picker';
export const TargetQuotaView: React.FC = () => {
  const { role, currentUser, can } = useAuth();
  const [summary, setSummary] = useState<TargetQuotaSummary | null>(null);
  const [quotas, setQuotas] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [history, setHistory] = useState<TargetHistoryMonth[]>([]);
  const [filter, setFilter] = useState<MonthYear>({ year: null, month: null });
  // The quota form and summary follow a specific month only when both year and month are chosen.
  const month = filter.year && filter.month ? `${filter.year}-${String(filter.month).padStart(2, '0')}` : '';

  const load = useCallback(async () => {
    try {
      const data = await api.get<TargetQuotaSummary>(`/users/target-summary${month ? `?month=${month}` : ''}`);
      setSummary(data);
      const map: Record<string, number> = {};
      data.scoreboard.forEach(s => {
        map[s.username] = s.quota;
      });
      setQuotas(map);
    } catch {
      /* keep the previous numbers on screen if a reload fails */
    }
  }, [month]);

  const loadHistory = useCallback(async () => {
    const q = new URLSearchParams();
    if (filter.year) q.set('year', String(filter.year));
    if (filter.month) q.set('month', String(filter.month));
    setHistory(await api.get<TargetHistoryMonth[]>(`/users/target-history${q.toString() ? `?${q}` : ''}`));
  }, [filter]);

  useEffect(() => {
    load();
  }, [load, currentUser?.username]);

  useEffect(() => {
    loadHistory().catch(() => setHistory([]));
  }, [loadHistory, currentUser?.username]);

  const handleSaveQuotas = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      await api.put('/users/quotas', {
        month: month || undefined,
        quotas: Object.entries(quotas).map(([username, monthly_quota]) => ({
          username,
          monthly_quota: Math.max(0, Number(monthly_quota) || 0),
        })),
      });
      setFeedback(`Quotas saved for ${summary?.month_label}.`);
      await Promise.all([load(), loadHistory()]);
    } catch (e: any) {
      setFeedback(e.message || 'Failed to save quotas.');
    } finally {
      setSaving(false);
    }
  };

  if (!summary) {
    return <div className="erp-content" style={{ padding: '24px', color: 'var(--erp-text-muted)' }}>Loading targets...</div>;
  }


  return (
    <div className="erp-content" style={{ padding: '20px 24px', overflowY: 'auto', flex: 1 }}>
      <div style={{ marginBottom: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
          <h1 style={{ fontSize: '21px', fontWeight: 700 }}>{role === 'Sales' ? 'Target' : 'Target & Quota'}</h1>
          <MonthPicker value={filter} onChange={setFilter} maxYear={new Date().getFullYear()} />
        </div>
      </div>

      <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table className="erp-table">
            <thead>
              <tr>
                <th>Month</th>
                {history[0]?.people.map(p => <th key={p.username} style={{ textAlign: 'right' }}>{p.full_name} (achieved / quota)</th>)}
                <th style={{ textAlign: 'right' }}>Target</th>
                <th style={{ textAlign: 'right' }}>Achieved</th>
                <th style={{ textAlign: 'right' }}>% of target</th>
                <th style={{ textAlign: 'right' }}>Forecast</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {history.length === 0 && (
                <tr><td colSpan={9} style={{ textAlign: 'center', padding: '20px', color: 'var(--erp-text-muted)' }}>No months match this filter</td></tr>
              )}
              {history.map(h => {
                const isCurrent = !!h.is_current;
                const selected = month ? month === h.month : isCurrent;
                const status = h.team_target <= 0 ? '' : isCurrent
                  ? h.achieved >= h.team_target * (summary.pace_pct / 100) * 0.95 ? 'On track' : summary.forecast >= h.team_target * 0.9 ? 'Needs to close' : 'Behind'
                  : h.pct >= 100 ? 'Completed' : 'Behind';
                return (
                  <tr key={h.month} style={{ cursor: 'pointer', backgroundColor: selected ? 'var(--erp-surface-hover)' : undefined }} onClick={() => setFilter({ year: Number(h.month.slice(0, 4)), month: Number(h.month.slice(5)) })}>
                    <td style={{ fontWeight: 700 }}>{h.month_label}</td>
                    {h.people.map(p => (
                      <td key={p.username} style={{ textAlign: 'right', fontSize: '13px' }}>
                        {fmtMoney(p.achieved)} <span style={{ color: 'var(--erp-text-muted)' }}>/ {fmtMoney(p.quota)}</span>
                      </td>
                    ))}
                    <td style={{ textAlign: 'right' }}>{fmtMoney(h.team_target)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtMoney(h.achieved)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{h.team_target > 0 ? `${h.pct}%` : '–'}</td>
                    <td style={{ textAlign: 'right' }}>{isCurrent ? fmtMoney(summary.forecast) : '–'}</td>
                    <td>{status ? <StatusBadge status={status} /> : '–'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {can('manage_quotas') && summary.scoreboard.length > 0 && (
        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px', marginTop: '16px' }}>
          <h3 style={{ fontSize: '15px', fontWeight: 700, marginBottom: '12px' }}>Set quota for {summary.month_label}</h3>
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
