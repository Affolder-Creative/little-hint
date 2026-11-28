import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import type { WishReuseOptions } from "../shared/wish-reuse";
import { api } from "./api";
import { useApp } from "./context";
import { Field, Form } from "./components";
import { SearchSelect } from "./SearchSelect";
import { EventDate } from "./EventDate";

const modeName = (mode: string) =>
  mode === "transparent"
    ? "See the plans"
    : mode === "after-giving"
      ? "Reveal after giving"
      : "Keep it a surprise";
export function WishReuse({
  sourceListId,
  initialIds = [],
  operation: initialOperation = "copy",
}: {
  sourceListId: string;
  initialIds?: string[];
  operation?: "copy" | "move";
}) {
  const { mutate, close, toast, world } = useApp();
  const navigate = useNavigate();
  const query = useQuery({
    queryKey: ["wish-reuse", world.me.id, sourceListId],
    queryFn: () =>
      api<WishReuseOptions>("items/reuse-options", { sourceListId }),
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  const [selected, select] = useState(initialIds);
  const [selecting, setSelecting] = useState(!initialIds.length);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [operation, setOperation] = useState(initialOperation);
  const [destination, setDestination] = useState("");
  const [destinationSearch, setDestinationSearch] = useState("");
  const [groups, setGroups] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [mode, setMode] = useState("");
  const [review, setReview] = useState(false);
  const [allowDuplicates, setAllowDuplicates] = useState(false);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (review) reviewHeading.current?.focus();
  }, [review]);
  if (query.isPending)
    return <p role="status">Loading wishes and destinations…</p>;
  if (query.error || !query.data)
    return (
      <p role="alert">
        Could not load wishes.{" "}
        <button className="text-button" onClick={() => void query.refetch()}>
          Try again
        </button>
      </p>
    );
  const data = query.data;
  const chosen = data.items.filter((i) => selected.includes(i.id));
  const matching = data.items.filter((i) =>
    i.title.toLowerCase().includes(search.toLowerCase()),
  );
  const visible = matching.slice(page * 24, (page + 1) * 24);
  const target = data.destinations.find((l) => l.id === destination);
  const creating = destination === "new";
  const canMove = chosen.length > 0 && chosen.every((i) => i.canMove);
  const toggle = (id: string) =>
    select((previous) =>
      previous.includes(id)
        ? previous.filter((v) => v !== id)
        : [...previous, id],
    );
  return (
    <Form
      submit={
        review
          ? operation === "copy"
            ? "Copy wishes"
            : "Move wishes"
          : "Review destination"
      }
      disabled={
        !chosen.length ||
        chosen.length > 500 ||
        !destination ||
        (!creating && !target) ||
        (creating && (!name.trim() || !mode)) ||
        (operation === "move" && !canMove)
      }
      onSubmit={async () => {
        if (!review) {
          setReview(true);
          return;
        }
        const result = (await mutate("items/reuse", {
          sourceListId,
          sourceRevision: data.sourceRevision,
          operation,
          items: chosen.map(({ id, revision }) => ({ id, revision })),
          ...(creating
            ? { newList: { name, mode, groupIds: groups } }
            : {
                destinationId: target!.id,
                destinationRevision: target!.revision,
              }),
          allowDuplicates,
        }).catch(async (error) => {
          await query.refetch();
          setReview(false);
          throw error;
        })) as { listId: string };
        toast(
          `${chosen.length} ${chosen.length === 1 ? "wish" : "wishes"} ${operation === "copy" ? "copied" : "moved"}.`,
        );
        close();
        navigate(`/lists/${result.listId}`);
      }}
    >
      {review ? (
        <section className="text-stack">
          <h3
            ref={reviewHeading}
            tabIndex={-1}
            className="review-focus-heading"
          >
            Review destination
          </h3>
          <p>
            {chosen.length} {chosen.length === 1 ? "wish" : "wishes"}{" "}
            {operation === "copy" ? "will be copied" : "will move"} to{" "}
            <strong>{creating ? name : target?.name}</strong>.
          </p>
          <p>
            Gifting mode: {modeName(creating ? mode : (target?.mode ?? ""))}.
          </p>
          <p className="muted">
            {(creating ? mode : target?.mode) === "transparent"
              ? "Recipients can see reservations, purchases, and discussion on this list."
              : (creating ? mode : target?.mode) === "after-giving"
                ? "Recipients see the gift name and giver names only after giving. Plans and discussion stay private."
                : "Gift plans and discussion stay hidden from recipients."}
          </p>
          {!creating && target?.revealAfter && (
            <p>
              Gift summary available after{" "}
              <EventDate date={target.revealAfter} /> (
              {target.timeZone ?? "UTC"}).
            </p>
          )}
          <details>
            <summary>Selected wishes ({chosen.length})</summary>
            <ul>
              {chosen.map((i) => (
                <li key={i.id}>{i.title}</li>
              ))}
            </ul>
          </details>
          <p>
            Shared with:{" "}
            {(creating
              ? data.groups
                  .filter((g) => groups.includes(g.id))
                  .map((g) => g.name)
              : target?.audience
            )?.join(", ") || "List recipients and their authorized managers"}
            .
          </p>
          <p>
            {operation === "copy"
              ? "Copies start active, ready for new gift plans. Original wishes and their history stay in place."
              : "Wishes keep their identities and use the destination list’s audience and gifting settings."}
          </p>
          {!creating && (
            <label className="check">
              <input
                type="checkbox"
                checked={allowDuplicates}
                onChange={(e) => setAllowDuplicates(e.target.checked)}
              />{" "}
              Add another entry if a matching wish already exists
            </label>
          )}
          <button
            className="text-button"
            type="button"
            onClick={() => setReview(false)}
          >
            Back to selection
          </button>
        </section>
      ) : (
        <>
          <Field label="Action">
            <select
              value={operation}
              onChange={(e) => setOperation(e.target.value as "copy" | "move")}
            >
              <option value="copy">Copy to another list</option>
              <option value="move">Move to another list</option>
            </select>
          </Field>
          <p className="muted">
            Choose wishes for the same recipients. Product groups stay together.
          </p>
          {selecting ? (
            <>
              <Field label="Find wishes">
                <input
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(0);
                  }}
                />
              </Field>
              <p role="status">
                {selected.length} selected
                {selected.length > 500
                  ? " · Choose up to 500 wishes at a time"
                  : ""}
              </p>
              <button
                type="button"
                className="text-button"
                onClick={() =>
                  select([
                    ...new Set([...selected, ...visible.map((i) => i.id)]),
                  ])
                }
              >
                Select all on this page
              </button>
              <button
                type="button"
                className="text-button"
                onClick={() => select([])}
              >
                Clear selection
              </button>
              {visible.map((i) => (
                <label className="check" key={i.id}>
                  <input
                    type="checkbox"
                    checked={selected.includes(i.id)}
                    onChange={() => toggle(i.id)}
                  />
                  <span>
                    {i.title}
                    {i.archived ? " · Archived" : ""}
                  </span>
                </label>
              ))}
              {!visible.length && <p>No matching wishes.</p>}
              {matching.length > 24 && (
                <div className="actions">
                  <button
                    type="button"
                    className="button secondary"
                    disabled={!page}
                    onClick={() => setPage((v) => v - 1)}
                  >
                    Previous
                  </button>
                  <span>
                    Page {page + 1} of {Math.ceil(matching.length / 24)}
                  </span>
                  <button
                    type="button"
                    className="button secondary"
                    disabled={(page + 1) * 24 >= matching.length}
                    onClick={() => setPage((v) => v + 1)}
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          ) : (
            <section className="text-stack">
              <p role="status">{chosen.length} selected</p>
              <ul>
                {chosen.map((i) => (
                  <li key={i.id}>
                    {i.title}
                    {i.archived ? " · Archived" : ""}
                  </li>
                ))}
              </ul>
              <button
                type="button"
                className="text-button"
                onClick={() => setSelecting(true)}
              >
                Change selection
              </button>
            </section>
          )}
          {operation === "move" && chosen.length > 0 && !canMove && (
            <p role="status">
              One or more selected wishes cannot be moved. Choose Copy to keep
              their history intact.
            </p>
          )}
          <SearchSelect
            label="Destination wish list"
            optionKind="list"
            value={destinationSearch}
            placeholder="Search wish lists"
            onChange={(value) => {
              setDestinationSearch(value);
              setDestination("");
            }}
            choices={data.destinations
              .filter(
                (l) =>
                  !destinationSearch ||
                  l.name
                    .toLowerCase()
                    .includes(destinationSearch.toLowerCase()),
              )
              .map((l) => ({
                id: l.id,
                label: l.name,
                detail: modeName(l.mode),
              }))}
            onChoose={(id) => {
              setDestination(id);
              setDestinationSearch(
                data.destinations.find((l) => l.id === id)?.name ?? "",
              );
            }}
          />
          {data.canCreate && (
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setDestination("new");
                setDestinationSearch("");
              }}
            >
              Create a new wish list
            </button>
          )}
          {!data.destinations.length && !data.canCreate && (
            <p>
              Create a joint list and have all recipients accept it before
              copying wishes.
            </p>
          )}
          {creating && (
            <fieldset className="choice-group">
              <legend>Create a list</legend>
              <Field label="List name">
                <input
                  value={name}
                  maxLength={150}
                  required
                  onChange={(e) => setName(e.target.value)}
                />
              </Field>
              <Field label="How should gifting work?">
                <select
                  value={mode}
                  required
                  onChange={(e) => setMode(e.target.value)}
                >
                  <option value="">Choose a gifting mode</option>
                  <option value="surprise">Keep it a surprise</option>
                  <option value="transparent">See the plans</option>
                  <option value="after-giving">Reveal after giving</option>
                </select>
              </Field>
              <p className="muted">
                Keep it a surprise hides planning. See the plans shows
                reservations and purchases. Reveal after giving shows giver
                names only after a gift is given.
              </p>
              <p>Share with family groups</p>
              {data.groups.map((g) => (
                <label className="check" key={g.id}>
                  <input
                    type="checkbox"
                    checked={groups.includes(g.id)}
                    onChange={(e) =>
                      setGroups((prev) =>
                        e.target.checked
                          ? [...prev, g.id]
                          : prev.filter((id) => id !== g.id),
                      )
                    }
                  />
                  {g.name}
                </label>
              ))}
            </fieldset>
          )}
        </>
      )}
    </Form>
  );
}
