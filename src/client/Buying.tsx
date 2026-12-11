import { StockBadge } from "./Availability";
import { MonetaryBuying, useMonetaryPlans } from "./MonetaryGifts";
import { OverflowFilters } from "./OverflowFilters";
import {
  BuyingBatchToolbar,
  BuyingPageSelection,
  batchKey,
  type BatchGift,
} from "./BuyingBatch";
import { GivingAction } from "./Giving";
import { CoverageWarning } from "./PurchaseReports";
import { ContributionOfferHistory } from "./ContributionOffers";
import {
  buyingSorts,
  buyingSortLabels,
  sortBuying,
  type BuyingSort,
} from "../shared/buying-sort";
import { formatPrice, priceTotal } from "../shared/price";
import { shoppingUrl } from "../shared/shopping-offers";
import { dismissActionMenu } from "./menu-dismiss";
import { InfoHelp } from "./InfoHelp";
import { GiftPlanDetail, sourceLabels } from "./GiftPlanDetail";
import {
  CollectionStatus,
  Pagination,
  useCollection,
  useCollectionPage,
} from "./Pagination";
import type { BuyingPage } from "../shared/pagination";
import { UpdatePurchase } from "./UpdatePurchase";
import { useBuyingHistory } from "./useBuyingHistory";
import {
  matchesArrival,
  arrivalLabel,
  type ArrivalFilter,
} from "../shared/arrival";
import { SpendingSummary, PurchaseForm, RecordForm } from "./Spending";
import { Action } from "./Action";
import { useNavigationState } from "./NavigationScroll";
import {
  ContributionSpendingGuidance,
  ShareCostForm,
  SpendingGuidance,
} from "./SpendingGuidance";
import { reservationSpendingContext } from "../shared/spending-guidance";
import { ActionMenu, useOrganization } from "./Management";
import { contributionStatus } from "./copy";
import { Confirm } from "./Confirm";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ListChecks,
  X,
  PackageCheck,
  PackagePen,
  ArrowRight,
  Gift,
  Pencil,
  Users,
  CircleX,
  ExternalLink,
  Check,
} from "lucide-react";
import type { Reservation } from "../shared/model";
import { dollars } from "./api";
import { useApp } from "./context";
import {
  Form,
  Field,
  Empty,
  GiftPhoto,
  PrivateIdeaBadge,
  isPrivateIdea,
  privateIdeaDescription,
  Header,
} from "./components";
import { value } from "./forms";
export function Buying() {
  const monetary = useMonetaryPlans();
  const { world, open, mutate, toast, close } = useApp();
  const history = useBuyingHistory("contributions");
  const contributions = history.data?.pages.flatMap((p) => p.rows) ?? [];
  const [showCancelled, setShowCancelled] = useState(false);
  const cancelled = useBuyingHistory("cancelled", showCancelled);
  const [view, setView] = useNavigationState<
    "needs-buying" | "purchased" | "all"
  >("buyingView", "needs-buying");
  const [arrival, setArrival] = useNavigationState<ArrivalFilter>(
    "buyingArrival",
    "all",
  );
  const toolbar = useRef<HTMLDivElement>(null);
  const pageCheckbox = useRef<HTMLInputElement>(null);
  const selectButton = useRef<HTMLButtonElement>(null);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<BatchGift[]>([]);
  useEffect(() => {
    setSelected([]);
  }, [view, arrival]);
  const toggleSelected = (row: BatchGift) =>
    setSelected((rows) =>
      rows.some((r) => batchKey(r) === batchKey(row))
        ? rows.filter((r) => batchKey(r) !== batchKey(row))
        : rows.length < 500
          ? [...rows, row]
          : rows,
    );
  const activeView = useRef<HTMLButtonElement>(null);
  const activeArrival = useRef<HTMLButtonElement>(null);
  const rowFocus = useRef<HTMLElement | null>(null);
  const arrivalFocus = useRef(false);
  const [focusRequest, setFocusRequest] = useState(0);
  useEffect(() => {
    if (!focusRequest) return;
    // Wait for React to close the dialog and finish restoring its opener.
    (
      (rowFocus.current?.isConnected ? rowFocus.current : null) ??
      (view === "purchased" && arrivalFocus.current
        ? (activeArrival.current ?? activeView.current)
        : activeView.current) ??
      document.getElementById("main")
    )?.focus({
      preventScroll: true,
    });
  }, [focusRequest]);
  const settings = useOrganization("buying", "newest");
  const sort: BuyingSort = buyingSorts.includes(settings.sort as BuyingSort)
    ? (settings.sort as BuyingSort)
    : "newest";
  const [sortBusy, setSortBusy] = useState(false);
  const [sortError, setSortError] = useState("");
  const pagination = useCollectionPage(`${view}:${arrival}:${sort}`);
  const query = useCollection<BuyingPage>(
    `buying/active?view=${view}&arrival=${arrival}&sort=${sort}&page=${pagination.page}`,
  );
  const remote = world.paged ? query.data : undefined;
  useEffect(() => {
    if (remote && !query.isPlaceholderData && remote.page !== pagination.page)
      pagination.clamp(remote.page);
  }, [remote?.page, query.isPlaceholderData, pagination.page]);
  const reservations =
    remote?.rows ?? world.buying.filter((r) => r.quantity > 0);
  const needsBuying = reservations.filter((r) => r.purchased < r.quantity);
  const matchesView = (
    r: Pick<
      Reservation,
      "quantity" | "purchased" | "inHandQuantity" | "givenQuantity"
    >,
  ) =>
    view === "all" ||
    (view === "purchased"
      ? r.purchased > 0 &&
        matchesArrival(r.purchased, r.inHandQuantity, arrival, r.givenQuantity)
      : r.purchased < r.quantity);
  const visible = sortBuying(reservations.filter(matchesView), sort);
  const focusView = (arrivalChanged = false) => {
    rowFocus.current = null;
    arrivalFocus.current = arrivalChanged;
    setFocusRequest((request) => request + 1);
  };
  if (world.paged && (!query.data || query.error))
    return <CollectionStatus query={query} />;
  const allCount = remote?.counts.all ?? reservations.length;
  const needsCount = remote?.counts.needsBuying ?? needsBuying.length;
  const sortControl = allCount > 0 && (
    <label className="buying-sort" data-value={buyingSortLabels[sort]}>
      <span className="sr-only">Sort gift plans</span>
      <select
        aria-label="Sort gift plans"
        value={sort}
        disabled={sortBusy}
        onChange={async (event) => {
          setSortBusy(true);
          setSortError("");
          try {
            await settings.save(event.target.value as BuyingSort);
          } catch (error) {
            setSortError(
              error instanceof Error
                ? error.message
                : "Could not save sort. Try again.",
            );
          } finally {
            setSortBusy(false);
          }
        }}
      >
        {buyingSorts.map((key) => (
          <option key={key} value={key}>
            {buyingSortLabels[key]}
          </option>
        ))}
      </select>
    </label>
  );
  const SelectionIcon = selecting ? X : ListChecks;
  const selectionControl = allCount > 0 && (
    <button
      ref={selecting ? undefined : selectButton}
      className="text-button muted buying-selection-toggle"
      onClick={() => {
        if (selecting) {
          setSelecting(false);
          setSelected([]);
          requestAnimationFrame(() => selectButton.current?.focus());
        } else setSelecting(true);
      }}
    >
      <SelectionIcon size={16} aria-hidden="true" />
      <span className="buying-selection-label">
        {selecting ? "Cancel selection" : "Select gifts"}
      </span>
    </button>
  );
  const paging = (position: string) => (
    <Pagination
      paginate={world.paged === true}
      page={remote?.page ?? 1}
      total={remote?.total ?? visible.length}
      change={pagination.setPage}
      busy={query.isFetching}
      position={position}
      leadingControls={
        position === "above" && selecting ? (
          <BuyingPageSelection
            selected={selected}
            visible={visible}
            select={setSelected}
            checkbox={pageCheckbox}
          />
        ) : undefined
      }
      controls={
        position === "above" ? (
          <>
            {selectionControl}
            {sortControl}
          </>
        ) : undefined
      }
    />
  );
  return (
    <>
      <Header
        title="Your gift plans"
        description="Keep track of gifts you’re buying and helping pay for."
      >
        <Link className="button secondary" to="/buying/shared">
          Manage recipient sharing
        </Link>
        <Link className="text-button" to="/reports">
          Your reports
        </Link>
      </Header>
      <MonetaryBuying />
      <GiftPlanDetail />
      <SpendingSummary />
      {allCount > 0 && (
        <div
          className="tabs buying-views"
          role="group"
          aria-label="Gift purchase status"
        >
          {(
            [
              ["needs-buying", "Needs buying", needsCount],
              [
                "purchased",
                "Purchased",
                remote?.counts.purchased ??
                  reservations.filter((r) => r.purchased > 0).length,
              ],
              ["all", "All", allCount],
            ] as const
          ).map(([key, label, count]) => (
            <button
              key={key}
              ref={view === key ? activeView : undefined}
              aria-pressed={view === key}
              onClick={() => setView(key)}
            >
              {label} ({count})
            </button>
          ))}
        </div>
      )}
      {view === "purchased" && allCount > 0 && (
        <OverflowFilters label="Gift arrival status">
          {(
            [
              ["all", "All purchased"],
              ["awaiting", "Awaiting arrival"],
              ["in-hand", "In hand"],
              ["given", "Given"],
            ] as const
          ).map(([key, label]) => {
            const count =
              key === "all"
                ? (remote?.counts.purchased ??
                  reservations.filter((r) => r.purchased > 0).length)
                : ((key === "awaiting"
                    ? remote?.counts.awaiting
                    : key === "given"
                      ? remote?.counts.given
                      : remote?.counts.inHand) ??
                  reservations.filter(
                    (r) =>
                      r.purchased > 0 &&
                      matchesArrival(
                        r.purchased,
                        r.inHandQuantity,
                        key,
                        r.givenQuantity,
                      ),
                  ).length);
            return (
              <button
                key={key}
                type="button"
                ref={arrival === key ? activeArrival : undefined}
                aria-pressed={arrival === key}
                onClick={() => setArrival(key)}
              >
                <span className="arrival-filter-label">
                  {label} <span>{count}</span>
                </span>
              </button>
            );
          })}
        </OverflowFilters>
      )}
      <div
        ref={toolbar}
        className={`buying-toolbar${selecting ? " is-selecting" : ""}`}
      >
        {paging("above")}
      </div>
      {allCount > 0 && selecting && (
        <BuyingBatchToolbar
          selected={selected}
          preferredOperations={
            view === "needs-buying"
              ? ["purchase"]
              : view === "purchased"
                ? arrival === "given"
                  ? []
                  : arrival === "in-hand"
                    ? ["given", "in-hand"]
                    : ["in-hand", "given"]
                : ["purchase", "in-hand", "given"]
          }
          anchor={toolbar}
          pageCheckbox={pageCheckbox}
          select={setSelected}
          success={() => {
            setSelecting(false);
            setSelected([]);
            focusView(true);
          }}
        />
      )}
      {sortError && (
        <p role="alert" className="error">
          {sortError}
        </p>
      )}
      <div
        ref={pagination.target}
        tabIndex={-1}
        className="collection-results buying-results"
        role="region"
        aria-label="Gift plans"
      >
        {visible.length > 0 ? (
          <div className="buying-list">
            {visible.map((r) => {
              const remaining = r.purchased - (r.givenQuantity ?? 0);
              const arrivalAction = r.purchased > (r.givenQuantity ?? 0) && (
                <Action
                  secondary
                  onClick={async (button) => {
                    const completed = r.inHandQuantity === remaining;
                    const menu = button
                      .closest(".buying-row")
                      ?.querySelector<HTMLElement>("summary");
                    const save = async (inHandQuantity: number | null) => {
                      await mutate("buying/arrival", {
                        id: r.id,
                        revision: r.revision,
                        source: r.standalonePurchase
                          ? "purchase"
                          : "reservation",
                        inHandQuantity,
                      });
                      toast(
                        inHandQuantity === null
                          ? "Marked as awaiting arrival."
                          : inHandQuantity === remaining
                            ? "Marked as in hand."
                            : "Arrival status updated.",
                      );
                      if (
                        view === "purchased" &&
                        !matchesArrival(
                          r.purchased,
                          inHandQuantity ?? undefined,
                          arrival,
                          r.givenQuantity,
                        )
                      )
                        focusView(true);
                      else if (inHandQuantity === remaining && menu) {
                        rowFocus.current = menu;
                        setFocusRequest((request) => request + 1);
                      }
                    };
                    if (remaining === 1 && (r.inHandQuantity ?? 0) === 0) {
                      await save(1);
                      return;
                    }
                    open(
                      completed ? "Edit arrival" : "Record arrival",
                      <Form
                        submit="Save arrival status"
                        onSubmit={async (f) => {
                          await save(
                            f.get("clearArrival") === "on"
                              ? null
                              : Number(f.get("inHandQuantity")),
                          );
                          close();
                        }}
                      >
                        <p>
                          <strong>{r.titleSnapshot}</strong>
                        </p>
                        <Field
                          label="Quantity in hand"
                          hint={`You have purchased ${r.purchased}. Only you can see this status.`}
                        >
                          <input
                            name="inHandQuantity"
                            type="number"
                            min="0"
                            max={r.purchased - (r.givenQuantity ?? 0)}
                            defaultValue={r.inHandQuantity ?? 0}
                            required
                          />
                        </Field>
                        <label className="check">
                          <input type="checkbox" name="clearArrival" /> Mark
                          remaining units as awaiting arrival
                        </label>
                      </Form>,
                    );
                  }}
                >
                  {r.inHandQuantity === remaining ? (
                    <PackagePen size={17} aria-hidden="true" />
                  ) : (
                    <PackageCheck size={17} aria-hidden="true" />
                  )}
                  {r.inHandQuantity === remaining
                    ? "Edit arrival"
                    : remaining === 1 && (r.inHandQuantity ?? 0) === 0
                      ? "Mark as in hand"
                      : "Record arrival"}
                </Action>
              );
              const arrivalComplete =
                r.purchased > 0 && r.inHandQuantity === remaining;
              const pendingArrivalAction = arrivalComplete
                ? null
                : arrivalAction;
              const needsBuying = r.purchased < r.quantity;
              const quickPurchase =
                !!r.item && r.quantity === 1 && r.purchased === 0;
              const shopFirst = needsBuying && !!r.item?.url;
              const shopAction = r.item?.url ? (
                <a
                  className={
                    shopFirst ? "button secondary small" : "text-button"
                  }
                  href={shoppingUrl(r.item)}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Visit shop for ${r.titleSnapshot} (opens in a new tab)`}
                  onClick={(event) => dismissActionMenu(event.currentTarget)}
                >
                  Visit shop <ExternalLink size={16} aria-hidden="true" />
                </a>
              ) : null;
              const markAction = (
                <Action
                  secondary
                  onClick={async (button) => {
                    if (world.spendingEnabled) {
                      dismissActionMenu(button);
                      open(
                        "Mark as purchased",
                        <PurchaseForm
                          reservation={r}
                          onSuccess={() => {
                            toast("Purchase saved.");
                            focusView();
                          }}
                        />,
                      );
                      return;
                    }
                    await mutate("reservations/update", {
                      id: r.id,
                      revision: r.revision,
                      quantity: 1,
                      purchased: 1,
                    });
                    toast(
                      view === "needs-buying"
                        ? "Marked as purchased. Find it in Purchased to update or cancel."
                        : "Marked as purchased. Use Update purchase if your plans change.",
                    );
                    if (view === "needs-buying") focusView();
                  }}
                  label={`Mark ${r.titleSnapshot} as purchased`}
                >
                  <Check size={16} aria-hidden="true" /> Mark as purchased
                </Action>
              );
              const updateAction = (
                <button
                  className="button secondary small"
                  onClick={() =>
                    world.spendingEnabled &&
                    r.purchased < r.quantity &&
                    view !== "purchased"
                      ? open(
                          "Mark as purchased",
                          <PurchaseForm
                            reservation={r}
                            onSuccess={() => {
                              toast("Purchase saved.");
                              focusView();
                            }}
                          />,
                        )
                      : world.spendingEnabled
                        ? open(
                            "Update purchase",
                            <UpdatePurchase
                              reservation={r}
                              onSuccess={() => {
                                toast("Purchase updated.");
                                focusView();
                              }}
                            />,
                          )
                        : open(
                            "Update purchase",
                            <Form
                              submit="Save purchase status"
                              onSubmit={async (f) => {
                                await mutate("reservations/update", {
                                  id: r.id,
                                  revision: r.revision,
                                  quantity: r.quantity,
                                  purchased: Number(value(f, "purchased")),
                                });
                                close();
                                toast("Purchase status updated.");
                                if (
                                  !matchesView({
                                    quantity: r.quantity,
                                    purchased: Number(value(f, "purchased")),
                                  })
                                )
                                  focusView();
                              }}
                            >
                              <p>
                                <strong>{r.titleSnapshot}</strong>
                                {r.item
                                  ? ` · For ${r.item.recipientNames.join(" & ")}`
                                  : ""}
                              </p>
                              <Field label="Quantity purchased">
                                <input
                                  name="purchased"
                                  type="number"
                                  min="0"
                                  max={r.quantity}
                                  defaultValue={r.purchased}
                                  required
                                />
                              </Field>
                              <p>
                                {isPrivateIdea(r.item)
                                  ? privateIdeaDescription
                                  : "Mark what you have bought so others know it is covered."}{" "}
                                If your plans change, choose Cancel reservation.
                              </p>
                            </Form>,
                          )
                  }
                >
                  <Pencil size={16} aria-hidden="true" /> Update purchase
                </button>
              );
              return (
                <div
                  className={`buying-row${selecting ? " buying-row-selectable" : ""}`}
                  data-selected={
                    selecting &&
                    selected.some((v) => batchKey(v) === batchKey(r))
                  }
                  key={r.id}
                  onClick={
                    selecting
                      ? (event) => {
                          if (
                            (event.target as HTMLElement).closest(
                              "a, button, input, label, summary",
                            )
                          )
                            return;
                          toggleSelected(r);
                        }
                      : undefined
                  }
                >
                  {selecting && (
                    <label className="check buying-gift-selection">
                      <input
                        type="checkbox"
                        checked={selected.some(
                          (v) => batchKey(v) === batchKey(r),
                        )}
                        disabled={
                          selected.length >= 500 &&
                          !selected.some((v) => batchKey(v) === batchKey(r))
                        }
                        onChange={() => toggleSelected(r)}
                      />
                      <span className="sr-only">Select {r.titleSnapshot}</span>
                    </label>
                  )}
                  {selecting ? (
                    <span className="buying-selection-photo">
                      {r.item ? (
                        <GiftPhoto gift={r.item} />
                      ) : (
                        <Gift size={36} />
                      )}
                    </span>
                  ) : r.item ? (
                    <Link
                      to={`/gift/${r.item.id}`}
                      data-navigation-focus={`reservation-${r.id}`}
                      aria-label={`View ${r.titleSnapshot}`}
                    >
                      <GiftPhoto gift={r.item} />
                    </Link>
                  ) : (
                    <Gift size={36} />
                  )}
                  <div className="buying-gift-content">
                    <h2>
                      {r.item && !selecting ? (
                        <Link to={`/gift/${r.item.id}`}>{r.titleSnapshot}</Link>
                      ) : (
                        r.titleSnapshot
                      )}
                    </h2>
                    {r.item?.parentTitle && (
                      <p className="muted">Part of {r.item.parentTitle}</p>
                    )}
                    {r.sourceState && r.sourceState !== "active" && (
                      <p>
                        {sourceLabels[r.sourceState]} ·{" "}
                        <Link to={`/buying?reservation=${r.id}`}>
                          Review gift plan
                        </Link>
                      </p>
                    )}
                    {!selecting && (
                      <CoverageWarning
                        compact
                        reservationId={r.id}
                        conflict={r.coverageConflict}
                      />
                    )}
                    <div className="idea-privacy">
                      {isPrivateIdea(r.item) && (
                        <InfoHelp
                          title="Only me"
                          triggerLabel={<PrivateIdeaBadge gift={r.item} />}
                        >
                          {privateIdeaDescription}
                        </InfoHelp>
                      )}
                    </div>
                    <p>
                      {r.standalonePurchase
                        ? `For ${r.standalonePurchase.recipientNames.join(" & ")}`
                        : r.item
                          ? `For ${r.item.recipientNames.join(" & ")}`
                          : "Access to the original gift has changed."}
                    </p>
                    {r.item && <StockBadge gift={r.item} />}
                    <p className="buying-price">
                      {r.item?.priceCents != null ? (
                        <>
                          Listed price {formatPrice(r.item)}
                          {r.quantity > 1 && (
                            <>
                              {" "}
                              each ·{" "}
                              {formatPrice(
                                priceTotal(r.item, r.quantity),
                              )} for {r.quantity}
                            </>
                          )}
                        </>
                      ) : (
                        "Price not listed"
                      )}
                    </p>
                    {(!selecting || r.purchased < r.quantity) && (
                      <span className="status">
                        {r.purchased === r.quantity
                          ? "Purchased"
                          : r.purchased
                            ? `${r.purchased} of ${r.quantity} purchased`
                            : "Reserved"}
                      </span>
                    )}
                    {r.purchased > 0 && (
                      <p className="muted">
                        {r.givenQuantity
                          ? `${r.givenQuantity} of ${r.purchased} given${r.inHandQuantity ? ` · ${r.inHandQuantity} still in hand` : ""}`
                          : arrivalLabel(r.purchased, r.inHandQuantity)}
                      </p>
                    )}
                    {(r.exchangeId || r.protectedReport) && (
                      <p className="muted">
                        {r.protectedReport
                          ? "Protected purchase"
                          : "Secret gift exchange"}
                      </p>
                    )}
                    <SpendingGuidance
                      context={reservationSpendingContext(world, r)}
                      sharedGift={
                        r.poolTargetCents
                          ? {
                              priceCents: r.item?.priceCents ?? null,
                              priceMaxCents: r.item?.priceMaxCents,
                              quantity: r.quantity,
                              poolTargetCents: r.poolTargetCents,
                              poolTotalCents: r.poolTotalCents,
                            }
                          : undefined
                      }
                    />
                  </div>
                  {!selecting && (
                    <div className="actions">
                      {r.standalonePurchase
                        ? pendingArrivalAction
                        : !needsBuying || view === "purchased"
                          ? pendingArrivalAction
                          : shopFirst
                            ? shopAction
                            : quickPurchase
                              ? markAction
                              : updateAction}
                      <GivingAction reservation={r} />
                      <ActionMenu name={r.titleSnapshot} label="More actions">
                        {arrivalComplete && arrivalAction}
                        {r.standalonePurchase ? (
                          <button
                            className="text-button"
                            onClick={() =>
                              open(
                                "Edit purchase",
                                <RecordForm record={r.standalonePurchase!} />,
                              )
                            }
                          >
                            {" "}
                            <Pencil size={16} aria-hidden="true" /> Edit
                            purchase
                          </button>
                        ) : (
                          <>
                            {(!needsBuying || view === "purchased") &&
                              updateAction}
                            {needsBuying &&
                              view !== "purchased" &&
                              !arrivalComplete &&
                              arrivalAction}
                            {shopFirst && quickPurchase && markAction}
                            {(shopFirst || quickPurchase) &&
                              view !== "purchased" &&
                              updateAction}
                            {(!needsBuying || view === "purchased") &&
                              shopAction}
                            {!r.exchangeId &&
                              !r.protectedReport &&
                              r.item &&
                              !r.item.archived && (
                                <button
                                  className="text-button"
                                  onClick={() =>
                                    open(
                                      "Share the cost",
                                      <ShareCostForm reservation={r} />,
                                    )
                                  }
                                >
                                  <Users size={16} aria-hidden="true" />
                                  {r.poolCostReview
                                    ? "Review shared cost"
                                    : r.poolTargetCents !== undefined
                                      ? "Edit contribution goal"
                                      : "Share the cost"}
                                </button>
                              )}
                            <button
                              className="text-button danger menu-destructive"
                              onClick={() =>
                                open(
                                  "Cancel reservation",
                                  <Form
                                    submit="Cancel selected quantity"
                                    onSubmit={async (f) => {
                                      const release = Number(
                                        value(f, "release"),
                                      );
                                      const qty = r.quantity - release;
                                      await mutate("reservations/update", {
                                        id: r.id,
                                        revision: r.revision,
                                        quantity: qty,
                                        purchased: Math.min(r.purchased, qty),
                                      });
                                      close();
                                      if (
                                        !qty ||
                                        !matchesView({
                                          quantity: qty,
                                          purchased: Math.min(r.purchased, qty),
                                        })
                                      )
                                        focusView();
                                    }}
                                  >
                                    <p>
                                      <strong>{r.titleSnapshot}</strong>
                                      {r.item
                                        ? ` · For ${r.item.recipientNames.join(" & ")}`
                                        : ""}
                                    </p>
                                    <Field label="Quantity to cancel">
                                      <input
                                        name="release"
                                        type="number"
                                        min="1"
                                        max={r.quantity}
                                        defaultValue={r.quantity}
                                        required
                                      />
                                    </Field>
                                    <p>
                                      The quantity you cancel becomes available
                                      for others to reserve. This also reduces
                                      the quantity marked as purchased if it is
                                      higher than your remaining reservation. It
                                      does not cancel a shop order or refund a
                                      payment.
                                    </p>
                                  </Form>,
                                )
                              }
                            >
                              <CircleX size={16} aria-hidden="true" /> Cancel
                              reservation
                            </button>
                          </>
                        )}
                      </ActionMenu>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : allCount > 0 ? (
          <Empty
            title={
              view === "needs-buying"
                ? "Nothing left to buy"
                : arrival === "awaiting"
                  ? "No gifts awaiting arrival"
                  : arrival === "in-hand"
                    ? "No gifts marked in hand"
                    : "No purchases marked yet"
            }
            action={
              <button
                className="button secondary"
                onClick={() => {
                  if (view === "purchased" && arrival !== "all")
                    setArrival("all");
                  else
                    setView(
                      view === "needs-buying" ? "purchased" : "needs-buying",
                    );
                  focusView(view === "purchased" && arrival !== "all");
                }}
              >
                {view === "needs-buying"
                  ? "View purchased gifts"
                  : arrival !== "all"
                    ? "View all purchased gifts"
                    : "View gifts to buy"}
              </button>
            }
          >
            {view === "needs-buying"
              ? "All your reserved quantities are marked purchased. You can still review or change them in Purchased."
              : "Purchased quantities appear here, including gifts that still need more buying. Use All purchased to review gifts whose arrival is not recorded."}
          </Empty>
        ) : monetary.data?.length ? null : (
          <Empty
            title="No gift plans yet"
            action={
              <Link className="button" to="/people">
                View wish lists <ArrowRight size={16} />
              </Link>
            }
          >
            Reserve a gift from someone’s list and you’ll find it here.
          </Empty>
        )}
      </div>
      {world.paged && paging("below")}
      <details
        className="detail-section"
        onToggle={(event) => setShowCancelled(event.currentTarget.open)}
      >
        <summary>Cancelled reservations</summary>
        {cancelled.isPending && showCancelled && (
          <p role="status">Loading cancelled reservations…</p>
        )}
        {cancelled.data?.pages
          .flatMap((p) => p.rows)
          .map((r) => (
            <div className="reservation-row" key={r.id}>
              <div>
                <strong>{r.titleSnapshot}</strong>
                <p>
                  {r.cancellationActorName
                    ? `Cancelled by ${r.cancellationActorName}`
                    : r.cancellation?.reason === "access" ||
                        r.cancellation?.reason === "system"
                      ? "Cancelled automatically"
                      : "Cancelled"}{" "}
                  · first reserved by {world.me.name} on{" "}
                  {new Date(r.createdAt).toLocaleDateString("en-US", {
                    month: "2-digit",
                    day: "2-digit",
                    year: "numeric",
                  })}
                </p>
              </div>
            </div>
          ))}
        {cancelled.data?.pages[0].rows.length === 0 && (
          <p>No cancelled reservations.</p>
        )}
        {cancelled.error && (
          <p role="alert">
            Could not load cancelled reservations.{" "}
            <button onClick={() => void cancelled.refetch()}>Try again</button>
          </p>
        )}
        {cancelled.hasNextPage && (
          <button
            className="button secondary"
            disabled={cancelled.isFetching}
            onClick={() => void cancelled.fetchNextPage()}
          >
            Load more cancelled reservations
          </button>
        )}
      </details>
      <ContributionOfferHistory />
      {history.isPending && <p role="status">Loading contributions…</p>}
      {history.error && (
        <p role="alert">
          Could not load contributions.{" "}
          <button onClick={() => void history.refetch()}>Try again</button>
        </p>
      )}
      {contributions.length > 0 && (
        <section className="detail-section">
          <h2>Contributions</h2>
          {contributions.map(
            ({
              contribution: c,
              purchaser,
              title,
              contributorName,
              purchaserName,
              sourceState,
              coverageConflict,
            }) => (
              <div className="reservation-row" key={c.id}>
                <div>
                  <strong>{title}</strong>
                  <CoverageWarning
                    compact
                    reservationId={c.reservationId}
                    conflict={coverageConflict}
                  />
                  {sourceState && sourceState !== "active" && (
                    <p>{sourceLabels[sourceState]}</p>
                  )}
                  <p>
                    <Link to={`/buying?contribution=${c.id}`}>
                      Review contribution and returns
                    </Link>
                  </p>
                  <p>
                    {contributorName} contributing to {purchaserName}'s purchase
                  </p>
                  <p>
                    {dollars(c.amountCents)} · {contributionStatus[c.status]}
                    {c.userId === world.me.id ? " · Your contribution" : ""}
                  </p>
                  {c.userId === world.me.id && (
                    <Action
                      secondary
                      onClick={async () => {
                        await mutate("contributions/credit", {
                          id: c.id,
                          revision: c.revision,
                          consent: !c.recipientCreditConsent,
                        });
                      }}
                    >
                      {c.recipientCreditConsent
                        ? "Remove my name from off-list gift history"
                        : "Allow my name in off-list gift history"}
                    </Action>
                  )}
                  {sourceState &&
                    c.userId === world.me.id &&
                    c.status !== "cancelled" && (
                      <ContributionSpendingGuidance
                        reservationId={c.reservationId}
                      />
                    )}
                </div>
                {c.status === "pledged" &&
                  c.userId === world.me.id &&
                  sourceState === "active" && (
                    <>
                      <Action
                        onClick={() =>
                          mutate("contributions/update", {
                            id: c.id,
                            revision: c.revision,
                            status: "sent",
                          })
                        }
                      >
                        Mark as sent
                      </Action>
                      <Action
                        secondary
                        onClick={() =>
                          mutate("contributions/update", {
                            id: c.id,
                            revision: c.revision,
                            status: "cancelled",
                          })
                        }
                      >
                        Cancel contribution
                      </Action>
                    </>
                  )}
                {c.status === "sent" && purchaser && (
                  <Action
                    onClick={() =>
                      mutate("contributions/update", {
                        id: c.id,
                        revision: c.revision,
                        status: "received",
                      })
                    }
                  >
                    Confirm {contributorName}'s {dollars(c.amountCents)}{" "}
                    received
                  </Action>
                )}
              </div>
            ),
          )}
          {history.hasNextPage && (
            <button
              className="button secondary"
              disabled={history.isFetching}
              onClick={() => void history.fetchNextPage()}
            >
              Load more contributions
            </button>
          )}
        </section>
      )}
    </>
  );
}
