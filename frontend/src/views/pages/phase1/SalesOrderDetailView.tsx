import { notify } from '../../../lib/notify';
import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, useParams } from '@tanstack/react-router';
import { Truck, Play, CheckCircle2 } from 'lucide-react';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { StatusBadge } from '../../components/StatusBadge';
import { PaymentRatingBadge } from '../../components/PaymentRatingBadge';
import { DocumentFlowStepper } from '../../components/DocumentFlowStepper';
import { FormDialog, FormField } from '../../components/FormDialog';
import { ReasonModal } from '../../components/ReasonModal';
import { OrderStepDrawer } from '../../components/OrderStepDrawer';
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

  // Create DN modal
  const [dnModalOpen, setDnModalOpen] = useState(false);
  const [dnQtys, setDnQtys] = useState<Record<number, number>>({});
  const [dnDate, setDnDate] = useState(todayYmd());
  const [dnDriver, setDnDriver] = useState('Vannak');
  const [dnVehicle, setDnVehicle] = useState('2BA-4521');
  const [busy, setBusy] = useState(false);
  const [selectedStep, setSelectedStep] = useState<number | null>(null);
  const closeStep = useCallback(() => setSelectedStep(null), []);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [amendOpen, setAmendOpen] = useState(false);
  const [amendRows, setAmendRows] = useState<Record<number, { quantity: number; unit_price: number }>>({});
  const [amendReason, setAmendReason] = useState('');
  const [amendPo, setAmendPo] = useState('');
  const load = useCallback(async () => {
    setError(null);
    try {
      const data = await api.get<SalesOrder>(`/sales-orders/${orderId}`);
      setOrder(data);
    } catch (e: any) {
      setError(e.message || 'Order not found.');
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
    try {
      await api.post(`/sales-orders/${order.id}/advance-stage`, {});
      notify.success('Order stage updated.');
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
      notify.success(`Order amended.${res.warnings?.length ? ' ' + res.warnings.join(' ') : ''}`);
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
    return <div className="erp-content" style={{ padding: '24px', color: 'var(--erp-text-muted)' }}>Loading order...</div>;
  }
  if (!order) {
    return <div className="erp-content" style={{ padding: '24px', color: 'var(--erp-text-error)' }}>{error || 'Order not found.'}</div>;
  }

  const remainingToDeliver = order.lines.some(l => (l.delivered_qty || 0) < l.quantity);

  const gate = order.payment_gate;
  const curStep =
    order.status === 'Closed' ? 4
    : order.delivery_pct >= 100 ? 3
    : order.stage === 'Ready for Delivery' ? 2
    : order.stage === 'In Production' ? 1
    : 0;
  const STEP_DEFS = [
    { title: 'Order Confirmed', triggers: ['order'] },
    { title: 'In Production', triggers: ['production'] },
    { title: 'Ready for Delivery', triggers: ['pre_delivery'] },
    { title: 'Delivered', triggers: ['delivery', 'install'] },
    { title: 'Closed', triggers: [] as string[] },
  ];
  const stepOwes = (i: number) => (gate?.pending || []).some(p => STEP_DEFS[i].triggers.includes(p.trigger));
  const flowSteps = STEP_DEFS.map((d, i) => ({
    title: d.title,
    subtitle: stepOwes(i) && i <= curStep ? 'Payment pending' : i < curStep || curStep === 4 ? 'Done' : i === curStep ? 'Current' : '',
    state: (i < curStep || curStep === 4 ? 'done' : i === curStep ? 'cur' : '') as 'done' | 'cur' | '',
  }));
  const isDue = (trigger: string) => {
    const cp: Record<string, number> = { order: 0, production: 1, pre_delivery: 2 };
    return trigger in cp ? curStep >= cp[trigger] : order.lines.some(l => (l.delivered_qty || 0) > 0);
  };

  // just created, deposit not paid yet: the only action left is cancelling
  const newOrder = order.status === 'Waiting Deposit';

  return (
    <div className="erp-content" style={{ display: 'block', padding: '20px 24px 36px', overflowY: 'auto', flex: 1 }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <h1 style={{ fontSize: '21px', fontWeight: 700 }}>Order {order.order_number}</h1>
            <StatusBadge status={order.status} />
          </div>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {!newOrder && can('amend_order') && ['Confirmed', 'In Production'].includes(order.stage) && (
            <button type="button" className="erp-btn" style={{ backgroundColor: '#16a34a', borderColor: '#16a34a', color: '#ffffff' }} onClick={openAmend}>Amend order</button>
          )}
          {can('cancel_order') && order.stage !== 'Cancelled' && order.delivery_pct === 0 && (
            <button type="button" className="erp-btn" style={{ backgroundColor: '#dc2626', borderColor: '#dc2626', color: '#ffffff' }} onClick={() => setCancelOpen(true)}>Cancel order</button>
          )}
          {!newOrder && can('manage_production') && ['Waiting Deposit', 'Ready to Produce', 'In Production'].includes(order.status) && (
            <button type="button" className="erp-btn" disabled={busy || !!gate?.blocked} title={gate?.blocked ? gate.message : undefined} onClick={handleAdvanceStage}>
              {order.status === 'In Production' ? <CheckCircle2 size={14} /> : <Play size={14} />}
              {order.status === 'In Production' ? 'Mark Ready for Delivery' : 'Start Production'}
            </button>
          )}
          {!newOrder && can('manage_deliveries') && remainingToDeliver && (
            <button type="button" className="erp-btn" disabled={!!gate?.blocked} title={gate?.blocked ? gate.message : undefined} style={{ backgroundColor: '#16a34a', borderColor: '#16a34a', color: '#ffffff' }} onClick={openCreateDN}>
              <Truck size={14} /> Create Delivery Note
            </button>
          )}
        </div>
      </div>

      <DocumentFlowStepper steps={flowSteps} selected={selectedStep ?? undefined} onSelect={setSelectedStep} />

      <OrderStepDrawer
        key={selectedStep ?? -1}
        order={order}
        step={selectedStep === null ? null : STEP_DEFS[selectedStep]}
        isDue={isDue}
        onClose={closeStep}
        onChanged={async msg => { notify.success(msg); await load(); }}
      />

      {order.stage === 'Cancelled' && (
        <div style={{ marginBottom: '12px', color: 'var(--erp-text-error)', fontWeight: 600 }}>Cancelled: {order.cancel_reason}</div>
      )}
      {error && <div style={{ marginBottom: '12px', color: 'var(--erp-text-error)', fontWeight: 600 }}>{error}</div>}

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

    </div>
  );
};
