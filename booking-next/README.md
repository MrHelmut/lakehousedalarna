# Lake House Dalarna — isolated direct booking pilot

**NOT FOR PRODUCTION.** This folder is a standalone candidate for the next booking flow. No live website files, Stripe state, actual guests, calendars, cleaning jobs or emails have been changed. A synthetic preview runs only on localhost.

## Agreed flow

* Keep the current ordinary enquiry option, no payment information required.
* Server recalculates the total from the pricing snapshot (including the approved calendar rates, January discount, cleaning and linen). Reject stale price, missing consent, unverified/blocked dates or more than 6 guests. In production the snapshot must be generated from the same authoritative deployed pricing file on every release.
* Stripe-hosted checkout authorizes 25% of total (card test mode initially). No card information ever reaches this backend. The guest agrees to the specified charge if accepted. The owner has 24 hours, limited further by the actual authorization's expiry.
* Owner verifies live Airbnb availability before approving. Only then capture the deposit, verify exact currency, amount, reference and successful capture, and mark booking confirmed. Declining or expiry cancels the authorization before releasing the dates. Unknown outcomes remain blocked for operator reconciliation.
* Confirmation records 25% paid, 25% due 90 days before arrival, 50% due 30 days before. Past-due instalments are due within 48 hours after confirmation (before check-in and no later than the next instalment). Less than 30 days before arrival: 75% due within 48 hours and before check-in. No subsequent automatic card charges. The payment terms must be displayed to and accepted by the guest before checkout; finalize the precise cancellation rules and check-in deadline before real use.
* Firebase stage-store candidate mirrors reservations and confirmations using the existing portal data model and shared calendar lock, exclusively in named database `booking-next-test` of the existing Firebase project. Never access `(default)`. Pending/declined records are not cleaning events.
* Stripe events are verified with HMAC signature and test-mode checks, and payments are retrieved server-side. Duplicate and ambiguous capture responses are reconciled without a scheduled job initiating a charge.
* Outbox queues owner notification and guest confirmation exactly once per event. Confirmation content is rendered in Swedish, English, German, Dutch and French only after successful capture. The prototype does not deliver messages or automatically block Airbnb.

## Local test

From this directory, Node 22+:

```sh
node --test *.test.mjs
node preview.mjs
```

Navigate to http://127.0.0.1:8765. All data is fictional; the clock and calendar are fixed to an illustrative December 2026 scenario. The fake checkout has no card fields and cannot charge money. The local owner token is deliberately fake and is not accepted by the cloud candidate.

## Staging launch gate

1. Owner approved Blaze with a SEK 50 budget alert. The existing project `lake-house-dalarna-cleaning` has the new locked named database `booking-next-test` in Stockholm. A SEK 50 Cloud Functions spend cap is also configured. Never use production Stripe keys, default Firestore database or real guest details.
2. Install and pin dependencies. Configure a dedicated runtime service account `booking-next-test-runtime`, with database-level IAM condition for only `booking-next-test`, no other data access, no broad roles. Verify an attempted default database access is denied without reading any document. Configure test owner UID, separate staging app, App Check, and test-only availability. Stage HTTPS frontend and setup/return routes, with the five existing site languages and matching rate data. Confirm cancellation, payment disclosure and privacy wording before acceptance.
3. Configure the **Lakehousedalarna Stripe test sandbox** through secret storage (test key, expected account ID, signing secret), not committed files. Subscribe to the relevant test webhook events. This initial adapter accepts test **cards only**. Klarna and PayPal require separate eligibility, authorization-window and full checkout testing before enabling them.
4. Deploy only the named stage function `bookingNextTestApi` with the dedicated runtime identity, hook up staging frontend & owner authenticated dashboard. Access to stage guest routes requires the test owner's identity and a verified stage App Check token. Stage has no scheduled job (manual owner reconcile). Add a test email provider/outbox worker and prove delivery to an approved test inbox. Configure retry, expiration, monitoring, alerts, and data retention.
5. Run test-mode Stripe authorization, approve/capture, decline, time expiry, failed capture, webhook duplicate/replay and confirmation email in the staging deployment. Inspect public date-only mirror, cleaning records, owner roles and no double booking. Simulate a conflict with Airbnb. Verify cross-channel availability separately; current Airbnb sync is not two-way.
6. Only after joint review and explicit go-live approval, engineer a production adapter, install production secrets, finalize abuse controls/durable reconciliation and operations, integrate guest flow with all site languages, and update the live website. Do not copy stage settings or fake test owner credentials into production. Actual payment, calendar, email and staging end-to-end testing remain unverified until deployed.

## Design note

The sandbox code intentionally refuses live Stripe keys and the default Firestore database. There is no production deployment toggle. A separate reviewed production release is required.

## Real named-database smoke test, fake gateway

`GOOGLE_CLOUD_PROJECT=lake-house-dalarna-cleaning BOOKING_TEST_DATABASE=booking-next-test node cloud-smoke.mjs`

