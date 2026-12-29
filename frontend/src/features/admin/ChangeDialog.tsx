import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from "react";
import { SessionLostError } from "../../shared/api";
import { ApiRefusal } from "../../shared/apiRefusal";
import { messages } from "../../shared/messages";
import { useCompanyChange, type Change } from "./companies";
import { passwordProblem, requiredProblem } from "./fieldRules";
import { panelMessages } from "./messages";
import { PanelAlert } from "./PanelAlert";
import { PanelField } from "./PanelField";
import { ActionButton } from "./pieces";

type Values = Record<string, string>;
type Field = {
  key: string; // "password" follows the password rules; any other only has to be filled in
  label: string;
  hint?: string;
  initial?: string;
  maxLength: number;
  typedAsIs?: boolean;
};

export type ChangeDialogProps = {
  title: string;
  text?: string;
  warning?: string;
  fields?: Field[];
  submit: string;
  danger?: boolean;
  request: (values: Values) => Change;
  taken?: { code: string; key: string; text: string }; // the refusal that belongs to one field
  unknown?: string; // what to say when there was no clear answer
};

// Asks for the details or the confirmation of one change to a company, and makes it.
export function ChangeDialog({
  companyId,
  fallbackFocus,
  onClose,
  onDone,
  title,
  text,
  warning,
  fields = [],
  submit,
  danger,
  request,
  taken,
  unknown = panelMessages.changeUnknown,
}: ChangeDialogProps & {
  companyId: string;
  fallbackFocus: RefObject<HTMLElement | null>;
  onClose: () => void;
  onDone: () => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const alertRef = useRef<HTMLParagraphElement>(null);
  const busy = useRef(false); // same-tick guard: isPending only updates after a render
  const [values, setValues] = useState<Values>(() =>
    Object.fromEntries(fields.map((f) => [f.key, f.initial ?? ""])),
  );
  const [problem, setProblem] = useState<{ errors: Partial<Values>; alert?: string }>({
    errors: {},
  });
  const { mutate, isPending, reset } = useCompanyChange(companyId);

  useLayoutEffect(() => {
    const element = dialog.current!;
    const opener = document.activeElement;
    element.showModal();
    // Never on the confirm button, where a second tap or an Enter would confirm.
    (element.querySelector("input") ?? titleRef.current)?.focus();
    return () => {
      element.close(); // gives the focus back to the button that opened it
      if (!opener?.isConnected || opener === document.body) fallbackFocus.current?.focus();
    };
  }, [fallbackFocus]);

  // After a refusal, focus the first field it is about, or the message.
  useEffect(() => {
    const field = dialog.current?.querySelector<HTMLElement>("[aria-invalid]");
    (problem.alert ? alertRef.current : field)?.focus();
  }, [problem]);

  const refuse = (errors: Partial<Values>, alert?: string) => {
    reset(); // forgets the password that was sent
    if ("password" in values) {
      setValues((v) => ({ ...v, password: "" }));
      errors = { ...errors, password: panelMessages.retypePassword };
    }
    setProblem({ errors, alert });
  };

  const onError = (error: Error) => {
    if (error instanceof SessionLostError) return; // the sign-in takes over
    const code = error instanceof ApiRefusal ? error.code : null;
    if (taken && code === taken.code) refuse({ [taken.key]: taken.text });
    else if (code === "VALIDATION_ERROR") refuse({}, messages.validationError);
    else if (code === "TOO_MANY_REQUESTS") setProblem({ errors: {}, alert: messages.serverBusy });
    else setProblem({ errors: {}, alert: unknown });
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (busy.current) return;
    const errors = Object.fromEntries(
      Object.entries(values).map(([key, value]) => [
        key,
        key === "password" ? passwordProblem(value) : requiredProblem(value),
      ]),
    );
    setProblem({ errors });
    if (Object.values(errors).some(Boolean)) return;
    busy.current = true;
    mutate(request(values), {
      onSuccess: onDone,
      onError,
      onSettled: () => void (busy.current = false),
    });
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      aria-describedby={text || warning ? `${id}-text` : undefined}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy.current) onClose();
      }}
      // A browser may close it on a second Escape without asking. Not while saving: how it ended
      // would never be told.
      onClose={() => {
        if (dialog.current?.open !== false) return;
        if (!busy.current) return onClose();
        dialog.current.showModal();
        titleRef.current?.focus();
      }}
      className="sheet m-0 mt-auto box-border max-h-[90dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-2xl border-0 bg-surface-container-lowest px-4 pt-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] text-on-surface [overflow-wrap:anywhere] backdrop:bg-black/40 md:m-auto md:max-w-[28.75rem] md:rounded-2xl md:p-6"
    >
      <form onSubmit={onSubmit} className="grid gap-4" noValidate>
        <h2
          id={`${id}-title`}
          ref={titleRef}
          tabIndex={-1}
          className="m-0 font-headline-sm text-headline-sm font-semibold outline-none"
        >
          {title}
        </h2>
        {problem.alert && (
          <PanelAlert ref={alertRef} tabIndex={-1}>
            {problem.alert}
          </PanelAlert>
        )}
        {warning ? (
          <Note id={`${id}-text`} icon="warning">
            {warning}
          </Note>
        ) : (
          text && (
            <p id={`${id}-text`} className="m-0 font-body-md text-body-md text-on-surface-variant">
              {text}
            </p>
          )
        )}
        {fields.map(({ key, label, hint, maxLength, typedAsIs }) => (
          <PanelField
            key={key}
            label={label}
            hint={hint}
            maxLength={maxLength}
            type={key === "password" ? "password" : undefined}
            autoComplete={key === "password" ? "new-password" : "off"}
            {...(typedAsIs && { autoCapitalize: "none", autoCorrect: "off", spellCheck: false })}
            value={values[key]!}
            onChange={(value) => setValues((v) => ({ ...v, [key]: value }))}
            error={problem.errors[key]}
            readOnly={isPending}
          />
        ))}
        <div className="grid gap-2 md:flex md:flex-row-reverse">
          <ActionButton
            type={danger ? "button" : "submit"}
            onClick={danger ? onSubmit : undefined}
            className={danger ? "text-error" : ""}
            aria-disabled={isPending}
          >
            {isPending ? panelMessages.saving : submit}
          </ActionButton>
          {!isPending && <ActionButton onClick={onClose}>{panelMessages.cancel}</ActionButton>}
        </div>
      </form>
    </dialog>
  );
}

export function Note({ icon, children, id }: { icon: string; children: string; id?: string }) {
  return (
    <p
      id={id}
      className="m-0 flex items-start gap-2.5 rounded-xl bg-surface-container-high px-3.5 py-3 font-body-md text-body-md font-medium text-on-surface"
    >
      <span className="material-symbols-outlined shrink-0 text-[22px]" aria-hidden="true">
        {icon}
      </span>
      <span>{children}</span>
    </p>
  );
}
