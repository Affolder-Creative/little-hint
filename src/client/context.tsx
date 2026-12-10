import { api, ApiError, PolicyReviewError } from "./api";
import { giftingModeNames } from "../shared/gifting-policy";
import { createContext, useContext, useRef, type ReactNode } from "react";
import type { World, Mode } from "../shared/model";
export interface ToastOptions {
  action?:
    | { label: string; to: string }
    | { label: string; onClick: () => Promise<unknown> };
  duration?: number;
}
export interface AppContextValue {
  world: World;
  mutate: <T = any>(path: string, body: unknown) => Promise<T>;
  open: (title: string, body: ReactNode) => void;
  close: () => void;
  toast: (message: string, options?: ToastOptions) => void;
  dark: boolean;
}
export const AppContext = createContext<AppContextValue | null>(null);
export const useApp = () => {
  const value = useContext(AppContext);
  if (!value) throw new Error("App context missing");
  const reviewed = useRef(
    Object.fromEntries(
      value.world.lists.map((l) => [l.id, l.policyRevision ?? 0]),
    ),
  );
  const reviewedModes = useRef(new Map<string, Mode>());
  return {
    ...value,
    mutate: async <T = any,>(path: string, body: unknown): Promise<T> => {
      if (
        ![
          "monetary/save",
          "reservations",
          "reservations/update",
          "contribution-offers",
          "contribution-offers/update",
          "spending/purchase",
          "spending/update-purchase",
          "buying/given",
        ].includes(path)
      )
        return value.mutate<T>(path, body);
      const payload = body as Record<string, unknown>;
      const targetKey = JSON.stringify([
        path,
        payload.id ?? payload.itemId ?? payload.reservationId,
      ]);
      try {
        return await value.mutate<T>(path, {
          ...payload,
          ...(reviewedModes.current.has(targetKey)
            ? { expectedListMode: reviewedModes.current.get(targetKey) }
            : {}),
          expectedPolicyRevisions: reviewed.current,
        });
      } catch (e) {
        if (
          !(e instanceof ApiError) ||
          e.status !== 409 ||
          !e.message.startsWith("Gifting policy changed")
        )
          throw e;
        const latest = await api<{
          listId: string;
          mode: Mode;
          revision: number;
        } | null>("gifting-policy/command-review", {
          action: path.includes("/")
            ? path.replace("/", ".")
            : `${path}.create`,
          body: payload,
        });
        if (!latest) throw e;
        throw new PolicyReviewError(
          `Gifting mode is now ${giftingModeNames[latest.mode]}. This applies to existing and future gift plans. Your entries are kept. Review this setting before saving again.`,
          () => {
            reviewed.current[latest.listId] = latest.revision;
            reviewedModes.current.set(targetKey, latest.mode);
          },
        );
      }
    },
  };
};
