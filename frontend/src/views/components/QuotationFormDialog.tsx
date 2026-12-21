import React, { useEffect, useState, useMemo } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '../../controllers/apiClient';
import { useAuth } from '../../context/AuthContext';
import { FormDialog, FormField } from './FormDialog';
import { addDaysYmd, fmtMoney, todayYmd } from '../../models/salesPhase1';
import type { CatalogItem, SalesCustomer, SalesQuotation } from '../../models/salesPhase1';
import type { PaymentTerm } from '../../models/types';

import { AppSelect } from '@/components/ui/app-select';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { DatePicker } from '@/components/ui/date-picker';
interface EditorLine {
  catalog_item_code: string;
  width_mm: number;
  height_mm: number;
  quantity: number;
  unit_price: number;
  note: string;
}

const DEFAULT_NOTES =
  '• Price includes material, fabrication and delivery within 25 provinces.\n' +
  '• Payment: 30% deposit before production, 50% when production starts, 20% on delivery.\n' +
  '• Warranty: 1 year hardware & fittings; aluminium profiles 5 years against corrosion.\n' +
  '• Production lead time: 7–14 working days after deposit.';

const CATEGORIES = ['Window', 'Door', 'Partition', 'Roof', 'Furniture', 'Bathroom', 'Accessory', 'Service'];

interface Props {
  onClose: () => void;
  /** Called with the saved quotation id. */
  onSaved: (id: number) => void;
  /** Edit this quotation; omit to create. */
  quotationId?: string;
  duplicateFrom?: string;
  /** Edit as a new version: the version is only bumped when the form is saved. */
  revise?: boolean;
  customerId?: string;
}

