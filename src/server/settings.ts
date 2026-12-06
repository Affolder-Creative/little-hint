import { priceConfig } from "./price-config";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { Setting, State, Actor } from "../shared/model";
import { stamp, fail } from "./domain-common";
import { isAdmin } from "./domain-access";
import {
  imageDeliveryOverride,
  archivePrivacyOverride,
  syntheticEnvironment,
  productPhotoOverride,
  familyGroupCreationOverride,
} from "./deployment";
import {
  settingKeys,
  stagingSettings,
  effectiveConfig,
  discoveryConfiguration,
  type SettingKey,
} from "./runtime-config";
export {
  settingKeys,
  stagingSettings,
  effectiveConfig,
  discoveryConfiguration,
  type SettingKey,
} from "./runtime-config";
const key = () => {
  const b = Buffer.from(process.env.SETTINGS_ENCRYPTION_KEY ?? "", "base64");
  if (b.length !== 32)
    throw new Error(
      "SETTINGS_ENCRYPTION_KEY must be 32 random bytes in base64.",
    );
  return b;
};
export function encrypt(value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const encrypted = Buffer.concat([
    cipher.update(value, "utf8"),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64");
}
export function decrypt(value: string) {
  const b = Buffer.from(value, "base64");
  const c = createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12));
  c.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([c.update(b.subarray(28)), c.final()]).toString("utf8");
}
// Only decoded values are memoized. Every operation first reads committed rows,
// so a change made by the API is visible to the worker without TTL staleness.
let decoded = new Map<string, { encrypted: string; value: string }>();
let decodingKey: string | undefined;
function settingsValues(rows: Setting[]) {
  if (decodingKey !== process.env.SETTINGS_ENCRYPTION_KEY) {
    decoded.clear();
    decodingKey = process.env.SETTINGS_ENCRYPTION_KEY;
  }
  const next = new Map<string, { encrypted: string; value: string }>();
  for (const row of rows) {
    if (!applicationSettingKeys.includes(row.key)) continue;
    const prior = decoded.get(row.key);
    if (process.env[row.key]) {
      if (prior?.encrypted === row.encrypted) next.set(row.key, prior);
      continue;
    }
    next.set(
      row.key,
      prior?.encrypted === row.encrypted
        ? prior
        : {
            encrypted: row.encrypted,
            value: decrypt(row.encrypted),
          },
    );
  }
  decoded = next;
  return new Map([...next].map(([k, v]) => [k, v.value]));
}
export async function config(): Promise<Record<SettingKey, string>> {
  if (syntheticEnvironment()) return stagingSettings();
  return effectiveConfig();
}
// Keep the state-based interface used by mutation guards; configuration is ENV-only.
export function discoveryConfigForState(_s: State) {
  if (syntheticEnvironment()) return discoveryConfiguration(stagingSettings());
  return discoveryConfiguration(effectiveConfig());
}
export const productPhotoSettingKey = "AUTO_IMPORT_PRODUCT_PHOTOS";
export const familyGroupCreationKey = "FAMILY_GROUP_CREATION";
export const imageSettingKeys = [
  "PRODUCT_IMAGE_CACHE_ENABLED",
  "PRODUCT_IMAGE_PREFETCH_ENABLED",
] as const;
export const archivePrivacyKey = "HIDE_ARCHIVED_ITEMS_FROM_OTHERS";
export const giftCardLayoutKey = "GIFT_CARD_LAYOUT";
export const giftCardLayoutMobileKey = "GIFT_CARD_LAYOUT_MOBILE";
export function giftCardLayoutMobileForState(
  s: State,
): "compact" | "large-photos" {
  return settingsValues(s.settings).get(giftCardLayoutMobileKey) === "compact"
    ? "compact"
    : "large-photos";
}
export function giftCardLayoutForState(s: State): "compact" | "large-photos" {
  return settingsValues(s.settings).get(giftCardLayoutKey) === "large-photos"
    ? "large-photos"
    : "compact";
}
export const spendingDefaultKey = "SPENDING_DEFAULT_ENABLED";
export const applicationSettingKeys = [
  archivePrivacyKey,
  giftCardLayoutKey,
  giftCardLayoutMobileKey,
  spendingDefaultKey,
  "FAMILY_GROUP_INVITATIONS",
  productPhotoSettingKey,
  familyGroupCreationKey,
  ...imageSettingKeys,
];
function archivePrivacySetting(values: Map<string, string>) {
  const override = archivePrivacyOverride();
  const saved = values.get(archivePrivacyKey);
  return {
    key: archivePrivacyKey,
    configured: override !== undefined || saved !== undefined,
    source:
      override !== undefined
        ? "environment"
        : saved !== undefined
          ? "settings"
          : "default",
    default: "false",
    value: String(override ?? saved === "true"),
  };
}
export function hideArchivedItemsForState(s: State) {
  return archivePrivacySetting(settingsValues(s.settings)).value === "true";
}
function imageSetting(k: string, values: Map<string, string>) {
  const override = imageDeliveryOverride(k);
  const saved = values.get(k);
  return {
    key: k,
    configured: override !== undefined || saved !== undefined,
    source:
      override !== undefined
        ? "environment"
        : saved !== undefined
          ? "settings"
          : "default",
    default: "true",
    value: String(override ?? (saved === undefined || saved === "true")),
  };
}
export function imageDeliveryForState(s: State) {
  const values = settingsValues(s.settings);
  const cacheEnabled =
    imageSetting(imageSettingKeys[0], values).value === "true";
  return {
    cacheEnabled,
    prefetchEnabled:
      cacheEnabled &&
      imageSetting(imageSettingKeys[1], values).value === "true",
  };
}
function groupCreationSetting(values: Map<string, string>) {
  const override = familyGroupCreationOverride();
  const saved = values.get(familyGroupCreationKey);
  return {
    key: familyGroupCreationKey,
    configured: override !== undefined || saved !== undefined,
    source:
      override !== undefined
        ? "environment"
        : saved !== undefined
          ? "settings"
          : "default",
    default: "everyone",
    value: override ?? saved ?? "everyone",
  };
}
export function canCreateGroups(s: State, actor: Actor) {
  return (
    isAdmin(s, actor) ||
    groupCreationSetting(settingsValues(s.settings)).value === "everyone"
  );
}
function photoSetting(values: Map<string, string>) {
  const override = productPhotoOverride();
  const saved = values.has(productPhotoSettingKey);
  return {
    key: productPhotoSettingKey,
    configured: override !== undefined || saved,
    source:
      override !== undefined ? "environment" : saved ? "settings" : "default",
    default: "false",
    value: String(override ?? values.get(productPhotoSettingKey) === "true"),
  };
}
// Application preferences are editable in staging; provider settings are not.
export async function productPhotoSetting() {
  const override = productPhotoOverride();
  if (override !== undefined) return photoSetting(new Map());
  const { readSettings } = await import("./db");
  return photoSetting(settingsValues(await readSettings()));
}
export async function automaticallyImportProductPhotos(): Promise<boolean> {
  return (await productPhotoSetting()).value === "true";
}
function spendingDefaultSetting(values: Map<string, string>) {
  return {
    key: spendingDefaultKey,
    configured: values.has(spendingDefaultKey),
    source: values.has(spendingDefaultKey) ? "settings" : "default",
    default: "false",
    value: values.get(spendingDefaultKey) ?? "false",
  };
}
export function spendingDefaultForState(s: State) {
  return spendingDefaultSetting(settingsValues(s.settings)).value === "true";
}
export async function settingsSummary() {
  const { readSettings } = await import("./db");
  const values = settingsValues(await readSettings());
  return [
    {
      key: "FAMILY_GROUP_INVITATIONS",
      configured: values.has("FAMILY_GROUP_INVITATIONS"),
      source: values.has("FAMILY_GROUP_INVITATIONS") ? "settings" : "default",
      default: "owners",
      value: values.get("FAMILY_GROUP_INVITATIONS") ?? "owners",
    },
    {
      key: giftCardLayoutKey,
      configured: values.has(giftCardLayoutKey),
      source: values.has(giftCardLayoutKey) ? "settings" : "default",
      default: "compact",
      value: values.get(giftCardLayoutKey) ?? "compact",
    },
    {
      key: giftCardLayoutMobileKey,
      configured: values.has(giftCardLayoutMobileKey),
      source: values.has(giftCardLayoutMobileKey) ? "settings" : "default",
      default: "large-photos",
      value: values.get(giftCardLayoutMobileKey) ?? "large-photos",
    },
    spendingDefaultSetting(values),
    archivePrivacySetting(values),
    photoSetting(values),
    groupCreationSetting(values),
    ...imageSettingKeys.map((k) => imageSetting(k, values)),
  ];
}
function validateSetting(k: string, value: string) {
  if (!applicationSettingKeys.includes(k)) {
    if (settingKeys.includes(k as SettingKey))
      fail(409, "This value is set on the server. Change it there instead.");
    fail(400, "Unknown setting.");
  }
  if (k === giftCardLayoutKey || k === giftCardLayoutMobileKey) {
    if (!["compact", "large-photos"].includes(value))
      fail(400, "Choose compact cards or large photos.");
    return;
  }
  if (k === archivePrivacyKey) {
    if (value !== "true" && value !== "false")
      fail(400, "Choose true or false for archive privacy.");
    if (archivePrivacyOverride() !== undefined)
      fail(409, "This value is set on the server. Change it there instead.");
    return;
  }
  if (k === "FAMILY_GROUP_INVITATIONS") {
    if (!["owners", "members"].includes(value))
      fail(400, "Choose owners or all members.");
    return;
  }
  if (k === spendingDefaultKey) {
    if (value !== "true" && value !== "false")
      fail(400, "Choose true or false for spending tracking.");
    return;
  }
  if (k === familyGroupCreationKey && !["everyone", "admins"].includes(value))
    fail(400, "Choose everyone or administrators for family-group creation.");
  if (k === productPhotoSettingKey && value !== "true" && value !== "false")
    fail(400, "Choose true or false for automatic product photos.");
  if (imageSettingKeys.some((key) => key === k)) {
    if (value !== "true" && value !== "false")
      fail(400, "Choose true or false for product image delivery.");
    if (imageDeliveryOverride(k) !== undefined)
      fail(409, "This value is set on the server. Change it there instead.");
    return;
  }
  const locked =
    k === productPhotoSettingKey
      ? productPhotoOverride() !== undefined
      : familyGroupCreationOverride() !== undefined;
  if (locked)
    fail(409, "This value is set on the server. Change it there instead.");
}
function applySetting(s: State, k: string, value: string) {
  const existing = s.settings.find((x) => x.key === k);
  if (!value) {
    s.settings = s.settings.filter((x) => x.key !== k);
  } else if (existing) {
    existing.encrypted = encrypt(value);
    existing.revision++;
  } else s.settings.push({ ...stamp(), key: k, encrypted: encrypt(value) });
}
export async function saveSetting(actor: Actor, k: string, value: string) {
  await saveSettings(actor, [{ key: k, value }]);
}
export async function saveSettings(
  actor: Actor,
  updates: Array<{ key: string; value: string }>,
) {
  if (!updates.length || updates.length > applicationSettingKeys.length)
    fail(400, "Choose at least one setting to save.");
  if (new Set(updates.map((update) => update.key)).size !== updates.length)
    fail(400, "Each setting can only appear once.");
  for (const update of updates) validateSetting(update.key, update.value);
  const { transact } = await import("./db");
  await transact((s) => {
    if (!isAdmin(s, actor)) fail(403, "Administrator access required.");
    for (const update of updates) validateSetting(update.key, update.value);
    for (const update of updates) applySetting(s, update.key, update.value);
  });
}
export async function spend(
  service: string,
  priceCheck = false,
  priceSource = service,
) {
  const cfg = await config();
  const limit = Number(cfg.PAID_DAILY_LIMIT);
  const startedAt = new Date().toISOString();
  const { transact } = await import("./db");
  await transact((s) => {
    const k = `${startedAt.slice(0, 10)}:${service}`;
    let row = s.usage.find((u) => u.key === k);
    if (!row) {
      row = { ...stamp(), key: k, count: 0 };
      s.usage.push(row);
    }
    if (!Number.isFinite(limit) || row.count >= limit)
      fail(
        429,
        "The daily limit for paid requests has been reached. Try again tomorrow or ask the app administrator to review the limit.",
      );
    if (priceCheck) {
      const limits = priceConfig();
      if (!limits.enabled) fail(429, "Price checks are disabled.");
      const sourceKey = `price-provider:${startedAt.slice(0, 7)}:${priceSource}`;
      let source = s.usage.find((u) => u.key === sourceKey);
      if (!source) {
        source = { ...stamp(), key: sourceKey, count: 0 };
        s.usage.push(source);
      }
      source.count++;
      const keys = [
        `price-paid:${startedAt.slice(0, 10)}`,
        `price-paid:${startedAt.slice(0, 7)}`,
      ];
      for (const [index, key] of keys.entries()) {
        let counter = s.usage.find((u) => u.key === key);
        if (!counter) {
          counter = { ...stamp(), key, count: 0 };
          s.usage.push(counter);
        }
        if (counter.count >= (index === 0 ? limits.daily : limits.monthly))
          fail(429, "Price-check allowance exhausted.");
        counter.count++;
      }
    }
    row.count++;
    row.revision++;
  });
  return startedAt;
}

export function memberInvitationsEnabled(s: State) {
  return (
    settingsValues(s.settings).get("FAMILY_GROUP_INVITATIONS") === "members"
  );
}
