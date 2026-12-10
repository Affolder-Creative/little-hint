import {
  coManages,
  listCanEdit,
  listAudience,
  listCanManagePolicy,
} from "./co-management";
import { z } from "zod";
import { isListIconKey, type ListIconKey } from "../shared/list-icons";
import type { State, Actor, List } from "../shared/model";
import { listIsArchived } from "../shared/list-dates";

import { emitActivity } from "./activity";

import {
  fail,
  stamp,
  touch,
  text,
  id,
  ids,
  revision,
  listDates,
  checkSharedListPolicy,
  checkRevision,
} from "./domain-common";
import {
  controllers,
  controls,
  checkRecipients,
  checkGroups,
  archived,
  name,
  mode,
  reconcileAccess,
} from "./domain-access";

export const listActions = ["lists.create", "lists.accept", "lists.update"];
const iconKey = z
  .custom<ListIconKey>(isListIconKey, "Choose an available list icon.")
  .nullable()
  .optional();
export function listCommand(
  s: State,
  a: Actor,
  action: string,
  raw: unknown,
): unknown {
  const b = raw as Record<string, unknown>;
  switch (action) {
    case "lists.create": {
      const p = z
        .object({
          ...listDates,
          iconKey,
          name: text,
          ownerIds: ids.min(1),
          groupIds: ids,
          mode: z.enum(["surprise", "transparent", "after-giving"]),
          description: z.string().max(2000).default(""),
        })
        .parse(b);
      if (p.mode === "after-giving" && p.revealAfter)
        fail(400, "Reveal after giving cannot use a scheduled gift summary.");
      checkRecipients(s, a, p.ownerIds);
      if (
        p.ownerIds.some((id) =>
          s.friendEntries.some((f) => f.personId === id && !f.connectedAt),
        )
      )
        fail(400, "Friends must connect an account before owning a wish list.");
      const delegated =
        p.ownerIds.length === 1 && coManages(s, a, p.ownerIds[0]);
      if (delegated)
        listAudience(
          s,
          a,
          { ownerIds: p.ownerIds, pendingOwnerIds: [], groupIds: [] },
          p.groupIds,
        );
      else checkGroups(s, a, p.groupIds);
      const mine = p.ownerIds.filter(
        (id) => controls(s, a, id) || (delegated && coManages(s, a, id)),
      );
      if (!mine.length) fail(403, "Create a list for a profile you manage.");
      const pending = p.ownerIds.filter((id) => !mine.includes(id));
      if (p.revealExchangeGivers && !p.revealAfter)
        fail(400, "Choose a reveal date to reveal exchange givers.");
      if (pending.length && p.groupIds.length)
        fail(
          400,
          "Create the list without sharing it with a family group. Everyone on the list must accept shared ownership first.",
        );
      const l: List = {
        ...stamp(),
        ...p,
        ownerIds: mine,
        pendingOwnerIds: pending,
        modeLocked: false,
        revealPolicyLocked: p.groupIds.length > 0,
        archived: false,
        timeZone: p.timeZone ?? "UTC",
        revealExchangeGivers: p.revealExchangeGivers ?? false,
      };
      s.lists.push(l);
      emitActivity(
        s,
        "invitation",
        pending.flatMap((id) =>
          controllers(s.people.find((p) => p.id === id)!),
        ),
        { listId: l.id, action: "ownership-request", actorId: a.id },
      );
      return l;
    }
    case "lists.accept": {
      const p = z.object({ id }).parse(b);
      const l =
        s.lists.find(
          (l) =>
            l.id === p.id &&
            !l.deletedAt &&
            l.pendingOwnerIds.some((id) => controls(s, a, id)),
        ) ?? fail(404, "List invitation not found.");
      const mine = l.pendingOwnerIds.filter((id) => controls(s, a, id));
      l.ownerIds.push(...mine);
      l.pendingOwnerIds = l.pendingOwnerIds.filter((id) => !mine.includes(id));
      for (const i of s.items.filter((i) => i.listId === l.id)) {
        i.recipientIds = [...l.ownerIds];
        touch(i);
      }
      touch(l);
      return { ok: true };
    }
    case "lists.update": {
      const p = z
        .object({
          ...listDates,
          iconKey,
          id,
          revision,
          name: text,
          groupIds: ids,
          mode: z.enum(["surprise", "transparent", "after-giving"]),
          archived: z.boolean(),
          description: z.string().max(2000),
        })
        .parse(b);
      const l =
        s.lists.find(
          (l) => l.id === p.id && !l.deletedAt && listCanEdit(s, a, l),
        ) ?? fail(404, "List not found.");
      if (l.groupEventId)
        fail(403, "This list is managed through its group event.");
      checkRevision(l, p.revision);
      if (!listCanManagePolicy(s, a, l)) {
        for (const key of [
          "groupIds",
          "mode",
          "revealAfter",
          "revealExchangeGivers",
          "timeZone",
        ] as const)
          if (JSON.stringify(p[key] ?? l[key]) !== JSON.stringify(l[key]))
            fail(
              403,
              "Sharing and reveal settings remain with their authorized editors.",
            );
      } else listAudience(s, a, l, p.groupIds);
      checkSharedListPolicy(l, { ...l, ...p });
      if (l.pendingOwnerIds.length && p.groupIds.length)
        fail(
          409,
          "Wait for everyone to accept shared ownership before sharing this list with a family group.",
        );
      if (listIsArchived(l) && !p.archived) p.archiveAfter = null;
      if (l.mode !== p.mode) l.policyRevision = (l.policyRevision ?? 0) + 1;
      Object.assign(l, p, {
        revealPolicyLocked: l.revealPolicyLocked || p.groupIds.length > 0,
      });
      touch(l);
      reconcileAccess(s);
      return l;
    }
    default:
      fail(400, "Unknown action.");
  }
}
