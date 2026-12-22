import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Plus, Search, RotateCcw } from 'lucide-react';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { PaymentRatingBadge } from '../../components/PaymentRatingBadge';
import { fmtMoney } from '../../../models/salesPhase1';
import type { SalesCustomer } from '../../../models/salesPhase1';
import type { PaymentTerm } from '../../../models/types';

import { AppSelect } from '@/components/ui/app-select';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { FormDialog, FormField } from '../../components/FormDialog';
export const Phase1CustomersView: React.FC = () => {
  const { users, currentUser, role, can } = useAuth();
  const navigate = useNavigate();

  const [customers, setCustomers] = useState<SalesCustomer[]>([]);
  const [terms, setTerms] = useState<PaymentTerm[]>([]);
  const [search, setSearch] = useState('');
  const [ratingFilter, setRatingFilter] = useState('');
  const [customerFilter, setCustomerFilter] = useState('');
  const [phoneFilter, setPhoneFilter] = useState('');
  const [salespersonFilter, setSalespersonFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');
  const [salesAmtFilter, setSalesAmtFilter] = useState('');
  const [outstandingFilter, setOutstandingFilter] = useState('');
  const [overdueFilter, setOverdueFilter] = useState('');
  const [loading, setLoading] = useState(true);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    company: '',
    phone: '',
    email: '',
    customer_type: 'Retail',
    lead_source: 'Facebook',
    address: '',
    province: 'Phnom Penh',
    default_payment_term_id: '' as string | number,
    credit_limit: 0,
    salesperson: '',
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dupFound, setDupFound] = useState(false);

  const salesUsers = users.filter(u => u.role === 'Sales');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [cList, tList] = await Promise.all([
        api.get<SalesCustomer[]>('/sales-customers/'),
        api.get<PaymentTerm[]>('/settings/payment-terms'),
      ]);
      setCustomers(cList);
      setTerms(tList);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, currentUser?.username]);

  const openNew = () => {
    const defTerm = terms.find(t => t.is_default) || terms[0];
    setForm({
      name: '',
      company: '',
      phone: '',
      email: '',
      customer_type: 'Retail',
      lead_source: 'Facebook',
      address: '',
      province: 'Phnom Penh',
      default_payment_term_id: defTerm ? defTerm.id : '',
      credit_limit: 0,
      salesperson: role === 'Sales' ? currentUser?.username || '' : salesUsers[0]?.username || '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent, allowDup = false) => {
    e.preventDefault();
    if (!form.name.trim() || !form.phone.trim()) {
      setFormError('Contact name and phone are required.');
      return;
    }
    setSaving(true);
    setFormError(null);
    setDupFound(false);
    try {
      await api.post(`/sales-customers/${allowDup ? '?allow_duplicate=true' : ''}`, {
        ...form,
        default_payment_term_id: form.default_payment_term_id ? Number(form.default_payment_term_id) : null,
        credit_limit: Math.max(0, Number(form.credit_limit) || 0),
      });
      setModalOpen(false);
      await load();
    } catch (err: any) {
      if (String(err.message).includes('duplicate_phone')) {
        try {
          const d = JSON.parse(err.message);
          setFormError(`${d.message} (salesperson ${d.existing.salesperson || '–'}). Check the customer list before creating a duplicate.`);
          setDupFound(true);
        } catch { setFormError('A customer with this phone number already exists.'); }
      } else {
        setFormError(err.message || 'Unable to save customer.');
      }
    } finally {
      setSaving(false);
    }
  };

  const hasFilters = Boolean(
    search ||
      ratingFilter ||
      customerFilter ||
      phoneFilter ||
      salespersonFilter ||
      typeFilter ||
      sourceFilter ||
      salesAmtFilter ||
      outstandingFilter ||
      overdueFilter
  );

  const clearFilters = () => {
    setSearch('');
    setRatingFilter('');
    setCustomerFilter('');
    setPhoneFilter('');
    setSalespersonFilter('');
    setTypeFilter('');
    setSourceFilter('');
    setSalesAmtFilter('');
    setOutstandingFilter('');
    setOverdueFilter('');
  };

  const filtered = customers.filter(c => {
    if (ratingFilter && c.stats.rating !== ratingFilter) return false;
    if (customerFilter.trim()) {
      const q = customerFilter.trim().toLowerCase();
      if (!`${c.name} ${c.company || ''}`.toLowerCase().includes(q)) return false;
    }
    if (phoneFilter.trim()) {
      if (!(c.phone || '').toLowerCase().includes(phoneFilter.trim().toLowerCase())) return false;
    }
    if (salespersonFilter && c.salesperson !== salespersonFilter) return false;
    if (typeFilter && (c.customer_type || 'Retail') !== typeFilter) return false;
    if (sourceFilter && (c.lead_source || '') !== sourceFilter) return false;
    if (salesAmtFilter === 'has' && !(c.stats.total_sales > 0)) return false;
    if (salesAmtFilter === 'zero' && c.stats.total_sales > 0) return false;
    if (outstandingFilter === 'has' && !(c.stats.outstanding > 0)) return false;
    if (outstandingFilter === 'zero' && c.stats.outstanding > 0) return false;
    if (overdueFilter === 'has' && !(c.stats.overdue > 0)) return false;
    if (overdueFilter === 'zero' && c.stats.overdue > 0) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const hay = `${c.name} ${c.company || ''} ${c.phone || ''} ${c.province || ''} ${c.salesperson || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const colInputStyle: React.CSSProperties = {
    height: '32px',
    fontSize: '12px',
    padding: '4px 8px',
    width: '100%',
  };

  return (
    <div className="erp-content" style={{ display: 'block', padding: '20px 24px 36px', overflowY: 'auto', flex: 1 }}>
      {/* Table Card */}
      <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', padding: '12px', borderBottom: '1px solid var(--erp-border)', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1, minWidth: '220px', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', flex: 1, minWidth: '200px', maxWidth: '340px' }}>
              <Search size={15} style={{ position: 'absolute', left: '10px', top: '10px', color: 'var(--erp-text-light)' }} />
              <Input
                className="erp-input"
                style={{ paddingLeft: '32px' }}
                placeholder="Search customer, phone, or salesperson..."
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
            <span style={{ fontSize: '12.5px', color: 'var(--erp-text-muted)' }}>
              {filtered.length} of {customers.length} customers
            </span>
            {hasFilters && (
              <button type="button" className="erp-btn" style={{ padding: '6px 10px', fontSize: '12px' }} onClick={clearFilters}>
                <RotateCcw size={13} /> Clear filters
              </button>
            )}
          </div>
          {can('manage_customers') && (
            <button type="button" className="erp-btn erp-btn-primary" onClick={openNew}>
              <Plus size={15} /> New Customer
            </button>
          )}
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="erp-table">
            <thead>
              <tr>
                <th>Rating</th>
                <th>Customer</th>
                <th>Phone</th>
                <th>Salesperson</th>
                <th>Type</th>
                <th>Source</th>
                <th style={{ textAlign: 'right' }}>Total sales</th>
                <th style={{ textAlign: 'right' }}>Outstanding</th>
                <th style={{ textAlign: 'right' }}>Overdue</th>
              </tr>
              <tr style={{ backgroundColor: '#f8fafc' }}>
                <th style={{ padding: '6px 8px', minWidth: '88px' }}>
                  <AppSelect className="erp-input" style={colInputStyle} value={ratingFilter} onChange={e => setRatingFilter(e.target.value)}>
                    <option value="">All</option>
                    {['A', 'B', 'C', 'D', 'New'].map(r => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </AppSelect>
                </th>
                <th style={{ padding: '6px 8px', minWidth: '170px' }}>
                  <Input
                    className="erp-input"
                    style={colInputStyle}
                    placeholder="Filter name"
                    value={customerFilter}
                    onChange={e => setCustomerFilter(e.target.value)}
                  />
                </th>
                <th style={{ padding: '6px 8px', minWidth: '125px' }}>
                  <Input
                    className="erp-input"
                    style={colInputStyle}
                    placeholder="Filter phone"
                    value={phoneFilter}
                    onChange={e => setPhoneFilter(e.target.value)}
                  />
                </th>
                <th style={{ padding: '6px 8px', minWidth: '140px' }}>
                  {role !== 'Sales' ? (
                    <AppSelect className="erp-input" style={colInputStyle} value={salespersonFilter} onChange={e => setSalespersonFilter(e.target.value)}>
                      <option value="">All</option>
                      {salesUsers.map(u => (
                        <option key={u.username} value={u.username}>
                          {u.full_name}
                        </option>
                      ))}
                    </AppSelect>
                  ) : (
                    <span style={{ fontSize: '12px', color: 'var(--erp-text-muted)', fontWeight: 400 }}>My accounts</span>
                  )}
                </th>
                <th style={{ padding: '6px 8px', minWidth: '115px' }}>
                  <AppSelect className="erp-input" style={colInputStyle} value={typeFilter} onChange={e => setTypeFilter(e.target.value)}>
                    <option value="">All</option>
                    <option value="Retail">Retail</option>
                    <option value="Business">Business</option>
                    <option value="Contractor">Contractor</option>
                  </AppSelect>
                </th>
                <th style={{ padding: '6px 8px', minWidth: '115px' }}>
                  <AppSelect className="erp-input" style={colInputStyle} value={sourceFilter} onChange={e => setSourceFilter(e.target.value)}>
                    <option value="">All</option>
                    <option value="Facebook">Facebook</option>
                    <option value="Telegram">Telegram</option>
                    <option value="Walk-in">Walk-in</option>
                    <option value="Referral">Referral</option>
                    <option value="Sales visit">Sales visit</option>
                    <option value="TikTok">TikTok</option>
                  </AppSelect>
                </th>
                <th style={{ padding: '6px 8px', minWidth: '115px' }}>
                  <AppSelect className="erp-input" style={colInputStyle} value={salesAmtFilter} onChange={e => setSalesAmtFilter(e.target.value)}>
                    <option value="">All</option>
                    <option value="has">&gt; $0</option>
                    <option value="zero">$0</option>
                  </AppSelect>
                </th>
                <th style={{ padding: '6px 8px', minWidth: '115px' }}>
                  <AppSelect className="erp-input" style={colInputStyle} value={outstandingFilter} onChange={e => setOutstandingFilter(e.target.value)}>
                    <option value="">All</option>
                    <option value="has">Unpaid</option>
                    <option value="zero">Cleared</option>
                  </AppSelect>
                </th>
                <th style={{ padding: '6px 8px', minWidth: '115px' }}>
                  <AppSelect className="erp-input" style={colInputStyle} value={overdueFilter} onChange={e => setOverdueFilter(e.target.value)}>
                    <option value="">All</option>
                    <option value="has">Overdue</option>
                    <option value="zero">None</option>
                  </AppSelect>
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '28px', color: 'var(--erp-text-muted)' }}>
                    Loading customers...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '28px', color: 'var(--erp-text-muted)' }}>
                    No customers found
                  </td>
                </tr>
              ) : (
                filtered.map(c => (
                  <tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => navigate({ to: `/customers/${c.id}` })}>
                    <td>
                      <PaymentRatingBadge rating={c.stats.rating} />
                    </td>
                    <td>
                      <div style={{ fontWeight: 700 }}>{c.name}</div>
                      {c.company && c.company !== c.name && (
                        <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)' }}>{c.company}</div>
                      )}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>{c.phone || '–'}</td>
                    <td style={{ fontWeight: 600 }}>{c.salesperson || '–'}</td>
                    <td>{c.customer_type || 'Retail'}</td>
                    <td>{c.lead_source || '–'}</td>
                    <td style={{ textAlign: 'right' }}>{fmtMoney(c.stats.total_sales)}</td>
                    <td style={{ textAlign: 'right' }}>{fmtMoney(c.stats.outstanding)}</td>
                    <td style={{ textAlign: 'right', color: c.stats.overdue > 0 ? '#dc2626' : undefined, fontWeight: c.stats.overdue > 0 ? 700 : 400 }}>
                      {fmtMoney(c.stats.overdue)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      <FormDialog
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="New Customer"
        onSubmit={handleSave}
        submitText="Save Customer"
        saving={saving}
        error={formError}
        extraActions={
          dupFound && (
            <Button type="button" variant="secondary" disabled={saving} onClick={e => handleSave(e as unknown as React.FormEvent, true)}>
              Create anyway
            </Button>
          )
        }
      >
        <FormField label="Contact name" required>
          <Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required />
        </FormField>
        <FormField label="Company (optional)">
          <Input value={form.company} onChange={e => setForm({ ...form, company: e.target.value })} />
        </FormField>
        <FormField label="Phone" required>
          <Input value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} required />
        </FormField>
        <FormField label="Email">
          <Input type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
        </FormField>
        <FormField label="Type">
          <AppSelect value={form.customer_type} onChange={e => setForm({ ...form, customer_type: e.target.value })}>
            <option>Retail</option>
            <option>Business</option>
            <option>Contractor</option>
          </AppSelect>
        </FormField>
        <FormField label="Lead source">
          <AppSelect value={form.lead_source} onChange={e => setForm({ ...form, lead_source: e.target.value })}>
              <option>Facebook</option>
              <option>Telegram</option>
              <option>Walk-in</option>
              <option>Referral</option>
              <option>Sales visit</option>
              <option>TikTok</option>
          </AppSelect>
        </FormField>
        <FormField label="Address" full>
          <Textarea value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} />
        </FormField>
        <FormField label="Salesperson">
          <AppSelect value={form.salesperson} onChange={e => setForm({ ...form, salesperson: e.target.value })}>
            {salesUsers.map(u => (
              <option key={u.username} value={u.username}>{u.full_name}</option>
            ))}
          </AppSelect>
        </FormField>
      </FormDialog>
    </div>
  );
};
