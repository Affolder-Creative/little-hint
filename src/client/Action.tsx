import { PolicyReviewError } from "./api";
import { PolicyReviewConfirmation } from "./PolicyReviewConfirmation";
import { dismissActionMenu } from "./menu-dismiss";
import { useState, type ReactNode } from "react";
import { LoaderCircle } from "lucide-react";
import { useOnline } from "./pwa";
import { actionError } from "./copy";
export function Action({
  onClick,
  children,
  secondary = false,
  danger = false,
  label,
  disabled = false,
}: {
  label?: string;
  disabled?: boolean;
  onClick: (button: HTMLButtonElement) => Promise<unknown>;
  children: ReactNode;
  secondary?: boolean;
  danger?: boolean;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const online = useOnline();
  const [policyReview, setPolicyReview] = useState<PolicyReviewError | null>(
    null,
  );
  return (
    <span className="action-wrap">
      <button
        className={`button small ${secondary ? "secondary" : ""} ${danger ? "danger secondary" : ""}`}
        type="button"
        aria-label={label}
        title={!online ? "Reconnect to complete this action" : undefined}
        disabled={disabled || busy || !online || !!policyReview}
        aria-busy={busy}
        onClick={async (event) => {
          const button = event.currentTarget;
          const trigger = button
            .closest("details.entry-actions")
            ?.querySelector("summary");
          setBusy(true);
          setError("");
          try {
            await onClick(button);
            dismissActionMenu(trigger ?? button);
          } catch (e) {
            if (e instanceof PolicyReviewError) setPolicyReview(e);
            setError(actionError(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? <LoaderCircle size={16} className="spin" /> : null}
        {children}
      </button>
      <PolicyReviewConfirmation
        review={policyReview}
        onConfirmed={() => {
          setPolicyReview(null);
          setError("");
        }}
      />
      {error && (
        <span role="alert" className="error">
          {error}
        </span>
      )}
    </span>
  );
}
