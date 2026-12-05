# Whole-report claims transfer coverage and ownership

This extends ADR 0013: a purchase report creates no spending until its linked buyer explicitly claims it. Registration and profile management grant no purchase ownership. Only the signed-in account linked to the buyer profile, with current shopping access and no recipient role, can claim the entire report.

A claim atomically replaces report coverage with an owned purchase, or links one matching existing purchase without adding spending. The report remains immutable claimed history; subsequent purchase corrections belong to the buyer. Partial claims would need allocation and reversal rules, so this version accepts whole reports only.

Protected claims retain anonymous shopper views and private financial records without linking an exchange assignment. Recipient reveal requires both the list’s reveal date and exchange-reveal permission, including given-gift history. Claiming does not enable Spending; an unknown-price purchase can be reconciled when Spending is enabled later.

Tracked in [issue #334](https://github.com/Affolder-Creative/little-hint/issues/334). Schema 25 requires app and worker upgrades together; rollback after claims exist requires restoring the pre-upgrade database.
