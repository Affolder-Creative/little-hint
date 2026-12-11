---
name: Little Hint
description: Gift ideas, shared thoughtfully.
colors:
  bg: "#fff8f0"
  paper: "#fffdf9"
  admin-panel: "#faeee5"
  text: "#2b201d"
  muted: "#746057"
  border: "#e6d9cf"
  control-border: "#93796c"
  accent: "#aa4d37"
  on-accent: "#fff8f0"
  soft: "#f4e4da"
  green: "#486348"
  error: "#9f3327"
  dark-bg: "#2b201d"
  dark-paper: "#342722"
  dark-admin-panel: "#342722"
  dark-text: "#fff8f0"
  dark-muted: "#cbb6aa"
  dark-border: "#59453b"
  dark-control-border: "#a28677"
  dark-accent: "#f1bead"
  dark-on-accent: "#2b201d"
  dark-soft: "#49332b"
  dark-green: "#bdd0aa"
  dark-error: "#ffb1a2"
  gift-placeholder: "#efe7dc"
  gift-placeholder-ink: "#8b7164"
  gift-placeholder-peach: "#f0e2d7"
  gift-placeholder-sage: "#e8eadd"
  gift-placeholder-sage-ink: "#677358"
  gift-placeholder-rose: "#eee3e0"
  gift-placeholder-rose-ink: "#906b68"
  available: "#e9eddf"
  avatar-peach: "#ead5c7"
  avatar-peach-ink: "#754e3e"
  avatar-sage: "#dfe5d4"
  avatar-sage-ink: "#536149"
  avatar-sand: "#eee0d4"
  avatar-sand-ink: "#805841"
  avatar-plum: "#e5dbe6"
  avatar-plum-ink: "#6e526f"
  dark-gift-placeholder: "#43372e"
  dark-gift-placeholder-ink: "#ceb9a6"
  dark-gift-placeholder-peach: "#50372e"
  dark-gift-placeholder-sage: "#373d30"
  dark-gift-placeholder-rose: "#44333c"
  dark-available: "#36412f"
  dark-available-ink: "#cfddbe"
  dialog-shadow: "rgba(34, 20, 13, 0.25)"
  dialog-backdrop: "rgba(35, 25, 20, 0.45)"
  toast-shadow: "rgba(0, 0, 0, 0.16)"
  selection: "rgba(170, 77, 55, 0.2)"
  dark-selection: "rgba(241, 190, 173, 0.3)"
  scrollbar: "#d3c1b5"
  dark-scrollbar: "#6b5348"
typography:
  headline:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: 'clamp(28px, 3vw, 36px)'
    fontWeight: 500
    lineHeight: 1.15
    letterSpacing: '-0.035em'
  section:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: '22px'
    fontWeight: 550
    lineHeight: 1.3
    letterSpacing: '-0.02em'
  title:
    fontSize: '17px'
    fontWeight: 600
    lineHeight: 1.35
  gift-title:
    fontSize: '16px'
    fontWeight: 550
    lineHeight: 1.4
  gift-price:
    fontSize: '18px'
    fontWeight: 600
  gift-price-phone:
    fontSize: '16px'
    fontWeight: 600
  monetary-amount:
    fontSize: '1.5rem'
    fontWeight: 700
  body:
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    lineHeight: 1.6
  label:
    fontSize: '13px'
    fontWeight: 550
  button:
    fontSize: '14px'
    fontWeight: 600
    lineHeight: 1.25
  filter-label:
    fontSize: '14px'
    fontWeight: 550
  supporting:
    fontSize: '14px'
    lineHeight: 1.5
  search-placeholder:
    fontSize: '13px'
  caption:
    fontSize: "12px"
  compact-label:
    fontSize: "11px"
  avatar-initial:
    fontSize: "15px"
  avatar-small-initial:
    fontSize: "10px"
  avatar-phone-initial:
    fontSize: "8px"
  row-title:
    fontSize: "18px"
  event-context:
    fontSize: '18px'
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: 'normal'
  event-description:
    fontSize: '16px'
    fontWeight: 400
    lineHeight: 1.6
  list-title:
    fontSize: "19px"
  panel-title:
    fontSize: "20px"
  section-phone:
    fontSize: "21px"
  empty-title:
    fontSize: "25px"
  empty-title-phone:
    fontSize: "23px"
  detail-title:
    fontSize: "34px"
  detail-title-phone:
    fontSize: "29px"
  page-title-tablet:
    fontSize: "32px"
  page-title-phone:
    fontSize: "30px"
  login-display:
    fontSize: "clamp(36px, 4.5vw, 56px)"
  login-display-tablet:
    fontSize: "40px"
  login-title:
    fontSize: "26px"
  login-code:
    fontSize: "24px"
rounded:
  badge: '4px'
  privacy-highlight: '6px'
  control: '8px'
  panel: '12px'
  image: '14px'
  dialog: '16px'
  avatar: '50%'
  toast: "10px"
  install-icon: "11px"
spacing:
  metadata: "4px"
  section-wide: "32px"
  compact: '8px'
  small: '12px'
  medium: '16px'
  large: '20px'
  section: '24px'
  wide: '28px'
components:
  button-primary:
    backgroundColor: '{colors.accent}'
    textColor: '{colors.on-accent}'
    typography: '{typography.button}'
    rounded: '{rounded.control}'
    padding: '12px 18px'
  button-secondary:
    backgroundColor: '{colors.paper}'
    textColor: '{colors.text}'
    typography: '{typography.button}'
    rounded: '{rounded.control}'
    padding: '12px 18px'
  button-text:
    textColor: '{colors.accent}'
    padding: '8px 0'
  button-icon:
    rounded: '{rounded.control}'
    padding: '10px'
  field:
    backgroundColor: '{colors.paper}'
    textColor: '{colors.text}'
    rounded: '{rounded.control}'
    padding: '11px 12px'
  nav-active:
    backgroundColor: '{colors.soft}'
    textColor: '{colors.text}'
    rounded: '{rounded.control}'
    padding: '13px 15px'
  nav-mobile:
    backgroundColor: '{colors.paper}'
    textColor: '{colors.muted}'
  status:
    backgroundColor: '{colors.soft}'
    textColor: '{colors.muted}'
    rounded: '{rounded.badge}'
    padding: '4px 6px'
  gift-card:
    textColor: '{colors.text}'
    rounded: '{rounded.panel}'
    padding: '12px'
  gift-card-phone:
    padding: '10px'
  gift-card-large-photos:
    textColor: '{colors.text}'
  gift-card-privacy-label:
    textColor: '{colors.muted}'
    rounded: '{rounded.privacy-highlight}'
    padding: '3px 4px'
  privacy:
    textColor: '{colors.muted}'
    padding: '6px 8px'
  admin-panel:
    backgroundColor: '{colors.admin-panel}'
    textColor: '{colors.text}'
    rounded: '{rounded.panel}'
    padding: '20px'
  admin-panel-phone:
    padding: '16px'
  photo-frame:
    backgroundColor: '{colors.paper}'
    rounded: "{rounded.image}"
    padding: '10px'
  info-help:
    backgroundColor: '{colors.paper}'
    textColor: '{colors.muted}'
    rounded: '{rounded.panel}'
    padding: "12px"
    width: "20rem"
  toast:
    backgroundColor: "{colors.text}"
    textColor: "{colors.bg}"
    rounded: "{rounded.toast}"
    padding: "14px 20px"
  monetary-meter:
    backgroundColor: '{colors.soft}'
    rounded: '{rounded.badge}'
    height: '8px'
  monetary-meter-given:
    backgroundColor: '{colors.accent}'
---

# Design System: Little Hint

## Overview

**Creative North Star: "A little thought. A lovely surprise."**

Little Hint is a calm place to coordinate gifts for people you know. Recipient names, gift details, prices, and availability lead. Warm paper backgrounds, quiet dividers, and open rows give those details room.

The approved heart-tag artwork carries the brand. Its outlined Fraunces lettering remains an image asset; the interface uses the established system sans stack. Light and dark themes share the same hierarchy and shapes.

**Key Characteristics:**

- Approved heart-tag artwork and outlined lettering.
- Ivory and umber neutrals with sienna actions and blush selection fills.
- Compact bordered cards and unboxed Large photos, selected independently for each screen size.
- Desktop sidebar and mobile bottom navigation.

## Colors

The palette uses warm neutrals for reading and sienna for actions. The frontmatter records the theme custom properties and component literals in `src/client/style.css` and `src/client/gift-context.css`; `dark-` entries are the matching overrides under the dark theme selector. Component color purposes in the sidecar identify their selectors. Placeholder and avatar colors stay local to those components; shadow and backdrop colors stay local to their effects.

### Primary

Sienna `accent` identifies primary actions, text actions, selected tabs, and keyboard focus. `on-accent` provides their text color. Dark mode replaces this pair with light blush on umber.

### Secondary

Blush `soft` supports active navigation, notices, invitations, and installation guidance. `green` and `error` are semantic feedback colors, with readable dark-theme counterparts. Availability badges use their own muted green fill and text, recorded as `available`, `dark-available`, and `dark-available-ink`. The light badge text uses `green`.

### Neutral

Ivory `bg` is the page background; `paper` is the slightly lighter sidebar, input, and dialog background. Umber `text` carries the reading hierarchy. `muted` handles supporting copy and `border` separates rows and controls. Dark mode uses umber backgrounds, ivory text, and lighter muted text.

Editable fields use `control-border`, a stronger warm neutral with at least 3:1 contrast against paper, page, and soft backgrounds in both themes. Decorative dividers retain `border`. Outlined secondary buttons and labeled action-menu triggers share `control-border`, so every control boundary meets 3:1; weight, fill and placement, not a fainter outline, keep them quieter than primary actions. Hovering a field strengthens its border to `muted`.

Browser-drawn surfaces use the palette: text selection uses `selection`, the document scrollbar thumb uses `scrollbar`, and input carets use the accent. Each has a dark counterpart.

**The semantic color rule.** Use the theme variables for interface text, controls, and backgrounds so light and dark modes preserve their roles.

## Typography

Component and responsive type roles record existing CSS sizes. Their selector scopes live in `extensions.typographyMeta` in the sidecar. These are local exceptions, not interchangeable steps for new body copy. In particular, the 8px avatar initials accompany a readable recipient name.

The approved logo has outlined Fraunces artwork. It does not require loading a web font. All interface text uses the system sans stack in the frontmatter, including page headings; this is the user-approved identity.

Page headings use a responsive size with restrained weight and tight tracking. Section headings step down to 22px; ordinary component titles use 17px, and gift titles use 16px. Paragraphs use a 1.6 line height. Common form labels use 13px and medium weight. Sort & filter labels use the filter-label role; checkbox labels and action-menu entries use the button size. Search placeholders use their own smaller role while touch input text remains at least 16px. No separate mono family is established.

At 900px and below, page headings are 32px; at 650px and below, they are 30px. Gift titles become 15px and then 14px at the same breakpoints. Supporting description widths are capped at 65ch on desktop and 40ch on narrow screens. Login-specific display sizes are local composition choices, not a general type role.

Known card prices and ranges use the gift-price role with tabular figures, stepping down to gift-price-phone at 650px and below. Detail amounts also use weight 600. Missing prices and estimated set-total captions keep their supporting text size.

**The artwork rule.** Use the supplied logo and symbol assets. Do not recreate their lettering with live text.

## Layout

The desktop shell has a fixed 242px sidebar and matching main offset. Content is centered within a 1400px maximum width, with 44px horizontal padding. At 1200px and below, the sidebar narrows to 210px and content padding to 28px. At 900px and below, the sidebar gives way to an opaque sticky top logo bar and fixed bottom navigation. The header adds the top safe-area inset to its 78px content height, or 76px at phone widths, and respects landscape side insets. The navigation includes bottom and side safe-area padding. Content padding becomes 24px, then 20px at 650px and below.

The shell reserves the measured navigation height plus 16px below the footer. A border-box ResizeObserver keeps this clearance accurate when safe areas, viewport width, or text size change. Toasts sit 16px above navigation; update notices sit directly above it. Document scroll padding keeps focused content clear of the sticky header and bottom navigation. Desktop navigation needs no bottom reservation.

New route and settings-section navigation starts at the top, including taps on the fixed mobile navigation. Back and Forward restore the position saved for that history entry. Note and exchange links scroll to and focus their targets. Restoration waits for delayed content, including busy draft and item collections even when the page is already tall enough, for up to ten seconds, then stops; pointer, touch, wheel or scroll-key input cancels a pending restoration. Positions are scoped to the signed-in account and browser tab, retained for at most 100 entries, and cleared with personal device data. Reloads restore the saved entry after content becomes available.

