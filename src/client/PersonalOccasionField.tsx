import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import type { SpendingOccasion } from "../shared/spending";
import { useApp } from "./context";
import { Field } from "./components";
import { Action } from "./Action";

/** Creates an occasion without submitting or replacing the surrounding purchase. */
export function PersonalOccasionField({
  occasions,
  value,
  onChange,
  onPendingChange,
}: {
  occasions: SpendingOccasion[];
  value: string;
  onChange: (id: string) => void;
  onPendingChange: (pending: boolean) => void;
}) {
  const { mutate } = useApp();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [created, setCreated] = useState<SpendingOccasion[]>([]);
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState("");
  const select = useRef<HTMLSelectElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  const choices = [
    ...occasions,
    ...created.filter((o) => !occasions.some((v) => v.id === o.id)),
  ];
  return (
    <div className="personal-occasion-field">
      <Field
        label="Personal occasion"
        hint="Organize your gift history, such as a birthday."
      >
        <select
          ref={select}
          name="occasion"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">No personal occasion</option>
          {value && !choices.some((o) => o.id === value) && (
            <option value={value}>Previously assigned occasion</option>
          )}
          {choices.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </Field>
      {!adding ? (
        <button
          type="button"
          className="text-button"
          onClick={() => {
            setAdding(true);
            setSaved("");
          }}
        >
          <Plus size={16} aria-hidden="true" /> Add personal occasion
        </button>
      ) : (
        <div className="text-stack">
          <Field
            label="New occasion name"
            hint="Only you can see this occasion."
          >
            <input
              autoFocus
              value={name}
              maxLength={150}
              onChange={(e) => setName(e.target.value)}
              disabled={pending}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  actions.current
                    ?.querySelector<HTMLButtonElement>("button")
                    ?.click();
                }
              }}
            />
          </Field>
          <div className="actions" ref={actions}>
            <Action
              disabled={!name.trim()}
              onClick={async () => {
                setPending(true);
                onPendingChange(true);
                try {
                  const result = (await mutate("spending/occasion", {
                    name: name.trim(),
                    shared: false,
                  })) as SpendingOccasion;
                  setCreated((rows) => [...rows, result]);
                  onChange(result.id);
                  setAdding(false);
                  setName("");
                  setSaved("Occasion added. Save this form to apply it.");
                  select.current?.focus();
                } finally {
                  setPending(false);
                  onPendingChange(false);
                }
              }}
            >
              Add occasion
            </Action>
            <button
              type="button"
              className="button secondary small"
              disabled={pending}
              onClick={() => {
                setAdding(false);
                setName("");
                select.current?.focus();
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      {saved && (
        <p role="status" className="purchase-hint">
          {saved}
        </p>
      )}
    </div>
  );
}
