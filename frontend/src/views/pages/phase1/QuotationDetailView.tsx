import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, useParams } from '@tanstack/react-router';
import { Printer, Check, Copy, Edit3, RefreshCw, XCircle, ArrowRight } from 'lucide-react';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { StatusBadge } from '../../components/StatusBadge';
import { PaymentRatingBadge } from '../../components/PaymentRatingBadge';
import { PrintDocumentModal } from '../../components/PrintDocumentModal';
import { FormDialog, FormField } from '../../components/FormDialog';
import { QuotationFormDialog } from '../../components/QuotationFormDialog';
import { addDaysYmd, fmtDate, fmtMoney, quoteStatusLabel, todayYmd } from '../../../models/salesPhase1';
import type { SalesQuotation } from '../../../models/salesPhase1';
import type { PaymentTerm } from '../../../models/types';

import { AppSelect } from '@/components/ui/app-select';
import { Input } from '@/components/ui/input';
import { DatePicker } from '@/components/ui/date-picker';
export const QuotationDetailView: React.FC = () => {
  const { quotationId } = useParams({ strict: false }) as { quotationId: string };
  const navigate = useNavigate();
  const { can, role, refreshNavCounts } = useAuth();

  const [quote, setQuote] = useState<SalesQuotation | null>(null);
  const [terms, setTerms] = useState<PaymentTerm[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [printOpen, setPrintOpen] = useState(false);
  const [editor, setEditor] = useState<{ edit?: boolean; duplicate?: boolean; revise?: boolean } | null>(null);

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

  const handleConvert = async () => {
    if (!quote) return;
    setBusy(true);
    setError(null);
    try {
      if (quote.status === 'Sent') await api.post(`/sales-quotations/${quote.id}/approve`, {});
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

  return (
    <div className="erp-content" style={{ padding: '20px 24px', overflowY: 'auto', flex: 1 }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <h1 style={{ fontSize: '21px', fontWeight: 700 }}>Quotation {quote.quotation_number}</h1>
            {quote.version > 1 && <span className="erp-badge erp-badge-draft">v{quote.version}</span>}
            <StatusBadge status={quoteStatusLabel(st)} />
          </div>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" className="erp-btn" onClick={() => setPrintOpen(true)}>
            <Printer size={14} /> Print / PDF
          </button>
          {can('manage_quotes') && (
            <>
              <button
                type="button"
                className="erp-btn"
                onClick={() => setEditor({ duplicate: true })}
              >
                <Copy size={14} /> Duplicate
              </button>
              {st === 'Draft' && (
                <>
                  <button type="button" className="erp-btn" onClick={() => setEditor({ edit: true })}>
                    <Edit3 size={14} /> Edit
                  </button>
                  {role === 'Owner' ? (
                    <button type="button" className="erp-btn" style={{ backgroundColor: '#16a34a', borderColor: '#16a34a', color: '#ffffff' }} disabled={busy} onClick={() => handleAction(`/sales-quotations/${quote.id}/send`)}>
                      Mark as Sent
                    </button>
                  ) : (
                    <button type="button" className="erp-btn" style={{ backgroundColor: '#16a34a', borderColor: '#16a34a', color: '#ffffff' }} disabled={busy} onClick={() => handleAction(`/sales-quotations/${quote.id}/request-approval`)}>
                      Request owner approval
                    </button>
                  )}
                </>
              )}
              {st === 'Pending Approval' && role === 'Owner' && (
                <>
                  <button type="button" className="erp-btn" disabled={busy} onClick={() => handleAction(`/sales-quotations/${quote.id}/return-to-draft`)}>
                    Return to draft
                  </button>
                  <button type="button" className="erp-btn" style={{ backgroundColor: '#16a34a', borderColor: '#16a34a', color: '#ffffff' }} disabled={busy} onClick={() => handleAction(`/sales-quotations/${quote.id}/owner-approve`)}>
                    <Check size={14} /> Approve &amp; send
                  </button>
                </>
              )}
              {st === 'Sent' && (
                <>
                  <button type="button" className="erp-btn" disabled={busy} onClick={() => setEditor({ edit: true, revise: true })}>
                    <RefreshCw size={14} /> Revise
                  </button>
                  <button type="button" className="erp-btn" style={{ backgroundColor: '#dc2626', borderColor: '#dc2626', color: '#ffffff' }} disabled={busy} onClick={() => setRejectOpen(true)}>
                    <XCircle size={14} /> Lost
                  </button>
                  <button
                    type="button"
                    className="erp-btn erp-btn-primary"
                    disabled={busy}
                    onClick={() => handleAction(`/sales-quotations/${quote.id}/approve`)}
                  >
                    <Check size={14} /> Customer Approved
                  </button>
                </>
              )}
              {st === 'Expired' && (
                <button type="button" className="erp-btn" style={{ backgroundColor: '#16a34a', borderColor: '#16a34a', color: '#ffffff' }} disabled={busy} onClick={() => setEditor({ edit: true, revise: true })}>
                  <RefreshCw size={14} /> Revise &amp; re-send
                </button>
              )}
              {st === 'Approved' && (
                <button type="button" className="erp-btn" style={{ backgroundColor: '#16a34a', borderColor: '#16a34a', color: '#ffffff' }} disabled={busy} onClick={() => { setError(null); setConvertOpen(true); }}>
                  Convert to Sales Order <ArrowRight size={14} />
                </button>
              )}
            </>
          )}
          {st === 'Converted' && quote.sales_order_id && (
            <button type="button" className="erp-btn" style={{ backgroundColor: '#16a34a', borderColor: '#16a34a', color: '#ffffff' }} onClick={() => navigate({ to: `/orders/${quote.sales_order_id}` })}>
              Open {quote.sales_order_number}
            </button>
          )}
        </div>
      </div>

      {editor && (
        <QuotationFormDialog
          quotationId={editor.edit ? quotationId : undefined}
          duplicateFrom={editor.duplicate ? quotationId : undefined}
          revise={editor.revise}
          onClose={() => setEditor(null)}
          onSaved={async id => {
            setEditor(null);
            if (String(id) === String(quotationId)) await load();
            else navigate({ to: `/quotations/${id}` });
          }}
        />
      )}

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
          Lost reason: {quote.rejection_reason}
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
        </div>

        {/* Right Column: Customer, Totals, Schedule */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, marginBottom: '8px' }}>
              Customer <PaymentRatingBadge rating={quote.customer_rating} />
            </div>
            <div style={{ fontWeight: 700 }}>{quote.customer_name}</div>
            {quote.customer_company && <div style={{ fontSize: '12.5px', color: 'var(--erp-text-muted)' }}>{quote.customer_company}</div>}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px 16px', marginTop: '12px', fontSize: '13px' }}>
              {[
                ['Phone', quote.customer_phone],
                ['Address', quote.site_address || quote.customer_address],
                ['Created', fmtDate(quote.quote_date)],
                ['Valid until', fmtDate(quote.valid_until_date)],
                ['Salesperson', quote.salesperson],
              ].map(([label, value]) => (
                <div key={label} style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)' }}>{label}</div>
                  <div style={{ overflowWrap: 'anywhere' }}>{value || '–'}</div>
                </div>
              ))}
            </div>
          </div>

          <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
            <div style={{ fontWeight: 700, marginBottom: '10px' }}>Totals</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '14px' }}>
              {[
                ['Subtotal', fmtMoney(quote.subtotal), undefined],
                [`Discount (${quote.discount_percent}%)`, `−${fmtMoney(quote.discount_amount)}`, quote.discount_amount > 0 ? '#dc2626' : undefined],
                [`VAT (${quote.vat_enabled ? quote.vat_percent ?? 10 : 0}%)`, fmtMoney(quote.vat_amount), undefined],
              ].map(([label, value, color]) => (
                <div key={label} style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>{label}</span>
                  <b style={{ color }}>{value}</b>
                </div>
              ))}
              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--erp-border)', paddingTop: '10px', fontWeight: 800, fontSize: '17px' }}>
                <span>Grand total</span>
                <span>{fmtMoney(quote.grand_total)}</span>
              </div>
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

        </div>
      </div>

      {/* Reject Modal */}
      {rejectOpen && (
        <FormDialog
          isOpen
          onClose={() => setRejectOpen(false)}
          title="Mark as Lost"
          columns={1}
          saving={busy}
          submitText="Mark as Lost"
          submitVariant="destructive"
          onSubmit={async e => {
            e.preventDefault();
            setRejectOpen(false);
            await handleAction(`/sales-quotations/${quote.id}/reject`, { reason: rejectReason });
          }}
        >
          <FormField label="Reason (for win/loss analysis)" full>
            <AppSelect value={rejectReason} onChange={e => setRejectReason(e.target.value)}>
              <option>Price too high</option>
              <option>Chose competitor</option>
              <option>Project postponed</option>
              <option>No response from customer</option>
              <option>Other</option>
            </AppSelect>
          </FormField>
        </FormDialog>
      )}

      {/* Convert Modal */}
      {convertOpen && (
        <FormDialog
          isOpen
          onClose={() => setConvertOpen(false)}
          title={quote.status === 'Sent' ? 'Won – create Sales Order' : 'Convert to Sales Order'}
          columns={2}
          maxWidth="620px"
          saving={busy}
          error={error}
          submitText="Create Sales Order"
          submitVariant="success"
          onSubmit={e => {
            e.preventDefault();
            handleConvert();
          }}
        >
          <div className="col-span-full" style={{ border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden', fontSize: '14px' }}>
            {[
              { key: 'rep', title: 'Counts to', note: '', amount: quote.salesperson || '–' },
              { key: 'so', title: 'Sales Order', note: '', amount: fmtMoney(quote.grand_total) },
              ...quote.schedule
                .filter(m => m.trigger === 'order')
                .map(m => ({
                  key: `inv-${m.milestone_index}`,
                  title: 'Invoice',
                  note: m.label.split(/\s[–-]\s/)[0],
                  amount: fmtMoney(m.planned_amount),
                })),
            ].map((row, i) => (
              <div
                key={row.key}
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', padding: '12px 16px', borderTop: i ? '1px solid var(--erp-border)' : undefined }}
              >
                <div style={{ fontWeight: 700 }}>{row.title}</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                  {row.note && <span style={{ color: 'var(--erp-text-muted)' }}>{row.note}</span>}
                  <b style={{ fontSize: '16px' }}>{row.amount}</b>
                </div>
              </div>
            ))}
          </div>
          {isRisky && (
            <div className="col-span-full" style={{ padding: '10px 12px', borderRadius: '10px', backgroundColor: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: '13px' }}>
              Customer is rated <b>{quote.customer_rating}</b> with {fmtMoney(quote.customer_overdue)} overdue.
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '8px', fontWeight: 600, cursor: 'pointer' }}>
                <input type="checkbox" checked={forceUpfront} onChange={e => setForceUpfront(e.target.checked)} />
                Change term to “100% before production”
              </label>
            </div>
          )}
          <FormField label="Requested delivery date">
            <DatePicker value={reqDelivDate} onChange={setReqDelivDate} />
          </FormField>
          <FormField label="Customer PO number (optional)">
            <Input value={poNumber} onChange={e => setPoNumber(e.target.value)} placeholder="Customer's PO reference" />
          </FormField>
        </FormDialog>
      )}

      <PrintDocumentModal doc={printOpen ? { kind: 'quote', data: quote } : null} onClose={() => setPrintOpen(false)} />
    </div>
  );
};
