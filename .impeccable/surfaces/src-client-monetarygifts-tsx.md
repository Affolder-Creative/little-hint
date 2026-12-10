---
version: 1
slug: "src-client-monetarygifts-tsx"
primary_target: "src/client/MonetaryGifts.tsx"
related_targets: ["src/client/monetary-gifts.css", "src/client/forms.tsx", "src/client/Buying.tsx", "src/client/Giving.tsx"]
---
# Money and gift cards

Mode: Operate. Extend Little Hint's existing wish, idea, detail, Buying and recipient-history flows. The accepted interactive direction lives in the Gift cards and money plan; it is a flow reference, not a replacement visual identity.

## Direction contract

THESIS: Help people coordinate money and gift cards with a clear distinction between intentions and gifts already given. Keep actions alongside existing wishes and ideas.

OWN-WORLD: Use existing warm paper surfaces, system sans, muted metadata, accent primary buttons, outlined secondary buttons and fixed dialog controls. No new navigation or decorative card system.

STORY: Choose Money or Gift card in the editor; welcome any amount or set a wish goal; plan in the detail; manage in Buying; review exactly what recipients see after giving.

FIRST VIEWPORT: The gift title and audience lead. Given and Planned amounts sit together, followed by a capped two-part progress meter for goals, remaining amount and the planning action. Phone layouts wrap actions without shrinking targets. The dialog retains one scrolling body and a fixed Save action.

FORM: Existing app extension, using its gift-detail and form composition. Code-led accepted flow. Seed not applicable: the user selected an extension of the incumbent system; no new visual direction was rolled.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

Interaction: Giving moves value from Planned to Given. Optional card Bought status is separate. Soft-goal warnings require acknowledgement only for an increased plan. Recipient sharing names the reviewed title, recipients, giver and Given amount; costs remain governed by Spending. Meter semantics always have text equivalents; no animation is needed.

## Implemented evidence

The detail and dialog share MonetaryTotals. Its wrapping Given/Planned row uses bold 1.5rem tabular amounts, 0.875rem muted labels and a 4px label gap. Related totals use 8px gaps; columns use the existing responsive section gap. Goal progress has an 8px track with 4px corners, solid accent Given and diagonal control-border/soft Planned stripes. The two segments cap at the track width. Text supplies remaining-to-plan, Fully planned or Goal met; the meter is decorative to screen readers. Hidden progress omits amounts and the meter; hidden Planned omits that column. Any amount welcome has no track.

The detail section spans the content width with ordinary dividers and 16px block padding. Existing plan buttons are outlined, the first Plan a gift action is primary, and Plan another gift is a text action. The 8px action gap wraps at narrow widths. Buying uses ordinary reservation rows with names, recipient context, Planned/Given amounts, Card bought when selected and Manage gift. Deleted source history retains its title without a link and explanatory copy.

Plan forms reuse numeric USD fields, the existing correction disclosure, native checkboxes and fixed Save gift plan footer. Giving now previews the reduced Planned balance. Off-list sharing starts unchecked; enabling it reveals Gift name for recipients and a soft notice with the exact recipients, guardians, giver and Given value. Costs remain separate from gift value. List privacy and exchange restrictions retain their existing text treatment. Extra giving uses a required acknowledgement only when an increased plan exceeds the goal.

Source evidence: src/client/MonetaryGifts.tsx, src/client/monetary-gifts.css, src/client/forms.tsx, src/client/Buying.tsx and the shared controls in src/client/style.css. Render evidence: .impeccable/review/desktop.jpg, mobile.jpg, mobile-form.jpg, user-620.jpg, dark.jpg and card-sharing.jpg. The mobile form, dark detail and off-list card-sharing renders were inspected during this document refresh. They retain the incumbent palette, typography and dialog layout. This pass records the implementation; the finish verdict remains with the parent review.
