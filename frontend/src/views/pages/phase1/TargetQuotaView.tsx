import { notify, useErrorToast } from '../../../lib/notify';
import React, { useEffect, useState, useCallback } from 'react';
import { Pencil, Plus, Search } from 'lucide-react';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { StatusBadge } from '../../components/StatusBadge';
import { fmtMoney, todayYmd } from '../../../models/salesPhase1';
import type { TargetHistoryMonth, TargetQuotaSummary } from '../../../models/salesPhase1';

import { Input } from '@/components/ui/input';
import { FormDialog, FormField } from '../../components/FormDialog';
import { AppSelect } from '@/components/ui/app-select';
import { DatePicker } from '@/components/ui/date-picker';
import { MonthPicker } from '@/components/ui/month-picker';
import { Button } from '@/components/ui/button';
import { Modal } from '../../components/Modal';
import { TargetBar } from './Phase1DashboardView';

const muted = { textAlign: 'center', padding: '20px', color: 'var(--erp-text-muted)' } as const;

// Enter/Space opens a clickable row; keys pressed on a button inside it are left alone.
const clickableRow = (open: () => void) => ({
  tabIndex: 0,
  style: { cursor: 'pointer' },
  onClick: open,
  onKeyDown: (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    open();
  },
});

const statusFor = (month: string, target: number, achieved: number, cur: string, pacePct: number) => {
  if (target <= 0 || month > cur) return '';
  if (month < cur) return Math.round((achieved / target) * 100) >= 100 ? 'Completed' : 'Behind';
  return achieved >= target * (pacePct / 100) * 0.95 ? 'On track' : 'Behind';
};

