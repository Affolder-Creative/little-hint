import { PurchaseClaimForm } from "./PurchaseClaimForm";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ClipboardCheck, TriangleAlert, Pencil, FileX2 } from "lucide-react";
import type {
  CoverageConflict,
  GiftView,
  PurchaseReportView,
} from "../shared/model";
import { api, ApiError } from "./api";
import { useApp } from "./context";
import { Empty, Field, Form, Header, useModalDismiss } from "./components";
import { Action } from "./Action";
import { formatDateTime } from "./copy";
import "./purchase-reports.css";

type Review = {
  token: string;
  requested: number;
  covered: number;
  conflict: boolean;
  needsDuplicateConfirmation: boolean;
  disclosure: string[];
  reports: PurchaseReportView[];
};

export function ReportPurchaseAction({
  gift,
  protectedDefault = false,
}: {
  gift: GiftView;
  protectedDefault?: boolean;
}) {
  const { open } = useApp();
  if (!gift.canReportPurchase) return null;
  const action = (
    <button
      className="text-button report-purchase-action"
      onClick={() =>
        open(
          "Report someone else’s purchase",
          <PurchaseReportForm
            gift={gift}
            protectedDefault={protectedDefault}
          />,
        )
      }
    >
      <ClipboardCheck size={17} aria-hidden="true" />{" "}
      {gift.available === 0
        ? "Report someone else’s purchase"
        : "Someone else bought this"}
    </button>
  );
  return gift.available === 0 ? (
    <details className="covered-report-action">
      <summary>Already bought separately?</summary>
      <p className="muted report-purchase-help">
        Use this only to record a separate purchase that already happened.
      </p>
      {action}
    </details>
  ) : (
    <>
      {action}
      <p className="muted report-purchase-help">
        Record a purchase someone else has already made.
      </p>
    </>
  );
}

