import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

/** A single filter row with scroll controls only when its contents overflow. */
export function OverflowFilters({
  children,
  label,
}: {
  children: ReactNode;
  label: string;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({
    overflow: false,
    previous: false,
    next: false,
  });
  const reveal = (element: HTMLElement) => {
    const frame = viewport.current;
    if (!frame) return;
    const bounds = element.getBoundingClientRect();
    const visible = frame.getBoundingClientRect();
    const inset = root.current?.classList.contains("has-overflow") ? 44 : 0;
    const left = visible.left + (frame.scrollLeft > 1 ? inset : 0);
    const right =
      visible.right -
      (frame.scrollLeft < frame.scrollWidth - frame.clientWidth - 1
        ? inset
        : 0);
    if (bounds.left < left) frame.scrollLeft -= left - bounds.left;
    else if (bounds.right > right) frame.scrollLeft += bounds.right - right;
  };
  useLayoutEffect(() => {
    const frame = viewport.current!;
    const row = content.current!;
    const update = () => {
      const overflow =
        row.scrollWidth - parseFloat(getComputedStyle(row).paddingRight) >
        root.current!.clientWidth + 1;
      setEdges({
        overflow,
        previous: overflow && frame.scrollLeft > 1,
        next:
          overflow &&
          frame.scrollLeft < frame.scrollWidth - frame.clientWidth - 1,
      });
    };
    const observer = new ResizeObserver(() => {
      const active = row.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (active) reveal(active);
      update();
    });
    observer.observe(root.current!);
    observer.observe(frame);
    observer.observe(row);
    frame.addEventListener("scroll", update, { passive: true });
    update();
    const active = row.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (active) reveal(active);
    return () => {
      observer.disconnect();
      frame.removeEventListener("scroll", update);
    };
  }, [children]);
  useLayoutEffect(() => {
    const active = content.current?.querySelector<HTMLElement>(
      '[aria-pressed="true"]',
    );
    if (active) reveal(active);
  }, [edges.overflow]);
  useLayoutEffect(() => {
    const focused = document.activeElement;
    if (
      !(focused instanceof HTMLElement) ||
      !root.current?.contains(focused) ||
      !focused.matches('.filter-edge[aria-disabled="true"]')
    )
      return;
    const buttons =
      content.current!.querySelectorAll<HTMLButtonElement>("button");
    const target = focused.getAttribute("aria-label")?.includes("earlier")
      ? buttons[0]
      : buttons[buttons.length - 1];
    target?.focus({ preventScroll: true });
  }, [edges.previous, edges.next]);
  const scroll = (direction: number) => {
    const frame = viewport.current!;
    frame.scrollBy({
      left: direction * frame.clientWidth * 0.75,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  };
  return (
    <div
      ref={root}
      className={`overflow-filters${edges.overflow ? " has-overflow" : ""}`}
    >
      {edges.overflow && (
        <button
          className="icon-button filter-edge"
          type="button"
          aria-label="Scroll to earlier gift statuses"
          aria-controls={id}
          aria-disabled={!edges.previous}
          onClick={() => scroll(-1)}
        >
          <ChevronLeft
            size={16}
            aria-hidden="true"
            style={{ visibility: edges.previous ? "visible" : "hidden" }}
          />
        </button>
      )}
      <div ref={viewport} className="filter-viewport" id={id}>
        <div
          ref={content}
          className="buying-arrival-filters"
          role="group"
          aria-label={label}
          onFocus={(event) => reveal(event.target)}
        >
          {children}
        </div>
      </div>
      {edges.overflow && (
        <button
          className="icon-button filter-edge"
          type="button"
          aria-label="Scroll to more gift statuses"
          aria-controls={id}
          aria-disabled={!edges.next}
          onClick={() => scroll(1)}
        >
          <ChevronRight
            size={16}
            aria-hidden="true"
            style={{ visibility: edges.next ? "visible" : "hidden" }}
          />
        </button>
      )}
    </div>
  );
}