Buying opens on Needs buying, including partially purchased reservations. Purchased contains gifts with any purchased quantity, including partial purchases and standalone purchases entered in Spending. Partial purchases also remain in Needs buying; All counts each gift once. Status controls show gift counts and wrap on narrow screens. Contributions and cancelled history remain outside these filters. When an update removes a row from the current view, keyboard focus returns to the selected purchase status control, or main content if no active reservations remain. Arrival updates that remove a row focus the selected arrival filter; empty-state navigation between purchase tabs focuses the destination tab.

Home, People, My lists, Buying, and Exchanges are the persistent navigation destinations. Settings and private groups remain together. The first home view pairs the logo and clear navigation with welcome copy and gift browsing controls. Optional gift-preference prompts sit directly below the Home greeting, ahead of installation prompts, invitations, and gift browsing or the first-list action. Keep the existing warm card and wrap its actions without overflow on narrow screens. List detail titles occupy a full row; Add item leads the action row, with settings, following, archive, and Trash grouped in the list action menu for managers. Empty collections omit sorting and filtering; archived-only and filtered collections retain the controls needed to recover their items. Page headers place the primary action first: My lists pairs Create a list with outlined Capture a product and People to thank, and person pages lead with Add gift idea before Follow and discovery actions. Person pages keep alphabetically sorted list links with existing calendar or checklist tiles and source-list captions. Self profiles omit the person-follow action. Empty preference summaries occupy no space; owners and guardians reach preferences through Edit profile or the visible Gift preferences shortcut.

Saved-gift browsing uses independently configured layouts at the 650px viewport breakpoint, switching immediately on resize. Smaller screens at 650px and below default to Large photos; larger screens default to Compact cards. Either screen range can use either layout. Compact cards have a border and place a square image on the left and its details on the right. Collection content at least 880px wide uses two columns; narrower content uses one, independent of the sidebar or viewport width. The grid gap is 16px. Card padding and internal gaps are 12px, reduced to 10px at 650px and below. The image column is 26%, bounded between 72px and 104px, then 25% with a 64px minimum on phones. The compact recipient line leaves 8px before the title at every width. Compact titles wrap without a line clamp. Above 650px with a fine pointer and hover, the title leaves 4px before source/privacy context, and context leaves 6px before following content. Touch-oriented desktop/tablet layouts keep 8px for both gaps. At 650px and below, the title and context have no bottom margin, keeping the full-height inline privacy row close to the price. Compact price and availability follow the details with no automatic top margin or extra top padding.

Large photos retains the open, image-above-details composition with three columns, then two at 650px and below. Shared image and content tracks align mixed photo and no-photo rows. Above 650px, price and availability remain anchored at the bottom. At 650px and below, titles and context have no bottom margin, context fills the content width, and price metadata follows content with no automatic top margin or top padding. Privacy retains its full 44px target without overlapping adjacent content. Prices need not align across neighboring phone cards. Desktop gaps are 28px vertically and 22px horizontally; narrow-screen gaps are 28px and 15px. Both saved-gift layouts preserve the same source, privacy help, priorities and availability. People use a compact single-column alphabetical directory at every width. Gift details use two columns before stacking on narrow screens. Recurring gaps and padding use the spacing steps in frontmatter, alongside local layout measurements.

Search stays visible beside a labeled Sort & filter button. Search takes the remaining row width while Sort & filter stays content-sized with 14px inline padding and a 6px gap; below 360px the button wraps under search at full 44px height. People helper text in the filter dialog uses 13px muted regular supporting type, never an inherited label weight. Gift searches use Search items or Search gift ideas, with a smaller placeholder and an accessible description of name, person, and tag matching. Sorting, people, tags, visibility, availability, group, and exchange-status choices use a focused dialog and apply immediately. People uses a searchable multiselect combobox with up to twenty matching options and removable selected-person chips in mixed-recipient item views, omitted on person pages and single-recipient collections. Home also offers All items, Wishes, and Gift ideas as an Item type filter. No selection means everyone; selecting several people matches any of them, including joint gifts. Choices come from authorized items before filtering. Active choices remain summarized beside results, with People counted as one filter. Clear filters preserves search and saved sorting. Per-entry filter state survives Back, Forward, and reload. Fresh active-grid visits enable Available to give. Search temporarily includes taken-care-of gifts, and clearing it restores the availability choice. Archived views include all items. Hidden availability never removes an item from a surprise recipient’s view. Profile avatars keep their fixed size while adjacent settings copy can grow.

Page titles sit 8px above their descriptions. Headers leave 24px before content on desktop and 20px on mobile; filters leave 20px before gift grids. Wish-list guidance leaves 16px below the header actions. Section breaks use 32px on desktop and 24px on mobile. Security and administration subheadings have explicit space above them, and gift quantity controls leave 16px before the reservation action. Mobile gift recipients use 12px text; tags, status labels, and navigation labels use at least 11px.

Paragraph spacing follows content roles across app pages and dialogs. Dense title-and-metadata pairs use the metadata step; headings and closely related explanations use compact spacing. Ordinary prose uses the small step, and content before controls uses medium spacing. The corresponding CSS properties are --space-metadata, --space-related, --space-prose, --space-controls, and --space-section. Form groups use the controls step; adjacent explanations use the related step. Explicit text stacks reset child margins and own the gap. Final paragraphs have no trailing space where the container owns separation. Hero copy and card-specific rows retain their established composition.

Gift details use the prose step between content groups. Recipient, title, source/privacy and attribution form a compact identity group; price and tracking form another. Both groups use 4px internal gaps and reset child margins. Availability and quantity follow, then shopping links. Reservation fields share the 32rem measure. Gift plans end without a bottom rule so the following section's divider is the only separator. Phones place the photo 16px above the details, and the back link leaves 8px below its touch target. Reservation, Gift plans, and Private notes use matching section headings without decorative icons, reduced to the section-phone role on phones. Headings sit 8px above prose and 12px above row lists; the first Gift plans row drops its top padding to 4px so the gaps do not compound. Reservation avatars center on the buyer-name line, not the whole row. Quantity wanted and source facts use the same 13px metadata role as the price check. Gift details show price and tracking controls before availability. Reservation controls, Gift plans and Private notes start at the same full-width left edge beneath the image and gift information. When an exchange or privacy-review context is relevant and gifts remain available, Buying for sits with reservation controls, below the explanation and above quantity. Its helper states that the selection also determines private-note readers and is associated with the select through the Field hint; note guidance names Buying for explicitly. On fully reserved gifts the selector sits inside Private notes, beside the action it still enables, without a second instruction repeating its hint. The unavailable reservation heading reads Reservation status; its status sentence precedes supporting reveal-policy copy. Its field is bounded to 32rem and explains the exchange-versus-separate-gift choice. Archived and recipient views retain context access beside the gift actions. Reservation explanations and private-note guidance use the supporting role, capped at 65ch. Keep their heading-to-copy and paragraph gaps compact; do not compound the privacy-note margin with the section heading margin.

Visibility offers All visibility, Only me, and Shared with others. The selected
choice appears in the result summary and counts as one filter. Wishes inherit
list access; gift ideas use their saved visibility. Filtering precedes pagination.

Reservation gift-summary guidance uses one short status sentence beside the shared
InfoHelp trigger. Dates use written months; the popover explains end-of-day timezone
timing, included buyers and contributors, exchange exceptions, and private amounts
and notes. Create event actions use the existing outline calendar-plus icon.

### Archived item guidance

Archived item tabs show a persistent soft notice directly below the tabs and above search. The notice explains that items are kept for reference and includes an underlined Active items action that selects and focuses that tab. Reuse the existing notice typography, padding and theme colors; text wraps naturally on phones. The inline Active items action inherits paragraph typography and has no layout padding or minimum height; its positioned 44px hit area does not stretch the line. Keep the notice visible through filtered-empty results and hide it in active views.

### Combined wish-list browsing

Regular and group-event wish lists combine wishes with the viewer’s explicitly assigned gift ideas in one paginated collection. Eligible shoppers see Wishes & gift ideas with Add gift idea beside it and a quieter link to all ideas for each recipient. All, Wishes and Gift ideas are persistent unboxed text filters with 44px targets, 20px horizontal gaps, and a 2px accent underline on the active choice. Filters wrap and sit before search, below active/archive controls. New visits select All. Search says Search wishes and ideas, shortened to Search gifts on phones while retaining its full accessible label. Wish-only views retain Search items. Default ordering preserves wish-list order, then shows newest ideas; explicit sorts apply across the collection. Reordering changes only wishes.

### Collection pagination

Item grids and active gift plans show 24 entries per page. A quiet result count and Previous/Next controls sit above and below the collection. The count uses 14px text; controls reuse secondary buttons and their 44px minimum touch targets. Controls wrap on narrow screens, with the button group spanning the available width. A single page retains its result count without navigation buttons. With no results, the empty state carries the message; the 0 results count remains only as a screen-reader status. Buying's empty views use the section spacing (32px, 24px on phones) above and below the empty state, so the recovery action and the Cancelled reservations disclosure follow without a large void.

The count uses muted tabular figures. A single page shows its count once, above the collection; the lower navigation appears only when Previous/Next are needed.

Search and filter controls stay mounted while results refresh. Changing a filter starts on page one. Explicit page navigation focuses the results region and brings it below the sticky header; background updates preserve focus and position. Back, Forward, and reload retain the page and existing browse choices. Loading and failed reads remain distinct from empty results, with a Retry action for failures.

### Gift arrival checklist

Purchased offers quiet All purchased, Awaiting arrival, In hand and Given text filters with gift counts. Use unboxed 14px controls with 44px targets, 20px horizontal gaps and 16px separation before the toolbar. The selected filter uses semibold accent text and one continuous underline spanning its label and count; inactive filters use muted regular text. Keep filters on one horizontally scrolling row on narrow phones. Small edge chevrons occupy 44px controls and appear only where more content remains. Swipe and keyboard focus reveal offscreen filters. Inset focus outlines stay visible within the scrolling viewport. Omit controls when all filters fit. Keep the All purchased label. Gift rows retain their purchase badge and show a supporting arrival label beneath it. Mark as in hand completes a single remaining unit awaiting arrival. Record arrival opens the quantity dialog for multiple remaining units. Completed rows show In hand with Edit arrival inside More actions. Missing arrival values count as zero in hand and appear in Awaiting arrival. Only the buyer sees these controls. Empty arrival filters name their state and offer All purchased. Standalone purchase rows use the same anatomy and open their spending editor from More actions, without reservation actions. No new palette, type scale or elevation is introduced.

### Buying sort control

Buying places a quiet native select beside the result count. Its width follows the selected label, keeping the chevron 24px from the text edge, in both browsing and selection modes. Use 14px type on desktop and the existing 13px phone toolbar type. Its label for assistive technology is Sort gift plans. Retain a 44px target and wrap without clipping on phones. Choices are Most recent, Oldest, Alphabetical A–Z/Z–A, and Price low to high/high to low. The selected account preference applies across status tabs; errors stay beside the toolbar. Keep the count and sort directly across from one another in a two-column row, including at 320px. Allow the count to wrap within its column. Page buttons occupy their own full-width row below.

### Retained gift plans

Buying links product names to the same detail page as their photos. Unfinished reservations with a product URL lead with Visit shop and the external-link icon. Their purchase controls move to the top of More actions, retaining quantity-aware Update purchase for multiple gifts. Purchased gifts awaiting arrival lead with Mark as in hand or Record arrival and put Update purchase and Visit shop in the menu. Completed arrivals keep Edit arrival in the menu. In Purchased, partially purchased gifts also lead with arrival controls. Reservations without a URL retain their purchase controls. Shop links open a new tab without changing purchase status; titles and photos still open gift details. Only me and its info icon form one 44px help button with a 6px gap. Either opens the existing privacy explanation in the shared native popover. Secondary action menus use consistent outline icons and place destructive cancellation last, separated by a divider. Buying keeps wish availability separate from purchase status. Private detail sections use open rows, existing text actions and a 65ch prose measure. Review controls have the standard prose spacing before payment information. Return rows distinguish money sent from confirmed receipt in text; they reuse existing forms, action menus, and light/dark tokens.

### Spending views

Buying contains the optional spending view. Personal and partner views use the established tabs. Person and occasion selectors lead; less frequent wishlist and period filters sit in More filters. Recorded spending, Still planning, and Total use three equal columns with tabular figures. At 650px and below Total spans a second row. Total uses the theme accent for its label and amount, while Estimated remains muted. It adds recorded amounts and outstanding estimates, carries Estimated, and identifies missing amounts; unknown-only results never show a confirmed zero. The budget follows under its own divider. Budgets appear only after creation and distinguish the balance after purchases from the balance after planned gifts. The progress meter uses the existing accent and soft colors, with text carrying every amount.

