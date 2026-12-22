import { useErrorToast } from '../../../lib/notify';
import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { Plus, Search, RotateCcw } from 'lucide-react';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { useColumnFilters } from '../../components/ColumnFilters';
import { fmtMoney } from '../../../models/salesPhase1';
import type { SalesCustomer } from '../../../models/salesPhase1';

import { AppSelect } from '@/components/ui/app-select';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { ContactFormDialog } from '../../components/ContactFormDialog';
import { FormDialog, FormField } from '../../components/FormDialog';
export const Phase1CustomersView: React.FC = () => {
  const { users, currentUser, role, can } = useAuth();
  const navigate = useNavigate();

  const [customers, setCustomers] = useState<SalesCustomer[]>([]);
  const [search, setSearch] = useState('');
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
    credit_limit: 0,
    salesperson: '',
    contact_position: '',
    contacts: [] as Array<{ name: string; position: string; phone: string; email: string }>,
  });
  const [formError, setFormError] = useState<string | null>(null);
  useErrorToast(formError, setFormError);
  const [saving, setSaving] = useState(false);
  const [dupFound, setDupFound] = useState(false);

  const salesUsers = users.filter(u => u.role === 'Sales');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setCustomers(await api.get<SalesCustomer[]>('/sales-customers/'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, currentUser?.username]);

  const [contactAt, setContactAt] = useState<number | null>(null); // extra contact open in the small popup

  const openNew = () => {
    setForm({
      name: '',
      company: '',
      phone: '',
      email: '',
      customer_type: 'Retail',
      lead_source: 'Facebook',
      address: '',
      province: 'Phnom Penh',
      credit_limit: 0,
      salesperson: role === 'Sales' ? currentUser?.username || '' : salesUsers[0]?.username || '',
      contact_position: '',
      contacts: [],
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent, allowDup = false) => {
    e.preventDefault();
    if (!form.company.trim() || !form.name.trim() || !form.phone.trim()) {
      setFormError('Company, contact person and phone are required.');
      return;
    }
    setSaving(true);
    setFormError(null);
    setDupFound(false);
    try {
      await api.post(`/sales-customers/${allowDup ? '?allow_duplicate=true' : ''}`, {
        ...form,
        contacts: form.contacts.filter(c => c.name.trim() || c.phone.trim() || c.email.trim()),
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

  const searched = customers.filter(c => {
    const q = search.trim().toLowerCase();
    return !q || `${c.contacts.map(x => `${x.name} ${x.phone || ''}`).join(' ')} ${c.name} ${c.company || ''} ${c.phone || ''} ${c.province || ''} ${c.salesperson || ''}`.toLowerCase().includes(q);
  });

  const table = useColumnFilters(searched, {
    customer: { label: 'Company', value: c => c.company || c.name },
    phone: { label: 'Phone', value: c => c.phone || '–' },
    salesperson: { label: 'Salesperson', value: c => c.salesperson || '–' },
    type: { label: 'Type', value: c => c.customer_type || 'Retail' },
    source: { label: 'Source', value: c => c.lead_source || '–' },
    total: { label: 'Total sales', value: c => fmtMoney(c.stats.total_sales), sort: c => c.stats.total_sales, align: 'right' },
    outstanding: { label: 'Still to collect', value: c => fmtMoney(c.stats.outstanding), sort: c => c.stats.outstanding, align: 'right' },
  });
  const { rows } = table;
  const hasFilters = Boolean(search) || table.active;
  const clearFilters = () => {
    setSearch('');
    table.clear();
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
              {rows.length} of {customers.length} customers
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
              <tr>{['customer', 'phone', 'salesperson', 'type', 'source', 'total', 'outstanding'].map(table.header)}</tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '28px', color: 'var(--erp-text-muted)' }}>
                    Loading customers...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '28px', color: 'var(--erp-text-muted)' }}>
                    No customers found
                  </td>
                </tr>
              ) : (
                rows.map(c => (
                  <tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => navigate({ to: `/customers/${c.id}` })}>
                    <td>
                      <div style={{ fontWeight: 700 }}>{c.company || c.name}</div>
                      <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)' }}>
                        {c.contacts.length} contact{c.contacts.length === 1 ? '' : 's'}
                      </div>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>{c.phone || '–'}</td>
                    <td style={{ fontWeight: 600 }}>{c.salesperson || '–'}</td>
                    <td>{c.customer_type || 'Retail'}</td>
                    <td>{c.lead_source || '–'}</td>
                    <td style={{ textAlign: 'right' }}>{fmtMoney(c.stats.total_sales)}</td>
                    <td style={{ textAlign: 'right' }}>{fmtMoney(c.stats.outstanding)}</td>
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
        extraActions={
          dupFound && (
            <Button type="button" variant="secondary" disabled={saving} onClick={e => handleSave(e as unknown as React.FormEvent, true)}>
              Create anyway
            </Button>
          )
        }
      >
        <FormField label="Company" required>
          <Input value={form.company} placeholder="Enter company name" onChange={e => setForm({ ...form, company: e.target.value })} required />
        </FormField>
        <FormField label="Contact person" required>
          <Input value={form.name} placeholder="Enter contact person's name" onChange={e => setForm({ ...form, name: e.target.value })} required />
        </FormField>
        <FormField label="Phone" required>
          <Input value={form.phone} placeholder="Enter phone number" onChange={e => setForm({ ...form, phone: e.target.value })} required />
        </FormField>
        <FormField label="Email">
          <Input type="email" value={form.email} placeholder="Enter email address" onChange={e => setForm({ ...form, email: e.target.value })} />
        </FormField>
        <FormField label="Position">
          <Input value={form.contact_position} placeholder="Enter position" onChange={e => setForm({ ...form, contact_position: e.target.value })} />
        </FormField>
        <FormField
          label="More contacts"
          full
          action={
            <Button type="button" variant="secondary" size="sm" onClick={() => setContactAt(form.contacts.length)}>
              Add contact
            </Button>
          }
        >
          {form.contacts.map((c, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', padding: '8px 10px', border: '1px solid var(--erp-border)', borderRadius: '10px', fontSize: '13px' }}>
              <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                <span>{c.name}</span>{[c.position, c.phone, c.email].filter(Boolean).map(t => ` · ${t}`).join('')}
              </span>
              <Button type="button" variant="ghost" size="sm" onClick={() => setContactAt(i)}>Edit</Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setForm({ ...form, contacts: form.contacts.filter((_, j) => j !== i) })}>
                Remove
              </Button>
            </div>
          ))}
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
          <Textarea value={form.address} placeholder="Enter company address" onChange={e => setForm({ ...form, address: e.target.value })} />
        </FormField>
        <FormField label="Salesperson">
          <AppSelect value={form.salesperson} placeholder="Select salesperson" onChange={e => setForm({ ...form, salesperson: e.target.value })}>
            {salesUsers.map(u => (
              <option key={u.username} value={u.username}>{u.full_name}</option>
            ))}
          </AppSelect>
        </FormField>
      </FormDialog>
      {modalOpen && contactAt !== null && (
        <ContactFormDialog
          contact={form.contacts[contactAt]}
          onClose={() => setContactAt(null)}
          onSaved={({ name, position, phone, email }) => setForm(f => {
            const contacts = [...f.contacts];
            contacts[contactAt] = { name, position: position || '', phone: phone || '', email: email || '' };
            return { ...f, contacts };
          })}
        />
      )}
    </div>
  );
};