/** New / edit quotation, shown as a dialog. Mount it only while open. */
export const QuotationFormDialog: React.FC<Props> = ({ onClose, onSaved, quotationId, duplicateFrom, revise, customerId: presetCustomerId }) => {
  const params = { quotationId };
  const searchParams = { customerId: presetCustomerId, duplicateFrom };
  const isEdit = Boolean(quotationId);
  const { users, currentUser, role, can, refreshNavCounts } = useAuth();

  const [customers, setCustomers] = useState<SalesCustomer[]>([]);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [terms, setTerms] = useState<PaymentTerm[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [customerId, setCustomerId] = useState<string>(searchParams?.customerId || '');
  const [salesperson, setSalesperson] = useState<string>('');
  const [paymentTermId, setPaymentTermId] = useState<string>('');
  const [quoteDate, setQuoteDate] = useState<string>(todayYmd());
  const [validUntil, setValidUntil] = useState<string>(addDaysYmd(todayYmd(), 15));
  const [siteAddress, setSiteAddress] = useState<string>('');
  const [discountPercent, setDiscountPercent] = useState<number>(0);
  const [vatPercent, setVatPercent] = useState<number>(10);
  const [notes, setNotes] = useState<string>(DEFAULT_NOTES);
  const [quoteTitle, setQuoteTitle] = useState<string>('New Quotation');
  const [lines, setLines] = useState<EditorLine[]>([
    { catalog_item_code: 'SW-01', width_mm: 1200, height_mm: 1200, quantity: 1, unit_price: 65, note: '' },
  ]);

  const salesUsers = users.filter(u => u.role === 'Sales');

  // Quick "new customer" shortcut
  const [newCustOpen, setNewCustOpen] = useState(false);
  const [newCust, setNewCust] = useState({ name: '', company: '', phone: '' });
  const [newCustError, setNewCustError] = useState<string | null>(null);
  const [newCustSaving, setNewCustSaving] = useState(false);

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation(); // React bubbles submit through the portal into the quotation form
    if (!newCust.name.trim() || !newCust.phone.trim()) {
      setNewCustError('Contact name and phone are required.');
      return;
    }
    setNewCustSaving(true);
    setNewCustError(null);
    try {
      const defTerm = terms.find(t => t.is_default) || terms[0];
      const created = await api.post<SalesCustomer>('/sales-customers/', {
        ...newCust,
        salesperson: salesperson || (role === 'Sales' ? currentUser?.username : salesUsers[0]?.username) || '',
        default_payment_term_id: defTerm ? defTerm.id : null,
      });
      setCustomers(prev => [...prev, created]);
      handleCustomerChange(String(created.id), [...customers, created]);
      setNewCustOpen(false);
      setNewCust({ name: '', company: '', phone: '' });
    } catch (err: any) {
      setNewCustError(String(err.message).includes('duplicate_phone') ? 'A customer with this phone number already exists.' : err.message || 'Unable to create customer.');
    } finally {
      setNewCustSaving(false);
    }
  };

  useEffect(() => {
    let mounted = true;
    async function init() {
      setLoading(true);
      try {
        const [cList, catList, tList] = await Promise.all([
          api.get<SalesCustomer[]>('/sales-customers/'),
          api.get<CatalogItem[]>('/catalog-items/'),
          api.get<PaymentTerm[]>('/settings/payment-terms'),
        ]);
        if (!mounted) return;
        setCustomers(cList);
        setCatalog(catList);
        setTerms(tList);

        const defTerm = tList.find(t => t.is_default) || tList[0];
        const sourceId = params.quotationId || searchParams?.duplicateFrom;
        if (sourceId) {
          const existing = await api.get<SalesQuotation>(`/sales-quotations/${sourceId}`);
          if (!mounted) return;
          setCustomerId(String(existing.customer_id));
          setSalesperson(existing.salesperson || '');
          setPaymentTermId(existing.payment_term_id ? String(existing.payment_term_id) : defTerm ? String(defTerm.id) : '');
          setQuoteDate(isEdit && !revise ? existing.quote_date : todayYmd());
          setValidUntil(isEdit && !revise ? existing.valid_until_date : addDaysYmd(todayYmd(), 15));
          setSiteAddress(existing.site_address || '');
          setDiscountPercent(existing.discount_percent || 0);
          setVatPercent(existing.vat_enabled ? existing.vat_percent ?? 10 : 0);
          setNotes(existing.notes || DEFAULT_NOTES);
          setQuoteTitle(revise ? `Revise ${existing.quotation_number} (v${existing.version + 1})` : isEdit ? `Edit ${existing.quotation_number} (v${existing.version})` : 'New Quotation (Copy)');
          setLines(
            existing.lines.map(l => ({
              catalog_item_code: l.catalog_item_code,
              width_mm: l.width_mm,
              height_mm: l.height_mm,
              quantity: l.quantity,
              unit_price: Number(l.unit_price || 0),
              note: l.note || '',
            }))
          );
        } else {
          if (defTerm) setPaymentTermId(String(defTerm.id));
          setSalesperson(role === 'Sales' ? currentUser?.username || '' : salesUsers[0]?.username || '');
          if (searchParams?.customerId) {
            const c = cList.find(x => String(x.id) === String(searchParams.customerId));
            if (c) {
              setSiteAddress(c.address || '');
              if (c.default_payment_term_id) setPaymentTermId(String(c.default_payment_term_id));
              if (c.salesperson) setSalesperson(c.salesperson);
            }
          }
          if (catList.length > 0) {
            const first = catList[0];
            setLines([
              {
                catalog_item_code: first.code,
                width_mm: first.uom === 'm²' ? 1200 : first.uom === 'm' ? 1000 : 0,
                height_mm: first.uom === 'm²' ? 1200 : 0,
                quantity: 1,
                unit_price: first.unit_price,
                note: '',
              },
            ]);
          }
        }
      } catch (e: any) {
        if (mounted) setError(e.message || 'Unable to load quotation editor.');
      } finally {
        if (mounted) setLoading(false);
      }
    }
    init();
    return () => {
      mounted = false;
    };
  }, [params.quotationId, searchParams?.customerId, searchParams?.duplicateFrom]);

  const catalogMap = useMemo(() => {
    const m: Record<string, CatalogItem> = {};
    catalog.forEach(c => {
      m[c.code] = c;
    });
    return m;
  }, [catalog]);


  const calcBillable = (l: EditorLine) => {
    const item = catalogMap[l.catalog_item_code];
    if (!item) return l.quantity;
    if (item.uom === 'm²' && l.width_mm > 0 && l.height_mm > 0) {
      return Math.round(((l.width_mm * l.height_mm) / 1_000_000) * l.quantity * 100) / 100;
    }
    if (item.uom === 'm' && l.width_mm > 0) {
      return Math.round((l.width_mm / 1000) * l.quantity * 100) / 100;
    }
    return l.quantity;
  };

  const calcLineAmount = (l: EditorLine) => Math.round(calcBillable(l) * (Number(l.unit_price) || 0) * 100) / 100;

  const subtotal = Math.round(lines.reduce((s, l) => s + calcLineAmount(l), 0) * 100) / 100;
  const discAmt = Math.round(subtotal * (Number(discountPercent) || 0) * 100) / 10000;
  const netTotal = Math.round((subtotal - discAmt) * 100) / 100;
  const vatAmt = Math.round(netTotal * vatPercent) / 100;
  const grandTotal = Math.round((netTotal + vatAmt) * 100) / 100;

  const handleCustomerChange = (val: string, list: SalesCustomer[] = customers) => {
    setCustomerId(val);
    const c = list.find(x => String(x.id) === val);
    if (c) {
      if (c.default_payment_term_id) setPaymentTermId(String(c.default_payment_term_id));
      if (!siteAddress && c.address) setSiteAddress(c.address);
      if (role !== 'Sales' && c.salesperson) setSalesperson(c.salesperson);
    }
  };

  const handleLineItemChange = (idx: number, code: string) => {
    const ci = catalogMap[code];
    setLines(prev =>
      prev.map((l, i) => {
        if (i !== idx) return l;
        return {
          ...l,
          catalog_item_code: code,
          unit_price: ci ? ci.unit_price : l.unit_price,
          width_mm: ci?.uom === 'm²' ? l.width_mm || 1200 : ci?.uom === 'm' ? l.width_mm || 1000 : 0,
          height_mm: ci?.uom === 'm²' ? l.height_mm || 1200 : 0,
        };
      })
    );
  };

  const handleAddLine = () => {
    const first = catalog[0];
    setLines(prev => [
      ...prev,
      {
        catalog_item_code: first?.code || 'SW-01',
        width_mm: first?.uom === 'm²' ? 1200 : first?.uom === 'm' ? 1000 : 0,
        height_mm: first?.uom === 'm²' ? 1200 : 0,
        quantity: 1,
        unit_price: first?.unit_price || 0,
        note: '',
      },
    ]);
  };

  const handleSave = async (mode: 'Draft' | 'Sent') => {
    setError(null);
    if (!customerId) {
      setError('Please select a customer.');
      return;
    }
    if (grandTotal <= 0) {
      setError('Add at least one line item with a price.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        customer_id: Number(customerId),
        salesperson: salesperson || undefined,
        payment_term_id: paymentTermId ? Number(paymentTermId) : null,
        quote_date: quoteDate,
        valid_until_date: validUntil,
        site_address: siteAddress,
        discount_percent: Number(discountPercent) || 0,
        vat_enabled: vatPercent > 0,
        vat_percent: vatPercent,
        notes,
        status: mode,
        lines,
      };
      if (revise) await api.post(`/sales-quotations/${params.quotationId}/revise`, {});
      const saved = isEdit
        ? await api.put<SalesQuotation>(`/sales-quotations/${params.quotationId}`, payload)
        : await api.post<SalesQuotation>('/sales-quotations/', payload);
      await refreshNavCounts();
      onSaved(saved.id);
    } catch (e: any) {
      setError(e.message || 'Unable to save quotation.');
    } finally {
      setSaving(false);
    }
  };

  const input = (idx: number, key: keyof EditorLine, props: React.ComponentProps<typeof Input>, clamp?: (n: number) => number) => (
    <Input
      type="number"
      {...props}
      onChange={e =>
        setLines(prev => prev.map((x, i) => (i === idx ? { ...x, [key]: clamp ? clamp(Number(e.target.value) || 0) : e.target.value } : x)))
      }
    />
  );


  return (
    <>
    <FormDialog
      isOpen
      onClose={onClose}
      title={quoteTitle}
      columns={3}
      expandable
      maxWidth="1120px"
      saving={saving}
      error={error}
      submitText="Save Draft"
      submitVariant="success"
      onSubmit={e => {
        e.preventDefault();
        handleSave('Draft');
      }}
      extraActions={
        role === 'Owner' ? (
          <Button type="button" variant="secondary" disabled={saving} onClick={() => handleSave('Sent')}>
            Save &amp; Mark Sent
          </Button>
        ) : undefined
      }
    >
      {loading ? (
        <FormField label="" full>
          <span style={{ color: 'var(--erp-text-muted)' }}>Loading...</span>
        </FormField>
      ) : (
        <>
          <FormField
            label="Customer"
            required
            action={can('manage_customers') && (
              <button type="button" onClick={() => setNewCustOpen(true)} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: '12.5px', fontWeight: 600, color: 'var(--erp-primary)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                <Plus size={13} /> Create new customer
              </button>
            )}
          >
            <AppSelect value={customerId} onChange={e => handleCustomerChange(e.target.value)}>
              <option value="">Select customer...</option>
              {customers.map(c => (
                <option key={c.id} value={c.id}>
                  {c.company || c.name} – {c.phone}
                </option>
              ))}
            </AppSelect>
          </FormField>
          <FormField label="Salesperson">
            <AppSelect value={salesperson} onChange={e => setSalesperson(e.target.value)}>
              {salesUsers.map(u => (
                <option key={u.username} value={u.username}>
                  {u.full_name}
                </option>
              ))}
            </AppSelect>
          </FormField>
          <FormField label="Payment term">
            <AppSelect value={paymentTermId} onChange={e => setPaymentTermId(e.target.value)}>
              {terms.map(t => (
                <option key={t.id} value={t.id}>
                  {t.name_en}
                </option>
              ))}
            </AppSelect>
          </FormField>
          <FormField label="Quotation date">
            <DatePicker value={quoteDate} onChange={setQuoteDate} />
          </FormField>
          <FormField label="Valid until">
            <DatePicker value={validUntil} onChange={setValidUntil} />
          </FormField>
          <FormField label="Delivery address" full>
            <Textarea rows={3} className="resize-y" value={siteAddress} onChange={e => setSiteAddress(e.target.value)} />
          </FormField>


          <div className="col-span-full" style={{ border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden' }}>
            <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--erp-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 700 }}>Line items</span>
              <Button type="button" variant="secondary" size="sm" onClick={handleAddLine}>
                <Plus size={14} /> Add line
              </Button>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table className="erp-table">
                <thead>
                  <tr>
                    <th style={{ minWidth: '240px' }}>Item</th>
                    <th style={{ minWidth: '150px' }}>Spec / colour / glass</th>
                    <th>W / Length (mm)</th>
                    <th>H (mm)</th>
                    <th>Qty</th>
                    <th style={{ textAlign: 'right' }}>Billable</th>
                    <th>Unit price $</th>
                    <th style={{ textAlign: 'right' }}>Amount</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l, idx) => {
                    const ci = catalogMap[l.catalog_item_code];
                    const dimW = ci?.uom === 'm²' || ci?.uom === 'm';
                    const dimH = ci?.uom === 'm²';
                    return (
                      <tr key={idx}>
                        <td>
                          <AppSelect value={l.catalog_item_code} onChange={e => handleLineItemChange(idx, e.target.value)}>
                            {CATEGORIES.map(cat => {
                              const catItems = catalog.filter(x => x.category === cat);
                              if (!catItems.length) return null;
                              return (
                                <optgroup key={cat} label={cat}>
                                  {catItems.map(x => (
                                    <option key={x.code} value={x.code}>
                                      {x.name_kh} ({x.uom})
                                    </option>
                                  ))}
                                </optgroup>
                              );
                            })}
                          </AppSelect>
                        </td>
                        <td>
                          <Input value={l.note} onChange={e => setLines(prev => prev.map((x, i) => (i === idx ? { ...x, note: e.target.value } : x)))} />
                        </td>
                        <td>{input(idx, 'width_mm', { min: 0, disabled: !dimW, className: 'w-24', value: dimW ? l.width_mm || '' : '' }, n => Math.max(0, n))}</td>
                        <td>{input(idx, 'height_mm', { min: 0, disabled: !dimH, className: 'w-24', value: dimH ? l.height_mm || '' : '' }, n => Math.max(0, n))}</td>
                        <td>{input(idx, 'quantity', { min: 1, className: 'w-20', value: l.quantity }, n => Math.max(1, n || 1))}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          {calcBillable(l)} {ci?.uom || ''}
                        </td>
                        <td>{input(idx, 'unit_price', { min: 0, step: '0.01', className: 'w-28', value: l.unit_price }, n => Math.max(0, n))}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700, whiteSpace: 'nowrap' }}>{fmtMoney(calcLineAmount(l))}</td>
                        <td>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            disabled={lines.length < 2}
                            style={{ color: '#dc2626' }}
                            onClick={() => setLines(prev => prev.filter((_, i) => i !== idx))}
                          >
                            <Trash2 size={14} />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="col-span-full" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px 28px' }}>
            {([
              ['Discount (%)', discountPercent, setDiscountPercent],
              ['VAT rate (%)', vatPercent, setVatPercent],
            ] as const).map(([label, value, set]) => (
              <label key={label} style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13px', fontWeight: 600 }}>
                {label}
                <Input
                  type="number"
                  min={0}
                  max={100}
                  className="w-24"
                  value={value}
                  onChange={e => set(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                />
              </label>
            ))}
          </div>
          <div className="col-span-full" style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '14px' }}>
            {[
              ['Subtotal', fmtMoney(subtotal), undefined],
              [`Discount (${discountPercent}%)`, `−${fmtMoney(discAmt)}`, discAmt > 0 ? '#dc2626' : undefined],
              [`VAT (${vatPercent}%)`, fmtMoney(vatAmt), undefined],
            ].map(([label, value, color]) => (
              <div key={label} style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{label}</span>
                <b style={{ color }}>{value}</b>
              </div>
            ))}
            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--erp-border)', paddingTop: '10px', fontWeight: 800, fontSize: '16px' }}>
              <span>Grand total</span>
              <span>{fmtMoney(grandTotal)}</span>
            </div>
          </div>
        </>
      )}
    </FormDialog>
      <FormDialog
        isOpen={newCustOpen}
        onClose={() => setNewCustOpen(false)}
        title="New Customer"
        columns={1}
        saving={newCustSaving}
        error={newCustError}
        submitText="Create Customer"
        onSubmit={handleCreateCustomer}
      >
        <FormField label="Contact name" required>
          <Input value={newCust.name} onChange={e => setNewCust(p => ({ ...p, name: e.target.value }))} />
        </FormField>
        <FormField label="Company">
          <Input value={newCust.company} onChange={e => setNewCust(p => ({ ...p, company: e.target.value }))} />
        </FormField>
        <FormField label="Phone" required>
          <Input value={newCust.phone} onChange={e => setNewCust(p => ({ ...p, phone: e.target.value }))} />
        </FormField>
      </FormDialog>
    </>
  );
};
