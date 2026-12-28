import { useId, type ComponentProps } from "react";
import { SIGN_IN_INPUT, SIGN_IN_LABEL } from "../../shared/formClasses";
import { PasswordInput } from "../../shared/PasswordInput";

type Props = Omit<ComponentProps<"input">, "onChange"> & {
  label: string;
  hint?: string;
  error?: string;
  onChange: (value: string) => void;
};

// A labelled field whose error takes the place of its hint.
export function PanelField({ label, hint, error, onChange, type, ...rest }: Props) {
  const id = useId();
  const note = error ?? hint;
  const input = {
    ...rest,
    id,
    className: `${SIGN_IN_INPUT} read-only:bg-surface-container-low aria-invalid:border-error`,
    onChange: (e: { target: HTMLInputElement }) => onChange(e.target.value),
    "aria-invalid": error ? true : undefined,
    "aria-describedby": note ? `${id}-note` : undefined,
  };
  return (
    <div>
      <label className={SIGN_IN_LABEL} htmlFor={id}>
        {label}
      </label>
      {type === "password" ? (
        <PasswordInput {...input} />
      ) : (
        <input {...input} type={type} className={input.className + " px-3.5"} />
      )}
      {note && (
        <p
          id={`${id}-note`}
          className={`mt-1.5 mb-0 flex gap-1.5 font-body-sm text-body-sm ${error ? "font-medium text-error" : "text-on-surface-variant"}`}
        >
          {error && (
            <span className="material-symbols-outlined shrink-0 text-[18px]!" aria-hidden="true">
              error
            </span>
          )}
          {note}
        </p>
      )}
    </div>
  );
}
