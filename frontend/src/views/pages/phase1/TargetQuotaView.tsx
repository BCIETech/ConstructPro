import { notify } from '../../../lib/notify';
import React, { useEffect, useState, useCallback } from 'react';
import { Pencil, Search } from 'lucide-react';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { StatusBadge } from '../../components/StatusBadge';
import { fmtMoney, todayYmd } from '../../../models/salesPhase1';
import type { TargetHistoryMonth, TargetQuotaSummary } from '../../../models/salesPhase1';

import { Input } from '@/components/ui/input';
import { FormDialog, FormField } from '../../components/FormDialog';
import { AppSelect } from '@/components/ui/app-select';
import { DatePicker } from '@/components/ui/date-picker';
export const TargetQuotaView: React.FC = () => {
  const { currentUser, can } = useAuth();
  const [summary, setSummary] = useState<TargetQuotaSummary | null>(null);
  const [view, setView] = useState<'overall' | 'user'>('overall');
  const [edit, setEdit] = useState<{ title: string; label: string; month?: string; username?: string; value: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [history, setHistory] = useState<TargetHistoryMonth[]>([]);
  const [preset, setPreset] = useState<'default' | 'month' | 'last_month' | 'year' | 'all' | 'row' | 'custom'>('default');
  const [search, setSearch] = useState('');
  const [rowMonth, setRowMonth] = useState('');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  // Every option is a span of whole months [from, to]; the tables total the targets across that span.
  const shiftMonth = (ym: string, by: number) => {
    const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)) - 1 + by, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  };
  const cur = todayYmd().slice(0, 7);
  const custom = (customFrom || customTo) ? { from: (customFrom || customTo).slice(0, 7), to: (customTo || customFrom).slice(0, 7) } : null;
  const period = (
    preset === 'month' ? { from: cur, to: cur }
    : preset === 'last_month' ? { from: shiftMonth(cur, -1), to: shiftMonth(cur, -1) }
    : preset === 'year' ? { from: `${cur.slice(0, 4)}-01`, to: cur }
    : preset === 'all' ? { from: 'all', to: cur }
    : preset === 'row' ? { from: rowMonth, to: rowMonth }
    : preset === 'custom' && custom ? custom
    : { from: shiftMonth(cur, -11), to: cur }
  );
  const isRange = period.from !== period.to;
  const month = isRange ? '' : period.from;

  const load = useCallback(async () => {
    try {
      setSummary(await api.get<TargetQuotaSummary>(`/users/target-summary?month=${period.from}&to_month=${period.to}`));
    } catch {
      /* keep the previous numbers on screen if a reload fails */
    }
  }, [period.from, period.to]);

  const loadHistory = useCallback(async () => {
    setHistory(await api.get<TargetHistoryMonth[]>(`/users/target-history?from_month=${period.from}&to_month=${period.to}`));
  }, [period.from, period.to]);

  useEffect(() => {
    load();
  }, [load, currentUser?.username]);

  useEffect(() => {
    loadHistory().catch(() => setHistory([]));
  }, [loadHistory, currentUser?.username]);

  const handleSaveEdit = async () => {
    if (!edit) return;
    setSaving(true);
    setFormError(null);
    const value = Math.max(0, Number(edit.value) || 0);
    try {
      await api.put('/users/quotas', {
        month: edit.month || month || undefined,
        ...(edit.username ? { quotas: [{ username: edit.username, monthly_quota: value }] } : { quotas: [], team_target: value }),
      });
      setEdit(null);
      notify.success(`${edit.title} saved.`);
      await Promise.all([load(), loadHistory()]);
    } catch (e: any) {
      setFormError(e.message || 'Failed to save.');
    } finally {
      setSaving(false);
    }
  };

  if (!summary) {
    return <div className="erp-content" style={{ padding: '24px', color: 'var(--erp-text-muted)' }}>Loading targets...</div>;
  }


  const canEdit = can('manage_quotas');
  const card = { backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden' } as const;
  const pencil = (onClick: () => void, label: string) => (
    <button type="button" className="erp-btn-icon" aria-label={label} title={label} onClick={e => { e.stopPropagation(); onClick(); }}>
      <Pencil size={15} />
    </button>
  );

  const dateFilter = (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        {preset === 'custom' && (
          <>
            <div style={{ width: '170px' }}><DatePicker value={customFrom} onChange={setCustomFrom} placeholder="From" /></div>
            <div style={{ width: '170px' }}><DatePicker value={customTo} onChange={setCustomTo} placeholder="To" /></div>
          </>
        )}
        <AppSelect className="erp-input" style={{ width: '170px' }} value={preset} onChange={e => setPreset(e.target.value as typeof preset)}>
          <option value="default">Last 12 months</option>
          <option value="month">This month</option>
          <option value="last_month">Last month</option>
          <option value="year">This year</option>
          <option value="all">All time</option>
          <option value="custom">Custom range</option>
          {preset === 'row' && <option value="row">{summary.month_label}</option>}
        </AppSelect>
        </div>
  );

  const people = summary.scoreboard.filter(r => r.full_name.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <div className="erp-content" style={{ display: 'block', padding: '20px 24px 36px', overflowY: 'auto', flex: 1 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
        <div style={{ display: 'inline-flex', padding: '3px', gap: '3px', border: '1px solid var(--erp-border)', borderRadius: '10px', backgroundColor: 'var(--erp-surface)' }}>
          {([['overall', 'Overall'], ['user', 'By user']] as const).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setView(k)}
              style={{
                border: 0, cursor: 'pointer', padding: '7px 18px', borderRadius: '8px', fontWeight: 600, fontSize: '13.5px',
                backgroundColor: view === k ? 'var(--erp-primary)' : 'transparent', color: view === k ? '#fff' : 'var(--erp-text-muted)',
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {view === 'overall' && dateFilter}
      </div>

      {view === 'overall' ? (
        <>
          <div style={card}>
            <div style={{ overflowX: 'auto' }}>
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Month</th>
                    <th style={{ textAlign: 'right' }}>Target</th>
                    <th style={{ textAlign: 'right' }}>Achieved</th>
                    <th style={{ textAlign: 'right' }}>% of target</th>
                    <th style={{ textAlign: 'right' }}>Forecast</th>
                    <th>Status</th>
                    {canEdit && <th />}
                  </tr>
                </thead>
                <tbody>
                  {history.length === 0 && (
                    <tr><td colSpan={7} style={{ textAlign: 'center', padding: '20px', color: 'var(--erp-text-muted)' }}>No months match this filter</td></tr>
                  )}
                  {history.map(h => {
                    const isCurrent = !!h.is_current;
                    const selected = !isRange && h.month === period.from;
                    const status = h.team_target <= 0 ? '' : isCurrent
                      ? h.achieved >= h.team_target * (summary.pace_pct / 100) * 0.95 ? 'On track' : summary.forecast >= h.team_target * 0.9 ? 'Needs to close' : 'Behind'
                      : h.pct >= 100 ? 'Completed' : 'Behind';
                    return (
                      <tr key={h.month} style={{ cursor: 'pointer', backgroundColor: selected ? 'var(--erp-surface-hover)' : undefined }} onClick={() => { setRowMonth(h.month); setPreset('row'); }}>
                        <td style={{ fontWeight: 700 }}>{h.month_label}</td>
                        <td style={{ textAlign: 'right' }}>{fmtMoney(h.team_target)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtMoney(h.achieved)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>{h.team_target > 0 ? `${h.pct}%` : '–'}</td>
                        <td style={{ textAlign: 'right' }}>{isCurrent ? fmtMoney(summary.forecast) : '–'}</td>
                        <td>{status ? <StatusBadge status={status} /> : '–'}</td>
                        {canEdit && <td>{pencil(() => setEdit({ title: `Team target – ${h.month_label}`, label: 'Whole company', month: h.month, value: h.team_target_custom ? String(h.team_target_custom) : '' }), 'Edit team target')}</td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

        </>
      ) : (
        <div style={card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', padding: '12px', borderBottom: '1px solid var(--erp-border)' }}>
            <div style={{ position: 'relative', flex: 1, minWidth: '200px', maxWidth: '360px' }}>
              <Search size={15} style={{ position: 'absolute', left: '10px', top: '10px', color: 'var(--erp-text-light)' }} />
              <Input className="erp-input" style={{ paddingLeft: '32px' }} placeholder="Search name..." value={search} onChange={e => setSearch(e.target.value)} />
            </div>
            {dateFilter}
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Salesperson</th>
                  <th style={{ textAlign: 'right' }}>Target</th>
                  <th style={{ textAlign: 'right' }}>Achieved</th>
                  <th style={{ textAlign: 'right' }}>% of target</th>
                  <th style={{ textAlign: 'right' }}>Open quotes</th>
                  <th style={{ textAlign: 'right' }}>Forecast</th>
                  <th>Status</th>
                  {canEdit && <th />}
                </tr>
              </thead>
              <tbody>
                {people.length === 0 && (
                  <tr><td colSpan={8} style={{ textAlign: 'center', padding: '20px', color: 'var(--erp-text-muted)' }}>No salespeople found</td></tr>
                )}
                {people.map(r => (
                  <tr key={r.username}>
                    <td style={{ fontWeight: 700 }}>{r.full_name}</td>
                    <td style={{ textAlign: 'right' }}>{fmtMoney(r.quota)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtMoney(r.achieved)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{r.quota > 0 ? `${r.pct_of_quota}%` : '–'}</td>
                    <td style={{ textAlign: 'right' }}>{r.open_quote_count} · {fmtMoney(r.open_quote_value)}</td>
                    <td style={{ textAlign: 'right' }}>{fmtMoney(r.forecast)}</td>
                    <td><StatusBadge status={r.status} /></td>
                    {canEdit && <td>{!isRange && pencil(() => setEdit({ title: `Target – ${r.full_name}`, label: `${r.full_name} – ${summary.month_label}`, username: r.username, month: month || undefined, value: String(r.quota) }), 'Edit target')}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {edit && (
        <FormDialog
          isOpen
          onClose={() => { setEdit(null); setFormError(null); }}
          title={edit.title}
          maxWidth="420px"
          saving={saving}
          error={formError}
          submitText="Save"
          onSubmit={e => { e.preventDefault(); handleSaveEdit(); }}
        >
          <FormField label={edit.label} full>
            <Input
              type="number"
              min={0}
              autoFocus
              className="erp-input"
              placeholder={edit.username ? undefined : 'Empty = sum of each person\'s target'}
              value={edit.value}
              onChange={e => setEdit({ ...edit, value: e.target.value })}
            />
          </FormField>
        </FormDialog>
      )}
    </div>
  );
};
