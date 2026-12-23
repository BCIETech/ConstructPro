import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Search } from 'lucide-react';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { StatusBadge } from '../../components/StatusBadge';
import { fmtDate, fmtMoney } from '../../../models/salesPhase1';
import type { SalesOrder, SalesQuotation } from '../../../models/salesPhase1';

import { AppSelect } from '@/components/ui/app-select';
import { Input } from '@/components/ui/input';
export const SalesOrdersView: React.FC = () => {
  const { currentUser } = useAuth();
  const navigate = useNavigate();
  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [wonQuotes, setWonQuotes] = useState<SalesQuotation[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.get<SalesOrder[]>('/sales-orders/');
      setOrders(list);
      // Won quotations not yet turned into an order are waiting for the deposit
      const quotes = await api.get<SalesQuotation[]>('/sales-quotations/').catch(() => [] as SalesQuotation[]);
      setWonQuotes(quotes.filter(q => q.status === 'Approved'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, currentUser?.username]);

  const filtered = orders.filter(o => {
    if (statusFilter && o.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const hay = `${o.order_number} ${o.quotation_number || ''} ${o.customer_name} ${o.customer_company || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const readyQuotes = wonQuotes.filter(q => {
    if (statusFilter && statusFilter !== 'Ready to Deposit') return false;
    const s = search.trim().toLowerCase();
    return !s || `${q.quotation_number} ${q.customer_name} ${q.customer_company || ''}`.toLowerCase().includes(s);
  });
  const showOrders = !statusFilter || statusFilter !== 'Ready to Deposit';

  return (
    <div className="erp-content" style={{ display: 'block', padding: '20px 24px 36px', overflowY: 'auto', flex: 1 }}>
      <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden' }}>
        <div style={{ display: 'flex', gap: '10px', padding: '12px', borderBottom: '1px solid var(--erp-border)', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: 1, minWidth: '200px', maxWidth: '360px' }}>
            <Search size={15} style={{ position: 'absolute', left: '10px', top: '10px', color: 'var(--erp-text-light)' }} />
            <Input
              className="erp-input"
              style={{ paddingLeft: '32px' }}
              placeholder="Search order..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          <AppSelect
            className="erp-input"
            style={{ maxWidth: '220px' }}
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
          >
            <option value="">All statuses</option>
            {[
              'Ready to Deposit',
              'Waiting Deposit',
              'Ready to Produce',
              'In Production',
              'Ready for Delivery',
              'Out for Delivery',
              'Partially Delivered',
              'Delivered',
              'Closed',
            ].map(s => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </AppSelect>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="erp-table">
            <thead>
              <tr>
                <th>Order</th>
                <th>Date</th>
                <th>Customer</th>
                <th>Quotation</th>
                <th style={{ minWidth: '150px' }}>Progress</th>
                <th style={{ textAlign: 'right' }}>Total</th>
                <th style={{ textAlign: 'right' }}>Paid</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '28px', color: 'var(--erp-text-muted)' }}>
                    Loading orders...
                  </td>
                </tr>
              ) : filtered.length === 0 && readyQuotes.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '28px', color: 'var(--erp-text-muted)' }}>
                    No orders found
                  </td>
                </tr>
              ) : (
                <>
                {readyQuotes.map(q => (
                  <tr key={`q-${q.id}`} style={{ cursor: 'pointer' }} onClick={() => navigate({ to: `/quotations/${q.id}` })}>
                    <td style={{ color: 'var(--erp-text-muted)' }}>–</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(q.quote_date)}</td>
                    <td>
                      <div style={{ fontWeight: 700 }}>{q.customer_name}</div>
                      {q.customer_company && q.customer_company !== q.customer_name && (
                        <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)' }}>{q.customer_company}</div>
                      )}
                    </td>
                    <td style={{ fontFamily: 'var(--erp-mono-font)', fontSize: '12.5px', whiteSpace: 'nowrap' }}>
                      {q.quotation_number}
                      <StatusBadge status="Won" style={{ marginLeft: '8px' }} />
                    </td>
                    <td />
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtMoney(q.grand_total || 0)}</td>
                    <td style={{ textAlign: 'right' }}>{fmtMoney(0)}</td>
                    <td><StatusBadge status="Ready to Deposit" /></td>
                  </tr>
                ))}
                {showOrders && filtered.map(o => {
                  const total = o.grand_total || 0;
                  const paid = o.paid_amount || 0;
                  const unpaidDue = (o.payment_gate?.pending ?? []).reduce((t, p) => t + (p.balance || 0), 0);
                  const paidPct = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0;
                  return (
                    <tr key={o.id} style={{ cursor: 'pointer' }} onClick={() => navigate({ to: `/orders/${o.id}` })}>
                      <td style={{ fontFamily: 'var(--erp-mono-font)', fontSize: '13px', whiteSpace: 'nowrap' }}>{o.order_number}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(o.order_date)}</td>
                      <td>
                        <div style={{ fontWeight: 700 }}>{o.customer_name}</div>
                        {o.customer_company && o.customer_company !== o.customer_name && (
                          <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)' }}>{o.customer_company}</div>
                        )}
                      </td>
                      <td style={{ fontFamily: 'var(--erp-mono-font)', fontSize: '12.5px', whiteSpace: 'nowrap' }}>
                        {o.quotation_number || '–'}
                        {o.quotation_number && <StatusBadge status="Won" style={{ marginLeft: '8px' }} />}
                      </td>
                      <td>
                        <div style={{ height: '7px', borderRadius: '6px', backgroundColor: '#eef2f7', overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${paidPct}%`, backgroundColor: paidPct >= 100 ? '#16a34a' : '#f59e0b' }} />
                        </div>
                        <div style={{ fontSize: '11.5px', color: 'var(--erp-text-muted)', marginTop: '2px' }}>
                          {paidPct}% paid · {o.delivery_pct}% delivered
                        </div>
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtMoney(total)}</td>
                      <td style={{ textAlign: 'right', color: paid >= total - 0.05 && total > 0 ? '#16a34a' : undefined }}>
                        {fmtMoney(paid)}
                      </td>
                      <td>
                        <StatusBadge status={o.status} />
                        {o.status !== 'Waiting Deposit' && unpaidDue > 0 && (
                          <div style={{ fontSize: '11.5px', color: '#b45309', marginTop: '2px', whiteSpace: 'nowrap' }}>{fmtMoney(unpaidDue)} unpaid</div>
                        )}
                      </td>
                    </tr>
                  );
                })}
                </>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
