import React, { useEffect, useState, useMemo } from 'react';
import { useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { PaymentRatingBadge } from '../../components/PaymentRatingBadge';
import { addDaysYmd, fmtMoney, todayYmd } from '../../../models/salesPhase1';
import type { CatalogItem, SalesCustomer, SalesQuotation } from '../../../models/salesPhase1';
import type { PaymentTerm } from '../../../models/types';

import { AppSelect } from '@/components/ui/app-select';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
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

export const QuotationEditorView: React.FC = () => {
  const params = useParams({ strict: false }) as { quotationId?: string };
  const searchParams = useSearch({ strict: false }) as { customerId?: string; duplicateFrom?: string };
  const isEdit = Boolean(params.quotationId);
  const navigate = useNavigate();
  const { users, currentUser, role, refreshNavCounts } = useAuth();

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
  const [vatEnabled, setVatEnabled] = useState<boolean>(false);
  const [notes, setNotes] = useState<string>(DEFAULT_NOTES);
  const [quoteTitle, setQuoteTitle] = useState<string>('New Quotation');
  const [lines, setLines] = useState<EditorLine[]>([
    { catalog_item_code: 'SW-01', width_mm: 1200, height_mm: 1200, quantity: 1, unit_price: 65, note: '' },
  ]);

  const salesUsers = users.filter(u => u.role === 'Sales');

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
          setQuoteDate(isEdit ? existing.quote_date : todayYmd());
          setValidUntil(isEdit ? existing.valid_until_date : addDaysYmd(todayYmd(), 15));
          setSiteAddress(existing.site_address || '');
          setDiscountPercent(existing.discount_percent || 0);
          setVatEnabled(Boolean(existing.vat_enabled));
          setNotes(existing.notes || DEFAULT_NOTES);
          setQuoteTitle(isEdit ? `Edit ${existing.quotation_number} (v${existing.version})` : 'New Quotation (Copy)');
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
              setVatEnabled(c.customer_type !== 'Retail');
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

  const selectedCustomer = customers.find(c => String(c.id) === customerId);
  const selectedTerm = terms.find(t => String(t.id) === paymentTermId);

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
  const vatAmt = vatEnabled ? Math.round(netTotal * 0.1 * 100) / 100 : 0;
  const grandTotal = Math.round((netTotal + vatAmt) * 100) / 100;

  const handleCustomerChange = (val: string) => {
    setCustomerId(val);
    const c = customers.find(x => String(x.id) === val);
    if (c) {
      if (c.default_payment_term_id) setPaymentTermId(String(c.default_payment_term_id));
      if (!siteAddress && c.address) setSiteAddress(c.address);
      if (role !== 'Sales' && c.salesperson) setSalesperson(c.salesperson);
      setVatEnabled(c.customer_type !== 'Retail');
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
        vat_enabled: vatEnabled,
        notes,
        status: mode,
        lines,
      };
      const saved = isEdit
        ? await api.put<SalesQuotation>(`/sales-quotations/${params.quotationId}`, payload)
        : await api.post<SalesQuotation>('/sales-quotations/', payload);
      await refreshNavCounts();
      navigate({ to: `/quotations/${saved.id}` });
    } catch (e: any) {
      setError(e.message || 'Unable to save quotation.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="erp-content" style={{ padding: '24px', color: 'var(--erp-text-muted)' }}>Loading editor...</div>;
  }

  return (
    <div className="erp-content" style={{ padding: '20px 24px', overflowY: 'auto', flex: 1 }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
        <div>
          <h1 style={{ fontSize: '21px', fontWeight: 700 }}>{quoteTitle}</h1>
          <p style={{ color: 'var(--erp-text-muted)', marginTop: '4px' }}>
            Width × height in mm → system calculates m² automatically. Kitchen/wardrobe use length (m).
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            type="button"
            className="erp-btn"
            onClick={() => navigate({ to: isEdit ? `/quotations/${params.quotationId}` : '/quotations' })}
          >
            Cancel
          </button>
          <button type="button" className="erp-btn" disabled={saving} onClick={() => handleSave('Draft')}>
            Save Draft
          </button>
          <button type="button" className="erp-btn erp-btn-primary" disabled={saving} onClick={() => handleSave('Sent')}>
            Save &amp; Mark Sent
          </button>
        </div>
      </div>

      {error && (
        <div style={{ marginBottom: '14px', color: 'var(--erp-text-error)', fontSize: '13.5px', fontWeight: 600 }}>
          {error}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(280px, 1fr)', gap: '16px' }}>
        {/* Left: Form fields + customer risk */}
        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Customer *</label>
              <AppSelect className="erp-input" value={customerId} onChange={e => handleCustomerChange(e.target.value)}>
                <option value="">Select customer...</option>
                {customers.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.company || c.name} – {c.phone}
                  </option>
                ))}
              </AppSelect>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Salesperson</label>
              <AppSelect
                className="erp-input"
                disabled={role === 'Sales'}
                value={salesperson}
                onChange={e => setSalesperson(e.target.value)}
              >
                {salesUsers.map(u => (
                  <option key={u.username} value={u.username}>
                    {u.full_name}
                  </option>
                ))}
              </AppSelect>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Payment term</label>
              <AppSelect className="erp-input" value={paymentTermId} onChange={e => setPaymentTermId(e.target.value)}>
                {terms.map(t => (
                  <option key={t.id} value={t.id}>
                    {t.name_en}
                  </option>
                ))}
              </AppSelect>
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Quotation date</label>
              <Input className="erp-input" type="date" value={quoteDate} onChange={e => setQuoteDate(e.target.value)} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Valid until</label>
              <Input className="erp-input" type="date" value={validUntil} onChange={e => setValidUntil(e.target.value)} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Site / delivery address</label>
              <Input className="erp-input" value={siteAddress} onChange={e => setSiteAddress(e.target.value)} />
            </div>
          </div>

          {selectedCustomer && (
            <div
              style={{
                marginTop: '14px',
                padding: '10px 12px',
                borderRadius: '10px',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px',
                fontSize: '13px',
                backgroundColor:
                  selectedCustomer.stats.rating === 'C' || selectedCustomer.stats.rating === 'D'
                    ? '#fef2f2'
                    : selectedCustomer.stats.rating === 'B'
                    ? '#fffbeb'
                    : '#f0fdf4',
                border: `1px solid ${
                  selectedCustomer.stats.rating === 'C' || selectedCustomer.stats.rating === 'D'
                    ? '#fecaca'
                    : selectedCustomer.stats.rating === 'B'
                    ? '#fde68a'
                    : '#bbf7d0'
                }`,
              }}
            >
              <PaymentRatingBadge rating={selectedCustomer.stats.rating} />
              <div>
                <b>{selectedCustomer.company || selectedCustomer.name}</b> – {selectedCustomer.stats.rating_label}. Outstanding{' '}
                {fmtMoney(selectedCustomer.stats.outstanding)}
                {selectedCustomer.stats.overdue > 0 && (
                  <>
                    , <b>overdue {fmtMoney(selectedCustomer.stats.overdue)}</b>
                  </>
                )}
                .
                {(selectedCustomer.stats.rating === 'C' || selectedCustomer.stats.rating === 'D') && (
                  <b> Suggest term: 100% before production.</b>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right: Summary & Payment Schedule */}
        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
          <div style={{ fontWeight: 700, marginBottom: '12px' }}>Summary</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '12px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '4px' }}>Discount %</label>
              <Input
                className="erp-input"
                type="number"
                min={0}
                max={100}
                value={discountPercent}
                onChange={e => setDiscountPercent(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
              />
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: '6px' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 600, fontSize: '13.5px' }}>
                <input type="checkbox" checked={vatEnabled} onChange={e => setVatEnabled(e.target.checked)} />
                VAT 10%
              </label>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '6px 12px', fontSize: '14px' }}>
            <span>Subtotal</span>
            <b>{fmtMoney(subtotal)}</b>
            {discAmt > 0 && (
              <>
                <span>Discount {discountPercent}%</span>
                <b style={{ color: '#dc2626' }}>−{fmtMoney(discAmt)}</b>
              </>
            )}
            {vatEnabled && (
              <>
                <span>VAT 10%</span>
                <b>{fmtMoney(vatAmt)}</b>
              </>
            )}
            <span style={{ fontWeight: 800, fontSize: '16px', borderTop: '1px solid var(--erp-border)', paddingTop: '8px' }}>
              Grand total
            </span>
            <span style={{ fontWeight: 800, fontSize: '16px', borderTop: '1px solid var(--erp-border)', paddingTop: '8px' }}>
              {fmtMoney(grandTotal)}
            </span>
          </div>

          {selectedTerm && selectedTerm.milestones && (
            <div style={{ marginTop: '14px' }}>
              <div style={{ fontSize: '12px', fontWeight: 700, marginBottom: '6px' }}>Payment schedule</div>
              <div style={{ border: '1px solid var(--erp-border)', borderRadius: '8px', overflow: 'hidden' }}>
                <table className="erp-table" style={{ fontSize: '12px' }}>
                  <tbody>
                    {selectedTerm.milestones.map((m, idx) => (
                      <tr key={idx}>
                        <td>{m.milestone}</td>
                        <td style={{ textAlign: 'right' }}>{m.percent}%</td>
                        <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtMoney((grandTotal * m.percent) / 100)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Line Items Table */}
      <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden', marginTop: '16px' }}>
        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--erp-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontWeight: 700 }}>Line items</span>
          <button type="button" className="erp-btn" style={{ padding: '5px 10px', fontSize: '12.5px' }} onClick={handleAddLine}>
            <Plus size={14} /> Add line
          </button>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="erp-table">
            <thead>
              <tr>
                <th style={{ minWidth: '230px' }}>Item</th>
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
                      <AppSelect
                        className="erp-input"
                        style={{ padding: '6px 8px', fontSize: '13px' }}
                        value={l.catalog_item_code}
                        onChange={e => handleLineItemChange(idx, e.target.value)}
                      >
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
                      {ci && <div style={{ fontSize: '11.5px', color: 'var(--erp-text-muted)', marginTop: '3px' }}>{ci.name_en}</div>}
                    </td>
                    <td>
                      <Input
                        className="erp-input"
                        style={{ padding: '6px 8px', fontSize: '13px' }}
                        value={l.note}
                        onChange={e =>
                          setLines(prev => prev.map((x, i) => (i === idx ? { ...x, note: e.target.value } : x)))
                        }
                      />
                    </td>
                    <td>
                      <Input
                        className="erp-input"
                        type="number"
                        min={0}
                        disabled={!dimW}
                        style={{ width: '88px', padding: '6px 8px', fontSize: '13px' }}
                        value={dimW ? l.width_mm || '' : ''}
                        onChange={e =>
                          setLines(prev => prev.map((x, i) => (i === idx ? { ...x, width_mm: Math.max(0, Number(e.target.value) || 0) } : x)))
                        }
                      />
                    </td>
                    <td>
                      <Input
                        className="erp-input"
                        type="number"
                        min={0}
                        disabled={!dimH}
                        style={{ width: '88px', padding: '6px 8px', fontSize: '13px' }}
                        value={dimH ? l.height_mm || '' : ''}
                        onChange={e =>
                          setLines(prev => prev.map((x, i) => (i === idx ? { ...x, height_mm: Math.max(0, Number(e.target.value) || 0) } : x)))
                        }
                      />
                    </td>
                    <td>
                      <Input
                        className="erp-input"
                        type="number"
                        min={1}
                        style={{ width: '68px', padding: '6px 8px', fontSize: '13px' }}
                        value={l.quantity}
                        onChange={e =>
                          setLines(prev => prev.map((x, i) => (i === idx ? { ...x, quantity: Math.max(1, Number(e.target.value) || 1) } : x)))
                        }
                      />
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {calcBillable(l)} {ci?.uom || ''}
                    </td>
                    <td>
                      <Input
                        className="erp-input"
                        type="number"
                        min={0}
                        step="0.01"
                        style={{ width: '96px', padding: '6px 8px', fontSize: '13px' }}
                        value={l.unit_price}
                        onChange={e =>
                          setLines(prev => prev.map((x, i) => (i === idx ? { ...x, unit_price: Math.max(0, Number(e.target.value) || 0) } : x)))
                        }
                      />
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 700, whiteSpace: 'nowrap' }}>{fmtMoney(calcLineAmount(l))}</td>
                    <td>
                      <button
                        type="button"
                        className="erp-btn"
                        disabled={lines.length < 2}
                        style={{ padding: '5px 8px', color: '#dc2626' }}
                        onClick={() => setLines(prev => prev.filter((_, i) => i !== idx))}
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Notes */}
      <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px', marginTop: '16px' }}>
        <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, marginBottom: '6px', textTransform: 'uppercase', color: 'var(--erp-text-muted)' }}>
          Notes, warranty &amp; conditions (printed on quotation)
        </label>
        <Textarea
          className="erp-input"
          rows={5}
          style={{ width: '100%', resize: 'vertical' }}
          value={notes}
          onChange={e => setNotes(e.target.value)}
        />
      </div>
    </div>
  );
};
