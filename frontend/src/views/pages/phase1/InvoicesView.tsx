import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Search, Download } from 'lucide-react';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { StatusBadge } from '../../components/StatusBadge';
import { PaymentRatingBadge } from '../../components/PaymentRatingBadge';
import { fmtDate, fmtMoney } from '../../../models/salesPhase1';
import type { SalesInvoice } from '../../../models/salesPhase1';

import { AppSelect } from '@/components/ui/app-select';
import { Input } from '@/components/ui/input';
export const InvoicesView: React.FC = () => {
  const { role, currentUser, can } = useAuth();
  const navigate = useNavigate();
  const [invoices, setInvoices] = useState<SalesInvoice[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.get<SalesInvoice[]>('/invoices/');
      setInvoices(list);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, currentUser?.username]);

  const filtered = invoices.filter(i => {
    if (statusFilter && i.status !== statusFilter) return false;
    if (search.trim()) {
      const s = search.trim().toLowerCase();
      const hay = `${i.invoice_number} ${i.sales_order_number} ${i.customer_name} ${i.customer_company || ''}`.toLowerCase();
      if (!hay.includes(s)) return false;
    }
    return true;
  });

  const totalAmt = filtered.reduce((s, i) => s + i.amount, 0);
  const totalBal = filtered.reduce((s, i) => s + i.balance, 0);

  const handleExport = () => {
    const base = '/api/v1';
    window.open(`${base}/invoices/export-csv`, '_blank');
  };

  return (
    <div className="erp-content" style={{ padding: '20px 24px', overflowY: 'auto', flex: 1 }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
        <div>
          <h1 style={{ fontSize: '21px', fontWeight: 700 }}>{role === 'Sales' ? 'My Customers Invoices' : 'Invoices'}</h1>
          <p style={{ color: 'var(--erp-text-muted)', marginTop: '4px' }}>
            Tracked from issue to payment, with due date and days overdue.
          </p>
        </div>
        {can('export_invoices') && (
          <button type="button" className="erp-btn" onClick={handleExport}>
            <Download size={14} /> Export to Excel
          </button>
        )}
      </div>

      <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden' }}>
        <div style={{ display: 'flex', gap: '10px', padding: '12px', borderBottom: '1px solid var(--erp-border)', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: 1, minWidth: '200px', maxWidth: '360px' }}>
            <Search size={15} style={{ position: 'absolute', left: '10px', top: '10px', color: 'var(--erp-text-light)' }} />
            <Input
              className="erp-input"
              style={{ paddingLeft: '32px' }}
              placeholder="Search invoice..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          <AppSelect
            className="erp-input"
            style={{ maxWidth: '200px' }}
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
          >
            <option value="">All statuses</option>
            {['Unpaid', 'Partially Paid', 'Overdue', 'Paid'].map(s => (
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
                <th>Invoice</th>
                <th>Date</th>
                <th>Customer</th>
                <th>Sales order</th>
                <th>Milestone</th>
                <th>Due date</th>
                <th style={{ textAlign: 'right' }}>Amount</th>
                <th style={{ textAlign: 'right' }}>Balance</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '28px', color: 'var(--erp-text-muted)' }}>
                    Loading invoices...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '28px', color: 'var(--erp-text-muted)' }}>
                    No invoices found
                  </td>
                </tr>
              ) : (
                <>
                  {filtered.map(i => (
                    <tr key={i.id} style={{ cursor: 'pointer' }} onClick={() => navigate({ to: `/invoices/${i.id}` })}>
                      <td style={{ fontFamily: 'var(--erp-mono-font)', fontSize: '13px', whiteSpace: 'nowrap' }}>{i.invoice_number}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(i.issue_date)}</td>
                      <td>
                        {i.customer_company || i.customer_name} <PaymentRatingBadge rating={i.customer_rating} />
                      </td>
                      <td style={{ fontFamily: 'var(--erp-mono-font)', fontSize: '12.5px' }}>{i.sales_order_number}</td>
                      <td style={{ fontSize: '13px' }}>{i.milestone_label}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <div>{fmtDate(i.due_date)}</div>
                        {i.days_overdue > 0 && <div style={{ fontSize: '12px', color: '#dc2626' }}>{i.days_overdue} days overdue</div>}
                      </td>
                      <td style={{ textAlign: 'right' }}>{fmtMoney(i.amount)}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtMoney(i.balance)}</td>
                      <td>
                        <StatusBadge status={i.status} />
                      </td>
                    </tr>
                  ))}
                  <tr style={{ backgroundColor: '#f8fafc', fontWeight: 700 }}>
                    <td colSpan={6} style={{ textAlign: 'right' }}>
                      Total
                    </td>
                    <td style={{ textAlign: 'right' }}>{fmtMoney(totalAmt)}</td>
                    <td style={{ textAlign: 'right' }}>{fmtMoney(totalBal)}</td>
                    <td />
                  </tr>
                </>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