Run only in authorized Cloud Shell with a short-lived impersonation grant on `booking-next-test-runtime`. The script retrieves an access token in memory, first requires HTTP 404 on an intentionally nonexistent test document in the named database and HTTP 403 on a nonexistent document in the default database, then uses the Firestore SDK with that short-lived identity. This creates synthetic confirmed, declined and expired records and tests the actual Firestore transaction/mirror. It intentionally never charges a card or delivers emails. Do not grant the service account default-database access, and do not create persistent service-account keys.

## Actual Stripe test-mode smoke test

Use the isolated `stripe-cloud-smoke.mjs` script with the expected Lake House Stripe account and **only** a test secret entered through a hidden terminal prompt. Never put secrets in chat, the command line, log output or Git. It creates three synthetic hosted Checkout sessions, waits for completion using official Stripe test cards, verifies manual authorization and no money received, then tests capture on approval, cancellation on denial, and cancellation on a simulated 24-hour timeout. It uses a RAM store, sends no email, and intentionally returns to an invalid test-only domain. This is separate from the deployed staging/webhook test.

## Test evidence — 2026-12-20

- 23/23 automated tests passed in Cloud Shell, including the local HTTP preview/API round trip. The upgraded pinned dependencies reported zero known vulnerabilities in npm audit at that time.
- Actual named Firestore database smoke test passed (synthetic run `ccaadf5c`): default database access denied; approval, rejection, expiry, overlap, mirror, confirmation and idempotent simulated capture verified. The owner's temporary impersonation permission was removed and the service-account policy was verified to have no bindings.
- Actual Stripe sandbox hosted Checkout smoke test passed: three synthetic SEK 2,321.00 handpens/reservations (each 25% of its quoted total) authorized without capture; one captured after approval with repeat approval idempotent; one canceled on decline; one canceled on simulated 24-hour expiry. The test confirmed the expected Stripe account and used only official test cards. No real money moved.
- Not yet verified end-to-end: deployed Firebase HTTPS function, actual signed Stripe webhook delivery, email delivery, Airbnb/production calendar integration and production site integration. Do not publish this candidate or enable live payments until these checks and the separate production review have passed.

## Resend confirmation pilot

Use the verified sender `booking@lakehousedalarna.com` and the free tier. Keep receiving disabled at the root domain; configure replies to the owner's existing inbox. Use a sending-only key scoped to this domain in Secret Manager, never in browser code or Git. The private pilot permits synthetic guest details only; its test recipient and reply address are fixed server configuration. It claims the outbox event transactionally, submits to the fixed HTTPS API endpoint with a deterministic idempotency key and records provider acceptance separately from the verified payment. An uncertain mail result needs operator review and never undoes confirmation. API acceptance is not evidence that the recipient actually received the mail.

For a real synthetic acceptance test use `resend-cloud-smoke.mjs` with `BOOKING_TEST_MAIL_MODE=synthetic-owner-inbox-only`, optionally set `BOOKING_TEST_MAIL_TO` to the approved owner's inbox, and provide the sending-only API key via a non-echoing stdin prompt. Verify actual delivery in the recipient inbox and the provider dashboard. This isolated test uses a fictional booking and does not charge cards or read production data.

**Resend evidence, December 20, 2026:** Domain verified in Resend (Ireland), after adding exactly the required DKIM TXT and two sending CNAME records. Existing web records and nameservers unchanged; receiving disabled. Verified all 28 branch tests passed in Cloud Shell, including loopback HTTP. Actual Resend API accepted one fictional booking confirmation; repeated outbox submission was prevented. The owner's inbox contained the message received 20:48 CET, from `booking@lakehousedalarna.com`, with the expected TEST subject, confirmed stay and amounts. The domain-scoped sending-only key was manually entered through a non-echoing terminal and saved in Secret Manager, user-managed replication in `europe-north1`; the test runtime service account was granted `roles/secretmanager.secretAccessor` on this secret only. No secret value was read into chat or committed. This proves delivery and standalone integration, **not** yet the deployed end-to-end Firebase/Stripe/Resend flow.

### Private deployed pilot evidence — 2026-12-20

The IAM-private Gen 2 test API was deployed in europe-north1 with the dedicated runtime identity, named booking-next-test database, min instances 0 and max instances 1. Three test secrets were bound by exact secret-level grants. No public invoker binding. Unauthenticated health and IAM-only health both returned 403; both authorization layers together returned 200 identifying the named test database.

A real Stripe **test-mode** Checkout from the private UI quoted SEK 10,850.80, reserved SEK 2,712.70, and returned to the pilot. Stripe independently reported manual capture, requires_capture, amount_received=0 and amount_capturable=271270. Manual reconciliation promoted it to pending_review. The owner UI approved only after the test calendar checkbox; Stripe then reported succeeded, amount_received=271270, amount_capturable=0. The named database mirror became confirmed and the test calendar became active. Resend accepted the automatic synthetic confirmation, received in the owner's inbox with the correct SEK 8,138.10 remaining balance and short-notice deadline. Repeat approval was already_handled_or_not_ready, with one sent outbox event. An overlapping quote was refused (409).

