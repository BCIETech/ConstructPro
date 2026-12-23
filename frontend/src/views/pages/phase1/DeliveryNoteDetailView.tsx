import { useErrorToast } from '../../../lib/notify';
import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, useParams } from '@tanstack/react-router';
import { ArrowLeft, Printer, Truck } from 'lucide-react';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { PrintDocumentModal } from '../../components/PrintDocumentModal';
import { fmtDate } from '../../../models/salesPhase1';
import type { DeliveryNote } from '../../../models/salesPhase1';

export const DeliveryNoteDetailView: React.FC = () => {
  const { dnId } = useParams({ strict: false }) as { dnId: string };
  const navigate = useNavigate();
  const { can } = useAuth();

  const [dn, setDn] = useState<DeliveryNote | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useErrorToast(dn ? error : null, setError);
  const [printOpen, setPrintOpen] = useState(false);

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

  if (loading) {
    return <div className="erp-content" style={{ padding: '24px', color: 'var(--erp-text-muted)' }}>Loading delivery note...</div>;
  }
  if (!dn) {
    return <div className="erp-content" style={{ padding: '24px', color: 'var(--erp-text-error)' }}>{error || 'Delivery note not found.'}</div>;
  }

  return (
    <div className="erp-content" style={{ display: 'block', padding: '20px 24px 36px', overflowY: 'auto', flex: 1 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', marginBottom: '16px' }}>
        <button type="button" className="erp-btn" onClick={() => navigate({ to: '/deliveries' })}>
          <ArrowLeft size={14} /> Delivery Notes
        </button>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <button type="button" className="erp-btn" onClick={() => setPrintOpen(true)}>
            <Printer size={14} /> Print delivery note
          </button>
          {can('manage_deliveries') && dn.status !== 'Delivered' && (
            <button type="button" className="erp-btn erp-btn-primary" onClick={() => navigate({ to: '/production' })}>
              <Truck size={14} /> Production Status
            </button>
          )}
        </div>
      </div>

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
                    <div style={{ fontWeight: 500 }}>{l.item_name_kh}</div>
                    <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)' }}>
                      {l.item_name_en}
                      {l.note ? ` · ${l.note}` : ''}
                    </div>
                  </td>
                  <td style={{ fontSize: '13px' }}>{l.size_text || '–'}</td>
                  <td style={{ textAlign: 'right', fontWeight: 500 }}>{l.quantity_delivered}</td>
                  <td style={{ textAlign: 'right' }}>{l.quantity_ordered}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
          <div style={{ fontWeight: 500, marginBottom: '10px' }}>Delivery info</div>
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
        </div>
      </div>

      <PrintDocumentModal doc={printOpen ? { kind: 'dn', data: dn } : null} onClose={() => setPrintOpen(false)} />
    </div>
  );
};
