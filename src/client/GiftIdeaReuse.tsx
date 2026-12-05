import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import type { IdeaReuseOptions, IdeaReuseReview } from "../shared/idea-reuse";
import { api, ApiError } from "./api";
import { useApp } from "./context";
import { Field, Form, useModalDismiss } from "./components";
import "./gift-idea-reuse.css";

export function GiftIdeaReuse({
  id,
  operation = "copy",
}: {
  id: string;
  operation?: "copy" | "assign";
}) {
  const { mutate, close, toast, world } = useApp();
  const dismiss = useModalDismiss();
  const navigate = useNavigate();
  const copying = operation === "copy";
  const query = useQuery({
    queryKey: ["idea-reuse", world.me.id, id],
    queryFn: () => api<IdeaReuseOptions>("items/idea-reuse-options", { id }),
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [review, setReview] = useState<IdeaReuseReview | null>(null);
  const [allowDuplicates, setAllowDuplicates] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const firstSelect = useRef<HTMLSelectElement>(null);
  const wasReviewing = useRef(false);
  useEffect(() => {
    if (review) {
      heading.current?.focus();
      wasReviewing.current = true;
    } else if (wasReviewing.current) {
      firstSelect.current?.focus();
      wasReviewing.current = false;
    }
  }, [review]);

  if (query.isPending) return <p role="status">Loading gift idea…</p>;
  if (!query.data)
    return (
      <p role="alert">
        Could not load this gift idea.{" "}
        <button
          type="button"
          className="text-button"
          onClick={() => void query.refetch()}
        >
          Try again
        </button>
      </p>
    );
  const data = query.data;
  const eligible = (recipientId: string) =>
    data.destinations.filter((list) => list.recipientIds.includes(recipientId));
  const allocations = data.recipients.map((recipient) => ({
    recipientId: recipient.id,
    listId:
      (choices[recipient.id] ?? (copying ? "" : recipient.listId)) || null,
  }));
  const invalid = allocations.some(
    (allocation) =>
      allocation.listId &&
      !eligible(allocation.recipientId).some(
        (list) => list.id === allocation.listId,
      ),
  );
  const request = { id, sourceRevision: data.revision, operation, allocations };
  const recipientNames = data.recipients.map((recipient) => recipient.name);

  return (
    <Form
      className="gift-idea-reuse"
      dialogLayout
      dirty={Object.keys(choices).length > 0 || !!review}
      cancel={() => (dismiss ? dismiss() : close())}
      submit={
        review
          ? copying
            ? "Copy gift idea"
            : "Save planned lists"
          : copying
            ? "Review copy"
            : "Review change"
      }
      busyLabel={review ? (copying ? "Copying…" : "Saving…") : "Reviewing…"}
      disabled={invalid || (!!review?.duplicates.length && !allowDuplicates)}
      onSubmit={async () => {
        try {
          if (!review) {
            setReview(
              await api<IdeaReuseReview>("items/idea-reuse-review", request),
            );
            setAllowDuplicates(false);
            return;
          }
          const result = (await mutate("items/idea-reuse", {
            ...request,
            reviewToken: review.token,
            allowDuplicates,
          })) as { id: string };
          toast(copying ? "Gift idea copied." : "Planned lists updated.");
          close();
          if (copying) navigate(`/gift/${result.id}`);
        } catch (error) {
          if (error instanceof ApiError && error.status === 409) {
            setChoices(
              Object.fromEntries(
                allocations.map((allocation) => [
                  allocation.recipientId,
                  allocation.listId || "",
                ]),
              ),
            );
            setReview(null);
            setAllowDuplicates(false);
            await query.refetch();
          }
          throw error;
        }
      }}
    >
      {review ? (
        <section className="gift-idea-reuse-review">
          <h3 ref={heading} tabIndex={-1} className="review-focus-heading">
            {copying ? "Review copy" : "Review planned lists"}
          </h3>
          <p>
            {copying
              ? "Create a separate copy of"
              : "Update the planned lists for"}{" "}
            <strong>{review.title}</strong>.
          </p>
          <dl className="gift-idea-reuse-assignments">
            {review.recipients.map((recipient) => (
              <div key={recipient.id}>
                <dt>{recipient.name}</dt>
                <dd>{recipient.listName || "No wish list"}</dd>
              </div>
            ))}
          </dl>
          {review.recipients.length > 1 && (
            <p className="muted">Recipient spending shares stay the same.</p>
          )}
          {review.products.length > 0 && (
            <details>
              <summary>
                Products stay together ({review.products.length})
              </summary>
              <ul>
                {review.products.map((product) => (
                  <li key={product.id}>{product.title}</li>
                ))}
              </ul>
            </details>
          )}
          {copying ? (
            <p className="muted">
              The copy starts active and visible to only you. Gift history and
              sharing stay with the original. Personal occasions and price
              verification start fresh.
            </p>
          ) : (
            <>
              <p className="muted">
                Sharing stays the same. Plans and purchases that already have a
                wish list keep their current list.
              </p>
              {review.records.length ? (
                <div className="gift-idea-reuse-records">
                  <p>These unassigned records will use the selected lists:</p>
                  <ul>
                    {review.records.map((record) => (
                      <li key={record.id}>
                        {record.title} ·{" "}
                        {record.kind === "plan" ? "Plan" : "Purchase"}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="muted">
                  No related plans or purchases will change.
                </p>
              )}
            </>
          )}
          {review.duplicates.length > 0 && (
            <div className="gift-idea-reuse-duplicates">
              <p>Matching gifts already exist:</p>
              <ul>
                {review.duplicates.map((duplicate) => (
                  <li key={duplicate.id}>{duplicate.title}</li>
                ))}
              </ul>
              <label className="check">
                <input
                  type="checkbox"
                  checked={allowDuplicates}
                  onChange={(event) => setAllowDuplicates(event.target.checked)}
                />
                Copy anyway, keeping the matching gifts
              </label>
            </div>
          )}
          <button
            type="button"
            className="text-button"
            onClick={() => setReview(null)}
          >
            Back to choices
          </button>
        </section>
      ) : (
        <>
          <p className="muted">
            {copying
              ? "Keep this idea and make a separate copy for another occasion."
              : "Choose where this idea appears in your private planning view."}
          </p>
          <section
            className="gift-idea-reuse-summary"
            aria-label="Selected gift idea"
          >
            <p className="gift-idea-reuse-meta">
              Gift idea · For {recipientNames.join(" and ")}
            </p>
            <p className="gift-idea-reuse-title">{data.title}</p>
            {data.recipients.map((recipient) => (
              <p className="gift-idea-reuse-meta" key={recipient.id}>
                {data.recipients.length > 1 ? `${recipient.name}: ` : ""}
                {recipient.listName
                  ? `Currently planned for ${recipient.listName}`
                  : "No wish list planned"}
              </p>
            ))}
          </section>
          {data.recipients.map((recipient, index) => {
            const options = eligible(recipient.id);
            const selected = allocations[index].listId || "";
            const unavailable =
              selected && !options.some((list) => list.id === selected);
            return (
              <Field
                key={recipient.id}
                label={
                  data.recipients.length > 1
                    ? `${copying ? "Plan the copy for" : "Plan for"} ${recipient.name}`
                    : copying
                      ? "Plan the copy for"
                      : "Plan for a wish list"
                }
                hint={
                  unavailable
                    ? "This list is no longer available. Choose another list or No wish list."
                    : copying
                      ? selected
                        ? "The copy appears alongside this list’s wishes in your view."
                        : "Choose a list, or keep the copy without a planned list."
                      : "This changes your assignment for the existing idea."
                }
              >
                <select
                  ref={index === 0 ? firstSelect : undefined}
                  value={selected}
                  aria-invalid={!!unavailable}
                  onChange={(event) =>
                    setChoices((previous) => ({
                      ...previous,
                      [recipient.id]: event.target.value,
                    }))
                  }
                >
                  <option value="">No wish list</option>
                  {unavailable && (
                    <option value={selected} disabled>
                      Previously selected list (unavailable)
                    </option>
                  )}
                  {options.map((list) => (
                    <option key={list.id} value={list.id}>
                      {list.name}
                      {list.archived ? " · Archived" : ""}
                    </option>
                  ))}
                </select>
              </Field>
            );
          })}
          <div className="gift-idea-reuse-details">
            {copying ? (
              <>
                <div>
                  <p>Copy includes</p>
                  <p>
                    Gift details, photos, and shopping links.
                    {data.products.length ? " All products stay together." : ""}
                  </p>
                </div>
                <div>
                  <p>Starts fresh</p>
                  <p>
                    Reservations, purchases, spending, and discussions stay with
                    the original.
                  </p>
                </div>
                <div>
                  <p>Visible to only you</p>
                  <p>You can choose sharing after creating the copy.</p>
                </div>
              </>
            ) : (
              <>
                <div>
                  <p>Sharing stays the same</p>
                  <p>
                    This does not add a wish to{" "}
                    {recipientNames.length === 1
                      ? `${recipientNames[0]}’s list`
                      : "the recipients’ lists"}{" "}
                    or share the idea.
                  </p>
                </div>
                <div>
                  <p>Review related records</p>
                  <p>
                    Already assigned plans and purchases keep their current
                    list. Any updates to unassigned records appear in the
                    review.
                  </p>
                </div>
              </>
            )}
          </div>
        </>
      )}
    </Form>
  );
}
