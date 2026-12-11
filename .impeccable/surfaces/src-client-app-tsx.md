---
version: 1
slug: "src-client-app-tsx"
primary_target: "src/client/App.tsx"
related_targets: ["src/client/Browser.tsx", "src/client/Buying.tsx", "src/client/components.tsx", "src/client/GiftContext.tsx", "src/client/gift-context.css", "src/client/BuyingBatch.tsx", "src/client/GiftOccasionField.tsx", "src/client/UpdatePurchase.tsx", "src/client/Management.tsx", "src/client/forms.tsx", "src/client/PurchaseReports.tsx", "src/client/purchase-reports.css"]
---

# Home and gifting collections

- Mode: Operate. Keep the established warm palette, flat rows and gift grids.
- Home is gifting first: eligible active published wishes and ideas for other recipients lead. When that collection is empty before any user filters, show the viewer’s and their managed profiles’ wishes. A filtered-empty result never switches collections.
- The server supplies the feed mode for paged worlds. Gifting copy is “A few hints for your favorite people.” Own-wishes fallback copy is “A little hint about what you would love.”
- Keep one greeting and description with View your people beside it, or My lists for a solo account. Omit the redundant collection heading; gift cards use the next heading level below the greeting.
- People introduces the directory with “Find your people, browse their wish lists, and keep gift ideas for them.”
- Buying titles and photos link to the same detail destination. Private ideas combine Only me and an info icon in one 44px InfoHelp trigger with a 6px gap. More actions keeps outline icons and separates destructive cancellation at the end.
- People filters retain selected tags across touch activation, dismissal and history navigation. Input and portaled options form one interaction boundary.

- Buying combines purchased quantities and standalone Spending purchases once. Purchased arrival filters and in-hand counts remain buyer-private, using unboxed text filters and supporting metadata. Partial purchases remain in Needs buying and Purchased.

- Saved-gift grids use independently saved Smaller screens and Larger screens layouts, with a 650px viewport breakpoint. Defaults are Large photos at 650px and below and Compact cards above it; either range can use either layout. Resize switches the active layout immediately without resetting browse choices. Compact cards have a thin border, 12px corners, no shadow, and square photos left of the details. Two columns require at least 880px collection content width; narrower collections use one. Card padding/gaps step from 12px to 10px at 650px. Large photos retains the unboxed image-above-details grid. Compact missing-photo frames show an icon only with an accessible name; Large photos retains the visible fallback label. Compact card rows and height stay automatic to avoid clipping enlarged text.
- Cards and gift details share one context pattern. Wishes say On with a link to their source wish list. Privately assigned ideas say For with a link to the accessible assigned list; joint ideas name the recipient on each assignment. Unassigned ideas omit the source caption. Associations remain creator-only and appear whether spending tracking is on or off.
- Surprise uses eye-off, See the plans uses eye, Reveal after giving uses the open-palm heart, and Only me uses lock. Card labels hide visually on phones while the help trigger retains accessible text and a 44px target. Both browsing-card layouts omit repeated privacy sentences. Help opens on mouse hover, tap, click or keyboard activation; source and spending captions remain visible. Detail pages retain the full explanation. Drafts show their unpublished state instead.
- Known card prices and ranges use weight 600, 18px on desktop and 16px at 650px and below. Compact titles wrap fully; Large photos retains its phone clamp. Source links and privacy help remain independently operable beside the stretched detail link.

- Compact thumbnails use a 26% column bounded between 72px and 104px, retaining the 64px/25% phone column. The recipient line leaves 8px before the title. Desktop fine-pointer devices with hover use 4px title-to-context and 6px context-to-following-content gaps; touch-oriented desktop/tablet layouts retain 8px for both gaps; price follows the content without bottom anchoring. Touch-oriented compact cards and Large photos card privacy help keep a 44px target with -8px block margins for a 28px visible row. An 8px gap between wrapped context rows prevents its hit area from overlapping the source link; single-line spacing stays unchanged. Hover/open fill is confined to its padded 6px-radius inner label.

- Compact phone cards at 650px and below leave 8px after the recipient, then use zero title/context bottom margins around a full-height inline privacy row. Source text and its adjacent icon share a non-wrapping flex row with a 6px gap. The source shrinks within the content width minus 50px, and the help wrapper/target stay 44px square with zero block margin, right alignment and no start padding. Draft status retains its wrapping flex layout. Title keeps 40px menu clearance; price metadata and spending captions use the full content width. Desktop spacing and dense card/photo sizes remain unchanged.

- At 651px and above with hover and a fine pointer, compact-card privacy triggers have a 28px minimum height and zero block margins, matching their compact visible row without overlapping neighboring links. Touch layouts retain 44px targets and their safe gaps; the mobile inline context stays unchanged.

- Card source and privacy controls use a 12px horizontal gap at 651px and above. Compact mobile rows retain the 6px inline gap.

- Arrival completion leaves In hand as a passive status with Edit arrival in More actions. Pending and unknown arrivals use Mark as in hand or Record arrival. The selected arrival filter owns one continuous label-and-count underline. Completed or filtered-away actions restore focus to the row menu or active filter. Buying lists omit the last row divider.
- Shared gift details offer exact contribution amounts before buyer acceptance. Reservation review and shared-cost setup show unchecked offer selection. Personal pending offers appear in Buying with edit/cancel actions. Reuse existing flat rows, field spacing and fixed dialog layout.

- Contribution dialog actions stay on one row with primary left and Cancel right. Use 12px gaps, equal stretched button heights, and centered labels. On phones the primary flexes and wraps while Cancel keeps its intrinsic width.

