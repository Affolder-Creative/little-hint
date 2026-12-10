# Report purchases without owning them or revealing surprises

Store purchases reported by another shopper separately from reservations and personal spending. Reports count toward gift coverage and preserve correction history, but confer no buyer ownership, delivery obligation, or exchange-assignment authority. Require current shopping access, exclude actual recipients, and let the reporter or an eligible audience admin correct reports. Protected reports expose only anonymous coverage to ordinary shoppers and anonymous quantity maintenance to eligible admins; recipient summaries require both the scheduled date and exchange-reveal permission. Actual paid amounts and reporter/audit identities never become recipient disclosures.

This supersedes ADR 0008's activity-triggered gifting lock. Lock permanently when gift-shopping access first opens, including empty lists and managed-person/event lists already open at creation. The loss of post-sharing editing flexibility prevents hidden activity from creating an observable lock. Preserve previous locks and safe future reveal postponement. Once shopping opens, wish reuse uses Copy rather than an activity-dependent Move, revising that part of ADR 0011.

This revises ADR 0009 for recipients: archive/removal uses uniform permissions and outcomes, independently of hidden purchases, while private plans, factual history, and financial records survive. Hidden activity must not alter recipient-facing revisions, controls, counts, errors, or notifications. Reports may conflict with existing plans; preserve both facts, require renewed coverage review, and privately warn affected reservers and contributors. Never cancel plans, rewrite payments, merge reports by buyer name, or create spending from a report.

Implementation and acceptance are tracked in [issue #331](https://github.com/Affolder-Creative/little-hint/issues/331). Schema 24 introduces reports and the access-based lock; app and worker must upgrade together.

ADR 0014 extends this decision with an explicit whole-report claim by the linked buyer. Reports remain separate until that confirmation; a successful claim replaces their active coverage with an owned purchase and retains immutable report history.

ADR 0015 supersedes only the access-based gifting lock and its no-indirect-lock-signal rule, and adds reviewed app-admin policy overrides. All other report, recipient-removal and historical privacy protections remain in force.
