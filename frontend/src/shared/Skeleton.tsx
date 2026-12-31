import { Fragment, type ReactNode } from "react";
import { messages } from "./messages";

// The shape of a screen while it loads. It owns the spoken status, hides the shapes from screen
// readers and fades them in late. Each feature builds its own shapes next to the real row it stands
// for, from the same classes, so the two change together.
export function Skeleton({
  label = messages.loading,
  className = "flex flex-col gap-space-sm",
  children,
}: {
  label?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div role="status">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className={`skeleton ${className}`}>
        {children}
      </div>
    </div>
  );
}

// With `text` (a type class such as "text-title-md") the bar sits in a line as tall as that text;
// without it the bar is a plain shape sized by `className`.
export function Bar({ text, className = "" }: { text?: string; className?: string }) {
  if (!text) return <span className={`skeleton-bar block ${className}`} />;
  return (
    <span className={`flex min-h-[1lh] items-center ${text} ${className}`}>
      <span className="skeleton-bar block h-3 w-full rounded" />
    </span>
  );
}

export const times = (count: number, shape: () => ReactNode) =>
  Array.from({ length: count }, (_, index) => <Fragment key={index}>{shape()}</Fragment>);
