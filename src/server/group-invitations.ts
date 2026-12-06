import type { Group, Invitation, State } from "../shared/model";
import { invitationIsPending } from "../shared/invitations";
import { administersGroup } from "./domain-access";
import { memberInvitationsEnabled } from "./settings";

export function canInviteToGroup(s: State, group: Group, userId: string) {
  return (
    administersGroup(s, { id: userId, email: "", name: "" }, group) ||
    (group.memberIds.includes(userId) && memberInvitationsEnabled(s))
  );
}

export function activeInvitation(
  s: State,
  invitation: Invitation,
  recipientId?: string,
) {
  if (!invitationIsPending(invitation)) return false;
  if (!invitation.groupId) return true;
  const group = s.groups.find((g) => g.id === invitation.groupId);
  // Legacy grants lack the information needed to rule out an earlier removal.
  if (
    !group ||
    invitation.groupRevision === undefined ||
    !invitation.invitedById
  )
    return false;
  return (
    canInviteToGroup(s, group, invitation.invitedById) &&
    (!recipientId ||
      !Object.hasOwn(group.invitationRemovals ?? {}, recipientId) ||
      invitation.groupRevision >= group.invitationRemovals![recipientId])
  );
}
