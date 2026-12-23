import { notify, useErrorToast } from '../../../lib/notify';
import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, useParams } from '@tanstack/react-router';
import { Truck, Play, CheckCircle2 } from 'lucide-react';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { StatusBadge } from '../../components/StatusBadge';
import { DocumentFlowStepper } from '../../components/DocumentFlowStepper';
import { FormDialog, FormField } from '../../components/FormDialog';
import { ReasonModal } from '../../components/ReasonModal';
import { OrderStepDrawer, stepTrigger } from '../../components/OrderStepDrawer';
import { contactText, fmtDate, fmtMoney, fmtProfit, todayYmd } from '../../../models/salesPhase1';
import type { SalesOrder } from '../../../models/salesPhase1';

import { AppSelect } from '@/components/ui/app-select';
import { Input } from '@/components/ui/input';
import { DatePicker } from '@/components/ui/date-picker';
export const SalesOrderDetailView: React.FC = () => {
  const { orderId } = useParams({ strict: false }) as { orderId: string };
  const navigate = useNavigate();
  const { can, refreshNavCounts, role, currentUser } = useAuth();

  const [order, setOrder] = useState<SalesOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useErrorToast(order ? error : null, setError);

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
  }, [load, currentUser?.username]); // refetch on user switch: cost is only sent to the Owner

  const saveCost = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!order) return;
    const raw = String(new FormData(e.currentTarget).get('total_cost') ?? '').trim();
    setBusy(true);
    setError(null);
    try {
      setOrder(await api.put<SalesOrder>(`/sales-orders/${order.id}/cost`, { total_cost: raw === '' ? null : Number(raw) }));
      notify.success(raw === '' ? 'Order cost cleared.' : 'Order cost saved.');
    } catch (err: any) {
      setError(err.message || 'Unable to save the cost.');
    } finally {
      setBusy(false);
    }
  };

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

  const profit = order.total_cost == null ? null : Math.round(((order.net_total ?? 0) - order.total_cost) * 100) / 100;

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
  // deposit paid: the bar moves on to production even though the PM has not pressed Start yet
  const shownStep = order.status === 'Ready to Produce' ? 1 : curStep;
  const stepOwes = (i: number) => (gate?.pending || []).find(p => STEP_DEFS[i].triggers.includes(stepTrigger(p, order.schedule)));
  const stepText = (i: number) => {
    const owed = i <= curStep + 1 ? stepOwes(i) : undefined;
    if (owed) return `Waiting ${owed.percent}% payment`;
    if (i < shownStep || curStep === 4) return 'Done';
    if (i > shownStep) return '';
    return order.status === 'Ready to Produce' ? 'Ready to start' : 'Current';
  };
  const flowSteps = STEP_DEFS.map((d, i) => ({
    title: d.title,
    subtitle: stepText(i),
    state: (i < shownStep || curStep === 4 ? 'done' : i === shownStep ? 'cur' : '') as 'done' | 'cur' | '',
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
          {can('cancel_order') && order.stage !== 'Cancelled' && order.delivery_pct === 0 && (
            <button type="button" className="erp-btn" style={{ backgroundColor: '#dc2626', borderColor: '#dc2626', color: '#ffffff' }} onClick={() => setCancelOpen(true)}>Cancel order</button>
          )}
          {!newOrder && can('manage_production') && ['Waiting Deposit', 'Ready to Produce', 'In Production'].includes(order.status) && (
            <button type="button" className="erp-btn" disabled={busy || !!gate?.blocked} title={gate?.blocked ? gate.message : undefined} style={order.status === 'In Production' ? { backgroundColor: '#16a34a', borderColor: '#16a34a', color: '#ffffff' } : undefined} onClick={handleAdvanceStage}>
              {order.status === 'In Production' ? <CheckCircle2 size={14} /> : <Play size={14} />}
              {order.status === 'In Production' ? 'Mark Ready for Delivery' : 'Start Production'}
            </button>
          )}
          {['Ready for Delivery', 'Partially Delivered'].includes(order.status) && can('manage_deliveries') && remainingToDeliver && (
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
                        {l.item_name_en !== l.item_name_kh && l.item_name_en}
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
              Customer
            </div>
            <div>{order.customer_name}</div>
            {order.customer_company && <div style={{ fontSize: '12.5px', color: 'var(--erp-text-muted)' }}>{order.customer_company}</div>}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px 16px', marginTop: '12px', fontSize: '13px' }}>
              {[
                order.contacts.length
                  ? ['Person(s) in charge', order.contacts.map(c => <div key={c.id}>{contactText(c)}</div>)] as const
                  : ['Phone', order.customer_phone] as const,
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
                ...(order.vat_enabled ? [[`VAT (${order.vat_percent ?? 10}%)`, fmtMoney(order.vat_amount), undefined] as const] : []),
              ].map(([label, value, color]) => (
                <div key={label} style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>{label}</span>
                  <span style={{ color }}>{value}</span>
                </div>
              ))}
              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--erp-border)', paddingTop: '10px', fontWeight: 800, fontSize: '17px' }}>
                <span>Grand total</span>
                <span style={{ fontWeight: 400 }}>{fmtMoney(order.grand_total)}</span>
              </div>
            </div>
          </div>

          <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
            <div style={{ fontWeight: 700, marginBottom: '10px' }}>Money</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '6px 12px', fontSize: '14px' }}>
              <span>Order total</span>
              <span>{fmtMoney(order.grand_total)}</span>
              <span>Paid</span>
              <span style={{ color: '#16a34a' }}>{fmtMoney(order.paid_amount)}</span>
              <span style={{ fontWeight: 800, fontSize: '16px', borderTop: '1px solid var(--erp-border)', paddingTop: '8px' }}>Balance</span>
              <span style={{ fontSize: '16px', borderTop: '1px solid var(--erp-border)', paddingTop: '8px' }}>
                {fmtMoney(order.balance_amount)}
              </span>
            </div>
          </div>

          {role === 'Owner' && (
            <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
              <div style={{ fontWeight: 700, marginBottom: '10px' }}>
                Cost &amp; profit <span style={{ fontWeight: 400, fontSize: '12px', color: 'var(--erp-text-muted)' }}>Owner only</span>
              </div>
              <form key={`${order.id}-${order.total_cost}`} onSubmit={saveCost} style={{ display: 'flex', gap: '8px' }}>
                <Input type="number" name="total_cost" min={0} step="0.01" defaultValue={order.total_cost ?? ''} placeholder="not set" aria-label="Total cost (materials, labour, transport, installation)" />
                <button type="submit" className="erp-btn" disabled={busy}>Save</button>
              </form>
              <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)', margin: '6px 0 10px' }}>
                Total cost: materials, labour, transport, installation. Leave empty to clear.
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '6px 12px', fontSize: '14px' }}>
                <span>Net total (excl. VAT)</span>
                <span>{fmtMoney(order.net_total)}</span>
                <span>Profit</span>
                <span style={{ color: profit != null && profit < 0 ? '#dc2626' : undefined }}>{profit == null ? 'not set' : fmtProfit(profit)}</span>
                <span>Margin</span>
                <span style={{ color: profit != null && profit < 0 ? '#dc2626' : undefined }}>
                  {profit == null || !order.net_total ? '–' : `${((profit / order.net_total) * 100).toFixed(1)}%`}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      <ReasonModal
        isOpen={cancelOpen}
        title={`Cancel ${order.order_number}`}
        hint="Unpaid amounts on this order will be cancelled. Orders with payments received can only be cancelled by the Owner."
        confirmText="Cancel order"
        danger
        onClose={() => setCancelOpen(false)}
        onSubmit={async reason => {
          await api.post(`/sales-orders/${order.id}/cancel`, { reason });
          await refreshNavCounts();
          await load();
        }}
      />


      {dnModalOpen && (
        <FormDialog
          isOpen
          onClose={() => setDnModalOpen(false)}
          title={`Create Delivery Note – ${order.order_number}`}
          columns={3}
          maxWidth="820px"
          expandable
          saving={busy}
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
