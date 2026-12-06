import { describe, expect, it } from "vitest";
import {
  emptyState,
  type Actor,
  type Group,
  type Invitation,
  type List,
} from "../src/shared/model";
import { isAccountInvitation } from "../src/shared/invitations";
import {
  activateAccount,
  command,
  idempotent,
  noticeAllowed,
  signupAllowed,
  stamp,
  world,
} from "../src/server/domain";

function fixture() {
  const state = emptyState();
  const sender = { id: "sender", name: "Sender", email: "sender@example.test" };
  const other = { id: "other", name: "Other", email: "other@example.test" };
  const friend = { id: "friend", name: "Friend", email: "friend@example.test" };
  for (const actor of [sender, other])
    state.people.push({
      ...stamp(),
      userId: actor.id,
      name: actor.name,
      guardians: [],
    });
  const invite = (actor: Actor = sender, email = friend.email) =>
    command(state, actor, "invitations.create", { email }) as Invitation;
  return { state, sender, other, friend, invite };
}

describe("standalone invitations", () => {
  it("lets an ordinary user without groups invite a normalized email without sharing access", () => {
    const { state, sender, other, friend, invite } = fixture();
    const invitation = invite(sender, "  Friend@EXAMPLE.test  ");
    expect(invitation).toMatchObject({
      email: friend.email,
      invitedById: sender.id,
    });
    expect(invitation).not.toHaveProperty("groupId");
    expect(invitation).not.toHaveProperty("bootstrap");
    expect(Date.parse(invitation.expiresAt) - Date.now()).toBeGreaterThan(
      6.99 * 86400000,
    );
    expect(signupAllowed(state, friend.email)).toBe(true);
    expect(world(state, sender).invitations).toHaveLength(1);
    expect(world(state, other).invitations).toHaveLength(0);
    expect(noticeAllowed(state, state.notices[0])).toBe(true);

    const person = activateAccount(state, friend);
    expect(person.admin).toBe(false);
    expect(invitation.acceptedBy).toBe(friend.id);
    expect(noticeAllowed(state, state.notices[0])).toBe(false);
    expect(signupAllowed(state, friend.email)).toBe(false);
    expect(world(state, sender).invitations).toHaveLength(0);
    expect(world(state, friend).groups).toEqual([]);
    expect(world(state, friend).households).toEqual([]);
    expect(world(state, friend).people.map((p) => p.id)).toEqual([person.id]);
    expect(world(state, sender).people.some((p) => p.id === person.id)).toBe(
      false,
    );
    expect(activateAccount(state, friend).id).toBe(person.id);
  });

  it("requires an account and rejects attempts to grant membership or administrator status", () => {
    const { state, friend, sender, invite } = fixture();
    expect(() => invite(friend)).toThrow("Sign in");
    for (const extras of [
      { bootstrap: true },
      { groupId: stamp().id },
      { invitedById: friend.id },
    ])
      expect(() =>
        command(state, sender, "invitations.create", {
          email: friend.email,
          ...extras,
        }),
      ).toThrow();
    expect(state.invitations).toEqual([]);
    expect(() => invite(sender, "not-an-email")).toThrow();
  });

  it("rejects duplicate pending sends but replays the same mutation once", () => {
    const { state, sender, friend, invite } = fixture();
    const input = { email: friend.email };
    idempotent(
      state,
      sender,
      "account_invite_retry_01",
      "invitations.create",
      input,
    );
    expect(
      idempotent(
        state,
        sender,
        "account_invite_retry_01",
        "invitations.create",
        input,
      ),
    ).toMatchObject({ ok: true, replayed: true });
    expect(() => invite(sender, "FRIEND@example.test")).toThrow(
      "already have a pending invitation",
    );
    expect(state.invitations).toHaveLength(1);
    expect(state.notices).toHaveLength(1);
  });

  it.each(["cancelled", "expired"])(
    "prevents signup and delivery with a %s invitation and allows a replacement",
    (reason) => {
      const { state, sender, other, friend, invite } = fixture();
      const invitation = invite();
      expect(() =>
        command(state, other, "invitations.revoke", { id: invitation.id }),
      ).toThrow("not found");
      expect(() =>
        command(state, friend, "invitations.revoke", { id: invitation.id }),
      ).toThrow("not found");
      if (reason === "cancelled")
        command(state, sender, "invitations.revoke", { id: invitation.id });
      else invitation.expiresAt = new Date(Date.now() - 1).toISOString();
      expect(signupAllowed(state, friend.email)).toBe(false);
      expect(() => activateAccount(state, friend)).toThrow("active invitation");
      expect(noticeAllowed(state, state.notices[0])).toBe(false);
      expect(world(state, sender).invitations).toHaveLength(0);
      expect(invite().id).not.toBe(invitation.id);
    },
  );

  it("consumes all matching account invitations, including for an existing account, without accepting groups", () => {
    const { state, sender, other, friend, invite } = fixture();
    const first = invite();
    const second = invite(other);
    const group = command(state, sender, "groups.create", {
      name: "Friends",
    }) as Group;
    const groupInvitation = command(state, sender, "groups.invite", {
      groupId: group.id,
      email: friend.email,
    }) as Invitation;
    const person = activateAccount(state, friend);
    expect([first.acceptedBy, second.acceptedBy]).toEqual([
      friend.id,
      friend.id,
    ]);
    expect(groupInvitation.acceptedBy).toBeUndefined();
    const another = invite();
    const count = state.people.length;
    expect(activateAccount(state, friend).id).toBe(person.id);
    expect(another.acceptedBy).toBe(friend.id);
    expect(state.people).toHaveLength(count);
    expect(world(state, friend).groups).toHaveLength(0);
  });

  it("allows later membership in multiple groups without sharing existing private lists", () => {
    const { state, sender, friend, invite } = fixture();
    invite();
    const person = activateAccount(state, friend);
    const privateList = command(state, friend, "lists.create", {
      name: "Private wishes",
      ownerIds: [person.id],
      groupIds: [],
      mode: "surprise",
    }) as List;
    for (const name of ["Friends", "Birthday circle"]) {
      const group = command(state, sender, "groups.create", { name }) as Group;
      const shared = command(state, sender, "lists.create", {
        name,
        ownerIds: [state.people[0].id],
        groupIds: [group.id],
        mode: "surprise",
      }) as List;
      const invitation = command(state, sender, "groups.invite", {
        email: friend.email,
        groupId: group.id,
      }) as Invitation;
      expect(world(state, friend).lists.some((l) => l.id === shared.id)).toBe(
        false,
      );
      command(state, friend, "invitations.accept", { id: invitation.id });
      expect(world(state, friend).lists.some((l) => l.id === shared.id)).toBe(
        true,
      );
    }
    expect(world(state, friend).groups).toHaveLength(2);
    expect(world(state, friend).me.id).toBe(friend.id);
    expect(privateList.groupIds).toEqual([]);
    expect(
      world(state, sender).lists.some((l) => l.id === privateList.id),
    ).toBe(false);
  });

  it("preserves bootstrap activation and does not treat it as a standalone email invitation", () => {
    const { state, friend } = fixture();
    const bootstrap = {
      ...stamp(),
      email: friend.email,
      bootstrap: true,
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
    };
    state.invitations.push(bootstrap);
    expect(isAccountInvitation(bootstrap)).toBe(false);
    expect(activateAccount(state, friend).admin).toBe(true);
    expect(state.invitations[0].acceptedBy).toBe(friend.id);
  });
});

