import type { LucideProps } from "lucide-react";

/** Local gifting icons. GiftCheck is retained for future use, not a status change. */
function GiftIcon({
  variant,
  size = 20,
  strokeWidth = 1.8,
  ...props
}: LucideProps & { variant: "arrow" | "check" }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M4 11v8a2 2 0 0 0 2 2h5M20 11v2M12 7v6" />
      <path d="M7.5 7a2.5 2.5 0 0 1 0-5C10 2 12 7 12 7s2-5 4.5-5a2.5 2.5 0 0 1 0 5" />
      <rect x="3" y="7" width="18" height="4" rx="1" />
      <path
        d={variant === "arrow" ? "M14 18h8m-3-3 3 3-3 3" : "m14 18 3 3 5-6"}
      />
    </svg>
  );
}
export function GiftArrowRight(props: LucideProps) {
  return <GiftIcon variant="arrow" {...props} />;
}
export function GiftCheck(props: LucideProps) {
  return <GiftIcon variant="check" {...props} />;
}
