import { useErrorToast } from '../../../lib/notify';
import React, { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { Input } from '@/components/ui/input';
import { AppSelect } from '@/components/ui/app-select';
import { api } from '../../../controllers/apiClient';
import { useAuth } from '../../../context/AuthContext';
import { StatusBadge } from '../../components/StatusBadge';
import { ContactFormDialog } from '../../components/ContactFormDialog';
import { fmtDate, fmtMoney, quoteStatusLabel } from '../../../models/salesPhase1';
import type { CustomerContact, SalesCustomerDetail } from '../../../models/salesPhase1';

export const CustomerDetailView: React.FC = () => {
  const { customerId } = useParams({ strict: false }) as { customerId: string };
  const navigate = useNavigate();
  const { can } = useAuth();
  const [customer, setCustomer] = useState<SalesCustomerDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editContact, setEditContact] = useState<CustomerContact | 'new' | null>(null);
  const [contactError, setContactError] = useState<string | null>(null);
  useErrorToast(contactError, setContactError);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.get<SalesCustomerDetail>(`/sales-customers/${customerId}`);
      setCustomer(data);
    } catch (e: any) {
      setError(e.message || 'Customer not found.');
    } finally {
      setLoading(false);
    }
  }, [customerId]);

  type Act = { id: number; kind: string; note: string; follow_up_date?: string | null; done: boolean; created_by?: string | null; created_at?: string | null };
  type Stmt = { total_outstanding: number; open_invoices: Array<{ id: number; invoice_number: string; order_number: string; customer_po_number?: string | null; balance: number }> };
  const [acts, setActs] = useState<Act[]>([]);
  const [stmt, setStmt] = useState<Stmt | null>(null);
  const [note, setNote] = useState({ kind: 'Call', note: '', follow_up_date: '' });
  const [noteErr, setNoteErr] = useState<string | null>(null);
  useErrorToast(noteErr, setNoteErr);

  const loadExtras = useCallback(async () => {
    try {
      setActs(await api.get<Act[]>(`/sales-customers/${customerId}/activities`));
      setStmt(await api.get<Stmt>(`/sales-customers/${customerId}/statement`));
    } catch { /* non-fatal: profile still shows */ }
  }, [customerId]);

  const addNote = async () => {
    if (!note.note.trim()) { setNoteErr('Write what was discussed.'); return; }
    setNoteErr(null);
    try {
      await api.post(`/sales-customers/${customerId}/activities`, { ...note, follow_up_date: note.follow_up_date || null });
      setNote({ kind: 'Call', note: '', follow_up_date: '' });
      await loadExtras();
    } catch (e: any) { setNoteErr(e.message || 'Unable to save note.'); }
  };

  // refresh without the full-page loading state
  const reload = async () => setCustomer(await api.get<SalesCustomerDetail>(`/sales-customers/${customerId}`));

  const removeContact = async (c: CustomerContact) => {
    if (!window.confirm(`Remove contact "${c.name}"?`)) return;
    setContactError(null);
    try {
      await api.delete(`/sales-customers/${customerId}/contacts/${c.id}`);
      await reload();
    } catch (e: any) { setContactError(e.message || 'Unable to remove contact.'); }
  };

  const markDone = async (id: number) => {
    await api.post(`/sales-customers/follow-ups/${id}/done`, {});
    await loadExtras();
  };

  useEffect(() => {
    load();
    loadExtras();
  }, [load, loadExtras]);

  if (loading) {
    return <div className="erp-content" style={{ padding: '24px', color: 'var(--erp-text-muted)' }}>Loading customer...</div>;
  }

  if (error || !customer) {
    return <div className="erp-content" style={{ padding: '24px', color: 'var(--erp-text-error)' }}>{error || 'Customer not found.'}</div>;
  }

  const s = customer.stats;
  const creditPct = customer.credit_limit > 0 ? Math.min(100, Math.round((s.outstanding / customer.credit_limit) * 100)) : 0;

  return (
    <div className="erp-content" style={{ display: 'block', padding: '20px 24px 36px', overflowY: 'auto', flex: 1 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(280px, 1fr) minmax(0, 2fr)', gap: '16px' }}>
        {/* Money card */}
        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
          <div style={{ fontWeight: 700, marginBottom: '12px' }}>Money</div>
          <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', gap: '8px', fontSize: '13.5px' }}>
            <span style={{ color: 'var(--erp-text-muted)' }}>Total sales</span>
            <span>{fmtMoney(s.total_sales)}</span>
            <span style={{ color: 'var(--erp-text-muted)' }}>Still to collect</span>
            <span>{fmtMoney(s.outstanding)}</span>
          </div>

          {customer.credit_limit > 0 ? (
            <div style={{ marginTop: '14px', fontSize: '12.5px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--erp-text-muted)' }}>Credit limit used</span>
                <span>
                  {fmtMoney(s.outstanding)} / {fmtMoney(customer.credit_limit)}
                </span>
              </div>
              <div style={{ height: '8px', borderRadius: '6px', backgroundColor: '#eef2f7', overflow: 'hidden', marginTop: '6px' }}>
                <div
                  style={{
                    height: '100%',
                    width: `${creditPct}%`,
                    backgroundColor: creditPct > 80 ? '#dc2626' : creditPct > 50 ? '#d97706' : '#16a34a',
                  }}
                />
              </div>
            </div>
                    ) : null}
        </div>

        {/* Profile card */}
        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px' }}>
          <div style={{ fontWeight: 700, marginBottom: '12px' }}>Profile</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '16px 24px', fontSize: '14px' }}>
            {([
              ['Company', customer.company],
              ['Contact person', customer.name],
              ['Phone', customer.phone],
              ['Email', customer.email],
              ['Type', customer.customer_type || 'Retail'],
              ['Salesperson', customer.salesperson],
              ['Lead source', customer.lead_source],
              ['Province', customer.province],
            ] as const).map(([label, value]) => (
              <div key={label} style={{ minWidth: 0 }}>
                <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)', marginBottom: '2px' }}>{label}</div>
                <div style={{ overflowWrap: 'anywhere' }}>{value || '–'}</div>
              </div>
            ))}
            <div style={{ gridColumn: '1 / -1' }}>
              <div style={{ fontSize: '12px', color: 'var(--erp-text-muted)', marginBottom: '2px' }}>Address</div>
              <div style={{ whiteSpace: 'pre-wrap' }}>{customer.address || '–'}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Contacts and Payments: side by side, stacked on narrow screens */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(480px, 100%), 1fr))', alignItems: 'start', gap: '16px', marginTop: '16px' }}>
      <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflowX: 'auto' }}>
        <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--erp-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontWeight: 700 }}>Contacts ({customer.contacts.length})</span>
          {can('manage_customers') && (
            <button type="button" className="erp-btn erp-btn-sm" onClick={() => setEditContact('new')}>Add contact</button>
          )}
        </div>
        <table className="erp-table">
          <thead>
            <tr><th>Name</th><th>Position</th><th>Phone</th><th>Email</th><th /></tr>
          </thead>
          <tbody>
            {customer.contacts.map(c => (
              <tr key={c.id}>
                <td>{c.name}{c.is_main && <span style={{ color: 'var(--erp-primary)', fontSize: 12, fontWeight: 700 }}> · Main</span>}</td>
                <td>{c.position || '–'}</td>
                <td>{c.phone || '–'}</td>
                <td>{c.email || '–'}</td>
                <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                  {can('manage_customers') && (
                    <>
                      <button type="button" className="erp-btn erp-btn-sm" onClick={() => setEditContact(c)}>Edit</button>{' '}
                      {!c.is_main && <button type="button" className="erp-btn erp-btn-sm" onClick={() => removeContact(c)}>Remove</button>}
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* Payments */}
      <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflowX: 'auto' }}>
        <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--erp-border)', fontWeight: 700 }}>
          Payments ({customer.invoices.length})
        </div>
        <table className="erp-table">
          <thead>
            <tr>
              <th>Order</th>
              <th>Date</th>
              <th>Milestone</th>
              <th style={{ textAlign: 'right' }}>Amount</th>
              <th style={{ textAlign: 'right' }}>Balance</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {customer.invoices.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: '20px', color: 'var(--erp-text-muted)' }}>
                  Nothing to collect yet
                </td>
              </tr>
            ) : (
              customer.invoices.map(i => (
                <tr key={i.id} style={{ cursor: 'pointer' }} onClick={() => navigate({ to: `/invoices/${i.id}` })}>
                  <td style={{ fontFamily: 'var(--erp-mono-font)', fontSize: '13px' }}>{i.sales_order_number}</td>
                  <td>{fmtDate(i.issue_date)}</td>
                  <td>{i.milestone_label}</td>
                  <td style={{ textAlign: 'right' }}>{fmtMoney(i.amount)}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtMoney(i.balance)}</td>
                  <td>
                    <StatusBadge status={i.status} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      </div>
      {editContact && (
        <ContactFormDialog
          customerId={customer.id}
          contact={editContact === 'new' ? undefined : editContact}
          onClose={() => setEditContact(null)}
          onSaved={reload}
        />
      )}

      {/* Quotes & Orders */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px', marginTop: '16px' }}>
        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden' }}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--erp-border)', fontWeight: 700 }}>
            Quotations ({customer.quotations.length})
          </div>
          <table className="erp-table">
            <tbody>
              {customer.quotations.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', padding: '20px', color: 'var(--erp-text-muted)' }}>
                    No quotations
                  </td>
                </tr>
              ) : (
                customer.quotations.map(q => (
                  <tr key={q.id} style={{ cursor: 'pointer' }} onClick={() => navigate({ to: `/quotations/${q.id}` })}>
                    <td style={{ fontFamily: 'var(--erp-mono-font)', fontSize: '13px' }}>
                      {q.quotation_number}
                      {q.version > 1 ? ` v${q.version}` : ''}
                    </td>
                    <td>{fmtDate(q.quote_date)}</td>
                    <td style={{ textAlign: 'right' }}>{fmtMoney(q.total)}</td>
                    <td>
                      <StatusBadge status={quoteStatusLabel(q.status)} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', overflow: 'hidden' }}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--erp-border)', fontWeight: 700 }}>
            Orders ({customer.sales_orders.length})
          </div>
          <table className="erp-table">
            <tbody>
              {customer.sales_orders.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', padding: '20px', color: 'var(--erp-text-muted)' }}>
                    No sales orders
                  </td>
                </tr>
              ) : (
                customer.sales_orders.map(o => (
                  <tr key={o.id} style={{ cursor: 'pointer' }} onClick={() => navigate({ to: `/orders/${o.id}` })}>
                    <td style={{ fontFamily: 'var(--erp-mono-font)', fontSize: '13px' }}>{o.order_number}</td>
                    <td>{fmtDate(o.order_date)}</td>
                    <td style={{ textAlign: 'right' }}>{fmtMoney(o.total)}</td>
                    <td>
                      <StatusBadge status={o.status} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {stmt && (
        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px', marginTop: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', marginBottom: '10px' }}>
            <span style={{ fontWeight: 700 }}>Statement – what this customer owes</span>
            <span>{fmtMoney(stmt.total_outstanding)}</span>
          </div>
          {stmt.open_invoices.length > 0 && (
            <table className="erp-table">
              <thead><tr><th>Order / PO</th><th style={{ textAlign: 'right' }}>Still to collect</th></tr></thead>
              <tbody>
                {stmt.open_invoices.map(i => (
                  <tr key={i.id}>
                    <td><Link to={`/invoices/${i.id}`} style={{ color: 'var(--erp-primary)', fontWeight: 600 }}>{i.order_number}{i.customer_po_number ? ` · PO ${i.customer_po_number}` : ''}</Link></td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{fmtMoney(i.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {can('manage_followups') && (
        <div style={{ backgroundColor: 'var(--erp-surface)', border: '1px solid var(--erp-border)', borderRadius: 'var(--erp-radius-card)', padding: '16px', marginTop: '16px' }}>
          <div style={{ fontWeight: 700, marginBottom: '10px' }}>Contact log & follow-ups</div>
          <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr 170px auto', gap: '8px', alignItems: 'center' }}>
            <AppSelect value={note.kind} onChange={e => setNote(n => ({ ...n, kind: e.target.value }))}>
              <option>Call</option><option>Visit</option><option>Telegram</option><option>Note</option>
            </AppSelect>
            <Input className="erp-input" placeholder="What was discussed?" aria-label="Contact note" value={note.note} onChange={e => setNote(n => ({ ...n, note: e.target.value }))} />
            <Input className="erp-input" type="date" title="Follow-up date (optional)" value={note.follow_up_date} onChange={e => setNote(n => ({ ...n, follow_up_date: e.target.value }))} />
            <button type="button" className="erp-btn erp-btn-primary" onClick={addNote}>Add</button>
          </div>
          <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {acts.length === 0 && <div style={{ color: 'var(--erp-text-muted)', fontSize: 13 }}>No contact notes yet.</div>}
            {acts.map(a => (
              <div key={a.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, borderTop: '1px solid var(--erp-border)', paddingTop: 8 }}>
                <div>
                  <span>{a.kind}</span> · {a.note}
                  <div style={{ fontSize: 12, color: 'var(--erp-text-muted)' }}>{a.created_by} · {a.created_at?.slice(0, 10)}</div>
                </div>
                {a.follow_up_date && (
                  <div style={{ whiteSpace: 'nowrap', fontSize: 13 }}>
                    Follow up {a.follow_up_date}{' '}
                    {a.done ? <span style={{ color: '#16a34a' }}>✓ done</span> : <button type="button" className="erp-btn erp-btn-sm" onClick={() => markDone(a.id)}>Mark done</button>}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