Purchase history uses open rows and quiet dividers. Amounts sit beside gift details on desktop and above a grouped action row on phones. Sharing labels sit beside gift details and in purchase forms before saving. Joint-edit history expands inside the row. Spending settings reuse existing fields, checkboxes, sections, and buttons. No new palette, font, shadow, or navigation destination is introduced.

### People directory

People uses a single alphabetical column with 40px avatars, 17px names, existing relationship subtitles and 12px vertical row padding. Below ten people, show flat rows and a compact non-sticky count. At ten people, add sticky search; at twenty, add soft letter headings and letter navigation. Thresholds count all authorized directory entries before search and are identical across devices. Search matches full names without case or accent distinctions and always shows flat results. Flat rows use level-two name headings; grouped rows use level-three names under level-two letter headings. Clearing search restores the size-appropriate layout. Falling below ten immediately ignores and clears saved search; falling below twenty dismisses an open letter dialog. Removed focused controls return focus to main content. The invitation explanation is a closed native disclosure. Search and letter controls stay below the sticky phone header while scrolling. Desktop search and the result count share a row, with horizontal alphabet buttons immediately below when enabled; letter buttons wrap when needed. Phones offer a 44px-wide tap/slide rail only when letter navigation is enabled and it fits above bottom navigation. Jump to letter provides a dialog with 44px controls whenever letter navigation is enabled. History restores applicable search, disclosure, focus and scroll. Long names wrap without shrinking the avatar or arrow.

Profile preference notes use conditional Likes and Things to avoid subheadings with existing component typography, 8px before text and 16px between blocks. Profile wish-list rows use a fixed 52px calendar/checklist tile, a flexible left-aligned text column with a 16px gap, and a trailing arrow. They retain one accessible link per row.

## Elevation & Depth

Ordinary content is flat. Paper tones and thin borders distinguish controls, navigation, and groups of information. Dialogs and transient toasts use soft shadows; the dialog also dims the page with a translucent backdrop. Exact shadow and backdrop values live in the sidecar.

**The flat content rule.** Gift cards and ordinary list rows have no shadow. Reserve elevation for dialogs and transient messages.

## Shapes

Controls have gently rounded 8px corners. Status labels and tags use small 4px corners. Repeated notice panels and compact gift-card borders use 12px corners, gift image areas use the 14px root radius, and dialogs use 16px corners. Mobile gift images use 12px corners. Avatars are circles with initials and muted color variations.

Borders are generally a single pixel in the theme border color. The gift-image container clips its contents; product images use `object-fit: contain` with internal padding. The approved heart-tag silhouette belongs to the brand artwork and empty states.

## Components

Priority uses the existing select in More details and the Set priority action. Sort & filter offers a single Priority filter after Sort by, with All priorities, Most wanted, Would love, Nice to have, and No priority. It applies to active and archived wishes and gift ideas. Selected priorities appear in the filter summary and count; Clear filters resets to All priorities. Native selects retain the shared 16px text and control spacing.

### Buttons

Primary buttons use the accent pair, medium-bold 14px text, and 12px by 18px padding. Secondary buttons use paper, text, and a border. Both have 44px minimum hit dimensions and allow long labels to wrap within the available width. Text actions, back links, exchange assignment links, and update actions also retain at least 44px hit dimensions. Primary buttons dim slightly on hover; secondary buttons fill with `soft` on hover, matching icon buttons and labeled action-menu triggers. Text buttons use accent text without an underline on hover; install-panel text actions use the main text color. Icon buttons use a soft fill on hover.

Keyboard focus is a 3px accent outline with a 3px offset. Disabled buttons reduce opacity and use the unavailable cursor. Small button variants keep the 44px minimum height. Compact mobile header and update controls retain the same 44px minimum hit dimensions.

### Chips

Availability labels use text as well as color. Available gifts use a muted green fill; taken-care-of gifts use the soft theme fill; an owner's list membership uses a quiet text treatment. Tags use an outline and compact corners. These are informative labels, not decorative counters.

### Cards / Containers

Administration offers Smaller screens and Larger screens native selects under Gift card layout. Both offer Compact cards and Large photos; defaults are Large photos at 650px and below and Compact cards above 650px. The fields sit side by side above 650px and stack at full width below it. One Save card layout and Discard changes action handles both choices together, separately from other preferences. The layout settings do not change gift audiences.

Compact cards have a thin theme border, panel-radius corners and no shadow. Large photos cards remain unboxed and have no shadow. Each card pairs its contained image or fallback with the explicit Wish or Gift idea type, recipient, title, source and privacy context, optional priority, price, and availability. A stretched title link opens gift details; source-list links, privacy help and editor actions remain separate interactive targets. The title underlines on hover. Editors' card menus retain round 44px paper buttons with a control-border outline. Compact details reserve space beside the title and recipient for the menu. Missing-photo compact cards with actions add 10px above the placeholder contents.

Recipient names move to the next line whole rather than splitting first and last names; a name wider than the column wraps inside itself. Real photos use paper backgrounds with 10px internal padding; only missing-photo placeholders use tag-based warm variations. Grid cards omit tags. Compact images are square and titles wrap fully. Large-photo images use a 1.13 aspect ratio on desktop and become square on phones, where titles clamp to two lines. Missing or failed photos retain the layout's image proportions and a centered proportional icon. Compact cards hide the visual No photo yet label and retain the photo's accessible name; Large photos keeps the in-flow label. Compact cards use an automatic grid row and height so inherited shared tracks cannot clip enlarged text. Media in Large photos stretches to its shared track when enlarged placeholder content needs extra height. Replacing a failed image URL restores the photo.

Price and availability follow the context and optional priority in compact cards; Large photos anchors them at the bottom of its shared content track. On phones the price takes a full row above the wrapping badge group. Wish-list items and gift ideas share optional priority badges after the source context. Gift details reuse the green Available treatment; no-photo details use a 144px desktop column and a 96px minimum height when stacked on phones. People, lists, purchases, and settings use open rows. The People directory draws dividers only between adjacent people within each letter section or flat search result. Other row collections retain their existing dividers. Invitations and installation prompts use soft rounded panels.

### Gift source and privacy

Cards and gift details share one context pattern. Wishes say On with a link to their source wish list. Privately assigned ideas say For with a link to the accessible assigned list; joint ideas name the recipient on each assignment. Unassigned ideas omit the source caption. Associations remain creator-only and appear whether spending tracking is on or off.

Recipient circles use the existing name-based color mapping. Home and other mixed-person grids, including joint-recipient wish lists, retain initials. Person pages and single-person wish lists use outline Star for wishes and Lightbulb for ideas, colored for the contextual person. Product details use the same type icons with the first displayed recipient’s color. Every treatment keeps the written type and all recipient names. Page context determines the treatment; search, filtering, pagination and changing result counts never switch it. Icons occupy 55% of the existing circle and are decorative to assistive technology.

Privacy is a muted 13px help trigger with a 15px outline icon and 6px icon-label gap. Source captions take their natural width, bounded by the card width, and privacy controls wrap beneath them before forcing source text to shrink. Long source names wrap naturally across the available width. Wrapped controls align left with no extra row gap or block margins; the full-height touch target supplies the spacing around the icon. The visible icon aligns with the source caption; its 44px phone target extends to the right instead of centering the icon. Touch controls retain 44px targets; compact desktop controls on fine-pointer devices retain 28px targets. Phone cards visually hide privacy labels while preserving accessible names; detail labels stay visible. Hover and open states highlight only the inner label. Both cards and details keep the complete audience explanation, preview-link disclosure and summary schedule inside InfoHelp, with further rules in Privacy details. No explanation is repeated below the context row. Source and private spending captions remain visible. Help opens on hover, tap, click or keyboard activation and returns focus when dismissed.

Buying treats missing historical in-hand quantities as zero. Purchased units not marked in hand or given appear under Awaiting arrival, with no unknown-status notice. A single remaining unit offers Mark as in hand; multiple units retain the quantity form. Fully arrived remaining units expose Edit arrival through More actions.

### Item photo galleries

Both card layouts show a quiet photo-count label over the lower-right corner of the cover only when several photos exist. The label uses paper and text colors, caption type, and badge corners. Detail galleries retain the square contained-photo frame. Previous and Next buttons flank a centered photo counter below it, with 44px targets, visible focus, and disabled endpoints. Swipe navigation preserves vertical scrolling. There is no automatic rotation or added motion. Single-photo items keep their existing layout.

At phone widths in windows no taller than 700px, item editors use 12px content padding and field gaps to keep the More details summary visible above the fixed footer. The summary uses the short prompt Price, photos & more; scrolling still exposes all expanded fields.

The editor groups its photo count, one visible Add photos control, feedback, and thumbnail rows inside More details. The native multiple-file input overlays the Add photos label invisibly, retaining keyboard focus and the native picker. A disabled input dims the label; the count follows the configured limit. Each row uses an 80px contained thumbnail with control-radius corners, followed by two fixed action rows. The first shows a borderless Make cover text action with a star or a checked Cover photo status in green. The second pairs neutral Replace and destructive Remove actions with image and trash icons. The rows have no additional gap; secondary labels align toward the top of their 44px targets. Make cover uses no added padding; both it and the passive cover status occupy a 44px line with aligned 14px labels. Rows have 16px spacing; at 400px and below thumbnails shrink to 64px so both secondary actions remain together. Use existing text actions and semantic colors in both themes. Uploading disables saving and dismissal until the batch finishes. Failed uploads retain successful photos and offer Retry failed uploads. Cover changes and removals participate in unsaved-change protection.

### Saved wish-list drafts

Item and gift-idea forms place the shared 44px checkbox row below More details and above the fixed action footer. Use Archive this item or Archive this gift idea. New entries start unchecked; draft review restores the saved selection. Archived additions name Archived items in the success confirmation without navigating away.

Saved drafts use the existing compact divided draft rows, 15px medium titles,
muted destination labels, and wrapping 44px action targets. Keep them in a
separate Saved drafts section in My lists and the destination list. Loading and
failure states retain a retry path; empty sections disappear. Unfinished product
lookups retain their own heading and creator-only explanation.

The item form places its primary Add to wish list or Save changes action before
the secondary Save draft or Publish action in both reading and keyboard order.
Enter saves edits without publishing. A full-width audience note sits above the
paired actions and states guardian access where applicable. Save draft and Publish
use the existing outlined secondary button. Actions align right on desktop and
stack at full width on phones. The fixed dialog footer remains intact. Archived destination lists disable Publish; individually archived drafts can publish directly into Archived items. Wish-list imports show automatic-save guidance and a
save/error feedback in the form content after a real edit; closing saves unfinished
lookup progress. While a lookup runs, the primary action is disabled and Save for later preserves the lookup. After completion or failure, Save draft returns. Enter details manually retires the lookup and preserves local fields.
Gift-idea imports pair the primary action with an outlined Save for later button.
Untouched draft openings have no save message or reserved feedback space.
No new color, typography, spacing, or elevation token is introduced.

### Collection actions

List and event management menus have visible List actions and Event actions labels. List rows and event rows share one anatomy: a 52px tile top-aligned with the title, a 16px gap (68px text inset), and privacy below the text. Above 1100px, managed list rows place List actions beside the row, vertically centered like event rows; the labeled actions replace the bare trailing arrow, and the tile and title remain the link, with the title underlining on hover. At 1100px and below, list and event actions wrap beneath the privacy badge at the same 68px inset. Both rows use 20px vertical padding. The list-row grid has a single definition in the browsing stylesheet. Phone list actions use 12px separation from the heading metadata and 8px between controls. At 390px and wider, a list's Add item and labeled List actions stay grouped at the start of its action row. Below 390px, List actions uses a 44px icon-only corner menu with its accessible name retained and 56px reserved beside the heading. This avoids an extra action row so the first gift title remains above the bottom navigation.
Event metadata and privacy form one heading group. On wide screens, Your wish list and Event actions sit beside that group, centered vertically. Only the signed-in recipient’s list is directly visible. Other editable participant lists, including managed profiles, appear alphabetically in a searchable Other wish lists picker opened from Event actions; omit the action when empty and preserve archived labels. The event title and calendar open the overview. Event actions places a single Other wish lists action before a separator, then groups View event and permitted management actions together. Each item uses an outline icon; the trigger retains the ellipsis. At 1100px and below, actions wrap immediately beneath the heading at the 68px text inset on tablets and phones. Event rows use 20px vertical padding and 14px action labels. Outlined participant-list links use `control-border`. List and event detail privacy uses one button combining the existing badge and an information icon. Collection-row badges remain passive. Menu rows are borderless and retain visible keyboard focus.

