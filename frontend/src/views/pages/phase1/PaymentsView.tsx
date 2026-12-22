import React, { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { Search, Printer, Download, CreditCard } from 'lucide-react';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { StatusBadge } from '../../components/StatusBadge';
import { PrintDocumentModal } from '../../components/PrintDocumentModal';
import { fmtDate, fmtMoney } from '../../../models/salesPhase1';
import type { SalesInvoice, SalesPayment } from '../../../models/salesPhase1';

import { AppSelect } from '@/components/ui/app-select';
import { Input } from '@/components/ui/input';
export const PaymentsView: React.FC = () => {
  const { currentUser, can } = useAuth();
  const navigate = useNavigate();
  const [dues, setDues] = useState<SalesInvoice[]>([]);
  const [payments, setPayments] = useState<SalesPayment[]>([]);
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [printPayment, setPrintPayment] = useState<SalesPayment | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [list, amounts] = await Promise.all([api.get<SalesPayment[]>('/payments/'), api.get<SalesInvoice[]>('/invoices/')]);
      setPayments(list);
      setDues(amounts.filter(i => i.balance > 0).sort((a, b) => a.id - b.id));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, currentUser?.username]);

  const filtered = payments.filter(p => {
    if (methodFilter && p.method !== methodFilter) return false;
    if (search.trim()) {
      const s = search.trim().toLowerCase();
      const hay = `${p.receipt_number} ${p.sales_order_number} ${p.customer_name} ${p.customer_company || ''} ${p.reference}`.toLowerCase();
      if (!hay.includes(s)) return false;
    }
    return true;
  });

  return (
    <div className="erp-content" style={{ display: 'block', padding: '20px 24px 36px', overflowY: 'auto', flex: 1 }}>
      <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden', marginBottom: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap', padding: '12px', borderBottom: '1px solid var(--erp-border)' }}>
          <span style={{ fontWeight: 700 }}>Still to collect ({dues.length}) · <span style={{ fontWeight: 400 }}>{fmtMoney(dues.reduce((s, i) => s + i.balance, 0))}</span></span>
          {can('export_invoices') && (
            <button type="button" className="erp-btn" onClick={() => window.open('/api/v1/invoices/export-csv', '_blank')}>
              <Download size={14} /> Export to Excel
            </button>
          )}
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="erp-table">
            <thead>
              <tr>
                <th>Order</th>
                <th>Customer</th>
                <th>Stage</th>
                <th style={{ textAlign: 'right' }}>Balance</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {dues.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '20px', color: 'var(--erp-text-muted)' }}>
                    {loading ? 'Loading...' : 'Nothing left to collect'}
                  </td>
                </tr>
              ) : (
                dues.map(i => (
                  <tr key={i.id} style={{ cursor: 'pointer' }} onClick={() => navigate({ to: `/invoices/${i.id}` })}>
                    <td style={{ fontFamily: 'var(--erp-mono-font)', fontSize: '13px' }}>{i.sales_order_number}</td>
                    <td>{i.customer_company || i.customer_name}</td>
                    <td style={{ fontSize: '13px' }}>{i.milestone_label}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtMoney(i.balance)}</td>
                    <td><StatusBadge status={i.status} /></td>
                    <td style={{ textAlign: 'right' }}>
                      {can('record_payment') && (
                        <button type="button" className="erp-btn" style={{ padding: '4px 8px', fontSize: '12px' }} onClick={e => { e.stopPropagation(); navigate({ to: `/invoices/${i.id}`, search: { pay: true } as any }); }}>
                          <CreditCard size={13} /> Receive payment
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden' }}>
        <div style={{ padding: '12px 12px 0', fontWeight: 700 }}>Receipt history</div>
        <div style={{ display: 'flex', gap: '10px', padding: '12px', borderBottom: '1px solid var(--erp-border)', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: 1, minWidth: '200px', maxWidth: '360px' }}>
            <Search size={15} style={{ position: 'absolute', left: '10px', top: '10px', color: 'var(--erp-text-light)' }} />
            <Input
              className="erp-input"
              style={{ paddingLeft: '32px' }}
              placeholder="Search receipt or order..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          <AppSelect
            className="erp-input"
            style={{ maxWidth: '200px' }}
            value={methodFilter}
            onChange={e => setMethodFilter(e.target.value)}
          >
            <option value="">All methods</option>
            {['Cash', 'ABA Bank', 'ACLEDA Bank', 'Wing', 'Cheque'].map(m => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </AppSelect>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="erp-table">
            <thead>
              <tr>
                <th>Receipt</th>
                <th>Date</th>
                <th>Customer</th>
                <th>Order</th>
                <th>Method</th>
                <th>Reference</th>
                <th style={{ textAlign: 'right' }}>Amount</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '28px', color: 'var(--erp-text-muted)' }}>
                    Loading payments...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '28px', color: 'var(--erp-text-muted)' }}>
                    No payments recorded yet
                  </td>
                </tr>
              ) : (
                filtered.map(p => (
                  <tr key={p.id}>
                    <td style={{ fontFamily: 'var(--erp-mono-font)', fontSize: '13px' }}>{p.receipt_number}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(p.payment_date)}</td>
                    <td>{p.customer_company || p.customer_name}</td>
                    <td>
                      <Link to={`/invoices/${p.invoice_id}`} style={{ color: 'var(--erp-primary)', fontFamily: 'var(--erp-mono-font)', fontWeight: 600 }}>
                        {p.sales_order_number}
                      </Link>
                    </td>
                    <td>{p.method}</td>
                    <td style={{ fontFamily: 'var(--erp-mono-font)', fontSize: '12px' }}>{p.reference || '–'}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700, color: '#16a34a' }}>{fmtMoney(p.amount)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="erp-btn"
                        style={{ padding: '4px 8px', fontSize: '12px' }}
                        onClick={() => setPrintPayment(p)}
                      >
                        <Printer size={13} /> Receipt
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <PrintDocumentModal
        doc={printPayment ? { kind: 'receipt', data: printPayment } : null}
        onClose={() => setPrintPayment(null)}
      />
    </div>
  );
};
