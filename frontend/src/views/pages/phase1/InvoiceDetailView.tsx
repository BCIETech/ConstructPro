import React, { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { ArrowLeft, Printer, Bell, CreditCard, Copy } from 'lucide-react';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { StatusBadge } from '../../components/StatusBadge';
import { PaymentRatingBadge } from '../../components/PaymentRatingBadge';
import { PrintDocumentModal, type PrintDocPayload } from '../../components/PrintDocumentModal';
import { Modal } from '../../components/Modal';
import { ReasonModal } from '../../components/ReasonModal';
import { fmtDate, fmtMoney, todayYmd } from '../../../models/salesPhase1';
import type { SalesInvoice } from '../../../models/salesPhase1';
import type { CompanyProfile } from '../../../models/types';

import { AppSelect } from '@/components/ui/app-select';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
export const InvoiceDetailView: React.FC = () => {
  const { invoiceId } = useParams({ strict: false }) as { invoiceId: string };
  const navigate = useNavigate();
  const { can, refreshNavCounts } = useAuth();

  const [inv, setInv] = useState<SalesInvoice | null>(null);
  const [company, setCompany] = useState<CompanyProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [printDoc, setPrintDoc] = useState<PrintDocPayload | null>(null);

  // Payment modal
  const [payOpen, setPayOpen] = useState(false);
  const [payAmount, setPayAmount] = useState<string>('');
  const [payDate, setPayDate] = useState(todayYmd());
  const [payMethod, setPayMethod] = useState('ABA Bank');
  const [payRef, setPayRef] = useState('');
  const [busy, setBusy] = useState(false);
  const [voidOpen, setVoidOpen] = useState(false);
  const [reversing, setReversing] = useState<number | null>(null);

  // Reminder modal
  const [remindOpen, setRemindOpen] = useState(false);
  const [remindText, setRemindText] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [i, c] = await Promise.all([
        api.get<SalesInvoice>(`/invoices/${invoiceId}`),
        api.get<CompanyProfile>('/settings/company-profile').catch(() => null),
      ]);
      setInv(i);
      setCompany(c);
    } catch (e: any) {
      setError(e.message || 'Invoice not found.');
    } finally {
      setLoading(false);
    }
  }, [invoiceId]);

  useEffect(() => {
    load();
  }, [load]);

  const openPayModal = () => {
    if (!inv) return;
    setPayAmount(String(inv.balance));
    setPayDate(todayYmd());
    setPayMethod('ABA Bank');
    setPayRef('');
    setError(null);
    setPayOpen(true);
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inv) return;
    const amt = Number(payAmount);
    if (!(amt > 0)) {
      setError('Amount must be greater than 0.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<{ receipt_number: string }>(`/invoices/${inv.id}/payments`, {
        amount: amt,
        payment_date: payDate,
        method: payMethod,
        reference: payRef,
      });
      setPayOpen(false);
      setNotice(`Receipt ${res.receipt_number} saved.`);
      await refreshNavCounts();
      await load();
    } catch (err: any) {
      setError(err.message || 'Unable to record payment.');
    } finally {
      setBusy(false);
    }
  };

  const openReminder = () => {
    if (!inv) return;
    const bank = company
      ? `${company.bank_name} – ${company.account_name} – ${company.account_number}`
      : 'ABA Bank';
    const late = inv.days_overdue;
    const msg =
      `ជម្រាបសួរ ${inv.customer_name},\n` +
      `សូមរំលឹកអំពីវិក្កយបត្រ ${inv.invoice_number} ចំនួន ${fmtMoney(inv.balance)} ${
        late > 0 ? `ដែលហួសកាលកំណត់ ${late} ថ្ងៃ` : `ដែលត្រូវបង់នៅថ្ងៃ ${fmtDate(inv.due_date)}`
      }។\n\n` +
      `Dear ${inv.customer_company || inv.customer_name},\n` +
      `This is a friendly reminder that invoice ${inv.invoice_number} (${inv.milestone_label}) with a balance of ${fmtMoney(inv.balance)} ${
        late > 0 ? `is ${late} days overdue` : `is due on ${fmtDate(inv.due_date)}`
      }.\n` +
      `Payment: ${bank}\nThank you – ${company?.company_name_en || 'WATTANA GLASS & ALUMINIUM'}`;
    setRemindText(msg);
    setRemindOpen(true);
  };

  const handleCopyReminder = async () => {
    if (!inv) return;
    try {
      await navigator.clipboard.writeText(remindText);
    } catch {
      // ignore clipboard fallback
    }
    try {
      await api.post(`/invoices/${inv.id}/remind`, {});
    } catch {
      // ignore
    }
    setRemindOpen(false);
    setNotice('Reminder message copied – paste into Telegram or SMS.');
  };

  if (loading) {
    return <div className="erp-content" style={{ padding: '24px', color: 'var(--erp-text-muted)' }}>Loading invoice...</div>;
  }
  if (!inv) {
    return <div className="erp-content" style={{ padding: '24px', color: 'var(--erp-text-error)' }}>{error || 'Invoice not found.'}</div>;
  }

  return (
    <div className="erp-content" style={{ padding: '20px 24px', overflowY: 'auto', flex: 1 }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <h1 style={{ fontSize: '21px', fontWeight: 700 }}>Invoice {inv.invoice_number}</h1>
            <StatusBadge status={inv.status} />
          </div>
          <p style={{ color: 'var(--erp-text-muted)', marginTop: '4px' }}>
            {inv.milestone_label} ·{' '}
            <Link to={`/orders/${inv.sales_order_id}`} style={{ color: 'var(--erp-primary)', fontWeight: 600 }}>
              {inv.sales_order_number}
            </Link>{' '}
            · {inv.customer_company || inv.customer_name}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" className="erp-btn" onClick={() => navigate({ to: '/invoices' })}>
            <ArrowLeft size={14} /> Invoices
          </button>
          <button type="button" className="erp-btn" onClick={() => setPrintDoc({ kind: 'invoice', data: inv })}>
            <Printer size={14} /> Print invoice
          </button>
          {can('void_invoice') && !inv.voided && inv.payments.length === 0 && (
            <button type="button" className="erp-btn erp-btn-danger" onClick={() => setVoidOpen(true)}>Void invoice</button>
          )}
          {inv.status !== 'Paid' && inv.status !== 'Void' && can('send_reminder') && (
            <button type="button" className="erp-btn" onClick={openReminder}>
              <Bell size={14} /> Payment reminder
            </button>
          )}
          {inv.status !== 'Paid' && inv.status !== 'Void' && can('record_payment') && (
            <button type="button" className="erp-btn erp-btn-primary" onClick={openPayModal}>
              <CreditCard size={14} /> Record Payment
            </button>
          )}
        </div>
      </div>

      {inv.voided && <div style={{ marginBottom: '12px', color: 'var(--erp-text-error)', fontWeight: 600 }}>Void: {inv.void_reason}</div>}
      <ReasonModal isOpen={voidOpen} title={`Void ${inv.invoice_number}`} hint="The invoice stays on record but no longer counts as money owed." confirmText="Void invoice" danger
        onClose={() => setVoidOpen(false)} onSubmit={async reason => { await api.post(`/invoices/${inv.id}/void`, { reason }); await load(); }} />
      <ReasonModal isOpen={reversing !== null} title="Reverse payment" hint="Use this when a payment was recorded by mistake. The receipt and your reason stay in the activity log." confirmText="Reverse payment" danger
        onClose={() => setReversing(null)} onSubmit={async reason => { await api.post(`/payments/${reversing}/reverse`, { reason }); await load(); }} />
      {error && <div style={{ marginBottom: '12px', color: 'var(--erp-text-error)', fontWeight: 600 }}>{error}</div>}
      {notice && <div style={{ marginBottom: '12px', color: '#16a34a', fontWeight: 600 }}>{notice}</div>}

      {/* 4 KPI cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '14px' }}>
        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
          <div style={{ fontSize: '13px', color: 'var(--erp-text-muted)' }}>Invoice amount</div>
          <div style={{ fontSize: '22px', fontWeight: 700, marginTop: '6px' }}>{fmtMoney(inv.amount)}</div>
        </div>
        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
          <div style={{ fontSize: '13px', color: 'var(--erp-text-muted)' }}>Paid</div>
          <div style={{ fontSize: '22px', fontWeight: 700, marginTop: '6px', color: '#16a34a' }}>{fmtMoney(inv.paid_amount)}</div>
        </div>
        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
          <div style={{ fontSize: '13px', color: 'var(--erp-text-muted)' }}>Balance due</div>
          <div style={{ fontSize: '22px', fontWeight: 700, marginTop: '6px', color: inv.status === 'Overdue' ? '#dc2626' : undefined }}>
            {fmtMoney(inv.balance)}
          </div>
        </div>
        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
          <div style={{ fontSize: '13px', color: 'var(--erp-text-muted)' }}>Due date</div>
          <div style={{ fontSize: '19px', fontWeight: 700, marginTop: '6px' }}>{fmtDate(inv.due_date)}</div>
          <div style={{ fontSize: '12px', marginTop: '4px', color: inv.days_overdue > 0 ? '#dc2626' : 'var(--erp-text-muted)' }}>
            {inv.status === 'Paid' ? 'Settled' : inv.days_overdue > 0 ? `${inv.days_overdue} days overdue` : 'Open'}
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px', marginTop: '16px' }}>
        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
          <div style={{ fontWeight: 700, marginBottom: '12px' }}>Details</div>
          <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: '8px', fontSize: '13.5px' }}>
            <span style={{ color: 'var(--erp-text-muted)' }}>Customer</span>
            <span>
              <b>{inv.customer_name}</b>
              {inv.customer_company && <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)' }}>{inv.customer_company}</div>}
            </span>
            <span style={{ color: 'var(--erp-text-muted)' }}>Payment rating</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <PaymentRatingBadge rating={inv.customer_rating} /> {inv.customer_rating_label}
            </span>
            <span style={{ color: 'var(--erp-text-muted)' }}>Issue date</span>
            <span>{fmtDate(inv.issue_date)}</span>
            <span style={{ color: 'var(--erp-text-muted)' }}>Payment term</span>
            <span>{inv.payment_term_name || '–'}</span>
            <span style={{ color: 'var(--erp-text-muted)' }}>Milestone</span>
            <span>{inv.milestone_label}</span>
            <span style={{ color: 'var(--erp-text-muted)' }}>Delivery note</span>
            <span>
              {inv.delivery_note_id ? (
                <Link to={`/deliveries/${inv.delivery_note_id}`} style={{ color: 'var(--erp-primary)' }}>
                  {inv.delivery_note_number}
                </Link>
              ) : (
                '–'
              )}
            </span>
            <span style={{ color: 'var(--erp-text-muted)' }}>Order total</span>
            <span>{fmtMoney(inv.order_total)}</span>
          </div>
        </div>

        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden' }}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--erp-border)', fontWeight: 700 }}>
            Payment history ({inv.payments.length})
          </div>
          <table className="erp-table">
            <thead>
              <tr>
                <th>Receipt</th>
                <th>Date</th>
                <th>Method</th>
                <th>Reference</th>
                <th style={{ textAlign: 'right' }}>Amount</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {inv.payments.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '20px', color: 'var(--erp-text-muted)' }}>
                    No payment yet
                  </td>
                </tr>
              ) : (
                inv.payments.map(p => (
                  <tr key={p.id}>
                    <td style={{ fontFamily: 'var(--erp-mono-font)', fontSize: '12.5px' }}>{p.receipt_number}</td>
                    <td>{fmtDate(p.payment_date)}</td>
                    <td>{p.method}</td>
                    <td style={{ fontFamily: 'var(--erp-mono-font)', fontSize: '12px' }}>{p.reference || '–'}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtMoney(p.amount)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="erp-btn"
                        style={{ padding: '4px 8px' }}
                        onClick={() => setPrintDoc({ kind: 'receipt', data: p })}
                        title="Print receipt"
                      >
                        <Printer size={13} />
                      </button>
                      {can('reverse_payment') && (
                        <button type="button" className="erp-btn erp-btn-danger" style={{ padding: '4px 8px', marginLeft: 6 }} onClick={() => setReversing(p.id)} title="Reverse this payment">
                          Reverse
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

      {/* Record Payment Modal */}
      <Modal isOpen={payOpen} onClose={() => setPayOpen(false)} title={`Record payment – ${inv.invoice_number}`} maxWidth="520px">
        <form onSubmit={handleRecordPayment} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ padding: '10px 12px', borderRadius: '8px', backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', color: '#1e40af', fontSize: '13px' }}>
            Balance due: <b>{fmtMoney(inv.balance)}</b> · Due {fmtDate(inv.due_date)}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Amount ($) *</label>
              <Input
                className="erp-input"
                type="number"
                step="0.01"
                min="0.01"
                max={inv.balance}
                value={payAmount}
                onChange={e => setPayAmount(e.target.value)}
                required
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Payment date</label>
              <Input className="erp-input" type="date" value={payDate} onChange={e => setPayDate(e.target.value)} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Method</label>
              <AppSelect className="erp-input" value={payMethod} onChange={e => setPayMethod(e.target.value)}>
                <option>ABA Bank</option>
                <option>ACLEDA Bank</option>
                <option>Cash</option>
                <option>Wing</option>
                <option>Cheque</option>
              </AppSelect>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Reference / transaction no.</label>
              <Input className="erp-input" value={payRef} onChange={e => setPayRef(e.target.value)} />
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
            <button type="button" className="erp-btn" onClick={() => setPayOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="erp-btn erp-btn-primary" disabled={busy}>
              {busy ? 'Saving...' : 'Save Payment'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Reminder Modal */}
      <Modal isOpen={remindOpen} onClose={() => setRemindOpen(false)} title="Payment reminder (Telegram / SMS / Email)" maxWidth="540px">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <Textarea
            className="erp-input"
            rows={10}
            style={{ width: '100%', resize: 'vertical' }}
            value={remindText}
            onChange={e => setRemindText(e.target.value)}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button type="button" className="erp-btn" onClick={() => setRemindOpen(false)}>
              Cancel
            </button>
            <button type="button" className="erp-btn erp-btn-primary" onClick={handleCopyReminder}>
              <Copy size={14} /> Copy message
            </button>
          </div>
        </div>
      </Modal>

      <PrintDocumentModal doc={printDoc} onClose={() => setPrintDoc(null)} />
    </div>
  );
};