Event wish lists stay nested beside their event. When the selected Active or Archived view contains an editable event list, the lower collection is labeled Other wish lists. Its empty state is a short sentence pointing to the event lists above. Without editable event lists, retain Your lists and the existing first-list empty state. Lists from unavailable events remain accessible in the lower collection.

Private product-import drafts use compact divided rows beside their destination list and in My lists. Titles use 15px medium text and open the external product link in a new tab, with an inline external-link icon and underline on hover. Status text names Finding details, Ready to review, or Needs details. Working dots cycle through zero, one, two, and three visible dots at 500ms intervals within a fixed-width slot and remain static for reduced motion. Ready status uses a green check and a soft-filled Review and add action; Needs details uses an accent help icon and Add details, with Try again available for failed lookups. A slow lookup offers Save draft and continue after 15 seconds; fields stay editable. Closing saves the latest edits before dismissing. Drafts remain owner-only until Review and add completes.

### Personal archive privacy

Profile & appearance includes an Archive privacy section after Appearance. Use the
existing labeled checkbox and explicit Save/Discard form. Separate the section
from Appearance by 32px and keep the checkbox row compact, with 4px below the
heading and 8px before the actions. Keep the
personal checkbox editable when an administrator requires hiding; a notice above
the form distinguishes the enforced policy from the user's saved choice. Preserve
drafts through refreshes and navigation, display save errors inline, and retain
keyboard focus and wrapping labels on narrow screens. Put the explanatory
paragraphs in the shared info popover inline immediately after the word users. Keep the help trigger outside the checkbox label so opening help does not toggle the setting. Retain 44px targets and the shared text stack. Administrator copy says
Require archive privacy for everyone and explains that personal hiding still
applies when the requirement is off. Reuse existing tokens and spacing.

### Administrator preferences

Application preferences use flat sections inside the existing App settings panel.
Separate sections with the shared divider and 24px spacing. Archive privacy uses
the same labeled checkbox, muted explanation, and explicit Save/Discard controls
as neighboring preferences. Keep helper copy associated with its checkbox.
Hosting-managed preferences show a disabled checkbox and the existing muted lock
explanation, without a save action. Preserve keyboard focus, wrapping labels,
and 44px targets across mobile and desktop in both themes.

### Wish-list icons and sharing review

Keep list identity in the existing flat rows. Standalone list tiles accept a bundled Lucide icon with the same stroke, terracotta color and soft square as the default checklist. Event rows keep their calendar. Create/Edit list places a List icon control beneath the name. Its curated catalog contains 180 icons with search vocabulary for work, everyday interests and hobbies. Its inline picker uses labeled search, a default-reset action and a bounded grid of 44px targets: six columns, four at 650px and below. Selected icons use an accent border, soft fill and check; focus retains the shared visible ring. Arrow keys move through the grid; Enter/Space select; Escape closes the picker and returns focus to its trigger. Search and selection never open a nested dialog.

Sharing review uses a list-icon/name identity row and a definition list for Shared with, Gifting mode and Gift summary. Facts are semibold, labels muted, descriptions regular; thin dividers and 16px row spacing replace dense prose. Related guidance follows in short 14px paragraphs with a 1.5 line height. Mode-change review names the previous mode and, for events, the scope across all participant lists. Preserve entered fields when returning to editing. Errors retain drafts; a stale gifting form displays the current mode with an explicit review action before retry.

Edit arrival uses Lucide PackagePen at the existing menu icon size. Mark as in hand and Record arrival retain PackageCheck.

### Gifting-mode overrides

Override gifting mode is a quiet shield-and-text action at the end of list and event action menus. It opens the existing fixed-heading, fixed-footer dialog with current target identity, a labeled mode selector and required reason. Group the identity and explanation with normal text leading and no extra gap, preserving the 20px separation before fields. Review uses the established sharing definition list for current mode, new mode and affected scope. Recipient and summary-removal warnings use initially unchecked native confirmation rows; the review heading receives keyboard focus. Primary and Cancel stay on one row with a 12px gap at every width, with the primary growing on phones. Everyone with current access sees a generic soft notice above the target heading. Keep private reasons and gift details out of that notice.

Stale gift actions preserve inputs, name the current gifting mode and require an explicit acknowledgement before retry. Use the same confirmation control in forms and direct actions. Reuse existing light/dark colors, control borders, type, 44px targets, and sharing-review spacing; this flow introduces no visual tokens.

### Inputs / Fields

Fields have a paper background, text color, thin border, 8px corners, and a 44px minimum height. Visible labels and optional hints stay with their inputs. Search adds a leading icon and transparent fill. Forms show errors in text; busy submission disables the fieldset and changes the action label. Changed dialogs require an explicit discard decision before closing, including departures to gift discovery and arrow or drag reordering. Returning entries to their original order clears the reorder warning. Saving keeps dismissal disabled. First sharing uses a focused review of audience and visibility while preserving editable form values. The global focus outline applies to inputs, selects, and textareas. Single-column form grids use shrinkable tracks; two-column rows use equal shrinkable tracks. Fields and native date inputs can shrink to their container width. Dialogs scroll vertically, with horizontal containment after controls have been sized to fit. Keep the native date picker and 16px phone input text.

Exchange setup keeps household avoidance, individual exclusions, and previous-exchange preferences in a Matching rules disclosure. Its summary always states the current household policy, blocked-match count, and selected previous exchange. New exchanges start collapsed; editing opens the rules. Both directions adds the two one-way exclusions without duplicates, and each direction remains independently removable. Person selectors stack on phones. The existing review before saving and drawing remains in place.

### Helpful-note editor

Item and gift-idea helpful notes use a compact rich-text editor inside More details.
The toolbar offers bold, italic, strikethrough, links, bullets and numbered lists,
with labeled 44px targets and soft-filled active states. It wraps on narrow phones.
The paper field uses the shared control border and 8px corners, with a quiet divider
beneath the toolbar and an inset accent focus outline. Text uses the supporting
role and increases to 16px on touch screens. Paragraphs and lists retain readable
spacing; links remain underlined in both themes.

Link editing expands inside the field with a labeled address, Apply link, Remove
link and Cancel actions. Apply link is filled, Cancel is outlined neutral, and
Remove link follows as destructive text with an unlink icon only when a link exists.
Escape returns focus to the note. Saved links open a new
tab; editing never navigates away. Formatting changes participate in the existing
dirty-state and draft-save workflow. Disabled submission state covers the editor
and toolbar without marking the note edited. Imported notes remain eligible to
fill untouched fields. Existing plain notes retain literal text and line breaks.

### Navigation

Desktop navigation combines outlined SVG icons with labels. Muted inactive links gain stronger text and a subtle background on hover; active links use soft fill. Mobile navigation distributes five touch targets across one row at ordinary text sizes. With enlarged text, whole icon-and-label links wrap into additional rows without splitting words or reducing the requested text size. Its measured height reserves content clearance. The Settings gear marks its active route with soft fill and aria-current. The desktop sidebar tagline reflows as a whole text block and all avatar variants scale with their initials while retaining ordinary-size dimensions. Notification counts use text-relative line height, content-driven width and an upper-corner position that keeps the bell visible. Theme and settings actions remain in the opaque sticky top bar on mobile. Header actions stay on one row. At 360px and below the mobile brand uses the approved 44px heart-tag symbol with the Little Hint accessible name; wider headers retain the horizontal wordmark. A keyboard skip link reaches the main content.

Person pages keep all wish-list items together and show compact, wrapping links to accessible active lists above the filters, including lists with no items. Gift cards use the shared source-list link beneath the title on these pages and in other saved-gift collections. List navigation stays inside the wishes tab; gift ideas keep their separate view.

Family-group settings keep the wrapping selected-group name and the viewer’s role together above Members, Households, and Events. A group selector appears only when there is more than one group. Phones retain the Settings introduction on this section with tighter header spacing; first-time guidance remains when no groups exist. Pending invitations and ownership requests remain visible before the group controls.

The update banner centers its complete icon, message, Update now and dismiss group within the full-width strip. Keep flexible message wrapping and fixed action targets, positioned above the measured mobile navigation height.

### Private gift ideas

The idea editor places a searchable recipient multiselect before audience controls.
Selected recipients appear as removable chips, or as a fixed text summary after
planning begins. Sharing with exceptions reveals an Also hide from search field
with account chips. The audience explanation distinguishes automatically hidden
recipients from additional excluded people. Editor, draft review, and discovery review name up to three additional people, then offer and N more and Show fewer. Deduplicate people and omit recipients from the additional names. Inline disclosure text keeps the paragraph line height, with an extended 44px tap target that does not stretch the line. Reuse the existing SearchSelect,
SelectionTags, field spacing and fixed dialog footer. First sharing and changed
shared audiences use a compact review with recipient, group and exclusion names.
Saved import drafts and discovery review retain every selected recipient.

Givers viewing an active wish list can choose Add gift idea. Ideas remain saved
for a person with their own sharing, and can be privately associated with that wish list. Joint lists require an
explicit recipient choice. Links to saved ideas use `/people/:id?tab=ideas`,
which preserves the selected tab across reloads and browser navigation.

The idea form puts Who can see this idea? before product entry and defaults new
ideas to Only me. Existing sharing choices remain editable. A lock with Only me
identifies private ideas on cards, detail pages, and Buying entries. Reservation
and purchase guidance explains that the idea and its buying activity stay
visible only to its creator. Wish-list item visibility does not use this badge. Group the audience selector and its explanation using compact spacing, with medium spacing before product entry. An unavailable discovery action occupies no layout space. Saved-idea links use accent text, a persistent underline, an arrow, and a 44px touch target.

Product photo loading preserves the image area and contains the product. Visible thumbnails load promptly; detail photos retain the thumbnail until the larger image decodes.

### Friend planning

Your people keeps Add a friend separate from Managed profile. The name-only
creation dialog uses the existing labeled field and fixed action pattern. Friend
pages lead with Add gift idea. Planning status uses a small icon and 14px semibold
text with a muted explanation beneath it. Invite to connect is the visible
secondary action; the quieter Friend actions menu holds Manage friend and a
separated Archive friend action. Archived entries offer Restore friend directly.
Controls wrap on phones without competing with the page's main gift action.
Shared entries use the same
open rows and quiet dividers as the rest of the app. Connected accounts omit friend status and management controls. Each author manages
sharing through the individual gift-idea editor; no earlier-sharing disclosure is added.

Manage friend combines the name and group checkboxes in one form. Changing the
audience opens a focused review that names the selected groups, states that
private ideas stay private, and explains what removing a group revokes. A group
empty state links to family-group settings while keeping private planning usable.
Connection invitations explain verified sign-in and explicit acceptance. Pending
requests show the email, expiry, share-link control, and cancellation action.
Archive and restore use the existing confirmation dialog; restoration copy says
that the entry starts private.

### Profiles and invitation rows

Profile settings keep the avatar fixed, the name and account status together, and a labeled Actions menu centered beside that identity at every width. The menu contains Edit profile, Gift preferences, and owner-only Invite to take over with matching pencil, gift, and mail outline icons. Long names wrap in the flexible identity column while the menu trigger retains its 44px target. Family-group members keep a compact ellipsis action menu beside the name at every width. Long names wrap within their text column. The menu groups Transfer ownership and a separated destructive Remove action with outline icons; its confirmation distinguishes group access from account deletion.

Invitation rows place email, status, and expiration together, followed by Share sign-in link and Cancel invitation in a separate action group. Use a flexible text column and an intrinsic action column on wider screens. At 650px and below, the action group moves below the details, with controls sharing available width or stacking at their normal word boundaries. Emails may wrap anywhere; button labels must not break letter by letter. Rows use 20px vertical padding and a 16px gap; action groups use a 12px gap.

The profile editor uses one action row per tab, with the primary Save action first and outlined Done immediately after it. Keep both drafts mounted, retain independent save states, and protect unsaved changes when dismissing either tab.

Managed-profile Managers uses the title role above smaller field labels, a top divider and 24px separation. Family-group sharing keeps the title role, with a single 24px break before its heading, 12px before the checkbox row, and 8px between the controls and explanation. Its native legend and content wrapper avoid compounded fieldset spacing. Find users and Find family groups use the shared multiselect combobox, with results appearing after typing and removable selected tags below the input. The owner remains visible and cannot be removed. Transfer ownership is an outlined disclosure with a chevron; its expanded fields use 20px gaps. Managed-profile sharing retains its labeled enable checkbox. Explain profile discovery, event eligibility, and new-list defaults beside the control. Existing list audiences and private gift ideas require their own explicit sharing actions.

