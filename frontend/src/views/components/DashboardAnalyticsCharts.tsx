import React, { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { PaymentRatingBadge } from './PaymentRatingBadge';
import { fmtMoney } from '../../models/salesPhase1';

export interface MonthlyTrendPoint {
  month: string;
  label: string;
  sales: number;
  collected: number;
  order_count: number;
}

export interface CategoryRevenueItem {
  category: string;
  amount: number;
  pct: number;
}

export interface TopCustomerItem {
  id: number;
  name: string;
  rating: string;
  total_sales: number;
  outstanding: number;
}

export interface DashboardAnalytics {
  monthly_trend: MonthlyTrendPoint[];
  revenue_by_category: CategoryRevenueItem[];
  top_customers: TopCustomerItem[];
  total_invoiced: number;
  total_collected: number;
  collection_rate: number;
}

function fmtShortMoney(v: number): string {
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `$${(v / 1_000).toFixed(v >= 10_000 ? 0 : 1)}k`;
  return `$${Math.round(v)}`;
}

/**
 * 6-Month Grouped Bar Chart: Sales Orders vs. Cash Collected.
 */
export const SalesTrendChart: React.FC<{ data: MonthlyTrendPoint[] }> = ({ data }) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const maxVal = Math.max(100, ...data.flatMap(d => [d.sales, d.collected]));
  const chartH = 170;
  const ticks = [1, 0.5, 0];

  return (
    <div
      style={{
        backgroundColor: 'var(--erp-surface)',
        border: '1px solid var(--erp-border)',
        borderRadius: 'var(--erp-radius-card)',
        padding: '16px',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '14px' }}>
        <div>
          <div style={{ fontWeight: 600, fontSize: '15px' }}>Sales vs. Cash Collected (6 Months)</div>
          <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)' }}>Monthly confirmed orders compared with actual payments received</div>
        </div>
        <div style={{ display: 'flex', gap: '14px', fontSize: '12px', color: 'var(--erp-text-muted)' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: 'var(--erp-primary)' }} />
            Sales Orders
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: '#16a34a' }} />
            Cash Collected
          </span>
        </div>
      </div>

      <div style={{ position: 'relative', display: 'flex', gap: '10px', alignItems: 'flex-end', height: `${chartH + 34}px` }}>
        {/* Y-axis labels */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            height: `${chartH}px`,
            marginBottom: '26px',
            fontSize: '11px',
            color: 'var(--erp-text-muted)',
            textAlign: 'right',
            minWidth: '46px',
          }}
        >
          {ticks.map(t => (
            <span key={t}>{fmtShortMoney(maxVal * t)}</span>
          ))}
        </div>

        {/* Bars grid */}
        <div style={{ flex: 1, position: 'relative', height: `${chartH + 26}px` }}>
          {/* Horizontal grid lines */}
          {ticks.map(t => (
            <div
              key={t}
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: `${(1 - t) * chartH}px`,
                borderTop: '1px dashed var(--erp-border)',
                pointerEvents: 'none',
              }}
            />
          ))}

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${Math.max(1, data.length)}, minmax(0, 1fr))`,
              gap: '10px',
              height: '100%',
              alignItems: 'end',
              position: 'relative',
              zIndex: 1,
            }}
          >
            {data.map((d, idx) => {
              const sH = Math.max(d.sales > 0 ? 4 : 0, (d.sales / maxVal) * chartH);
              const cH = Math.max(d.collected > 0 ? 4 : 0, (d.collected / maxVal) * chartH);
              const hovered = hoverIdx === idx;
              return (
                <div
                  key={d.month}
                  onMouseEnter={() => setHoverIdx(idx)}
                  onMouseLeave={() => setHoverIdx(null)}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'flex-end',
                    height: '100%',
                    position: 'relative',
                  }}
                >
                  {hovered && (
                    <div
                      style={{
                        position: 'absolute',
                        bottom: `${Math.max(sH, cH) + 32}px`,
                        backgroundColor: '#0f172a',
                        color: '#ffffff',
                        padding: '6px 10px',
                        borderRadius: '8px',
                        fontSize: '11.5px',
                        whiteSpace: 'nowrap',
                        zIndex: 10,
                        pointerEvents: 'none',
                      }}
                    >
                      <div style={{ fontWeight: 600, marginBottom: '2px' }}>
                        {d.label} ({d.order_count} orders)
                      </div>
                      <div>Sales: {fmtMoney(d.sales)}</div>
                      <div>Collected: {fmtMoney(d.collected)}</div>
                    </div>
                  )}

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'flex-end',
                      justifyContent: 'center',
                      gap: '5px',
                      height: `${chartH}px`,
                      width: '100%',
                    }}
                  >
                    <div
                      style={{
                        width: '18px',
                        maxWidth: '40%',
                        height: `${sH}px`,
                        backgroundColor: 'var(--erp-primary)',
                        borderRadius: '4px 4px 0 0',
                        opacity: hoverIdx !== null && !hovered ? 0.55 : 1,
                        transition: 'height 0.25s ease, opacity 0.15s ease',
                      }}
                    />
                    <div
                      style={{
                        width: '18px',
                        maxWidth: '40%',
                        height: `${cH}px`,
                        backgroundColor: '#16a34a',
                        borderRadius: '4px 4px 0 0',
                        opacity: hoverIdx !== null && !hovered ? 0.55 : 1,
                        transition: 'height 0.25s ease, opacity 0.15s ease',
                      }}
                    />
                  </div>
                  <div style={{ fontSize: '12px', color: hovered ? 'var(--erp-text-main)' : 'var(--erp-text-muted)', marginTop: '8px', fontWeight: hovered ? 600 : 400 }}>
                    {d.label}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * Collection Rate Donut + Cash Health Breakdown.
 */
export const CollectionDonutCard: React.FC<{
  totalInvoiced: number;
  totalCollected: number;
  overdue: number;
  collectionRate: number;
}> = ({ totalInvoiced, totalCollected, overdue, collectionRate }) => {
  const radius = 52;
  const circ = 2 * Math.PI * radius;
  const pct = Math.max(0, Math.min(100, collectionRate));
  const dashOffset = circ * (1 - pct / 100);
  const openNotOverdue = Math.max(0, totalInvoiced - totalCollected - overdue);

  return (
    <div
      style={{
        backgroundColor: 'var(--erp-surface)',
        border: '1px solid var(--erp-border)',
        borderRadius: 'var(--erp-radius-card)',
        padding: '16px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
      }}
    >
      <div style={{ marginBottom: '12px' }}>
        <div style={{ fontWeight: 600, fontSize: '15px' }}>Collection Rate</div>
        <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)' }}>Total collected vs. total invoiced</div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '20px', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', width: 128, height: 128, flexShrink: 0 }}>
          <svg width="128" height="128" viewBox="0 0 128 128">
            <circle cx="64" cy="64" r={radius} fill="none" stroke="#e2e8f0" strokeWidth="14" />
            <circle
              cx="64"
              cy="64"
              r={radius}
              fill="none"
              stroke="#16a34a"
              strokeWidth="14"
              strokeDasharray={circ}
              strokeDashoffset={dashOffset}
              strokeLinecap="round"
              transform="rotate(-90 64 64)"
            />
          </svg>
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <div style={{ fontSize: '22px', fontWeight: 700, color: 'var(--erp-text-main)' }}>{pct}%</div>
            <div style={{ fontSize: '11px', color: 'var(--erp-text-muted)' }}>collected</div>
          </div>
        </div>

        <div style={{ flex: 1, minWidth: '140px', display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '13px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
            <span style={{ color: 'var(--erp-text-muted)' }}>Collected</span>
            <span style={{ fontWeight: 600, color: '#16a34a' }}>{fmtMoney(totalCollected)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
            <span style={{ color: 'var(--erp-text-muted)' }}>Upcoming due</span>
            <span style={{ fontWeight: 500 }}>{fmtMoney(openNotOverdue)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
            <span style={{ color: 'var(--erp-text-muted)' }}>Overdue</span>
            <span style={{ fontWeight: 600, color: overdue > 0 ? '#dc2626' : 'var(--erp-text-main)' }}>{fmtMoney(overdue)}</span>
          </div>
          <div style={{ borderTop: '1px solid var(--erp-border)', paddingTop: '8px', display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
            <span style={{ color: 'var(--erp-text-muted)' }}>Total invoiced</span>
            <span style={{ fontWeight: 600 }}>{fmtMoney(totalInvoiced)}</span>
          </div>
        </div>
      </div>
    </div>
  );
};

const CAT_COLORS = ['#ee3928', '#2563eb', '#16a34a', '#d97706', '#7c3aed', '#0e7490'];

/**
 * Revenue by Product Category horizontal bars.
 */
export const CategoryRevenueCard: React.FC<{ items: CategoryRevenueItem[] }> = ({ items }) => {
  const maxAmt = Math.max(1, ...items.map(i => i.amount));
  return (
    <div
      style={{
        backgroundColor: 'var(--erp-surface)',
        border: '1px solid var(--erp-border)',
        borderRadius: 'var(--erp-radius-card)',
        padding: '16px',
      }}
    >
      <div style={{ fontWeight: 600, fontSize: '15px', marginBottom: '4px' }}>Revenue by Product Category</div>
      <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)', marginBottom: '14px' }}>
        Top selling glass &amp; aluminium categories
      </div>

      {items.length === 0 ? (
        <div style={{ color: 'var(--erp-text-muted)', fontSize: '13px', padding: '16px 0' }}>No order data yet</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {items.map((item, idx) => (
            <div key={item.category}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '4px' }}>
                <span style={{ fontWeight: 500 }}>{item.category}</span>
                <span>
                  <b>{fmtMoney(item.amount)}</b>{' '}
                  <span style={{ color: 'var(--erp-text-muted)', fontSize: '12px' }}>({item.pct}%)</span>
                </span>
              </div>
              <div style={{ height: '8px', borderRadius: '6px', backgroundColor: '#eef2f7', overflow: 'hidden' }}>
                <div
                  style={{
                    height: '100%',
                    width: `${(item.amount / maxAmt) * 100}%`,
                    backgroundColor: CAT_COLORS[idx % CAT_COLORS.length],
                    borderRadius: '6px',
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/**
 * Top Customers leaderboard by sales value.
 */
export const TopCustomersCard: React.FC<{ customers: TopCustomerItem[] }> = ({ customers }) => {
  const maxSales = Math.max(1, ...customers.map(c => c.total_sales));
  return (
    <div
      style={{
        backgroundColor: 'var(--erp-surface)',
        border: '1px solid var(--erp-border)',
        borderRadius: 'var(--erp-radius-card)',
        padding: '16px',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
        <span style={{ fontWeight: 600, fontSize: '15px' }}>Top Customers</span>
        <Link to="/customers" style={{ fontSize: '12px', color: 'var(--erp-primary)' }}>
          All customers
        </Link>
      </div>
      <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)', marginBottom: '14px' }}>
        Highest order value accounts
      </div>

      {customers.length === 0 ? (
        <div style={{ color: 'var(--erp-text-muted)', fontSize: '13px', padding: '16px 0' }}>No customer sales yet</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {customers.map(c => (
            <div key={c.id}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '13px', marginBottom: '4px', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                  <PaymentRatingBadge rating={c.rating} />
                  <Link
                    to={`/customers/${c.id}`}
                    style={{
                      color: 'var(--erp-text-main)',
                      fontWeight: 500,
                      textDecoration: 'none',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {c.name}
                  </Link>
                </div>
                <span style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{fmtMoney(c.total_sales)}</span>
              </div>
              <div style={{ height: '6px', borderRadius: '6px', backgroundColor: '#eef2f7', overflow: 'hidden' }}>
                <div
                  style={{
                    height: '100%',
                    width: `${(c.total_sales / maxSales) * 100}%`,
                    backgroundColor: 'var(--erp-primary)',
                    borderRadius: '6px',
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
