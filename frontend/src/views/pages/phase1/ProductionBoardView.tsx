import { notify } from '../../../lib/notify';
import React, { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowRight, Calendar, GripVertical, Truck } from 'lucide-react';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { StatusBadge } from '../../components/StatusBadge';
import { Modal } from '../../components/Modal';
import { fmtDate, todayYmd } from '../../../models/salesPhase1';
import type { SalesOrder } from '../../../models/salesPhase1';

import { AppSelect } from '@/components/ui/app-select';
import { Input } from '@/components/ui/input';
const COLUMNS = [
  'Waiting Deposit',
  'Ready to Produce',
  'In Production',
  'Ready for Delivery',
  'Out for Delivery',
] as const;

type BoardColumn = (typeof COLUMNS)[number];

// Mirrors the API's optional payment_gate field (shared model type may lag behind).
interface PaymentGate {
  blocked: boolean;
  checkpoint: string;
  message: string;
  pending: { milestone_index: number; label: string; trigger: string; percent: number; amount: number | null; invoiced: boolean; invoice_ids: number[]; paid: number | null; balance: number | null }[];
}
const gateOf = (o: SalesOrder): PaymentGate | null => {
  const g = (o as any).payment_gate as PaymentGate | undefined;
  return g?.blocked ? g : null;
};
const money = (n: number | null | undefined) => (n == null ? null : `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
// One row per line: item name left, quantity right.
const ItemRows: React.FC<{ order: SalesOrder; max?: number; prices?: boolean }> = ({ order, max, prices }) => {
  const shown = max ? order.lines.slice(0, max) : order.lines;
  const rest = order.lines.length - shown.length;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
      {shown.map((l, i) => (
        <div key={l.id ?? i} style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', fontSize: '12px', lineHeight: 1.4 }}>
          <span style={{ color: 'var(--erp-text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }} title={l.item_name_en}>
            {l.item_name_en.split(' – ')[0]}
          </span>
          <span style={{ color: 'var(--erp-text-main)', fontWeight: 500, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
            {l.quantity}{l.uom && <span style={{ color: 'var(--erp-text-muted)', fontWeight: 400 }}> {l.uom}</span>}
            {prices && l.line_amount != null && <span style={{ display: 'inline-block', minWidth: '84px', textAlign: 'right' }}>{money(l.line_amount)}</span>}
          </span>
        </div>
      ))}
      {rest > 0 && <span style={{ fontSize: '11.5px', color: 'var(--erp-text-light)' }}>+{rest} more</span>}
    </div>
  );
};

export const ProductionBoardView: React.FC = () => {
  const { role, currentUser, can, refreshNavCounts } = useAuth();
  const navigate = useNavigate();

  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Drag-and-drop state
  const [draggingOrderId, setDraggingOrderId] = useState<number | null>(null);
  const [dragOverCol, setDragOverCol] = useState<BoardColumn | null>(null);

  // Click-to-move modal state
  const [selectedOrder, setSelectedOrder] = useState<SalesOrder | null>(null);

  // Plan delivery modal (optional auto-dispatch when dragged directly to Out for Delivery)
  const [planOrder, setPlanOrder] = useState<SalesOrder | null>(null);
  const [planAndDispatch, setPlanAndDispatch] = useState(false);
  const [dnDate, setDnDate] = useState(todayYmd());
  const [dnDriver, setDnDriver] = useState('Vannak');
  const [dnVehicle, setDnVehicle] = useState('2BA-4521');

  // Confirm delivered modal
  const [confirmDnId, setConfirmDnId] = useState<number | null>(null);
  const [confirmOrderNumber, setConfirmOrderNumber] = useState<string>('');
  const [receivedBy, setReceivedBy] = useState('');
  const [deliveredDate, setDeliveredDate] = useState(todayYmd());

  const isProdRole = role === 'Project Manager';
  const canMoveCards = can('manage_production') || can('manage_deliveries');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.get<SalesOrder[]>('/sales-orders/');
      setOrders(list);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, currentUser?.username]);

  const handleAdvance = async (orderId: number) => {
    setBusy(true);
    setError(null);
    try {
      await api.post(`/sales-orders/${orderId}/advance-stage`, {});
      notify.success('Order moved to next stage.');
      setSelectedOrder(null);
      await refreshNavCounts();
      await load();
    } catch (e: any) {
      setError(e.message || 'Unable to update status.');
    } finally {
      setBusy(false);
    }
  };

  const handleMarkOut = async (dnId: number) => {
    setBusy(true);
    setError(null);
    try {
      await api.post(`/delivery-notes/${dnId}/out-for-delivery`, {});
      setSelectedOrder(null);
      await refreshNavCounts();
      navigate({ to: `/deliveries/${dnId}` });
    } catch (e: any) {
      setError(e.message || 'Unable to update delivery.');
    } finally {
      setBusy(false);
    }
  };

  const handlePlanDelivery = async () => {
    if (!planOrder) return;
    const lines = planOrder.lines
      .filter(l => l.id && l.quantity - (l.delivered_qty || 0) > 0)
      .map(l => ({ sales_order_line_id: l.id!, quantity: l.quantity - (l.delivered_qty || 0) }));
    if (!lines.length) return;
    setBusy(true);
    setError(null);
    try {
      const created = await api.post<{ id: number }>('/delivery-notes/', {
        sales_order_id: planOrder.id,
        planned_date: dnDate,
        driver: dnDriver,
        vehicle: dnVehicle,
        lines,
      });
      if (planAndDispatch && created?.id) {
        await api.post(`/delivery-notes/${created.id}/out-for-delivery`, {});
        setPlanOrder(null);
        setPlanAndDispatch(false);
        setSelectedOrder(null);
        await refreshNavCounts();
        navigate({ to: `/deliveries/${created.id}` });
        return;
      }
      notify.success('Delivery scheduled.');
      setPlanOrder(null);
      setPlanAndDispatch(false);
      setSelectedOrder(null);
      await refreshNavCounts();
      await load();
    } catch (e: any) {
      setError(e.message || 'Unable to schedule delivery.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelivered = async () => {
    if (!confirmDnId || !receivedBy.trim()) {
      setError('Please enter who received the goods.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.post(
        `/delivery-notes/${confirmDnId}/confirm-delivered`,
        { received_by: receivedBy.trim(), delivered_date: deliveredDate }
      );
      setConfirmDnId(null);
      setConfirmOrderNumber('');
      setReceivedBy('');
      setSelectedOrder(null);
      notify.success('Delivery confirmed.');
      await refreshNavCounts();
      await load();
    } catch (e: any) {
      setError(e.message || 'Unable to confirm delivery.');
    } finally {
      setBusy(false);
    }
  };

  const moveOrderToStage = async (order: SalesOrder, target: BoardColumn | 'Delivered') => {
    setError(null);

    if (order.status === target) return;

    const gate = gateOf(order);
    if (order.status === 'Waiting Deposit' || gate) {
      setError(gate?.message || `Payment is pending for ${order.order_number} – production cannot start until it is paid in full.`);
      return;
    }

    if (order.status === 'Ready to Produce' && target === 'In Production') {
      if (!can('manage_production')) {
        setError('You do not have permission to start production.');
        return;
      }
      await handleAdvance(order.id);
      return;
    }

    if (order.status === 'In Production' && target === 'Ready for Delivery') {
      if (!can('manage_production')) {
        setError('You do not have permission to update production status.');
        return;
      }
      await handleAdvance(order.id);
      return;
    }

    if (order.status === 'Ready for Delivery' && target === 'Out for Delivery') {
      if (!can('manage_deliveries')) {
        setError('You do not have permission to dispatch deliveries.');
        return;
      }
      const scheduledDn = order.delivery_notes.find(d => d.status === 'Scheduled');
      if (!scheduledDn) {
        setError(`Create a delivery note for ${order.order_number} before moving it to Out for Delivery.`);
        return;
      }
      await handleMarkOut(scheduledDn.id);
      return;
    }

    if (order.status === 'Out for Delivery' && target === 'Delivered') {
      if (!can('manage_deliveries')) {
        setError('You do not have permission to confirm delivery.');
        return;
      }
      const outDn = order.delivery_notes.find(d => d.status === 'In Transit' || d.status === 'Out for Delivery');
      if (outDn) {
        setSelectedOrder(null);
        setConfirmDnId(outDn.id);
        setConfirmOrderNumber(order.order_number);
        setDeliveredDate(todayYmd());
      }
      return;
    }

    setError(`Move ${order.order_number} step by step to the next stage.`);
  };

  const handleDropOnColumn = async (col: BoardColumn) => {
    setDragOverCol(null);
    if (!draggingOrderId) return;
    const order = orders.find(o => o.id === draggingOrderId);
    setDraggingOrderId(null);
    if (!order || order.status === col) return;
    await moveOrderToStage(order, col);
  };

  return (
    <div
      className="erp-content"
      style={{
        padding: '20px 24px',
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      {error && <div style={{ marginBottom: '12px', color: 'var(--erp-text-error)', fontWeight: 400, flexShrink: 0 }}>{error}</div>}

      {loading ? (
        <div style={{ color: 'var(--erp-text-muted)', padding: '24px' }}>Loading production board...</div>
      ) : (
        <div
          className="[scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
            // Root cause of the overflow: the implicit grid row was `auto`, so it grew to the tallest
            // column's content instead of the container height; a bounded row lets columns scroll.
            gridTemplateRows: 'minmax(0, 1fr)',
            gap: '12px',
            flex: 1,
            minHeight: 0,
            overflowX: 'auto',
            overflowY: 'hidden',
          }}
        >
          {COLUMNS.map(col => {
            const colOrders = orders.filter(o => o.status === col);
            const isOver = dragOverCol === col;
            return (
              <div
                key={col}
                className="[scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                onDragOver={e => {
                  if (!canMoveCards || !draggingOrderId) return;
                  e.preventDefault();
                  if (dragOverCol !== col) setDragOverCol(col);
                }}
                onDragLeave={() => {
                  if (dragOverCol === col) setDragOverCol(null);
                }}
                onDrop={e => {
                  e.preventDefault();
                  handleDropOnColumn(col);
                }}
                style={{
                  backgroundColor: isOver ? '#e0f2fe' : '#eef2f7',
                  border: isOver ? '1.5px dashed var(--erp-primary)' : '1.5px solid transparent',
                  borderRadius: '12px',
                  padding: '0 10px 10px',
                  minHeight: 0,
                  minWidth: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  overflowY: 'auto',
                  overscrollBehavior: 'contain',
                  transition: 'background-color 0.15s ease, border-color 0.15s ease',
                }}
              >
                <div style={{ position: 'sticky', top: 0, zIndex: 1, backgroundColor: isOver ? '#e0f2fe' : '#eef2f7', display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', flexShrink: 0 }}>
                  <StatusBadge status={col} />
                  <span style={{ fontSize: '12.5px', fontWeight: 500, color: 'var(--erp-text-muted)' }}>{colOrders.length}</span>
                </div>

                {colOrders.length === 0 ? (
                  <div
                    style={{
                      flex: 1,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '12.5px',
                      color: 'var(--erp-text-muted)',
                    }}
                  >
                    Empty
                  </div>
                ) : (
                  colOrders.map(o => {
                    const gate = gateOf(o);
                    const scheduledDn = o.delivery_notes.find(d => d.status === 'Scheduled');
                    const outDn = o.delivery_notes.find(d => d.status === 'In Transit' || d.status === 'Out for Delivery');
                    const isDragging = draggingOrderId === o.id;
                    const isSelected = selectedOrder?.id === o.id;
                    const keyDate = o.ready_date || o.requested_delivery_date;
                    const overdue = !!keyDate && keyDate.slice(0, 10) < todayYmd() && col !== 'Out for Delivery';
                    const dPct = Math.min(100, Math.round(o.delivery_pct || 0));

                    return (
                      <div
                        key={o.id}
                        role="button"
                        tabIndex={0}
                        // blocked orders can't be picked up at all – the PM waits for Sales to collect the payment
                        draggable={canMoveCards && !busy && !gate && !(col === 'Ready for Delivery' && !scheduledDn)}
                        title={gate ? gate.message : undefined}
                        onDragStart={e => {
                          setDraggingOrderId(o.id);
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragEnd={() => {
                          setDraggingOrderId(null);
                          setDragOverCol(null);
                        }}
                        onClick={() => setSelectedOrder(o)}
                        onKeyDown={e => {
                          if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                            e.preventDefault();
                            setSelectedOrder(o);
                          }
                        }}
                        className="pb-card"
                        style={{
                          backgroundColor: 'var(--erp-surface)',
                          border: `1px solid ${isSelected ? 'var(--erp-primary)' : 'var(--erp-border)'}`,
                          borderRadius: '10px',
                          padding: '10px 12px',
                          marginBottom: '8px',
                          flexShrink: 0,
                          cursor: 'pointer',
                          opacity: isDragging ? 0.5 : 1,
                          boxShadow: isSelected ? '0 0 0 2px rgba(37,99,235,0.15)' : '0 1px 2px rgba(15,23,42,0.04)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '6px',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                          <span
                            title={gate?.message}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '11.5px', fontWeight: 500, color: 'var(--erp-text-main)', backgroundColor: '#f1f5f9', padding: '2px 8px', borderRadius: '6px', minWidth: 0 }}
                          >
                            <span style={{ width: 7, height: 7, borderRadius: '50%', flexShrink: 0, backgroundColor: gate ? '#f59e0b' : 'var(--erp-primary)' }} />
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {gate ? 'Waiting payment' : col}
                            </span>
                          </span>
                          {canMoveCards && !gate && <GripVertical size={13} style={{ color: 'var(--erp-text-light)', flexShrink: 0 }} />}
                        </div>

                        <div style={{ fontWeight: 600, fontSize: '14px', color: 'var(--erp-text-main)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={o.customer_company || o.customer_name}>
                          {o.customer_company || o.customer_name}
                        </div>
                        <ItemRows order={o} max={4} />

                        {keyDate && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11.5px', fontWeight: overdue ? 600 : 400, color: overdue ? '#dc2626' : 'var(--erp-text-muted)' }}>
                            <Calendar size={12} />
                            {overdue ? 'Overdue · ' : ''}{fmtDate(keyDate)}
                          </div>
                        )}
                        {col === 'Ready for Delivery' && scheduledDn && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11.5px', color: 'var(--erp-text-muted)' }}><Truck size={12} />Planned {fmtDate(scheduledDn.planned_date)}</div>
                        )}
                        {col === 'Out for Delivery' && outDn && (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11.5px', color: 'var(--erp-text-muted)' }}><Truck size={12} />{outDn.driver || '–'} · {outDn.vehicle || '–'}</div>
                        )}

                        {dPct > 0 && dPct < 100 && (
                          <div title={`${dPct}% delivered`}>
                            <div style={{ height: '5px', borderRadius: '3px', backgroundColor: 'var(--erp-border)', overflow: 'hidden' }}>
                              <div style={{ width: `${dPct}%`, height: '100%', backgroundColor: '#10b981' }} />
                            </div>
                            <div style={{ fontSize: '11px', color: 'var(--erp-text-muted)', marginTop: '2px' }}>{dPct}% delivered</div>
                          </div>
                        )}

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', marginTop: '4px', paddingTop: '8px', borderTop: '1px solid var(--erp-border)' }}>
                          {isProdRole ? (
                            <span style={{ fontFamily: 'var(--erp-mono-font)', fontSize: '12px', color: 'var(--erp-text-muted)' }}>{o.order_number}</span>
                          ) : (
                            <Link
                              to={`/orders/${o.id}`}
                              onClick={e => e.stopPropagation()}
                              style={{ fontFamily: 'var(--erp-mono-font)', color: 'var(--erp-text-muted)', fontSize: '12px' }}
                            >
                              {o.order_number}
                            </Link>
                          )}
                          {o.salesperson && (
                            <span
                              title={o.salesperson}
                              style={{ width: 22, height: 22, borderRadius: '50%', backgroundColor: '#e2e8f0', color: 'var(--erp-text-main)', fontSize: '10.5px', fontWeight: 600, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
                            >
                              {o.salesperson.trim().charAt(0).toUpperCase()}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Click-to-Move Stage Modal */}
      <Modal
        isOpen={Boolean(selectedOrder)}
        onClose={() => setSelectedOrder(null)}
        title={selectedOrder ? `${selectedOrder.order_number} – ${selectedOrder.customer_company || selectedOrder.customer_name}` : ''}
        maxWidth="540px"
      >
        {selectedOrder && (() => {
          const gate = gateOf(selectedOrder);
          const scheduledDn = selectedOrder.delivery_notes.find(d => d.status === 'Scheduled');
          const outDn = selectedOrder.delivery_notes.find(d => d.status === 'In Transit' || d.status === 'Out for Delivery');

          return (
            <>
              <div className="erp-modal-body" style={{ gap: '14px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '13px', color: 'var(--erp-text-muted)' }}>Current stage</span>
                  <StatusBadge status={selectedOrder.status} />
                </div>

                {(() => {
                  const keyDate = selectedOrder.ready_date || selectedOrder.requested_delivery_date;
                  const overdue = !!keyDate && keyDate.slice(0, 10) < todayYmd() && selectedOrder.status !== 'Out for Delivery';
                  return keyDate ? (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '13px' }}>
                      <span style={{ color: 'var(--erp-text-muted)' }}>{selectedOrder.ready_date ? 'Ready date' : 'Due date'}</span>
                      <b style={{ color: overdue ? '#dc2626' : undefined }}>{overdue ? 'Overdue · ' : ''}{fmtDate(keyDate)}</b>
                    </div>
                  ) : null;
                })()}
                {scheduledDn && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '13px' }}>
                    <span style={{ color: 'var(--erp-text-muted)' }}>Planned delivery</span>
                    <b>{fmtDate(scheduledDn.planned_date)}</b>
                  </div>
                )}

                <ItemRows order={selectedOrder} prices />

                {selectedOrder.grand_total != null && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', borderTop: '1px dashed var(--erp-border)', paddingTop: '10px', fontSize: '12.5px' }}>
                    <div><div style={{ color: 'var(--erp-text-muted)' }}>Order total</div><b>{money(selectedOrder.grand_total)}</b></div>
                    <div><div style={{ color: 'var(--erp-text-muted)' }}>Paid</div><b style={{ color: '#16a34a' }}>{money(selectedOrder.paid_amount ?? 0)}</b></div>
                    <div><div style={{ color: 'var(--erp-text-muted)' }}>Balance</div><b>{money(selectedOrder.balance_amount ?? 0)}</b></div>
                  </div>
                )}

                <div style={{ borderTop: '1px solid var(--erp-border)', paddingTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {selectedOrder.status === 'Ready for Delivery' && can('manage_deliveries') && !scheduledDn && (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                      <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--erp-text-muted)', textTransform: 'uppercase' }}>
                        Delivery note
                      </div>
                      <button
                        type="button"
                        className="erp-btn"
                        style={{ padding: '6px 12px', fontSize: '13px', backgroundColor: '#eef2f7' }}
                        disabled={busy || !!gate}
                        onClick={() => {
                          setPlanOrder(selectedOrder);
                          setPlanAndDispatch(false);
                          setDnDate(todayYmd());
                          setSelectedOrder(null);
                        }}
                      >
                        Create delivery note
                      </button>
                    </div>
                  )}

                  {!(selectedOrder.status === 'Ready for Delivery' && !scheduledDn) && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                    <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--erp-text-muted)', textTransform: 'uppercase' }}>
                      Move stage
                    </div>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  {selectedOrder.status === 'Ready to Produce' && can('manage_production') && (
                    <button
                      type="button"
                      className="erp-btn erp-btn-primary"
                      style={{ gap: '8px', padding: '6px 12px', fontSize: '13px' }}
                      disabled={busy || !!gate}
                      onClick={() => moveOrderToStage(selectedOrder, 'In Production')}
                    >
                      <span>Move to In Production</span>
                      <ArrowRight size={14} />
                    </button>
                  )}

                  {selectedOrder.status === 'In Production' && can('manage_production') && (
                    <button
                      type="button"
                      className="erp-btn erp-btn-primary"
                      style={{ gap: '8px', padding: '6px 12px', fontSize: '13px' }}
                      disabled={busy || !!gate}
                      onClick={() => moveOrderToStage(selectedOrder, 'Ready for Delivery')}
                    >
                      <span>Move to Ready for Delivery</span>
                      <ArrowRight size={14} />
                    </button>
                  )}

                  {selectedOrder.status === 'Ready for Delivery' && can('manage_deliveries') && scheduledDn && (
                    <>
                      <button
                        type="button"
                        className="erp-btn erp-btn-primary"
                        style={{ gap: '8px', padding: '6px 12px', fontSize: '13px' }}
                        disabled={busy || !!gate}
                        onClick={() => moveOrderToStage(selectedOrder, 'Out for Delivery')}
                      >
                        <span>Move to Out for Delivery</span>
                        <ArrowRight size={14} />
                      </button>
                    </>
                  )}

                  {selectedOrder.status === 'Out for Delivery' && outDn && can('manage_deliveries') && (
                    <button
                      type="button"
                      className="erp-btn erp-btn-primary"
                      style={{ gap: '8px', padding: '6px 12px', fontSize: '13px' }}
                      disabled={busy}
                      onClick={() => moveOrderToStage(selectedOrder, 'Delivered')}
                    >
                      <span>Move to Delivered</span>
                      <ArrowRight size={14} />
                    </button>
                  )}

                    </div>
                  </div>
                  )}

                  {gate && (
                    <div style={{ border: '1px solid var(--erp-border)', borderRadius: '10px', overflow: 'hidden' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 12px', backgroundColor: '#f8fafc' }}>
                        <span style={{ width: 7, height: 7, borderRadius: '50%', backgroundColor: '#f59e0b', flexShrink: 0 }} />
                        <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--erp-text-main)' }}>Waiting for payment</span>
                        <span style={{ fontSize: '12px', color: 'var(--erp-text-muted)', marginLeft: 'auto' }}>Required before production</span>
                      </div>
                      {gate.pending.map(p => (
                        <div key={p.milestone_index} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', padding: '10px 12px', borderTop: '1px solid var(--erp-border)' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
                            <span style={{ fontSize: '13px', color: 'var(--erp-text-main)' }}>{p.label.split(' – ')[0]}</span>
                            <span style={{ fontSize: '11.5px', color: 'var(--erp-text-muted)' }}>
                              {p.invoiced ? 'Invoiced · awaiting payment' : 'Invoice not issued yet'}
                            </span>
                          </div>
                          <div style={{ textAlign: 'right', flexShrink: 0 }}>
                            <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--erp-text-main)' }}>{money(p.balance ?? p.amount) || '–'}</div>
                            {p.amount != null && p.balance != null && p.balance !== p.amount && (
                              <div style={{ fontSize: '11.5px', color: 'var(--erp-text-muted)' }}>of {money(p.amount)}</div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {!canMoveCards && !gate && (
                    <div style={{ fontSize: '13px', color: 'var(--erp-text-muted)' }}>
                      View-only for your current role.
                    </div>
                  )}
                </div>
              </div>

              <div className="erp-modal-footer">
                {!isProdRole && (
                  <button
                    type="button"
                    className="erp-btn"
                    onClick={() => {
                      const id = selectedOrder.id;
                      setSelectedOrder(null);
                      navigate({ to: `/orders/${id}` });
                    }}
                  >
                    Open Order
                  </button>
                )}
                <button type="button" className="erp-btn" onClick={() => setSelectedOrder(null)}>
                  Close
                </button>
              </div>
            </>
          );
        })()}
      </Modal>

      {/* Plan Delivery Modal */}
      <Modal
        isOpen={Boolean(planOrder)}
        onClose={() => {
          setPlanOrder(null);
          setPlanAndDispatch(false);
        }}
        title={`${planAndDispatch ? 'Dispatch Delivery' : 'Plan Delivery'} – ${planOrder?.order_number || ''}`}
        maxWidth="540px"
      >
        <div className="erp-modal-body">
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '6px' }}>Delivery date</label>
            <Input className="erp-input" type="date" value={dnDate} onChange={e => setDnDate(e.target.value)} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '6px' }}>Driver</label>
            <AppSelect className="erp-input" placeholder="Select driver" value={dnDriver} onChange={e => setDnDriver(e.target.value)}>
              <option>Vannak</option>
              <option>Pisey</option>
              <option>Customer pick-up</option>
            </AppSelect>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '6px' }}>Vehicle</label>
            <AppSelect className="erp-input" placeholder="Select vehicle" value={dnVehicle} onChange={e => setDnVehicle(e.target.value)}>
              <option>2BA-4521</option>
              <option>2AT-1180</option>
              <option>–</option>
            </AppSelect>
          </div>
        </div>
        <div className="erp-modal-footer">
          <button
            type="button"
            className="erp-btn"
            onClick={() => {
              setPlanOrder(null);
              setPlanAndDispatch(false);
            }}
          >
            Cancel
          </button>
          <button type="button" className="erp-btn erp-btn-primary" disabled={busy} onClick={handlePlanDelivery}>
            {busy ? 'Saving...' : planAndDispatch ? 'Create & Out for Delivery' : 'Create Delivery Note'}
          </button>
        </div>
      </Modal>

      {/* Confirm Delivered Modal */}
      <Modal
        isOpen={Boolean(confirmDnId)}
        onClose={() => {
          setConfirmDnId(null);
          setConfirmOrderNumber('');
        }}
        title={`Confirm Delivery${confirmOrderNumber ? ` – ${confirmOrderNumber}` : ''}`}
        maxWidth="540px"
      >
        <div className="erp-modal-body">
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '6px' }}>Received by (name) *</label>
            <Input
              className="erp-input"
              placeholder="Enter recipient name"
              value={receivedBy}
              onChange={e => setReceivedBy(e.target.value)}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '6px' }}>Delivered date</label>
            <Input className="erp-input" type="date" value={deliveredDate} onChange={e => setDeliveredDate(e.target.value)} />
          </div>
        </div>
        <div className="erp-modal-footer">
          <button
            type="button"
            className="erp-btn"
            onClick={() => {
              setConfirmDnId(null);
              setConfirmOrderNumber('');
            }}
          >
            Cancel
          </button>
          <button type="button" className="erp-btn erp-btn-primary" disabled={busy} onClick={handleConfirmDelivered}>
            {busy ? 'Confirming...' : 'Confirm Delivered'}
          </button>
        </div>
      </Modal>
    </div>
  );
};
