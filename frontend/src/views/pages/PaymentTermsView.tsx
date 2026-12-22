import React, { useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '../../controllers/apiClient';
import { useAuth } from '../../context/AuthContext';
import { notify, useErrorToast } from '../../lib/notify';
import { FormDialog, FormField } from '../components/FormDialog';
import { AppSelect } from '@/components/ui/app-select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface Stage { milestone: string; trigger: string; percent: number }
interface Policy { name_en: string; name_kh: string; milestones: Stage[] }

const TRIGGERS: Record<string, string> = {
  'Order confirmed': 'Order created – must be paid before production starts',
  'Production started': 'In production – must be paid before ready for delivery',
  'Before delivery': 'Before delivery – must be paid before delivering',
  'Delivery': 'On delivery – does not hold up the delivery',
};

export const PaymentTermsView: React.FC = () => {
  const { can } = useAuth();
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [form, setForm] = useState<Policy | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useErrorToast(policy ? error : null, setError);

  useEffect(() => {
    api.get<Policy>('/settings/payment-policy').then(setPolicy).catch((e: any) => setError(e.message || 'Failed to load.'));
  }, []);

  const total = form ? form.milestones.reduce((t, m) => t + (Number(m.percent) || 0), 0) : 0;
  const setStage = (i: number, patch: Partial<Stage>) =>
    setForm(f => f && { ...f, milestones: f.milestones.map((m, x) => (x === i ? { ...m, ...patch } : m)) });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    if (Math.abs(total - 100) > 0.001) { setError(`The percentages must add up to 100% (now ${total}%).`); return; }
    setSaving(true); setError(null);
    try {
      setPolicy(await api.put<Policy>('/settings/payment-policy', form));
      setForm(null);
      notify.success('Payment policy saved.');
    } catch (err: any) {
      setError(err.message || 'Failed to save.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="erp-content" style={{ display: 'block', padding: '20px 24px 36px', overflowY: 'auto', flex: 1 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '16px', flexWrap: 'wrap' }}>
        <h1 style={{ fontSize: '21px', fontWeight: 700 }}>Payment Policy</h1>
        {policy && can('manage_settings') && (
          <Button type="button" onClick={() => { setError(null); setForm(policy); }}><Pencil size={15} /> Edit</Button>
        )}
      </div>
      {!policy ? (
        <div style={{ color: 'var(--erp-text-muted)' }}>{error || 'Loading...'}</div>
      ) : (
        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflowX: 'auto' }}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--erp-border)' }}>
            <div style={{ fontWeight: 700 }}>{policy.name_en}</div>
            {policy.name_kh && <div style={{ fontSize: '13px', color: 'var(--erp-text-muted)' }}>{policy.name_kh}</div>}
          </div>
          <table className="erp-table">
            <thead><tr><th>Payment</th><th>When</th><th style={{ textAlign: 'right' }}>Percent</th></tr></thead>
            <tbody>
              {policy.milestones.map((m, i) => (
                <tr key={i}>
                  <td style={{ fontWeight: 700 }}>{m.milestone}</td>
                  <td>{TRIGGERS[m.trigger] || m.trigger}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>{m.percent}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {form && (
        <FormDialog isOpen onClose={() => setForm(null)} title="Edit payment policy" maxWidth="760px" saving={saving} onSubmit={save}>
          <FormField label="Name (English)" required>
            <Input required value={form.name_en} placeholder="Enter policy name" onChange={e => setForm({ ...form, name_en: e.target.value })} />
          </FormField>
          <FormField label="Name (Khmer)">
            <Input value={form.name_kh} placeholder="បញ្ចូលឈ្មោះគោលការណ៍បង់ប្រាក់" onChange={e => setForm({ ...form, name_kh: e.target.value })} />
          </FormField>
          <div className="col-span-full flex flex-col gap-2">
            {form.milestones.map((m, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2">
                <Input className="min-w-40 flex-1" aria-label={`Payment ${i + 1} name`} placeholder="Enter payment name" required value={m.milestone} onChange={e => setStage(i, { milestone: e.target.value })} />
                <div className="min-w-56 flex-1">
                  <AppSelect value={m.trigger} onChange={e => setStage(i, { trigger: e.target.value })}>
                    {Object.entries(TRIGGERS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                  </AppSelect>
                </div>
                <Input className="w-24" type="number" step="any" min="0.01" max="100" aria-label={`Payment ${i + 1} percent`} placeholder="Percent" required
                  value={m.percent || ''} onChange={e => setStage(i, { percent: Number(e.target.value) })} />
                <button type="button" className="erp-btn-icon" aria-label={`Remove payment ${i + 1}`} disabled={form.milestones.length === 1}
                  onClick={() => setForm({ ...form, milestones: form.milestones.filter((_, x) => x !== i) })}>
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
            <div className="flex items-center justify-between gap-2">
              <Button type="button" variant="secondary" size="sm"
                onClick={() => setForm({ ...form, milestones: [...form.milestones, { milestone: '', trigger: 'Delivery', percent: 0 }] })}>
                <Plus size={14} /> Add payment
              </Button>
              <span style={{ fontWeight: 700, fontSize: '13px', color: Math.abs(total - 100) > 0.001 ? 'var(--erp-text-error)' : '#16a34a' }}>Total <span style={{ fontWeight: 400 }}>{total}%</span></span>
            </div>
            <div style={{ fontSize: '12.5px', color: 'var(--erp-text-muted)' }}>Changes apply to new orders. Existing orders keep their payments.</div>
          </div>
        </FormDialog>
      )}
    </div>
  );
};
