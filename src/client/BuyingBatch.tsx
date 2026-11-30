import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { World } from "../shared/model";
import {
  batchLabels,
  batchMaximum,
  batchOperations,
  type BatchEntry,
  type BatchOperation,
  type BatchRequest,
  type BatchReview,
} from "../shared/buying-batch";
import { useApp } from "./context";
import { api } from "./api";
import { Field, Form, useModalDismiss } from "./components";
import { Check, ChevronDown, Gift, PackageCheck, Undo2 } from "lucide-react";
import { ActionMenu } from "./Management";
import "./buying-batch.css";
export type BatchGift = World["buying"][number];
export const batchKey = (r: BatchGift) =>
  `${r.standalonePurchase ? "purchase" : "reservation"}:${r.id}`;
export function BuyingBatchToolbar({
  selected,
  preferredOperations,
  visible,
  select,
  done,
  success,
}: {
  selected: BatchGift[];
  preferredOperations: BatchOperation[];
  visible: BatchGift[];
  select: (rows: BatchGift[]) => void;
  done: () => void;
  success: () => void;
}) {
  const { open } = useApp();
  const pageCheckbox = useRef<HTMLInputElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const dock = useRef<HTMLElement>(null);
  const selectedKeys = new Set(selected.map(batchKey));
  const pageCount = visible.filter((r) => selectedKeys.has(batchKey(r))).length;
  const allOnPage = visible.length > 0 && pageCount === visible.length;
  useEffect(() => {
    pageCheckbox.current?.focus({ preventScroll: true });
  }, []);
  useLayoutEffect(() => {
    if (pageCheckbox.current)
      pageCheckbox.current.indeterminate = pageCount > 0 && !allOnPage;
  }, [pageCount, allOnPage]);
  const hasSelection = selected.length > 0;
  useLayoutEffect(() => {
    if (!hasSelection || !dock.current || !controls.current) return;
    const bar = dock.current,
      anchor = controls.current;
    const position = () => {
      const bounds = anchor.getBoundingClientRect();
      const width = Math.min(bounds.width, 1000);
      bar.style.left = `${bounds.left + (bounds.width - width) / 2}px`;
      bar.style.width = `${width}px`;
      document.documentElement.style.setProperty(
        "--buying-dock-height",
        `${bar.getBoundingClientRect().height}px`,
      );
    };
    position();
    // The bar must not cover the checkbox that just received focus.
    const frame = requestAnimationFrame(() => {
      const active = document.activeElement as HTMLElement | null;
      const row = active?.closest(".buying-row-selectable");
      if (
        row &&
        active!.getBoundingClientRect().bottom >
          bar.getBoundingClientRect().top - 12
      )
        row.scrollIntoView({ block: "nearest" });
    });
    const observer = new ResizeObserver(position);
    observer.observe(anchor);
    observer.observe(bar);
    window.addEventListener("resize", position);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", position);
      document.documentElement.style.removeProperty("--buying-dock-height");
    };
  }, [hasSelection]);
  const available = batchOperations.filter((op) =>
    selected.some((r) => batchMaximum(op, r) > 0),
  );
  const primary = preferredOperations.find((op) => available.includes(op));
  const others = available.filter((op) => op !== primary);
  const icons = {
    purchase: Check,
    "in-hand": PackageCheck,
    given: Gift,
    awaiting: Undo2,
    "given-to-in-hand": Undo2,
    "given-to-awaiting": Undo2,
  };
  const PrimaryIcon = primary ? icons[primary] : null;
  const review = (operation: BatchOperation) =>
    open(
      batchLabels[operation],
      <BuyingBatchReview
        operation={operation}
        selected={selected}
        onSuccess={success}
      />,
    );
  return (
    <>
      <div ref={controls} className="buying-selection-controls">
        <label className="check buying-page-selection">
          <input
            ref={pageCheckbox}
            type="checkbox"
            checked={allOnPage}
            disabled={!visible.length}
            onChange={() => {
              const pageKeys = new Set(visible.map(batchKey));
              select(
                allOnPage
                  ? selected.filter((r) => !pageKeys.has(batchKey(r)))
                  : [
                      ...new Map(
                        [...selected, ...visible].map((r) => [batchKey(r), r]),
                      ).values(),
                    ].slice(0, 500),
              );
            }}
          />
          <span>Select this page</span>
        </label>
        <button className="text-button muted" onClick={done}>
          Cancel selection
        </button>
        {!hasSelection && (
          <p className="muted" role="status">
            Select gifts to update together.
          </p>
        )}
      </div>
      {hasSelection && (
        <section
          ref={dock}
          className="buying-batch-dock"
          aria-label="Selected gifts"
        >
          <div className="buying-selection-summary">
            <p role="status">
              {selected.length} {selected.length === 1 ? "gift" : "gifts"}{" "}
              selected
            </p>
            <button
              className="text-button"
              onClick={() => {
                select([]);
                pageCheckbox.current?.focus({ preventScroll: true });
              }}
            >
              Clear
            </button>
          </div>
          <div className="buying-selection-actions">
            {primary && PrimaryIcon && (
              <button className="button" onClick={() => review(primary)}>
                <PrimaryIcon size={17} aria-hidden="true" />
                {batchLabels[primary]}
              </button>
            )}
            {others.length > 0 && (
              <ActionMenu
                name="Selected gifts"
                label={primary ? "Other statuses" : "Change status"}
                icon={<ChevronDown size={16} aria-hidden="true" />}
              >
                {others.map((op) => {
                  const Icon = icons[op];
                  return (
                    <button
                      key={op}
                      className="text-button"
                      onClick={() => review(op)}
                    >
                      <Icon size={16} aria-hidden="true" />
                      {batchLabels[op]}
                    </button>
                  );
                })}
              </ActionMenu>
            )}
          </div>
          {selected.length === 500 && (
            <p className="buying-selection-limit muted">
              You can update up to 500 gifts at a time.
            </p>
          )}
        </section>
      )}
    </>
  );
}

