# ConstructPro process flow

How the system works from first customer contact to final payment, drawn from the code as of 22 December 2026.

Open [index.html](index.html) in a browser for the same diagrams ready to view or print (needs internet to draw them).

| Colour | Meaning |
|---|---|
| Green | Sales |
| Purple | Owner |
| Red | Project Manager |
| Grey | Done automatically by the system |
| Yellow | Decision or check |

The Owner can also do every Sales and Project Manager step.

## 1. Whole system, end to end

The main path. Each stage is explained in its own diagram below.

```mermaid
flowchart TD
    A[Add customer and contacts]:::sales --> B[Create quotation<br/>Draft]:::sales
    B --> C{Owner approves?}:::check
    C -- Return to draft --> B
    C -- Approve and send --> D[Quotation sent to customer]:::owner
    D --> E{Customer answer}:::check
    E -- Wants changes --> B
    E -- Lost --> X([Rejected, reason saved]):::stop
    E -- Won --> F[Convert to sales order]:::sales
    F --> G[Create amounts due<br/>30% deposit]:::auto
    G --> H[Collect payment, print receipt]:::sales
    H --> I{30% deposit<br/>fully paid?}:::check
    I -- No --> H
    I -- Yes --> J[Start production]:::pm
    J --> T[Create amount due<br/>50% production]:::auto
    T --> U{50% fully paid?}:::check
    U -- No --> V[Collect payment, print receipt]:::sales
    V --> U
    U -- Yes --> K[Mark ready for delivery]:::pm
    K --> L[Create delivery note<br/>driver, vehicle, quantities]:::pm
    L --> M[Out for delivery]:::pm
    M --> N[Confirm delivered<br/>and who received it]:::pm
    N --> O[Create amount due<br/>final 20%]:::auto
    N --> P{Anything left<br/>to deliver?}:::check
    P -- Yes --> L
    O --> Q[Collect final payment]:::sales
    P -- No --> R{Order fully paid?}:::check
    Q --> R
    R -- No --> Q
    R -- Yes --> S([Order closed]):::done

    classDef sales fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef owner fill:#ede9fe,stroke:#7c3aed,color:#4c1d95
    classDef pm fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
    classDef auto fill:#f1f5f9,stroke:#64748b,color:#1e293b
    classDef check fill:#fef9c3,stroke:#ca8a04,color:#713f12
    classDef stop fill:#e2e8f0,stroke:#475569,color:#0f172a
    classDef done fill:#16a34a,stroke:#14532d,color:#ffffff
```

The 30% / 50% / 20% split is the starting payment policy. The Owner can change it in Settings.

## 2. Who does what

```mermaid
flowchart LR
    S([Sales]):::sales
    O([Owner]):::owner
    P([Project Manager]):::pm

    S --> S1[Customers and follow-ups<br/>own customers only]:::sales
    S --> S2[Quotations and orders<br/>own only]:::sales
    S --> S3[Record payments, send reminders]:::sales
    S --> S4[See own target and production status]:::sales

    O --> O1[Approve quotations]:::owner
    O --> O2[Reverse payments, cancel amounts due]:::owner
    O --> O3[Set order cost, targets and quotas]:::owner
    O --> O4[Payment policy, company profile, export]:::owner
    O --> O5[Everything Sales and Project Manager can do]:::owner

    P --> P1[Start production, mark ready]:::pm
    P --> P2[Create and dispatch delivery notes]:::pm
    P --> P3[Confirm delivery]:::pm

    classDef sales fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef owner fill:#ede9fe,stroke:#7c3aed,color:#4c1d95
    classDef pm fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
```

## 3. Customer and follow-up

```mermaid
flowchart TD
    A[Enter company, person, phone]:::sales --> B{Company already exists?}:::check
    B -- Yes --> C[Open that customer and<br/>add the person as a contact]:::sales
    B -- No --> D{Phone already used?}:::check
    D -- Yes --> E{Save anyway?}:::check
    E -- No --> C
    E -- Yes --> F
    D -- No --> F[Customer saved<br/>with main contact and salesperson]:::auto
    F --> G[Log a call, visit, Telegram or note]:::sales
    G --> H{Follow-up date set?}:::check
    H -- No --> I([Kept in customer history]):::auto
    H -- Yes --> J[Shows on follow-up list<br/>from 7 days before, until done]:::auto
    J --> K[Contact customer, mark done]:::sales
    F --> L[Create quotation]:::sales
    L --> M[Follow-up list also shows<br/>quotes unanswered for 3 days<br/>and quotes expiring within 3 days]:::auto

    classDef sales fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef auto fill:#f1f5f9,stroke:#64748b,color:#1e293b
    classDef check fill:#fef9c3,stroke:#ca8a04,color:#713f12
```

## 4. Quotation status

