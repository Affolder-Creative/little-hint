import { isFamilyAdmin } from "../shared/invitations";
import { Gift } from "lucide-react";
import { AdminGroupDetail } from "./AdminGroupDetail";
import {
  AppAdministrators,
  AdminGroups,
  FamilyAdministrators,
} from "./AdminRoles";
import {
  CoManagementSettings,
  RecoveredCoManagementDrafts,
} from "./CoManagement";
import { ArchivePrivacySettings } from "./ArchivePrivacySettings";
import { PriceRunReport } from "./PriceRunReport";
import { ActionMenu } from "./Management";
import { ProfileTakeovers } from "./ProfileTakeovers";
import { GroupInvitationRequests } from "./GroupInvitationRequests";
import { AdminProfiles } from "./AdminProfiles";
import { SpendingSettingsPanel } from "./Spending";
import type { AdminJobs } from "../shared/admin-jobs";
import { AdminJobFailures } from "./AdminJobFailures";
import { AdminPreferences } from "./AdminPreferences";
import { availableNotificationChannels } from "../shared/channel-availability";
import { SmsSettings } from "./SmsSettings";
import { smsNotificationDisclosure } from "../shared/sms";
import { InviteDialog, InvitationShare } from "./InvitationShare";
import { Invitations } from "./Invitations";
import { FollowingSettings } from "./FollowSettings";
import type { AdminServiceStatus } from "../shared/admin-services";
import { AdminUsage } from "./AdminUsage";
import { KyleSignature } from "./KyleSignature";
import { AccountEmail } from "./AccountEmail";
import { ProfileEditor } from "./ProfileEditor";
import {
  FollowButton,
  NotificationTopics,
  NotificationDetails,
  PushSetup,
  clearPushBinding,
  capturePushBinding,
} from "./Notifications";
import { SettingsNavigation, settingsSections } from "./SettingsNavigation";
import { AccountClosure } from "./AccountClosure";
import { Confirm } from "./Confirm";
import { familyGroupLabel } from "../shared/households";
import { AccountInvitations } from "./AccountInvitations";
import { HouseholdSettings } from "./Households";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import {
  Plus,
  ExternalLink,
  Heart,
  LogOut,
  KeyRound,
  Pencil,
  Trash2,
  UserRoundMinus,
  ArrowRightLeft,
  Mail,
} from "lucide-react";
import type { World } from "../shared/model";
import {
  api,
  authClient,
  clearPersonalData,
  currentBrowserSession,
  capturePersonalDataSnapshot,
} from "./api";
import { useApp } from "./context";
import { Avatar, Form, Field, Header, Logo } from "./components";
import { GroupForm, GiftForm, value, getDrafts, draftKey } from "./forms";
import { AccountExport } from "./AccountExport";
import { Install } from "./pwa";
import { GroupEventSettings } from "./GroupEvents";
import { Action } from "./Action";
import { formatDateTime } from "./copy";
export default function SettingsPage({
  theme,
  setTheme,
}: {
  theme: string;
  setTheme: (v: string) => void;
}) {
  const { world, open, mutate, close, toast, dark } = useApp();
  const channels = availableNotificationChannels(world);
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const requestedSection = params.get("section");
  const section = settingsSections.some(
    (s) =>
      s.id === requestedSection &&
      (s.id !== "admin" || world.me.admin) &&
      (s.id !== "spending" || world.spendingAvailable !== false),
  )
    ? requestedSection!
    : "profile";
  const selectedGroup =
    world.groups.find((g) => g.id === params.get("group")) ?? world.groups[0];
  const groupView = ["members", "households", "events"].includes(
    params.get("view") ?? "",
  )
    ? params.get("view")!
    : "members";
  const groupDestination = (view: string) => {
    const next = new URLSearchParams(params);
    next.set("section", "groups");
    next.set("view", view);
    if (selectedGroup) next.set("group", selectedGroup.id);
    return `?${next}`;
  };
  const pendingGroupRequests =
    world.invitations.filter(
      (i) => !!i.groupId && i.email === world.me.email.toLowerCase(),
    ).length + world.links.filter((l) => l.kind === "ownership").length;
  const pendingCoManagement =
    world.coManagement?.arrangements.filter(
      (r) =>
        r.status === "pending" &&
        r.requestedBy !== world.me.id &&
        (r.ownerId === world.me.id || r.helperId === world.me.id),
    ).length ?? 0;
  const [notificationSaved, setNotificationSaved] = useState(false);
  const [draftsEnabled, setDraftsEnabled] = useState(
    !!localStorage.getItem(`little-hint:draft-optin:${world.me.id}`),
  );
  const [drafts, setDrafts] = useState(getDrafts(world.me.id));
  useEffect(() => {
    const refresh = () => setDrafts(getDrafts(world.me.id));
    window.addEventListener("little-hint:drafts-changed", refresh);
    return () =>
      window.removeEventListener("little-hint:drafts-changed", refresh);
  }, [world.me.id]);
  const [deletedDraft, setDeletedDraft] = useState<
    ReturnType<typeof getDrafts>[number] | null
  >(null);
  const disableDrafts = () => {
    localStorage.removeItem(`little-hint:draft-optin:${world.me.id}`);
    localStorage.removeItem(draftKey(world.me.id));
    setDraftsEnabled(false);
    setDrafts([]);
    setDeletedDraft(null);
  };
  const mine = world.people.filter(
    (p) => p.userId === world.me.id || p.guardians.includes(world.me.id),
  );
  return (
    <>
      <Header
        title="Settings"
        description="Manage your account, family groups, and preferences."
      />
      <div className="settings-layout" data-section={section}>
        <SettingsNavigation
          section={section}
          admin={world.me.admin}
          pendingRequests={pendingGroupRequests}
          spendingAvailable={world.spendingAvailable !== false}
        />
        {/* Keep panels mounted so switching sections preserves unsaved form values. */}
        <div className="settings-content">
          {section === "spending" && <SpendingSettingsPanel />}
          {section === "co-management" && (
            <section
              className="settings-section"
              aria-labelledby="settings-co-management-title"
            >
              <CoManagementSettings />
            </section>
          )}
          {pendingCoManagement > 0 && section !== "co-management" && (
            <p className="notice">
              <Link to="?section=co-management">
                Review {pendingCoManagement} pending co-management{" "}
                {pendingCoManagement === 1 ? "request" : "requests"}
              </Link>
            </p>
          )}
          {pendingGroupRequests > 0 && section !== "groups" && (
            <p className="notice">
              <Link to="?section=groups">
                Review {pendingGroupRequests} pending family-group{" "}
                {pendingGroupRequests === 1 ? "request" : "requests"}
              </Link>
            </p>
          )}
          <section
            hidden={section !== "invitations"}
            className="settings-section"
            aria-labelledby="settings-invitations-title"
          >
            <AccountInvitations />
          </section>
          <section
            className="settings-section"
            hidden={section !== "profile"}
            aria-labelledby="settings-profile-title"
          >
            <h2 id="settings-profile-title">Profile &amp; appearance</h2>
            <p>Edit your details and the profiles you manage.</p>
            {mine.map((p) => (
              <div className="setting-row profile-setting-row" key={p.id}>
                <Avatar name={p.name} small />
                <div>
                  <strong>{p.name}</strong>
                  <p>{p.userId ? "Your account" : "Managed profile"}</p>
                </div>
                <div className="profile-setting-actions">
                  <ActionMenu name={p.name} label="Actions">
                    <button
                      className="button secondary"
                      aria-label={`Edit profile for ${p.name}`}
                      onClick={() =>
                        open("Edit profile", <ProfileEditor personId={p.id} />)
                      }
                    >
                      <Pencil size={16} aria-hidden="true" /> Edit profile
                    </button>
                    <button
                      className="text-button"
                      aria-label={`Gift preferences for ${p.name}`}
                      onClick={() =>
                        open(
                          "Edit profile",
                          <ProfileEditor
                            personId={p.id}
                            initialTab="preferences"
                          />,
                        )
                      }
                    >
                      <Gift size={16} aria-hidden="true" /> Gift preferences
                    </button>
                    {!p.userId &&
                      (p.managedOwnerId ?? p.guardians[0]) === world.me.id && (
                        <button
                          className="text-button"
                          onClick={() =>
                            open(
                              "Let them manage their profile",
                              <Form
                                submit="Invite to take over"
                                onSubmit={async (f) => {
                                  await mutate("people/link", {
                                    id: p.id,
                                    email: value(f, "email"),
                                  });
                                  close();
                                  toast(
                                    "Invitation ready. They can accept it in Settings after signing in.",
                                  );
                                }}
                              >
                                <Field label="Email they use to sign in">
                                  <input type="email" name="email" required />
                                </Field>
                                <p>
                                  They must verify this email and accept in
                                  Settings. You will stop managing their profile
                                  when they accept. Invite them to the family
                                  group separately if needed.
                                </p>
                              </Form>,
                            )
                          }
                        >
                          <Mail size={16} aria-hidden="true" /> Invite to take
                          over
                        </button>
                      )}
                  </ActionMenu>
                </div>
              </div>
            ))}
            {world.links
              .filter((l) => l.kind === "profile" && l.email === world.me.email)
              .map((l) => (
                <div className="notice" key={l.id}>
                  <p>
                    Take over this profile:{" "}
                    <strong>
                      {l.targetName ?? "Profile no longer available"}
                    </strong>
                    . Requested by{" "}
                    {l.requesterName ?? "the person managing this profile"} for{" "}
                    {l.email}. Expires{" "}
                    {new Date(l.expiresAt).toLocaleDateString()}.
                  </p>
                  {l.email === world.me.email && (
                    <Form
                      submit="Accept and take over"
                      onSubmit={async (data) => {
                        await mutate("links/accept", {
                          id: l.id,
                          preferenceSource: data.get("preferenceSource"),
                        });
                        toast(
                          "Profile taken over. Family-group invitations are separate.",
                        );
                      }}
                    >
                      <p>
                        Your account name stays unchanged. Existing wish lists
                        and gift history move to your account. The current
                        guardian will stop managing this profile.
                      </p>
                      <Field label="Gift preferences to keep if both profiles have details">
                        <select name="preferenceSource" defaultValue="account">
                          <option value="account">
                            My account's preferences
                          </option>
                          <option value="managed">
                            The managed profile's preferences
                          </option>
                        </select>
                      </Field>
                    </Form>
                  )}
                </div>
              ))}
            <ProfileTakeovers />
            <Field label="Appearance">
              <select value={theme} onChange={(e) => setTheme(e.target.value)}>
                <option value="system">Follow this device</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </Field>
            <ArchivePrivacySettings />
          </section>
          <section
            className="settings-section family-groups-section"
            hidden={section !== "groups"}
            aria-labelledby="settings-groups-title"
          >
            <div className="section-heading">
              <h2 id="settings-groups-title">Family groups</h2>
              {world.canCreateGroups !== false && (
                <button
                  className="text-button"
                  onClick={() =>
                    open(
                      "Create a family group",
                      <GroupForm
                        onCreated={(id) =>
                          setParams({
                            section: "groups",
                            group: id,
                            view: "members",
                          })
                        }
                      />,
                    )
                  }
                >
                  <Plus size={16} />
                  Create family group
                </button>
              )}
            </div>
            {!selectedGroup && (
              <p className="muted">
                A family group brings friends or family together to share wish
                lists and plan gifts. You can belong to more than one.
              </p>
            )}
            {!!world.invitations.some(
              (i) => !!i.groupId && i.email === world.me.email.toLowerCase(),
            ) && <Invitations />}
            {world.links
              .filter((l) => l.kind === "ownership")
              .map((l) => (
                <div className="notice" key={l.id}>
                  <p>
                    Take ownership of{" "}
                    <strong>
                      {l.targetName ?? "Family group no longer available"}
                    </strong>
                    . Requested by {l.requesterName ?? "the group owner"} for{" "}
                    {l.email}. Expires{" "}
                    {new Date(l.expiresAt).toLocaleDateString()}.
                  </p>
                  {(l.email === world.me.email || l.userId === world.me.id) && (
                    <Action
                      onClick={() => mutate("links/accept", { id: l.id })}
                    >
                      Accept ownership
                    </Action>
                  )}
                </div>
              ))}
            {selectedGroup && world.groups.length > 1 && (
              <Field label="Family group">
                <select
                  value={selectedGroup.id}
                  onChange={(e) => {
                    const next = new URLSearchParams(params);
                    next.set("section", "groups");
                    next.set("group", e.target.value);
                    setParams(next);
                  }}
                >
                  {world.groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {familyGroupLabel(g, world)}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {!selectedGroup && (
              <p>
                {world.canCreateGroups === false
                  ? "No family groups yet. Ask an app administrator to create one, or accept an invitation."
                  : "No family groups yet. Create one or accept an invitation to get started."}
              </p>
            )}
            {world.groups.map((g) => (
              <div
                className="group-settings"
                key={g.id}
                data-group-id={g.id}
                hidden={g.id !== selectedGroup?.id}
              >
                <div className="selected-group-heading">
                  <h3>{familyGroupLabel(g, world)}</h3>
                  <span>
                    {g.ownerId === world.me.id
                      ? "You own this group"
                      : g.canAdminister
                        ? "You administer this group"
                        : "You’re a member"}
                  </span>
                  <FollowButton target="group" targetId={g.id} compact />
                </div>
                <div className="group-settings-controls">
                  <nav
                    className="group-settings-nav"
                    aria-label="Family group settings"
                  >
                    {[
                      ["members", "Members"],
                      ["households", "Households"],
                      ["events", "Events"],
                    ].map(([id, label]) => (
                      <Link
                        key={id}
                        to={groupDestination(id)}
                        aria-current={groupView === id ? "page" : undefined}
                      >
                        {label}
                      </Link>
                    ))}
                  </nav>
                </div>
                <div hidden={groupView !== "households"}>
                  <HouseholdSettings group={g} />
                </div>
                <div hidden={groupView !== "events"}>
                  <GroupEventSettings group={g} />
                </div>
                <div hidden={groupView !== "members"}>
                  <h4>Members &amp; invitations</h4>
                  <p className="muted">
                    Members can access lists shared with this family group.
                  </p>
                  <FamilyAdministrators group={g} />
                  <GroupInvitationRequests group={g} />
                  <div className="member-list">
                    {g.memberIds.map((uid) => {
                      const person = world.people.find((p) => p.userId === uid);
                      return (
                        <div key={uid}>
                          <Avatar name={person?.name ?? "Member"} small />
                          <span>
                            {person?.name ?? "Member"}
                            {uid === g.ownerId
                              ? " · Owner"
                              : g.adminIds?.includes(uid)
                                ? " · Family admin"
                                : g.eventLeaderIds?.includes(uid)
                                  ? " · Event leader"
                                  : ""}
                          </span>
                          {g.canAdminister && uid !== g.ownerId && (
                            <ActionMenu name={person?.name ?? "Member"}>
                              {g.ownerId === world.me.id && (
                                <button
                                  className="text-button"
                                  aria-label={`Transfer ownership to ${person?.name ?? "member"}`}
                                  onClick={() =>
                                    open(
                                      "Transfer family-group ownership",
                                      <Form
                                        submit="Request transfer"
                                        onSubmit={async (f) => {
                                          await mutate("groups/transfer", {
                                            groupId: g.id,
                                            userId: uid,
                                            email: value(f, "email"),
                                          });
                                          close();
                                        }}
                                      >
                                        <p>
                                          Transfer <strong>{g.name}</strong> to{" "}
                                          <strong>
                                            {person?.name ?? "this member"}
                                          </strong>
                                          .
                                        </p>
                                        <Field label="New owner’s verified email">
                                          <input
                                            type="email"
                                            name="email"
                                            required
                                          />
                                        </Field>
                                        <p>
                                          The new owner must accept in Settings
                                          before ownership changes.
                                        </p>
                                      </Form>,
                                    )
                                  }
                                >
                                  <ArrowRightLeft
                                    size={16}
                                    aria-hidden="true"
                                  />{" "}
                                  Transfer ownership
                                </button>
                              )}
                              <button
                                className="text-button danger menu-destructive"
                                aria-label={`Remove ${person?.name ?? "member"} from family group`}
                                onClick={() =>
                                  open(
                                    "Remove this member?",
                                    <Confirm
                                      label="Remove member"
                                      onConfirm={() =>
                                        mutate("groups/remove", {
                                          groupId: g.id,
                                          userId: uid,
                                        })
                                      }
                                    >
                                      Their account will remain. They will lose
                                      access through this family group. If they
                                      can no longer see an item, any unpurchased
                                      quantity they reserved will become
                                      available to others.
                                    </Confirm>,
                                  )
                                }
                              >
                                <UserRoundMinus size={16} aria-hidden="true" />
                                Remove
                              </button>
                            </ActionMenu>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {isFamilyAdmin(g, world.me.id) ? (
                    <>
                      <button
                        className="button secondary small"
                        onClick={() =>
                          open(
                            `Invite someone to ${familyGroupLabel(g, world)}`,
                            <InviteDialog groupId={g.id} />,
                          )
                        }
                      >
                        <Mail size={16} />
                        Invite someone
                      </button>
                      {world.invitations
                        .filter((i) => i.groupId === g.id)
                        .map((i) => (
                          <div className="invitation-row" key={i.id}>
                            <div className="invitation-info">
                              {i.email} · Pending
                            </div>
                            <div className="invitation-actions">
                              <InvitationShare invitationId={i.id} />
                              <Action
                                secondary
                                onClick={() =>
                                  mutate("invitations/revoke", { id: i.id })
                                }
                              >
                                Cancel invitation
                              </Action>
                            </div>
                          </div>
                        ))}
                    </>
                  ) : (
                    <button
                      className="text-button"
                      onClick={() =>
                        open(
                          "Leave this family group?",
                          <Confirm
                            label="Leave family group"
                            onConfirm={() =>
                              mutate("groups/remove", {
                                groupId: g.id,
                                userId: world.me.id,
                              })
                            }
                          >
                            You’ll lose access to lists shared only through this
                            family group.
                          </Confirm>,
                        )
                      }
                    >
                      Leave family group
                    </button>
                  )}
                </div>
              </div>
            ))}
          </section>
          <section
            className="settings-section notification-settings"
            onChangeCapture={() => setNotificationSaved(false)}
            hidden={section !== "notifications"}
            aria-labelledby="settings-notifications-title"
          >
            <h2 id="settings-notifications-title">Notifications</h2>
            <p>
              Your inbox keeps relevant updates. Choose where else to receive
              them.
            </p>
            <Form
              submit="Save notification preferences"
              onSubmit={async (f) => {
                await mutate("preferences", {
                  notificationDetails: Object.fromEntries(
                    channels
                      .filter((c) => c !== "sms")
                      .map((c) => [c, f.get(`details-${c}`) === "on"]),
                  ),
                  email: f.get("email") === "on",
                  ...(world.telegram?.available
                    ? { telegram: f.get("telegram") === "on" }
                    : {}),
                  ...(world.sms?.available
                    ? {
                        sms: f.get("sms") === "on",
                        smsConsentAcknowledged: f.get("sms") === "on",
                      }
                    : {}),
                  events: [
                    ...new Set(
                      channels
                        .filter((c) => c !== "push")
                        .flatMap((channel) => f.getAll(`${channel}Events`)),
                    ),
                  ],
                  pushEvents: f.getAll("pushEvents"),
                  channelEvents: Object.fromEntries(
                    channels
                      .filter((c) => c !== "push")
                      .map((c) => [c, f.getAll(`${c}Events`)]),
                  ),
                  recipientUpdates: f.get("recipientUpdates") === "on",
                });
                setNotificationSaved(true);
              }}
            >
              <fieldset className="choice-group notification-delivery">
                <legend>Delivery channels</legend>
                <div className="delivery-channel">
                  <label className="check">
                    <input
                      type="checkbox"
                      name="email"
                      defaultChecked={world.preferences.email}
                    />
                    Email
                  </label>
                  <span className="muted">{world.me.email}</span>
                </div>
                {world.telegram?.available && (
                  <div className="delivery-channel">
                    <label className="check">
                      <input
                        type="checkbox"
                        name="telegram"
                        defaultChecked={world.preferences.telegram}
                        disabled={!world.preferences.chatId}
                      />
                      Telegram{" "}
                      {world.preferences.chatId ? "· Linked" : "· Not linked"}
                    </label>
                    {!world.preferences.chatId && <TelegramSetup />}
                  </div>
                )}
                {world.sms?.available && (
                  <div className="delivery-channel">
                    <label className="check">
                      <input
                        type="checkbox"
                        name="sms"
                        defaultChecked={world.preferences.sms}
                        disabled={
                          !world.sms?.available ||
                          !world.preferences.phoneVerified ||
                          world.preferences.smsOptOut
                        }
                      />
                      Text messages{" "}
                      {world.preferences.phoneVerified
                        ? `· ${world.preferences.phone}`
                        : "· Not verified"}
                    </label>
                    <p className="muted">
                      {smsNotificationDisclosure(world.sms?.dailyLimit ?? 2)}
                    </p>
                    <button
                      type="button"
                      className="text-button"
                      onClick={() =>
                        open("Phone & SMS sign-in", <SmsSettings />)
                      }
                    >
                      Manage phone & SMS sign-in
                    </button>
                    <p className="muted">
                      SMS sign-in: {world.preferences.smsLogin ? "On" : "Off"}.
                      Verifying a phone does not enable recurring updates.
                    </p>
                    {world.preferences.smsOptOut && (
                      <p className="muted">
                        Text updates are turned off. Reply START to the sender
                        to allow delivery again, then explicitly enable text
                        updates here. Email and passkeys remain available.
                      </p>
                    )}
                  </div>
                )}
                <PushSetup />
              </fieldset>
              <NotificationTopics />
              <NotificationDetails />
              <label className="check">
                <input
                  type="checkbox"
                  name="recipientUpdates"
                  defaultChecked={world.preferences.recipientUpdates ?? false}
                />
                Notify me about gifts for me on lists set to See the plans
              </label>
              <p className="muted">
                Buying plans stay hidden on lists set to Keep it a surprise.
                External alerts show wish-list details only when you enable
                previews. Your inbox shows only updates you can access.
              </p>
            </Form>
            {notificationSaved && (
              <p role="status">Notification preferences saved.</p>
            )}
            <FollowingSettings />
          </section>
          <section
            className="settings-section"
            hidden={section !== "device"}
            aria-labelledby="settings-device-title"
          >
            <h2 id="settings-device-title">Device &amp; drafts</h2>
            <Install manual />
            <label className="check">
              <input
                type="checkbox"
                checked={draftsEnabled}
                onChange={(e) => {
                  if (e.target.checked) {
                    localStorage.setItem(
                      `little-hint:draft-optin:${world.me.id}`,
                      "yes",
                    );
                    setDraftsEnabled(true);
                  } else {
                    const count = getDrafts(world.me.id).length;
                    if (count)
                      open(
                        "Delete saved drafts?",
                        <Confirm
                          label="Delete drafts and turn off"
                          allowOffline
                          onConfirm={async () => disableDrafts()}
                        >
                          Turning off personal drafts permanently deletes{" "}
                          {count} saved {count === 1 ? "draft" : "drafts"} on
                          this device. Keep this setting on to retain them.
                        </Confirm>,
                      );
                    else disableDrafts();
                  }
                }}
              />
              Save wish-list drafts on this device
            </label>
            <p className="muted">
              Only your own draft titles, links, and notes are stored offline.
              Turning this off deletes saved drafts. Signing out clears them.
              Shared lists and purchases stay online.
            </p>
            {deletedDraft && (
              <p role="status">
                Deleted “{deletedDraft.title}”.{" "}
                <button
                  className="text-button"
                  onClick={() => {
                    const current = getDrafts(world.me.id);
                    const restored = current.some(
                      (d) => d.id === deletedDraft.id,
                    )
                      ? current
                      : [...current, deletedDraft];
                    localStorage.setItem(
                      draftKey(world.me.id),
                      JSON.stringify(restored),
                    );
                    setDrafts(restored);
                    setDeletedDraft(null);
                  }}
                >
                  Undo deletion
                </button>
              </p>
            )}
            {draftsEnabled && !drafts.length && (
              <p className="notice">
                No drafts saved on this device. When you are offline, save an
                item for your own wish list and add it after reconnecting.
              </p>
            )}
            {drafts.map((d) => (
              <div className="setting-row" key={d.id}>
                <div>
                  <strong>{d.title}</strong>
                  <p>Draft saved {new Date(d.savedAt).toLocaleDateString()}</p>
                </div>
                <button
                  className="text-button"
                  onClick={() =>
                    open("Review personal draft", <GiftForm draft={d} />)
                  }
                >
                  Review & add
                </button>
                <button
                  className="icon-button"
                  aria-label={`Delete draft ${d.title}`}
                  onClick={() => {
                    const rows = getDrafts(world.me.id).filter(
                      (x) => x.id !== d.id,
                    );
                    setDeletedDraft(d);
                    localStorage.setItem(
                      draftKey(world.me.id),
                      JSON.stringify(rows),
                    );
                    setDrafts(rows);
                  }}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </section>
          <div hidden={section !== "device"}>
            {section === "device" && <RecoveredCoManagementDrafts />}
            <AccountExport />
          </div>
          <div hidden={section !== "security"}>
            <Security />
          </div>
          {world.me.admin && (
            <div hidden={section !== "admin"}>
              <Admin />
            </div>
          )}
          <section
            className="settings-section settings-about"
            hidden={section !== "about"}
            aria-labelledby="settings-about-title"
          >
            <h2 id="settings-about-title">About Little Hint</h2>
            <Logo dark={dark} />
            <p>Gift ideas, shared thoughtfully.</p>
            <div className="about-story">
              <p>
                Little Hint started with Mom asking the same Christmas question
                every year: “What do you boys want?” My brother and I were
                reliably unhelpful. Money? Maybe a gift card? Mom was
                understandably over it.
              </p>
              <p>
                Eventually, our family started sharing a note full of gift
                ideas. It helped with the shopping, but over the years, some of
                the surprise went missing.
              </p>
              <p>
                So I made Little Hint: a place to give your people a few good
                ideas and leave a little mystery under the tree. This one’s for
                you, Mom.
              </p>
              <KyleSignature />
            </div>
            <section
              className="about-support"
              aria-labelledby="about-support-title"
            >
              <h3 id="about-support-title">A little hint from me...</h3>
              <p>
                If Little Hint has made your gift-giving easier, here's
                something on my wish list: coffee. Just coffee. ツ
              </p>
              <a
                className="button secondary"
                href="https://buymeacoffee.com/k.affolder"
                target="_blank"
                rel="noopener noreferrer"
              >
                <Heart size={17} aria-hidden="true" />
                Buy me a coffee
              </a>
            </section>
            <p className="creator-credit">Created by Affolder Creative</p>
            <p className="muted">Version {__APP_VERSION__}</p>
          </section>
          {section === "security" && <AccountClosure />}
          <section
            className="settings-sign-out"
            id="settings-sign-out"
            tabIndex={-1}
          >
            <h2>Sign out</h2>
            <p>
              Your account and saved wish lists are kept. Signing out deletes
              personal drafts and cached product photos saved on this device.
            </p>
            <Action
              secondary
              onClick={async () => {
                const sessionId = currentBrowserSession();
                const snapshot = capturePersonalDataSnapshot();
                const pushBinding = capturePushBinding();
                const result = await authClient.signOut();
                if (result.error)
                  throw new Error(
                    "We could not complete this account action. Check your connection and try again.",
                  );
                const cleared = clearPersonalData(sessionId, snapshot);
                await clearPushBinding(pushBinding).catch(() => {});
                if ((await cleared) && currentBrowserSession() === null) {
                  client.clear();
                  location.assign("/");
                } else await client.invalidateQueries({ queryKey: ["world"] });
              }}
            >
              <LogOut size={17} />
              Sign out
            </Action>
          </section>
        </div>
      </div>
    </>
  );
}
function TelegramSetup() {
  const { open, close, toast } = useApp();
  const client = useQueryClient();
  return (
    <Action
      secondary
      onClick={async () => {
        const result = await api<{ url: string }>("channels/telegram", {});
        open(
          "Link Telegram",
          <>
            <p>
              Open your personal bot link and tap Start. This link expires in 15
              minutes and can be used once.
            </p>
            <a
              className="button"
              href={result.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open Telegram <ExternalLink size={16} />
            </a>
            <p>
              Return here after tapping Start to check the connection. If the
              link expires, close this dialog and choose Link Telegram again.
            </p>
            <Action
              secondary
              onClick={async () => {
                const latest = await api<World>("world");
                if (!latest.preferences.chatId)
                  throw new Error(
                    "Telegram is not linked yet. Tap Start in the bot, then check again.",
                  );
                await client.invalidateQueries({ queryKey: ["world"] });
                close();
                toast(
                  "Telegram linked. Choose your notification preferences and save them.",
                );
              }}
            >
              Check Telegram connection
            </Action>
          </>,
        );
      }}
    >
      Link Telegram
    </Action>
  );
}
function PasskeyLabelForm({
  passkey,
  onSaved,
}: {
  passkey?: { id: string; name?: string | null };
  onSaved: () => Promise<void>;
}) {
  return (
    <Form
      submit={passkey ? "Save name" : "Create passkey"}
      onSubmit={async (form) => {
        const name = value(form, "name").trim();
        if (!name || name.length > 80)
          throw new Error("Use a name between 1 and 80 characters.");
        const result = passkey
          ? await authClient.passkey.updatePasskey({ id: passkey.id, name })
          : await authClient.passkey.addPasskey({ name });
        if (result?.error)
          throw new Error(
            "We could not save this passkey. Try again, or use an email code to sign in.",
          );
        if (!result?.data)
          throw new Error("Passkey setup was not completed. Try again.");
        await onSaved();
      }}
    >
      <Field
        label="Passkey name"
        hint="A name to recognize it in Little Hint, such as 1Password or Work laptop."
      >
        <input
          name="name"
          required
          maxLength={80}
          defaultValue={passkey?.name || "Little Hint"}
          autoComplete="off"
          autoFocus
        />
      </Field>
      <p className="muted">
        This label helps you recognize the passkey in Little Hint. Your password
        manager chooses its own item title, which you can rename there.
      </p>
    </Form>
  );
}
function sessionName(agent?: string | null) {
  const ua = agent ?? "";
  const browser = /Edg/.test(ua)
    ? "Edge"
    : /Firefox|FxiOS/.test(ua)
      ? "Firefox"
      : /Chrome|CriOS/.test(ua)
        ? "Chrome"
        : /Safari/.test(ua)
          ? "Safari"
          : "Browser";
  const device = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Windows/.test(ua)
          ? "Windows"
          : /Macintosh/.test(ua)
            ? "Mac"
            : /Linux/.test(ua)
              ? "Linux"
              : "unknown device";
  return `${browser} on ${device}`;
}
class FreshSignInRequiredError extends Error {}
function Security() {
  const passkeysRef = useRef<HTMLElement>(null);
  const removedPasskey = useRef<{ id: string; index: number } | null>(null);
  const { open, close, toast } = useApp();
  const client = useQueryClient();
  const current = useQuery({
    queryKey: ["current-session"],
    queryFn: async () => {
      const result = await authClient.getSession();
      if (result.error)
        throw new Error(
          "We could not complete this account action. Check your connection and try again.",
        );
      return result.data;
    },
  });
  const sessions = useQuery({
    queryKey: ["sessions"],
    retry: (failureCount, error) =>
      !(error instanceof FreshSignInRequiredError) && failureCount < 3,
    queryFn: async () => {
      const r = await authClient.listSessions();
      if (r.error?.code === "SESSION_NOT_FRESH")
        throw new FreshSignInRequiredError("Sign in again to manage devices.");
      if (r.error)
        throw new Error(
          "We could not update your sign-in settings. Check your connection and try again.",
        );
      return r.data;
    },
  });
  const keys = useQuery({
    queryKey: ["passkeys"],
    queryFn: async () => {
      const r = await authClient.passkey.listUserPasskeys();
      if (r.error)
        throw new Error(
          "We could not update your sign-in settings. Check your connection and try again.",
        );
      return r.data;
    },
  });
  useLayoutEffect(() => {
    const removed = removedPasskey.current;
    if (
      !removed ||
      !keys.isSuccess ||
      keys.data?.some((key) => key.id === removed.id)
    )
      return;
    removedPasskey.current = null;
    const menus = passkeysRef.current?.querySelectorAll<HTMLElement>(
      ".passkey-row summary",
    );
    const target =
      menus?.[removed.index] ??
      menus?.[removed.index - 1] ??
      passkeysRef.current?.querySelector<HTMLElement>(
        ".passkeys-intro > button",
      );
    target?.focus({ preventScroll: true });
  }, [keys.data, keys.isSuccess]);
  return (
    <section className="settings-section">
      <h2>Sign-in & security</h2>
      <AccountEmail />
      <section
        ref={passkeysRef}
        className="passkeys-section"
        aria-labelledby="passkeys-heading"
      >
        <div className="passkeys-intro">
          <h3 id="passkeys-heading">Passkeys</h3>
          <p>
            Email codes are always available. Add a passkey for a quicker
            sign-in on trusted devices.
          </p>
          <button
            className="button secondary"
            onClick={() =>
              open(
                "Add a passkey",
                <PasskeyLabelForm
                  onSaved={async () => {
                    await client.invalidateQueries({ queryKey: ["passkeys"] });
                    close();
                    toast("Passkey added.");
                  }}
                />,
              )
            }
          >
            <KeyRound size={17} /> Add a passkey
          </button>
        </div>
        {keys.isError && (
          <p role="alert">
            Could not load passkeys.{" "}
            <button className="text-button" onClick={() => void keys.refetch()}>
              Try again
            </button>
          </p>
        )}
        {keys.isPending && <p role="status">Loading passkeys…</p>}
        {keys.isSuccess && !keys.data?.length && (
          <p>No passkeys yet. Add one on a trusted device.</p>
        )}
        <div className="passkey-list">
          {keys.data?.map((k, index) => (
            <div className="setting-row passkey-row" key={k.id}>
              <span className="passkey-label">{k.name || "Passkey"}</span>
              <ActionMenu name={k.name || "Passkey"}>
                <button
                  className="text-button"
                  aria-label={`Rename ${k.name || "passkey"}`}
                  onClick={(event) => {
                    event.currentTarget.focus({ preventScroll: true });
                    open(
                      "Rename passkey",
                      <PasskeyLabelForm
                        passkey={k}
                        onSaved={async () => {
                          await client.invalidateQueries({
                            queryKey: ["passkeys"],
                          });
                          close();
                          toast("Passkey renamed.");
                        }}
                      />,
                    );
                  }}
                >
                  <Pencil size={16} aria-hidden="true" /> Rename
                </button>
                <Action
                  danger
                  label={`Remove passkey ${k.name || "Passkey"}`}
                  onClick={async () => {
                    const r = await authClient.passkey.deletePasskey({
                      id: k.id,
                    });
                    if (r.error)
                      throw new Error(
                        "We could not update your sign-in settings. Check your connection and try again.",
                      );
                    // The refetch promise can resolve before React commits the
                    // new rows. Restore focus only after the deleted row is gone.
                    removedPasskey.current = { id: k.id, index };
                    await client.invalidateQueries({
                      queryKey: ["passkeys"],
                    });
                  }}
                >
                  <Trash2 size={16} aria-hidden="true" /> Remove
                </Action>
              </ActionMenu>
            </div>
          ))}
        </div>
      </section>
      <h3>Devices you’re signed in on</h3>
      {sessions.error instanceof FreshSignInRequiredError && (
        <div role="alert" className="error">
          <p>
            Sign in again to view or manage your signed-in devices. Add any
            personal drafts you want to keep first, then sign out below and sign
            back in.
          </p>
          <a className="button secondary" href="#settings-sign-out">
            Go to sign out
          </a>
        </div>
      )}
      {sessions.isPending && <p role="status">Checking signed-in devices…</p>}
      {sessions.isSuccess && !sessions.data?.length && (
        <p>No signed-in devices to show. Refresh to check again.</p>
      )}
      {current.error && !!sessions.data?.length && (
        <p role="status">
          We could not identify this device. You can still see your other
          sign-ins below.
        </p>
      )}
      {sessions.data?.map((s) => (
        <div className="setting-row" key={s.id}>
          <div>
            <strong>
              {sessionName(s.userAgent)}
              {s.id === current.data?.session.id ? " · This device" : ""}
            </strong>
            <p>
              Started {formatDateTime(s.createdAt)} · Expires{" "}
              {new Date(s.expiresAt).toLocaleDateString()}
            </p>
            <details className="session-details">
              <summary>Browser details</summary>
              <p className="session-agent">
                {s.userAgent || "Browser details unavailable"}
              </p>
            </details>
          </div>
          <Action
            secondary
            label={`Sign out ${sessionName(s.userAgent)}, signed in ${formatDateTime(s.createdAt)}${s.id === current.data?.session.id ? " on this device" : ""}`}
            onClick={async () => {
              const snapshot = capturePersonalDataSnapshot();
              const pushBinding = capturePushBinding();
              const active = await authClient.getSession({
                query: { disableCookieCache: true },
              });
              if (active.error || !active.data?.session.id)
                throw new Error(
                  "We could not identify this browser's sign-in. Refresh and try again.",
                );
              const r = await authClient.revokeSession({ token: s.token });
              if (r.error)
                throw new Error(
                  "We could not update your sign-in settings. Check your connection and try again.",
                );
              if (s.id === active.data.session.id) {
                const cleared = clearPersonalData(s.id, snapshot);
                await clearPushBinding(pushBinding).catch(() => {});
                if ((await cleared) && currentBrowserSession() === null) {
                  client.clear();
                  location.assign("/");
                } else await client.invalidateQueries({ queryKey: ["world"] });
                return;
              }
              await client.invalidateQueries({ queryKey: ["sessions"] });
              await client.invalidateQueries({ queryKey: ["world"] });
              await client.invalidateQueries({ queryKey: ["current-session"] });
            }}
          >
            {s.id === current.data?.session.id
              ? "Sign out this device"
              : "Sign out device"}
          </Action>
        </div>
      ))}
      {(keys.error ||
        (sessions.error &&
          !(sessions.error instanceof FreshSignInRequiredError))) && (
        <div role="alert" className="error">
          <p>Some security settings could not be loaded.</p>
          <button
            className="button secondary"
            onClick={() => {
              keys.refetch();
              sessions.refetch();
              current.refetch();
            }}
          >
            Retry security settings
          </button>
        </div>
      )}
    </section>
  );
}
function Admin() {
  const [adminParams] = useSearchParams();
  const selectedAdminGroup = adminParams.get("adminGroup");
  const [visitedAdminGroups, setVisitedAdminGroups] = useState<string[]>([]);
  useEffect(() => {
    if (selectedAdminGroup)
      setVisitedAdminGroups((ids) =>
        ids.includes(selectedAdminGroup) ? ids : [...ids, selectedAdminGroup],
      );
  }, [selectedAdminGroup]);
  const client = useQueryClient();
  const settings = useQuery({
    queryKey: ["admin-settings"],
    queryFn: () =>
      api<
        Array<{
          key: string;
          configured: boolean;
          source: string;
          default: string | null;
          value?: string;
        }>
      >("admin/settings"),
  });
  const jobs = useQuery({
    queryKey: ["admin-jobs"],
    queryFn: () => api<AdminJobs>("admin/jobs"),
    refetchInterval: 20000,
    refetchIntervalInBackground: false,
  });
  const services = useQuery({
    queryKey: ["admin-services"],
    queryFn: () => api<AdminServiceStatus[]>("admin/services"),
  });
  return (
    <section className="settings-section admin-page">
      <h2>Administration</h2>
      {Array.from(
        new Set([
          ...visitedAdminGroups,
          ...(selectedAdminGroup ? [selectedAdminGroup] : []),
        ]),
      ).map((id) => (
        <AdminGroupDetail key={id} id={id} active={id === selectedAdminGroup} />
      ))}
      <div hidden={!!selectedAdminGroup}>
        <AppAdministrators />
        <AdminGroups />
        <AdminProfiles />
        <section className="admin-panel" aria-label="App settings">
          <h3>App settings</h3>
          <p className="muted">
            These settings apply to everyone using this Little Hint app.
          </p>
          {settings.isPending && (
            <p role="status">Loading administration settings…</p>
          )}
          {settings.data && <AdminPreferences settings={settings.data} />}
        </section>
        <AdminUsage />
        <section className="admin-panel" aria-label="Service status">
          <h3>Service status</h3>
          <p className="muted">
            Services are managed in hosting configuration. Configured means
            setup is present; connections have not been tested here.
          </p>
          {services.isPending && <p role="status">Loading service status…</p>}
          {services.error ? (
            <div role="alert">
              <p>We could not load service status.</p>
              <button
                className="button secondary"
                onClick={() => services.refetch()}
              >
                Retry service status
              </button>
            </div>
          ) : (
            services.data?.map((service) => (
              <div className="setting-row admin-service-row" key={service.id}>
                <div>
                  <strong>{service.label}</strong>
                  {service.detail && <p>{service.detail}</p>}
                </div>
                <span>{service.status}</span>
              </div>
            ))
          )}
        </section>
        <section className="admin-panel" aria-label="Background jobs">
          <h3>Background jobs</h3>
          <p className="muted">
            Backups are managed by your hosting provider. Backup status is
            unavailable here.
          </p>
          {jobs.isPending && (
            <p role="status">Checking updates and shop lookups…</p>
          )}
          {jobs.error && (
            <div role="alert">
              <p className="error">
                We could not check updates or shop lookups. Try again to see
                whether they are running.
              </p>
              <button
                className="button secondary"
                onClick={() => jobs.refetch()}
              >
                Check again
              </button>
            </div>
          )}
          {jobs.data && !jobs.error && (
            <div className="admin-job-summary">
              {jobs.data.prices && (
                <section aria-label="Price checks" className="admin-job-group">
                  <div className="admin-job-heading">
                    <h4>Price checks</h4>
                    <span
                      className={`status ${jobs.data.prices.enabled ? "available" : ""}`}
                    >
                      {jobs.data.prices.enabled ? "Enabled" : "Off"}
                    </span>
                  </div>
                  <dl className="admin-job-facts">
                    <div>
                      <dt>Schedule</dt>
                      <dd>
                        Daily at {jobs.data.prices.time}
                        <small>{jobs.data.prices.zone}</small>
                      </dd>
                    </div>
                    <div>
                      <dt>Last run started</dt>
                      <dd>
                        {jobs.data.prices.lastRun > 0
                          ? formatDateTime(jobs.data.prices.lastRun)
                          : "Not run yet"}
                      </dd>
                    </div>
                  </dl>
                  {jobs.data.prices.report ? (
                    <PriceRunReport report={jobs.data.prices.report} />
                  ) : (
                    <p>Retained failed checks: {jobs.data.prices.failed}</p>
                  )}
                  <details className="admin-provider-details">
                    <summary>Provider attempts</summary>
                    <dl className="admin-job-facts">
                      <div>
                        <dt>Today</dt>
                        <dd>
                          {jobs.data.prices.dailyUsed} /{" "}
                          {jobs.data.prices.daily}
                        </dd>
                      </div>
                      <div>
                        <dt>This month</dt>
                        <dd>
                          {jobs.data.prices.monthlyUsed} /{" "}
                          {jobs.data.prices.monthly}
                        </dd>
                      </div>
                      {jobs.data.prices.providerUsage.map((usage) => (
                        <div key={usage.source}>
                          <dt>{usage.source}</dt>
                          <dd>{usage.count}</dd>
                        </div>
                      ))}
                    </dl>
                  </details>
                </section>
              )}
              <section
                aria-label="Updates and shop lookups"
                className="admin-job-group"
              >
                <div className="admin-job-heading">
                  <h4>Updates and shop lookups</h4>
                </div>
                <p className="muted">
                  {jobs.data.workerLastSeen &&
                  Date.now() - jobs.data.workerLastSeen < 60000
                    ? "Worker active"
                    : "No recent worker activity reported"}
                  {jobs.data.workerLastSeen ? (
                    <>
                      <br />
                      Last reported {formatDateTime(jobs.data.workerLastSeen)}
                    </>
                  ) : null}
                </p>
                <dl className="admin-job-facts">
                  <div>
                    <dt>Shop lookups waiting</dt>
                    <dd>
                      {
                        jobs.data.imports.filter(
                          (job) =>
                            job.status === "pending" ||
                            job.status === "running",
                        ).length
                      }
                    </dd>
                  </div>
                  <div>
                    <dt>Updates waiting</dt>
                    <dd>
                      {
                        jobs.data.notifications.filter(
                          (job) => job.status === "pending",
                        ).length
                      }
                    </dd>
                  </div>
                </dl>
              </section>
            </div>
          )}
          {jobs.data && (
            <>
              <AdminJobFailures
                title="Shop lookups needing attention"
                jobs={jobs.data.imports.filter(
                  (j) => j.draftState === "active",
                )}
              />
              <AdminJobFailures
                title="Past shop lookup failures"
                jobs={jobs.data.imports.filter(
                  (j) => j.draftState !== "active",
                )}
              />
              <AdminJobFailures
                title="Failed updates"
                jobs={jobs.data.notifications}
                retry={async (id) => {
                  await api("admin/jobs/retry", { id });
                  await client.invalidateQueries({ queryKey: ["admin-jobs"] });
                }}
              />
            </>
          )}
        </section>
        {settings.error && (
          <div role="alert">
            <p className="error">We could not load app settings. Try again.</p>
            <button
              className="button secondary"
              onClick={() => settings.refetch()}
            >
              Retry administration settings
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
