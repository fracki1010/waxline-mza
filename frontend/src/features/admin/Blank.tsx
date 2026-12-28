import type { ReactNode } from "react";

// What a screen says when it has nothing to list, with the way out.
export function Blank(props: {
  icon: string;
  title: string;
  hint: string;
  role?: "alert" | "status";
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 px-4 py-8 text-center">
      <span className="material-symbols-outlined text-[40px]! text-primary" aria-hidden="true">
        {props.icon}
      </span>
      <div role={props.role} className="text-on-surface">
        <p className="m-0 mb-2 font-headline-sm text-headline-sm font-semibold [overflow-wrap:anywhere]">
          {props.title}
        </p>
        <p className="m-0 max-w-[42ch] font-body-md text-body-md text-on-surface-variant">
          {props.hint}
        </p>
      </div>
      {props.children && <div className="mt-3">{props.children}</div>}
    </div>
  );
}
