# Stripe's dashboard screens, grouped

Screenshots of a Stripe sandbox ("New business", test mode), captured on 2026-12-07 by driving the dashboard in Chrome: Home, Balances, Transactions, Customers, the Product catalog, Billing (subscriptions, invoices, quotes, usage-based billing, revenue recovery, retention), Payments (analytics, checkout and payment links, disputes, Radar, Terminal), Reporting, Workflows, Workbench (Stripe's developer panel: inspector, events, logs, health, shell, API keys), Settings (team, security history, approvals, compliance documents), search and the AI assistant. 152 files, 19 MB, JPEG at the browser viewport (1512×789), so one screen each, not full pages. Each was captured on purpose and described as it was taken.

As with Zoom, content was created so the screens had something to show. It was made through the dashboard's own forms and through Workbench's Stripe Shell (the Stripe CLI running in the browser), all in the sandbox:
- **Customers:** six fictional ones on example.com addresses (Northwind Federal, Contoso Health Systems, Fabrikam Defense, Tailspin Aerospace, Litware Labs, Woodgrove Bank), with `segment` and `impact_level` metadata.
- **Product catalog:** five products, one archived after a typo, with monthly, yearly and one-off prices; two coupons and a promotion code; a 6% tax rate; a payment link.
- **Subscriptions:** six, covering active, trialing, yearly, cancelling at period end and incomplete.
- **Test payments:** eleven, made with Stripe's built-in test payment methods. They cover succeeded, declined, Radar-blocked, elevated-risk, disputed and uncaptured payments, plus one full and one partial refund.
- **Invoices, quotes and usage:** a draft invoice, an open invoice (finalised, not sent), a draft quote, and a usage meter with three events and a metered price.
- **Notes:** one internal note on a payment.

Nothing was sent to anyone and no account setting was changed. The automation builder, Workflows builder, Radar Add rule, subscription and invoice editors, and the dispute evidence form were opened and closed without saving. The invoice editor's "add account name" prompt was cancelled. The three approval rules (refund, payout, subscription cancellation) were already there, authored by Stripe.

Identifying details are painted out of every image: the owner's name and email (their own customer row, team list, account menu, note author, API log, security history), the sign-in IP address, device IDs and the location map in security history, fragments of the test secret and publishable keys, the account ID and the hosted invoice payment link. Each was found by on-device text recognition and filled with the colour around it. Two were painted by position: the map, and one security-history row cut off by the bottom of the viewport. A final recognition pass found none left. Where an actor sat at the start of a sentence the gap is visible (" changed subscription dunning behavior"). Object IDs (`cus_`, `pi_`, `prod_` and so on) are sandbox test objects and are left in the images. A browser version string in one log was painted too, because it looks like an IP address.

| Folder | Images | What is in it |
|---|---:|---|
| `ux/<area>/` | 152 | Screens Stripe draws in the dashboard: homes, registers, records with their logs and events, side sheets, editors, builders, menus, dialogs, settings, empty, first-run and upsell states. One folder per product area. |

## Product areas (`ux/`)

| Area | Images | Shows |
|---|---:|---|
| `billing` | 25 | Billing overview charts; subscriptions list with status tiles, a subscription record (metered usage, upcoming invoice), its menu and editor with a code preview; invoices list, open and draft invoice records, More actions, the full-screen editor; quotes list and record; usage meters and a meter record; revenue recovery overview and sentence-style retry policy; the automation builder (trigger picker, add action, unsaved-changes guard); retention |
| `transactions` | 21 | Payments list with saved views, filter menu, bulk selection bar, row menu; payment records (disputed, partly refunded, Radar-blocked, risk analysis, related objects and events); add note and the note in the timeline; refund dialog; export; analyse with AI or SQL; all-activity ledger; create menu and create-payment form; first run |
| `product-catalog` | 21 | Empty catalog; Add a product side sheet with prices, pricing models and more options; products list, filter drill-down, applied filter with Save as view, table settings, row menu; product record with insights, logs and events; archive confirm; coupons list and record; tax rates; pricing tables |
| `workbench` | 15 | Workbench intro and tour, docked and full screen; inspector (object JSON, events); overview; webhooks; account-wide events; API request log with request detail; health; blueprints; Stripe Shell; API keys and access policies |
| `settings` | 12 | Settings hub; team list and Add member with roles grouped by area; security history (audit log) and an event's detail; approval rules, a rule as a trigger-and-action canvas with reviewers by role, the requests queue; compliance documents and Stripe's trust library |
| `radar` | 10 | Overview, review queue, rules register, a rule record with activity, Add rule with an expression field, attribute autocomplete, allow/block lists, risk controls with status, a control's blocked-payments page, insights |
| `customers` | 8 | Customers list, filter menu including metadata keys, a customer record top to bottom (subscriptions, payments, methods, invoices, quotes, credits, logs and events), its grouped menu, Update customer |
| `reporting` | 7 | Reports hub, balance summary report, custom metrics, Sigma's schema browser, Revenue Recognition, Data management (pipeline, imports) |
| `home` | 6 | Home empty and with activity, the setup guide checklist, the customisable overview, Add charts, edit mode |
| `workflows` | 5 | Workflows first run, example templates, the builder canvas with branching, a condition node, the add-step menu |
| `disputes` | 4 | Disputes list with respond-by deadlines, the guide shown on first visit, counter-dispute confirm, the evidence form |
| `payments` | 4 | Payment links (Checkout), Payments analytics, Terminal and Managed Payments first runs |
| `search` | 3 | Search filter syntax, grouped typeahead results, the results page |
| `global` | 3 | Notifications, quick-create menu with shortcuts, the account switcher |
| `more` | 3 | Tax, Connect, the Identity eligibility questionnaire |
| `balances` | 2 | Balances summary and the Manage payouts menu |
| `ai` | 2 | The assistant as a side panel, from a suggested prompt and docked from the header |
| `apps` | 1 | Apps overview with recommendations |

## Worth a look first

| For | Files |
|---|---|
| A register with saved views, filters and bulk actions | `ux/transactions/transactions--02.jpg`, `transactions-filter--01.jpg`, `transactions-bulk--01.jpg`, `ux/product-catalog/products-filter--03.jpg`, `save-view--01.jpg`, `products-columns--01.jpg`, `ux/billing/subscriptions--01.jpg` |
| A record page with timeline, notes and an event feed | `ux/transactions/payment-record--01.jpg`, `payment-note--01.jpg` and `--02.jpg`, `payment-record--06.jpg`, `ux/product-catalog/product-record--03.jpg`, `ux/customers/customer-record--04.jpg`, `ux/billing/invoice-record--01.jpg` |
| Audit logs | `ux/settings/security-history--01.jpg` and `--02.jpg`, `ux/workbench/events--01.jpg`, `logs--01.jpg`, `inspector--01.jpg` |
| A rules and controls register | `ux/radar/radar-rules--01.jpg`, `radar-rule-record--01.jpg`, `radar-risk-controls--01.jpg`, `radar-control-record--01.jpg`, `radar-lists--01.jpg` |
| Approvals and review queues | `ux/settings/approvals--01.jpg`, `approval-rule--01.jpg` and `--02.jpg`, `approval-requests--01.jpg`, `ux/radar/radar-reviews--01.jpg` |
| Rule and automation builders | `ux/radar/radar-rule-edit--01.jpg` and `--02.jpg`, `ux/workflows/workflow-builder--*`, `ux/billing/automation-builder--*`, `revenue-recovery-retries--01.jpg` (policy written as sentences) |
| Roles and team | `ux/settings/team--01.jpg`, `add-member--01.jpg` |
| Supplier evidence (a vendor's trust library) | `ux/settings/compliance-documents--02.jpg` and `--03.jpg` |
| Deadlines and a response workflow | `ux/disputes/disputes--01.jpg`, `dispute-respond--02.jpg`, `ux/transactions/transactions--03.jpg` |
| Dashboards and count tiles | `ux/home/home--02.jpg`, `add-charts--01.jpg`, `overview-edit--01.jpg`, `ux/billing/billing-overview--01.jpg`, `ux/radar/radar-insights--01.jpg`, `ux/settings/approval-requests--01.jpg` |
| Side sheets with a live preview | `ux/product-catalog/add-product--01.jpg`, `ux/billing/subscription-edit--01.jpg` and `--02.jpg` (code preview), `ux/billing/invoice-edit--01.jpg` |
| AI in context | `ux/ai/assistant--01.jpg` and `--02.jpg`, `ux/transactions/analyze--01.jpg`, `ux/radar/radar-rule-edit--01.jpg` (Assistant in the condition field), `ux/payments/payments-analytics--01.jpg` |

## Finding things

- A file is named after the page or flow it shows and its order there: `payment-record--03.jpg` is the third capture of a payment's record page.
- `index.json` lists every image: its folder, the page (`title`), the address it was taken at (`url`), its number in that page (`n`), its size, what it shows (`screen`), its patterns (`patterns`, such as list, detail-page, drawer, saved-views, filters, audit-log, approval, automation, empty-state), whether it shows a whole page (`whole_page`) and the day it was captured. Patterns use the same words as the Vanta, Drata, HubSpot and Zoom indexes where they overlap.
- Addresses have the account ID and the object IDs replaced by placeholders such as `<account-id>`, `<payment-id>` and `<invoice-id>`.