First-sign-in name setup uses the approved logo, one heading, given-name and family-name fields, and one primary continue action. Its content is capped at 440px with 20px side insets. The administrator directory starts with search guidance and no results. After a nonblank query, compact divided matches appear in pages of 24; selecting one replaces the matches with a focused identity and management area plus Back to results. Account deletion opens a separate review with responsibilities, data choices, and exact typed confirmation.

### Administration

The new-account spending default reuses the existing checkbox and independent
save/discard form. Its explanation states when the default applies and preserves
personal choice. Personal spending views show a quiet explanation with a settings
link when tracking was enabled at signup. Use existing spacing, typography, and
theme colors.

Sign-in & security groups its passkey heading, supporting explanation and Add a passkey action with 12px gaps. Saved passkeys sit 16px below the introduction in borderless rows with 8px gaps. Each name wraps beside a 44px ellipsis menu. Rename uses a pencil icon; Remove uses a trash icon and destructive text after a menu divider. Loading, empty and retry states remain inside this section.

Administration contains App settings, This month's usage, Service status, and Background jobs. Family-group creation, automatic product photos, device photo caching, and photo prefetching are editable, with optional locking ENV overrides. All service credentials, providers, models, limits, and AI availability are deployment-only. Service status reports configuration presence, not verified connectivity. When AI_ENABLED is false, omit AI service rows, AI usage groups, and AI-specific explanatory copy even when history exists. Retain other disabled services’ current-month usage with Currently off; omit sections with only prior-month or skipped SMS history. Preserve notification retries, failed shop lookups, and the note that backup status is unavailable.

Related administration controls share warm beige panels (`#faeee5`) slightly darker than the page in light mode, retaining the paper background in dark mode. Panels have panel-radius corners and no shadow. Panels use 20px padding, reduced to 16px at 650px and below, and 24px separation. Their headings use the panel-title size; internal headings use 17px. Keep non-AI service diagnostics visible when AI is disabled; omit the monthly usage panel when no service qualifies. Service status uses flat divided rows with readable capability names and configuration status. Disabled fields retain full opacity, muted text, the page background, and a decorative border.

Preference groups use a single divider with 24px of space on each side. Service and job rows have 16px vertical padding and top dividers only; the last row ends at the panel inset without an extra rule or bottom padding. Status aligns with the first line of its label and stacks below the description at 360px and narrower. Panel introductions leave 16px before the next block; final paragraphs do not add trailing space. Photo explanations use 8px gaps. App settings have separate card-layout, family-group and product-photo forms, each with its own save and discard actions and inline status. Photo rows use 16px gaps; preloading is indented 24px beneath caching. When caching is off, preloading appears unchecked and disabled while its previous choice is retained. Re-enabling caching restores that choice. Scope is explained once at the panel heading. Only changed, editable values are submitted; photo changes commit together. Usage groups leave 16px after their top divider and 8px below the final disclosure, whose 44px target supplies the remaining optical breathing room.

Family-group creation is an app-wide choice with Everyone signed in and Administrators only options. Environment overrides show a readable locked value. Follow sits outside group navigation. At 700px and below it occupies a left-aligned row directly beneath the group identity, keeping its target with the heading.

AI gift suggestion mode, limits, and model are ENV-only. The service summary describes availability and allowances without configuration fields. Monthly usage uses flat divided groups for gift suggestions, product-detail AI, and paid shop lookups. Compact definition lists pair 13px labels with 18px tabular counts; token/model and estimate details expand on demand. Never equate missing usage or unknown costs with zero. Enabled services can show an empty month; disabled services with activity remain visible unless the master AI switch hides them.

### Attribution

Everyday pages have no attribution footer or bottom divider. The About story uses 15px body text within 62ch, followed by a theme-aware handwritten SVG sign-off traced from Kyle’s selected screenshot, with a matching dash and accessible text. Its compact 76px width preserves the signature’s original proportions. Settings → About
contains the approved logo, tagline, version, and readable Created by Affolder
Creative credit. The app-rendered loading screen carries a quieter credit near
the bottom, outside the loading status announcement and above mobile safe areas.

