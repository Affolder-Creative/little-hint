import type { Group, Invitation } from "./model";

export const isAccountInvitation = (invitation: Invitation): boolean =>
  !invitation.friendEntryId &&
  !!invitation.invitedById &&
  !invitation.groupId &&
  !invitation.bootstrap;

export const invitationIsPending = (invitation: Invitation): boolean =>
  !invitation.revoked &&
  !invitation.declined &&
  !invitation.acceptedBy &&
  Date.parse(invitation.expiresAt) > Date.now();

export const isFamilyAdmin = (group: Group, userId: string): boolean =>
  group.memberIds.includes(userId) &&
  (group.ownerId === userId || !!group.adminIds?.includes(userId));
