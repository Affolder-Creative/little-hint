import "./list-policy.css";
import { useState, useEffect, useRef } from "react";
import { Shield } from "lucide-react";
import type { List, GroupEvent, Mode } from "../shared/model";
import { giftingModeNames } from "../shared/gifting-policy";
import { api } from "./api";
import { useApp } from "./context";
import { Field, Form, useModalDismiss } from "./components";

type Target = List | GroupEvent;
type Review = {
  token: string;
  name: string;
  oldMode: Mode;
  newMode: Mode;
  recipient: boolean;
  removeSchedule: boolean;
  event: boolean;
};
export function GiftingOverrideNotice({ target }: { target: Target }) {
  const notice = target.policyOverride;
  return notice ? (
    <p className="notice" role="status">
      An app admin changed gifting mode from {giftingModeNames[notice.oldMode]}{" "}
      to {giftingModeNames[notice.newMode]}. This applies to existing and future
      gift plans.
    </p>
  ) : null;
}
export function GiftingOverrideAction({ target }: { target: Target }) {
  const { open } = useApp();
  return target.canOverridePolicy ? (
    <button
      type="button"
      className="text-button"
      onClick={() =>
        open("Override gifting mode", <GiftingOverrideForm target={target} />)
      }
    >
      <Shield size={16} aria-hidden="true" /> Override gifting mode
    </button>
  ) : null;
}
function GiftingOverrideForm({ target }: { target: Target }) {
  const { mutate, close, toast } = useApp();
  const dismiss = useModalDismiss();
  const [mode, setMode] = useState<Mode>(target.mode);
  const [reason, setReason] = useState("");
  const [review, setReview] = useState<Review | null>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (review) reviewHeading.current?.focus();
  }, [review]);
  const request = {
    kind: "ownerIds" in target ? "lists" : "group-events",
    id: target.id,
    mode,
  };
  return (
    <Form
      dialogLayout
      cancel={() => dismiss?.()}
      className="list-form gifting-override-form"
      submit={review ? "Confirm admin override" : "Review override"}
      disabled={!review && mode === target.mode}
      onSubmit={async (f) => {
        if (!review) {
          setReview(await api<Review>("admin/gifting-policy/review", request));
          return;
        }
        try {
          await mutate("admin/gifting-policy/override", {
            ...request,
            token: review.token,
            reason,
            confirmation: "OVERRIDE",
            confirmRecipient: f.get("recipient") === "on",
            confirmScheduleRemoval: f.get("schedule") === "on",
          });
          toast(
            "Gifting mode updated. Everyone with access can see the admin override notice.",
          );
          close();
        } catch (e) {
          setReview(null);
          throw e;
        }
      }}
    >
      <div className="gifting-override-intro">
        <p>
          <strong>{review?.name ?? target.name}</strong>
        </p>
        {!review && (
          <p>
            This app admin override changes privacy for existing and future gift
            plans. People may already have seen information that cannot be taken
            back.
          </p>
        )}
      </div>
      {!review ? (
        <>
          <Field label="New gifting mode">
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as Mode)}
            >
              {Object.entries(giftingModeNames).map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </select>
          </Field>
          <Field
            label="Reason for override"
            hint="Saved in the private admin audit. The public notice does not include this reason."
          >
            <textarea
              required
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
        </>
      ) : (
        <section className="sharing-review" aria-label="Review admin override">
          <h3
            ref={reviewHeading}
            tabIndex={-1}
            className="review-focus-heading"
          >
            Review gifting privacy
          </h3>
          <dl className="sharing-review-facts">
            <div>
              <dt>Current mode</dt>
              <dd>{giftingModeNames[review.oldMode]}</dd>
            </div>
            <div>
              <dt>New mode</dt>
              <dd>
                <strong>{giftingModeNames[review.newMode]}</strong>
              </dd>
            </div>
            <div>
              <dt>Applies to</dt>
              <dd>
                {review.event
                  ? "Every linked event wish list, including archived participant lists"
                  : "This wish list"}
                . Existing and future gift plans use this mode.
              </dd>
            </div>
          </dl>
          <p>
            {review.newMode === "transparent"
              ? "Recipients will see ordinary reservations and purchases. New secret-exchange gift plans are unavailable in this mode."
              : review.newMode === "after-giving"
                ? "Plans stay hidden. After giving, recipients see gift names and eligible giver names."
                : "Ordinary gift plans are hidden from recipients, except through any permitted gift summary."}{" "}
            Historical private notes, protected reports, exchange permissions,
            and private amounts keep their protections.
          </p>
          {review.recipient && (
            <label className="check">
              <input name="recipient" type="checkbox" required /> I understand
              this changes gifting privacy for me or a profile I manage, and may
              reveal surprises.
            </label>
          )}
          {review.removeSchedule && (
            <label className="check">
              <input name="schedule" type="checkbox" required /> Remove the
              scheduled gift summary and its exchange inclusion. Recipients will
              lose summary access, even if the summary has already opened.
              Separate exchange reveal permissions remain unchanged.
            </label>
          )}
          <label className="check">
            <input type="checkbox" required /> Apply this override and show a
            notice to everyone with access.
          </label>
          <button
            type="button"
            className="text-button"
            onClick={() => setReview(null)}
          >
            Back to editing
          </button>
        </section>
      )}
    </Form>
  );
}
