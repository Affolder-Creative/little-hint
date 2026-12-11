# Background price checks

The existing server worker checks the shopping offers of each active saved wish and
gift idea. Free structured extraction runs first; the selected paid provider is a
fallback. No AI or photo import runs. Identical safe public URLs share one check;
variant parameters remain distinct. Archived, trashed and paused items are excluded.
The feature starts off. Enable it after checking representative retailer links in
staging. Strict verification can leave some retailers or product options unsupported.

## Configuration

```dotenv
TZ=America/Indiana/Indianapolis
PRICE_CHECK_TIME=08:00
PRICE_CHECK_ENABLED=true
PRICE_CHECK_PAID_DAILY_LIMIT=100
PRICE_CHECK_PAID_MONTHLY_LIMIT=3000
```

`TZ` is shared by app and worker, defaults to UTC, and must be an IANA timezone.
`PRICE_CHECK_TIME` defaults to 08:00 and starts the batch, rather than promising
completion at that instant. Staging also uses `TZ` and `PRICE_CHECK_TIME`, but
requires `STAGING_PRICE_CHECK_ENABLED=true` and explicitly configured
`STAGING_PRICE_CHECK_PAID_DAILY_LIMIT` and `STAGING_PRICE_CHECK_PAID_MONTHLY_LIMIT`.
Staging price-check allowances default to zero. Its existing provider credentials,
selection and `STAGING_PAID_DAILY_LIMIT` remain separate. Preview disables checks.
Recreate app and worker after configuration changes.

Daily runs survive worker restarts and cannot repeat for the same local date.
Starting after the scheduled time catches up that day only. A nonexistent local
time runs at the next valid time; a repeated hour runs once. UTC timestamps and
UTC provider allowance periods remain unchanged. List/event timezone policies
and the external backup scheduler retain their existing behavior.

Both price-check allowances and `PAID_DAILY_LIMIT` apply. The latter defaults to
150 across imports and background lookups per provider. The default background
cap of 100 leaves 50 attempts for imports when background checks use their full
allowance. Existing deployments with an explicit value of 50 must raise it on
both app and worker. These are attempted-request limits, not dollar guarantees. Provider
account spending controls remain authoritative; allowances also serve other apps.
Failed dispatched requests count. Bright Data collection polling does not count
as another submission; uncertain submissions are not repeated within a run.
Administration reports separate scraper and Unlocker submission counts.

## Prices and privacy

The current listed price drives sorting and planning estimates. Original saved
prices and dated changes remain recorded. Existing items are labeled "when
tracking started" because older originals cannot be reconstructed. Missing
original prices stay unknown. A changed shopping link starts a new baseline.
Manual price corrections pause checks until an editor resumes them. Recorded
payments, contribution commitments and purchase amounts never change automatically.

A failed check retains the old price and verification timestamp. Prices older
than 48 hours are labeled last verified. Confirm the final price at the shop.
Each shopping offer retains its own checked timestamp and verification identity.
Only verified offers checked within 48 hours participate in the lowest checked
price. Failed and stale offers retain their saved prices without winning that
comparison. Products in a group are checked and watched independently.

A product run settles after its shop checks finish, producing at most one alert
for that product. Adding, removing or replacing an offer establishes a new
comparison reference silently. Added links without a saved offer price can obtain
their first price through the daily check when the product has a listed price.
Products without any listed price still require initial product entry.

Price-drop subscriptions are private per account and item. Alerts require both
5% and $1 below the last alerted price, or the verified price at subscription.
Without a fresh price, the first success establishes the reference silently.
Price rebounds do not reset it. Alerts appear in the inbox; enable the Price drops
topic for external delivery. SMS is excluded. External messages hide gift details.
Current access and subscription eligibility are checked before delivery.

## Upgrade and validation

Schema version 14 adds stable shopping offers and product grouping to the durable
price records introduced in schema version 3. Upgrade app and worker together.
Back up before upgrading; older binaries reject the newer schema. Disable
`PRICE_CHECK_ENABLED` to stop checking without deleting saved data. Staging uses
its prefixed switch. Do not downgrade against the upgraded database.

Run unit tests, the PostgreSQL integration suite, build and Compose checks, plus
`node --import tsx tests/price-ui.browser.mjs` after building. Before production
activation, verify live prices and selected options for representative retailer
links with explicitly bounded staging credentials. Fixture tests do not establish
live retailer coverage. Observe failures and allowances in Administration.

## Diagnostics and Etsy coverage

Administration shows the latest scheduled run separately from a rolling seven-day
history. Repeated checks of the same URL count separately. Unverifiable prices,
allowance deferrals and superseded edits are distinct from provider failures.
Older generic failures retain an unknown reason; their discarded details cannot
be reconstructed. Diagnostics exclude gift titles, product links and raw responses.

Etsy checks use the dedicated product collection with all variations disabled.
A matching listing must explicitly report no variations, a positive stock state,
and one unambiguous USD price. Selected options and incomplete or conflicting
evidence keep the saved price and verification timestamp. Existing daily/monthly
limits and collection-resume protections apply. Amazon stock strings are normalized
for casing; contradictory or unknown stock evidence remains unverified.

## Shop availability

The daily worker also checks stock for all active published product links, including custom prices, ranges and missing prices. Price pauses affect price updates only. Drafts, archived and trashed items are excluded. Existing lookup controls and provider budgets still apply; check the eligible URL count before enabling a deployment.

Explicit matching stock evidence is stored per shop. Failed or inconclusive checks immediately make stock unconfirmed; evidence expires after 48 hours. Details retain the dated last confirmed result. Unsupported variants, missing fields, redirects and blocked requests are not sold-out evidence. There is no manual stock refresh.

A product is unavailable only when every linked shop reliably reports it unavailable. New reservations then require confirmation; recording an existing purchase remains usable. Back-in-stock alerts fire once when an all-unavailable product becomes available at a linked shop, including after intermediate unknown checks. First observations and link changes do not create alerts.

Private product preferences use reservation default, explicit On and explicit Off. Automatic alerts cover only the account's own reserved units still to buy. Explicit watches persist independently of purchases. Inbox alerts recheck access and preferences. Push, email and Telegram require opting into the Back-in-stock topic; SMS does not deliver these alerts.

Schema 28 adds stock subscriptions. Upgrade application and worker together. Existing items start unconfirmed and prices, estimates and purchases retain their values. Retailer fixtures verify explicit Etsy evidence; live responses may still be blocked or unsupported.