```mermaid
stateDiagram-v2
    [*] --> Draft: Create, valid 15 days by default
    Draft --> PendingApproval: Sales requests approval
    PendingApproval --> Draft: Owner returns it
    PendingApproval --> Sent: Owner approves and sends
    Draft --> Sent: Owner marks as sent
    Sent --> Approved: Customer says yes (Won)
    Sent --> Rejected: Customer says no (Lost)
    Sent --> Draft: Revise, version +1
    Rejected --> Draft: Revise, version +1
    Expired --> Draft: Revise, version +1
    Draft --> Expired: Valid-until date passed
    PendingApproval --> Expired: Valid-until date passed
    Sent --> Expired: Valid-until date passed
    Approved --> Converted: Convert to order
    Converted --> [*]
    PendingApproval: Pending Approval
```

## 5. Order and production, with the payment check

The workshop cannot move an order forward while a payment due at that stage is unpaid.

```mermaid
flowchart TD
    A[Approved quotation]:::sales --> B[Convert to order<br/>delivery date, customer PO number]:::sales
    B --> C[Order confirmed<br/>amounts due created]:::auto
    C --> D{All stages due<br/>so far paid?}:::check
    D -- No --> E[Status: Waiting Deposit<br/>production is blocked]:::stop
    E --> F[Collect payment]:::sales
    F --> D
    D -- Yes --> G[Status: Ready to Produce]:::auto
    G --> H[Start production<br/>target ready date +10 days]:::pm
    H --> I[Status: In Production]:::auto
    I --> J{Any payment due<br/>at this stage unpaid?}:::check
    J -- Yes --> K[Collect payment]:::sales
    K --> J
    J -- No --> L[Mark ready for delivery]:::pm
    L --> M([Status: Ready for Delivery]):::auto

    classDef sales fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef pm fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
    classDef auto fill:#f1f5f9,stroke:#64748b,color:#1e293b
    classDef check fill:#fef9c3,stroke:#ca8a04,color:#713f12
    classDef stop fill:#ffedd5,stroke:#ea580c,color:#7c2d12
```

## 6. Delivery

```mermaid
flowchart TD
    A[Order is Ready for Delivery]:::auto --> B{Payment due before<br/>delivery unpaid?}:::check
    B -- Yes --> C[Collect payment]:::sales
    C --> B
    B -- No --> D[Create delivery note<br/>date, driver, vehicle, quantities]:::pm
    D --> E{Quantity more than<br/>what is left?}:::check
    E -- Yes --> D
    E -- No --> F[Scheduled]:::auto
    F --> G[Mark In Transit]:::pm
    G --> H[Confirm delivered<br/>date and receiver name]:::pm
    H --> I[Delivered quantities updated]:::auto
    I --> J[First delivery creates<br/>the on-delivery amount due]:::auto
    I --> K{All items delivered?}:::check
    K -- No --> L[Status: Partially Delivered]:::auto
    L --> B
    K -- Yes --> M{Order fully paid?}:::check
    J --> N[Collect final payment]:::sales
    N --> M
    M -- No --> O[Status: Delivered]:::auto
    O --> N
    M -- Yes --> P([Status: Closed]):::done

    classDef sales fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef pm fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
    classDef auto fill:#f1f5f9,stroke:#64748b,color:#1e293b
    classDef check fill:#fef9c3,stroke:#ca8a04,color:#713f12
    classDef done fill:#16a34a,stroke:#14532d,color:#ffffff
```

## 7. Payment and receipt

```mermaid
flowchart TD
    A[Order reaches a payment stage]:::auto --> B[Amount due created<br/>shown in Still to collect]:::auto
    B --> C[Send reminder if needed]:::sales
    B --> D[Record payment<br/>amount, method, reference]:::sales
    C --> D
    D --> E{Above 0 and not more<br/>than the balance?}:::check
    E -- No --> D
    E -- Yes --> F[Receipt created and<br/>activity logged]:::auto
    F --> G{Stage fully paid?}:::check
    G -- No --> H[Partially Paid]:::auto
    H --> D
    G -- Yes --> I([Paid, payment check opens]):::done
    F -. Wrong entry .-> J[Reverse payment with reason]:::owner
    J --> B
    B -. Amount not wanted, no payment yet .-> K[Cancel amount with reason]:::owner

    classDef sales fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef owner fill:#ede9fe,stroke:#7c3aed,color:#4c1d95
    classDef auto fill:#f1f5f9,stroke:#64748b,color:#1e293b
    classDef check fill:#fef9c3,stroke:#ca8a04,color:#713f12
    classDef done fill:#16a34a,stroke:#14532d,color:#ffffff
```

A cancelled amount is not created again automatically, and it does not count as paid. If the stage blocks production, the order stays blocked until payment for that stage is recorded.

## 8. Cancel an order

