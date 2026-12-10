---
version: 1
slug: "src-client-forms-tsx"
primary_target: "src/client/forms.tsx"
related_targets:
  [
    "src/client/ImportDrafts.tsx",
    "src/client/mobile-repairs.css",
    "src/client/HelpfulNote.tsx",
    "src/client/helpful-note.css",
  ]
---

# Gift and draft editors

- Mode: Operate. Retain the fixed heading and action footer around one scrolling content area, with the existing short-height fallback.
- Read the latest draft before opening editable fields. Hydrated saved/shop fields form the clean baseline. Opening or closing an untouched draft does not write or announce a save.
- Real edits autosave after one second. Serialize writes, coalesce newer edits, skip unchanged snapshots and update the draft and world caches. Publishing, Save for later and closing await the same save queue.
- Use one small status region in the content. Successful saves keep their confirmation; failures retain input and offer retry. Genuine revision conflicts stop automatic retries and require confirmation before Reload latest discards local edits. Discard changes and close keeps the saved draft.
- Gift-idea actions pair a filled primary button with outlined Save for later. Use an 8px gap, group on desktop and stack at full width on phones. Do not reserve empty footer feedback space. Apply safe-area padding once, accounting for the outer dialog gap.
- Preserve intentional field clears, recipient, audience, group and spending choices, late lookup results and guardian visibility rules.

- Photos use contained thumbnail rows. An outlined Make cover button or checked cover status occupies the first action row; neutral Replace and destructive Remove actions with icons share the second row. Counts reflect the deployment limit. Upload batches disable dismissal and saving; failures preserve successful photos and offer retry. Gallery changes follow the existing draft save queue.
- Helpful notes use the approved rich-text toolbar. Preserve selections during formatting and link editing, literal legacy content, 5,000-character limits and formatting-only dirty state. Match the saved note typography and wrap toolbar targets without horizontal overflow.

Lookup actions disable final saving until completion, failure, or explicit manual entry. Save for later preserves running lookup drafts; completed item lookups restore Save draft. Manual entry retires the lookup and protects local edits. Existing-record changes require discard confirmation.

Recipient spending allocations use one optional list per person and an equal/custom split selector. Custom shares reveal labeled relative weights. Joint summaries name each person’s share; idea and plan dollar previews say estimated. Single-recipient forms omit percentage and amount summaries. Retain flat rows, existing field styling, mobile scrolling and fixed actions. Validate joint idea save, inheritance, purchase, refund, private defaults, and scoped totals. The polish pass removed duplicate helper copy and corrected clearing guidance.

Archive selection uses the existing checkbox at the bottom of More details in every editor mode. The summary starts with Will save to archive when checked, including while collapsed. It survives draft saves and reopening. Individually archived drafts can publish; archived destinations cannot. Success names Archived items without changing pages.

Audience summaries name up to three additional exclusions, with and N more / Show fewer disclosure at the normal paragraph line height. Shop editors use 12px gaps and product sections 16px gaps without compounded margins. A single remaining product hides set framing and product reorder/remove controls while retaining its data and Add another product.

Price range entry uses one decimal-keypad text field with an adjacent outlined Range button. Preserve focus, raw unfinished draft input and late-import edit protection. Hint and inline validation remain associated with the input. See DESIGN.md Price range entry for the shared visual treatment.

Price sits beside shop entry outside More details. Show the selected shop amount and source in automatic mode; offer Set a custom price or range. Without priced shops, show manual entry immediately. Use shop prices explicitly restores automatic mode. Preserve custom values when adding links and receiving late imports. Each product retains its own price source.

Private idea list organization is available without spending tracking. Plan for a wish list, optional selects one list per recipient, preselected when starting from that list. Tracking controls joint-share inputs and financial review only. Saving while tracking is off leaves existing financial records unchanged.

Standalone list forms put a searchable bundled Lucide picker under List name. Default/reset retains ListChecks; events retain their calendar. Six-column desktop and four-column mobile grids use 44px targets, selected-state checks, arrow navigation, and Escape/focus restoration. First sharing/access and actual gifting-mode changes use a labeled privacy review with semibold facts and compact guidance. Routine icon/name edits save directly. Stale giver submissions retain entries and require explicit review of the current mode.

## Gift history and wish reuse refinement

Giving distinguishes Quantity given from Still in hand, preserves direct delivery, and reviews the exact published name and eligible givers/recipients. Off-list sharing begins unchecked. Copy/move reviews destination privacy and duplicates; inline list creation stays in the same transaction. Fixed dialog controls and existing field styling remain the visual authority.

Gifting mode stays editable after sharing until the first reservation, purchase or reported purchase; reveal scheduling keeps its separate lock. App-admin overrides use a separate reviewed dialog with reason, explicit recipient/schedule confirmations, and a generic notice for everyone with access. Keep target identity and explanation together with normal text leading and no extra gap. Keep the action at the end of collection menus and the primary/Cancel footer on one row. Stale gift actions retain entries and require explicit acknowledgement of the current mode.

## Money and gift-card entry

The Gift type select offers Item, Gift card and Money before the name. Gift cards add required Store or service and an optional Where to buy URL. Monetary wishes add Goal amount, USD, optional with Leave blank to welcome any amount; ideas omit that goal field. Existing gifts disable type changes and keep the merchant read-only. Reuse the existing field spacing, paper inputs, 44px controls and fixed dialog actions. Monetary choices replace ordinary shop-price entry rather than adding a second price field. The planning and recipient-sharing review lives in the MonetaryGifts surface brief.
