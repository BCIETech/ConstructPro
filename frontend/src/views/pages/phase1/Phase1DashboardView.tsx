import React, { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { Bell, Truck } from 'lucide-react';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { StatusBadge } from '../../components/StatusBadge';
import { FollowUpsCard } from '../../components/FollowUpsCard';
import {
  SalesTrendChart,
  CollectionDonutCard,
  CategoryRevenueCard,
  TopCustomersCard,
  type DashboardAnalytics,
} from '../../components/DashboardAnalyticsCharts';
import { AppSelect } from '@/components/ui/app-select';
import { DatePicker } from '@/components/ui/date-picker';
import { addDaysYmd, fmtDate, fmtMoney, fmtProfit, quoteStatusLabel, todayYmd } from '../../../models/salesPhase1';
import type { TargetQuotaSummary } from '../../../models/salesPhase1';

interface ProfitReport {
  total_sales: number;
  costed_sales: number;
  total_cost: number;
  total_profit: number;
  margin_pct: number | null;
  costed_count: number;
  order_count: number;
  orders: Array<{ id: number; order_number: string; customer_name: string; salesperson?: string; sales: number; cost: number | null; profit: number | null; margin_pct: number | null }>;
}

interface DashboardData {
  role: string;
  period?: { from?: string | null; to?: string | null };
  user_name: string;
  analytics?: DashboardAnalytics;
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
    deposits_waiting_count: number;
    received_this_month: number;
    receipts_this_month_count: number;
  };
  target_summary: TargetQuotaSummary;
  profit_report?: ProfitReport; // Owner only
  funnel: Array<{ label: string; count: number; route: string }>;
  due_invoices: Array<any>;
  deposit_invoices: Array<any>;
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
      <div style={{ fontSize: '22px', marginTop: '6px', color }}>{value}</div>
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
                  style={{ background: 'none', border: '1px solid var(--erp-border)', borderRadius: '8px', padding: '2px 10px', color: 'var(--erp-primary)', cursor: 'pointer', fontWeight: 600 }}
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

// Sales, cost and profit of each costed order, oldest on the left.
const ProfitChart: React.FC<{ orders: ProfitReport['orders'] }> = ({ orders }) => {
  const navigate = useNavigate();
  const [active, setActive] = useState<number | null>(null);
  // The report lists newest first.
  const rows = orders.flatMap(o => (o.cost == null ? [] : [{ ...o, cost: o.cost, profit: o.sales - o.cost }])).reverse();
  if (!rows.length) return null;

  const series = [
    { key: 'sales', label: 'Sales', color: '#2563eb' },
    { key: 'cost', label: 'Cost', color: '#d97706' },
    { key: 'profit', label: 'Profit', color: '#16a34a' },
  ] as const;
  const W = 900, H = 260, left = 64, right = 24, top = 12, bottom = 28;
  const values = rows.flatMap(o => [o.sales, o.cost, o.profit]);
  const max = Math.max(1, ...values);
  const min = Math.min(0, ...values); // a loss goes below the zero line
  const x = (i: number) => (rows.length === 1 ? (left + W - right) / 2 : left + (i * (W - left - right)) / (rows.length - 1));
  const y = (v: number) => top + ((max - v) / (max - min)) * (H - top - bottom);
  const step = (W - left - right) / Math.max(1, rows.length - 1);
  const labelEvery = Math.ceil(rows.length / 8);
  const shown = active === null ? null : rows[active];

  return (
    <div style={{ padding: '0 16px 16px' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', fontSize: '12px', color: 'var(--erp-text-muted)', marginBottom: '8px' }}>
        {series.map(se => (
          <span key={se.key} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ width: 16, borderTop: `3px ${se.key === 'cost' ? 'dashed' : 'solid'} ${se.color}` }} />{se.label}
          </span>
        ))}
        <span style={{ marginLeft: 'auto', color: 'var(--erp-text-main)' }}>
          {shown ? `${shown.order_number} · ${shown.customer_name} · Sales ${fmtMoney(shown.sales)} · Cost ${fmtMoney(shown.cost)} · Profit ${fmtProfit(shown.profit)}` : 'Hover an order to see its figures'}
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="group" aria-label="Sales, cost and profit by order">
        {[max, max / 2, 0, ...(min < 0 ? [min] : [])].map(v => (
          <g key={v}>
            <line x1={left} x2={W - right} y1={y(v)} y2={y(v)} stroke={v === 0 ? '#94a3b8' : '#e2e8f0'} />
            <text x={left - 8} y={y(v) + 4} textAnchor="end" fontSize="11" fill="#64748b">{fmtProfit(Math.round(v)).replace(/\.00$/, '')}</text>
          </g>
        ))}
        {active !== null && <line x1={x(active)} x2={x(active)} y1={top} y2={H - bottom} stroke="#94a3b8" strokeDasharray="3 3" />}
        {series.map(se => (
          <g key={se.key}>
            <polyline fill="none" stroke={se.color} strokeWidth="2" strokeDasharray={se.key === 'cost' ? '6 4' : undefined} points={rows.map((o, i) => `${x(i)},${y(o[se.key])}`).join(' ')} />
            {rows.map((o, i) => (
              <circle key={o.id} cx={x(i)} cy={y(o[se.key])} r={active === i ? 6 : 4} fill={se.color} stroke="#ffffff" strokeWidth="2" />
            ))}
          </g>
        ))}
        {rows.map((o, i) => (
          <g key={o.id}>
            {i % labelEvery === 0 && <text x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill="#64748b">{o.order_number}</text>}
            <rect
              x={x(i) - step / 2} y={top} width={step} height={H - top - bottom}
              fill="transparent" style={{ cursor: 'pointer' }} tabIndex={0} role="button"
              aria-label={`${o.order_number}: sales ${fmtMoney(o.sales)}, cost ${fmtMoney(o.cost)}, profit ${fmtProfit(o.profit)}`}
              onMouseEnter={() => setActive(i)} onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(i)} onBlur={() => setActive(null)}
              onClick={() => navigate({ to: `/orders/${o.id}` })}
              onKeyDown={e => { if (e.key === 'Enter') navigate({ to: `/orders/${o.id}` }); }}
            />
          </g>
        ))}
      </svg>
    </div>
  );
};

