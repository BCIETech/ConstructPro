import React, { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { ArrowRight, GripVertical } from 'lucide-react';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { StatusBadge } from '../../components/StatusBadge';
import { FormDialog, FormField } from '../../components/FormDialog';
import { fmtDate, fmtMoney, todayYmd } from '../../../models/salesPhase1';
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

export const ProductionBoardView: React.FC = () => {
  const { role, currentUser, can, refreshNavCounts } = useAuth();
  const navigate = useNavigate();

  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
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
    setNotice(null);
    try {
      const res = await api.post<{ generated_invoices: Array<{ invoice_number: string }> }>(
        `/sales-orders/${orderId}/advance-stage`,
        {}
      );
      if (res.generated_invoices?.length && !isProdRole) {
        setNotice(`Production started · 50% invoice ${res.generated_invoices.map(i => i.invoice_number).join(', ')} issued.`);
      } else {
        setNotice('Order moved to next stage.');
      }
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
    setNotice(null);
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
    setNotice(null);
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
      setNotice('Delivery scheduled.');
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
    setNotice(null);
    try {
      const res = await api.post<{ generated_invoices: Array<{ invoice_number: string }> }>(
        `/delivery-notes/${confirmDnId}/confirm-delivered`,
        { received_by: receivedBy.trim(), delivered_date: deliveredDate }
      );
      setConfirmDnId(null);
      setConfirmOrderNumber('');
      setReceivedBy('');
      setSelectedOrder(null);
      setNotice(
        res.generated_invoices?.length && !isProdRole
          ? `Delivered · final invoice ${res.generated_invoices.map(i => i.invoice_number).join(', ')} issued.`
          : 'Delivery confirmed.'
      );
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
    setNotice(null);

    if (order.status === target) return;

    if (order.status === 'Waiting Deposit') {
      setError(`Deposit is not paid yet for ${order.order_number} – production cannot start until deposit is confirmed.`);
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
      if (scheduledDn) {
        await handleMarkOut(scheduledDn.id);
      } else {
        setSelectedOrder(null);
        setPlanOrder(order);
        setPlanAndDispatch(true);
        setDnDate(todayYmd());
      }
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
      {notice && <div style={{ marginBottom: '12px', color: '#16a34a', fontWeight: 400, flexShrink: 0 }}>{notice}</div>}

      {loading ? (
        <div style={{ color: 'var(--erp-text-muted)', padding: '24px' }}>Loading production board...</div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(5, minmax(215px, 1fr))',
            gap: '12px',
            flex: 1,
            minHeight: 0,
            alignItems: 'stretch',
            overflowX: 'auto',
          }}
        >
          {COLUMNS.map(col => {
            const colOrders = orders.filter(o => o.status === col);
            const isOver = dragOverCol === col;
            return (
              <div
                key={col}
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
                  padding: '10px',
                  height: '100%',
                  minHeight: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  overflowY: 'auto',
                  transition: 'background-color 0.15s ease, border-color 0.15s ease',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexShrink: 0 }}>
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
                    const depInv = o.invoices.find(i => i.milestone_trigger === 'order');
                    const scheduledDn = o.delivery_notes.find(d => d.status === 'Scheduled');
                    const outDn = o.delivery_notes.find(d => d.status === 'In Transit' || d.status === 'Out for Delivery');
                    const total = o.grand_total || 0;
                    const paidPct = total > 0 ? Math.round(((o.paid_amount || 0) / total) * 100) : 0;
                    const isDragging = draggingOrderId === o.id;

                    return (
                      <div
                        key={o.id}
                        draggable={canMoveCards && !busy}
                        onDragStart={e => {
                          setDraggingOrderId(o.id);
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragEnd={() => {
                          setDraggingOrderId(null);
                          setDragOverCol(null);
                        }}
                        onClick={() => setSelectedOrder(o)}
                        style={{
                          backgroundColor: 'var(--erp-surface)',
                          border: '1px solid var(--erp-border)',
                          borderRadius: '10px',
                          padding: '12px',
                          marginBottom: '10px',
                          cursor: 'pointer',
                          fontWeight: 400,
                          opacity: isDragging ? 0.5 : 1,
                          transition: 'border-color 0.15s ease, opacity 0.15s ease',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px', gap: '6px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            {canMoveCards && <GripVertical size={13} style={{ color: 'var(--erp-text-light)', flexShrink: 0 }} />}
                            {isProdRole ? (
                              <span style={{ fontFamily: 'var(--erp-mono-font)', fontWeight: 500 }}>{o.order_number}</span>
                            ) : (
                              <Link
                                to={`/orders/${o.id}`}
                                onClick={e => e.stopPropagation()}
                                style={{ fontFamily: 'var(--erp-mono-font)', color: 'var(--erp-primary)', fontWeight: 500 }}
                              >
                                {o.order_number}
                              </Link>
                            )}
                          </div>
                          <span style={{ color: 'var(--erp-text-muted)' }}>{o.salesperson || ''}</span>
                        </div>

                        <div style={{ fontWeight: 500, color: 'var(--erp-text-main)', margin: '6px 0 4px' }}>{o.customer_company || o.customer_name}</div>
                        <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)' }}>
                          {o.lines.map(l => `${l.quantity}× ${l.item_name_en.split(' – ')[0]}`).join(', ')}
                        </div>

                        {!isProdRole && (
                          <div style={{ fontSize: '12.5px', marginTop: '6px' }}>
                            <span style={{ fontWeight: 500 }}>{fmtMoney(total)}</span> · paid {paidPct}%
                          </div>
                        )}

                        {col === 'Waiting Deposit' && (
                          <div style={{ fontSize: '12px', color: '#dc2626', marginTop: '6px' }}>
                            Deposit not paid{depInv ? ` · due ${fmtDate(depInv.due_date)}` : ''}
                          </div>
                        )}
                        {col === 'In Production' && (
                          <div style={{ fontSize: '11.5px', color: 'var(--erp-text-muted)', marginTop: '6px' }}>
                            Started {fmtDate(o.prod_start_date)} · ready ~{fmtDate(o.ready_date)}
                          </div>
                        )}
                        {col === 'Ready for Delivery' && scheduledDn && (
                          <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)', marginTop: '6px' }}>
                            Delivery planned {fmtDate(scheduledDn.planned_date)}
                          </div>
                        )}
                        {col === 'Out for Delivery' && outDn && (
                          <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)', marginTop: '6px' }}>
                            {outDn.driver || '–'} · {outDn.vehicle || '–'}
                          </div>
                        )}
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
          const depInv = selectedOrder.invoices.find(i => i.milestone_trigger === 'order');
          const scheduledDn = selectedOrder.delivery_notes.find(d => d.status === 'Scheduled');
          const outDn = selectedOrder.delivery_notes.find(d => d.status === 'In Transit' || d.status === 'Out for Delivery');

          return (
            <>
              <div className="erp-modal-body" style={{ gap: '14px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '13px', color: 'var(--erp-text-muted)' }}>Current stage</span>
                  <StatusBadge status={selectedOrder.status} />
                </div>

                <div style={{ fontSize: '13px', color: 'var(--erp-text-muted)', lineHeight: 1.5 }}>
                  {selectedOrder.lines.map(l => `${l.quantity}× ${l.item_name_en.split(' – ')[0]}`).join(', ')}
                </div>

                <div style={{ borderTop: '1px solid var(--erp-border)', paddingTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--erp-text-muted)', textTransform: 'uppercase' }}>
                    Move stage
                  </div>

                  {selectedOrder.status === 'Waiting Deposit' && (
                    <>
                      <div style={{ fontSize: '13px', color: '#dc2626' }}>
                        Deposit must be paid before moving to production.
                      </div>
                      {!isProdRole && depInv && (
                        <button
                          type="button"
                          className="erp-btn"
                          style={{ justifyContent: 'space-between' }}
                          onClick={() => {
                            setSelectedOrder(null);
                            navigate({ to: `/invoices/${depInv.id}` });
                          }}
                        >
                          <span>Open deposit invoice ({depInv.invoice_number})</span>
                          <ArrowRight size={14} />
                        </button>
                      )}
                    </>
                  )}

                  {selectedOrder.status === 'Ready to Produce' && can('manage_production') && (
                    <button
                      type="button"
                      className="erp-btn erp-btn-primary"
                      style={{ justifyContent: 'space-between' }}
                      disabled={busy}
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
                      style={{ justifyContent: 'space-between' }}
                      disabled={busy}
                      onClick={() => moveOrderToStage(selectedOrder, 'Ready for Delivery')}
                    >
                      <span>Move to Ready for Delivery</span>
                      <ArrowRight size={14} />
                    </button>
                  )}

                  {selectedOrder.status === 'Ready for Delivery' && can('manage_deliveries') && (
                    <>
                      {!scheduledDn && (
                        <button
                          type="button"
                          className="erp-btn"
                          style={{ justifyContent: 'space-between' }}
                          disabled={busy}
                          onClick={() => {
                            setPlanOrder(selectedOrder);
                            setPlanAndDispatch(false);
                            setDnDate(todayYmd());
                            setSelectedOrder(null);
                          }}
                        >
                          <span>Schedule delivery note</span>
                          <ArrowRight size={14} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="erp-btn erp-btn-primary"
                        style={{ justifyContent: 'space-between' }}
                        disabled={busy}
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
                      style={{ justifyContent: 'space-between' }}
                      disabled={busy}
                      onClick={() => moveOrderToStage(selectedOrder, 'Delivered')}
                    >
                      <span>Move to Delivered</span>
                      <ArrowRight size={14} />
                    </button>
                  )}

                  {!canMoveCards && selectedOrder.status !== 'Waiting Deposit' && (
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
                    Open Sales Order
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
