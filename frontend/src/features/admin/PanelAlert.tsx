import type { ComponentProps } from "react";
import { ALERT } from "../../shared/formClasses";

export function PanelAlert({ children, ...rest }: ComponentProps<"p">) {
  return (
    <p role="alert" {...rest} className={ALERT + " m-0 outline-none"}>
      <span className="material-symbols-outlined shrink-0 text-[22px]" aria-hidden="true">
        error
      </span>
      <span>{children}</span>
    </p>
  );
}