About's optional coffee invitation follows the signature and precedes the creator
credit. Use a flat section within 62ch, a top divider, the shared section margin,
and 24px padding above its 17px heading. Supporting copy uses the muted 14px role.
The external link uses the shared outlined secondary button with a decorative
17px Lucide heart, pink in light mode (#bf3989) and dark mode (#f088bd). Preserve
the shared 44px minimum target, hover treatment, and keyboard focus ring.

### Privacy and feedback

List privacy badges pair Keep it a surprise with eye-off, See the plans with eye, and Reveal after giving with the open-palm heart. At 650px and below, the surprise badge displays eye-off and Surprise, retaining Keep it a surprise as its sole screen-reader label. Privacy choices and explanations always retain the full wording; See the plans is unchanged. Decorative badge icons are hidden from assistive technology. Native modal dialogs have a sticky title and close control. Every disclosure except action menus replaces the browser marker with a drawn 16px chevron in a 26px start inset; it sits at 72% of the summary color, reaches full strength on hover, and turns 90 degrees when open (160ms, none with reduced motion). Summaries with a supporting second line center the chevron on the first title line so it stays visible when the summary is partly scrolled. Disclosures have two title roles: section disclosures (Buying's Cancelled reservations, person co-management, gift-discovery search) use 17px semibold; inline disclosures (notification setup groups, More details, optional dates, Notification delivery, purchase details, browser details, usage and admin details) use 14px medium. Both use the text color; supporting summary lines use 13px muted regular. On person pages the co-management offer keeps a 44px summary row with 16px outer padding in both states, so expanding content never moves its heading. Single-choice selects drop the native arrow for a drawn muted chevron with 40px end padding. Timestamps people read use a written short month and minute precision, such as Nov 16, 2026, 8:42 PM. Long titles wrap within the space beside the close control, including with enlarged text. Closing restores keyboard focus to the invoking control; if that control disappears, focus moves to the main content unless the next view has already chosen a focus target. Returning from a sharing review focuses the first visible editable field and preserves the entered values. New lists and events require an explicit Keep it a surprise or See the plans choice. Optional archive and reveal dates are collapsed until needed. Reveal-date guidance applies to all lists; the exchange checkbox clearly adds secret exchange purchases and giver names to the summary. Labels keep their help text accessible through described-by relationships. Empty states reuse the approved heart tag with a heading, explanation, and optional action. The artwork follows the active theme. Page-level missing states use an h1 and a descriptive browser title; empty sections keep an h2. Installation guidance uses the approved app icon and normal action controls. Reduced-motion preference disables animations and transitions; normal motion is limited to a loading spinner and a brief toast arrival.

### Sign-in

The landing page keeps the approved artwork at 240px wide on desktop and 190px on phones. Its headline is capped at 56px on desktop and 34px on phones. Code entry is a distinct step with a prominent numeric field, expiry guidance, and separate resend and change-email actions. Controls remain at least 44px high.

### Transactional email

Transactional emails use a 560px maximum-width, table-based layout with inline styles, the embedded 180px horizontal logo, a 26px heading, and a warm paper panel. Sign-in codes are selectable 32px text. Invitations and updates use a single action; previews remain generic unless wish-list details are explicitly enabled for email. Plain-text alternatives carry the same information.

### Brand assets

Browser favicons use the approved micro tag without a surrounding tile. The tag is sienna `#AA4D37` in light mode and blush `#F1BEAD` in dark mode; the heart is a transparent cutout. SVG and ICO links follow the app appearance setting, with a system-adaptive SVG before the app loads. Installed and Apple touch icons retain their platform-safe tiles. Regenerate favicon exports with `node scripts/build-favicons.mjs`.

### Optional fields and settings

Item and gift-idea editors use a single form with an optional product link,
item name, destination, and More details disclosure. Keep lookup status, recovery,
and warnings beside the link. Successful imports show a compact contained 64px
photo, shop, and current editable price. Lookup completion never opens optional
fields or overwrites manual edits. New entries and import drafts start collapsed;
existing items and recovered offline drafts start expanded. The disclosure
summarizes populated fields and reveals invalid controls before focusing them.

Accurate partial lookups use the same review state: missing photos keep the
existing placeholder, and unknown prices remain editable without an invented
amount. Failure guidance stays beside the product link and retains manual entry
and retry actions. Provider limits, account restrictions and validation stages
belong in the administrator's diagnostic history. Preserve the shared fixed
dialog controls, wrapping fields and light/dark tokens for each lookup outcome.

Archive selection sits at the bottom of More details. When checked, Will save to
archive leads the summary, including while collapsed. New entries default to
unchecked; saved choices and disclosure defaults remain intact.

The dialog heading and action footer stay fixed around one scrollable content
area. Content uses 24px padding, reduced to 20px vertically and 18px horizontally
on phones. The footer has a top divider, 16px vertical padding, and safe-area
clearance. The primary action aligns right on desktop and spans the phone width.
Wish-list imports save lookup progress automatically and when closing without requiring a complete item or converting it into a saved wish-list draft. Guidance and a single save-status region sit in the form content, leaving Add to wish list disabled alongside Save for later while fetching, then restoring Add to wish list and Save draft after completion or failure. Existing saved drafts use Save changes and Publish. Gift-idea imports place the filled primary action before outlined Save for later, grouped with an 8px gap and stacked at full width on phones. The footer accounts for safe-area clearance once, subtracting the dialog’s outer gap. Opening a saved draft is quiet; only actual changes trigger save feedback. A successful save keeps its small confirmation in the content so the footer does not jump. Failed saves retain input and offer retry; revision conflicts offer Reload latest with confirmation before discarding edits. No empty feedback slot is reserved. Photo controls, preview,
and upload feedback share one compact group. Saving waits for photo uploads.

Notification delivery setup leads the page, with channel connection status and setup beside its checkbox. Push setup, topic customization, and preview privacy use native disclosures with summaries of their current choices. Collapsed controls remain mounted so saving preserves every selection, including disconnected channels. Deployment-unavailable SMS and Telegram controls, counters, setup actions, and explanatory copy are omitted without placeholders. Remaining controls reflow in the existing wrapping layout. Saving visible controls preserves hidden choices. Preview summaries and follow summaries name only available channels; SMS never offers detailed previews. Notification and follow checkbox rows have 44px targets. Save feedback appears beside the form. Inherited follows name their source choices; person follows explain that the source depends on each wish list. Administration services use labeled status rows. Session rows identify this device where available, with readable browser names and expandable details. Loading and failure states never stand in for empty data.

### Notifications and mentions

The header bell opens a full notification page without adding a sixth mobile navigation item. Unread leads and is the default; All is an explicit URL-backed choice. Flat divided rows show activity, authorized context, a timestamp, read controls and Dismiss. Unread rows use the soft theme color and stronger type. Bulk actions wrap beside the shared underlined tabs; on narrow phones the tabs keep their own full-width divider. Active notification-tab underlines match the visible label width, independently of the minimum 44px button target. Phone rows give the timestamp its own line, followed by read and dismiss actions with 44px targets. Dismiss all read operates across pages. A ten-second Undo toast pauses on hover, focus and pending requests; failures retain a retry action. The caught-up state offers View all notifications.

Shared gift ideas identify their creator with a small person icon and muted 13px attribution beneath the title. Only me ideas omit attribution. Discussion uses a single compact audience label and InfoHelp beside the composer, with reader names inside the popover. Ordinary surprise audiences say These people can read your note, followed by authorized names and Recipients can’t see it. Use This person for one reader; other audience explanations remain distinct. Earlier private notes and distinct exchange audiences retain separate labels. Ordinary comments have no repeated privacy sentence. Selected composer mentions use the accent color with unchanged glyph metrics over a native textarea, synchronized through resize and scrolling. Selected accounts leave the picker until their mention is removed; manually typed names remain ordinary text.

Person, list, and family-group headers and household rows offer follow controls. Following opens a compact settings dialog for inherited/custom channels and stopping the follow. Lists also offer an absolute mute. Private notes offer watching and a keyboard-accessible name picker that only lists accounts allowed to read the note. Notification settings keep channel setup beside controls and provide topic-by-channel choices. Wish-list choices are labeled default channels. A Following and muted lists section uses flat divided rows with target type, inherited/custom channels, and edit controls. Custom settings resolve list, person, household, then group; equal-level choices combine. Empty custom channels mean inbox only. Push permission is requested only from the enable button; unsupported devices retain the inbox.

Push titles identify the activity category, such as New invitation, Ownership request, or Exchange update. The platform supplies the app attribution, so the title does not repeat Little Hint. Normal notification bodies say “Open Little Hint to see the details.” Test notifications use Notifications are ready with “This test notification reached your device.” Missing or unrecognized categories use New activity. With the per-channel Show details in notifications option enabled, wish-list previews may show names, list names, and priorities. These options default off and include examples and a lock-screen disclosure. Item titles, amounts, buying plans, and private note text remain excluded. Other categories remain generic.

### Purchase and exchange actions

Buying rows keep their primary purchase action beside a labeled **More actions** disclosure. Menu actions and labeled triggers use 14px text. Menus have 8px outer padding and no inter-row gap; each action retains at least 44px height with 8px by 12px padding. On narrow screens this group spans the row below the photo and gift details. Update purchase remains available in More actions when an arrival action is primary; sharing and cancellation live in More actions. Keep destructive confirmation and quantity controls intact.

Exchange status stays with its title. Organizer controls follow the heading and spending guideline, ahead of assignments. On phones they stack at one shared full width rather than ragged content widths. Use **Exchange actions** for cancellation, archival, restoration, and trash. Notification delivery details follow assignments in a disclosure; pending or failed delivery opens the details and appears in its summary.

### Gift preferences and discovery

Use searchable, labeled checkbox categories with visible selection and 44px targets. Likes and things to avoid are optional; selected family groups form one audience for all preference fields. Name the audience in the sharing confirmation. Initial setup appears only on the first Home visit. Group its heading, introduction, and full-width outlined Skip for now button inside a warm rounded welcome banner above the interest fields. Navigation defers setup for the current signed-in visit without publishing unfinished preferences; direct links open their requested page. Explicit Skip persists a deferred state without saving unfinished fields, returns to Home, and immediately shows the reminder below the greeting. The Home reminder remains until preferences are saved or its Not now action permanently dismisses it. Existing skipped records remain dismissed; only new setup skips become deferred. Deferral and dismissal preserve saved fields and sharing choices, and failed actions retain a retry path. Preferences remain available in Edit profile on person pages and in Settings. Person pages retain the quiet, underlined Gift preferences shortcut. Settings places this action in each profile’s labeled Actions menu; both open the preferences tab directly. On screens up to 360px, the profile editor uses one interest column to keep labels intact. Profile and Gift preferences are keyboard-accessible tabs in the same dialog. Switching tabs preserves both drafts. Each tab saves independently and leaves the dialog open; Done and Close protect unsaved changes in either tab. Successful saves clear only that form’s dirty and confirmation state. Saved preferences remain readable on the profile page, subject to the existing audience permissions.

Discovery uses existing typography, colors and open gift rows, with three result columns on desktop and one on narrow phones. Six results appear at a time; Show different ideas changes only the current batch. Keep new-search allowance text beside the explicit paid-search action. Product cards show checked shop prices and linked evidence. Selection editing and final confirmation are separate steps, with focus moved to the confirmation heading. Name destination lists, recipients and visibility before Confirm and add gifts. Prices exclude tax/shipping. Missing or rejected evidence produces an honest empty result, never a fabricated product card.

### Managed-profile managers

The profile editor keeps manager choices in a flat fieldset alongside family-group
sharing. Use the shared labeled search input and checkbox rows, with a visible
name and a quieter role on the next line. Current selections stay above the
search results so the owner remains easy to find. The owner's checked control
is disabled; co-managers see the same names and roles without editable controls.
Long names wrap within the dialog, and selectable rows keep the shared 44px
minimum target. Role labels use the muted foreground rather than a new badge or
color.

Transfer ownership is a secondary text action that reveals the existing select,
checkbox, explanatory copy, and outlined request button. Pending requests use
plain status copy and a separate cancellation action. Loading, failure with
retry, and empty search results occupy the manager section without replacing the
rest of the editor. Preserve the shared profile dialog, tabs, and Save profile /
Done footer; this section introduces no new palette, typography, or elevation.

### Touch dialogs and list rows

Touch-device editing fields use at least 16px text in either orientation. Dialogs
fit the visible viewport while the keyboard opens or closes, with a fixed heading
and one scrollable body. Form dialogs add no field gap between the scrolling body
and the fixed footer, and the body keeps only 12px of bottom padding; Sort & filter
leaves 16px before its actions. Pinch zoom remains available. The page behind a dialog
cannot scroll, and normal scrolling resumes when it closes.

Wish-list rows reserve a text column for the title and sharing description. Privacy
sits below that copy rather than competing for its width. The Settings introduction
remains visible in every section, including Family groups.

### List maintenance and account dialogs

List-action menus use neutral text and consistently aligned outline icons. Destructive actions use the error color and a preceding divider only when another action appears before them. A single-action menu has no internal divider or extra top margin. Privacy badges and their stationary info icon form one 44px button with a 6px gap. Privacy help opens in a nonmodal native popover and starts closed, including when a gift summary is scheduled or when returning to a list. It keeps the complete reveal policy available without reflowing the page. Tap/click and keyboard activation open it; its close button, Escape, or an outside click dismiss it. Close and Escape restore trigger focus. The panel uses the paper background, control border, 12px corners, 16px padding, and 14px text. Its width is at most 24rem, with 16px viewport insets and internal scrolling for long content. Draft rows use 12px vertical padding, 8px action gaps, and a stacked mobile layout with 44px touch targets.

Administration introductions use muted body copy beneath the shared panel heading. Failed shop lookups and updates use separate collapsed disclosures with counts, ten newest entries at a time, and localized queue timestamps. Diagnostics occupy a separate supporting line.

Phone management separates the primary SMS-choice form from number actions with a divider and 16px spacing. Replace is secondary; Remove uses destructive text and an inline confirmation. Consent boxes align with the first text line. Mobile primary actions fill their row.

### Wish-list identity and private notes

Event-generated lists lead with the recipient: Your wish list or the recipient’s name. Desktop page actions sit beside the recipient heading. Event context sits directly beneath it, with an 18px, weight-500 event name. A 16px calendar icon accompanies only the optional 14px muted date. The name and date have a 4px gap, followed by 12px before the description. Owner and visitor views share that treatment. Saved event descriptions use 16px regular text, 1.6 line height, preserved line breaks, and a 65ch maximum measure on both wish-list and event pages. Privacy and the event-management link share a row, followed by compact management guidance. The privacy explanation appears in an anchored popover. Recipients retain On this wish list with a compact empty state. Eligible shoppers use the combined Wishes & gift ideas collection. Event maintenance uses the existing labeled action menu. Person-page lists use divided navigation rows with secondary type labels 4px below the name. Each link's accessible name is the list name followed by its type label, with no separate description. The section spacing separates the last list divider from the browsing tools.

Event overview pages place privacy, sharing, archive information and event guidance before Your spending, followed by Participants. The facts use a wrapping definition list. Adjacent overview and spending sections share one divider. Labels use 13px medium text; values and supporting explanations use 14px text. Archive dates use a written month and retain the After qualifier and event timezone to preserve end-of-day meaning. A divider with 24px of space separates these facts from participant navigation.

Profile interest categories are non-interactive tags with the soft background, 13px text, 4px corners, and 4px by 10px padding. Longer preference text remains body copy.

Private-note authors use an ellipsis menu to edit inline or delete with confirmation. Moderators can only delete notes already visible to them. Editing preserves mention behavior, shows Save changes and Cancel, and adds an Edited timestamp label after saving. Menus remain visible on touch devices.

Gift-idea imports use the same private Save for later workflow as item imports. Drafts retain their recipient and intended audience, appear under that person’s Gift ideas and in Your drafts, and never publish automatically. Manual and intentionally cleared fields are protected from shop results.

Button-style controls never underline on hover, focus, or activation; ordinary text links retain their link treatment. Focus uses the existing accent outline for every focusable element. Sharing reviews focus a compact heading; the dialog shell has no redundant outline. Forced-color mode uses the system Highlight color. Follow is omitted for a list’s sole editor and retained when other owners or guardians can add items.

### Shop availability

Shop stock uses a wrapping text badge beside price and gifting status in both card layouts. Keep photos and photo-count labels unchanged. The stock badge uses the existing soft status treatment; Available to reserve keeps its existing green treatment and describes gifting quantity. Details show per-shop status and dated evidence in the existing shopping-link metadata row.

Back-in-stock alerts use the shared labeled native select, with reservation default, explicit On and Off. Supporting copy explains the effective preference without showing other subscribers. A confirmed all-shop sellout adds the existing soft notice and an unchecked Reserve anyway checkbox before the reservation action, with 12px separation before the button. Purchase recording retains its ordinary controls. Reuse existing light/dark tokens, field labels, focus rings and responsive wrapping.

### Price tracking

Item details group the current price with a quieter original-price comparison and
last verification time. Use tabular figures, the existing detail-price role and
13px muted supporting text. State increases, decreases and stale prices in words.
Cards keep only the current price and a compact original-price comparison.
Price-drop subscriptions use the existing labeled checkbox with a 44px target.
Pause/resume is an editor-only text action; errors appear beside these controls. The notification explanation opens from a neighboring info button in a keyboard-accessible native popover. Items without a price omit comparison, verification, and tracking controls, leaving the description at the normal prose gap.
Administration separates price checks and worker activity into compact labeled facts. Schedule, timezone and last-run start precede a dated latest-run summary with total URLs, successful checks, waiting checks, failures, unverifiable prices, allowance deferrals and skipped edits. Seven-day totals and unsuccessful-check diagnostics use a collapsed disclosure; provider attempts remain separate. Worker status includes its last reported time. Active failed imports and past failures use separate disclosures, with published or discarded draft status in supporting copy. Counts retain tabular figures; run headings use 14px semibold type and 20px top spacing.
No chart, new color, font or elevation treatment is introduced.

### Price source entry

Place one price section beside shop entry, outside More details. Automatic pricing displays Price shown in lists and Buying, the amount and source shop, then Set a custom price or range. Custom pricing and entries without priced shops show the existing price/range input; Use shop prices appears when priced shops are available. Retailer inputs say Shop price in USD. Each product in a group retains its own price section. Reuse system typography, spacing, and theme tokens with no new panel or elevation.

### Price range entry

Price in USD retains one text input with a decimal keypad and an adjacent outlined Range button. The button uses the existing secondary control styling, a Minus icon, a 44px minimum target and an 8px gap from the shrinkable input. It preserves pointer focus and moves the caret to the upper price before the next keystroke. Price stays beside shop entry above More details; quantity remains inside More details. The price input can shrink while the Range button retains its target size at phone widths. Persistent helper text reads Enter a price or range, such as 25 or 25-50. Validation appears beneath the helper after blur or submission and is associated with the field for assistive technology. Optional details expand before focusing invalid inputs.

Ranges use the existing tabular price typography and currency formatting, with both endpoints visible and a spoken “to” separator. Long ranges wrap without clipping. Price ranges replace exact-price verification claims with a plain range label and paused-check explanation where relevant. Buying shows quantity subtotals separately. Purchase references show the range without a Use listed price action. Spending estimates identify when they use the upper price. Reuse the existing themes, spacing, fixed dialog footer and input text sizes.

### Shopping links and product groups

Where to buy fills the detail column with compact flat divided rows. Each entire row is one external link, with a semibold accent shop name and external-link icon opposite the tabular price. Notes and verification metadata wrap below across the row. Rows use 12px padding, a 4px internal gap, and 4px bottom padding on the final row. Negative 12px inline margins let the hover and focus area extend outward while text stays aligned with the heading. Hover uses the soft fill and underlines only the shop name; keyboard focus surrounds the row. Verification time and the Lowest checked label use the existing supporting type and semantic colors. The last row has no bottom rule. Links retain 44px targets and external-link icons. Product groups use the same row anatomy with product names, quantities, authorized availability and an outlined action. Below 400px, product actions move beneath their details. Group cards name the product count and distinguish an estimated set total from incomplete prices.

Editors use the existing labeled fields and one scrolling dialog body. Shop rows use quiet top dividers, primary-link radio controls and wrapping reorder/remove actions. Product fieldsets keep their names, quantities, prices, notes and shop links together. Shop editor content uses 12px gaps; product sections use 16px gaps without additional outer margins. With one product, omit set framing, numbered legends, and product reorder/remove controls; retain the product’s fields, identity and shop links, and keep Add another product available. Item or gift-idea name replaces Set name until there are multiple products. Existing paper, border, accent and semantic text tokens carry both themes; no new palette or elevation is introduced. The aggregate Lowest checked price caption appears only when the displayed amount matches a fresh verified offer and automatic checks are not paused. Omit unchecked-price metadata when neither the product nor the shop has a saved price.

### Spending assignment and mobile controls

Spending history shows the saved event names from recipient spending assignments, with each name appearing once in recipient order. Source-list records retain the same treatment. Event names and any personal occasion share the existing muted metadata line below the date and payer, wrapping naturally on phones. Records without either omit the line.

Joint gift spending uses one flat row per recipient, with a labeled native wish-list select and a named share summary with a percentage and exact dollar amount; idea and plan amounts are explicitly estimated. Split equally is the default; Adjust shares reveals relative-share inputs. Explain relative shares once beside the split selector. Separate recipient rows with the existing border token and controls spacing, omitting the final divider. Keep these controls outside optional details and within the existing scrolling dialog body. Preserve the fixed heading and Save footer, 44px controls, visible focus, and 16px touch inputs. Clearing guidance appears only when every list choice is empty. Single-recipient forms omit the split selector and percentage/amount summary. Dollar previews follow amount edits immediately. Purchase details name events derived from selected lists and omit the conflicting manual event selector.

Gift-idea creators see Plan for a wish list, optional outside collapsed details, whether tracking is on or off. Its helper says that the idea appears alongside the wishes in their view and sharing stays the same. With tracking on, show the additional spending explanation and joint-share controls; with tracking off, preserve saved shares without showing financial controls. If removing recipients leaves only zero shares, use an equal split so the idea remains saveable. Purchase owners retain the optional Wish list for spending field. Other gift-idea viewers and administrators do not receive the creator's private default. Explain that private idea organization also supplies spending context when tracking is enabled. An idea assignment preview lists the existing unassigned plans and purchases affected before saving. Guided review uses the existing individual record editor. The Purchased view combines quantity status and separate recorded purchase entries in one dialog, retaining the fixed header and action footer.

Recipient search options use a checkbox, fixed avatar, and one text column. Family groups sit directly below the name; the avatar is centered beside the complete text block. Gift search titles truncate to one line on phones while supporting text wraps. Full titles remain available after selection and to assistive technology. Empty occasion option groups are omitted. Spending status badges contain only the status label, without a leading separator.

Action menus position within the visible viewport above the bottom navigation and below the sticky header. They open upward when that provides more space, remain anchored while scrolling, and scroll internally when needed. Preserve Escape, outside-click dismissal, and trigger focus restoration.

### Connection fallback

Connection screens use approved horizontal artwork, the existing headline and body typography, and the current light or dark palette. Center a narrow text group with generous space after the logo, then a primary retry action. Supporting text uses the muted foreground. Personal draft controls follow as a separate, quieter group. Center the standalone clear-device action beneath this group. Preserve mobile safe-area padding, visible focus, and a stable layout during retries. A playful headline may introduce the problem; the explanation and recovery action stay plain.

### Shared costs and event context

Shared-cost setup separates total gift cost, the buyer's intended contribution, and the calculated goal from others. A flat summary uses existing dividers, supporting type and tabular figures to distinguish pledged and received amounts from the amount still needing contributors. Supporting copy explains that a goal does not record a payment. All fields remain labeled and use the established field-help pattern.

Event calendar dates use a written month and the supporting text role below the event name; missing dates occupy no space. The event-row calendar icon links to the event. Quick spending summaries identify This event or This wish list where scoped, while person and general Buying summaries retain All time. Detailed filters label the date selector Date range and its unrestricted value All dates. Scoped captions omit the redundant unrestricted period. Buying rows label current shop values Listed price and include quantity subtotals separately from recorded payments.

Reordering retains arrow controls and a shared action footer with primary Save order before outlined Cancel on one wrapping row. A 44px handle captures touch or mouse movement after a small threshold. The dragged row follows the pointer in the dialog with a paper preview, control border and temporary offset shadow; the target row uses the existing soft background. Edge scrolling handles long lists. Escape and interrupted gestures cancel the drag. Normal scrolling remains available outside handles.

### Administrative roles and shared editing

App administrators and All family groups reuse the existing warm administration panels. Add administrator is visible in the section heading and opens a focused account search with name/email results, followed by confirmation. Administrator rows show name, email and a You label; secondary removal lives in the shared action menu. The last administrator has a plain explanation instead of a disabled action. Use the same appointment confirmation from Users & profiles.

The group directory uses compact divided rows with a name, primary owner, member count and pending request count when needed. Each row has one Manage action. Search waits 250ms and pages in groups of 24. Preserve distinct loading, empty, no-match and retry states.

Manage opens a focused group view with Members, Invitations, Households and Settings navigation. Hide the other administration panels while managing a group. Keep unfinished forms mounted through tab changes, directory navigation and failed refreshes; hide management controls until a failed refresh recovers. Back restores the directory search, page, focus and scroll position. Separate adminGroup/adminTab URL parameters preserve direct links and browser history without changing ordinary family-group navigation.

Member rows show family roles and app-wide authority separately, with individual actions in the shared menu and confirmation before removal. Invitations separates its invite action, approval requests and pending invitations with the section spacing token, 32px on desktop and 24px on phones. Each heading sits 8px above its content without added child margins. Populated groups retain row dividers internally and omit outer row padding and the final divider. Households uses summary rows and opens only the chosen create, rename or membership form. Settings contains the group-name save form and read-only ownership explanation. Keep the primary owner protected and role changes independently revision-checked. Ordinary Family groups retains its existing Manage family group disclosure. Preserve the shared typography, warm palette, 44px targets, wrapping navigation and light/dark behavior.

Admin gift editing retains the existing editor and photo controls. A short explanation replaces recipient, sharing and private spending controls when those fields are outside the editor's authority. List and event editors preserve reveal controls under their existing authority. Event participants and archive scheduling remain editable independently of the disabled reveal fields. App admins use the existing Create exchange action in their joined groups. Editing another person’s list retains its shopping view, private gift-idea shortcut and recipient navigation. Missing-photo icons can shrink vertically to leave room for enlarged text and the corner action menu on narrow cards. No new palette, type scale or elevation is introduced.



Gift refinements retain full-product photos inside uniform full-width media frames with contained images and top-right menus. Arrival actions use the outline package-check icon. Mark as given and Edit given status use the custom 20px GiftArrowRight icon with a 1.8px round stroke. GiftCheck is retained in the app icon library for possible future use. Person pages place following and co-management in More actions with an ellipsis. The event wish-list picker uses a muted 13px “Event: [name]” caption with a 16px calendar icon, 14px medium-weight list names, muted 17px arrows, and 44px minimum rows. Event-list spending and collection headings have a single 24px gap, reduced to 20px on phones. Privacy help holds its top-left position during disclosure expansion and scrolls within the viewport. Short summaries precede relevant exceptions only. Linked shared-cost forms identify their source, incomplete-cost state and review-required state beside the total. Editing the total switches to manual; Use recorded spending reconnects it.

### Purchased gift maintenance

Recipient maintenance controls stay present regardless of private purchases or reports, using the ordinary archive, Trash and restore patterns. Nonrecipient editors retain purchased-gift protection; authorized purchase viewers receive one short explanation using existing muted supporting text. Product editor removal follows the same permission state without changing its fields or layout.

Admin override is a separate labeled action in existing menus. Its fixed-header/footer dialog uses plain consequence copy, a required reason textarea and an explicit confirmation checkbox naming the entry and operation. The primary action stays disabled until review, reason and confirmation are present. Failed or stale reviews preserve the reason and offer Review again; confirmation resets after a new review. Reuse existing fields, focus treatment, 44px targets and light/dark tokens. Do not add purchase badges or new visual tokens.

### Spending controls and purchase entry

Spending pages separate header actions, personal/shared view selection, and the filter scope. Person, occasion, and period remain visible; less common filters expand. Filters retain focus and scroll while results refresh. Recorded amounts and outstanding estimates have separate completeness explanations. Unknown-only totals never look like a confirmed zero. At a spending-overview container width of 760px or more, muted 24px plus and equals signs connect Recorded spending, Still planning and Total. Shared grid rows align operators with amounts, including wrapping unknown values. Narrower layouts omit the decorative symbols; phones retain two figures with Total below. A screen-reader sentence explains that the estimated total adds recorded spending and outstanding estimates and excludes missing amounts.

Purchase entry uses an anchored gift combobox with an explicit manual option, bounded recipient search, and the existing fixed dialog action footer. A linked gift inherits recipients and event context. Listed prices are suggestions accepted explicitly. Optional occasion details preserve both personal occasions and group events. Add personal occasion opens a small inline name field and private-audience hint, with Add occasion and Cancel controls. Creating it selects the new occasion and returns focus to the selector without saving the purchase. Failure or cancellation retains the purchase draft. History rows vertically center gift details against the amount and action group on desktop, then stack on mobile. Purchase dialogs keep Save first and Cancel second on one row. At visible viewport heights of 500px or less, they fill the available height with 8px outer gaps and compact fixed heading/footer padding. Search results are positioned within the dialog outside the scrolling body, use gift icons, and separate the manual option with a divider. Recipient chips use neutral borders and integrated remove controls. Their visible background is 32px high while the remove target retains 44px height. More filters uses a chevron and selected fill when expanded, without a numeric suffix. Spending scope summaries use wrapping Person, Occasion, Wish list and Date range label/value groups. Matching occasion and list names remain separately labeled. A sole owner already selected as Person is omitted from the list caption only when IDs confirm the match. Budget descriptions use the same labeled scope. Spending wish-list options use person optgroups, including combined-owner groups for joint lists and preserved historical list choices. A sole secondary action is directly available and underlined; menu entries never underline. On phones, the labeled action menu shortens to More; multiple actions use the existing anchored menu without expanding the row. Purchase history opens separately. Quick totals remain compact, with a clear View spending button. Settings prose, section introductions and group introductions use the 14px supporting role, capped at 65ch, including notification privacy guidance; standalone section disclosures use the 17px section-disclosure role. Following and muted lists and Sign out close their views with the same divided subsection: a top divider, 40px before and 24px after it, a 17px heading and 14px supporting copy. On tablets the Settings section and Family group selectors share a 32rem width. Follow family group sits beside the selected group's name as a group-level action, separate from the Members, Households and Events tabs, which own their divider. Settings page actions are left-aligned with the primary action first in visual and keyboard order, 12–16px gaps, and comfortable desktop field widths. Checkbox labels use the shared centered checkbox pattern. Extra filters expand below stationary primary controls. Adjacent payment fields align at the top even when only one has helper text. Edit-purchase forms emphasize the gift title and show split controls only for multiple recipients.

### Contextual help and closure review

Amount-paid guidance and price-drop details use the shared InfoHelp popover. Its
15px info icon has a 44px target and a compact 25px hover/open highlight; help sits beside the label without becoming part
of the checkbox or input label. Purchase payment labels reserve 28px so the target
ends above the input while amount and date fields remain aligned. The compact panel
uses 13px body text, 12px padding, and at most 20rem width with 12px viewport insets.
The repeated title stays available to assistive technology without taking visual space.
Native top-layer positioning escapes dialog scroll containers and prefers above the
trigger, falling below when needed to stay visible. Escape, outside click, and a close button dismiss help; keyboard focus
returns to its trigger. Purchase estimates sit directly below the amount field,
with a separate Use listed price button and a quantity calculation when needed.

Reservation success messages include an underlined Open Buying link with a 44px
minimum target. They remain for ten seconds; hovering or focusing pauses dismissal,
and leaving starts a fresh interval. Activating the link dismisses the message and
opens Buying. Other success messages retain their five-second default.

Account-closure blockers sit under Resolve these first with 14px subordinate
headings, compact supporting copy and 24px between tasks. They have no row
dividers. Destination-specific secondary links lead to family groups, commitments,
or exchanges. Handoff and closure confirmation behavior is unchanged.

### Purchase completion and contribution offers

Buying collections omit the last row divider when the next section owns the boundary. Arrival filters underline their complete label and count together. Purchase record fieldsets have borderless legends and an explicit content grid: 16px between fields, 24px before spending allocations, and 8px between headings and explanations. Fixed dialog headings and action footers remain intact.

Contribution offers use flat rows and existing controls in gift details and Buying. Offer amount forms and reservation review use the fixed dialog layout. Offer selection uses labeled checkboxes with contributor names and amounts, initially unchecked. Total cost and intended buyer share appear when offers are selected during reservation. Pending offers show Awaiting buyer acceptance, with Edit offer and Cancel offer actions. Contribution dialogs keep primary and Cancel actions on one row, primary on the left, with a 12px gap. On phones the primary fills the remaining width and may wrap; Cancel retains its intrinsic width. Both buttons stretch to equal height with centered labels. Existing shared-cost forms include the same selection controls and identify selected amounts separately from existing pledges. No new colors, typography, shadows, or navigation destinations are introduced.

### Wish reuse and received gifts

Copy to another list and Move to another list use existing action menus and fixed-footer dialogs. Individual-wish entry remains fixed to that wish and shows a subtle selected-wish panel, without a selected count, bullet, or Change selection action. The panel uses the page background, a thin theme border, 12px corners and 16px padding, with a muted Wish label above the semibold wrapping name. Review lists use 13px supporting text, 18px indentation and 4px vertical spacing. List actions contains batch reuse and list-specific received history so narrow headers retain room for browsing. Batch selection has labeled checkboxes and an explicit current-page selection action. Destination choices identify list names and recipients; inline creation includes the normal sharing review. Preserve whole product groups and show duplicate confirmation before the final action. Generic move restrictions must not explain hidden gift activity.

Exchange forms lead with the name and participants; the optional after-giving reveal choice follows them and does not take initial focus. Given follows the existing purchase and arrival controls. Quantity forms distinguish Given from Still in hand and allow directly delivered gifts. Recipient sharing uses an initially unchecked choice for off-list gifts and an exact name-and-giver review. Gifts received uses open text rows, search and existing pagination, with no purchase costs, planning metadata, or private source links. Money and gift cards additionally show the Given value when revelation permits it. People to thank is an outlined My lists header action after Create a list and Capture a product. The list-specific action says People to thank from this list. Buying places Manage recipient sharing in its header and uses the same title on the destination page, including when spending tracking is off. Cancelled reservation rows name the cancelling person when recorded and show first reserved by the current buyer name on MM/DD/YYYY. Legacy cancellations keep a neutral Cancelled label; automatic cancellations keep their existing label.

Wish lists follows People in Sort & filter, with searchable multi-selection, recipient captions and a No wish list option. Selected people constrain choices; explain when an incompatible selection is removed. Group-event participant counts use a text trigger with the shared InfoHelp popover, an alphabetical list, and bounded scrolling. Retain keyboard activation, Escape dismissal, and focus return.

Home's View your people action uses a compact phone heading gap: 4px above its action group and 12px below the heading. Source-free idea privacy help aligns with the card text while retaining a 44px touch target. These are local refinements; other page-heading spacing remains unchanged.

### Person collections and protected actions

Person collection descriptions use the existing muted 14px supporting role and 65ch measure beneath the main tabs. Own profiles with no visible ideas use an On my wish lists heading instead of a one-tab bar. Shared ideas retain an explicitly labeled tab. Loading and filtered-empty states preserve the correct navigation context.

Item menus use matching 16px outline icons for Edit, Priority, Archive or Restore, Copy and Move. Collection protection explanations use 12px inner padding and 13px supporting text, followed by a separate Admin override group when permitted. Action menus remain bounded to the viewport and scroll internally through the final administrative action; scrolling within the menu preserves its scroll position. Protected item menus group available administrative overrides under Admin override, with one permitted explanation, matching outline icons, and one section divider. Archive stays neutral; Move to Trash uses destructive text. Required reasons and confirmations remain in operation-specific dialogs. The group omits duplicate disabled versions of its actions and avoids dividers between its own action rows.

### Batch gift status and occasion organization

Buying's Select gifts mode places checkboxes before gift photos and highlights selected rows with the soft theme fill. The whole row toggles selection; individual gift actions disappear during selection. On desktop, group Select gifts immediately after the result count on the left and keep sort flush right. Selection mode groups the master checkbox, Select this page, result count and Cancel selection on the left. Both actions use muted borderless styling, 16px ListChecks/X icons, a 4px icon gap, natural widths and 44px desktop targets. Mobile toolbar controls use 44px targets. Align the master checkbox with the left content edge. On phones, browsing puts the count above sort and Select gifts; selection puts the checkbox and Cancel selection above count and sort. Mobile selection sort fits its current label and shares Cancel selection’s 8px right inset. Keep labels on one line; column gaps reduce to 4px below 360px. Browsing-mode phone sort aligns with the left content edge. A toolbar with pagination leaves 16px before the first gift row. Mobile toolbar rows have a 4px gap, 12px separation below tabs and around the toolbar, and 12px first-row top padding. Keep the selection instruction available to screen readers. A bottom action bar shows the selected count, Clear, the next relevant status action and Other statuses. Its width follows the content column up to 1000px, with 16px clearance above mobile navigation. On phones the count and Clear share the first line, with status actions together below. Preserve focus visibility and enough scroll space to reveal the last row above the bar. Arrival filters leave 16px before the toolbar; the purchase tabs use an 8px bottom margin, the toolbar uses 8px block margins and the first gift row uses 8px top padding on desktop to keep the controls close to the list. Reviews use flat gift rows, a compact quantity summary and an Adjust quantities disclosure. Expanded fields retain native number controls, full labels and the existing fixed dialog footer. Update and Cancel share one row at every width; on phones Update fills the remaining space and Cancel keeps its intrinsic width. Recipient-sharing consequences appear before confirmation. Failures retain selection and edits; successful updates announce changes and restore focus.

Organize this gift groups independent wish-list and personal-occasion choices. When no list is available, show Personal occasion directly and omit the empty list picker. List-associated gifts keep list and derived event context visible, with a quieter Add a personal occasion disclosure. Saved occasions remain visible. Inline occasion creation retains the surrounding draft. Reuse existing text, fields, borders, spacing and light/dark colors.

### Reporting someone else’s purchase

Someone else bought this is a quiet ClipboardCheck text action below the paired Reserve gift and Offer to contribute controls. Fully covered gifts use the stage-neutral Already bought separately? disclosure, retaining factual reporting after explicit review. Reported purchases use flat divided rows with a semibold quantity/status, optional buyer attribution, and permitted reporter metadata. Correct uses a neutral pencil-and-text action and Withdraw uses a destructive document-with-X action, both with 44px targets; report history stays in a native disclosure. Your reports is a quieter link in the Buying header and uses the same rows for retained receipts.

The report dialog uses the shared fixed heading and footer, labeled quantity and buyer fields, and an explicit Review report step. Gift context precedes optional buyer identity. The reviewed quantity and disclosure stay together; duplicate and conflict confirmations are unchecked native checkbox rows. Review focuses its heading, Back preserves the draft, and stale saves require a new review. The primary action and Back or Cancel remain on one row with a 12px gap; on phones the primary fills available space while the secondary retains its natural width. Long gift and buyer names wrap.

Buying rows show a compact TriangleAlert, Possible duplicate gift and Review details. Keep explanation and acknowledgement in a focused dialog so the list stays scannable. After acknowledgement, the warning remains and View details reopens the explanation. Purchase and contribution forms retain inline guidance. Use the existing 14px supporting role, wrapping actions, warm theme variables and 44px targets. No new color, typography, shadow or animation system is introduced. Anonymous exchange coverage never acquires report-stage, identity or history decoration.

Claim purchase is a quiet text action available only to the linked buyer on report rows. Your reports separates purchases linked to the viewer from reports they submitted, using section headings and flat rows. Gift titles use a subordinate heading; a populated claims section uses a short inline empty message for absent submitted reports. Claimed rows replace the action with Manage purchase for the buyer and retain a read-only status for the reporter. Buying labels protected claims as Protected purchase and omits Share the cost.

The claim dialog reuses report-form spacing, fixed heading/footer and phone button sizing. Quantity is a read-only sentence. Purchase record chooses Create a purchase or Link an existing purchase; the latter lists only eligible matches and preserves amount/date. Optional total paid and date appear only with Spending enabled. Review focuses its heading, names the transfer and privacy consequences, and requires an unchecked whole-purchase confirmation. Back and stale-save recovery preserve entries. Loading, unavailable options and empty matches stay within the same dialog. No new visual tokens are introduced.

### Gift idea reuse

Copy gift idea and Change planned list use the shared fixed-heading, fixed-footer dialog. A subtle summary panel matches the selected-wish treatment, with muted recipient and current-list context above and below a semibold wrapping title. Each recipient has a labeled planned-list selector; archived choices retain an Archived suffix and No wish list remains available. Supporting explanations sit in flat text groups below a single divider, using 13px muted copy and semibold labels.

Review shows each recipient’s chosen list, whole-group details, the privacy or financial consequences, and explicit duplicate confirmation when needed. Back to choices preserves selections. The primary and Cancel actions stay on one row with a 12px gap; the primary fills remaining width on phones while Cancel retains its natural width. Reuse the established light/dark tokens and 44px controls. Loading, errors and stale reviews retain the dialog context.

### Spending and gift coordination refinements

Spending Person and group-event Occasion choices constrain each other through current participants plus authorized historical recipient allocations. Empty group labels disappear. Invalid saved pairs retain Occasion and reset Person with an explanation after authoritative loading.

Reveal after giving uses the authored open-palm heart at the existing icon sizes and 1.8px rounded stroke. Reserve gift and outlined Offer to contribute sit together below Quantity to reserve and stack on phones. A supporting sentence clarifies that offers neither reserve gifts nor send money. Fully covered gifts use neutral guidance beside shop links and a quiet factual-reporting disclosure. Protected purchase stages never change its wording or controls.

Awaiting acceptance rows use 17px gift titles, 14px muted recipients, emphasized amounts and lighter status text. View gift remains a 44px target in the theme accent color. Purchase-report text actions use 14px semibold type. Contribution-offer and purchase-report help text share 13px regular muted type with a 1.5 line height, preserving the 44px action targets. Reported purchases omits the first row's redundant top divider while retaining subsequent row separators.

### Money and gift cards

Gift type uses the existing labeled select for Item, Gift card and Money. Gift cards add Store or service and an optional Where to buy link. Monetary wishes offer an optional Goal amount; an empty goal welcomes any amount. Existing gifts retain their type and merchant. These editors use the ordinary paper fields, control borders and fixed dialog actions.

Details and planning dialogs share a goal caption followed by Given and permitted Planned totals. Amounts use the monetary-amount role with tabular figures; muted labels sit below at 0.875rem with the metadata gap. The totals wrap with the responsive section gap. The goal meter uses the monetary-meter token, with solid accent for Given and alternating control-border/soft diagonal stripes for Planned. Segments together never exceed the track width. Text states Goal met, Fully planned or the remaining amount; the decorative meter is hidden from assistive technology. Without a goal, omit the meter. Without permitted progress, show only the goal or Any amount welcome.

The detail section spans its content column with thin top and bottom dividers and controls-step block padding. Actions wrap with the related gap, retaining ordinary button targets. The first plan uses a primary action; existing plans use outlined Manage your gift and a text Plan another gift. Buying shows monetary plans in its existing open reservation rows, with recipient context, Planned and Given values, optional Card bought status, and an outlined Manage gift action.

Plan dialogs retain a fixed heading and Save gift plan footer around one scrolling body. Giving now previews the remaining Planned amount. Correction/cancellation uses the existing disclosure, Bought the card uses a native checkbox, and actual cost stays an optional Spending field. Off-list sharing starts unchecked and reveals an editable recipient-facing name plus the existing soft notice naming recipients, guardians, giver and Given value. Planned values and purchase costs remain outside that recipient review. Increased plans beyond a goal require an explicit checkbox; the warning adds no new color or alert treatment.

## Do's and Don'ts

### Do:

- Do use the approved horizontal or tagline artwork and its dark variant where the component supports it.
- Do keep recipient, gift title, price, and visible availability together.
- Do contain product images and retain accessible fallback names; compact cards show a gift icon, while Large photos retains the visible fallback label.
- Do keep active availability and other filters visible in the results summary when the filter dialog is closed.
- Do retain visible keyboard focus, named icon controls, reduced-motion behavior, and mobile safe-area padding.

### Don't:

- Don't reconstruct the logo lettering or substitute a display font for the approved artwork.
- Don't add shadows to ordinary gift cards or list rows.
- Don't use invented product photography or present demonstration fixtures as real gifts.
- Don't rely on color alone to explain availability or list privacy.


### Shared refinement details

Compact empty states leave 16px between supporting text and the next action. States without actions add no space. Gift report sections reduce compounded disclosure spacing to 16px before the following section and omit the last report row’s bottom padding.

Privacy popovers lead with the actual list mode. Surprise hides planning from recipients; See the plans exposes ordinary reservations, purchases and discussion; Reveal after giving reveals the gift name and permitted giver names after Given. Money and gift cards also reveal the Given value under the applicable recipient-sharing rules. Purchase prices, contribution amounts and private notes retain their restrictions. Configured summaries show their opening date and timezone, or their current availability. After-giving mode omits scheduled-summary copy. Exchange explanations describe the applicable separate reveal settings.
