import type { ComponentProps } from "react";
import { panelMessages } from "./messages";

// Parts that more than one panel screen shows.

export function ActionButton({
  icon,
  filled,
  className = "",
  children,
  ...rest
}: ComponentProps<"button"> & { icon?: string; filled?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      className={`inline-flex items-center justify-center gap-2 py-2 font-label-lg text-label-lg font-semibold ${filled ? "border-primary bg-primary text-on-primary hover:bg-on-primary-fixed-variant!" : ""} ${className}`}
    >
      {icon && (
        <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
          {icon}
        </span>
      )}
      {children}
    </button>
  );
}

export function BackButton(props: ComponentProps<"button">) {
  return (
    <button
      type="button"
      {...props}
      className="-ml-2 -mb-3 inline-flex items-center gap-2 self-start border-transparent bg-transparent px-2 font-label-lg text-label-lg font-semibold text-primary"
    >
      <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
        arrow_back
      </span>
      {panelMessages.companiesTitle}
    </button>
  );
}

export function StatusPill({
  on,
  off,
  className = "",
}: {
  on: boolean;
  off: string;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-label-md text-label-md font-semibold ${on ? "bg-tertiary-fixed text-on-tertiary-fixed" : "bg-surface-container-high text-on-surface"} ${className}`}
    >
      <span
        aria-hidden="true"
        className={`box-border h-2 w-2 rounded-full border-2 border-solid border-current ${on ? "bg-current" : ""}`}
      />
      {on ? panelMessages.active : off}
    </span>
  );
}

export function LoadingRows({ label }: { label: string }) {
  return (
    <div role="status" className="grid gap-3">
      <span className="sr-only">{label}</span>
      {["w-3/5", "w-2/5", "w-3/4"].map((width) => (
        <div
          key={width}
          aria-hidden="true"
          className="grid gap-2 rounded-xl bg-surface-container-lowest p-4 shadow-sm"
        >
          <span className={`h-3.5 rounded bg-surface-container-high ${width}`} />
          <span className="h-3.5 w-1/3 rounded bg-surface-container-high" />
        </div>
      ))}
    </div>
  );
}
