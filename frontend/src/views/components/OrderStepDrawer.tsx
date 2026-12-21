import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from '@tanstack/react-router';
import { X, FileText, CreditCard, Truck, Printer } from 'lucide-react';
import { api } from '../../controllers/apiClient';
import { useAuth } from '../../context/AuthContext';
import { StatusBadge } from './StatusBadge';
import { FormField } from './FormDialog';
import { PrintDocumentModal, type PrintDocPayload } from './PrintDocumentModal';
import { fmtDate, fmtMoney, milestoneDueText, todayYmd } from '../../models/salesPhase1';
import type { SalesOrder, MilestoneScheduleItem, SalesInvoice, SalesPayment } from '../../models/salesPhase1';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AppSelect } from '@/components/ui/app-select';
import { DatePicker } from '@/components/ui/date-picker';

export interface OrderStep {
  title: string;
  triggers: string[];
}

const CHECKPOINT_TITLE: Record<string, string> = {
  order: 'Order Confirmed',
  production: 'In Production',
  pre_delivery: 'Ready for Delivery',
  delivery: 'Delivered',
  install: 'Delivered',
};

type Inv = MilestoneScheduleItem['invoices'][number];

const SectionTitle: React.FC<{ children: React.ReactNode; right?: React.ReactNode }> = ({ children, right }) => (
  <div className="mb-3 flex items-center justify-between gap-2">
    <h3 className="m-0 text-[11.5px] font-bold tracking-wider text-(--erp-text-muted) uppercase">{children}</h3>
    {right}
  </div>
);
const Fact: React.FC<{ label: string; children: React.ReactNode; full?: boolean }> = ({ label, children, full }) => (
  <div className={full ? 'col-span-2' : undefined}>
    <div className="text-[12px] text-(--erp-text-muted)">{label}</div>
    <div className="text-[13.5px] font-semibold">{children || '–'}</div>
  </div>
);

interface Props {
  order: SalesOrder;
  step: OrderStep | null;
  isDue: (trigger: string) => boolean;
  onClose: () => void;
  /** Called after an invoice or payment is saved; should reload the order. */
  onChanged: (message: string) => Promise<void>;
}

