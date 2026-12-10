# Calendar interest measurement — 10 December 2026

GA4 property 555735028, measurement ID G-MN82629B7R. No change to design, prices, reservations or consent requirements.

## Events

- `view_calendar_month`: calendar intersects the viewport and availability has finished loading; emitted on a new month or changed availability snapshot. Ordinary redraws do not duplicate it. On consent acceptance, only the currently visible month is sent, not browsing before consent.
- `select_calendar_date`: valid available arrival chosen, even if departure is not selected.
- `select_booking_dates`: complete available date range chosen. From this release this records changed date ranges, not just the first range per page. Compare unique users as well as event counts; do not compare raw event counts across this change as equivalent.

All three use the existing consent/internal-traffic exclusion. No name, email, phone, message or guest identifier is included. Month selection alone is interest, not a received enquiry or proof that unavailability caused departure. Disabled days cannot be clicked; this does not measure hypothetical clicks on booked dates.

## Parameters and GA4 definitions

Event-scoped dimensions created in the Lake House Dalarna property: `calendar_month`, `calendar_status`, `arrival_date`, `departure_date`, `stay_nights`, `selection_status`, `available_nights`, `unavailable_nights`, `unknown_nights`, `bookable_arrivals`, `site_language`.

Dates use YYYY-MM-DD and months YYYY-MM. Counts describe future nights in that month at the moment of viewing, not occupancy over an entire historical month. Unavailable includes reservations AND manual closures; it is not proof every night was sold. Counts are snapshot dimensions, not additive metrics: do not sum them over events as the number of nights booked.

Statuses: `available`, `partly_available`, `no_available_nights`, `no_available_stays` (free nights but no arrival satisfying the existing minimum-stay/checkout rules), `unknown` (failed loading or incomplete coverage), `past`. `bookable_arrivals` follows the actual existing booking UI, including its checkout-day restriction. `selection_status` distinguishes `available` from `below_minimum_stay`.

## Reporting

In GA4 Explorations use event name = `view_calendar_month`, rows = Kalendermånad and Kalenderstatus, values = total users and event count. Optionally add Webbplatsspråk, country, device and session source/medium. For chosen stays use `select_booking_dates` with Vald ankomst, Vald avresa and Valt antal nätter. Arrival-only interest is `select_calendar_date`; do not add these events together as independent people or bookings.

New dimensions only apply going forward; allow processing time before ordinary reports show data. No retrospective recovery. `submit_booking_request` remains a received request, not a confirmed booking.

## Verification

Run `node scripts/test_calendar_interest.cjs`, `node scripts/test_consent.cjs`, `node scripts/test_booking_request.cjs`, `node scripts/test_pricing.cjs`, `node scripts/test_euro.cjs`. Tests use simulated transport and never send a real booking or email.