- Recipient circles use the existing name-based color mapping. Home and other mixed-person grids, including joint-recipient wish lists, retain initials. Person pages and single-person wish lists use outline Star for wishes and Lightbulb for ideas, colored for the contextual person. Product details use the same type icons with the first displayed recipient’s color. Every treatment keeps the written type and all recipient names. Page context determines the treatment; search, filtering, pagination and changing result counts never switch it. Icons occupy 55% of the existing circle and are decorative to assistive technology.
- Regular and group-event wish lists combine wishes with the viewer’s explicitly assigned gift ideas in one paginated collection. Eligible shoppers see Wishes & gift ideas with Add gift idea beside it and a quieter link to all ideas for each recipient. All, Wishes and Gift ideas are persistent unboxed text filters with 44px targets, 20px horizontal gaps, and a 2px accent underline on the active choice. Filters wrap and sit before search, below active/archive controls. New visits select All. Search says Search wishes and ideas, shortened to Search gifts on phones while retaining its full accessible label. Wish-only views retain Search items. Default ordering preserves wish-list order, then shows newest ideas; explicit sorts apply across the collection. Reordering changes only wishes.
- Detail privacy help uses concise copy and a Privacy details disclosure for policy exceptions; hover/open fill stays on the inner label without changing line spacing.

Cards keep privacy in a fixed right-hand column with wrapping source text. Large photos show Full product using contain in full-width frames. Arrival actions use PackageCheck. Person following and co-management share More actions; co-management opens focused dialogs. Privacy disclosure expands without moving the panel origin.

## Gift history and wish reuse refinement

Home uses a compact View your people gap on phones. Source-free idea privacy icons align with item text while retaining 44px targets. Wish-list filters combine with People and retain navigation state. People to thank is an outlined action in the My lists header. Manage recipient sharing is an outlined action in the Buying header, independently of Spending. List actions use People to thank from this list.

## Card and giving polish

Large photos at 650px and below keeps title, source/privacy and price together with zero extra margins or metadata padding. The existing 44px privacy target retains its own space; adjacent prices can sit at different heights. Mark as given uses GiftArrowRight at 20px, while GiftCheck remains available in the local icon library and arrival keeps PackageCheck. Cancelled rows add the original buyer name using the buyer-only history context and retain known cancellation attribution and honest legacy fallbacks.

Verification covers light/dark card layouts, phone/tablet/desktop navigation, recipient sharing privacy and cancellation history. No new palette, type scale, routing or data migration.

## Person context and batch Buying

Person descriptions distinguish wishes from separately shared ideas. Own profiles omit empty ideas navigation; authorized shared ideas remain reachable independent of browse filters. Admin overrides occupy one grouped menu section with a permitted explanation and operation-specific review.

Buying selection spans pages and sorting, with current-page select all. Filters clear selection. Use the approved bottom action bar with selected count, Clear, a contextual primary action and Other statuses. Selected rows have a leading checkbox and soft fill; row clicks toggle selection and individual actions disappear. Keep count, sort and selection controls in one compact toolbar. Desktop groups the result count and Select gifts on the left, or checkbox, count and Cancel selection during selection; sort is flush right. Actions use muted text, 16px ListChecks/X icons and natural widths. On phones, browsing puts count above sort and Select gifts; selection puts checkbox and Cancel selection above count and sort. Mobile selection sort fits its label and shares Cancel selection’s 8px inset. Use 44px mobile toolbar controls, a 4px row gap, 12px below tabs and around the toolbar, and 12px padding before the first gift. Purchased filters remain on one scrolling row with conditional edge chevrons and keyboard visibility. Align the master checkbox with the left content edge and reserve scroll space above the bottom bar and mobile navigation. The batch review starts with quantity summaries and reveals edits on demand; preserve keyboard focus, mobile navigation clearance, and recipient-sharing review. Occasion organization keeps list/event context distinct from optional personal occasions.

- Batch review footers keep Update and Cancel side by side, with the primary action filling available phone width and both buttons matching height.

## Purchase reports and surprise privacy

At zero availability, eligible shoppers open Already bought separately? to record a factual purchase. Reuse the fixed report dialog, explicit disclosure review and unchecked conflict confirmations. Quantity and optional buyer attribution remain separate from spending. Protected coverage has no shopper-facing report stage or identity. Report rows and Your reports use flat dividers, native history disclosures and wrapping text actions. Buying rows keep a compact Possible duplicate gift warning and Review details action; explanation and acknowledgement belong in a focused dialog. After review, View details remains available and the warning persists. Recipient maintenance controls never depend on private purchase activity. Verified at 320px, 768px and 1440px in light and dark themes with keyboard focus, native form validation, accessibility scans and reachable fixed footers.

## Whole-report purchase claims

Claim purchase appears only for the linked account, in gift details and a private section of Your reports. The shared dialog shows fixed quantity, create/link choice and optional actual amount/date when Spending is enabled. Review requires explicit whole-purchase confirmation. Claimed rows link to Buying for the buyer; reporters retain read-only history. Use the existing warm themes, open rows, fixed footer, 44px actions and supporting typography. Keep Spending-off, empty matches, loading, failure and stale-review states in the same flow. Protected claims omit reporter identity and never surface prices to recipients.

Report actions pair a neutral pencil with Correct report and destructive FileX2 with Withdraw report. Photo editors use borderless star/text Make cover aligned with the checked cover status. Privacy help leads with mode-specific recipient behavior and separates configured summary timing.

## Shop availability

Use text badges in the metadata area for both gift-card layouts. Keep stock separate from Available to reserve. Details use existing shop rows for evidence and a native select for private alerts. All-linked-shop sellouts require Reserve anyway before new reservations, with 16px between the notice and button; factual purchases stay usable.
