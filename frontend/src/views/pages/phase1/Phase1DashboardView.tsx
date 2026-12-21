import React, { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { Plus, Bell, Truck, Download, CreditCard } from 'lucide-react';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { StatusBadge } from '../../components/StatusBadge';
import { PaymentRatingBadge } from '../../components/PaymentRatingBadge';
import { fmtDate, fmtMoney } from '../../../models/salesPhase1';
import type { TargetQuotaSummary } from '../../../models/salesPhase1';

interface DashboardData {
  role: string;
  user_name: string;
  kpis: {
    sales_30d: number;
    orders_30d_count: number;
    open_quotes_value: number;
    open_quotes_count: number;
    expired_quotes_count: number;
    win_rate: number;
    won_count: number;
    lost_count: number;
    receivables: number;
    open_invoices_count: number;
    overdue_total: number;
    overdue_count: number;
    deposits_waiting_count: number;
    received_this_month: number;
    receipts_this_month_count: number;
  };
  target_summary: TargetQuotaSummary;
  funnel: Array<{ label: string; count: number; route: string }>;
  due_invoices: Array<any>;
  deposit_invoices: Array<any>;
  other_overdue_invoices: Array<any>;
  aging: Array<{ label: string; color: string; amount: number }>;
  rating_counts: Record<string, number>;
  watch_list: Array<{ id: number; name: string; rating: string; overdue: number }>;
  overdue_customers: Array<{ id: number; name: string; company?: string; phone?: string; rating: string; overdue: number }>;
  upcoming_deliveries: Array<{ id: number; dn_number: string; customer_name: string; planned_date: string; driver?: string; vehicle?: string; status: string }>;
  production_summary: Array<{ status: string; count: number }>;
  followup_quotes: Array<{ id: number; quotation_number: string; customer_name: string; salesperson?: string; valid_until_date: string; total: number; status: string }>;
  open_orders: Array<{ id: number; order_number: string; customer_name: string; status: string; paid_pct: number }>;
  recent_activity: Array<{ id: number; date: string; message: string; route?: string }>;
}

const KpiCard: React.FC<{ label: string; value: string; sub?: string; tone?: 'red' | 'green' | 'amber' | '' }> = ({
  label,
  value,
  sub,
  tone = '',
}) => {
  const color =
    tone === 'red' ? '#dc2626' : tone === 'green' ? '#16a34a' : tone === 'amber' ? '#d97706' : 'var(--erp-text-main)';
  return (
    <div
      style={{
        backgroundColor: 'var(--erp-surface)',
        border: '1px solid var(--erp-border)',
        borderRadius: 'var(--erp-radius-card)',
        padding: '16px',
      }}
    >
      <div style={{ fontSize: '13px', color: 'var(--erp-text-muted)' }}>{label}</div>
      <div style={{ fontSize: '22px', fontWeight: 700, marginTop: '6px', color }}>{value}</div>
      {sub && <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)', marginTop: '4px' }}>{sub}</div>}
    </div>
  );
};

export const TargetBar: React.FC<{ value: number; max: number; pacePct: number }> = ({ value, max, pacePct }) => {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  const color = pct >= pacePct * 0.95 ? '#16a34a' : pct >= pacePct * 0.6 ? '#d97706' : '#dc2626';
  return (
    <div style={{ position: 'relative', height: '8px', borderRadius: '6px', backgroundColor: '#e2e8f0', marginTop: '4px' }}>
      <div style={{ height: '100%', width: `${pct}%`, backgroundColor: color, borderRadius: '6px' }} />
      <div
        title={`Expected pace today (${pacePct}%)`}
        style={{
          position: 'absolute',
          left: `${Math.min(100, pacePct)}%`,
          top: '-3px',
          width: '2px',
          height: '14px',
          backgroundColor: '#0f172a',
        }}
      />
    </div>
  );
};

export const ScoreboardTable: React.FC<{ summary: TargetQuotaSummary }> = ({ summary }) => {
  const navigate = useNavigate();
  if (!summary.scoreboard.length) {
    return <div style={{ padding: '24px', textAlign: 'center', color: 'var(--erp-text-muted)' }}>No salespeople configured</div>;
  }
  return (
    <div style={{ overflowX: 'auto' }}>
      <table className="erp-table">
        <thead>
          <tr>
            <th>Salesperson</th>
            <th style={{ textAlign: 'right' }}>Quota</th>
            <th style={{ textAlign: 'right' }}>Achieved</th>
            <th style={{ minWidth: '170px' }}>% of Quota</th>
            <th style={{ textAlign: 'right' }}>Customers</th>
            <th style={{ textAlign: 'right' }}>Open Quotes</th>
            <th style={{ textAlign: 'right' }}>Forecast</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {summary.scoreboard.map(row => (
            <tr key={row.username}>
              <td style={{ fontWeight: 700 }}>{row.full_name}</td>
              <td style={{ textAlign: 'right' }}>{fmtMoney(row.quota)}</td>
              <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtMoney(row.achieved)}</td>
              <td>
                <div style={{ fontSize: '12px', fontWeight: 700 }}>{row.pct_of_quota}%</div>
                <TargetBar value={row.achieved} max={row.quota} pacePct={summary.pace_pct} />
              </td>
              <td style={{ textAlign: 'right' }}>
                <button
                  type="button"
                  onClick={() => navigate({ to: '/customers' })}
                  style={{ background: 'none', border: 'none', color: 'var(--erp-primary)', cursor: 'pointer', fontWeight: 600 }}
                >
                  {row.customer_count}
                </button>
              </td>
              <td style={{ textAlign: 'right' }}>
                {row.open_quote_count} · {fmtMoney(row.open_quote_value)}
              </td>
              <td style={{ textAlign: 'right' }}>{fmtMoney(row.forecast)}</td>
              <td>
                <StatusBadge status={row.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export const Phase1DashboardView: React.FC = () => {
  const { role, currentUser, can } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<DashboardData>('/sales-dashboard/overview');
      setData(res);
    } catch (e: any) {
      setError(e.message || 'Unable to load dashboard data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, currentUser?.username]);

  const handleExportCsv = () => {
    const base = import.meta.env.VITE_API_URL || '/api/v1';
    window.open(`${base}/invoices/export-csv`, '_blank');
  };

  if (loading) {
    return (
      <div className="erp-content" style={{ padding: '24px', color: 'var(--erp-text-muted)' }}>
        Loading dashboard...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="erp-content" style={{ padding: '24px', color: 'var(--erp-text-error)' }}>
        {error || 'Dashboard unavailable.'}
      </div>
    );
  }

  const { kpis, target_summary } = data;
  const maxAging = Math.max(1, ...data.aging.map(a => a.amount));

  // --- SALES: MY DAY ---
  if (role === 'Sales') {
    const me = target_summary.scoreboard[0];
    return (
      <div className="erp-content" style={{ padding: '20px 24px', overflowY: 'auto', flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
          <div>
            <h1 style={{ fontSize: '21px', fontWeight: 700 }}>Good morning, {data.user_name}</h1>
            <p style={{ color: 'var(--erp-text-muted)', marginTop: '4px' }}>
              Your target, your quotations to follow up, and your customers&apos; orders.
            </p>
          </div>
          {can('manage_quotes') && (
            <button type="button" className="erp-btn erp-btn-primary" onClick={() => navigate({ to: '/quotations/new' })}>
              <Plus size={15} /> New Quotation
            </button>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '14px' }}>
          <KpiCard label={`My target – ${target_summary.month_label}`} value={fmtMoney(me?.quota || 0)} />
          <KpiCard
            label="Achieved"
            value={fmtMoney(me?.achieved || 0)}
            sub={`${me?.pct_of_quota || 0}% · expected today ${target_summary.pace_pct}%`}
            tone={me?.status === 'On track' ? 'green' : me?.status === 'Needs to close' ? 'amber' : 'red'}
          />
          <KpiCard label="Still needed" value={fmtMoney(target_summary.gap)} sub={`forecast ${fmtMoney(me?.forecast || 0)}`} />
          <KpiCard
            label="My customers overdue"
            value={String(data.overdue_customers.length)}
            sub={`${fmtMoney(data.overdue_customers.reduce((s, c) => s + c.overdue, 0))} to chase`}
            tone={data.overdue_customers.length ? 'red' : ''}
          />
        </div>

        {me && (
          <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px', marginTop: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px', fontWeight: 700, fontSize: '13px' }}>
              Progress to target <StatusBadge status={me.status} />
            </div>
            <TargetBar value={me.achieved} max={me.quota} pacePct={target_summary.pace_pct} />
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '16px', marginTop: '16px' }}>
          <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden' }}>
            <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--erp-border)', fontWeight: 700 }}>
              Quotations to follow up ({data.followup_quotes.length})
            </div>
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Quote</th>
                  <th>Customer</th>
                  <th style={{ textAlign: 'right' }}>Value</th>
                  <th>Valid until</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.followup_quotes.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', padding: '24px', color: 'var(--erp-text-muted)' }}>
                      No open quotations
                    </td>
                  </tr>
                ) : (
                  data.followup_quotes.map(q => (
                    <tr key={q.id} style={{ cursor: 'pointer' }} onClick={() => navigate({ to: `/quotations/${q.id}` })}>
                      <td style={{ fontFamily: 'var(--erp-mono-font)', fontSize: '13px' }}>{q.quotation_number}</td>
                      <td>{q.customer_name}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtMoney(q.total)}</td>
                      <td style={{ color: q.status === 'Expired' ? '#dc2626' : undefined }}>{fmtDate(q.valid_until_date)}</td>
                      <td>
                        <StatusBadge status={q.status} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden' }}>
            <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--erp-border)', fontWeight: 700 }}>
              My customers&apos; orders ({data.open_orders.length})
            </div>
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Customer</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Paid</th>
                </tr>
              </thead>
              <tbody>
                {data.open_orders.length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ textAlign: 'center', padding: '24px', color: 'var(--erp-text-muted)' }}>
                      No open orders
                    </td>
                  </tr>
                ) : (
                  data.open_orders.map(o => (
                    <tr key={o.id} style={{ cursor: 'pointer' }} onClick={() => navigate({ to: `/orders/${o.id}` })}>
                      <td style={{ fontFamily: 'var(--erp-mono-font)', fontSize: '13px' }}>{o.order_number}</td>
                      <td>{o.customer_name}</td>
                      <td>
                        <StatusBadge status={o.status} />
                      </td>
                      <td style={{ textAlign: 'right' }}>{o.paid_pct}%</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {data.overdue_customers.length > 0 && (
          <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden', marginTop: '16px' }}>
            <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--erp-border)', fontWeight: 700 }}>
              Customers to call about payment
            </div>
            <table className="erp-table">
              <tbody>
                {data.overdue_customers.map(c => (
                  <tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => navigate({ to: `/customers/${c.id}` })}>
                    <td style={{ width: '44px' }}>
                      <PaymentRatingBadge rating={c.rating} />
                    </td>
                    <td>
                      <div style={{ fontWeight: 700 }}>{c.name}</div>
                      {c.company && <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)' }}>{c.company}</div>}
                    </td>
                    <td>{c.phone || '–'}</td>
                    <td style={{ textAlign: 'right', color: '#dc2626', fontWeight: 700 }}>{fmtMoney(c.overdue)} overdue</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  // --- SALES MANAGER: TEAM DASHBOARD ---
  if (role === 'Sales Manager') {
    return (
      <div className="erp-content" style={{ padding: '20px 24px', overflowY: 'auto', flex: 1 }}>
        <div style={{ marginBottom: '16px' }}>
          <h1 style={{ fontSize: '21px', fontWeight: 700 }}>Team Dashboard</h1>
          <p style={{ color: 'var(--erp-text-muted)', marginTop: '4px' }}>
            Sales team performance, open quotations and orders this month.
          </p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '14px' }}>
          <KpiCard label="Team target" value={fmtMoney(target_summary.team_target)} />
          <KpiCard
            label="Achieved"
            value={fmtMoney(target_summary.achieved)}
            sub={`${target_summary.team_target > 0 ? Math.round((target_summary.achieved / target_summary.team_target) * 100) : 0}% of target`}
            tone={target_summary.achieved >= target_summary.team_target * (target_summary.pace_pct / 100) * 0.95 ? 'green' : 'amber'}
          />
          <KpiCard label="Open quotations" value={String(kpis.open_quotes_count)} sub={fmtMoney(kpis.open_quotes_value)} />
          <KpiCard
            label="Expired quotes"
            value={String(kpis.expired_quotes_count)}
            sub="need follow-up"
            tone={kpis.expired_quotes_count > 0 ? 'red' : ''}
          />
        </div>

        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden', marginTop: '16px' }}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--erp-border)', fontWeight: 700 }}>
            Team scoreboard
          </div>
          <ScoreboardTable summary={target_summary} />
        </div>

        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden', marginTop: '16px' }}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--erp-border)', fontWeight: 700 }}>
            Open quotations by salesperson
          </div>
          <table className="erp-table">
            <thead>
              <tr>
                <th>Salesperson</th>
                <th>Quote</th>
                <th>Customer</th>
                <th style={{ textAlign: 'right' }}>Value</th>
                <th>Valid until</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {data.followup_quotes.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '24px', color: 'var(--erp-text-muted)' }}>
                    No open quotations
                  </td>
                </tr>
              ) : (
                data.followup_quotes.map(q => (
                  <tr key={q.id} style={{ cursor: 'pointer' }} onClick={() => navigate({ to: `/quotations/${q.id}` })}>
                    <td style={{ fontWeight: 700 }}>{q.salesperson || '–'}</td>
                    <td style={{ fontFamily: 'var(--erp-mono-font)', fontSize: '13px' }}>{q.quotation_number}</td>
                    <td>{q.customer_name}</td>
                    <td style={{ textAlign: 'right' }}>{fmtMoney(q.total)}</td>
                    <td>{fmtDate(q.valid_until_date)}</td>
                    <td>
                      <StatusBadge status={q.status} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // --- ACCOUNTANT: COLLECTION ---
  if (role === 'Accountant') {
    const renderInvRow = (inv: any) => (
      <tr key={inv.id}>
        <td>
          <Link to={`/invoices/${inv.id}`} style={{ color: 'var(--erp-primary)', fontFamily: 'var(--erp-mono-font)', fontWeight: 600 }}>
            {inv.invoice_number}
          </Link>
        </td>
        <td>
          {inv.customer_name} <PaymentRatingBadge rating={inv.customer_rating} />
        </td>
        <td style={{ fontSize: '13px' }}>{inv.milestone_label}</td>
        <td style={{ color: inv.days_overdue > 0 ? '#dc2626' : undefined }}>
          {fmtDate(inv.due_date)}
          {inv.days_overdue > 0 ? ` · ${inv.days_overdue}d late` : ''}
        </td>
        <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtMoney(inv.balance)}</td>
        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
          <button type="button" className="erp-btn erp-btn-primary" style={{ padding: '5px 10px', fontSize: '12px' }} onClick={() => navigate({ to: `/invoices/${inv.id}` })}>
            <CreditCard size={13} /> Open & Pay
          </button>
        </td>
      </tr>
    );

    return (
      <div className="erp-content" style={{ padding: '20px 24px', overflowY: 'auto', flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
          <div>
            <h1 style={{ fontSize: '21px', fontWeight: 700 }}>Collection</h1>
            <p style={{ color: 'var(--erp-text-muted)', marginTop: '4px' }}>
              Money to collect today. Deposits not paid block production.
            </p>
          </div>
          <button type="button" className="erp-btn" onClick={handleExportCsv}>
            <Download size={15} /> Export to Excel
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '14px' }}>
          <KpiCard label="To collect" value={fmtMoney(kpis.receivables)} sub={`${kpis.open_invoices_count} invoices`} />
          <KpiCard label="Overdue" value={fmtMoney(kpis.overdue_total)} sub={`${kpis.overdue_count} invoices`} tone="red" />
          <KpiCard label="Deposits waiting" value={String(kpis.deposits_waiting_count)} sub="production cannot start" tone="amber" />
          <KpiCard label="Received this month" value={fmtMoney(kpis.received_this_month)} sub={`${kpis.receipts_this_month_count} receipts`} tone="green" />
        </div>

        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden', marginTop: '16px' }}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--erp-border)', fontWeight: 700 }}>
            30% deposits waiting – production is blocked
          </div>
          <table className="erp-table">
            <tbody>
              {data.deposit_invoices.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '24px', color: 'var(--erp-text-muted)' }}>
                    No deposits waiting
                  </td>
                </tr>
              ) : (
                data.deposit_invoices.map(renderInvRow)
              )}
            </tbody>
          </table>
        </div>

        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden', marginTop: '16px' }}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--erp-border)', fontWeight: 700 }}>
            Overdue invoices
          </div>
          <table className="erp-table">
            <tbody>
              {data.other_overdue_invoices.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '24px', color: 'var(--erp-text-muted)' }}>
                    Nothing overdue
                  </td>
                </tr>
              ) : (
                data.other_overdue_invoices.map(renderInvRow)
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // --- OWNER: FULL DASHBOARD ---
  return (
    <div className="erp-content" style={{ padding: '20px 24px', overflowY: 'auto', flex: 1 }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
        <div>
          <h1 style={{ fontSize: '21px', fontWeight: 700 }}>Dashboard</h1>
          <p style={{ color: 'var(--erp-text-muted)', marginTop: '4px' }}>
            Sales-to-cash overview for Wattana Glass &amp; Aluminium
          </p>
        </div>
        {can('manage_quotes') && (
          <button type="button" className="erp-btn erp-btn-primary" onClick={() => navigate({ to: '/quotations/new' })}>
            <Plus size={15} /> New Quotation
          </button>
        )}
      </div>

      {/* 5 KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '14px' }}>
        <KpiCard label="Sales orders (last 30 days)" value={fmtMoney(kpis.sales_30d)} sub={`${kpis.orders_30d_count} orders`} />
        <KpiCard label="Open quotations" value={fmtMoney(kpis.open_quotes_value)} sub={`${kpis.open_quotes_count} quotes waiting`} />
        <KpiCard label="Quote win rate" value={`${kpis.win_rate}%`} sub={`${kpis.won_count} won · ${kpis.lost_count} lost/expired`} />
        <KpiCard label="Receivables (unpaid)" value={fmtMoney(kpis.receivables)} sub={`${kpis.open_invoices_count} invoices open`} />
        <KpiCard label="Overdue" value={fmtMoney(kpis.overdue_total)} sub={`${kpis.overdue_count} invoices past due`} tone="red" />
      </div>

      {/* Sales Target Scoreboard */}
      <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden', marginTop: '16px' }}>
        <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--erp-border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontWeight: 700 }}>Sales target – {target_summary.month_label}</span>
          <Link to="/target" style={{ fontSize: '13px', color: 'var(--erp-primary)' }}>
            Target &amp; Quota
          </Link>
        </div>
        <ScoreboardTable summary={target_summary} />
      </div>

      {/* Sales Document Flow Funnel */}
      <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px', marginTop: '16px' }}>
        <div style={{ fontWeight: 700, marginBottom: '12px' }}>
          Sales document flow{' '}
          <span style={{ fontWeight: 400, fontSize: '12px', color: 'var(--erp-text-muted)' }}>
            Quotation → Sales Order → Production → Delivery → Payment
          </span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px' }}>
          {data.funnel.map(f => (
            <button
              key={f.label}
              type="button"
              onClick={() => navigate({ to: f.route })}
              style={{
                backgroundColor: '#f8fafc',
                border: '1px solid var(--erp-border)',
                borderRadius: '10px',
                padding: '12px',
                textAlign: 'center',
                cursor: 'pointer',
              }}
            >
              <div style={{ fontSize: '22px', fontWeight: 700, color: 'var(--erp-text-main)' }}>{f.count}</div>
              <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)', marginTop: '2px' }}>{f.label}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Invoices due & Aging + Ratings */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(280px, 1fr)', gap: '16px', marginTop: '16px' }}>
        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden' }}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--erp-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontWeight: 700 }}>Invoices due &amp; overdue</span>
            <Link to="/invoices" style={{ fontSize: '13px', color: 'var(--erp-primary)' }}>
              View all
            </Link>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Customer</th>
                  <th>Due</th>
                  <th style={{ textAlign: 'right' }}>Balance</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.due_invoices.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: '24px', color: 'var(--erp-text-muted)' }}>
                      All invoices are paid
                    </td>
                  </tr>
                ) : (
                  data.due_invoices.map(i => (
                    <tr key={i.id}>
                      <td>
                        <Link to={`/invoices/${i.id}`} style={{ color: 'var(--erp-primary)', fontFamily: 'var(--erp-mono-font)', fontWeight: 600 }}>
                          {i.invoice_number}
                        </Link>
                      </td>
                      <td>
                        {i.customer_name} <PaymentRatingBadge rating={i.customer_rating} />
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <div>{fmtDate(i.due_date)}</div>
                        {i.days_overdue > 0 && <div style={{ fontSize: '12px', color: '#dc2626' }}>{i.days_overdue} days late</div>}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtMoney(i.balance)}</td>
                      <td>
                        <StatusBadge status={i.status} />
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <button type="button" className="erp-btn" style={{ padding: '4px 8px', fontSize: '12px' }} onClick={() => navigate({ to: `/invoices/${i.id}` })}>
                          <Bell size={13} /> Open
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
          <div style={{ fontWeight: 700, marginBottom: '12px' }}>Receivables aging</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {data.aging.map(b => (
              <div key={b.label} style={{ display: 'grid', gridTemplateColumns: '100px 1fr 90px', gap: '8px', alignItems: 'center', fontSize: '13px' }}>
                <span>{b.label}</span>
                <div style={{ height: '8px', borderRadius: '6px', backgroundColor: '#eef2f7', overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${(b.amount / maxAging) * 100}%`, backgroundColor: b.color, borderRadius: '6px' }} />
                </div>
                <b style={{ textAlign: 'right' }}>{fmtMoney(b.amount)}</b>
              </div>
            ))}
          </div>

          <div style={{ fontWeight: 700, marginTop: '20px', marginBottom: '10px' }}>Customer payment rating</div>
          <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap' }}>
            {(['A', 'B', 'C', 'D', 'New'] as const).map(g => (
              <div key={g} style={{ textAlign: 'center' }}>
                <PaymentRatingBadge rating={g} />
                <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)', marginTop: '4px' }}>
                  {data.rating_counts[g] || 0} cust.
                </div>
              </div>
            ))}
          </div>

          {data.watch_list.length > 0 && (
            <div
              style={{
                marginTop: '14px',
                padding: '10px 12px',
                borderRadius: '10px',
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                color: '#991b1b',
                fontSize: '13px',
              }}
            >
              <b>Watch list:</b>{' '}
              {data.watch_list.map((w, idx) => (
                <React.Fragment key={w.id}>
                  {idx > 0 && ', '}
                  <Link to={`/customers/${w.id}`} style={{ color: '#991b1b', fontWeight: 600 }}>
                    {w.name}
                  </Link>{' '}
                  ({w.rating}, {fmtMoney(w.overdue)} overdue)
                </React.Fragment>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom 3 columns: Upcoming deliveries, Production summary, Recent activity */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px', marginTop: '16px' }}>
        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
            <span style={{ fontWeight: 700 }}>Upcoming deliveries</span>
            <Link to="/deliveries" style={{ fontSize: '12px', color: 'var(--erp-primary)' }}>
              All
            </Link>
          </div>
          {data.upcoming_deliveries.length === 0 ? (
            <div style={{ color: 'var(--erp-text-muted)', fontSize: '13px' }}>No deliveries scheduled</div>
          ) : (
            data.upcoming_deliveries.map(d => (
              <div key={d.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 0', borderBottom: '1px solid #f1f5f9' }}>
                <Truck size={15} style={{ color: 'var(--erp-text-muted)' }} />
                <div style={{ flex: 1, fontSize: '13px' }}>
                  <Link to={`/deliveries/${d.id}`} style={{ color: 'var(--erp-primary)', fontWeight: 600 }}>
                    {d.dn_number}
                  </Link>{' '}
                  · {d.customer_name}
                  <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)' }}>
                    {fmtDate(d.planned_date)} · {d.driver || '–'} ({d.vehicle || '–'})
                  </div>
                </div>
                <StatusBadge status={d.status} />
              </div>
            ))
          )}
        </div>

        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
            <span style={{ fontWeight: 700 }}>Production status</span>
            <Link to="/production" style={{ fontSize: '12px', color: 'var(--erp-primary)' }}>
              Board
            </Link>
          </div>
          {data.production_summary.map(p => (
            <div key={p.status} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 0', borderBottom: '1px solid #f1f5f9' }}>
              <StatusBadge status={p.status} />
              <b>{p.count}</b>
            </div>
          ))}
        </div>

        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
          <div style={{ fontWeight: 700, marginBottom: '10px' }}>Recent activity</div>
          {data.recent_activity.length === 0 ? (
            <div style={{ color: 'var(--erp-text-muted)', fontSize: '13px' }}>No activity yet</div>
          ) : (
            data.recent_activity.map(a => (
              <div key={a.id} style={{ display: 'flex', gap: '10px', padding: '7px 0', borderBottom: '1px solid #f1f5f9', fontSize: '13px' }}>
                <span style={{ color: 'var(--erp-text-muted)', fontSize: '12px', whiteSpace: 'nowrap' }}>{fmtDate(a.date)}</span>
                {a.route ? (
                  <Link to={a.route} style={{ color: 'var(--erp-primary)' }}>
                    {a.message}
                  </Link>
                ) : (
                  <span>{a.message}</span>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
