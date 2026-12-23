# Customer Document & Data Collection Checklist
*Public Document*

**Purpose:** Collect real printed document templates (Quotation, Sales Order, Delivery Note, Invoice, Receipt) and real business rules from the customer to replace prototype mock data before go-live.  
**Confirmed User Roles:** Owner, Sale Supervisor, Project Manager, Sale, Accounting  

---

## 1. Printable Document Templates to Collect from Customer
### 1.1 Required Document Templates *(Word, Excel, PDF, or clear photo of printed forms)*

| # | Document Template | Details Needed |
|---|---|---|
| 1 | **Quotation Template (`សម្រង់តម្លៃ`)** | Header/footer layout, item columns, size/m² format, Khmer & English warranty text, and terms & conditions. |
| 2 | **Sales Order Template (`បញ្ជាលក់`)** | Internal order confirmation or workshop job sheet (if used). |
| 3 | **Delivery Note Template (`លិខិតប្រគល់ទំនិញ`)** | Layout, condition checklist (OK box), driver & receiver signature lines, and 1-copy vs 2-copy (Customer / Driver). |
| 4 | **Invoice Template (`វិក្កយបត្រ`)** | Both Tax Invoice (VAT 10%) and Commercial / Non-VAT Invoice formats (if separate), including bank & KHQR placement. |
| 5 | **Official Receipt Template (`បង្កាន់ដៃទទួលប្រាក់`)** | Payment receipt layout for deposit, partial, and final payments. |

---

## 2. User Roles & Access Module
### 2.1 Role & Module Access Matrix *(Please review and confirm)*

| Module / Capability | Owner | Sale Supervisor | Project Manager | Sale | Accounting |
|---|---|---|---|---|---|
| **Dashboard / Analytics** | Full (All) | Team View | Production Board | Own Report | Collection View |
| **Target & Quota** | Full + Set Quotas | View Team | No Access | View Own | No Access |
| **Customers** | Full (All) | Full (All) | No Access | Own Only | View Only |
| **Quotations** | Full + Approve | Full + Approve | No Access | Own Only | No Access |
| **Sales Orders** | Full (All) | View Team | No Prices | Own Only | View Only |
| **Production Board** | Full (Move) | View Only | Full (Move) | View Own | No Access |
| **Delivery Notes** | Full (All) | View Only | Full (Dispatch / Confirm) | View Own | View Only |
| **Invoices** | Full + Void + Export | View + Export | No Access | Own Customers | Full + Export |
| **Payments & Receipts** | Full + Reverse | View Only | No Access | View Own | Record & Print |
| **Price & Amount Visibility** | Visible | Visible | Hidden | Visible | Visible |
| **Settings (Terms / Profile)** | Full Edit | No Access | No Access | No Access | View Terms |

---

## 3. Payment Conditions

| Template Name (EN / KH) | Milestone 1 (Label / % / Trigger / Due) | Milestone 2 (Label / % / Trigger / Due) | Milestone 3 (Label / % / Trigger / Due) | Default |
|---|---|---|---|---|
| Standard | | | | `[ ]` |
| Contractor | | | | `[ ]` |
| 100% Upfront | | | | `[ ]` |
| Other: | | | | `[ ]` |

---

## 4. Approval Process

### 4.1 Discount & Quotation Approval Thresholds
*Workflow: Sale creates Quotation (`Draft`) → if discount or total exceeds limit, status becomes `Pending Approval` → Approver reviews (`Approve` or `Reject` with reason) → once approved, Sale sends Quotation to customer.*

| Approval Tier | Discount % Range *(Customer to Fill)* | Order Total Range *(Optional)* | Required Approver | Action / Rule |
|---|---|---|---|---|
| **Tier 1 (Standard)** | 0% – ____% | Up to $________ | Sale (Self-send) | Can send directly to customer without approval. |
| **Tier 2 (Supervisor)** | ____% – ____% | $________ – $________ | Sale Supervisor | Must be approved before marking as Sent. |
| **Tier 3 (Executive)** | Above ____% | Above $________ | Owner | Requires Owner approval before sending. |

### 4.2 Operational & Financial Approval Matrix

| Approval Process | Triggered When | Requested By | Approved By | Customer Confirmation / Notes |
|---|---|---|---|---|
| **Quotation / Discount Approval** | Discount % or price below standard catalog price | Sale | Sale Supervisor / Owner | |
| **High-Risk Customer (Rating C / D)** | Converting quotation for customer with overdue balance | Sale | Sale Supervisor / Owner | Require 100% upfront or allow override? |
| **Deposit Gate Override** | Starting production before 30% deposit is paid | Sale / Project Manager | Owner | Allowed for VIP clients? `[ ] Yes` `[ ] No` |
| **Sales Order Amendment / Cancel** | Changing line items, price, or cancelling confirmed SO | Sale | Sale Supervisor / Owner | |
| **Invoice Void / Credit Adjustment** | Voiding an issued invoice or adjusting amount | Accounting | Owner | |
| **Payment Reversal / Refund** | Reversing a recorded payment receipt | Accounting | Owner | |
