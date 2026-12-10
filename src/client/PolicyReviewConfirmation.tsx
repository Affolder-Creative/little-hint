import type { PolicyReviewError } from "./api";
export function PolicyReviewConfirmation({
  review,
  onConfirmed,
}: {
  review: PolicyReviewError | null;
  onConfirmed: () => void;
}) {
  return review ? (
    <button
      type="button"
      className="button secondary"
      onClick={() => {
        review.acknowledge();
        onConfirmed();
      }}
    >
      I have reviewed the new gifting mode
    </button>
  ) : null;
}
