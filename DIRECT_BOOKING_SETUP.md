# Direct booking setup — Stripe payment links
- Guest sends a non-binding booking request. No payment or immediate reservation on the site.
- Owner reviews availability, guest details, agreed total and written booking terms.
- Owner enters the agreed SEK total and amount already received in admin.html. Do not rely on outdated estimated calendar prices.
- Choose full, deposit, instalment or final payment. Create a one-time, fixed-amount link in Stripe **Lakehousedalarna** ONLY. Verify the account, chosen mode, amount, currency, quantity and limit of one completed payment.
- Send that individual verified live link to the approved guest, not a public generic pay button. Test mode links never go to real guests.
- Verify payment in Stripe and handle calendar/confirmation in accordance with the written terms. A link is not proof of payment.

## Activation and safe operation
- Lake House Dalarna branding saved, correct logo verified in checkout preview. Stripe payment and refund receipts enabled.
- Lakehousedalarna: account activated, payments and payouts active, Nordea SEK selected. Do not change the separate Ferienhausliebe account.
- A 4,000 SEK sandbox card payment succeeded. Live card methods are enabled; Apple Pay is offered when available. Do not promise Klarna or PayPal before eligibility and activation are verified.
- Verify the amount, guest and currency, and check current availability before sharing the individual link. Set a payment deadline and deactivate an unused link if the offer expires.
- No Stripe keys or guest data may be committed. The static helper does not create payments, transmit data or store bookings; do not use it as an authentication or payment system.

## Later
If automatic individual links are needed, use an authenticated owner portal and backend, secret storage, signed Stripe webhooks, idempotency, exact agreed amount/booking IDs, and a reliable booking-state store. Keep manual approval.
