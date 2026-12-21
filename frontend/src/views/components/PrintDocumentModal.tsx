import { createPortal } from 'react-dom';
import React, { useEffect, useState } from 'react';
import { Printer, X } from 'lucide-react';
import { api } from '../../controllers/apiClient';
import type { CompanyProfile } from '../../models/types';
import { fmtDate, fmtMoney } from '../../models/salesPhase1';
import type { DeliveryNote, SalesInvoice, SalesOrder, SalesPayment, SalesQuotation } from '../../models/salesPhase1';

export type PrintDocPayload =
  | { kind: 'quote'; data: SalesQuotation }
  | { kind: 'order'; data: SalesOrder }
  | { kind: 'dn'; data: DeliveryNote }
  | { kind: 'invoice'; data: SalesInvoice }
  | { kind: 'receipt'; data: SalesPayment };

interface PrintDocumentModalProps {
  doc: PrintDocPayload | null;
  onClose: () => void;
}

export const PrintDocumentModal: React.FC<PrintDocumentModalProps> = ({ doc, onClose }) => {
  const [company, setCompany] = useState<CompanyProfile>({
    company_name_kh: 'ដេប៉ូ វឌ្ឍនា កញ្ចក់ និងអាលុយមីញ៉ូម',
    company_name_en: 'WATTANA GLASS & ALUMINIUM',
    address: '#31-33, National Road 1, Chbar Ampov, Phnom Penh',
    phone: '0XX XXX XXX',
    telegram: '@wattana',
    vat_tin: 'K00X-XXXXXXXXX',
    bank_name: 'ABA Bank',
    account_name: 'WATTANA GLASS & ALUMINIUM',
    account_number: '000 000 000',
    doc_numbering_quotation: 'QT-YYMM-###',
    doc_numbering_sales_order: 'SO-YYMM-###',
    doc_numbering_delivery_note: 'DN-YYMM-###',
    doc_numbering_invoice: 'INV-YYMM-###',
    doc_numbering_receipt: 'RC-YYMM-###',
  });

  useEffect(() => {
    if (!doc) return;
    api
      .get<CompanyProfile>('/settings/company-profile')
      .then(p => {
        if (p) setCompany(p);
      })
      .catch(() => {});
  }, [doc]);

  useEffect(() => {
    if (!doc) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [doc, onClose]);

  if (!doc) return null;

  const bankLine = `${company.bank_name} – ${company.account_name} – ${company.account_number}`;

  let titleEn = '';
  let titleKh = '';
  let docNo = '';
  let docDate = '';
  let customerName = '';
  let customerCompany = '';
  let customerAddress = '';
  let customerPhone = '';
  let sigLeft = 'Prepared by / អ្នករៀបចំ';
  let sigRight = 'Customer / អតិថិជន';

  if (doc.kind === 'quote') {
    const q = doc.data;
    titleEn = 'QUOTATION';
    titleKh = 'សម្រង់តម្លៃ';
    docNo = q.quotation_number + (q.version > 1 ? ` (v${q.version})` : '');
    docDate = q.quote_date;
    customerName = q.customer_name;
    customerCompany = q.customer_company || '';
    customerAddress = q.customer_address || q.site_address || '';
    customerPhone = q.customer_phone || '';
    sigRight = 'Customer acceptance / អតិថិជនយល់ព្រម';
  } else if (doc.kind === 'order') {
    const so = doc.data;
    titleEn = 'SALES ORDER';
    titleKh = 'បញ្ជាលក់';
    docNo = so.order_number;
    docDate = so.order_date;
    customerName = so.customer_name;
    customerCompany = so.customer_company || '';
    customerAddress = so.customer_address || so.site_address || '';
    customerPhone = so.customer_phone || '';
  } else if (doc.kind === 'dn') {
    const d = doc.data;
    titleEn = 'DELIVERY NOTE';
    titleKh = 'លិខិតប្រគល់ទំនិញ';
    docNo = d.dn_number;
    docDate = d.delivered_date || d.planned_date;
    customerName = d.customer_name;
    customerCompany = d.customer_company || '';
    customerAddress = d.delivery_address || '';
    customerPhone = d.customer_phone || '';
    sigLeft = 'Delivered by / អ្នកដឹកជញ្ជូន';
    sigRight = 'Received by / អ្នកទទួល' + (d.received_by ? `: ${d.received_by}` : '');
  } else if (doc.kind === 'invoice') {
    const i = doc.data;
    titleEn = 'INVOICE';
    titleKh = 'វិក្កយបត្រ';
    docNo = i.invoice_number;
    docDate = i.issue_date;
    customerName = i.customer_name;
    customerCompany = i.customer_company || '';
    customerAddress = i.customer_address || '';
    customerPhone = i.customer_phone || '';
    sigLeft = 'Accountant / គណនេយ្យករ';
  } else if (doc.kind === 'receipt') {
    const p = doc.data;
    titleEn = 'OFFICIAL RECEIPT';
    titleKh = 'បង្កាន់ដៃទទួលប្រាក់';
    docNo = p.receipt_number;
    docDate = p.payment_date;
    customerName = p.customer_name;
    customerCompany = p.customer_company || '';
    customerAddress = p.customer_address || '';
    customerPhone = p.customer_phone || '';
    sigLeft = 'Received by / អ្នកទទួលប្រាក់';
    sigRight = 'Paid by / អ្នកបង់ប្រាក់';
  }

  // portal + z-index above drawers/modals (9999) so the preview is never covered
  return createPortal(
    <div
      className="wattana-print-wrap"
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.72)',
        zIndex: 10000,
        overflow: 'auto',
        padding: '68px 16px 32px',
      }}
    >
      <div
        className="wattana-print-bar"
        style={{
          position: 'fixed',
          top: '14px',
          right: '24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-end',
          gap: '10px',
          zIndex: 10001,
        }}
      >
        <button
          type="button"
          className="erp-btn"
          onClick={onClose}
          style={{
            backgroundColor: '#ffffff',
            color: '#0f172a',
            border: '1px solid #cbd5e1',
            padding: '8px 16px',
            fontWeight: 500,
          }}
        >
          <X size={15} /> Close
        </button>
        <button
          type="button"
          className="erp-btn erp-btn-primary"
          onClick={() => window.print()}
          style={{ padding: '8px 16px' }}
        >
          <Printer size={15} /> Print / Save as PDF
        </button>
      </div>

      <div
        className="wattana-paper"
        style={{
          width: '210mm',
          maxWidth: '100%',
          minHeight: '297mm',
          backgroundColor: '#ffffff',
          margin: '0 auto',
          padding: '14mm 13mm',
          color: '#111827',
          fontSize: '12.5px',
          border: '1px solid #cbd5e1',
        }}
      >
        {/* Company Header */}
        <div
          style={{
            display: 'flex',
            gap: '14px',
            alignItems: 'center',
            borderBottom: '3px solid var(--erp-primary)',
            paddingBottom: '10px',
          }}
        >
          <img
            src="/logo.png"
            alt={company.company_name_en}
            style={{
              width: '56px',
              height: '56px',
              borderRadius: '10px',
              objectFit: 'cover',
              flexShrink: 0,
            }}
          />
          <div style={{ lineHeight: 1.5 }}>
            <div style={{ fontSize: '17px', fontWeight: 700 }}>{company.company_name_kh}</div>
            <div style={{ fontSize: '14px', fontWeight: 700 }}>{company.company_name_en}</div>
            <div>{company.address}</div>
            <div>
              Tel: {company.phone} • Telegram: {company.telegram} • VAT TIN: {company.vat_tin}
            </div>
          </div>
        </div>

        {/* Title */}
        <div style={{ textAlign: 'center', margin: '14px 0 12px' }}>
          <div style={{ fontSize: '18px', fontWeight: 700 }}>{titleKh}</div>
          <div style={{ fontSize: '19px', fontWeight: 800, letterSpacing: '0.05em' }}>{titleEn}</div>
        </div>

        {/* Customer + Metadata boxes */}
        <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr', gap: '12px', marginBottom: '12px' }}>
          <div style={{ border: '1px solid #cbd5e1', borderRadius: '6px', padding: '8px 10px', lineHeight: 1.6 }}>
            <div style={{ fontWeight: 700 }}>
              {doc.kind === 'dn' ? 'Deliver to' : 'Bill to'} / អតិថិជន
            </div>
            <div>{customerName}</div>
            {customerCompany && <div>{customerCompany}</div>}
            {customerAddress && <div>{customerAddress}</div>}
            {customerPhone && <div>Tel: {customerPhone}</div>}
          </div>
          <div style={{ border: '1px solid #cbd5e1', borderRadius: '6px', padding: '8px 10px', lineHeight: 1.6 }}>
            <div>
              No.: <b>{docNo}</b>
            </div>
            <div>Date: {fmtDate(docDate)}</div>
            {doc.kind === 'quote' && (
              <>
                <div>Valid until: {fmtDate(doc.data.valid_until_date)}</div>
                <div>Salesperson: {doc.data.salesperson || '–'}</div>
              </>
            )}
            {doc.kind === 'order' && (
              <>
                <div>Quotation: {doc.data.quotation_number || '–'}</div>
                <div>Requested delivery: {fmtDate(doc.data.requested_delivery_date)}</div>
              </>
            )}
            {doc.kind === 'dn' && (
              <>
                <div>Order: {doc.data.sales_order_number}</div>
                <div>
                  Driver: {doc.data.driver || '–'} · {doc.data.vehicle || '–'}
                </div>
              </>
            )}
            {doc.kind === 'invoice' && (
              <>
                <div>Order: {doc.data.sales_order_number}</div>
                <div>
                  Please pay by: <b>{fmtDate(doc.data.due_date)}</b>
                </div>
              </>
            )}
            {doc.kind === 'receipt' && (
              <>
                <div>Invoice: {doc.data.invoice_number}</div>
                <div>
                  Method: {doc.data.method}
                  {doc.data.reference ? ` · ${doc.data.reference}` : ''}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Body Table */}
        {(doc.kind === 'quote' || doc.kind === 'order') && (
          <>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ backgroundColor: 'var(--erp-primary)', color: '#ffffff' }}>
                  <th style={{ padding: '7px 6px', textAlign: 'left' }}>#</th>
                  <th style={{ padding: '7px 6px', textAlign: 'left' }}>Description / បរិយាយ</th>
                  <th style={{ padding: '7px 6px', textAlign: 'left' }}>Size</th>
                  <th style={{ padding: '7px 6px', textAlign: 'right' }}>Qty</th>
                  <th style={{ padding: '7px 6px', textAlign: 'right' }}>Billable</th>
                  <th style={{ padding: '7px 6px', textAlign: 'right' }}>Unit price</th>
                  <th style={{ padding: '7px 6px', textAlign: 'right' }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {doc.data.lines.map((l, idx) => (
                  <tr key={idx} style={{ borderBottom: '1px solid #e2e8f0' }}>
                    <td style={{ padding: '6px' }}>{idx + 1}</td>
                    <td style={{ padding: '6px' }}>
                      <b>{l.item_name_kh}</b>
                      <div style={{ color: '#475569', fontSize: '11.5px' }}>
                        {l.item_name_en}
                        {l.note ? ` – ${l.note}` : ''}
                      </div>
                    </td>
                    <td style={{ padding: '6px' }}>{l.size_text || '–'}</td>
                    <td style={{ padding: '6px', textAlign: 'right' }}>{l.quantity}</td>
                    <td style={{ padding: '6px', textAlign: 'right' }}>
                      {l.billable_qty} {l.uom}
                    </td>
                    <td style={{ padding: '6px', textAlign: 'right' }}>{fmtMoney(l.unit_price)}</td>
                    <td style={{ padding: '6px', textAlign: 'right', fontWeight: 700 }}>{fmtMoney(l.line_amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ marginLeft: 'auto', width: '280px', marginTop: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 6px' }}>
                <span>Subtotal</span>
                <b>{fmtMoney(doc.data.subtotal)}</b>
              </div>
              {Number(doc.data.discount_amount) > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 6px' }}>
                  <span>Discount {doc.data.discount_percent}%</span>
                  <b>−{fmtMoney(doc.data.discount_amount)}</b>
                </div>
              )}
              {doc.data.vat_enabled && (
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 6px' }}>
                  <span>VAT {doc.data.vat_percent ?? 10}%</span>
                  <b>{fmtMoney(doc.data.vat_amount)}</b>
                </div>
              )}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '6px 8px',
                  backgroundColor: 'var(--erp-primary)',
                  color: '#ffffff',
                  fontWeight: 700,
                  borderRadius: '4px',
                  marginTop: '4px',
                }}
              >
                <span>Grand Total / សរុប</span>
                <span>{fmtMoney(doc.data.grand_total)}</span>
              </div>
            </div>
            {doc.kind === 'quote' && (
              <div style={{ marginTop: '14px', fontSize: '11.5px', lineHeight: 1.6 }}>
                <div>
                  <b>Payment terms / លក្ខខណ្ឌទូទាត់:</b> {doc.data.payment_term_name}
                  {doc.data.payment_term_kh ? ` (${doc.data.payment_term_kh})` : ''}
                </div>
                {doc.data.schedule.map(m => (
                  <div key={m.milestone_index}>
                    • {m.label}: {fmtMoney(m.planned_amount)}
                  </div>
                ))}
                {doc.data.notes && (
                  <div style={{ marginTop: '8px', whiteSpace: 'pre-line' }}>
                    <b>Notes:</b>
                    {'\n'}
                    {doc.data.notes}
                  </div>
                )}
              </div>
            )}
            {doc.kind === 'order' && (
              <div style={{ marginTop: '14px', fontSize: '11.5px', lineHeight: 1.6 }}>
                <div>
                  <b>Payment terms:</b> {doc.data.payment_term_name || '–'}
                </div>
                <div>
                  <b>Site:</b> {doc.data.site_address || '–'}
                </div>
              </div>
            )}
          </>
        )}

        {doc.kind === 'dn' && (
          <>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ backgroundColor: 'var(--erp-primary)', color: '#ffffff' }}>
                  <th style={{ padding: '7px 6px', textAlign: 'left' }}>#</th>
                  <th style={{ padding: '7px 6px', textAlign: 'left' }}>Description / បរិយាយ</th>
                  <th style={{ padding: '7px 6px', textAlign: 'left' }}>Size</th>
                  <th style={{ padding: '7px 6px', textAlign: 'right' }}>Qty delivered</th>
                  <th style={{ padding: '7px 6px', textAlign: 'left' }}>Condition checked</th>
                </tr>
              </thead>
              <tbody>
                {doc.data.lines.map((l, idx) => (
                  <tr key={l.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                    <td style={{ padding: '6px' }}>{idx + 1}</td>
                    <td style={{ padding: '6px' }}>
                      <b>{l.item_name_kh}</b>
                      <div style={{ color: '#475569', fontSize: '11.5px' }}>
                        {l.item_name_en}
                        {l.note ? ` – ${l.note}` : ''}
                      </div>
                    </td>
                    <td style={{ padding: '6px' }}>{l.size_text || '–'}</td>
                    <td style={{ padding: '6px', textAlign: 'right', fontWeight: 700 }}>{l.quantity_delivered}</td>
                    <td style={{ padding: '6px' }}>☐ OK</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ marginTop: '14px', fontSize: '11.5px', lineHeight: 1.6 }}>
              <div>
                <b>Delivery address:</b> {doc.data.delivery_address || '–'}
              </div>
              <div>
                Customer confirms the goods above were received in good condition. /
                អតិថិជនបានទទួលទំនិញខាងលើក្នុងស្ថានភាពល្អ។
              </div>
            </div>
          </>
        )}

        {doc.kind === 'invoice' && (
          <>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ backgroundColor: 'var(--erp-primary)', color: '#ffffff' }}>
                  <th style={{ padding: '7px 6px', textAlign: 'left' }}>#</th>
                  <th style={{ padding: '7px 6px', textAlign: 'left' }}>Description / បរិយាយ</th>
                  <th style={{ padding: '7px 6px', textAlign: 'right' }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                  <td style={{ padding: '8px 6px' }}>1</td>
                  <td style={{ padding: '8px 6px' }}>
                    <b>{doc.data.milestone_label}</b>
                    <div style={{ color: '#475569', fontSize: '11.5px' }}>
                      According to Sales Order {doc.data.sales_order_number}
                      {doc.data.quotation_number ? ` (Quotation ${doc.data.quotation_number})` : ''}, order total{' '}
                      {fmtMoney(doc.data.order_total)}
                      {doc.data.order_vat_enabled ? ' incl. VAT' : ''}
                      {doc.data.delivery_note_number ? `, delivery note ${doc.data.delivery_note_number}` : ''}
                    </div>
                  </td>
                  <td style={{ padding: '8px 6px', textAlign: 'right', fontWeight: 700 }}>
                    {fmtMoney(doc.data.amount)}
                  </td>
                </tr>
              </tbody>
            </table>
            <div style={{ marginLeft: 'auto', width: '280px', marginTop: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 6px' }}>
                <span>Invoice amount</span>
                <b>{fmtMoney(doc.data.amount)}</b>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 6px' }}>
                <span>Paid</span>
                <b>{fmtMoney(doc.data.paid_amount)}</b>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '6px 8px',
                  backgroundColor: 'var(--erp-primary)',
                  color: '#ffffff',
                  fontWeight: 700,
                  borderRadius: '4px',
                  marginTop: '4px',
                }}
              >
                <span>Balance due / ត្រូវបង់</span>
                <span>{fmtMoney(doc.data.balance)}</span>
              </div>
            </div>
            <div style={{ marginTop: '14px', fontSize: '11.5px', lineHeight: 1.6 }}>
              <div>
                <b>Please pay to:</b> {bankLine}
              </div>
              <div>Payment term: {doc.data.payment_term_name || '–'}</div>
            </div>
          </>
        )}

        {doc.kind === 'receipt' && (
          <>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ backgroundColor: 'var(--erp-primary)', color: '#ffffff' }}>
                  <th style={{ padding: '7px 6px', textAlign: 'left' }}>Description</th>
                  <th style={{ padding: '7px 6px', textAlign: 'right' }}>Amount received</th>
                </tr>
              </thead>
              <tbody>
                <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                  <td style={{ padding: '8px 6px' }}>
                    Payment for {doc.data.invoice_number} – {doc.data.milestone_label} ({doc.data.sales_order_number})
                  </td>
                  <td style={{ padding: '8px 6px', textAlign: 'right', fontWeight: 700 }}>
                    {fmtMoney(doc.data.amount)}
                  </td>
                </tr>
              </tbody>
            </table>
            <div style={{ marginLeft: 'auto', width: '280px', marginTop: '10px' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '6px 8px',
                  backgroundColor: 'var(--erp-primary)',
                  color: '#ffffff',
                  fontWeight: 700,
                  borderRadius: '4px',
                }}
              >
                <span>Received / បានទទួល</span>
                <span>{fmtMoney(doc.data.amount)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 6px' }}>
                <span>Remaining balance on invoice</span>
                <b>{fmtMoney(doc.data.invoice_remaining_balance)}</b>
              </div>
            </div>
          </>
        )}

        {/* Signature Block */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '48px',
            marginTop: '48px',
            textAlign: 'center',
          }}
        >
          <div style={{ borderTop: '1px solid #334155', paddingTop: '6px' }}>{sigLeft}</div>
          <div style={{ borderTop: '1px solid #334155', paddingTop: '6px' }}>{sigRight}</div>
        </div>
      </div>
    </div>,
    document.body
  );
};
