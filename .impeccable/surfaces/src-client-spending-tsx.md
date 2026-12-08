# Spending

Mode: Operate. Audience: friends and families recording gift costs and planning purchases with one trusted partner. Preserve the incumbent Little Hint visual system and the approved spending, sharing, and budget mockups.

## Direction contract

THESIS: Keep actual spending and outstanding estimates readable while preserving gift surprises.
OWN-WORLD: Existing ivory/umber themes, sienna actions, system sans text, open rows, and the existing app shell.
STORY: Choose whose spending and the recipient or occasion, read totals, record a purchase, and optionally set a budget.
FIRST VIEWPORT: Page heading, personal/shared view, purchase action, person/occasion filters, totals and an optional budget. Less common filters expand on demand.
FORM: Approved mockup extension of Buying; no identity change. Seed: none (established surface).
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.

Only shared entries contribute to partner totals. Mark estimates and missing costs explicitly. Purchase forms show prospective sharing before saving. No generated mockup artwork ships as UI.

## Assignment and purchase refinement

Optional spending-list assignment stays visible in idea and purchase forms. Changes to an idea preview affected unassigned records before save. Purchased entries combine quantity status and individual spending records in one dialog. Unassigned review preserves scope and uses individual edits. Mobile menus avoid fixed navigation, recipient metadata aligns under names, and suggestion titles use one line. Preserve the existing typography, colors and spacing.

Review: domain privacy and transactional tests plus Chromium/WebKit browser workflows. Visual polish covers mobile and desktop, light and dark themes, fixed dialog controls and menu placement. Physical iPhone keyboard and safe-area behavior still requires device verification.

## Private gift-plan lifecycle

Buying retains source availability separately from purchase status. A selected plan opens above the existing status filters with a bounded prose measure and standard action controls. Contribution returns show sending and receipt as separate events and reuse existing forms and open rows. The recipient's management screens remain independent of hidden financial activity.

Validation: synthetic Chromium desktop/tablet/phone journeys in light and dark themes; return entry and counterparty receipt confirmation; responsive overflow checks; source-state and financial-privacy domain tests. One polish pass corrected control/prose spacing. Existing typography, colors, and navigation remain the visual authority.

Scope summaries use explicit label/value groups and omit redundant sole-owner captions only after matching owner IDs. Budget descriptions use the same labels.

Recipient spending allocations use one optional list per person and an equal/custom split selector. Custom shares reveal labeled relative weights and exact dollar previews. Retain flat rows, existing field styling, mobile scrolling and fixed actions. Validate joint idea save, inheritance, purchase, refund, private defaults, and scoped totals. The polish pass removed duplicate helper copy and corrected clearing guidance.

History event labels read saved recipient allocations, deduplicate event names in recipient order, and retain personal occasions and source-list context. Reuse the muted metadata row and natural mobile wrapping. Regression checks cover edit selection, event/list totals, shared and distinct allocation events, legacy records, and absent context.

Polish: inspected light/dark history rows at phone, tablet and desktop widths. Existing metadata typography, action spacing and responsive layout remain consistent; no CSS changes were needed. Chromium regression workflow passes.

## Gift history and wish reuse refinement

Recorded spending, Still planning and Total use three columns on desktop; Total spans a second row on phones. Its label and amount use the existing theme accent, while Estimated stays muted. Inline private occasion creation preserves the purchase draft. Browser verification covers desktop/mobile, light/dark, incomplete totals, creation and cancellation.

Wide summaries now read Recorded spending + Still planning = Total. The 24px muted operators appear only when the summary container reaches 760px, aligned to amounts through shared grid rows. Supporting completeness text remains under its own amount. Narrow summaries retain the existing layout, and a screen-reader sentence explains the arithmetic and missing amounts.

Person and group-event Occasion choices constrain each other using current participants and authorized historical recipient allocations. Invalid saved pairs retain Occasion and clear Person after authoritative loading, with an explanatory status. Empty Group events optgroups are omitted.