const BreakdownTable: React.FC<{
  heading: string;
  rows: Array<{ key: string; username: string; label: string; month: string; target: number; achieved: number }>;
  cur: string;
  pacePct: number;
  /** Given: this month and upcoming months get an edit button. */
  onEdit?: (row: { username: string; label: string; month: string; target: number }) => void;
}> = ({ heading, rows, cur, pacePct, onEdit }) => (
  <div style={{ overflowX: 'auto' }}>
    <table className="erp-table">
      <thead>
        <tr>
          <th>{heading}</th>
          <th style={{ textAlign: 'right' }}>Target</th>
          <th style={{ textAlign: 'right' }}>Achieved</th>
          <th style={{ minWidth: '170px' }}>% of target</th>
          <th>Status</th>
          {onEdit && <th />}
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 && <tr><td colSpan={onEdit ? 6 : 5} style={muted}>Nothing to show</td></tr>}
        {rows.map(r => {
          const status = statusFor(r.month, r.target, r.achieved, cur, pacePct);
          return (
            <tr key={r.key}>
              <td style={{ fontWeight: 700 }}>{r.label}</td>
              <td style={{ textAlign: 'right' }}>{fmtMoney(r.target)}</td>
              <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtMoney(r.achieved)}</td>
              <td>
                <div style={{ fontSize: '12px', fontWeight: 700 }}>{r.target > 0 ? `${Math.round((r.achieved / r.target) * 100)}%` : '–'}</div>
                <TargetBar value={r.achieved} max={r.target} pacePct={r.month === cur ? pacePct : r.month < cur ? 100 : 0} />
              </td>
              <td>{status ? <StatusBadge status={status} /> : '–'}</td>
              {onEdit && (
                <td>
                  {r.month >= cur && (
                    <button type="button" className="erp-btn-icon" aria-label="Edit target" title="Edit target" onClick={() => onEdit(r)}>
                      <Pencil size={15} />
                    </button>
                  )}
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
);

export const TargetQuotaView: React.FC = () => {
  const { currentUser, can } = useAuth();
  const [summary, setSummary] = useState<TargetQuotaSummary | null>(null);
  const [view, setView] = useState<'overall' | 'user'>('overall');
  const [edit, setEdit] = useState<{ title: string; label: string; month?: string; username?: string; value: string; create?: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  useErrorToast(formError, setFormError);
  const [history, setHistory] = useState<TargetHistoryMonth[]>([]);
  const [preset, setPreset] = useState<'default' | 'month' | 'last_month' | 'year' | 'all' | 'custom'>('default');
  const [search, setSearch] = useState('');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [curSummary, setCurSummary] = useState<TargetQuotaSummary | null>(null); // this month only: real pace and forecast
  const [openMonth, setOpenMonth] = useState('');
  const [openUser, setOpenUser] = useState<{ username: string; full_name: string } | null>(null);
  const [userHistory, setUserHistory] = useState<TargetHistoryMonth[] | null>(null);
  const [userError, setUserError] = useState('');

  // Every option is a span of whole months [from, to]; the tables total the targets across that span.
  const shiftMonth = (ym: string, by: number) => {
    const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)) - 1 + by, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  };
  const cur = todayYmd().slice(0, 7);
  const next = shiftMonth(cur, 1);
  const custom = (customFrom || customTo) ? { from: (customFrom || customTo).slice(0, 7), to: (customTo || customFrom).slice(0, 7) } : null;
  const period = (
    preset === 'month' ? { from: cur, to: cur }
    : preset === 'last_month' ? { from: shiftMonth(cur, -1), to: shiftMonth(cur, -1) }
    : preset === 'year' ? { from: `${cur.slice(0, 4)}-01`, to: cur }
    : preset === 'all' ? { from: 'all', to: 'latest' }
    : preset === 'custom' && custom ? custom
    : { from: shiftMonth(cur, -11), to: 'latest' }
  );
  // 'latest' = up to the furthest month with a target. The summary (By user tab) stops at this month.
  const upToNow = (m: string) => (m !== 'all' && m > cur ? cur : m);
  const sumFrom = upToNow(period.from);
  const sumTo = upToNow(period.to);
  const isRange = sumFrom !== sumTo;
  const month = isRange ? '' : sumFrom;

  const load = useCallback(async () => {
    try {
      const [range, now] = await Promise.all([
        api.get<TargetQuotaSummary>(`/users/target-summary?month=${sumFrom}&to_month=${sumTo}`),
        api.get<TargetQuotaSummary>('/users/target-summary'),
      ]);
      setSummary(range);
      setCurSummary(now);
    } catch {
      /* keep the previous numbers on screen if a reload fails */
    }
  }, [sumFrom, sumTo]);

  const loadHistory = useCallback(async () => {
    setHistory(await api.get<TargetHistoryMonth[]>(`/users/target-history?from_month=${period.from}&to_month=${period.to}`));
  }, [period.from, period.to]);

  useEffect(() => {
    load();
  }, [load, currentUser?.username]);

  useEffect(() => {
    loadHistory().catch(() => setHistory([]));
  }, [loadHistory, currentUser?.username]);

  useEffect(() => {
    if (!openUser) return;
    let stale = false;
    setUserHistory(null);
    setUserError('');
    api.get<TargetHistoryMonth[]>(`/users/target-history?from_month=all&to_month=latest`)
      .then(h => { if (!stale) setUserHistory(h); })
      .catch((e: any) => { if (!stale) setUserError(e.message || 'Failed to load.'); });
    return () => { stale = true; };
  }, [openUser]);

  const handleSaveEdit = async () => {
    if (!edit) return;
    if (edit.create && !edit.month) { setFormError('Pick a month.'); return; }
    setSaving(true);
    setFormError(null);
    const value = Math.max(0, Number(edit.value) || 0);
    try {
      await api.put('/users/quotas', {
        month: edit.month || month || undefined,
        quotas: [{ username: edit.username, monthly_quota: value }],
      });
      setEdit(null);
      if (openUser) setOpenUser({ ...openUser }); // reload that person's months
      notify.success(edit.create ? 'Target saved.' : `${edit.title} saved.`);
      await Promise.all([load(), loadHistory()]);
    } catch (e: any) {
      setFormError(e.message || 'Failed to save.');
    } finally {
      setSaving(false);
    }
  };

  if (!summary || !curSummary) {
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
        </AppSelect>
        </div>
  );

  const editRow = (r: { username: string; month: string; target: number }, title: string) =>
    setEdit({ title: `Target – ${title}`, label: 'Target amount', username: r.username, month: r.month, value: String(r.target) });

  const people = summary.scoreboard.filter(r => r.full_name.toLowerCase().includes(search.trim().toLowerCase()));

  const monthRow = history.find(h => h.month === openMonth);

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
                  </tr>
                </thead>
                <tbody>
                  {history.length === 0 && (
                    <tr><td colSpan={6} style={muted}>No months match this filter</td></tr>
                  )}
                  {history.map(h => {
                    const isCurrent = !!h.is_current;
                    let status = statusFor(h.month, h.team_target, h.achieved, cur, curSummary.pace_pct);
                    if (isCurrent && status === 'Behind' && curSummary.forecast >= h.team_target * 0.9) status = 'Needs to close';
                    return (
                      <tr key={h.month} {...clickableRow(() => setOpenMonth(h.month))}>
                        <td style={{ fontWeight: 700 }}>{h.month_label}</td>
                        <td style={{ textAlign: 'right' }}>{fmtMoney(h.team_target)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtMoney(h.achieved)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>{h.team_target > 0 ? `${h.pct}%` : '–'}</td>
                        <td style={{ textAlign: 'right' }}>{isCurrent ? fmtMoney(curSummary.forecast) : '–'}</td>
                        <td>{status ? <StatusBadge status={status} /> : '–'}</td>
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
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              {dateFilter}
              {canEdit && (
                <Button
                  type="button"
                  disabled={!summary.scoreboard.length}
                  onClick={() => setEdit({ create: true, title: 'Create target', label: 'Target amount', username: summary.scoreboard[0].username, month: next, value: '' })}
                >
                  <Plus size={15} /> Create target
                </Button>
              )}
            </div>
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
                  <tr><td colSpan={8} style={muted}>No salespeople found</td></tr>
                )}
                {people.map(r => (
                  <tr key={r.username} {...clickableRow(() => setOpenUser(r))}>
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
          submitText="Save"
          onSubmit={e => { e.preventDefault(); handleSaveEdit(); }}
        >
          {edit.create && (
            <>
              <FormField label="Salesperson" required full>
                <AppSelect className="erp-input" value={edit.username} onChange={e => setEdit({ ...edit, username: e.target.value })}>
                  {summary.scoreboard.map(r => <option key={r.username} value={r.username}>{r.full_name}</option>)}
                </AppSelect>
              </FormField>
              <FormField label="Month" required full>
                <MonthPicker value={edit.month || ''} onChange={v => setEdit({ ...edit, month: v })} />
              </FormField>
            </>
          )}
          <FormField label={edit.label} required={edit.create} full>
            <Input
              type="number"
              min={0}
              step="any"
              required={edit.create}
              autoFocus={!edit.create}
              className="erp-input"
              value={edit.value}
              placeholder="Enter target amount"
              onChange={e => setEdit({ ...edit, value: e.target.value })}
            />
          </FormField>
        </FormDialog>
      )}

      {monthRow && (
        <Modal isOpen onClose={() => setOpenMonth('')} title={`Targets – ${monthRow.month_label}`} maxWidth="760px">
          <div className="erp-modal-body">
            <BreakdownTable
              heading="Salesperson"
              cur={cur}
              pacePct={curSummary.pace_pct}
              onEdit={canEdit ? r => editRow(r, `${r.label}, ${monthRow.month_label}`) : undefined}
              rows={monthRow.people.map(p => ({ key: p.username, username: p.username, label: p.full_name, month: monthRow.month, target: p.quota, achieved: p.achieved }))}
            />
          </div>
        </Modal>
      )}

      {openUser && (
        <Modal isOpen onClose={() => setOpenUser(null)} title={`Targets – ${openUser.full_name}`} maxWidth="760px">
          <div className="erp-modal-body">
            {userError || !userHistory ? (
              <div style={muted}>{userError || 'Loading...'}</div>
            ) : (
              <BreakdownTable
                heading="Month"
                cur={cur}
                pacePct={curSummary.pace_pct}
                onEdit={canEdit ? r => editRow(r, `${openUser.full_name}, ${r.label}`) : undefined}
                rows={userHistory.flatMap(h => h.people.filter(p => p.username === openUser.username)
                  .map(p => ({ key: h.month, username: p.username, label: h.month_label, month: h.month, target: p.quota, achieved: p.achieved })))}
              />
            )}
          </div>
        </Modal>
      )}
    </div>
  );
};
