import { useQuery } from "@tanstack/react-query";
import type { SpendingView } from "../shared/spending";
import { api } from "./api";
import { useApp } from "./context";
import { PersonalOccasionField } from "./PersonalOccasionField";

/** A personal occasion supplements a list; it never replaces source context. */
export function GiftOccasionField({
  value,
  onChange,
  hasList,
  onPendingChange = () => {},
}: {
  value: string;
  onChange: (value: string) => void;
  hasList: boolean;
  onPendingChange?: (pending: boolean) => void;
}) {
  const { world } = useApp();
  const query = useQuery({
    queryKey: ["spending", world.me.id],
    queryFn: () => api<SpendingView>("spending"),
    enabled: !!world.spendingEnabled,
  });
  if (!world.spendingEnabled) return null;
  const content = query.error ? (
    <p role="alert">
      Could not load personal occasions.{" "}
      <button
        type="button"
        className="text-button"
        onClick={() => void query.refetch()}
      >
        Try again
      </button>
    </p>
  ) : !query.data ? (
    <p role="status">Loading personal occasions…</p>
  ) : (
    <PersonalOccasionField
      occasions={query.data.occasions}
      value={value}
      onChange={onChange}
      onPendingChange={onPendingChange}
    />
  );
  return hasList ? (
    <details className="purchase-details" open={!!value}>
      <summary>
        {value ? "Personal occasion" : "Add a personal occasion"}
      </summary>
      {content}
    </details>
  ) : (
    <div className="text-stack">{content}</div>
  );
}
