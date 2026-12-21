import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, useParams } from '@tanstack/react-router';
import { ArrowLeft, Printer, Check, Copy, Edit3, RefreshCw, XCircle, ArrowRight } from 'lucide-react';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { StatusBadge } from '../../components/StatusBadge';
import { PaymentRatingBadge } from '../../components/PaymentRatingBadge';
import { DocumentFlowStepper } from '../../components/DocumentFlowStepper';
import { PrintDocumentModal } from '../../components/PrintDocumentModal';
import { Modal } from '../../components/Modal';
import { addDaysYmd, fmtDate, fmtMoney, todayYmd } from '../../../models/salesPhase1';
import type { SalesQuotation } from '../../../models/salesPhase1';
import type { PaymentTerm } from '../../../models/types';

import { AppSelect } from '@/components/ui/app-select';
import { Input } from '@/components/ui/input';
export const QuotationDetailView: React.FC = () => {
  const { quotationId } = useParams({ strict: false }) as { quotationId: string };
  const navigate = useNavigate();
  const { can, refreshNavCounts } = useAuth();

  const [quote, setQuote] = useState<SalesQuotation | null>(null);
  const [terms, setTerms] = useState<PaymentTerm[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [printOpen, setPrintOpen] = useState(false);

  // Reject modal
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('Price too high');

  // Convert modal
  const [convertOpen, setConvertOpen] = useState(false);
  const [poNumber, setPoNumber] = useState('');
  const [reqDelivDate, setReqDelivDate] = useState(addDaysYmd(todayYmd(), 14));
  const [forceUpfront, setForceUpfront] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [q, tList] = await Promise.all([
        api.get<SalesQuotation>(`/sales-quotations/${quotationId}`),
        api.get<PaymentTerm[]>('/settings/payment-terms'),
      ]);
      setQuote(q);
      setTerms(tList);
    } catch (e: any) {
      setError(e.message || 'Quotation not found.');
    } finally {
      setLoading(false);
    }
  }, [quotationId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAction = async (endpoint: string, body?: any) => {
    setBusy(true);
    setError(null);
    try {
      await api.post(endpoint, body || {});
      await refreshNavCounts();
      await load();
    } catch (e: any) {
      setError(e.message || 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRevise = async () => {
    setBusy(true);
    try {
      await api.post(`/sales-quotations/${quotationId}/revise`, {});
      await refreshNavCounts();
      navigate({ to: `/quotations/${quotationId}/edit` });
    } catch (e: any) {
      setError(e.message || 'Unable to revise quotation.');
    } finally {
      setBusy(false);
    }
  };

  const handleConvert = async () => {
    if (!quote) return;
    setBusy(true);
    setError(null);
    try {
      const risky = quote.customer_rating === 'C' || quote.customer_rating === 'D';
      const upfrontTerm = terms.find(t => t.name_en.toLowerCase().includes('100%'));
      const res = await api.post<{ sales_order_id: number }>(`/sales-quotations/${quote.id}/convert`, {
        requested_delivery_date: reqDelivDate,
        override_payment_term_id: risky && forceUpfront && upfrontTerm ? upfrontTerm.id : null,
        customer_po_number: poNumber.trim() || null,
      });
      setConvertOpen(false);
      await refreshNavCounts();
      navigate({ to: `/orders/${res.sales_order_id}` });
    } catch (e: any) {
      setError(e.message || 'Unable to convert quotation.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <div className="erp-content" style={{ padding: '24px', color: 'var(--erp-text-muted)' }}>Loading quotation...</div>;
  }
  if (!quote) {
    return <div className="erp-content" style={{ padding: '24px', color: 'var(--erp-text-error)' }}>{error || 'Quotation not found.'}</div>;
  }

  const st = quote.status;
  const isRisky = quote.customer_rating === 'C' || quote.customer_rating === 'D';

  const flowSteps = [
    {
      title: 'Quotation',
      subtitle: quote.quotation_number,
      state: (st === 'Converted' || st === 'Approved' ? 'done' : 'cur') as 'done' | 'cur',
    },
    {
      title: 'Sales Order',
      subtitle: quote.sales_order_number || '—',
      state: (quote.sales_order_id ? 'done' : '') as 'done' | '',
      to: quote.sales_order_id ? `/orders/${quote.sales_order_id}` : undefined,
    },
    { title: 'Production', subtitle: '—', state: '' as const },
    { title: 'Delivery', subtitle: '—', state: '' as const },
    { title: 'Payment', subtitle: '—', state: '' as const },
  ];

  return (
    <div className="erp-content" style={{ padding: '20px 24px', overflowY: 'auto', flex: 1 }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <h1 style={{ fontSize: '21px', fontWeight: 700 }}>Quotation {quote.quotation_number}</h1>
            {quote.version > 1 && <span className="erp-badge erp-badge-draft">v{quote.version}</span>}
            <StatusBadge status={st} />
          </div>
          <p style={{ color: 'var(--erp-text-muted)', marginTop: '4px' }}>
            Created {fmtDate(quote.quote_date)} · valid until {fmtDate(quote.valid_until_date)} · by {quote.salesperson || '–'}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" className="erp-btn" onClick={() => navigate({ to: '/quotations' })}>
            <ArrowLeft size={14} /> Quotations
          </button>
          <button type="button" className="erp-btn" onClick={() => setPrintOpen(true)}>
            <Printer size={14} /> Print / PDF
          </button>
          {can('manage_quotes') && (
            <>
              <button
                type="button"
                className="erp-btn"
                onClick={() => navigate({ to: '/quotations/new', search: { duplicateFrom: String(quote.id) } as any })}
              >
                <Copy size={14} /> Duplicate
              </button>
              {st === 'Draft' && (
                <>
                  <button type="button" className="erp-btn" onClick={() => navigate({ to: `/quotations/${quote.id}/edit` })}>
                    <Edit3 size={14} /> Edit
                  </button>
                  <button type="button" className="erp-btn erp-btn-primary" disabled={busy} onClick={() => handleAction(`/sales-quotations/${quote.id}/send`)}>
                    Mark as Sent
                  </button>
                </>
              )}
              {st === 'Sent' && (
                <>
                  <button type="button" className="erp-btn" disabled={busy} onClick={handleRevise}>
                    <RefreshCw size={14} /> Revise (new version)
                  </button>
                  <button type="button" className="erp-btn" style={{ color: '#dc2626' }} disabled={busy} onClick={() => setRejectOpen(true)}>
                    <XCircle size={14} /> Reject
                  </button>
                  <button
                    type="button"
                    className="erp-btn"
                    style={{ backgroundColor: '#16a34a', borderColor: '#16a34a', color: '#ffffff' }}
                    disabled={busy}
                    onClick={() => handleAction(`/sales-quotations/${quote.id}/approve`)}
                  >
                    <Check size={14} /> Customer Approved
                  </button>
                </>
              )}
              {st === 'Expired' && (
                <button type="button" className="erp-btn erp-btn-primary" disabled={busy} onClick={handleRevise}>
                  <RefreshCw size={14} /> Revise &amp; re-send
                </button>
              )}
              {st === 'Approved' && (
                <button type="button" className="erp-btn erp-btn-primary" disabled={busy} onClick={() => setConvertOpen(true)}>
                  Convert to Sales Order <ArrowRight size={14} />
                </button>
              )}
            </>
          )}
          {st === 'Converted' && quote.sales_order_id && (
            <button type="button" className="erp-btn erp-btn-primary" onClick={() => navigate({ to: `/orders/${quote.sales_order_id}` })}>
              Open {quote.sales_order_number}
            </button>
          )}
        </div>
      </div>

      <DocumentFlowStepper steps={flowSteps} />

      {error && <div style={{ marginBottom: '12px', color: 'var(--erp-text-error)', fontWeight: 600 }}>{error}</div>}

      {isRisky && st !== 'Converted' && st !== 'Rejected' && (
        <div
          style={{
            marginBottom: '16px',
            padding: '10px 12px',
            borderRadius: '10px',
            backgroundColor: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#991b1b',
            display: 'flex',
            gap: '10px',
            alignItems: 'center',
            fontSize: '13.5px',
          }}
        >
          <PaymentRatingBadge rating={quote.customer_rating} />
          <div>
            <b>Payment risk:</b> this customer is rated {quote.customer_rating} with {fmtMoney(quote.customer_overdue)} overdue. Consider changing the payment term to “100% before production”.
          </div>
        </div>
      )}

      {quote.rejection_reason && (
        <div
          style={{
            marginBottom: '16px',
            padding: '10px 12px',
            borderRadius: '10px',
            backgroundColor: '#fffbeb',
            border: '1px solid #fde68a',
            color: '#92400e',
            fontSize: '13.5px',
          }}
        >
          Rejected reason: {quote.rejection_reason}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(280px, 1fr)', gap: '16px' }}>
        {/* Lines + Totals */}
        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden' }}>
          <div style={{ overflowX: 'auto' }}>
            <table className="erp-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Item / description</th>
                  <th>Size</th>
                  <th style={{ textAlign: 'right' }}>Qty</th>
                  <th style={{ textAlign: 'right' }}>Billable qty</th>
                  <th style={{ textAlign: 'right' }}>Unit price</th>
                  <th style={{ textAlign: 'right' }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {quote.lines.map((l, i) => (
                  <tr key={l.id || i}>
                    <td>{i + 1}</td>
                    <td>
                      <div style={{ fontWeight: 700 }}>{l.item_name_kh}</div>
                      <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)' }}>
                        {l.item_name_en}
                        {l.note ? ` · ${l.note}` : ''}
                      </div>
                    </td>
                    <td style={{ whiteSpace: 'nowrap', fontSize: '13px' }}>{l.size_text || '–'}</td>
                    <td style={{ textAlign: 'right' }}>{l.quantity}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {l.billable_qty} {l.uom}
                    </td>
                    <td style={{ textAlign: 'right' }}>{fmtMoney(l.unit_price)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtMoney(l.line_amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ padding: '16px', display: 'flex', justifyContent: 'flex-end' }}>
            <div style={{ width: '300px', display: 'grid', gridTemplateColumns: '1fr auto', gap: '6px 12px', fontSize: '14px' }}>
              <span>Subtotal</span>
              <b>{fmtMoney(quote.subtotal)}</b>
              {quote.discount_amount > 0 && (
                <>
                  <span>Discount {quote.discount_percent}%</span>
                  <b style={{ color: '#dc2626' }}>−{fmtMoney(quote.discount_amount)}</b>
                </>
              )}
              {quote.vat_enabled && (
                <>
                  <span>VAT 10%</span>
                  <b>{fmtMoney(quote.vat_amount)}</b>
                </>
              )}
              <span style={{ fontWeight: 800, fontSize: '17px', borderTop: '1px solid var(--erp-border)', paddingTop: '8px' }}>
                Grand total
              </span>
              <span style={{ fontWeight: 800, fontSize: '17px', borderTop: '1px solid var(--erp-border)', paddingTop: '8px' }}>
                {fmtMoney(quote.grand_total)}
              </span>
            </div>
          </div>
        </div>

        {/* Right Column: Customer, Schedule, Notes */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, marginBottom: '8px' }}>
              Customer <PaymentRatingBadge rating={quote.customer_rating} />
            </div>
            <div style={{ fontWeight: 700 }}>{quote.customer_name}</div>
            {quote.customer_company && <div style={{ fontSize: '12.5px', color: 'var(--erp-text-muted)' }}>{quote.customer_company}</div>}
            <div style={{ fontSize: '12.5px', color: 'var(--erp-text-muted)', marginTop: '6px' }}>
              {quote.customer_phone || '–'} · {quote.site_address || quote.customer_address || '–'}
            </div>
          </div>

          <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden' }}>
            <div style={{ padding: '14px 16px 8px' }}>
              <div style={{ fontWeight: 700 }}>Payment schedule</div>
              <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)', marginTop: '2px' }}>{quote.payment_term_name || '–'}</div>
            </div>
            <table className="erp-table" style={{ fontSize: '13px' }}>
              <thead>
                <tr>
                  <th>Milestone</th>
                  <th style={{ textAlign: 'right' }}>%</th>
                  <th style={{ textAlign: 'right' }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {quote.schedule.map(m => (
                  <tr key={m.milestone_index}>
                    <td>
                      <div>{m.label}</div>
                      <div style={{ fontSize: '11.5px', color: 'var(--erp-text-muted)' }}>
                        {m.trigger_label} · {m.due}
                      </div>
                    </td>
                    <td style={{ textAlign: 'right' }}>{m.percent}%</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtMoney(m.planned_amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
            <div style={{ fontWeight: 700, marginBottom: '8px' }}>Notes &amp; warranty</div>
            <div style={{ fontSize: '13px', whiteSpace: 'pre-line', color: 'var(--erp-text-main)' }}>{quote.notes || '–'}</div>
          </div>
        </div>
      </div>

      {/* Reject Modal */}
      <Modal isOpen={rejectOpen} onClose={() => setRejectOpen(false)} title="Reject Quotation" maxWidth="440px">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '6px' }}>Reason (for win/loss analysis)</label>
            <AppSelect className="erp-input" value={rejectReason} onChange={e => setRejectReason(e.target.value)}>
              <option>Price too high</option>
              <option>Chose competitor</option>
              <option>Project postponed</option>
              <option>No response from customer</option>
              <option>Other</option>
            </AppSelect>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button type="button" className="erp-btn" onClick={() => setRejectOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="erp-btn erp-btn-primary"
              disabled={busy}
              onClick={async () => {
                setRejectOpen(false);
                await handleAction(`/sales-quotations/${quote.id}/reject`, { reason: rejectReason });
              }}
            >
              Reject
            </button>
          </div>
        </div>
      </Modal>

      {/* Convert Modal */}
      <Modal isOpen={convertOpen} onClose={() => setConvertOpen(false)} title="Convert to Sales Order" maxWidth="520px">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '14px' }}>
          <div>This will create:</div>
          <ul style={{ paddingLeft: '20px', margin: 0 }}>
            <li>
              Sales Order for <b>{fmtMoney(quote.grand_total)}</b> – counts to <b>{quote.salesperson}</b>&apos;s target
            </li>
            {quote.schedule
              .filter(m => m.trigger === 'order')
              .map(m => (
                <li key={m.milestone_index}>
                  Invoice: {m.label} – <b>{fmtMoney(m.planned_amount)}</b>
                </li>
              ))}
          </ul>
          <div style={{ padding: '10px 12px', borderRadius: '8px', backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', color: '#1e40af', fontSize: '13px' }}>
            Production can start only after the deposit is paid, or your confirmation if the customer is a trusted payer (rating A/B).
          </div>
          {isRisky && (
            <div style={{ padding: '10px 12px', borderRadius: '8px', backgroundColor: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: '13px' }}>
              Customer is rated <b>{quote.customer_rating}</b> with {fmtMoney(quote.customer_overdue)} overdue.
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '8px', fontWeight: 600, cursor: 'pointer' }}>
                <input type="checkbox" checked={forceUpfront} onChange={e => setForceUpfront(e.target.checked)} />
                Change term to “100% before production”
              </label>
            </div>
          )}
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Requested delivery date</label>
            <Input className="erp-input" type="date" value={reqDelivDate} onChange={e => setReqDelivDate(e.target.value)} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Customer PO number (optional)</label>
            <Input className="erp-input" value={poNumber} onChange={e => setPoNumber(e.target.value)} placeholder="The customer's own purchase order reference" />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
            <button type="button" className="erp-btn" onClick={() => setConvertOpen(false)}>
              Cancel
            </button>
            <button type="button" className="erp-btn erp-btn-primary" disabled={busy} onClick={handleConvert}>
              {busy ? 'Creating...' : 'Create Sales Order'}
            </button>
          </div>
        </div>
      </Modal>

      <PrintDocumentModal doc={printOpen ? { kind: 'quote', data: quote } : null} onClose={() => setPrintOpen(false)} />
    </div>
  );
};
