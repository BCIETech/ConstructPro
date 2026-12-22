import { useErrorToast } from '../../lib/notify';
import React, { useState } from 'react';
import { Input } from '@/components/ui/input';
import { api } from '../../controllers/apiClient';
import type { CustomerContact } from '../../models/salesPhase1';
import { FormDialog, FormField } from './FormDialog';

interface Props {
  /** Omit for a customer that is not saved yet: the values are only handed back. */
  customerId?: number | string;
  /** Edit this contact; omit to add one. */
  contact?: Partial<CustomerContact>;
  onClose: () => void;
  onSaved: (c: CustomerContact) => void;
}

/** Add / edit a customer's contact person. Mount it only while open. */
export const ContactFormDialog: React.FC<Props> = ({ customerId, contact, onClose, onSaved }) => {
  const [form, setForm] = useState({
    name: contact?.name || '',
    position: contact?.position || '',
    phone: contact?.phone || '',
    email: contact?.email || '',
    is_main: contact?.is_main || false,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useErrorToast(error, setError);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation(); // don't submit a surrounding form through the portal
    if (!form.name.trim()) { setError('Name is required.'); return; }
    if (!customerId) {
      onSaved(form as CustomerContact);
      onClose();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const url = `/sales-customers/${customerId}/contacts`;
      onSaved(contact?.id ? await api.put<CustomerContact>(`${url}/${contact.id}`, form) : await api.post<CustomerContact>(url, form));
      onClose();
    } catch (err: any) {
      setError(err.message || 'Unable to save contact.');
    } finally {
      setSaving(false);
    }
  };

  const field = (key: 'name' | 'position' | 'phone' | 'email', label: string, placeholder: string) => (
    <FormField label={label} required={key === 'name'}>
      <Input type={key === 'email' ? 'email' : 'text'} placeholder={placeholder} value={form[key]} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))} />
    </FormField>
  );

  return (
    <FormDialog isOpen onClose={onClose} title={contact ? 'Edit contact' : 'New contact'} columns={1} maxWidth="420px" saving={saving} onSubmit={save}>
      {field('name', 'Name', 'Enter contact name')}
      {field('position', 'Position', 'Enter position')}
      {field('phone', 'Phone', 'Enter phone number')}
      {field('email', 'Email', 'Enter email address')}
      {customerId && <label style={{ display: 'flex', gap: '8px', fontSize: '13px', fontWeight: 600 }}>
        <input type="checkbox" checked={form.is_main} disabled={contact?.is_main} onChange={e => setForm(f => ({ ...f, is_main: e.target.checked }))} />
        Main contact
      </label>}
    </FormDialog>
  );
};
