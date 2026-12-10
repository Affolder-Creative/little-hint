import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { GiftArrowRight } from "./GiftIcons";
import type { ReceivedGiftView, World } from "../shared/model";
import { api } from "./api";
import { useApp } from "./context";
import { Empty, Field, Form, Header } from "./components";
import { Action } from "./Action";
import { Pagination, useDebounced } from "./Pagination";

type GiftPlan = World["buying"][number];
type Context = {
  automatic: boolean;
  valueCents?: number;
  willReveal: boolean;
  canShare: boolean;
  shared: boolean;
  title: string;
  recipientNames: string[];
  giverNames: string[];
  guardianNames: string[];
  recipientIds: string[];
};
export function GivingAction({ reservation: r }: { reservation: GiftPlan }) {
  const { open } = useApp();
  return r.purchased > 0 ? (
    <button
      className="button secondary small"
      onClick={() =>
        open(
          r.givenQuantity ? "Edit given status" : "Mark as given",
          <GivingForm reservation={r} />,
        )
      }
    >
      <GiftArrowRight size={20} aria-hidden="true" />
      {r.givenQuantity ? "Edit given status" : "Mark as given"}
    </button>
  ) : null;
}
function GivingForm({ reservation: r }: { reservation: GiftPlan }) {
  const { world, mutate, close, toast } = useApp();
  const source = r.standalonePurchase ? "purchase" : "reservation";
  const query = useQuery({
    queryKey: ["collection", world.me.id, "giving", source, r.id],
    queryFn: () => api<Context>(`buying/giving?id=${r.id}&source=${source}`),
    retry: false,
  });
  const [previewTitle, setPreviewTitle] = useState<string>();
  const [share, setShare] = useState<boolean>();
  const [given, setGiven] = useState(r.givenQuantity ?? r.purchased);
  const [inHand, setInHand] = useState<number | null>(
    Math.max(
      0,
      (r.inHandQuantity ?? 0) - ((r.givenQuantity ?? 0) ? 0 : r.purchased),
    ),
  );
  if (query.error)
    return (
      <p role="alert">
        Could not load sharing options.{" "}
        <button onClick={() => void query.refetch()}>Try again</button>
      </p>
    );
  if (!query.data) return <p role="status">Loading gift…</p>;
  const c = query.data;
  return (
    <Form
      dialogLayout
      submit="Save given status"
      onSubmit={async (f) => {
        await mutate("buying/given", {
          id: r.id,
          revision: r.revision,
          source,
          givenQuantity: given,
          inHandQuantity: inHand,
          share: f.get("share") === "on",
          recipientIds: c.recipientIds,
          title: c.automatic ? undefined : String(f.get("title") || c.title),
        });
        toast(given ? "Gift marked as given." : "Given status cleared.");
        close();
      }}
    >
      <p>
        <strong>{r.titleSnapshot}</strong>
      </p>
      <Field
        label="Quantity given"
        hint={`You purchased ${r.purchased}. Count gifts handed to the recipient or delivered directly to them.`}
      >
        <input
          type="number"
          min="0"
          max={r.purchased}
          required
          value={given}
          onChange={(e) => setGiven(Number(e.target.value))}
        />
      </Field>
      <Field
        label="Still in hand"
        hint="Gifts you still have, after giving. Leave blank if no units are recorded in hand."
      >
        <input
          type="number"
          min="0"
          max={Math.max(0, r.purchased - given)}
          value={inHand ?? ""}
          onChange={(e) =>
            setInHand(e.target.value === "" ? null : Number(e.target.value))
          }
        />
      </Field>
      <p className="muted">
        Given and still in hand cannot total more than {r.purchased} purchased.
        For direct delivery, leave your in-hand count unchanged.
      </p>
      {c.automatic ? (
        <p className="notice">
          {c.willReveal
            ? "After giving, the gift name and giver names will be visible to the recipients below."
            : "This gift stays hidden from recipients under its current gifting settings."}
        </p>
      ) : (
        <>
          <label className="check">
            <input
              type="checkbox"
              name="share"
              checked={share ?? c.shared}
              onChange={(e) => setShare(e.target.checked)}
              disabled={!c.canShare || given === 0}
            />{" "}
            Share this gift with {c.recipientNames.join(" & ")}
          </label>
          <p className="muted">
            Only the gift name and giver names are shared. Purchase details,
            plans, comments, and dates stay private. Contributors appear only if
            they agree.
          </p>
          {!c.canShare && (
            <p className="muted">
              Sharing needs connected recipients and permission under this
              gift’s privacy settings.
            </p>
          )}
          <Field label="Gift name for recipients">
            <input
              name="title"
              maxLength={300}
              required
              value={previewTitle ?? c.title}
              onChange={(e) => setPreviewTitle(e.target.value)}
            />
          </Field>
        </>
      )}
      {((c.automatic && c.willReveal) ||
        (!c.automatic && c.canShare && (share ?? c.shared))) && (
        <section
          className="sharing-review"
          aria-label="Recipient history preview"
        >
          <h3>What recipients can see</h3>
          <p>Gift: {previewTitle ?? c.title}</p>
          <p>Given by {c.giverNames.join(" & ")}</p>
          <p>Recipients: {c.recipientNames.join(" & ")}</p>
          {c.guardianNames.length > 0 && (
            <p>
              Current guardians can also view this:{" "}
              {c.guardianNames.join(" & ")}
            </p>
          )}
          <p>
            No purchase details, plans, comments, quantities, or dates are
            shared.
          </p>
        </section>
      )}
    </Form>
  );
}
export function ReceivedGifts() {
  const { world, mutate } = useApp();
  const [params] = useSearchParams();
  const list = params.get("list");
  const [search, setSearch] = useState("");
  const term = useDebounced(search);
  const [page, setPage] = useState(1);
  const path = `received-gifts?search=${encodeURIComponent(term)}&page=${page}${list ? `&list=${encodeURIComponent(list)}` : ""}`;
  const query = useQuery({
    queryKey: ["collection", world.me.id, path],
    queryFn: () =>
      api<{ rows: ReceivedGiftView[]; page: number; total: number }>(path),
    retry: false,
  });
  return (
    <>
      <Header
        title="People to thank"
        description="A record of gifts given to you and the people behind them."
      >
        <Link to="/lists" className="text-button">
          Your wish lists
        </Link>
      </Header>
      <Field label="Search gifts and givers">
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </Field>
      {query.error ? (
        <p role="alert">
          Could not load gifts.{" "}
          <button onClick={() => void query.refetch()}>Try again</button>
        </p>
      ) : !query.data ? (
        <p role="status">Loading gifts…</p>
      ) : (
        <>
          {query.data.rows.length ? (
            <div className="buying-list received-gift-list">
              {query.data.rows.map((g) => (
                <div className="reservation-row" key={g.id}>
                  <div>
                    <h2>{g.title}</h2>
                    <p>
                      {g.valueCents !== undefined &&
                        `${(g.valueCents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" })} · `}
                      Given by {g.giverNames.join(" & ") || "Former member"}
                    </p>
                  </div>
                  <Action
                    secondary
                    onClick={async () => {
                      await mutate("received-gifts/hide", { id: g.id });
                    }}
                  >
                    Hide from my history
                  </Action>
                </div>
              ))}
            </div>
          ) : (
            <Empty title={term ? "No matching gifts" : "No gifts here yet"}>
              Gifts appear after they’re marked given and their gifting settings
              allow sharing.
            </Empty>
          )}
          <Pagination
            page={query.data.page}
            total={query.data.total}
            change={setPage}
            position="below"
            busy={query.isFetching}
          />
        </>
      )}
    </>
  );
}
type SharedGift = {
  id: string;
  revision: number;
  title: string;
  shared: boolean;
  visible: boolean;
  automatic: boolean;
  valueCents?: number;
  recipientNames: string[];
};
export function SharedGifts() {
  const { world, open, mutate, close } = useApp();
  const query = useQuery({
    queryKey: ["collection", world.me.id, "received-gifts/shared"],
    queryFn: () => api<SharedGift[]>("received-gifts/shared"),
    retry: false,
  });
  return (
    <>
      <Header
        title="Manage recipient sharing"
        description="Manage the gift names you share after giving."
      >
        <Link to="/buying" className="text-button">
          Back to Buying
        </Link>
      </Header>
      {query.error ? (
        <p role="alert">
          Could not load shared gifts.{" "}
          <button onClick={() => void query.refetch()}>Try again</button>
        </p>
      ) : !query.data ? (
        <p role="status">Loading gifts…</p>
      ) : query.data.length ? (
        <div className="buying-list received-gift-list">
          {query.data.map((g) => (
            <div className="reservation-row" key={g.id}>
              <div>
                <h2>{g.title}</h2>
                <p>
                  For {g.recipientNames.join(" & ")} ·{" "}
                  {g.visible ? "Shared" : "Not shared"}
                </p>
                {g.automatic && (
                  <p className="muted">
                    Managed by the wish list’s gifting settings.
                  </p>
                )}
              </div>
              {!g.automatic && (
                <button
                  className="button secondary"
                  onClick={() =>
                    open(
                      "Edit shared gift",
                      <Form
                        dialogLayout
                        submit="Save sharing"
                        onSubmit={async (f) => {
                          await mutate("received-gifts/update", {
                            id: g.id,
                            revision: g.revision,
                            title: String(f.get("title")),
                            shared: f.get("shared") === "on",
                          });
                          close();
                        }}
                      >
                        <Field label="Gift name for recipients">
                          <input
                            name="title"
                            defaultValue={g.title}
                            required
                            maxLength={300}
                          />
                        </Field>
                        <label className="check">
                          <input
                            type="checkbox"
                            name="shared"
                            defaultChecked={g.shared}
                          />{" "}
                          Share with {g.recipientNames.join(" & ")}
                        </label>
                        <p className="muted">
                          {g.valueCents !== undefined &&
                            `Sharing includes your name and ${new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(g.valueCents / 100)} Given. `}
                          Turning this off removes the entry from recipients’
                          history. Your purchase records stay saved.
                        </p>
                      </Form>,
                    )
                  }
                >
                  Edit sharing
                </button>
              )}
            </div>
          ))}
        </div>
      ) : (
        <Empty title="No gifts marked given yet">
          Mark purchased gifts as given from Buying.
        </Empty>
      )}
    </>
  );
}
