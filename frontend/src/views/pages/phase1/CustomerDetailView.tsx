import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, useParams } from '@tanstack/react-router';
import { ArrowLeft, Plus } from 'lucide-react';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { PaymentRatingBadge } from '../../components/PaymentRatingBadge';
import { StatusBadge } from '../../components/StatusBadge';
import { fmtDate, fmtMoney } from '../../../models/salesPhase1';
import type { SalesCustomerDetail } from '../../../models/salesPhase1';

export const CustomerDetailView: React.FC = () => {
  const { customerId } = useParams({ strict: false }) as { customerId: string };
  const navigate = useNavigate();
  const { can } = useAuth();
  const [customer, setCustomer] = useState<SalesCustomerDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.get<SalesCustomerDetail>(`/sales-customers/${customerId}`);
      setCustomer(data);
    } catch (e: any) {
      setError(e.message || 'Customer not found.');
    } finally {
      setLoading(false);
    }
  }, [customerId]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return <div className="erp-content" style={{ padding: '24px', color: 'var(--erp-text-muted)' }}>Loading customer...</div>;
  }

  if (error || !customer) {
    return <div className="erp-content" style={{ padding: '24px', color: 'var(--erp-text-error)' }}>{error || 'Customer not found.'}</div>;
  }

  const s = customer.stats;
  const creditPct = customer.credit_limit > 0 ? Math.min(100, Math.round((s.outstanding / customer.credit_limit) * 100)) : 0;

  return (
    <div className="erp-content" style={{ padding: '20px 24px', overflowY: 'auto', flex: 1 }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
        <div>
          <h1 style={{ fontSize: '21px', fontWeight: 700 }}>{customer.company || customer.name}</h1>
          <p style={{ color: 'var(--erp-text-muted)', marginTop: '4px' }}>
            {customer.customer_type || 'Retail'} · Salesperson: {customer.salesperson || '–'}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button type="button" className="erp-btn" onClick={() => navigate({ to: '/customers' })}>
            <ArrowLeft size={14} /> Customers
          </button>
          {can('manage_quotes') && (
            <button
              type="button"
              className="erp-btn erp-btn-primary"
              onClick={() => navigate({ to: '/quotations/new', search: { customerId: String(customer.id) } as any })}
            >
              <Plus size={15} /> New Quotation
            </button>
          )}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(280px, 1fr) minmax(0, 2fr)', gap: '16px' }}>
        {/* Rating card */}
        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
          <div style={{ fontWeight: 700, marginBottom: '12px' }}>Payment rating</div>
          <div style={{ display: 'flex', gap: '14px', alignItems: 'center' }}>
            <PaymentRatingBadge rating={s.rating} size="lg" />
            <div>
              <div style={{ fontWeight: 700 }}>{s.rating_label}</div>
              <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)' }}>Based on {s.invoice_count} invoice(s)</div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: '8px', marginTop: '14px', fontSize: '13.5px' }}>
            <span style={{ color: 'var(--erp-text-muted)' }}>Avg. days late</span>
            <b>{s.avg_days_late}</b>
            <span style={{ color: 'var(--erp-text-muted)' }}>On-time payments</span>
            <b>{s.on_time_pct === null ? '–' : `${s.on_time_pct}%`}</b>
            <span style={{ color: 'var(--erp-text-muted)' }}>Oldest overdue</span>
            <b style={{ color: s.max_open_overdue > 0 ? '#dc2626' : undefined }}>
              {s.max_open_overdue > 0 ? `${s.max_open_overdue} days` : '–'}
            </b>
            <span style={{ color: 'var(--erp-text-muted)' }}>Outstanding</span>
            <b>{fmtMoney(s.outstanding)}</b>
            <span style={{ color: 'var(--erp-text-muted)' }}>Overdue</span>
            <b style={{ color: s.overdue > 0 ? '#dc2626' : undefined }}>{fmtMoney(s.overdue)}</b>
          </div>

          {customer.credit_limit > 0 ? (
            <div style={{ marginTop: '14px', fontSize: '12.5px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--erp-text-muted)' }}>Credit limit used</span>
                <b>
                  {fmtMoney(s.outstanding)} / {fmtMoney(customer.credit_limit)}
                </b>
              </div>
              <div style={{ height: '8px', borderRadius: '6px', backgroundColor: '#eef2f7', overflow: 'hidden', marginTop: '6px' }}>
                <div
                  style={{
                    height: '100%',
                    width: `${creditPct}%`,
                    backgroundColor: creditPct > 80 ? '#dc2626' : creditPct > 50 ? '#d97706' : '#16a34a',
                  }}
                />
              </div>
            </div>
          ) : (
            <div style={{ marginTop: '14px', fontSize: '12.5px', color: 'var(--erp-text-muted)' }}>
              No credit – cash/deposit customer
            </div>
          )}

          {(s.rating === 'C' || s.rating === 'D') && (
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
              Recommend: require 100% payment before production until overdue is cleared.
            </div>
          )}
        </div>

        {/* Profile card */}
        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
          <div style={{ fontWeight: 700, marginBottom: '12px' }}>Profile</div>
          <div style={{ display: 'grid', gridTemplateColumns: '160px 1fr', gap: '10px', fontSize: '14px' }}>
            <span style={{ color: 'var(--erp-text-muted)' }}>Contact name</span>
            <span>{customer.name}</span>
            <span style={{ color: 'var(--erp-text-muted)' }}>Company</span>
            <span>{customer.company || '–'}</span>
            <span style={{ color: 'var(--erp-text-muted)' }}>Phone</span>
            <span>{customer.phone || '–'}</span>
            <span style={{ color: 'var(--erp-text-muted)' }}>Email</span>
            <span>{customer.email || '–'}</span>
            <span style={{ color: 'var(--erp-text-muted)' }}>Address</span>
            <span>{customer.address || '–'}</span>
            <span style={{ color: 'var(--erp-text-muted)' }}>Province</span>
            <span>{customer.province || '–'}</span>
            <span style={{ color: 'var(--erp-text-muted)' }}>Lead source</span>
            <span>{customer.lead_source || '–'}</span>
            <span style={{ color: 'var(--erp-text-muted)' }}>Default payment term</span>
            <span>{customer.default_payment_term_name || '–'}</span>
          </div>
        </div>
      </div>

      {/* Invoices */}
      <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden', marginTop: '16px' }}>
        <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--erp-border)', fontWeight: 700 }}>
          Invoices ({customer.invoices.length})
        </div>
        <table className="erp-table">
          <thead>
            <tr>
              <th>Invoice</th>
              <th>Date</th>
              <th>Milestone</th>
              <th>Due</th>
              <th style={{ textAlign: 'right' }}>Amount</th>
              <th style={{ textAlign: 'right' }}>Balance</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {customer.invoices.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '20px', color: 'var(--erp-text-muted)' }}>
                  No invoices yet
                </td>
              </tr>
            ) : (
              customer.invoices.map(i => (
                <tr key={i.id} style={{ cursor: 'pointer' }} onClick={() => navigate({ to: `/invoices/${i.id}` })}>
                  <td style={{ fontFamily: 'var(--erp-mono-font)', fontSize: '13px' }}>{i.invoice_number}</td>
                  <td>{fmtDate(i.issue_date)}</td>
                  <td>{i.milestone_label}</td>
                  <td>{fmtDate(i.due_date)}</td>
                  <td style={{ textAlign: 'right' }}>{fmtMoney(i.amount)}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtMoney(i.balance)}</td>
                  <td>
                    <StatusBadge status={i.status} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Quotes & Orders */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px', marginTop: '16px' }}>
        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden' }}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--erp-border)', fontWeight: 700 }}>
            Quotations ({customer.quotations.length})
          </div>
          <table className="erp-table">
            <tbody>
              {customer.quotations.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', padding: '20px', color: 'var(--erp-text-muted)' }}>
                    No quotations
                  </td>
                </tr>
              ) : (
                customer.quotations.map(q => (
                  <tr key={q.id} style={{ cursor: 'pointer' }} onClick={() => navigate({ to: `/quotations/${q.id}` })}>
                    <td style={{ fontFamily: 'var(--erp-mono-font)', fontSize: '13px' }}>
                      {q.quotation_number}
                      {q.version > 1 ? ` v${q.version}` : ''}
                    </td>
                    <td>{fmtDate(q.quote_date)}</td>
                    <td style={{ textAlign: 'right' }}>{fmtMoney(q.total)}</td>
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
            Sales Orders ({customer.sales_orders.length})
          </div>
          <table className="erp-table">
            <tbody>
              {customer.sales_orders.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', padding: '20px', color: 'var(--erp-text-muted)' }}>
                    No sales orders
                  </td>
                </tr>
              ) : (
                customer.sales_orders.map(o => (
                  <tr key={o.id} style={{ cursor: 'pointer' }} onClick={() => navigate({ to: `/orders/${o.id}` })}>
                    <td style={{ fontFamily: 'var(--erp-mono-font)', fontSize: '13px' }}>{o.order_number}</td>
                    <td>{fmtDate(o.order_date)}</td>
                    <td style={{ textAlign: 'right' }}>{fmtMoney(o.total)}</td>
                    <td>
                      <StatusBadge status={o.status} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
