import type { ReactNode } from "react";
import logo from "./logo.svg";

// The strip at the top of Home: the logo on its own navy, beside the greeting or its loading shape.
export function BrandCard({ children }: { children: ReactNode }) {
  return (
    <div className="brand-card flex items-center gap-space-md rounded-2xl p-3 shadow-sm">
      <img src={logo} alt="" className="h-20 w-20 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">{children}</div>
    </div>
  );
}

// A whole screen with nothing to list yet.
export function EmptyScreen({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center gap-space-md px-space-md py-space-xl text-center">
      <img src={logo} alt="" className="h-20 w-20" />
      <p className="m-0 font-body-md text-body-md text-on-surface-variant">{text}</p>
    </div>
  );
}
