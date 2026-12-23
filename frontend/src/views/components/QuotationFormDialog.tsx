import { useErrorToast } from '../../lib/notify';
import React, { useEffect, useState, useMemo } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '../../controllers/apiClient';
import { useAuth } from '../../context/AuthContext';
import { FormDialog, FormField } from './FormDialog';
import { ContactFormDialog } from './ContactFormDialog';
import { addDaysYmd, contactText, fmtMoney, todayYmd } from '../../models/salesPhase1';
import type { CatalogItem, DocumentContact, SalesCustomer, SalesQuotation } from '../../models/salesPhase1';

import { Combobox } from '@/components/ui/combobox';
import { AppSelect } from '@/components/ui/app-select';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { DatePicker } from '@/components/ui/date-picker';
interface EditorLine {
  catalog_item_code: string;
  /** Only for items typed by hand (code CUSTOM). */
  item_name?: string;
  uom?: string;
  width_mm: number;
  height_mm: number;
  quantity: number;
  unit_price: number;
  note: string;
}

const DEFAULT_NOTES =
  '• Price includes material, fabrication and delivery within 25 provinces.\n' +
  '• Payment: 30% deposit before production, 50% before ready for delivery, 20% on delivery.\n' +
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
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useErrorToast(error, setError);

  const [customerId, setCustomerId] = useState<string>(searchParams?.customerId || '');
  const [contactIds, setContactIds] = useState<number[]>([]);
  // persons already on the edited quotation, still shown after being removed from the customer
  const [savedContacts, setSavedContacts] = useState<DocumentContact[]>([]);
  const [newContactOpen, setNewContactOpen] = useState(false);
  const [salesperson, setSalesperson] = useState<string>('');
  const [quoteDate, setQuoteDate] = useState<string>(todayYmd());
  const [validUntil, setValidUntil] = useState<string>(addDaysYmd(todayYmd(), 15));
  const [siteAddress, setSiteAddress] = useState<string>('');
  const [discountPercent, setDiscountPercent] = useState<number>(0);
  const [vatPercent, setVatPercent] = useState<number>(0); // only old documents carry VAT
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
  useErrorToast(newCustError, setNewCustError);
  const [newCustSaving, setNewCustSaving] = useState(false);

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    e.stopPropagation(); // React bubbles submit through the portal into the quotation form
    if (!newCust.company.trim() || !newCust.name.trim() || !newCust.phone.trim()) {
      setNewCustError('Company, contact person and phone are required.');
      return;
    }
    setNewCustSaving(true);
    setNewCustError(null);
    try {
      const created = await api.post<SalesCustomer>('/sales-customers/', {
        ...newCust,
        salesperson: salesperson || (role === 'Sales' ? currentUser?.username : salesUsers[0]?.username) || '',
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
        const [cList, catList] = await Promise.all([
          api.get<SalesCustomer[]>('/sales-customers/'),
          api.get<CatalogItem[]>('/catalog-items/'),
        ]);
        if (!mounted) return;
        setCustomers(cList);
        setCatalog(catList);

        const sourceId = params.quotationId || searchParams?.duplicateFrom;
        if (sourceId) {
          const existing = await api.get<SalesQuotation>(`/sales-quotations/${sourceId}`);
          if (!mounted) return;
          setCustomerId(String(existing.customer_id));
          if (isEdit) {
            setSavedContacts(existing.contacts);
            setContactIds(existing.contacts.map(p => p.id));
          } else {
            // a copy can only carry persons the customer still has
            const still = cList.find(x => x.id === existing.customer_id)?.contacts || [];
            setContactIds(existing.contacts.map(p => p.id).filter(id => still.some(x => x.id === id)));
          }
          setSalesperson(existing.salesperson || '');
          setQuoteDate(isEdit && !revise ? existing.quote_date : todayYmd());
          setValidUntil(isEdit && !revise ? existing.valid_until_date : addDaysYmd(todayYmd(), 15));
          setSiteAddress(existing.site_address || '');
          setDiscountPercent(existing.discount_percent || 0);
          setVatPercent((isEdit || revise) && existing.vat_enabled ? existing.vat_percent ?? 10 : 0);
          setNotes(existing.notes || DEFAULT_NOTES);
          setQuoteTitle(revise ? `Revise ${existing.quotation_number} (v${existing.version + 1})` : isEdit ? `Edit ${existing.quotation_number} (v${existing.version})` : 'New Quotation (Copy)');
          setLines(
            existing.lines.map(l => ({
              catalog_item_code: l.catalog_item_code,
              item_name: l.item_name_en,
              uom: l.uom,
              width_mm: l.width_mm,
              height_mm: l.height_mm,
              quantity: l.quantity,
              unit_price: Number(l.unit_price || 0),
              note: l.note || '',
            }))
          );
        } else {
          setSalesperson(role === 'Sales' ? currentUser?.username || '' : salesUsers[0]?.username || '');
          if (searchParams?.customerId) {
            const c = cList.find(x => String(x.id) === String(searchParams.customerId));
            if (c) {
              setContactIds(c.contacts.filter(x => x.is_main).map(x => x.id));
              setSiteAddress(c.address || '');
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


  const itemOf = (l: EditorLine) => (l.catalog_item_code === 'CUSTOM' ? { uom: l.uom || 'set' } : catalogMap[l.catalog_item_code]);
  const setLine = (idx: number, patch: Partial<EditorLine>) =>
    setLines(prev => prev.map((x, i) => (i === idx ? { ...x, ...patch } : x)));

  const itemLabel = (x: { name_kh: string; uom: string }) => `${x.name_kh} (${x.uom})`;
  const itemGroups = CATEGORIES.map(cat => ({ label: cat, items: catalog.filter(x => x.category === cat).map(itemLabel) })).filter(g => g.items.length);
  // A name from the list is that catalog item; anything else is an item typed by hand.
  const handleItemText = (idx: number, text: string) => {
    const found = catalog.find(x => itemLabel(x) === text);
    if (found) {
      if (found.code !== lines[idx].catalog_item_code) handleLineItemChange(idx, found.code);
    } else if (lines[idx].catalog_item_code === 'CUSTOM') {
      setLine(idx, { item_name: text });
    } else {
      setLine(idx, { catalog_item_code: 'CUSTOM', item_name: text, uom: 'set', unit_price: 0, width_mm: 0, height_mm: 0 });
    }
  };

  const calcBillable = (l: EditorLine) => {
    const item = itemOf(l);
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
    if (val !== customerId) {
      setSavedContacts([]);
      setContactIds(c ? c.contacts.filter(x => x.is_main).map(x => x.id) : []);
    }
    if (c) {
      if (!siteAddress && c.address) setSiteAddress(c.address);
      if (role !== 'Sales' && c.salesperson) setSalesperson(c.salesperson);
    }
  };

  const ownContacts = customers.find(x => String(x.id) === customerId)?.contacts || [];
  const contactChoices: Array<DocumentContact & { removed?: boolean }> = [
    ...ownContacts,
    ...savedContacts.filter(p => !ownContacts.some(x => x.id === p.id)).map(p => ({ ...p, removed: true })),
  ];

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
    if (!isEdit && contactChoices.length > 0 && contactIds.length === 0) {
      setError('Tick at least one person in charge.');
      return;
    }
    if (lines.some(l => l.catalog_item_code === 'CUSTOM' && !l.item_name?.trim())) {
      setError('Enter a name for each item typed by hand.');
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
        contact_ids: contactIds,
        salesperson: salesperson || undefined,
        quote_date: quoteDate,
        valid_until_date: validUntil,
        site_address: siteAddress,
        discount_percent: Number(discountPercent) || 0,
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
              <button type="button" onClick={() => setNewCustOpen(true)} style={{ background: 'none', border: '1px solid var(--erp-border)', borderRadius: '8px', padding: '3px 10px', cursor: 'pointer', fontSize: '12.5px', fontWeight: 600, color: 'var(--erp-primary)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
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
          {customerId && (
            <FormField
              label="Person(s) in charge"
              full
              action={can('manage_customers') && (
                <button type="button" onClick={() => setNewContactOpen(true)} style={{ background: 'none', border: '1px solid var(--erp-border)', borderRadius: '8px', padding: '3px 10px', cursor: 'pointer', fontSize: '12.5px', fontWeight: 600, color: 'var(--erp-primary)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  <Plus size={13} /> Add contact
                </button>
              )}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 24px', fontSize: '13.5px' }}>
                {contactChoices.map(p => (
                  <label key={p.id} style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={contactIds.includes(p.id)}
                      onChange={e => setContactIds(ids => (e.target.checked ? [...ids, p.id] : ids.filter(id => id !== p.id)))}
                    />
                    {contactText(p)}{p.removed ? ' – removed from customer' : ''}
                  </label>
                ))}
              </div>
            </FormField>
          )}
          <FormField label="Salesperson">
            <AppSelect value={salesperson} placeholder="Select salesperson" onChange={e => setSalesperson(e.target.value)}>
              {salesUsers.map(u => (
                <option key={u.username} value={u.username}>
                  {u.full_name}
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
            <Textarea rows={3} className="resize-y" value={siteAddress} placeholder="Enter site address" onChange={e => setSiteAddress(e.target.value)} />
          </FormField>


          <div className="col-span-full" style={{ border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden' }}>
            <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--erp-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 700 }}>Line items</span>
              <Button type="button" variant="secondary" size="sm" onClick={handleAddLine}>
                <Plus size={14} /> Add line
              </Button>
            </div>
            <div className="erp-scroll" style={{ overflow: 'auto', maxHeight: 320 }}>
              <table className="erp-table">
                <thead>
                  <tr>
                    <th style={{ minWidth: '240px' }}>Item</th>
                    <th>Unit</th>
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
                    const ci = itemOf(l);
                    const dimW = ci?.uom === 'm²' || ci?.uom === 'm';
                    const dimH = ci?.uom === 'm²';
                    return (
                      <tr key={idx}>
                        <td>
                          <Combobox
                            value={catalogMap[l.catalog_item_code] ? itemLabel(catalogMap[l.catalog_item_code]) : l.item_name || ''}
                            onValueChange={text => handleItemText(idx, text)}
                            groups={itemGroups}
                            aria-label={`Line ${idx + 1} item`}
                            placeholder="Select or type an item"
                          />
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          {l.catalog_item_code === 'CUSTOM' ? (
                            <AppSelect className="w-24" value={l.uom || 'set'} onChange={e => setLine(idx, { uom: e.target.value })}>
                              {['m²', 'm', 'set', 'lot'].map(u => <option key={u} value={u}>{u}</option>)}
                            </AppSelect>
                          ) : (
                            ci?.uom || ''
                          )}
                        </td>
                        <td>
                          <Input value={l.note} aria-label={`Line ${idx + 1} spec, colour or glass`} placeholder="Enter colour, glass or spec" onChange={e => setLines(prev => prev.map((x, i) => (i === idx ? { ...x, note: e.target.value } : x)))} />
                        </td>
                        <td>{input(idx, 'width_mm', { min: 0, disabled: !dimW, 'aria-label': `Line ${idx + 1} width or length (mm)`, placeholder: dimW ? 'Width (mm)' : undefined, className: 'w-24', value: dimW ? l.width_mm || '' : '' }, n => Math.max(0, n))}</td>
                        <td>{input(idx, 'height_mm', { min: 0, disabled: !dimH, 'aria-label': `Line ${idx + 1} height (mm)`, placeholder: dimH ? 'Height (mm)' : undefined, className: 'w-24', value: dimH ? l.height_mm || '' : '' }, n => Math.max(0, n))}</td>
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
              ...(vatPercent > 0 ? [[`VAT (${vatPercent}%)`, fmtMoney(vatAmt), undefined] as const] : []),
            ].map(([label, value, color]) => (
              <div key={label} style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{label}</span>
                <span style={{ color }}>{value}</span>
              </div>
            ))}
            <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--erp-border)', paddingTop: '10px', fontWeight: 800, fontSize: '16px' }}>
              <span>Grand total</span>
              <span style={{ fontWeight: 400 }}>{fmtMoney(grandTotal)}</span>
            </div>
          </div>
        </>
      )}
    </FormDialog>
      {newContactOpen && (
        <ContactFormDialog
          customerId={customerId}
          onClose={() => setNewContactOpen(false)}
          onSaved={contact => {
            setCustomers(prev => prev.map(c => (String(c.id) === customerId
              ? { ...c, contacts: [...c.contacts.map(x => (contact.is_main ? { ...x, is_main: false } : x)), contact] }
              : c)));
            setContactIds(ids => [...ids, contact.id]);
          }}
        />
      )}
      <FormDialog
        isOpen={newCustOpen}
        onClose={() => setNewCustOpen(false)}
        title="New Customer"
        columns={1}
        saving={newCustSaving}
        submitText="Create Customer"
        onSubmit={handleCreateCustomer}
      >
        <FormField label="Company" required>
          <Input value={newCust.company} placeholder="Enter company name" onChange={e => setNewCust(p => ({ ...p, company: e.target.value }))} />
        </FormField>
        <FormField label="Contact person" required>
          <Input value={newCust.name} placeholder="Enter contact person's name" onChange={e => setNewCust(p => ({ ...p, name: e.target.value }))} />
        </FormField>
        <FormField label="Phone" required>
          <Input value={newCust.phone} placeholder="Enter phone number" onChange={e => setNewCust(p => ({ ...p, phone: e.target.value }))} />
        </FormField>
      </FormDialog>
    </>
  );
};
