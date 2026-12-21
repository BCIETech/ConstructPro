import React, { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { Play, Truck, Check } from 'lucide-react';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { StatusBadge } from '../../components/StatusBadge';
import { Modal } from '../../components/Modal';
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

export const ProductionBoardView: React.FC = () => {
  const { role, currentUser, can, refreshNavCounts } = useAuth();
  const navigate = useNavigate();

  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Plan delivery modal
  const [planOrder, setPlanOrder] = useState<SalesOrder | null>(null);
  const [dnDate, setDnDate] = useState(todayYmd());
  const [dnDriver, setDnDriver] = useState('Vannak');
  const [dnVehicle, setDnVehicle] = useState('2BA-4521');

  // Confirm delivered modal
  const [confirmDnId, setConfirmDnId] = useState<number | null>(null);
  const [receivedBy, setReceivedBy] = useState('');
  const [deliveredDate, setDeliveredDate] = useState(todayYmd());

  const isProdRole = role === 'Project Manager';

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
        setNotice('Order status updated.');
      }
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
      setNotice('Marked Out for Delivery.');
      await refreshNavCounts();
      await load();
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
      await api.post('/delivery-notes/', {
        sales_order_id: planOrder.id,
        planned_date: dnDate,
        driver: dnDriver,
        vehicle: dnVehicle,
        lines,
      });
      setPlanOrder(null);
      setNotice('Delivery scheduled.');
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
      const res = await api.post<{ generated_invoices: Array<{ invoice_number: string }> }>(
        `/delivery-notes/${confirmDnId}/confirm-delivered`,
        { received_by: receivedBy.trim(), delivered_date: deliveredDate }
      );
      setConfirmDnId(null);
      setReceivedBy('');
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

  return (
    <div className="erp-content" style={{ padding: '20px 24px', overflowY: 'auto', flex: 1 }}>
      <div style={{ marginBottom: '16px' }}>
        <h1 style={{ fontSize: '21px', fontWeight: 700 }}>{isProdRole ? 'Production Board' : 'Production Status'}</h1>
        <p style={{ color: 'var(--erp-text-muted)', marginTop: '4px' }}>
          Workshop updates: start production → ready for delivery → out for delivery → delivered.
        </p>
      </div>

      {error && <div style={{ marginBottom: '12px', color: 'var(--erp-text-error)', fontWeight: 600 }}>{error}</div>}
      {notice && <div style={{ marginBottom: '12px', color: '#16a34a', fontWeight: 600 }}>{notice}</div>}

      {loading ? (
        <div style={{ color: 'var(--erp-text-muted)', padding: '24px' }}>Loading production board...</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(215px, 1fr))', gap: '12px', overflowX: 'auto' }}>
          {COLUMNS.map(col => {
            const colOrders = orders.filter(o => o.status === col);
            return (
              <div
                key={col}
                style={{
                  backgroundColor: '#eef2f7',
                  borderRadius: '12px',
                  padding: '10px',
                  minHeight: '360px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                  <StatusBadge status={col} />
                  <b style={{ fontSize: '12.5px' }}>{colOrders.length}</b>
                </div>

                {colOrders.length === 0 ? (
                  <div style={{ fontSize: '12.5px', color: 'var(--erp-text-muted)', padding: '6px' }}>Empty</div>
                ) : (
                  colOrders.map(o => {
                    const depInv = o.invoices.find(i => i.milestone_trigger === 'order');
                    const scheduledDn = o.delivery_notes.find(d => d.status === 'Scheduled');
                    const outDn = o.delivery_notes.find(d => d.status === 'Out for Delivery');
                    const total = o.grand_total || 0;
                    const paidPct = total > 0 ? Math.round(((o.paid_amount || 0) / total) * 100) : 0;

                    return (
                      <div
                        key={o.id}
                        style={{
                          backgroundColor: 'var(--erp-surface)',
                          border: '1px solid var(--erp-border)',
                          borderRadius: '10px',
                          padding: '12px',
                          marginBottom: '10px',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                          {isProdRole ? (
                            <span style={{ fontFamily: 'var(--erp-mono-font)', fontWeight: 600 }}>{o.order_number}</span>
                          ) : (
                            <Link to={`/orders/${o.id}`} style={{ fontFamily: 'var(--erp-mono-font)', color: 'var(--erp-primary)', fontWeight: 600 }}>
                              {o.order_number}
                            </Link>
                          )}
                          <span style={{ color: 'var(--erp-text-muted)' }}>{o.salesperson || ''}</span>
                        </div>

                        <div style={{ fontWeight: 700, margin: '4px 0' }}>{o.customer_company || o.customer_name}</div>
                        <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)' }}>
                          {o.lines.map(l => `${l.quantity}× ${l.item_name_en.split(' – ')[0]}`).join(', ')}
                        </div>

                        {!isProdRole && (
                          <div style={{ fontSize: '12.5px', margin: '6px 0' }}>
                            <b>{fmtMoney(total)}</b> · paid {paidPct}%
                          </div>
                        )}

                        <div style={{ display: 'grid', gap: '6px', marginTop: '8px' }}>
                          {col === 'Waiting Deposit' && (
                            <>
                              <div style={{ fontSize: '12px', color: '#dc2626' }}>
                                Deposit not paid{depInv ? ` · due ${fmtDate(depInv.due_date)}` : ''}
                              </div>
                              {isProdRole ? (
                                <div style={{ fontSize: '11.5px', color: 'var(--erp-text-muted)' }}>
                                  Waiting for accountant to confirm deposit
                                </div>
                              ) : (
                                depInv && (
                                  <button
                                    type="button"
                                    className="erp-btn"
                                    style={{ padding: '5px 8px', fontSize: '12px' }}
                                    onClick={() => navigate({ to: `/invoices/${depInv.id}` })}
                                  >
                                    View deposit invoice
                                  </button>
                                )
                              )}
                            </>
                          )}

                          {col === 'Ready to Produce' && can('manage_production') && (
                            <button
                              type="button"
                              className="erp-btn erp-btn-primary"
                              style={{ padding: '6px 10px', fontSize: '12px' }}
                              disabled={busy}
                              onClick={() => handleAdvance(o.id)}
                            >
                              <Play size={13} /> Start production
                            </button>
                          )}

                          {col === 'In Production' && (
                            <>
                              <div style={{ fontSize: '11.5px', color: 'var(--erp-text-muted)' }}>
                                Started {fmtDate(o.prod_start_date)} · ready ~{fmtDate(o.ready_date)}
                              </div>
                              {can('manage_production') && (
                                <button
                                  type="button"
                                  className="erp-btn erp-btn-primary"
                                  style={{ padding: '6px 10px', fontSize: '12px' }}
                                  disabled={busy}
                                  onClick={() => handleAdvance(o.id)}
                                >
                                  Mark ready for delivery
                                </button>
                              )}
                            </>
                          )}

                          {col === 'Ready for Delivery' &&
                            (scheduledDn ? (
                              <>
                                <div style={{ fontSize: '12px' }}>Delivery planned {fmtDate(scheduledDn.planned_date)}</div>
                                {can('manage_deliveries') && (
                                  <button
                                    type="button"
                                    className="erp-btn erp-btn-primary"
                                    style={{ padding: '6px 10px', fontSize: '12px' }}
                                    disabled={busy}
                                    onClick={() => handleMarkOut(scheduledDn.id)}
                                  >
                                    <Truck size={13} /> Out for delivery
                                  </button>
                                )}
                              </>
                            ) : (
                              can('manage_deliveries') && (
                                <button
                                  type="button"
                                  className="erp-btn erp-btn-primary"
                                  style={{ padding: '6px 10px', fontSize: '12px' }}
                                  onClick={() => {
                                    setPlanOrder(o);
                                    setDnDate(todayYmd());
                                  }}
                                >
                                  Plan delivery
                                </button>
                              )
                            ))}

                          {col === 'Out for Delivery' && outDn && (
                            <>
                              <div style={{ fontSize: '12px' }}>
                                {outDn.driver || '–'} · {outDn.vehicle || '–'}
                              </div>
                              {can('manage_deliveries') && (
                                <button
                                  type="button"
                                  className="erp-btn"
                                  style={{
                                    padding: '6px 10px',
                                    fontSize: '12px',
                                    backgroundColor: '#16a34a',
                                    borderColor: '#16a34a',
                                    color: '#ffffff',
                                  }}
                                  disabled={busy}
                                  onClick={() => {
                                    setConfirmDnId(outDn.id);
                                    setDeliveredDate(todayYmd());
                                  }}
                                >
                                  <Check size={13} /> Confirm delivered
                                </button>
                              )}
                            </>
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

      {/* Plan Delivery Modal */}
      <Modal
        isOpen={Boolean(planOrder)}
        onClose={() => setPlanOrder(null)}
        title={`Plan Delivery – ${planOrder?.order_number || ''}`}
        maxWidth="460px"
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Delivery date</label>
            <Input className="erp-input" type="date" value={dnDate} onChange={e => setDnDate(e.target.value)} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Driver</label>
            <AppSelect className="erp-input" value={dnDriver} onChange={e => setDnDriver(e.target.value)}>
              <option>Vannak</option>
              <option>Pisey</option>
              <option>Customer pick-up</option>
            </AppSelect>
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Vehicle</label>
            <AppSelect className="erp-input" value={dnVehicle} onChange={e => setDnVehicle(e.target.value)}>
              <option>2BA-4521</option>
              <option>2AT-1180</option>
              <option>–</option>
            </AppSelect>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
            <button type="button" className="erp-btn" onClick={() => setPlanOrder(null)}>
              Cancel
            </button>
            <button type="button" className="erp-btn erp-btn-primary" disabled={busy} onClick={handlePlanDelivery}>
              {busy ? 'Scheduling...' : 'Create Delivery Note'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Confirm Delivered Modal */}
      <Modal
        isOpen={Boolean(confirmDnId)}
        onClose={() => setConfirmDnId(null)}
        title="Confirm Delivery"
        maxWidth="460px"
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Received by (name) *</label>
            <Input
              className="erp-input"
              value={receivedBy}
              onChange={e => setReceivedBy(e.target.value)}
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Delivered date</label>
            <Input className="erp-input" type="date" value={deliveredDate} onChange={e => setDeliveredDate(e.target.value)} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
            <button type="button" className="erp-btn" onClick={() => setConfirmDnId(null)}>
              Cancel
            </button>
            <button type="button" className="erp-btn erp-btn-primary" disabled={busy} onClick={handleConfirmDelivered}>
              {busy ? 'Confirming...' : 'Confirm Delivered'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