/** Right-side drawer for one order step: its payment milestone(s), invoices and payments, with the next action. */
export const OrderStepDrawer: React.FC<Props> = ({ order, step, isDue, onClose, onChanged }) => {
  const { can, refreshNavCounts } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [payFor, setPayFor] = useState<Inv | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(todayYmd());
  const [payMethod, setPayMethod] = useState('ABA Bank');
  const [payRef, setPayRef] = useState('');
  const [printDoc, setPrintDoc] = useState<PrintDocPayload | null>(null);

  // parent renders this with key={step index}, so form state resets per step
  useEffect(() => {
    if (!step) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !printDoc) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step, onClose, printDoc]);

  if (!step) return null;

  const milestones = order.schedule.filter(m => step.triggers.includes(m.trigger));
  const showDeliveries = step.triggers.includes('pre_delivery') || step.triggers.includes('delivery');
  const cancelled = order.stage === 'Cancelled';

  const run = async (fn: () => Promise<string>) => {
    setBusy(true); setError(null);
    try {
      const msg = await fn();
      await refreshNavCounts();
      await onChanged(msg);
    } catch (e: any) {
      setError(e.message || 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  const createInvoice = (m: MilestoneScheduleItem) =>
    run(async () => {
      const res = await api.post<{ invoice_number: string }>(`/sales-orders/${order.id}/milestones/${m.milestone_index}/invoice`, {});
      return `Invoice ${res.invoice_number} created – send it to the customer.`;
    });

  const printInvoice = async (inv: Inv) => {
    setError(null);
    try {
      setPrintDoc({ kind: 'invoice', data: await api.get<SalesInvoice>(`/invoices/${inv.id}`) });
    } catch (e: any) {
      setError(e.message || 'Unable to load invoice.');
    }
  };

  const openPay = (inv: Inv) => {
    setPayFor(inv); setPayAmount(String(inv.balance)); setPayDate(todayYmd()); setPayMethod('ABA Bank'); setPayRef(''); setError(null);
  };

  const savePayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payFor) return;
    const amount = Number(payAmount);
    if (!(amount > 0)) { setError('Amount must be greater than 0.'); return; }
    if (amount > payFor.balance + 0.005) { setError(`Amount is more than the balance (${fmtMoney(payFor.balance)}).`); return; }
    run(async () => {
      const res = await api.post<SalesPayment>(`/invoices/${payFor.id}/payments`, {
        amount, payment_date: payDate, method: payMethod, reference: payRef,
      });
      setPayFor(null);
      setPrintDoc({ kind: 'receipt', data: res }); // hand the receipt to the customer right away
      return `Receipt ${res.receipt_number} saved for ${payFor.invoice_number}.`;
    });
  };

  const section = 'border-b border-(--erp-border) px-5 py-4 last:border-b-0';
  const showSummary = step.triggers.includes('order');
  const isProduction = step.triggers.includes('production');
  const isReady = step.triggers.includes('pre_delivery');
  const isDelivered = step.triggers.includes('delivery');
  const isClosed = step.triggers.length === 0;

  const node = (
    <div className="fixed inset-0 z-9999 flex justify-end bg-slate-900/40" onClick={onClose}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`${step.title} – order ${order.order_number}`}
        className="flex h-full w-full max-w-130 flex-col bg-(--erp-surface) shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-(--erp-border) px-5 py-4">
          <div className="min-w-0">
            <div className="text-[12px] font-semibold text-(--erp-text-muted)">Order {order.order_number}</div>
            <div className="text-[18px] font-bold">{step.title}</div>
            <div className="truncate text-[13px] text-(--erp-text-muted)">{order.customer_name}{order.customer_company ? ` · ${order.customer_company}` : ''}</div>
          </div>
          <button type="button" className="erp-btn-icon" aria-label="Close" onClick={onClose}><X size={16} /></button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {showSummary && (
            <section className={section}>
              <SectionTitle>Order summary</SectionTitle>
              <div className="grid grid-cols-2 gap-x-4 gap-y-3">
                <Fact label="Customer">
                  {order.customer_name}
                  {order.customer_phone && <div className="text-[12.5px] font-normal text-(--erp-text-muted)">{order.customer_phone}</div>}
                </Fact>
                <Fact label="Quotation">
                  {order.quotation_id && order.quotation_number
                    ? <Link to={`/quotations/${order.quotation_id}`} style={{ color: 'var(--erp-primary)' }}>{order.quotation_number}</Link>
                    : order.quotation_number}
                </Fact>
                <Fact label="Order date">{fmtDate(order.order_date)}</Fact>
                <Fact label="Requested delivery">{order.requested_delivery_date ? fmtDate(order.requested_delivery_date) : ''}</Fact>
                <Fact label="Payment terms">{order.payment_term_name}</Fact>
                <Fact label="Salesperson">{order.salesperson}</Fact>
                <Fact label="Payment due" full>
                  {order.schedule.map(m => (
                    <div key={m.milestone_index} className="flex justify-between gap-3 font-normal">
                      <span className="min-w-0 truncate">{m.label}</span>
                      <span className="shrink-0 font-semibold">{milestoneDueText(m, order.order_date, order.requested_delivery_date)}</span>
                    </div>
                  ))}
                </Fact>
                {order.customer_po_number && <Fact label="Customer PO">{order.customer_po_number}</Fact>}
                <Fact label="Site address" full>{order.site_address || order.customer_address}</Fact>
              </div>
            </section>
          )}

          {showSummary && (
            <section className={section}>
              <SectionTitle right={<span className="text-[12px] text-(--erp-text-muted)">{order.lines.length} item{order.lines.length === 1 ? '' : 's'}</span>}>Items</SectionTitle>
              <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
                {order.lines.map((l, i) => (
                  <li key={l.id ?? i} className="flex items-start justify-between gap-3 text-[13px]">
                    <div className="min-w-0">
                      <div className="font-semibold">{l.item_name_kh}</div>
                      <div className="text-[12px] text-(--erp-text-muted)">
                        {l.item_name_en}{l.size_text ? ` · ${l.size_text}` : ''} · Qty {l.quantity}
                      </div>
                    </div>
                    <div className="shrink-0 font-semibold">{fmtMoney(l.line_amount)}</div>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex flex-col gap-1 border-t border-dashed border-(--erp-border) pt-3 text-[13px]">
                <div className="flex justify-between"><span className="text-(--erp-text-muted)">Subtotal</span><span>{fmtMoney(order.subtotal)}</span></div>
                {!!order.discount_amount && (
                  <div className="flex justify-between"><span className="text-(--erp-text-muted)">Discount {order.discount_percent}%</span><span>−{fmtMoney(order.discount_amount)}</span></div>
                )}
                {order.vat_enabled && (
                  <div className="flex justify-between"><span className="text-(--erp-text-muted)">VAT {order.vat_percent}%</span><span>{fmtMoney(order.vat_amount)}</span></div>
                )}
                <div className="mt-1 flex justify-between text-[15px] font-bold"><span>Total</span><span>{fmtMoney(order.grand_total)}</span></div>
              </div>
            </section>
          )}

          {isProduction && (
            <section className={section}>
              <SectionTitle>Production</SectionTitle>
              <div className="grid grid-cols-2 gap-x-4 gap-y-3">
                <Fact label="Started on">{order.prod_start_date ? fmtDate(order.prod_start_date) : 'Not started'}</Fact>
                <Fact label="Target ready date">{order.ready_date ? fmtDate(order.ready_date) : ''}</Fact>
              </div>
              <ul className="m-0 mt-3 flex list-none flex-col gap-1.5 p-0 text-[13px]">
                {order.lines.map((l, i) => (
                  <li key={l.id ?? i} className="flex justify-between gap-3">
                    <span className="min-w-0 truncate">{l.item_name_en}{l.size_text ? <span className="text-(--erp-text-muted)"> · {l.size_text}</span> : null}</span>
                    <span className="shrink-0 font-semibold">× {l.quantity}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {isReady && (
            <section className={section}>
              <SectionTitle>Delivery plan</SectionTitle>
              <div className="grid grid-cols-2 gap-x-4 gap-y-3">
                <Fact label="Ready on">{order.ready_on_date ? fmtDate(order.ready_on_date) : 'Not ready yet'}</Fact>
                <Fact label="Requested delivery">{order.requested_delivery_date ? fmtDate(order.requested_delivery_date) : ''}</Fact>
                <Fact label="Customer phone">{order.customer_phone}</Fact>
                <Fact label="Site address" full>{order.site_address || order.customer_address}</Fact>
              </div>
            </section>
          )}

          {isDelivered && (
            <section className={section}>
              <SectionTitle right={<span className="text-[13px] font-bold">{order.delivery_pct}% delivered</span>}>Delivery progress</SectionTitle>
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[13px]">
                {order.lines.map((l, i) => {
                  const done = (l.delivered_qty || 0) >= l.quantity;
                  return (
                    <li key={l.id ?? i} className="flex justify-between gap-3">
                      <span className="min-w-0 truncate">{l.item_name_en}</span>
                      <span className="shrink-0 font-semibold" style={{ color: done ? '#16a34a' : undefined }}>{l.delivered_qty || 0} / {l.quantity}</span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {isClosed && (
            <section className={section}>
              <SectionTitle>Summary</SectionTitle>
              <div className="flex flex-col gap-1 text-[13px]">
                <div className="flex justify-between"><span className="text-(--erp-text-muted)">Order total</span><b>{fmtMoney(order.grand_total)}</b></div>
                <div className="flex justify-between"><span className="text-(--erp-text-muted)">Invoiced</span><span>{fmtMoney(order.billed_amount)}</span></div>
                <div className="flex justify-between"><span className="text-(--erp-text-muted)">Paid</span><span className="font-semibold text-[#16a34a]">{fmtMoney(order.paid_amount)}</span></div>
                <div className="flex justify-between text-[14px] font-bold"><span>Balance</span><span>{fmtMoney(order.balance_amount)}</span></div>
                <div className="flex justify-between"><span className="text-(--erp-text-muted)">Delivered</span><span>{order.delivery_pct}%</span></div>
              </div>
              <div className="mt-3 text-[12.5px] text-(--erp-text-muted)">The order closes once it is fully delivered and paid.</div>
            </section>
          )}

          {!isClosed && (
          <section className={section}>
            <SectionTitle>Payment</SectionTitle>
            {step.triggers.length > 0 && milestones.length === 0 && (
              <div className="text-[13.5px] text-(--erp-text-muted)">The payment policy has no payment at this step.</div>
            )}

            <div className="flex flex-col gap-5">
              {milestones.map(m => {
                const paid = m.invoices.reduce((t, i) => t + i.paid, 0);
                const balance = Math.max(0, m.planned_amount - paid);
                const notDue = m.invoices.length === 0 && !isDue(m.trigger) && m.planned_amount > 0;
                return (
                  <div key={m.milestone_index}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[14.5px] font-bold">{m.label}</div>
                        <div className="text-[12.5px] text-(--erp-text-muted)">
                          {fmtMoney(m.planned_amount)} · due {milestoneDueText(m, order.order_date, order.requested_delivery_date)}
                          {paid > 0 && balance > 0 && <> · paid {fmtMoney(paid)}, balance {fmtMoney(balance)}</>}
                          {notDue && <> · from {CHECKPOINT_TITLE[m.trigger] || step.title}</>}
                        </div>
                      </div>
                      <StatusBadge status={m.status} />
                    </div>

                    {m.invoices.length === 0 && isDue(m.trigger) && m.planned_amount > 0 && !cancelled && can('manage_invoices') && (
                      <Button type="button" variant="success" className="mt-3 w-full" disabled={busy} onClick={() => createInvoice(m)}>
                        <FileText size={15} /> Create invoice
                      </Button>
                    )}

                    {m.invoices.map(inv => (
                      <div key={inv.id} className="mt-3 rounded-[10px] border border-(--erp-border) p-3 text-[13px]">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <Link to={`/invoices/${inv.id}`} style={{ color: 'var(--erp-primary)', fontWeight: 700 }}>{inv.invoice_number}</Link>
                            {inv.balance > 0 && inv.status !== 'Void' && (
                              <span className="ml-2" style={{ color: inv.status === 'Overdue' ? 'var(--erp-text-error)' : 'var(--erp-text-muted)' }}>
                                Pay by {fmtDate(inv.due_date)}
                              </span>
                            )}
                          </div>
                          <div className="flex shrink-0 gap-1.5">
                            <Button type="button" variant="secondary" size="icon" aria-label={`Print ${inv.invoice_number}`} title="Print invoice" onClick={() => printInvoice(inv)}>
                              <Printer size={15} />
                            </Button>
                            {inv.balance > 0 && inv.status !== 'Void' && can('record_payment') && payFor?.id !== inv.id && (
                              <Button type="button" size="sm" onClick={() => openPay(inv)}>
                                <CreditCard size={14} /> Record payment
                              </Button>
                            )}
                          </div>
                        </div>
                        {payFor?.id === inv.id && (
                          <form onSubmit={savePayment} className="mt-3 grid grid-cols-2 gap-3 border-t border-(--erp-border) pt-3">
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
                            <div className="col-span-full flex justify-end gap-2">
                              <Button type="button" variant="secondary" size="sm" onClick={() => setPayFor(null)}>Cancel</Button>
                              <Button type="submit" variant="success" size="sm" disabled={busy}>{busy ? 'Saving...' : 'Save payment'}</Button>
                            </div>
                          </form>
                        )}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
            {error && <div className="mt-3 text-[13px] font-semibold text-(--erp-text-error)">{error}</div>}
          </section>
          )}

          {showDeliveries && (
            <section className={section}>
              <SectionTitle>Delivery notes</SectionTitle>
              {order.delivery_notes.length === 0 ? (
                <div className="flex items-center gap-2 text-[13px] text-(--erp-text-muted)"><Truck size={15} /> None yet.</div>
              ) : order.delivery_notes.map(d => (
                <div key={d.id} className="flex items-center justify-between gap-2 py-1.5 text-[13px]">
                  <Link to={`/deliveries/${d.id}`} style={{ color: 'var(--erp-primary)', fontWeight: 600 }}>{d.dn_number}</Link>
                  <span className="text-(--erp-text-muted)">{fmtDate(d.delivered_date || d.planned_date)}</span>
                  <StatusBadge status={d.status} />
                </div>
              ))}
            </section>
          )}
        </div>
      </aside>
    </div>
  );

  // print modal sits outside the overlay so its clicks don't bubble into the drawer's close handler
  return (
    <>
      {createPortal(node, document.body)}
      <PrintDocumentModal doc={printDoc} onClose={() => setPrintDoc(null)} />
    </>
  );
};