A second Stripe test Checkout reserved SEK 2,027.23. The owner decline returned rejected, Stripe independently reported canceled, amount_received=0 and amount_capturable=0, the test calendar mirror became inactive, the quote succeeded again, and no booking confirmation was queued. No real card, customer, calendar or booking was involved.

Still NOT production: manual reconciliation is used instead of the real signed Stripe callback / scheduled expiry; live calendar and production owner/customer authentication must be integrated and tested; Klarna and PayPal require separate verification. No main-branch merge or live-site deployment.

### Signed webhook evidence — 2026-12-20

A separate test-only Stripe webhook was registered for exactly four event types (Checkout completion/expiry and PaymentIntent success/cancellation), with the account verified and livemode=false. A separate webhook runtime identity has conditional access only to the named test database and secret-level access only to the Stripe test key and webhook signing key. It has no access to the private owner token or the Resend key. The endpoint was tested first while IAM-private and then only this dedicated receiver was made publicly invocable; the owner API remains IAM-private.

Private black-box checks: unsigned, invalid signature, stale signature, signed live-mode and wrong-account events all returned 400; the owner route returned 404; a valid signed event unrelated to test bookings returned 200 ignored. External unsigned requests returned 400, the public owner's route returned 404, and the original private API without IAM still returned 403. A new real Stripe test Checkout reserved SEK 2,027.23, and the actual Stripe/1.0 callback returned HTTP 200. Without calling manual reconciliation, the test request became pending_review with a 24h deadline. Stripe separately confirmed requires_capture, amount_received=0, amount_capturable=202723. The request remains synthetic only, available for the time-limit test. The timer, live calendar, production identities and alternative payment methods are not yet production-ready.

### Scheduled expiry evidence — 2026-12-20

The new isolated expiry function passed 31/31 cloud tests including loopback. It accepts a fixed empty POST only and processes due synthetic test records only; the unauthenticated request returned 403, owner route 404, injected clock 400, and valid authenticated request before the deadline returned zero examined/expired. Separate runtime identity has conditional access only to the named test database and secret-level access only to the Stripe test key. The dedicated scheduler identity has run.invoker on just the expiry service; no database or secret roles. Function is in europe-north1; Scheduler is in europe-west3 because europe-north1 was not supported by Scheduler, with a five-minute Stockholm-time schedule and an empty authenticated request.

For the previously webhook-created synthetic reservation, only its deadline was moved to one second in the past with a Firestore document update precondition (simulated elapsed 24h, not a real 24h wait). Triggered the actual Cloud Scheduler job; it succeeded and the request became expired. Stripe independently reported livemode=false, canceled, amount_received=0, amount_capturable=0 (previously 202723). Named test calendar mirror became inactive and confirmation remained not_queued. The test job was subsequently paused and its PAUSED state verified. No production data was changed or real money charged. Production scheduling/calendar integration and production payment/access handling are separate release gates.

### Production-source compatibility and release gates — 2026-12-20

The currently checked-in pricing snapshot exactly matches main's pricing-data.js. A read-only local parity harness executed the actual main booking.js price functions and sandbox server quote across 28,794 candidate stays (1–6 guests, 2/3/7/10/27/28/30/60 nights, campaign dates, peak prices, long stay thresholds and coverage). Total, accommodation, discount, linen, and cleaning matched to the öre on all comparisons. The existing main request, pricing and owner booking regression checks passed on a source-only copy using mocked transport and no email or payment.

New read-only production calendar candidate in public-calendar.mjs reads the actual public website availability.json and default database's already-public ownerAvailability date ranges, without secrets or write privileges. It validates freshness, dates, coverage, pagination and HTTP failures and strips irrelevant fields. Three new tests passed; the full sandbox cloud suite is now 34/34. Actual cloud read returned the calendar dated 2026-12-20T12:29:00Z, coverage 2026-12-20 to 2027-12-20. A memory-only, fake-Stripe quote simulation against the actual public snapshot accepted 220 three-night periods and rejected 143 for unavailability. No production reservation, write or charge. This does not yet test cross-channel races or production write synchronization. Also note that the Airbnb iCal sync is not an instantaneous two-way lock; the owner must check and block Airbnb before capture.

Stripe test account accepted separate manual-capture Checkout creation for SEK 2,027.23 with each of Klarna and PayPal (HTTP 200, livemode=false). Both synthetic open sessions were explicitly expired successfully. This confirms test checkout creation only, not payment method authorization, approval, cancellation, production eligibility, or live readiness. Current pilot remains card-only because its capture-before validation is card-specific.

**Do not publish yet:** the live website still has its working no-card enquiry and individual payment-link process. The payment candidate must be connected to the public site, exact verified owner identity, guest status privacy, constrained production calendar write path synchronized with the existing owner lock, and owner-review notification. The scheduled job must additionally handle missed checkout/webhook events, uncertain captures and mail outbox review in a bounded way. Before enabling live Stripe, review the actual customer terms and verify the full production route with a restricted live payment key and owner-performed controlled live payment. Keep the optional no-payment enquiry unchanged. No general default-database access, production rule change, main merge, payment live key deployment, real booking, or public announcement has occurred.