describe("family group invitation authorization", () => {
  function family() {
    const f = fixture();
    const group = command(f.state, f.sender, "groups.create", {
      name: "Family",
    }) as Group;
    group.memberIds.push(f.other.id);
    group.adminIds = [f.other.id];
    const invite = (email: string, by = f.sender, account?: Actor) =>
      command(
        f.state,
        by,
        "groups.invite",
        { groupId: group.id, email },
        account,
      ) as Invitation;
    const accept = (actor: Actor, invitation: Invitation) =>
      command(f.state, actor, "invitations.accept", { id: invitation.id });
    const deliverable = (invitation: Invitation) =>
      noticeAllowed(
        f.state,
        f.state.notices.find((n) => n.invitationId === invitation.id)!,
      );
    return { ...f, group, invite, accept, deliverable };
  }

  it("rejects new invitations for existing members, including approved requests", () => {
    const { state, group, sender, other, invite } = family();
    expect(() => invite(other.email.toUpperCase(), sender, other)).toThrow(
      "already belongs",
    );
    expect(() => invite(other.email, other)).toThrow("already belongs");
    const request = command(state, other, "groups.request-invitation", {
      groupId: group.id,
      email: other.email,
    }) as { id: string };
    expect(() =>
      command(
        state,
        sender,
        "groups.respond-invitation",
        {
          id: request.id,
          decision: "approve",
        },
        other,
      ),
    ).toThrow("already belongs");
    expect(state.invitations).toEqual([]);
  });

  it("revokes grants to and from a removed member while preserving unrelated grants", () => {
    const { state, group, sender, other, friend, invite, accept, deliverable } =
      family();
    const formerAddress = { ...other, email: "previous@example.test" };
    const incoming = invite(other.email);
    const alternate = invite(formerAddress.email);
    const outgoing = invite(friend.email, other);
    const unrelated = invite("newcomer@example.test");
    command(
      state,
      sender,
      "groups.remove",
      { groupId: group.id, userId: other.id },
      other,
    );
    expect(incoming.revoked).toBe(true);
    expect(outgoing.revoked).toBe(true);
    expect(deliverable(incoming)).toBe(false);
    expect(deliverable(outgoing)).toBe(false);
    expect(signupAllowed(state, outgoing.email)).toBe(false);
    expect(deliverable(unrelated)).toBe(true);
    expect(() => accept(other, incoming)).toThrow("Invitation not found");
    expect(() => accept(formerAddress, alternate)).toThrow(
      "Invitation not found",
    );
    expect(world(state, formerAddress).invitations).toEqual([]);
    expect(group.memberIds).not.toContain(other.id);

    const fresh = invite(formerAddress.email, sender, formerAddress);
    accept(formerAddress, fresh);
    expect(group.memberIds).toContain(other.id);
    expect(group.adminIds).not.toContain(other.id);
    expect(() => accept(friend, outgoing)).toThrow("Invitation not found");
  });

  it("rechecks current sender authority before delivery, signup and acceptance", () => {
    const { state, group, other, friend, invite, accept, deliverable } =
      family();
    const invitation = invite(friend.email, other);
    expect(deliverable(invitation)).toBe(true);
    group.adminIds = []; // Sender is still a member, but member invitations are disabled.
    expect(deliverable(invitation)).toBe(false);
    expect(signupAllowed(state, friend.email)).toBe(false);
    expect(world(state, friend).invitations).toEqual([]);
    expect(() => accept(friend, invitation)).toThrow("Invitation not found");
    expect(group.memberIds).not.toContain(friend.id);
    accept(friend, invite(friend.email)); // An authorized sender can replace it.
    expect(group.memberIds).toContain(friend.id);
  });

  it("requires reissuing legacy group grants without removal history", () => {
    const { state, group, friend, invite, accept, deliverable } = family();
    const legacy = invite(friend.email);
    delete legacy.groupRevision;
    expect(deliverable(legacy)).toBe(false);
    expect(signupAllowed(state, friend.email)).toBe(false);
    expect(() => accept(friend, legacy)).toThrow("Invitation not found");
    accept(friend, invite(friend.email));
    expect(group.memberIds).toContain(friend.id);
  });
});

