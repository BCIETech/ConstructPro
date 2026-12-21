import React, { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { ArrowLeft, Printer, Check, Truck } from 'lucide-react';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { StatusBadge } from '../../components/StatusBadge';
import { PrintDocumentModal } from '../../components/PrintDocumentModal';
import { Modal } from '../../components/Modal';
import { fmtDate, todayYmd } from '../../../models/salesPhase1';
import type { DeliveryNote } from '../../../models/salesPhase1';

import { Input } from '@/components/ui/input';
export const DeliveryNoteDetailView: React.FC = () => {
  const { dnId } = useParams({ strict: false }) as { dnId: string };
  const navigate = useNavigate();
  const { role, can, refreshNavCounts } = useAuth();

  const [dn, setDn] = useState<DeliveryNote | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [printOpen, setPrintOpen] = useState(false);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [receivedBy, setReceivedBy] = useState('');
  const [deliveredDate, setDeliveredDate] = useState(todayYmd());
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.get<DeliveryNote>(`/delivery-notes/${dnId}`);
      setDn(data);
    } catch (e: any) {
      setError(e.message || 'Delivery note not found.');
    } finally {
      setLoading(false);
    }
  }, [dnId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleMarkOut = async () => {
    if (!dn) return;
    setBusy(true);
    setError(null);
    try {
      await api.post(`/delivery-notes/${dn.id}/out-for-delivery`, {});
      await refreshNavCounts();
      await load();
    } catch (e: any) {
      setError(e.message || 'Unable to update status.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async () => {
    if (!dn) return;
    if (!receivedBy.trim()) {
      setError('Please enter who received the goods.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.post(`/delivery-notes/${dn.id}/confirm-delivered`, {
        received_by: receivedBy.trim(),
        delivered_date: deliveredDate,
      });
      setConfirmOpen(false);
      setReceivedBy('');
      await refreshNavCounts();
      await load();
    } catch (e: any) {
      setError(e.message || 'Unable to confirm delivery.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <div className="erp-content" style={{ padding: '24px', color: 'var(--erp-text-muted)' }}>Loading delivery note...</div>;
  }
  if (!dn) {
    return <div className="erp-content" style={{ padding: '24px', color: 'var(--erp-text-error)' }}>{error || 'Delivery note not found.'}</div>;
  }

  return (
    <div className="erp-content" style={{ padding: '20px 24px', overflowY: 'auto', flex: 1 }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <h1 style={{ fontSize: '21px', fontWeight: 700 }}>Delivery Note {dn.dn_number}</h1>
            <StatusBadge status={dn.status} />
          </div>
          <p style={{ color: 'var(--erp-text-muted)', marginTop: '4px' }}>
            For{' '}
            {role === 'Project Manager' ? (
              <span>{dn.sales_order_number}</span>
            ) : (
              <Link to={`/orders/${dn.sales_order_id}`} style={{ color: 'var(--erp-primary)', fontWeight: 600 }}>
                {dn.sales_order_number}
              </Link>
            )}{' '}
            · {dn.customer_company || dn.customer_name}
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" className="erp-btn" onClick={() => navigate({ to: '/deliveries' })}>
            <ArrowLeft size={14} /> Delivery Notes
          </button>
          <button type="button" className="erp-btn" onClick={() => setPrintOpen(true)}>
            <Printer size={14} /> Print delivery note
          </button>
          {can('manage_deliveries') && dn.status === 'Scheduled' && (
            <button type="button" className="erp-btn" disabled={busy} onClick={handleMarkOut}>
              <Truck size={14} /> Mark Out for Delivery
            </button>
          )}
          {can('manage_deliveries') && dn.status !== 'Delivered' && (
            <button
              type="button"
              className="erp-btn"
              style={{ backgroundColor: '#16a34a', borderColor: '#16a34a', color: '#ffffff' }}
              disabled={busy}
              onClick={() => setConfirmOpen(true)}
            >
              <Check size={14} /> Confirm Delivered
            </button>
          )}
        </div>
      </div>

      {error && <div style={{ marginBottom: '12px', color: 'var(--erp-text-error)', fontWeight: 600 }}>{error}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(280px, 1fr)', gap: '16px' }}>
        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden' }}>
          <table className="erp-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Item</th>
                <th>Size</th>
                <th style={{ textAlign: 'right' }}>Qty this delivery</th>
                <th style={{ textAlign: 'right' }}>Ordered</th>
              </tr>
            </thead>
            <tbody>
              {dn.lines.map((l, idx) => (
                <tr key={l.id}>
                  <td>{idx + 1}</td>
                  <td>
                    <div style={{ fontWeight: 700 }}>{l.item_name_kh}</div>
                    <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)' }}>
                      {l.item_name_en}
                      {l.note ? ` · ${l.note}` : ''}
                    </div>
                  </td>
                  <td style={{ fontSize: '13px' }}>{l.size_text || '–'}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>{l.quantity_delivered}</td>
                  <td style={{ textAlign: 'right' }}>{l.quantity_ordered}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
          <div style={{ fontWeight: 700, marginBottom: '10px' }}>Delivery info</div>
          <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: '8px', fontSize: '13.5px' }}>
            <span style={{ color: 'var(--erp-text-muted)' }}>Planned date</span>
            <span>{fmtDate(dn.planned_date)}</span>
            <span style={{ color: 'var(--erp-text-muted)' }}>Driver</span>
            <span>{dn.driver || '–'}</span>
            <span style={{ color: 'var(--erp-text-muted)' }}>Vehicle</span>
            <span>{dn.vehicle || '–'}</span>
            <span style={{ color: 'var(--erp-text-muted)' }}>Address</span>
            <span>{dn.delivery_address || '–'}</span>
            <span style={{ color: 'var(--erp-text-muted)' }}>Delivered on</span>
            <span>{fmtDate(dn.delivered_date)}</span>
            <span style={{ color: 'var(--erp-text-muted)' }}>Received by</span>
            <span>{dn.received_by || '–'}</span>
          </div>

          {dn.generated_invoices.length > 0 && role !== 'Project Manager' && (
            <div style={{ marginTop: '14px', padding: '10px 12px', borderRadius: '8px', backgroundColor: '#f0fdf4', border: '1px solid #bbf7d0', color: '#166534', fontSize: '13px' }}>
              Invoice generated:{' '}
              {dn.generated_invoices.map((i, idx) => (
                <React.Fragment key={i.id}>
                  {idx > 0 && ', '}
                  <Link to={`/invoices/${i.id}`} style={{ color: '#166534', fontWeight: 700 }}>
                    {i.invoice_number}
                  </Link>
                </React.Fragment>
              ))}
            </div>
          )}

          {dn.status !== 'Delivered' && (
            <div style={{ marginTop: '14px', padding: '10px 12px', borderRadius: '8px', backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', color: '#1e40af', fontSize: '13px' }}>
              When delivery is confirmed, the delivery-milestone invoice is created automatically from the payment term.
            </div>
          )}
        </div>
      </div>

      <Modal isOpen={confirmOpen} onClose={() => setConfirmOpen(false)} title={`Confirm delivery – ${dn.dn_number}`} maxWidth="460px">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Received by (name) *</label>
            <Input className="erp-input" value={receivedBy} onChange={e => setReceivedBy(e.target.value)} />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Delivered date</label>
            <Input className="erp-input" type="date" value={deliveredDate} onChange={e => setDeliveredDate(e.target.value)} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
            <button type="button" className="erp-btn" onClick={() => setConfirmOpen(false)}>
              Cancel
            </button>
            <button type="button" className="erp-btn erp-btn-primary" disabled={busy} onClick={handleConfirm}>
              {busy ? 'Confirming...' : 'Confirm Delivered'}
            </button>
          </div>
        </div>
      </Modal>

      <PrintDocumentModal doc={printOpen ? { kind: 'dn', data: dn } : null} onClose={() => setPrintOpen(false)} />
    </div>
  );
};