```mermaid
flowchart TD
    A[Ask to cancel, give reason]:::sales --> B{Goods delivered<br/>or on the way?}:::check
    B -- Yes --> C([Cannot cancel]):::stop
    B -- No --> D{Money already received?}:::check
    D -- No --> F[Order cancelled]:::auto
    D -- Yes --> E{Is it the Owner?}:::check
    E -- No --> G([Only the Owner can cancel]):::stop
    E -- Yes --> F
    F --> H[Amounts with no payment are cancelled]:::auto
    F --> I[If money was received, the refund<br/>is handled outside the system]:::owner

    classDef sales fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef owner fill:#ede9fe,stroke:#7c3aed,color:#4c1d95
    classDef auto fill:#f1f5f9,stroke:#64748b,color:#1e293b
    classDef check fill:#fef9c3,stroke:#ca8a04,color:#713f12
    classDef stop fill:#ffedd5,stroke:#ea580c,color:#7c2d12
```

## 9. Targets and settings

```mermaid
flowchart LR
    A[Set monthly quota<br/>per salesperson]:::owner --> D[Target and Quota page]:::auto
    B[Orders not cancelled<br/>by order month, before VAT]:::auto -->|Achieved| D
    C[Open quotations, weighted<br/>Approved 90%, Sent 50%, others 20%]:::auto -->|Forecast| D
    D --> E([On track / Needs to close / Behind]):::auto

    F[Edit payment policy]:::owner --> G{Adds up to 100%?}:::check
    G -- No --> F
    G -- Yes --> H{Already used<br/>by an order?}:::check
    H -- No --> I[Current policy updated]:::auto
    H -- Yes --> J[New version for new orders<br/>old orders keep theirs]:::auto

    classDef owner fill:#ede9fe,stroke:#7c3aed,color:#4c1d95
    classDef auto fill:#f1f5f9,stroke:#64748b,color:#1e293b
    classDef check fill:#fef9c3,stroke:#ca8a04,color:#713f12
```

## 10. How the parts connect, and Telegram messages

```mermaid
sequenceDiagram
    actor U as User
    participant W as Web app (React, nginx)
    participant A as API (FastAPI)
    participant D as PostgreSQL
    participant T as Telegram
    actor G as Subscribed chat

    G->>T: /start with join code
    A->>T: Checks for new messages
    T-->>A: Subscription request
    A->>D: Save chat
    U->>W: Click an action
    W->>A: Request with the selected user
    A->>A: Check role and business rules
    alt Not allowed
        A-->>W: Error message
    else Allowed
        A->>D: Save change and activity log
        A-->>W: Updated data
        W-->>U: Screen refreshes
        A->>T: Send logged activity
        T->>G: Notification
    end
```

Telegram works only when a bot token is set. A failed message never stops the user's action.

## 11. Projects, stock and purchasing (no screen in the menu)

This older flow still exists in the API and database, but the current web app has no route to it. It is not linked to sales orders: starting production does not reserve or use stock.

```mermaid
flowchart TD
    A[Older quotation approved]:::old --> B[Project created or marked Closed Won]:::old
    B --> C[Add windows and doors<br/>with sizes]:::old
    C --> D[Calculate materials<br/>profile, glass, seal, locks, corners]:::old
    D --> E{Enough stock?}:::check
    E -- Yes --> F[Reserve materials]:::old
    E -- No --> G[Create purchase order<br/>for shortages]:::old
    G --> H[Receive purchase order]:::old
    H --> I[Stock increased<br/>Receipt movement saved]:::old
    I --> F
    F --> J[Issue materials and wastage]:::old
    J --> K[Tasks, worker hours, project payments]:::old
    K --> L([Reports: profit, material use, delays]):::old
    M[Barcode lookup, stock in, stock out, adjustment]:::old --> I2[Material stock balance]:::old
    I --> I2
    J --> I2

    classDef old fill:#f8fafc,stroke:#94a3b8,color:#334155,stroke-dasharray:4 3
    classDef check fill:#fef9c3,stroke:#ca8a04,color:#713f12
```

## Where the code does not match the expected process

| Finding | Where |
|---|---|
| Recording material use on a project fails, because `StockMovement` is used but not imported. | `backend/app/api/v1/projects.py`, `consume-materials` |
| There is no login. The user is chosen from a list, and the API trusts the `X-User-Id` header; a missing or unknown user is treated as the Owner. | `get_current_user` in `sales_workflow_service.py` |
| The older project, stock and purchasing endpoints check no role at all. | `projects.py`, `materials.py`, `purchasing.py` |
| Changing an order, and changing an amount due, work in the API but have no button. | `amend` in `sales_orders.py`, `revise` in `invoices.py` |
| The Project Manager role is described as "no prices", but the order list sends prices to that role on purpose. | `list_sales_orders` in `sales_orders.py`, `AuthContext.tsx` |
| The main README describes the older project flow, not the sales flow the app now uses. | `README.md` |