describe("family-group invitation authority", () => {
  it("requires family authority to send or approve invitations", () => {
    const { state, sender, other, friend } = fixture();
    state.people[1].admin = true;
    const group = command(state, sender, "groups.create", {
      name: "Family",
    }) as Group;

    for (const email of [other.email, friend.email])
      expect(() =>
        command(state, other, "groups.invite", { groupId: group.id, email }),
      ).toThrow("approve an invitation");
    expect(state.invitations).toEqual([]);

    const requester = {
      id: "member",
      name: "Member",
      email: "member@example.test",
    };
    group.memberIds.push(requester.id);
    const request = command(state, requester, "groups.request-invitation", {
      groupId: group.id,
      email: other.email,
    }) as { id: string };
    const approval = { id: request.id, decision: "approve" };
    expect(() =>
      command(state, other, "groups.respond-invitation", approval),
    ).toThrow("Only a family admin");
    expect(state.invitations).toEqual([]);
    expect(request).toMatchObject({ status: "pending" });

    group.adminIds = [requester.id];
    command(state, requester, "groups.respond-invitation", approval);
    expect(group.memberIds).not.toContain(other.id);
    command(state, other, "invitations.accept", {
      id: state.invitations[0].id,
    });
    expect(group.memberIds).toContain(other.id);

    // App administration alone still does not make a joined member a family admin.
    expect(() =>
      command(state, other, "groups.invite", {
        groupId: group.id,
        email: friend.email,
      }),
    ).toThrow("approve an invitation");
  });

  it("blocks stale grants and lets a family admin replace them", () => {
    const { state, sender, other, friend } = fixture();
    state.people[1].admin = true;
    const group = command(state, sender, "groups.create", {
      name: "Family",
    }) as Group;

    // Existing records may have been created before family authority was required.
    const oldInvitations = [other, friend].map((invitee) => ({
      ...stamp(),
      groupId: group.id,
      email: invitee.email,
      invitedById: other.id,
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
    }));
    state.invitations.push(...oldInvitations);
    for (const [index, invitee] of [other, friend].entries()) {
      const old = oldInvitations[index];
      expect(signupAllowed(state, invitee.email)).toBe(false);
      expect(() =>
        command(state, invitee, "invitations.accept", { id: old.id }),
      ).toThrow("Invitation not found");
    }
    expect(() => activateAccount(state, friend)).toThrow("active invitation");
    expect(group.memberIds).toEqual([sender.id]);

    const replacement = command(state, sender, "groups.invite", {
      groupId: group.id,
      email: other.email,
    }) as Invitation;
    command(state, other, "invitations.accept", { id: replacement.id });
    expect(group.memberIds).toContain(other.id);
  });
});
