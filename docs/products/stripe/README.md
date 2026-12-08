# Stripe: dashboard screens, read for Program Assurance

Captured 2026-12-07 by driving a Stripe sandbox ("New business", test mode) in Chrome, across Home, Balances, Transactions, Customers, the Product catalog, Billing, Payments (analytics, checkout, disputes, Radar, Terminal), Reporting, Workflows, Workbench (Stripe's developer panel), Settings and global search. Like HubSpot and Zoom, and unlike Vanta and Drata, this comes from the product itself rather than a help centre.

**What's in this folder:**
- `images/`: 152 screenshots (19 MB) of Stripe's own screens, one folder per product area. See `images/README.md`.
- `images/index.json`: one entry a screenshot, with what it shows and its patterns.

Sample content was created in the sandbox so the screens had something on them: six fictional customers on example.com addresses, products and prices, coupons, a tax rate, a payment link, subscriptions, test payments made with Stripe's built-in test payment methods (including a dispute, a Radar block, refunds and a hold), a draft and an open invoice, a quote and a usage meter. Nothing was sent to anyone and no account setting was changed. Editors that would create standing rules (automations, workflows, Radar rules, dispute evidence) were opened and discarded. Identifying details (the owner's name and email, the sign-in IP, device IDs and location, API key fragments, the account ID and the hosted invoice link) are painted out of the images, and the account's identifiers are replaced in `index.json`; see `images/README.md`.

The richest parts for us:
- **Records with an audit trail:** every object page (payment, customer, product, invoice) ends in API logs and a plain-language event feed. Payments also have an activity timeline you can add attributed notes to.
- **Rules and controls registers:** Radar rules, risk controls and allow/block lists each have a status and a matches or usage count. Approvals has rules with reviewers by role and a "needs your review" queue.
- **Stripe's own trust library:** SOC 1/2/3 reports, PCI attestation, ISO 27001 and pen-test reports, each with a coverage period (`images/ux/settings/compliance-documents--*`).
