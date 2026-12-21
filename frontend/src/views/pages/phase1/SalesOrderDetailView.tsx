import React, { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { Printer, Truck, Play, CheckCircle2 } from 'lucide-react';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { StatusBadge } from '../../components/StatusBadge';
import { PaymentRatingBadge } from '../../components/PaymentRatingBadge';
import { DocumentFlowStepper } from '../../components/DocumentFlowStepper';
import { PrintDocumentModal } from '../../components/PrintDocumentModal';
import { FormDialog, FormField } from '../../components/FormDialog';
import { ReasonModal } from '../../components/ReasonModal';
import { fmtDate, fmtMoney, todayYmd } from '../../../models/salesPhase1';
import type { SalesOrder } from '../../../models/salesPhase1';

import { AppSelect } from '@/components/ui/app-select';
import { Input } from '@/components/ui/input';
import { DatePicker } from '@/components/ui/date-picker';
export const SalesOrderDetailView: React.FC = () => {
  const { orderId } = useParams({ strict: false }) as { orderId: string };
  const navigate = useNavigate();
  const { can, refreshNavCounts } = useAuth();

  const [order, setOrder] = useState<SalesOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [printOpen, setPrintOpen] = useState(false);

  // Create DN modal
  const [dnModalOpen, setDnModalOpen] = useState(false);
  const [dnQtys, setDnQtys] = useState<Record<number, number>>({});
  const [dnDate, setDnDate] = useState(todayYmd());
  const [dnDriver, setDnDriver] = useState('Vannak');
  const [dnVehicle, setDnVehicle] = useState('2BA-4521');
  const [busy, setBusy] = useState(false);
  const [depositOpen, setDepositOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [amendOpen, setAmendOpen] = useState(false);
  const [amendRows, setAmendRows] = useState<Record<number, { quantity: number; unit_price: number }>>({});
  const [amendReason, setAmendReason] = useState('');
  const [amendPo, setAmendPo] = useState('');
  const [reviseInv, setReviseInv] = useState<{ id: number; number: string; amount: string; due: string; reason: string } | null>(null);

  const handleCreateInvoice = async (milestoneIndex: number) => {
    if (!order) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      const res = await api.post<{ invoice_number: string }>(`/sales-orders/${order.id}/milestones/${milestoneIndex}/invoice`, {});
      setNotice(`Invoice ${res.invoice_number} created.`);
      await refreshNavCounts();
      await load();
    } catch (e: any) {
      setError(e.message || 'Unable to create invoice.');
    } finally {
      setBusy(false);
    }
  };

  const handleReviseInvoice = async () => {
    if (!reviseInv) return;
    const amount = Number(reviseInv.amount);
    if (!(amount > 0)) { setError('Amount must be greater than 0.'); return; }
    if (reviseInv.reason.trim().length < 3) { setError('Enter the reason for the change.'); return; }
    setBusy(true); setError(null);
    try {
      await api.put(`/invoices/${reviseInv.id}/revise`, { amount, due_date: reviseInv.due, reason: reviseInv.reason.trim() });
      setReviseInv(null);
      setNotice(`Invoice ${reviseInv.number} revised.`);
      await load();
    } catch (e: any) {
      setError(e.message || 'Unable to revise invoice.');
    } finally {
      setBusy(false);
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.get<SalesOrder>(`/sales-orders/${orderId}`);
      setOrder(data);
    } catch (e: any) {
      setError(e.message || 'Sales Order not found.');
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAdvanceStage = async () => {
    if (!order) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.post<{ generated_invoices: Array<{ invoice_number: string }> }>(
        `/sales-orders/${order.id}/advance-stage`,
        {}
      );
      if (res.generated_invoices?.length) {
        setNotice(`Production started · invoice ${res.generated_invoices.map(i => i.invoice_number).join(', ')} issued automatically.`);
      } else {
        setNotice('Order stage updated.');
      }
      await refreshNavCounts();
      await load();
    } catch (e: any) {
      setError(e.message || 'Cannot advance stage.');
    } finally {
      setBusy(false);
    }
  };

  const openAmend = () => {
    if (!order) return;
    const rows: Record<number, { quantity: number; unit_price: number }> = {};
    order.lines.forEach(l => { if (l.id) rows[l.id] = { quantity: l.quantity, unit_price: l.unit_price || 0 }; });
    setAmendRows(rows); setAmendReason(''); setAmendPo(order.customer_po_number || ''); setError(null); setAmendOpen(true);
  };

  const handleAmend = async () => {
    if (!order) return;
    if (amendReason.trim().length < 3) { setError('Enter the reason for the change.'); return; }
    setBusy(true); setError(null);
    try {
      const res = await api.put<{ warnings: string[] }>(`/sales-orders/${order.id}/amend`, {
        reason: amendReason.trim(),
        customer_po_number: amendPo,
        lines: order.lines.map(l => ({
          id: l.id, catalog_item_code: l.catalog_item_code, width_mm: l.width_mm, height_mm: l.height_mm,
          note: l.note || '', quantity: amendRows[l.id!].quantity, unit_price: amendRows[l.id!].unit_price,
        })),
      });
      setAmendOpen(false);
      setNotice(`Order amended.${res.warnings?.length ? ' ' + res.warnings.join(' ') : ''}`);
      await refreshNavCounts();
      await load();
    } catch (e: any) {
      setError(e.message || 'Unable to amend order.');
    } finally {
      setBusy(false);
    }
  };

  const openCreateDN = () => {
    if (!order) return;
    const init: Record<number, number> = {};
    order.lines.forEach(l => {
      if (l.id) init[l.id] = Math.max(0, l.quantity - (l.delivered_qty || 0));
    });
    setDnQtys(init);
    setDnDate(todayYmd());
    setDnModalOpen(true);
  };

  const handleCreateDN = async () => {
    if (!order) return;
    const lines = Object.entries(dnQtys)
      .map(([id, qty]) => ({ sales_order_line_id: Number(id), quantity: Number(qty) || 0 }))
      .filter(x => x.quantity > 0);
    if (!lines.length) {
      setError('Enter at least one quantity to deliver.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created = await api.post<{ id: number }>('/delivery-notes/', {
        sales_order_id: order.id,
        planned_date: dnDate,
        driver: dnDriver,
        vehicle: dnVehicle,
        lines,
      });
      setDnModalOpen(false);
      await refreshNavCounts();
      navigate({ to: `/deliveries/${created.id}` });
    } catch (e: any) {
      setError(e.message || 'Unable to create delivery note.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <div className="erp-content" style={{ padding: '24px', color: 'var(--erp-text-muted)' }}>Loading sales order...</div>;
  }
  if (!order) {
    return <div className="erp-content" style={{ padding: '24px', color: 'var(--erp-text-error)' }}>{error || 'Sales Order not found.'}</div>;
  }

  const remainingToDeliver = order.lines.some(l => (l.delivered_qty || 0) < l.quantity);
  const grandTotal = order.grand_total || 0;
  const paidAmt = order.paid_amount || 0;

  const flowSteps = [
    { title: 'Sales Order', subtitle: order.order_number, state: 'done' as const },
    {
      title: 'Production',
      subtitle:
        order.stage === 'Confirmed'
          ? order.deposit_paid
            ? 'Ready to start'
            : 'Waiting deposit'
          : order.stage === 'In Production'
          ? 'In production'
          : 'Finished',
      state: (order.stage === 'Confirmed' ? '' : order.stage === 'In Production' ? 'part' : 'done') as 'done' | 'part' | '',
    },
    {
      title: 'Delivery',
      subtitle:
        order.delivery_pct >= 100
          ? 'Delivered'
          : order.status === 'Out for Delivery'
          ? 'Out for delivery'
          : order.delivery_notes.length
          ? `${order.delivery_pct}% delivered`
          : 'Not yet',
      state: (order.delivery_pct >= 100 ? 'done' : order.delivery_pct > 0 || order.status === 'Out for Delivery' ? 'part' : '') as 'done' | 'part' | '',
      to: order.delivery_notes.length ? `/deliveries/${order.delivery_notes[0].id}` : undefined,
    },
    {
      title: 'Payment',
      subtitle: `${fmtMoney(paidAmt)} of ${fmtMoney(grandTotal)}`,
      state: (paidAmt >= grandTotal - 0.05 && grandTotal > 0 ? 'done' : paidAmt > 0 ? 'part' : '') as 'done' | 'part' | '',
    },
  ];

  return (
    <div className="erp-content" style={{ padding: '20px 24px', overflowY: 'auto', flex: 1 }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <h1 style={{ fontSize: '21px', fontWeight: 700 }}>Sales Order {order.order_number}</h1>
            <StatusBadge status={order.status} />
          </div>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" className="erp-btn" onClick={() => setPrintOpen(true)}>
            <Printer size={14} /> Print
          </button>
          {can('confirm_deposit') && order.deposit_confirm_allowed && (
            <button type="button" className="erp-btn" style={{ backgroundColor: '#16a34a', borderColor: '#16a34a', color: '#ffffff' }} onClick={() => setDepositOpen(true)}>
              <CheckCircle2 size={14} /> Confirm deposit
            </button>
          )}
          {can('amend_order') && ['Confirmed', 'In Production'].includes(order.stage) && (
            <button type="button" className="erp-btn" style={{ backgroundColor: '#16a34a', borderColor: '#16a34a', color: '#ffffff' }} onClick={openAmend}>Amend order</button>
          )}
          {can('cancel_order') && order.stage !== 'Cancelled' && order.delivery_pct === 0 && (
            <button type="button" className="erp-btn" style={{ backgroundColor: '#dc2626', borderColor: '#dc2626', color: '#ffffff' }} onClick={() => setCancelOpen(true)}>Cancel order</button>
          )}
          {can('manage_production') && ['Waiting Deposit', 'Ready to Produce', 'In Production'].includes(order.status) && (
            <button type="button" className="erp-btn" disabled={busy} onClick={handleAdvanceStage}>
              {order.status === 'In Production' ? <CheckCircle2 size={14} /> : <Play size={14} />}
              {order.status === 'In Production' ? 'Mark Ready for Delivery' : 'Start Production'}
            </button>
          )}
          {can('manage_deliveries') && remainingToDeliver && (
            <button type="button" className="erp-btn" style={{ backgroundColor: '#16a34a', borderColor: '#16a34a', color: '#ffffff' }} onClick={openCreateDN}>
              <Truck size={14} /> Create Delivery Note
            </button>
          )}
        </div>
      </div>

      <DocumentFlowStepper steps={flowSteps} />

      {order.stage === 'Cancelled' && (
        <div style={{ marginBottom: '12px', color: 'var(--erp-text-error)', fontWeight: 600 }}>Cancelled: {order.cancel_reason}</div>
      )}
      {order.deposit_confirmed && !order.deposit_paid && (
        <div style={{ marginBottom: '12px', color: '#1e40af', fontWeight: 600 }}>
          Deposit released by {order.deposit_confirmed_by}: {order.deposit_confirm_note}
        </div>
      )}
      {error && <div style={{ marginBottom: '12px', color: 'var(--erp-text-error)', fontWeight: 600 }}>{error}</div>}
      {notice && <div style={{ marginBottom: '12px', color: '#16a34a', fontWeight: 600 }}>{notice}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(280px, 1fr)', gap: '16px' }}>
        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden' }}>
          <div className="erp-noscroll" style={{ overflowX: 'auto' }}>
            <table className="erp-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Item / description</th>
                  <th>Size</th>
                  <th style={{ textAlign: 'right' }}>Qty</th>
                  <th style={{ textAlign: 'right' }}>Billable</th>
                  <th style={{ textAlign: 'right' }}>Delivered</th>
                  <th style={{ textAlign: 'right' }}>Unit price</th>
                  <th style={{ textAlign: 'right' }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {order.lines.map((l, idx) => (
                  <tr key={l.id || idx}>
                    <td>{idx + 1}</td>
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
                    <td
                      style={{
                        textAlign: 'right',
                        fontWeight: 600,
                        color: (l.delivered_qty || 0) >= l.quantity ? '#16a34a' : (l.delivered_qty || 0) > 0 ? '#d97706' : undefined,
                      }}
                    >
                      {l.delivered_qty || 0} / {l.quantity}
                    </td>
                    <td style={{ textAlign: 'right' }}>{fmtMoney(l.unit_price)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtMoney(l.line_amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, marginBottom: '8px' }}>
              Customer <PaymentRatingBadge rating={order.customer_rating} />
            </div>
            <div style={{ fontWeight: 700 }}>{order.customer_name}</div>
            {order.customer_company && <div style={{ fontSize: '12.5px', color: 'var(--erp-text-muted)' }}>{order.customer_company}</div>}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px 16px', marginTop: '12px', fontSize: '13px' }}>
              {[
                ['Phone', order.customer_phone],
                ['Address', order.site_address || order.customer_address],
                ['Order date', fmtDate(order.order_date)],
                ['Requested delivery', fmtDate(order.requested_delivery_date)],
                ['From quotation', order.quotation_number],
                ['Customer PO', order.customer_po_number],
                ...(order.revision ? [['Revision', String(order.revision)]] : []),
                ['Salesperson', order.salesperson],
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
                ['Subtotal', fmtMoney(order.subtotal), undefined],
                [`Discount (${order.discount_percent ?? 0}%)`, `−${fmtMoney(order.discount_amount)}`, Number(order.discount_amount) > 0 ? '#dc2626' : undefined],
                [`VAT (${order.vat_enabled ? order.vat_percent ?? 10 : 0}%)`, fmtMoney(order.vat_amount), undefined],
              ].map(([label, value, color]) => (
                <div key={label} style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>{label}</span>
                  <b style={{ color }}>{value}</b>
                </div>
              ))}
              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--erp-border)', paddingTop: '10px', fontWeight: 800, fontSize: '17px' }}>
                <span>Grand total</span>
                <span>{fmtMoney(order.grand_total)}</span>
              </div>
            </div>
          </div>

          <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
            <div style={{ fontWeight: 700, marginBottom: '10px' }}>Money</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '6px 12px', fontSize: '14px' }}>
              <span>Order total</span>
              <b>{fmtMoney(order.grand_total)}</b>
              <span>Invoiced</span>
              <b>{fmtMoney(order.billed_amount)}</b>
              <span>Paid</span>
              <b style={{ color: '#16a34a' }}>{fmtMoney(order.paid_amount)}</b>
              <span style={{ fontWeight: 800, fontSize: '16px', borderTop: '1px solid var(--erp-border)', paddingTop: '8px' }}>Balance</span>
              <span style={{ fontWeight: 800, fontSize: '16px', borderTop: '1px solid var(--erp-border)', paddingTop: '8px' }}>
                {fmtMoney(order.balance_amount)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Billing Schedule */}
      <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden', marginTop: '16px' }}>
        <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--erp-border)', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
          <span style={{ fontWeight: 700 }}>Billing schedule – {order.payment_term_name || '–'}</span>
          <span style={{ fontSize: '12px', color: 'var(--erp-text-muted)' }}>Paid {fmtMoney(order.paid_amount)} of {fmtMoney(order.grand_total)}</span>
        </div>
        <div className="erp-noscroll" style={{ overflowX: 'auto' }}>
          <table className="erp-table">
            <thead>
              <tr>
                <th>Milestone</th>
                <th>Trigger</th>
                <th style={{ textAlign: 'right' }}>%</th>
                <th style={{ textAlign: 'right' }}>Planned</th>
                <th>Invoice</th>
                <th>Due</th>
                <th style={{ textAlign: 'right' }}>Paid</th>
                <th style={{ textAlign: 'right' }}>Balance</th>
                <th>Status</th>
                {can('manage_invoices') && <th />}
              </tr>
            </thead>
            <tbody>
              {order.schedule.map(m => {
                const paid = m.invoices.reduce((t, i) => t + i.paid, 0);
                const balance = m.invoices.reduce((t, i) => t + i.balance, 0);
                const due = m.invoices.map(i => i.due_date).sort()[0];
                return (
                  <tr key={m.milestone_index}>
                    <td style={{ fontWeight: 700 }}>{m.label}</td>
                    <td style={{ fontSize: '13px' }}>
                      {m.trigger_label} · {m.due}
                    </td>
                    <td style={{ textAlign: 'right' }}>{m.percent}%</td>
                    <td style={{ textAlign: 'right' }}>{fmtMoney(m.planned_amount)}</td>
                    <td style={{ fontSize: '13px' }}>
                      {m.invoices.length
                        ? m.invoices.map((inv, idx) => (
                            <React.Fragment key={inv.id}>
                              {idx > 0 && ', '}
                              <Link to={`/invoices/${inv.id}`} style={{ color: 'var(--erp-primary)', fontWeight: 600 }}>
                                {inv.invoice_number}
                              </Link>
                            </React.Fragment>
                          ))
                        : '–'}
                    </td>
                    <td style={{ fontSize: '13px', whiteSpace: 'nowrap' }}>{due ? fmtDate(due) : '–'}</td>
                    <td style={{ textAlign: 'right', color: paid > 0 ? '#16a34a' : undefined }}>{m.invoices.length ? fmtMoney(paid) : '–'}</td>
                    <td style={{ textAlign: 'right', fontWeight: 600 }}>{m.invoices.length ? fmtMoney(balance) : '–'}</td>
                    <td>
                      <StatusBadge status={m.status} />
                    </td>
                    {can('manage_invoices') && (
                      <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                        {m.invoices.length === 0 && order.stage !== 'Cancelled' && (
                          <button type="button" className="erp-btn" style={{ padding: '4px 10px', backgroundColor: '#16a34a', borderColor: '#16a34a', color: '#ffffff' }} disabled={busy} onClick={() => handleCreateInvoice(m.milestone_index)}>
                            Create invoice
                          </button>
                        )}
                        {m.invoices.filter(i => i.paid <= 0).map(i => (
                          <button
                            key={i.id}
                            type="button"
                            className="erp-btn"
                            style={{ padding: '4px 10px', marginLeft: 6 }}
                            onClick={() => { setError(null); setReviseInv({ id: i.id, number: i.invoice_number, amount: String(i.amount), due: i.due_date, reason: '' }); }}
                          >
                            Revise invoice
                          </button>
                        ))}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Delivery Notes */}
      <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden', marginTop: '16px' }}>
        <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--erp-border)', fontWeight: 700 }}>
          Delivery notes ({order.delivery_notes.length})
        </div>
        <table className="erp-table">
          <thead>
            <tr>
              <th>Delivery note</th>
              <th>Date</th>
              <th>Items</th>
              <th>Driver / vehicle</th>
              <th>Received by</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {order.delivery_notes.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '20px', color: 'var(--erp-text-muted)' }}>
                  No delivery yet
                </td>
              </tr>
            ) : (
              order.delivery_notes.map(d => (
                <tr key={d.id} style={{ cursor: 'pointer' }} onClick={() => navigate({ to: `/deliveries/${d.id}` })}>
                  <td style={{ fontFamily: 'var(--erp-mono-font)', fontSize: '13px' }}>{d.dn_number}</td>
                  <td>{fmtDate(d.planned_date)}</td>
                  <td style={{ fontSize: '12.5px' }}>{d.items_summary.join(', ')}</td>
                  <td style={{ fontSize: '13px' }}>
                    {d.driver || '–'} · {d.vehicle || '–'}
                  </td>
                  <td style={{ fontSize: '13px' }}>{d.received_by || '–'}</td>
                  <td>
                    <StatusBadge status={d.status} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ReasonModal
        isOpen={depositOpen}
        title="Confirm deposit"
        hint={`${order.deposit_confirm_hint}. Describe how the deposit was received so the workshop can start (e.g. "transfer receipt on Telegram").`}
        confirmText="Release for production"
        submitVariant="success"
        onClose={() => setDepositOpen(false)}
        onSubmit={async note => {
          await api.post(`/sales-orders/${order.id}/confirm-deposit`, { note });
          await refreshNavCounts();
          await load();
        }}
      />
      <ReasonModal
        isOpen={cancelOpen}
        title={`Cancel ${order.order_number}`}
        hint="Unpaid invoices on this order will be voided. Orders with payments received can only be cancelled by the Owner."
        confirmText="Cancel order"
        danger
        onClose={() => setCancelOpen(false)}
        onSubmit={async reason => {
          await api.post(`/sales-orders/${order.id}/cancel`, { reason });
          await refreshNavCounts();
          await load();
        }}
      />

      {reviseInv && (
        <FormDialog
          isOpen
          onClose={() => setReviseInv(null)}
          title={`Revise ${reviseInv.number}`}
          columns={2}
          saving={busy}
          error={error}
          submitText="Save changes"
          submitVariant="success"
          onSubmit={e => {
            e.preventDefault();
            handleReviseInvoice();
          }}
        >
          <FormField label="Amount ($)" required>
            <Input type="number" min="0.01" step="0.01" value={reviseInv.amount} onChange={e => setReviseInv({ ...reviseInv, amount: e.target.value })} />
          </FormField>
          <FormField label="Due date">
            <DatePicker value={reviseInv.due} onChange={d => setReviseInv({ ...reviseInv, due: d })} />
          </FormField>
          <FormField label="Reason for change" required full>
            <Input value={reviseInv.reason} onChange={e => setReviseInv({ ...reviseInv, reason: e.target.value })} placeholder="e.g. customer agreed a smaller deposit" />
          </FormField>
        </FormDialog>
      )}

      {amendOpen && (
        <FormDialog
          isOpen
          onClose={() => setAmendOpen(false)}
          title={`Amend ${order.order_number}`}
          columns={2}
          maxWidth="760px"
          expandable
          saving={busy}
          error={error}
          submitText="Save changes"
          submitVariant="success"
          onSubmit={e => {
            e.preventDefault();
            handleAmend();
          }}
        >
          <div className="col-span-full" style={{ border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden' }}>
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th style={{ textAlign: 'right' }}>Delivered</th>
                  <th style={{ textAlign: 'right' }}>Qty</th>
                  <th style={{ textAlign: 'right' }}>Unit price</th>
                </tr>
              </thead>
              <tbody>
                {order.lines.map(
                  l =>
                    l.id &&
                    amendRows[l.id] && (
                      <tr key={l.id}>
                        <td>
                          <div style={{ fontWeight: 700 }}>{l.item_name_kh}</div>
                          <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)' }}>{l.size_text}</div>
                        </td>
                        <td style={{ textAlign: 'right' }}>{l.delivered_qty || 0}</td>
                        <td>
                          <Input
                            type="number"
                            min={Math.max(1, l.delivered_qty || 0)}
                            className="ml-auto w-24"
                            value={amendRows[l.id].quantity}
                            onChange={e => setAmendRows(p => ({ ...p, [l.id!]: { ...p[l.id!], quantity: Number(e.target.value) || 0 } }))}
                          />
                        </td>
                        <td>
                          <Input
                            type="number"
                            min={0}
                            step="0.01"
                            className="ml-auto w-28"
                            value={amendRows[l.id].unit_price}
                            onChange={e => setAmendRows(p => ({ ...p, [l.id!]: { ...p[l.id!], unit_price: Number(e.target.value) || 0 } }))}
                          />
                        </td>
                      </tr>
                    )
                )}
              </tbody>
            </table>
          </div>
          <div className="col-span-full" style={{ fontSize: '12.5px', color: 'var(--erp-text-muted)' }}>
            Unpaid invoices are re-scaled to the new total. Invoices that already have payments stay as they are.
          </div>
          <FormField label="Customer PO number">
            <Input value={amendPo} onChange={e => setAmendPo(e.target.value)} />
          </FormField>
          <FormField label="Reason for change" required>
            <Input value={amendReason} onChange={e => setAmendReason(e.target.value)} placeholder="e.g. customer wants 3 windows instead of 2" />
          </FormField>
        </FormDialog>
      )}

      {dnModalOpen && (
        <FormDialog
          isOpen
          onClose={() => setDnModalOpen(false)}
          title={`Create Delivery Note – ${order.order_number}`}
          columns={3}
          maxWidth="820px"
          expandable
          saving={busy}
          error={error}
          submitText="Create Delivery Note"
          submitVariant="success"
          onSubmit={e => {
            e.preventDefault();
            handleCreateDN();
          }}
        >
          <div className="col-span-full" style={{ border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden' }}>
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th style={{ textAlign: 'right' }}>Ordered</th>
                  <th style={{ textAlign: 'right' }}>Delivered</th>
                  <th style={{ textAlign: 'right' }}>Deliver now</th>
                </tr>
              </thead>
              <tbody>
                {order.lines.map(l => {
                  const rem = Math.max(0, l.quantity - (l.delivered_qty || 0));
                  return (
                    <tr key={l.id}>
                      <td>
                        <div style={{ fontWeight: 700 }}>{l.item_name_kh}</div>
                        <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)' }}>
                          {l.size_text} {l.note}
                        </div>
                      </td>
                      <td style={{ textAlign: 'right' }}>{l.quantity}</td>
                      <td style={{ textAlign: 'right' }}>{l.delivered_qty || 0}</td>
                      <td>
                        <Input
                          type="number"
                          min={0}
                          max={rem}
                          disabled={rem === 0}
                          className="ml-auto w-24"
                          value={l.id ? dnQtys[l.id] ?? rem : 0}
                          onChange={e =>
                            l.id &&
                            setDnQtys(prev => ({
                              ...prev,
                              [l.id!]: Math.max(0, Math.min(rem, Number(e.target.value) || 0)),
                            }))
                          }
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <FormField label="Delivery date">
            <DatePicker value={dnDate} onChange={setDnDate} />
          </FormField>
          <FormField label="Driver">
            <AppSelect value={dnDriver} onChange={e => setDnDriver(e.target.value)}>
              <option>Vannak</option>
              <option>Pisey</option>
              <option>Customer pick-up</option>
            </AppSelect>
          </FormField>
          <FormField label="Vehicle">
            <AppSelect value={dnVehicle} onChange={e => setDnVehicle(e.target.value)}>
              <option>2BA-4521</option>
              <option>2AT-1180</option>
              <option>–</option>
            </AppSelect>
          </FormField>
        </FormDialog>
      )}

      <PrintDocumentModal doc={printOpen ? { kind: 'order', data: order } : null} onClose={() => setPrintOpen(false)} />
    </div>
  );
};
