---
version: 1
slug: "src-client-groupevents-tsx"
primary_target: "src/client/GroupEvents.tsx"
related_targets:
  [
    "src/client/ListPolicyFields.tsx",
    "src/client/ListIndex.tsx",
    "src/client/Management.tsx",
  ]
---

# Group events

- Mode: Operate. Family organizers create an occasion once; recipients add their own wishes and all group members shop.
- Extend Little Hint's established visual system and list/settings composition. No new visual identity, generated imagery, or concept tournament. Reuse system type, warm theme tokens, flat divided rows, native dialogs, and 44px controls.
- Entry points: Group events alongside personal lists and group settings. Event details begin with name, note, privacy, and leader actions, followed by recipient rows. My lists remains the active navigation destination on event routes.
- Creation uses a focused form: group, event name/note, recipient checkboxes with Select all/Clear, then shared privacy and dates. Explain that selection creates lists, while membership grants shopping access. Empty selection disables creation. Editing permits removing all participants.
- Owners appoint event leaders. Leaders manage shared settings; recipients/guardians manage gifts. Managed lists identify the recipient and link to the event; individual settings/archive controls are absent. Removed participants retain archived rows and history.
- Keep light/dark and desktop/mobile behavior consistent. Preserve form input on errors, expose busy/error states, and label development fixtures. Do not display buying-progress counts, private activity, or hidden purchase details in event management.
- Direction contract: THESIS, organize one occasion and open distinct personal lists. OWN-WORLD, incumbent Little Hint colors/type and unboxed rows. STORY, select people, create lists, add wishes, shop. FIRST VIEWPORT, event heading/actions above participant links. FORM, a precisely scoped extension of existing rows/forms; no seed applies.

- My lists shows each event once, with “Shared with:”, a direct “Your wish list” link, other editable participant lists alphabetically inside “Other wish lists”, and separate Manage/View event controls. Hide the other-list menu when empty; managed profiles use the same menu. Standalone lists remain a separate section.
- Optional recipient priorities are independent of shared item order. Sorting is labeled; personal collection and viewer sort preferences persist across devices. Reordering uses a Save/Cancel dialog with drag handles and keyboard/touch move buttons.
- Active, Archived, and Trash are distinct. Removing an event archives and preserves its participant lists. Permanent event deletion detaches those lists as standalone archived lists while retaining owners, sharing, privacy, and reveal policy.
- Notification counts describe processed updates and sit apart from exchange actions.

- Event-created lists lead with recipient identity, with primary actions beside the title, followed by calendar/event name, description, a shared privacy/management row, and compact management guidance. Event pages keep the event name as their heading and use a single Event actions menu.
- Event index rows separate outlined participant-list destinations from header-level event management. Person-page list navigation uses divided rows. Gift-idea creation and browsing share a distinct supporting section below the item collection.

Managed people appear in event selectors only when explicitly shared with that group and backed by a manager who belongs to it. Selection creates their normal event wishlist. Removing profile sharing reconciles event eligibility and archives the removed participant's list; choosing them again restores the same list. Own-recipient event lists omit Your spending.

Event wish-list headers place the calendar beside the optional date, without an icon beside the event name. Reorder forms share a primary-first Save order / Cancel footer.

Event actions retains the ellipsis and includes View event, other wish lists with people icons, and permitted management actions. The event title and calendar icon open the event overview.

Event rows have Your wish list and Event actions. Other wish lists is one action inside Event actions that opens a searchable, scrollable picker. Never enumerate participant lists in the menu. Spending-to-collection separation is 24px on desktop and 20px on phones.

Authorized event managers may change gifting mode before activity; the review explicitly applies the change to every participant list. Once locked, show only Gifting mode can no longer be changed, without a cause, actor, count or timestamp. Reveal scheduling remains a separate restriction. Group-event calendar identity is unchanged.

## Gift history and wish reuse refinement

Participant counts open the existing accessible InfoHelp popover with alphabetical authorized names and bounded overflow. Phone and desktop tests cover keyboard opening, Escape dismissal and focus return.

Gifting mode stays editable after sharing until the first reservation, purchase or reported purchase; reveal scheduling keeps its separate lock. App-admin overrides use a separate reviewed dialog with reason, explicit recipient/schedule confirmations, and a generic notice for everyone with access. Keep the action at the end of collection menus and the primary/Cancel footer on one row. Stale gift actions retain entries and require explicit acknowledgement of the current mode.