export function BuyingBatchReview({
  operation,
  selected,
  onSuccess,
}: {
  operation: BatchOperation;
  selected: BatchGift[];
  onSuccess: () => void;
}) {
  const { world, mutate, close, toast } = useApp();
  const dismiss = useModalDismiss();
  const initial = useRef<BatchEntry[]>(
    selected.map((r) => ({
      id: r.id,
      source: r.standalonePurchase ? "purchase" : "reservation",
      revision: r.revision,
    })),
  );
  const [entries, setEntries] = useState(initial.current);
  const [adjust, setAdjust] = useState(false);
  const [error, setError] = useState("");
  const [reviewRequired, setReviewRequired] = useState(false);
  const request: BatchRequest = { operation, entries };
  const query = useQuery({
    queryKey: ["buying-batch-review", world.me.id, request],
    queryFn: () => api<BatchReview>("buying/batch-review", request),
    placeholderData: keepPreviousData,
    enabled: entries.length > 0,
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: 0,
    gcTime: 0,
  });
  const review = entries.length ? query.data : undefined;
  const unchanged =
    review?.rows.filter((r) => !r.quantity && !r.blocker).length ?? 0;
  const update = (id: string, source: string, patch: Partial<BatchEntry>) => {
    setError("");
    setEntries((rows) =>
      rows.map((r) =>
        r.id === id && r.source === source ? { ...r, ...patch } : r,
      ),
    );
  };
  const giving = operation === "given" || operation.startsWith("given-to-");
  return (
    <Form
      dialogLayout
      className="buying-batch-form"
      cancel={() => dismiss?.()}
      submit={
        review
          ? `Update ${review.changed} ${review.changed === 1 ? "gift" : "gifts"}`
          : "Update gifts"
      }
      disabled={
        !entries.length ||
        !review ||
        query.isFetching ||
        !!query.error ||
        reviewRequired ||
        !review.changed ||
        review.rows.some((r) => !!r.blocker)
      }
      onSubmit={async () => {
        try {
          const result = await mutate<{ changed: number; units: number }>(
            "buying/batch",
            { ...request, token: review!.token },
          );
          toast(
            `${result.changed} ${result.changed === 1 ? "gift" : "gifts"} updated.`,
          );
          close();
          onSuccess();
        } catch (e) {
          setError(e instanceof Error ? e.message : "Could not update gifts.");
          setReviewRequired(true);
        }
      }}
    >
      <p>Review the quantities before updating your selected gifts.</p>
      {operation === "purchase" && (
        <p className="muted">
          This changes purchase status only. Existing spending is kept. New
          amounts and purchase dates stay unknown until you record them.
        </p>
      )}
      <button
        type="button"
        className="text-button"
        aria-expanded={adjust}
        onClick={() => setAdjust((v) => !v)}
      >
        {adjust ? "Hide quantity fields" : "Adjust quantities"}
      </button>
      {query.isFetching && <p role="status">Reviewing gifts…</p>}
      {(query.error || error) && (
        <p role="alert" className="error">
          {error ||
            (query.error instanceof Error
              ? query.error.message
              : "Could not load review.")}
        </p>
      )}
      {(query.error || reviewRequired) && (
        <button
          type="button"
          className="button secondary"
          onClick={async () => {
            setError("");
            const result = await query.refetch();
            if (result.isSuccess) setReviewRequired(false);
          }}
        >
          Review again
        </button>
      )}
      {!entries.length && (
        <p>No gifts left in this batch. Cancel to select more gifts.</p>
      )}
      {review && (
        <>
          <p role="status">
            {review.changed} {review.changed === 1 ? "gift" : "gifts"} ·{" "}
            {review.units} {review.units === 1 ? "unit" : "units"} will change.
            {unchanged > 0 && ` ${unchanged} unchanged.`}
          </p>
          <div className="buying-batch-review">
            {review.rows.map((row) => (
              <section
                key={`${row.entry.source}:${row.entry.id}`}
                className="buying-batch-review-row"
              >
                <h3>{row.title}</h3>
                <p className="muted">
                  For {row.recipients.join(" & ") || "the original recipient"}
                </p>
                <p>
                  {row.before.purchased} purchased · {row.before.inHand} in hand
                  · {row.before.given} given
                </p>
                {adjust && row.maximum > 0 ? (
                  <div className="buying-batch-fields">
                    <Field
                      label="Units to change"
                      hint={`Up to ${row.maximum}. Enter 0 to leave this gift unchanged.`}
                    >
                      <input
                        type="number"
                        min="0"
                        max={row.maximum}
                        step="1"
                        required
                        value={
                          entries.find(
                            (e) =>
                              e.id === row.entry.id &&
                              e.source === row.entry.source,
                          )?.quantity ?? row.maximum
                        }
                        onChange={(e) =>
                          update(row.entry.id, row.entry.source, {
                            quantity: Number(e.target.value),
                          })
                        }
                      />
                    </Field>
                    {operation === "given" && (
                      <Field
                        label="Still in hand"
                        hint="Adjust this for a direct delivery."
                      >
                        <input
                          type="number"
                          min="0"
                          max={row.after.purchased - row.after.given}
                          step="1"
                          required
                          value={
                            entries.find(
                              (e) =>
                                e.id === row.entry.id &&
                                e.source === row.entry.source,
                            )?.inHandQuantity ?? row.after.inHand
                          }
                          onChange={(e) =>
                            update(row.entry.id, row.entry.source, {
                              inHandQuantity: Number(e.target.value),
                            })
                          }
                        />
                      </Field>
                    )}
                  </div>
                ) : (
                  <p>
                    {row.quantity
                      ? `${row.quantity} ${row.quantity === 1 ? "unit" : "units"} to change`
                      : "No eligible units to change"}
                  </p>
                )}
                {row.quantity > 0 && (
                  <p className="muted">
                    After: {row.after.purchased} purchased · {row.after.inHand}{" "}
                    in hand · {row.after.given} given
                  </p>
                )}
                {row.blocker && (
                  <p role="alert" className="error">
                    {row.blocker}
                  </p>
                )}
                {giving && row.quantity > 0 && row.sharing && (
                  <div className="text-stack">
                    {(
                      row.sharing.automatic
                        ? row.sharing.willReveal
                        : row.sharing.shared
                    ) ? (
                      <>
                        <h4>
                          {row.after.given > 0
                            ? "What recipients can see"
                            : "Removed from recipient history"}
                        </h4>
                        <p>{row.sharing.title}</p>
                        <p>Given by {row.sharing.giverNames.join(" & ")}</p>
                        <p>
                          Recipients: {row.sharing.recipientNames.join(" & ")}
                        </p>
                        {row.sharing.guardianNames.length > 0 && (
                          <p>
                            Current guardians:{" "}
                            {row.sharing.guardianNames.join(" & ")}
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="muted">
                        This gift stays hidden under its current sharing
                        settings.
                      </p>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  className="text-button"
                  onClick={() =>
                    setEntries((rows) =>
                      rows.filter(
                        (e) =>
                          e.id !== row.entry.id ||
                          e.source !== row.entry.source,
                      ),
                    )
                  }
                >
                  Remove from batch
                </button>
              </section>
            ))}
          </div>
        </>
      )}
    </Form>
  );
}