export function PurchaseReportForm({
  gift,
  report: original,
  withdraw = false,
  protectedDefault = false,
}: {
  gift?: GiftView;
  report?: PurchaseReportView;
  withdraw?: boolean;
  protectedDefault?: boolean;
}) {
  const { world, mutate, close, toast } = useApp();
  const dismiss = useModalDismiss();
  const [report, setReport] = useState(original);
  const [quantity, setQuantity] = useState(original?.quantity ?? 1);
  const [protectedReport, setProtected] = useState(
    original?.protected ?? (protectedDefault && gift?.mode !== "transparent"),
  );
  const [buyerKind, setBuyerKind] = useState(original?.buyerKind ?? "unknown");
  const [buyerPersonId, setBuyerPersonId] = useState(
    original?.buyerPersonId ?? "",
  );
  const [buyerName, setBuyerName] = useState(
    original?.buyerKind === "name" ? (original.buyerName ?? "") : "",
  );
  const [review, setReview] = useState<Review>();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (review) heading.current?.focus();
  }, [review]);
  const editBuyer = !report || report.canEditBuyer;
  const payload = () => ({
    itemId: gift?.id ?? report?.itemId,
    reportId: report?.id,
    revision: report?.revision,
    quantity,
    protected: protectedReport,
    withdraw,
    ...(editBuyer
      ? {
          buyerPersonId: buyerKind === "profile" ? buyerPersonId || null : null,
          buyerName: buyerKind === "name" ? buyerName : null,
        }
      : {}),
  });
  const dirty =
    !!review ||
    quantity !== (report?.quantity ?? 1) ||
    protectedReport !==
      (report?.protected ??
        (protectedDefault && gift?.mode !== "transparent")) ||
    buyerKind !== (report?.buyerKind ?? "unknown") ||
    buyerPersonId !== (report?.buyerPersonId ?? "") ||
    buyerName !==
      (report?.buyerKind === "name" ? (report.buyerName ?? "") : "");
  return (
    <Form
      dialogLayout
      className="purchase-report-form"
      dirty={dirty}
      submit={
        review
          ? withdraw
            ? "Withdraw report"
            : report
              ? "Save correction"
              : "Save report"
          : "Review report"
      }
      cancel={() => (review ? setReview(undefined) : dismiss?.())}
      cancelLabel={review ? "Back" : "Cancel"}
      onSubmit={async (f) => {
        if (!review) {
          if (report) {
            const current = await api<PurchaseReportView>(
              `purchase-reports/${report.id}`,
            );
            if (!current.canCorrect)
              throw new Error(
                "You no longer have access to correct this report. Your receipt is still in Your reports.",
              );
            if (current.revision !== report.revision) {
              setReport(current);
              setQuantity(current.quantity);
              setBuyerKind(current.buyerKind ?? "unknown");
              setBuyerPersonId(current.buyerPersonId ?? "");
              setBuyerName(
                current.buyerKind === "name" ? (current.buyerName ?? "") : "",
              );
              throw new Error(
                "This report changed. The latest values are loaded. Check them and review again.",
              );
            }
          }
          setReview(await api<Review>("purchase-reports/preview", payload()));
          return;
        }
        try {
          await mutate("purchase-reports/save", {
            ...payload(),
            reviewToken: review.token,
            confirmNotRecorded: f.has("notRecorded"),
            confirmConflict: f.has("conflict"),
          });
        } catch (error) {
          if (error instanceof ApiError && error.status === 409)
            setReview(undefined);
          throw error;
        }
        close();
        toast(
          withdraw
            ? "Report withdrawn. Gift availability has been updated."
            : "Purchase report saved. Your spending is unchanged.",
        );
      }}
    >
      <p className="report-gift-name">{gift?.title ?? report?.title}</p>
      {review ? (
        <>
          <h3 ref={heading} tabIndex={-1}>
            Review {withdraw ? "withdrawal" : "purchase report"}
          </h3>
          <p>
            {withdraw
              ? "Withdraw this report from gift availability? Its history will be kept."
              : `${quantity} ${quantity === 1 ? "item" : "items"} reported purchased${buyerKind === "name" && buyerName ? ` by ${buyerName}` : buyerKind === "profile" ? ` by ${world.people.find((p) => p.id === buyerPersonId)?.name ?? report?.buyerName ?? "the selected person"}` : ""}.`}
          </p>
          {!withdraw && (
            <p className="muted">
              Quantity wanted: {review.requested}. Already covered by other
              plans or reports: {review.covered}.
            </p>
          )}
          {review.reports.length > 0 && (
            <details>
              <summary>Existing reports you can see</summary>
              {review.reports.map((r) => (
                <p key={r.id}>
                  {r.quantity} reported purchased
                  {r.buyerName ? ` by ${r.buyerName}` : ""}
                  {r.protected ? " · Protected" : ""}
                </p>
              ))}
            </details>
          )}
          <div className="report-disclosure">
            {review.disclosure.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
          {review.needsDuplicateConfirmation && (
            <label className="check">
              <input name="notRecorded" type="checkbox" required />
              This is a separate purchase that has not already been recorded.
            </label>
          )}
          {review.conflict && (
            <div className="notice">
              <p>
                This report exceeds the quantity wanted. Existing gift plans and
                payments will be kept, and affected shoppers will be warned
                privately.
              </p>
              <label className="check">
                <input name="conflict" type="checkbox" required />I have
                reviewed the possible duplicate and want to save this report.
              </label>
            </div>
          )}
        </>
      ) : (
        <>
          <p className="muted">
            Record a purchase made by someone else to help prevent duplicate
            gifts. This does not add a purchase to your Buying list or anyone’s
            spending.
          </p>
          {!withdraw && (
            <Field label="Quantity purchased">
              <input
                type="number"
                min="1"
                max="999"
                required
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
              />
            </Field>
          )}
          {!report && gift?.mode !== "transparent" && (
            <Field
              label="Gift context"
              hint="Secret exchange reports keep the buyer and reporter hidden from other shoppers and admins. They do not complete an exchange assignment."
            >
              <select
                value={protectedReport ? "protected" : "ordinary"}
                onChange={(e) => setProtected(e.target.value === "protected")}
              >
                <option value="ordinary">Ordinary gift</option>
                <option value="protected">
                  Secret exchange · Protected report
                </option>
              </select>
            </Field>
          )}
          {report?.protected && (
            <p className="muted">
              Protected exchange report
              {!report.mine
                ? " · Buyer and reporter identities stay hidden"
                : ""}
              .
            </p>
          )}
          {!withdraw && editBuyer && (
            <>
              <Field
                label="Who bought it?"
                hint="Optional. A linked buyer can later claim this purchase themselves. Naming them does not change their spending."
              >
                <select
                  value={buyerKind}
                  onChange={(e) =>
                    setBuyerKind(e.target.value as typeof buyerKind)
                  }
                >
                  <option value="unknown">Leave buyer unnamed</option>
                  <option value="profile">Select a profile</option>
                  <option value="name">Enter a name</option>
                </select>
              </Field>
              {buyerKind === "profile" && (
                <Field label="Buyer profile">
                  <select
                    value={buyerPersonId}
                    onChange={(e) => setBuyerPersonId(e.target.value)}
                    required
                  >
                    <option value="">Choose a person</option>
                    {buyerPersonId &&
                      !world.people.some((p) => p.id === buyerPersonId) && (
                        <option value={buyerPersonId}>
                          {report?.buyerName ?? "Previously selected buyer"}
                        </option>
                      )}
                    {world.people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              {buyerKind === "name" && (
                <Field
                  label="Buyer name"
                  hint="This name is kept as written; it will not connect to an account later."
                >
                  <input
                    value={buyerName}
                    maxLength={160}
                    onChange={(e) => setBuyerName(e.target.value)}
                    required
                    autoComplete="off"
                  />
                </Field>
              )}
            </>
          )}
        </>
      )}
    </Form>
  );
}

export function PurchaseReportRow({
  report: r,
  receipt = false,
}: {
  report: PurchaseReportView;
  receipt?: boolean;
}) {
  const { open } = useApp();
  return (
    <div className="purchase-report-row">
      <div>
        {receipt && (
          <h3>
            {r.sourceState === "active" ? (
              <Link to={`/gift/${r.itemId}`}>{r.title}</Link>
            ) : (
              r.title
            )}
          </h3>
        )}
        <p>
          <strong>
            {r.status === "withdrawn"
              ? "Report withdrawn"
              : r.status === "claimed"
                ? `${r.quantity} claimed by buyer`
                : `${r.quantity} reported purchased`}
          </strong>
          {r.buyerName ? ` · Bought by ${r.buyerName}` : ""}
        </p>
        {r.protected && <p className="muted">Protected exchange report</p>}
        {r.reporterName && (
          <p className="muted">
            {r.mine ? "Reported by you" : `Reported by ${r.reporterName}`}
            {r.createdAt ? ` · ${formatDateTime(r.createdAt)}` : ""}
          </p>
        )}
        {receipt && r.sourceState !== "active" && (
          <p className="muted">
            The original gift is {r.sourceState}. This receipt is kept for your
            records.
          </p>
        )}
        {!!r.history?.length && (
          <details className="report-history">
            <summary>Report history</summary>
            {r.history.map((entry, index) => (
              <p key={index}>
                {entry.action === "reported"
                  ? "Reported"
                  : entry.action === "corrected"
                    ? "Corrected"
                    : entry.action === "claimed"
                      ? "Claimed"
                      : "Withdrawn"}{" "}
                · {entry.quantity}
                {entry.buyerName ? ` · ${entry.buyerName}` : ""} ·{" "}
                {formatDateTime(entry.at)}
              </p>
            ))}
          </details>
        )}
      </div>
      {r.claimedReservationId && (
        <Link
          className="text-button"
          to={`/buying?reservation=${r.claimedReservationId}`}
        >
          Manage purchase
        </Link>
      )}
      {r.canClaim && (
        <button
          className="text-button"
          onClick={() =>
            open("Claim your purchase", <PurchaseClaimForm report={r} />)
          }
        >
          Claim purchase
        </button>
      )}
      {r.canCorrect && (
        <div className="actions report-actions">
          <button
            className="text-button"
            onClick={() =>
              open("Correct purchase report", <PurchaseReportForm report={r} />)
            }
          >
            <Pencil size={16} aria-hidden="true" /> Correct report
          </button>
          <button
            className="text-button danger"
            onClick={() =>
              open(
                "Withdraw purchase report",
                <PurchaseReportForm report={r} withdraw />,
              )
            }
          >
            <FileX2 size={16} aria-hidden="true" /> Withdraw report
          </button>
        </div>
      )}
    </div>
  );
}

export function YourReports() {
  const { world } = useApp();
  const query = useQuery({
    queryKey: ["purchase-reports", world.me.id],
    queryFn: () => api<PurchaseReportView[]>("purchase-reports"),
    retry: false,
  });
  const claims = useQuery({
    queryKey: ["purchase-reports", "claims", world.me.id],
    queryFn: () => api<PurchaseReportView[]>("purchase-reports/claims"),
    retry: false,
  });
  return (
    <>
      <Link className="back-link" to="/buying">
        Back to Buying
      </Link>
      <Header
        title="Your reports"
        description="Review reported purchases and claim gifts you bought."
      />
      {claims.error ? (
        <p role="alert">
          Could not load purchases to claim.{" "}
          <button className="text-button" onClick={() => void claims.refetch()}>
            Try again
          </button>
        </p>
      ) : !claims.data ? (
        <p role="status">Checking purchases to claim…</p>
      ) : (
        claims.data.length > 0 && (
          <section
            className="claim-reports-section"
            aria-labelledby="claim-reports-heading"
          >
            <h2 id="claim-reports-heading">Your reported purchases</h2>
            <p className="muted">
              Named as the buyer? Claim the purchase to manage it yourself.
            </p>
            {claims.data.map((r) => (
              <PurchaseReportRow key={r.id} report={r} receipt />
            ))}
          </section>
        )
      )}
      <section aria-labelledby="reported-by-you-heading">
        <h2 id="reported-by-you-heading">Reported by you</h2>
        {query.error ? (
          <p role="alert">
            Could not load reports.{" "}
            <button
              className="text-button"
              onClick={() => void query.refetch()}
            >
              Try again
            </button>
          </p>
        ) : !query.data ? (
          <p role="status">Loading reports…</p>
        ) : query.data.length ? (
          query.data.map((r) => (
            <PurchaseReportRow key={r.id} report={r} receipt />
          ))
        ) : claims.data?.length ? (
          <p className="muted">
            You have not reported any purchases for someone else.
          </p>
        ) : (
          <Empty title="No purchases reported">
            Open a gift and choose Someone else bought this when you know it has
            already been purchased.
          </Empty>
        )}
      </section>
    </>
  );
}

export function CoverageWarning({
  reservationId,
  conflict,
  compact = false,
}: {
  reservationId: string;
  conflict?: CoverageConflict;
  compact?: boolean;
}) {
  const { mutate, open } = useApp();
  const [reviewed, setReviewed] = useState<string>();
  if (!conflict) return null;
  const acknowledged = conflict.reviewed || reviewed === conflict.token;
  if (compact)
    return (
      <div className="coverage-warning-compact">
        <span>
          <TriangleAlert size={16} aria-hidden="true" /> Possible duplicate gift
        </span>
        <button
          type="button"
          className="text-button"
          onClick={() =>
            open(
              "Possible duplicate gift",
              <CoverageReview
                reservationId={reservationId}
                conflict={{ ...conflict, reviewed: acknowledged }}
                onReviewed={() => setReviewed(conflict.token)}
              />,
            )
          }
        >
          {acknowledged ? "View details" : "Review details"}
        </button>
      </div>
    );
  return (
    <div className="coverage-warning">
      <p>
        <strong>Possible duplicate gift</strong>
      </p>
      <p>{conflict.message}</p>
      <p className="muted">
        Your plan and payments are kept. Review this warning before recording
        any further purchase or payment.
      </p>
      {acknowledged ? (
        <p className="muted">You reviewed the current warning.</p>
      ) : (
        <Action
          secondary
          onClick={async () => {
            await mutate("reservations/review-coverage", {
              id: reservationId,
              token: conflict.token,
            });
            setReviewed(conflict.token);
          }}
        >
          I have reviewed this warning
        </Action>
      )}
    </div>
  );
}

function CoverageReview({
  reservationId,
  conflict,
  onReviewed,
}: {
  reservationId: string;
  conflict: CoverageConflict;
  onReviewed: () => void;
}) {
  const { mutate, close, toast } = useApp();
  return (
    <Form
      dialogLayout
      className="purchase-report-form"
      submit={conflict.reviewed ? "Done" : "Acknowledge"}
      cancel={close}
      onSubmit={async () => {
        if (!conflict.reviewed) {
          await mutate("reservations/review-coverage", {
            id: reservationId,
            token: conflict.token,
          });
          onReviewed();
          toast("Duplicate warning reviewed.");
        }
        close();
      }}
    >
      <p>{conflict.message}</p>
      <p>
        Your plan and payments are kept. After reviewing, you can still record a
        purchase or payment that happened.
      </p>
      {conflict.reviewed && (
        <p className="muted">You reviewed the current warning.</p>
      )}
    </Form>
  );
}
