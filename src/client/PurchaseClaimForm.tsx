import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { PurchaseReportView } from "../shared/model";
import { api, ApiError, dollars } from "./api";
import { useApp } from "./context";
import { Field, Form, useModalDismiss } from "./components";

type Options = {
  spendingEnabled: boolean;
  purchases: {
    id: string;
    title: string;
    quantity: number;
    amountCents: number | null;
    date: string | null;
  }[];
};
type Review = {
  token: string;
  quantity: number;
  covered: number;
  requested: number;
  conflict: boolean;
  linking: boolean;
  disclosure: string;
};
const cost = (cents: number | null) =>
  cents === null ? "Amount unknown" : dollars(cents);

export function PurchaseClaimForm({
  report: original,
}: {
  report: PurchaseReportView;
}) {
  const { mutate, close, toast } = useApp();
  const dismiss = useModalDismiss();
  const [report, setReport] = useState(original);
  const [method, setMethod] = useState("new");
  const [purchaseId, setPurchaseId] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState("");
  const [review, setReview] = useState<Review>();
  const heading = useRef<HTMLHeadingElement>(null);
  const options = useQuery({
    queryKey: ["purchase-reports", "claim-options", report.id],
    queryFn: () => api<Options>(`purchase-reports/${report.id}/claim-options`),
    retry: false,
  });
  useEffect(() => {
    if (review) heading.current?.focus();
  }, [review]);
  const selected = options.data?.purchases.find((p) => p.id === purchaseId);
  const payload = () => ({
    reportId: report.id,
    revision: report.revision,
    ...(method === "existing"
      ? { purchaseId }
      : {
          amountCents:
            options.data?.spendingEnabled && amount !== ""
              ? Math.round(Number(amount) * 100)
              : null,
          date: options.data?.spendingEnabled ? date || null : null,
        }),
  });
  return (
    <Form
      dialogLayout
      className="purchase-report-form"
      dirty={!!review || !!amount || !!date || method !== "new"}
      disabled={
        !options.data || !!options.error || (method === "existing" && !selected)
      }
      submit={review ? "Claim purchase" : "Review claim"}
      cancel={() => (review ? setReview(undefined) : dismiss?.())}
      cancelLabel={review ? "Back" : "Cancel"}
      onSubmit={async (form) => {
        if (!review) {
          const current = await api<PurchaseReportView>(
            `purchase-reports/${report.id}`,
          );
          if (!current.canClaim)
            throw new Error(
              "This report is no longer available to claim. Close this dialog to refresh your reports.",
            );
          if (current.revision !== report.revision) {
            setReport(current);
            await options.refetch();
            throw new Error(
              "This report changed. Check the updated quantity and review again. Your entries are kept.",
            );
          }
          setReview(
            await api<Review>("purchase-reports/claim-preview", payload()),
          );
          return;
        }
        try {
          await mutate("purchase-reports/claim", {
            ...payload(),
            reviewToken: review.token,
            confirmed: form.has("confirmed"),
          });
        } catch (error) {
          if (error instanceof ApiError && error.status === 409) {
            setReview(undefined);
            void options.refetch();
          }
          throw error;
        }
        close();
        toast("Purchase claimed. You can manage it in Buying.");
      }}
    >
      <p className="report-gift-name">{report.title}</p>
      {options.error ? (
        <p role="alert">
          Could not load claim options.{" "}
          <button
            type="button"
            className="text-button"
            onClick={() => void options.refetch()}
          >
            Try again
          </button>
        </p>
      ) : !options.data ? (
        <p role="status">Loading claim options…</p>
      ) : review ? (
        <>
          <h3 ref={heading} tabIndex={-1}>
            Review purchase claim
          </h3>
          <p>
            {review.quantity} {review.quantity === 1 ? "item" : "items"} will
            belong to your gift plan.{" "}
            {review.linking
              ? "Your existing purchase will be linked, with no new spending entry."
              : "The report’s covered quantity will move to your purchase."}
          </p>
          {options.data.spendingEnabled && (
            <p className="muted">
              {method === "existing"
                ? cost(selected?.amountCents ?? null)
                : cost(amount === "" ? null : Math.round(Number(amount) * 100))}
              {(method === "existing" ? selected?.date : date)
                ? ` · ${method === "existing" ? selected?.date : date}`
                : " · Date unknown"}
            </p>
          )}
          <div className="report-disclosure">
            <p>{review.disclosure}</p>
          </div>
          {review.conflict && (
            <p className="notice">
              Possible duplicate gift: {review.covered} covered,{" "}
              {review.requested} wanted. Other plans and reports will be kept.
              Confirm only if you bought this quantity.
            </p>
          )}
          <label className="check">
            <input name="confirmed" type="checkbox" required />I bought all{" "}
            {review.quantity} {review.quantity === 1 ? "item" : "items"} in this
            report
            {review.linking
              ? ", and this is the same purchase"
              : " and have not recorded this purchase already"}
            .
          </label>
        </>
      ) : (
        <>
          <p>
            Claim all {report.quantity}{" "}
            {report.quantity === 1 ? "item" : "items"} as your purchase. You can
            then manage the gift in Buying.
          </p>
          {options.data.spendingEnabled ? (
            <>
              <Field label="Purchase record">
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                >
                  <option value="new">Create a purchase</option>
                  <option value="existing">Link an existing purchase</option>
                </select>
              </Field>
              {method === "existing" ? (
                <>
                  {options.data.purchases.length ? (
                    <Field
                      label="Existing purchase"
                      hint="Only your purchases for the same recipients and whole quantity are listed."
                    >
                      <select
                        required
                        value={purchaseId}
                        onChange={(e) => setPurchaseId(e.target.value)}
                      >
                        <option value="">Choose a purchase</option>
                        {options.data.purchases.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.title} · {cost(p.amountCents)}
                            {p.date ? ` · ${p.date}` : ""}
                          </option>
                        ))}
                      </select>
                    </Field>
                  ) : (
                    <p className="notice">
                      No matching purchases. Check the quantity and recipients
                      in Spending before linking. Create a purchase here only if
                      you have not recorded it already.
                    </p>
                  )}
                  <p className="muted">
                    The existing amount and date will be kept.
                  </p>
                </>
              ) : (
                <>
                  <Field
                    label="Total paid, optional"
                    hint="Actual amount in USD for all items. Leave blank if unknown."
                  >
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      max="9999999.99"
                      step="0.01"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                    />
                  </Field>
                  <Field label="Purchase date, optional">
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                    />
                  </Field>
                </>
              )}
            </>
          ) : (
            <p className="muted">
              Spending is off. You can claim this gift now and add its amount
              and date if you enable Spending later.
            </p>
          )}
          {report.protected && (
            <p className="muted">
              This purchase will stay protected. The reporter’s identity stays
              hidden.
            </p>
          )}
        </>
      )}
    </Form>
  );
}
