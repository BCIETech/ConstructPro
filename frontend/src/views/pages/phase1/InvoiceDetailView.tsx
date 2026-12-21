import React, { useEffect, useState, useCallback } from 'react';
import { Link, useParams } from '@tanstack/react-router';
import { Printer, Bell, CreditCard } from 'lucide-react';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { StatusBadge } from '../../components/StatusBadge';
import { PaymentRatingBadge } from '../../components/PaymentRatingBadge';
import { PrintDocumentModal, type PrintDocPayload } from '../../components/PrintDocumentModal';
import { FormDialog, FormField } from '../../components/FormDialog';
import { ReasonModal } from '../../components/ReasonModal';
import { fmtDate, fmtMoney, todayYmd } from '../../../models/salesPhase1';
import type { SalesInvoice } from '../../../models/salesPhase1';
import type { CompanyProfile } from '../../../models/types';

import { AppSelect } from '@/components/ui/app-select';
import { Input } from '@/components/ui/input';
import { DatePicker } from '@/components/ui/date-picker';
import { Textarea } from '@/components/ui/textarea';
export const InvoiceDetailView: React.FC = () => {
  const { invoiceId } = useParams({ strict: false }) as { invoiceId: string };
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
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" className="erp-btn" onClick={() => setPrintDoc({ kind: 'invoice', data: inv })}>
            <Printer size={14} /> Print invoice
          </button>
          {can('void_invoice') && !inv.voided && inv.payments.length === 0 && (
            <button type="button" className="erp-btn" style={{ backgroundColor: '#dc2626', borderColor: '#dc2626', color: '#ffffff' }} onClick={() => setVoidOpen(true)}>Void invoice</button>
          )}
          {inv.status !== 'Paid' && inv.status !== 'Void' && can('send_reminder') && (
            <button type="button" className="erp-btn" onClick={openReminder}>
              <Bell size={14} /> Payment reminder
            </button>
          )}
          {inv.status !== 'Paid' && inv.status !== 'Void' && can('record_payment') && (
            <button type="button" className="erp-btn" style={{ backgroundColor: '#16a34a', borderColor: '#16a34a', color: '#ffffff' }} onClick={openPayModal}>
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

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(280px, 1fr)', gap: '16px' }}>
        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden', alignSelf: 'start' }}>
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
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button type="button" className="erp-btn" style={{ padding: '4px 8px' }} onClick={() => setPrintDoc({ kind: 'receipt', data: p })} title="Print receipt">
                        <Printer size={13} />
                      </button>
                      {can('reverse_payment') && (
                        <button type="button" className="erp-btn" style={{ padding: '4px 8px', marginLeft: 6, backgroundColor: '#dc2626', borderColor: '#dc2626', color: '#ffffff' }} onClick={() => setReversing(p.id)} title="Reverse this payment">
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

        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
            <div style={{ fontWeight: 700, marginBottom: '8px' }}>
              Customer <PaymentRatingBadge rating={inv.customer_rating} />
            </div>
            <div style={{ fontWeight: 700 }}>{inv.customer_name}</div>
            {inv.customer_company && <div style={{ fontSize: '12.5px', color: 'var(--erp-text-muted)' }}>{inv.customer_company}</div>}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px 16px', marginTop: '12px', fontSize: '13px' }}>
              {([
                ['Sales order', <Link key="so" to={`/orders/${inv.sales_order_id}`} style={{ color: 'var(--erp-primary)', fontWeight: 600 }}>{inv.sales_order_number}</Link>],
                ['Milestone', inv.milestone_label],
                ['Issue date', fmtDate(inv.issue_date)],
                ['Due date', fmtDate(inv.due_date)],
                ['Payment term', inv.payment_term_name],
                ['Payment rating', inv.customer_rating_label],
                ['Delivery note', inv.delivery_note_id ? <Link key="dn" to={`/deliveries/${inv.delivery_note_id}`} style={{ color: 'var(--erp-primary)' }}>{inv.delivery_note_number}</Link> : null],
                ['Order total', fmtMoney(inv.order_total)],
              ] as [string, React.ReactNode][]).map(([label, value]) => (
                <div key={label} style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)' }}>{label}</div>
                  <div style={{ overflowWrap: 'anywhere' }}>{value || '–'}</div>
                </div>
              ))}
            </div>
          </div>

          <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
            <div style={{ fontWeight: 700, marginBottom: '10px' }}>Amounts</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Invoice amount</span>
                <b>{fmtMoney(inv.amount)}</b>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Paid</span>
                <b style={{ color: '#16a34a' }}>{fmtMoney(inv.paid_amount)}</b>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--erp-border)', paddingTop: '10px', fontWeight: 800, fontSize: '17px' }}>
                <span>Balance due</span>
                <span style={{ color: inv.status === 'Overdue' ? '#dc2626' : undefined }}>{fmtMoney(inv.balance)}</span>
              </div>
              <div style={{ fontSize: '12.5px', textAlign: 'right', color: inv.days_overdue > 0 ? '#dc2626' : 'var(--erp-text-muted)' }}>
                {inv.status === 'Paid' ? 'Settled' : inv.days_overdue > 0 ? `${inv.days_overdue} days overdue` : 'Open'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {payOpen && (
        <FormDialog
          isOpen
          onClose={() => setPayOpen(false)}
          title={`Record payment – ${inv.invoice_number}`}
          columns={2}
          saving={busy}
          error={error}
          submitText="Save Payment"
          submitVariant="success"
          onSubmit={handleRecordPayment}
        >
          <div className="col-span-full" style={{ fontSize: '14px' }}>
            Balance due <b>{fmtMoney(inv.balance)}</b> · Due {fmtDate(inv.due_date)}
          </div>
          <FormField label="Amount ($)" required>
            <Input type="number" step="0.01" min="0.01" max={inv.balance} value={payAmount} onChange={e => setPayAmount(e.target.value)} required />
          </FormField>
          <FormField label="Payment date">
            <DatePicker value={payDate} onChange={setPayDate} />
          </FormField>
          <FormField label="Method">
            <AppSelect value={payMethod} onChange={e => setPayMethod(e.target.value)}>
              <option>ABA Bank</option>
              <option>ACLEDA Bank</option>
              <option>Cash</option>
              <option>Wing</option>
              <option>Cheque</option>
            </AppSelect>
          </FormField>
          <FormField label="Reference / transaction no.">
            <Input value={payRef} onChange={e => setPayRef(e.target.value)} />
          </FormField>
        </FormDialog>
      )}

      {remindOpen && (
        <FormDialog
          isOpen
          onClose={() => setRemindOpen(false)}
          title="Payment reminder (Telegram / SMS / Email)"
          columns={1}
          maxWidth="560px"
          submitText="Copy message"
          submitVariant="success"
          onSubmit={e => {
            e.preventDefault();
            handleCopyReminder();
          }}
        >
          <FormField label="Message" full>
            <Textarea rows={10} className="resize-y" value={remindText} onChange={e => setRemindText(e.target.value)} />
          </FormField>
        </FormDialog>
      )}

      <PrintDocumentModal doc={printDoc} onClose={() => setPrintDoc(null)} />
    </div>
  );
};
