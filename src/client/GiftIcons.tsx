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

export function RevealAfterGivingIcon({
  size = 20,
  strokeWidth = 1.8,
  ...props
}: LucideProps) {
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
      <path d="m14 9.5-3.4-3.3C8.2 3.9 11.5.9 14 3.3c2.5-2.4 5.8.6 3.4 2.9Z" />
      <path d="M2 13h3l2-2h4a3 3 0 0 1 3 3H9" />
      <path d="m14 14 5-2.5c1-.5 2.2-.2 2.8.8.5.9.2 2.1-.7 2.7l-6.8 4.5c-.5.3-1 .5-1.6.5H6l-4 1" />
      <path d="M2 12v10" />
    </svg>
  );
}
