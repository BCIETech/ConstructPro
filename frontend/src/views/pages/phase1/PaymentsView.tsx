import React, { useEffect, useState, useCallback } from 'react';
import { Link } from '@tanstack/react-router';
import { Search, Printer } from 'lucide-react';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { PrintDocumentModal } from '../../components/PrintDocumentModal';
import { fmtDate, fmtMoney } from '../../../models/salesPhase1';
import type { SalesPayment } from '../../../models/salesPhase1';

import { AppSelect } from '@/components/ui/app-select';
import { Input } from '@/components/ui/input';
export const PaymentsView: React.FC = () => {
  const { currentUser } = useAuth();
  const [payments, setPayments] = useState<SalesPayment[]>([]);
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [printPayment, setPrintPayment] = useState<SalesPayment | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.get<SalesPayment[]>('/payments/');
      setPayments(list);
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
      const hay = `${p.receipt_number} ${p.invoice_number} ${p.customer_name} ${p.customer_company || ''} ${p.reference}`.toLowerCase();
      if (!hay.includes(s)) return false;
    }
    return true;
  });

  return (
    <div className="erp-content" style={{ padding: '20px 24px', overflowY: 'auto', flex: 1 }}>
      <div style={{ marginBottom: '16px' }}>
        <h1 style={{ fontSize: '21px', fontWeight: 700 }}>Payments &amp; Receipts</h1>
        <p style={{ color: 'var(--erp-text-muted)', marginTop: '4px' }}>
          Every payment is linked to an invoice and updates the customer payment rating.
        </p>
      </div>

      <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden' }}>
        <div style={{ display: 'flex', gap: '10px', padding: '12px', borderBottom: '1px solid var(--erp-border)', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: 1, minWidth: '200px', maxWidth: '360px' }}>
            <Search size={15} style={{ position: 'absolute', left: '10px', top: '10px', color: 'var(--erp-text-light)' }} />
            <Input
              className="erp-input"
              style={{ paddingLeft: '32px' }}
              placeholder="Search receipt or invoice..."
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
                <th>Invoice</th>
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
                        {p.invoice_number}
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