const ProfitSection: React.FC<{ report: ProfitReport; period: string }> = ({ report, period }) => {
  const navigate = useNavigate();
  const costed = `${report.costed_count} of ${report.order_count} orders have a cost`;
  const red = (v: number | null) => (v != null && v < 0 ? '#dc2626' : undefined);
  return (
    <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden', marginTop: '16px' }}>
      <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--erp-border)', fontWeight: 700 }}>
        Cost &amp; profit – {period}{' '}
        <span style={{ fontWeight: 400, fontSize: '12px', color: 'var(--erp-text-muted)' }}>Owner only · excl. VAT · {costed}</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '14px', padding: '14px 16px' }}>
        <KpiCard label="Total sales" value={fmtMoney(report.total_sales)} sub={`${fmtMoney(report.costed_sales)} from orders with a cost`} />
        <KpiCard label="Total cost" value={fmtMoney(report.total_cost)} sub={costed} />
        <KpiCard
          label="Total profit"
          value={report.costed_count ? fmtProfit(report.total_profit) : 'not set'}
          sub={report.margin_pct == null ? costed : `${report.margin_pct}% margin · ${costed}`}
          tone={report.total_profit < 0 ? 'red' : ''}
        />
      </div>
      <ProfitChart orders={report.orders} />
      <div style={{ overflowX: 'auto' }}>
        <table className="erp-table">
          <thead>
            <tr>
              <th>Order</th>
              <th>Customer</th>
              <th>Salesperson</th>
              <th style={{ textAlign: 'right' }}>Sales</th>
              <th style={{ textAlign: 'right' }}>Cost</th>
              <th style={{ textAlign: 'right' }}>Profit</th>
              <th style={{ textAlign: 'right' }}>Margin</th>
            </tr>
          </thead>
          <tbody>
            {report.orders.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '24px', color: 'var(--erp-text-muted)' }}>
                  No orders in this period
                </td>
              </tr>
            ) : (
              report.orders.map(o => (
                <tr key={o.id} style={{ cursor: 'pointer' }} onClick={() => navigate({ to: `/orders/${o.id}` })}>
                  <td>
                    <Link to={`/orders/${o.id}`} style={{ color: 'var(--erp-primary)', fontFamily: 'var(--erp-mono-font)', fontWeight: 600 }}>
                      {o.order_number}
                    </Link>
                  </td>
                  <td>{o.customer_name}</td>
                  <td>{o.salesperson || '–'}</td>
                  <td style={{ textAlign: 'right' }}>{fmtMoney(o.sales)}</td>
                  <td style={{ textAlign: 'right' }}>{o.cost == null ? 'not set' : fmtMoney(o.cost)}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700, color: red(o.profit) }}>{o.profit == null ? '–' : fmtProfit(o.profit)}</td>
                  <td style={{ textAlign: 'right', color: red(o.profit) }}>{o.margin_pct == null ? '–' : `${o.margin_pct}%`}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

type Preset = 'default' | 'month' | 'last_month' | 'year' | 'custom';

function presetRange(preset: Preset, customFrom: string, customTo: string): { from: string; to: string } | null {
  const today = todayYmd();
  if (preset === 'month') return { from: today.slice(0, 8) + '01', to: today };
  if (preset === 'last_month') {
    const first = today.slice(0, 8) + '01';
    const prevLast = addDaysYmd(first, -1);
    return { from: prevLast.slice(0, 8) + '01', to: prevLast };
  }
  if (preset === 'year') return { from: today.slice(0, 4) + '-01-01', to: today };
  if (preset === 'custom' && (customFrom || customTo)) return { from: customFrom, to: customTo };
  return null; // default: dashboard's own window
}

export const Phase1DashboardView: React.FC = () => {
  const { role, currentUser } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [preset, setPreset] = useState<Preset>('default');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const r = presetRange(preset, customFrom, customTo);
      const qs = r ? `?${new URLSearchParams({ ...(r.from && { date_from: r.from }), ...(r.to && { date_to: r.to }) })}` : '';
      const res = await api.get<DashboardData>(`/sales-dashboard/overview${qs}`);
      setData(res);
    } catch (e: any) {
      setError(e.message || 'Unable to load dashboard data.');
    } finally {
      setLoading(false);
    }
  }, [preset, customFrom, customTo]);

  useEffect(() => {
    load();
  }, [load, currentUser?.username]);

  if (loading && !data) {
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

  const periodBar = (
    <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '16px', flexShrink: 0 }}>
      {preset === 'custom' && (
        <>
          <div style={{ width: '170px' }}><DatePicker value={customFrom} onChange={setCustomFrom} placeholder="From" /></div>
          <div style={{ width: '170px' }}><DatePicker value={customTo} onChange={setCustomTo} placeholder="To" /></div>
        </>
      )}
      <AppSelect className="erp-input" style={{ width: '170px' }} value={preset} onChange={e => setPreset(e.target.value as Preset)}>
        <option value="default">{role === 'Sales' ? 'All time' : 'Last 30 days'}</option>
        <option value="month">This month</option>
        <option value="last_month">Last month</option>
        <option value="year">This year</option>
        <option value="custom">Custom range</option>
      </AppSelect>
    </div>
  );

  // --- SALES: MY DAY ---
  if (role === 'Sales') {
    const me = target_summary.scoreboard[0];
    return (
      <div className="erp-content" style={{ display: 'block', padding: '20px 24px 36px', overflowY: 'auto', flex: 1 }}>
        {periodBar}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '14px' }}>
          <KpiCard label={`Target – ${target_summary.month_label}`} value={fmtMoney(me?.quota || 0)} />
          <KpiCard
            label="Achieved"
            value={fmtMoney(me?.achieved || 0)}
            sub={`${me?.pct_of_quota || 0}% · expected today ${target_summary.pace_pct}%`}
            tone={me?.status === 'On track' ? 'green' : me?.status === 'Needs to close' ? 'amber' : 'red'}
          />
          <KpiCard label="Still needed" value={fmtMoney(target_summary.gap)} sub={`forecast ${fmtMoney(me?.forecast || 0)}`} />
          <KpiCard label="Still to collect" value={fmtMoney(kpis.receivables)} sub={`${kpis.open_invoices_count} payments open`} />
        </div>

        <FollowUpsCard />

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
                        <StatusBadge status={quoteStatusLabel(q.status)} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden' }}>
            <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--erp-border)', fontWeight: 700 }}>
              Customers&apos; orders ({data.open_orders.length})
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

      </div>
    );
  }

  // --- OWNER: FULL DASHBOARD ---
  return (
    <div className="erp-content" style={{ display: 'block', padding: '20px 24px 36px', overflowY: 'auto', flex: 1 }}>
      {periodBar}
      {/* KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '14px' }}>
        <KpiCard label={data.period?.from || data.period?.to ? 'Sales orders (selected period)' : 'Sales orders (last 30 days)'} value={fmtMoney(kpis.sales_30d)} sub={`${kpis.orders_30d_count} orders`} />
        <KpiCard label="Open quotations" value={fmtMoney(kpis.open_quotes_value)} sub={`${kpis.open_quotes_count} quotes waiting`} />
        <KpiCard label="Quote win rate" value={`${kpis.win_rate}%`} sub={`${kpis.won_count} won · ${kpis.lost_count} lost/expired`} />
        <KpiCard label="Still to collect" value={fmtMoney(kpis.receivables)} sub={`${kpis.open_invoices_count} payments open`} />
      </div>

      {role === 'Owner' && data.profit_report && (
        <ProfitSection report={data.profit_report} period={data.period?.from || data.period?.to ? 'selected period' : 'last 30 days'} />
      )}

      {/* Primary Visual Analytics: 6-Month Trend + Collection Rate Donut */}
      {data.analytics && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(280px, 1fr)', gap: '16px', marginTop: '16px' }}>
          <SalesTrendChart data={data.analytics.monthly_trend} />
          <CollectionDonutCard
            totalInvoiced={data.analytics.total_invoiced}
            totalCollected={data.analytics.total_collected}
            collectionRate={data.analytics.collection_rate}
          />
        </div>
      )}

      {/* Sales Target Scoreboard */}
      <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden', marginTop: '16px', flexShrink: 0 }}>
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
            Quotation → Order → Production → Delivery → Payment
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
              <div style={{ fontSize: '22px', color: 'var(--erp-text-main)' }}>{f.count}</div>
              <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)', marginTop: '2px' }}>{f.label}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Product Category Revenue + Top Customers Analytics */}
      {data.analytics && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px', marginTop: '16px' }}>
          <CategoryRevenueCard items={data.analytics.revenue_by_category} />
          <TopCustomersCard customers={data.analytics.top_customers} />
        </div>
      )}

      {/* Still to collect */}
      <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden', marginTop: '16px' }}>
        <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--erp-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontWeight: 700 }}>Still to collect</span>
          <Link to="/invoices" style={{ fontSize: '13px', color: 'var(--erp-primary)' }}>
            View all
          </Link>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="erp-table">
            <thead>
              <tr>
                <th>Order</th>
                <th>Customer</th>
                <th style={{ textAlign: 'right' }}>Balance</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.due_invoices.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', padding: '24px', color: 'var(--erp-text-muted)' }}>
                    Nothing left to collect
                  </td>
                </tr>
              ) : (
                data.due_invoices.map(i => (
                  <tr key={i.id}>
                    <td>
                      <Link to={`/invoices/${i.id}`} style={{ color: 'var(--erp-primary)', fontFamily: 'var(--erp-mono-font)', fontWeight: 600 }}>
                        {i.sales_order_number}
                      </Link>
                    </td>
                    <td>
                      {i.customer_name}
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
                  <Link to={`/deliveries/${d.id}`} style={{ color: 'var(--erp-primary)' }}>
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
              <span>{p.count}</span>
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
