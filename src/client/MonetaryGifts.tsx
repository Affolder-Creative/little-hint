import "./monetary-gifts.css";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import type { GiftView, MonetaryPlan, MonetaryProgress } from "../shared/model";
import { api, dollars } from "./api";
import { useApp } from "./context";
import { Field, Form } from "./components";
import { shoppingChoices, shoppingPayload } from "./shopping-context";
import { useGiftingModeReview } from "./useGiftingModeReview";

type Plan = Omit<MonetaryPlan, "hiddenBy"> & {
  recipientNames: string[];
  progress?: MonetaryProgress;
  sourceAvailable: boolean;
  canShare: boolean;
};
export function useMonetaryPlans() {
  const { world } = useApp();
  return useQuery({
    queryKey: ["monetary", world.me.id],
    queryFn: () => api<Plan[]>("monetary"),
  });
}
export function MonetaryTotals({
  progress,
  target,
}: {
  progress?: MonetaryProgress;
  target: number | null;
}) {
  const given = progress?.givenCents ?? 0;
  const planned = progress?.plannedCents ?? 0;
  return (
    <div className="monetary-totals" aria-live="polite">
      <p className="muted">
        {target ? `${dollars(target)} goal` : "Any amount welcome"}
      </p>
      {progress && (
        <>
          <div className="monetary-amounts">
            <p>
              <strong>{dollars(given)}</strong>
              <span>Given</span>
            </p>
            {progress.plannedCents !== null && (
              <p>
                <strong>{dollars(planned)}</strong>
                <span>Planned</span>
              </p>
            )}
          </div>
          {!!target && (
            <>
              <div className="monetary-meter" aria-hidden="true">
                <span
                  className="given"
                  style={{ width: `${Math.min(100, (given / target) * 100)}%` }}
                />
                <span
                  className="planned"
                  style={{
                    width: `${Math.min(100 - Math.min(100, (given / target) * 100), (planned / target) * 100)}%`,
                  }}
                />
              </div>
              <p className="muted">
                {given >= target
                  ? "Goal met"
                  : progress.plannedCents !== null && given + planned >= target
                    ? "Fully planned"
                    : `${dollars(Math.max(0, target - given - planned))} ${progress.plannedCents === null ? "still to be given" : "remaining to plan"}`}
              </p>
            </>
          )}
        </>
      )}
    </div>
  );
}
export function MonetaryGift({ gift }: { gift: GiftView }) {
  const plans = useMonetaryPlans();
  const { open } = useApp();
  const [search] = useSearchParams();
  if (!gift.monetary) return null;
  const mine = plans.data?.filter((p) => p.itemId === gift.id) ?? [];
  return (
    <section
      className="monetary-gift text-stack"
      aria-label="Money and gift cards"
    >
      <h2>
        {gift.monetary.type === "money"
          ? "Money"
          : `${gift.monetary.merchant} gift card`}
      </h2>
      <MonetaryTotals
        progress={gift.monetaryProgress}
        target={gift.monetary.targetCents}
      />
      {gift.canShop && !gift.archived && (
        <div className="monetary-actions">
          {mine.map((p) => (
            <button
              className="button secondary"
              key={p.id}
              onClick={() =>
                open("Your gift plan", <MonetaryForm gift={gift} plan={p} />)
              }
            >
              {p.exchangeId ? "Manage exchange gift" : "Manage your gift"}
            </button>
          ))}
          <button
            className={mine.length ? "text-button" : "button"}
            disabled={!plans.data}
            onClick={() =>
              open(
                "Plan a gift",
                <MonetaryForm
                  gift={gift}
                  initialContext={search.get("shopping") ?? ""}
                />,
              )
            }
          >
            {mine.length ? "Plan another gift" : "Plan a gift"}
          </button>
        </div>
      )}
      {plans.error && (
        <p role="alert">
          Could not load your plans.{" "}
          <button
            className="button secondary"
            onClick={() => void plans.refetch()}
          >
            Try again
          </button>
        </p>
      )}
    </section>
  );
}
export function MonetaryBuying() {
  const query = useMonetaryPlans();
  const { open } = useApp();
  if (!query.data?.length)
    return query.error ? (
      <p role="alert">
        Could not load money and gift-card plans.{" "}
        <button
          className="button secondary"
          onClick={() => void query.refetch()}
        >
          Try again
        </button>
      </p>
    ) : null;
  return (
    <section className="monetary-buying text-stack">
      <h2>Money and gift cards</h2>
      <div className="buying-list">
        {query.data.map((p) => (
          <article className="reservation-row" key={p.id}>
            <div>
              <h3>
                {p.sourceAvailable ? (
                  <Link to={`/gift/${p.itemId}`}>{p.title}</Link>
                ) : (
                  p.title
                )}
              </h3>
              <p>
                For {p.recipientNames.join(" & ")}
                {p.exchangeId ? " · Exchange gift" : ""}
              </p>
              <p>
                {dollars(p.plannedCents)} Planned · {dollars(p.givenCents)}{" "}
                Given{p.bought ? " · Card bought" : ""}
              </p>
              {!p.sourceAvailable && (
                <p className="muted">
                  The original wish is no longer available. Your gift history is
                  saved.
                </p>
              )}
              {!p.plannedCents && !p.givenCents && (
                <p className="muted">Plan cancelled</p>
              )}
            </div>
            <button
              className="button secondary"
              onClick={() => open("Your gift plan", <MonetaryForm plan={p} />)}
            >
              Manage gift
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}
function MonetaryForm({
  gift,
  plan,
  initialContext = "",
}: {
  gift?: GiftView;
  plan?: Plan;
  initialContext?: string;
}) {
  const { mutate, close, world } = useApp();
  const review = useGiftingModeReview(
    gift ?? (plan && { id: plan.itemId, listId: plan.listId, mode: plan.mode }),
  );
  const [planned, setPlanned] = useState(
    String((plan?.plannedCents ?? 0) / 100),
  );
  const [given, setGiven] = useState(String((plan?.givenCents ?? 0) / 100));
  const [giveNow, setGiveNow] = useState("");
  const [cost, setCost] = useState(
    plan?.costCents == null ? "" : String(plan.costCents / 100),
  );
  const [share, setShare] = useState(plan?.shared ?? false);
  const [title, setTitle] = useState(plan?.title ?? gift!.title);
  const [bought, setBought] = useState(plan?.bought ?? false);
  const [extra, setExtra] = useState(false);
  const [context, setContext] = useState(initialContext);
  const money = gift?.monetary ?? plan!.gift;
  const convert = (v: string) => Math.round(Number(v) * 100);
  const target = money?.targetCents;
  const progress = gift?.monetaryProgress ?? plan?.progress;
  const outstanding = Math.max(0, convert(planned) - convert(giveNow));
  const over =
    !!target &&
    !!progress &&
    outstanding > (plan?.plannedCents ?? 0) &&
    progress.givenCents +
      (progress.plannedCents ?? 0) -
      (plan?.plannedCents ?? 0) +
      outstanding >
      target;
  const choices = !plan && gift ? shoppingChoices(world, gift) : [];
  const selected = choices.find((c) => c.key === context);
  const recipients =
    plan?.recipientIds ??
    (selected ? [selected.recipient] : gift!.recipientIds);
  const recipientNames =
    plan?.recipientNames ??
    recipients.map(
      (id) => world.people.find((p) => p.id === id)?.name ?? "Recipient",
    );
  const listId = gift?.listId ?? plan?.listId;
  const canShare = plan
    ? plan.canShare
    : (!selected ||
        !!world.exchanges.find((e) => e.id === selected.id)
          ?.revealGivenGivers) &&
      recipients.every((id) =>
        world.people.some(
          (p) => p.id === id && !!(p.userId || p.guardians.length),
        ),
      );
  return (
    <Form
      dialogLayout
      submit="Save gift plan"
      onSubmit={async () => {
        await review.run((expectedListMode) =>
          mutate("monetary/save", {
            itemId: plan?.itemId ?? gift!.id,
            id: plan?.id,
            revision: plan?.revision,
            plannedCents: outstanding,
            givenCents: convert(given) + convert(giveNow),
            bought: money?.type === "gift-card" && bought,
            costCents:
              cost === ""
                ? money?.type === "money" &&
                  convert(given) + convert(giveNow) > 0
                  ? convert(given) + convert(giveNow)
                  : null
                : convert(cost),
            share,
            title,
            recipientIds: recipients,
            ...(!plan ? shoppingPayload(context) : {}),
            allowExtra: extra,
            expectedListMode,
          }),
        );
        close();
      }}
    >
      <p>
        <strong>{plan?.title ?? gift?.title}</strong>
      </p>
      <MonetaryTotals progress={progress} target={target ?? null} />
      {choices.length > 0 && (
        <Field label="Buying for">
          <select
            required
            value={context}
            onChange={(e) => setContext(e.target.value)}
          >
            <option disabled value="">
              Choose gift context
            </option>
            <option value="ordinary">Not part of an exchange</option>
            {choices.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label="Planned amount, USD">
        <input
          type="number"
          min="0"
          step="0.01"
          required
          value={planned}
          onChange={(e) => {
            setPlanned(e.target.value);
            setExtra(false);
          }}
        />
      </Field>
      <Field label="Amount given now, USD">
        <input
          type="number"
          min="0"
          step="0.01"
          value={giveNow}
          onChange={(e) => setGiveNow(e.target.value)}
        />
      </Field>
      <p className="muted">
        Record what you gave outside Little Hint. Giving now reduces Planned to{" "}
        {dollars(outstanding)}. Little Hint does not send money or gift cards.
      </p>
      {plan && (
        <details>
          <summary>Correct or cancel this plan</summary>
          <p className="muted">
            Set Planned to zero to cancel the remaining amount. Your giving
            history stays saved.
          </p>
          <Field label="Previously given, USD">
            <input
              type="number"
              min="0"
              step="0.01"
              required
              value={given}
              onChange={(e) => setGiven(e.target.value)}
            />
          </Field>
        </details>
      )}
      {money?.type === "gift-card" && (
        <label className="check">
          <input
            type="checkbox"
            checked={bought}
            onChange={(e) => setBought(e.target.checked)}
          />
          Bought the card
        </label>
      )}
      {world.spendingEnabled && (
        <Field
          label="Actual cost, USD, optional"
          hint={`${money?.type === "money" ? "Leave blank to use the total Given amount. " : "Use the price you paid, even if the card is worth more. "}Costs follow your Spending sharing settings. Progress uses gift value.`}
        >
          <input
            type="number"
            min="0"
            step="0.01"
            value={cost}
            onChange={(e) => setCost(e.target.value)}
          />
        </Field>
      )}
      {listId ? (
        <p className="privacy-note">
          {(gift?.mode ?? plan?.mode) === "transparent"
            ? "Recipients can see Planned and Given totals. Your name and individual amount are shown only after giving."
            : (gift?.mode ?? plan?.mode) === "after-giving"
              ? "Plans stay private. Recipients see the gift, your name, and the Given amount after giving."
              : "This gift follows the list’s surprise and reveal settings."}
          {(plan?.exchangeId || selected) &&
            " Exchange giver visibility also applies."}
        </p>
      ) : (
        <>
          <label className="check">
            <input
              type="checkbox"
              disabled={!canShare}
              checked={share}
              onChange={(e) => setShare(e.target.checked)}
            />
            Share this gift after giving
          </label>
          {share && (
            <>
              <Field label="Gift name for recipients">
                <input
                  required
                  maxLength={300}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </Field>
              <p className="notice">
                {recipientNames.join(" & ")} and their account guardians can see
                “{title}”, your name, and{" "}
                {dollars(convert(given) + convert(giveNow))} Given. Planned
                amounts and costs stay private.
              </p>
            </>
          )}
          {!canShare && (
            <p className="muted">
              Sharing needs connected recipients and permission under this
              gift’s privacy settings.
            </p>
          )}
        </>
      )}
      {over && (
        <label className="check">
          <input
            type="checkbox"
            required
            checked={extra}
            onChange={(e) => setExtra(e.target.checked)}
          />
          This plan exceeds the goal. Allow extra giving.
        </label>
      )}
      {review.notice}
    </Form>
  );
}
