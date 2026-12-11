import { Field } from "./components";
import { useState } from "react";
import type { GiftView, ShoppingOffer } from "../shared/model";
import { availability, offerAvailability } from "../shared/availability";
import { shoppingOffers } from "../shared/shopping-offers";
import { useApp } from "./context";
import { formatDateTime } from "./copy";

export function StockBadge({ gift }: { gift: GiftView }) {
  if (gift.kind === "group" || availability(gift) !== "unavailable")
    return null;
  return (
    <span className="status stock-status">Out of stock at linked shops</span>
  );
}
export function ShopStock({ offer }: { offer: ShoppingOffer }) {
  const status = offerAvailability(offer);
  const last =
    offer.stock?.url === offer.url ? offer.stock.lastConfirmed : undefined;
  return (
    <span className="shopping-offer-note">
      {status === "in-stock"
        ? "In stock"
        : status === "unavailable"
          ? "Out of stock"
          : "Availability unconfirmed"}
      {offer.stock?.url === offer.url && (
        <> · Checked {formatDateTime(offer.stock.checkedAt)}</>
      )}
      {status === "unknown" && last && (
        <>
          {" "}
          · Last confirmed{" "}
          {last.status === "in-stock" ? "in stock" : "unavailable"}{" "}
          {formatDateTime(last.checkedAt)}
        </>
      )}
    </span>
  );
}
export function StockControls({ gift }: { gift: GiftView }) {
  const { mutate } = useApp();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  if (
    gift.kind === "group" ||
    gift.archived ||
    gift.publicationState === "draft" ||
    !shoppingOffers(gift).length
  )
    return null;
  return (
    <div className="stock-controls">
      <StockBadge gift={gift} />
      <Field label="Back-in-stock alerts">
        <select
          value={gift.stockPreference ?? "default"}
          disabled={busy}
          onChange={async (e) => {
            setBusy(true);
            setError("");
            try {
              await mutate("stock/watch", {
                id: gift.id,
                preference: e.target.value,
              });
            } catch (e) {
              setError(
                e instanceof Error ? e.message : "Unable to save. Try again.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <option value="default">Use reservation default</option>
          <option value="on">On until I turn them off</option>
          <option value="off">Off for this product</option>
        </select>
      </Field>
      <small className="muted">
        {gift.stockPreference === "on"
          ? "You will receive an alert when this product returns to stock."
          : gift.stockPreference === "off"
            ? "Alerts are off for this product."
            : "Alerts are on while you have reserved units still to buy."}{" "}
        Alerts appear in your inbox. Other channels follow your notification
        settings.
      </small>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  );
}
export function StockConfirmation({
  gift,
  checked,
  onChange,
}: {
  gift: GiftView;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  if (availability(gift) !== "unavailable") return null;
  return (
    <div className="notice stock-confirmation">
      <p>
        All linked shops report this product unavailable. You can check the
        shops or reserve it for later.
      </p>
      <label className="check">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        Reserve anyway
      </label>
    </div>
  );
}
