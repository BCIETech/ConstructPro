import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Search } from 'lucide-react';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { StatusBadge } from '../../components/StatusBadge';
import { fmtDate } from '../../../models/salesPhase1';
import type { DeliveryNote } from '../../../models/salesPhase1';

import { AppSelect } from '@/components/ui/app-select';
import { Input } from '@/components/ui/input';
export const DeliveryNotesView: React.FC = () => {
  const { currentUser } = useAuth();
  const navigate = useNavigate();
  const [dns, setDns] = useState<DeliveryNote[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.get<DeliveryNote[]>('/delivery-notes/');
      setDns(list);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, currentUser?.username]);

  const filtered = dns.filter(d => {
    if (statusFilter && d.status !== statusFilter) return false;
    if (search.trim()) {
      const s = search.trim().toLowerCase();
      const hay = `${d.dn_number} ${d.sales_order_number} ${d.customer_name} ${d.customer_company || ''} ${d.driver || ''}`.toLowerCase();
      if (!hay.includes(s)) return false;
    }
    return true;
  });

  return (
    <div className="erp-content" style={{ padding: '20px 24px', overflowY: 'auto', flex: 1 }}>
      <div style={{ marginBottom: '16px' }}>
        <h1 style={{ fontSize: '21px', fontWeight: 700 }}>Delivery Notes</h1>
        <p style={{ color: 'var(--erp-text-muted)', marginTop: '4px' }}>
          Supports partial delivery. Customer signs on delivery → final invoice is generated automatically.
        </p>
      </div>

      <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden' }}>
        <div style={{ display: 'flex', gap: '10px', padding: '12px', borderBottom: '1px solid var(--erp-border)', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: 1, minWidth: '200px', maxWidth: '360px' }}>
            <Search size={15} style={{ position: 'absolute', left: '10px', top: '10px', color: 'var(--erp-text-light)' }} />
            <Input
              className="erp-input"
              style={{ paddingLeft: '32px' }}
              placeholder="Search delivery note..."
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          <AppSelect
            className="erp-input"
            style={{ maxWidth: '200px' }}
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
          >
            <option value="">All statuses</option>
            {['Scheduled', 'Out for Delivery', 'Delivered'].map(s => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </AppSelect>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="erp-table">
            <thead>
              <tr>
                <th>Delivery note</th>
                <th>Date</th>
                <th>Customer</th>
                <th>Sales order</th>
                <th>Pieces</th>
                <th>Driver / vehicle</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '28px', color: 'var(--erp-text-muted)' }}>
                    Loading delivery notes...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '28px', color: 'var(--erp-text-muted)' }}>
                    No delivery notes found
                  </td>
                </tr>
              ) : (
                filtered.map(d => (
                  <tr key={d.id} style={{ cursor: 'pointer' }} onClick={() => navigate({ to: `/deliveries/${d.id}` })}>
                    <td style={{ fontFamily: 'var(--erp-mono-font)', fontSize: '13px' }}>{d.dn_number}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{fmtDate(d.planned_date)}</td>
                    <td>
                      <div style={{ fontWeight: 700 }}>{d.customer_name}</div>
                      {d.customer_company && d.customer_company !== d.customer_name && (
                        <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)' }}>{d.customer_company}</div>
                      )}
                    </td>
                    <td style={{ fontFamily: 'var(--erp-mono-font)', fontSize: '12.5px' }}>{d.sales_order_number}</td>
                    <td>{d.total_pieces}</td>
                    <td style={{ fontSize: '13px' }}>
                      {d.driver || '–'} · {d.vehicle || '–'}
                    </td>
                    <td>
                      <StatusBadge status={d.status} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
