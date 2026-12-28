import { useEffect, useRef, useState, type FormEvent } from "react";
import { SessionLostError } from "../../shared/api";
import { ApiRefusal } from "../../shared/apiRefusal";
import { messages } from "../../shared/messages";
import { useScreenFocus } from "../../shared/useScreenFocus";
import { useCreateCompany } from "./companies";
import { passwordProblem, requiredProblem } from "./fieldRules";
import { panelMessages } from "./messages";
import { PanelAlert } from "./PanelAlert";
import { PanelField } from "./PanelField";
import { BackButton } from "./pieces";

const EMPTY = { name: "", code: "", displayName: "", username: "", password: "" };
type Values = typeof EMPTY;
type Errors = Partial<Values>;

const CARD = "grid gap-4 rounded-xl bg-surface-container-lowest p-4 shadow-sm";
const CARD_TITLE = "m-0 font-headline-sm text-headline-sm font-semibold";
const ACTION = "min-h-11 font-label-lg text-label-lg font-semibold";

function check(values: Values): Errors {
  const errors: Errors = {
    name: requiredProblem(values.name),
    displayName: requiredProblem(values.displayName),
    username: requiredProblem(values.username),
    password: passwordProblem(values.password),
  };
  if (!/^[a-z0-9-]{3,20}$/.test(values.code.trim().toLowerCase())) {
    errors.code = panelMessages.codeInvalid;
  }
  return errors;
}

export function NewCompany({ onDone }: { onDone: () => void }) {
  const heading = useScreenFocus();
  const form = useRef<HTMLFormElement>(null);
  const alertRef = useRef<HTMLParagraphElement>(null);
  const busy = useRef(false); // same-tick guard: isPending only updates after a render
  const [requestId] = useState(() => crypto.randomUUID());
  const [values, setValues] = useState(EMPTY);
  const [problem, setProblem] = useState<{ errors: Errors; alert?: string }>({ errors: {} });
  // The company may exist with the details already sent, and the server would answer with that one
  // whatever is sent next: they stay as they are until it is known.
  const [unknown, setUnknown] = useState(false);
  const { mutate, isPending, reset } = useCreateCompany();

  // After a refusal, focus the first field it is about, or the message.
  useEffect(() => {
    const field = form.current?.querySelector<HTMLElement>("[aria-invalid]");
    (problem.alert ? alertRef.current : field)?.focus();
  }, [problem]);

  const refuse = (errors: Errors, alert?: string) => {
    reset(); // forgets the password that was sent
    setUnknown(false);
    setValues((v) => ({ ...v, password: "" }));
    setProblem({ errors: { ...errors, password: panelMessages.retypePassword }, alert });
  };

  const onError = (error: Error) => {
    if (error instanceof SessionLostError) return; // the sign-in takes over
    const code = error instanceof ApiRefusal ? error.code : null;
    if (code === "CODE_TAKEN") refuse({ code: panelMessages.codeTaken });
    else if (code === "NAME_TAKEN") refuse({ name: panelMessages.nameTaken });
    else if (code === "VALIDATION_ERROR") refuse({}, messages.validationError);
    // Nothing was tried this time, which says nothing about an earlier attempt.
    else if (code === "TOO_MANY_REQUESTS") setProblem({ errors: {}, alert: messages.serverBusy });
    else {
      setUnknown(true);
      setProblem({ errors: {}, alert: panelMessages.creationUnknown });
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (busy.current) return;
    const errors = check(values);
    setProblem({ errors });
    if (Object.values(errors).some(Boolean)) return;
    busy.current = true;
    const { name, code, ...staff } = values;
    mutate(
      { requestId, name, code, staff },
      { onSuccess: onDone, onError, onSettled: () => void (busy.current = false) },
    );
  };

  const field = (key: keyof Values) => ({
    value: values[key],
    onChange: (value: string) => setValues((v) => ({ ...v, [key]: value })),
    error: problem.errors[key],
    readOnly: isPending || unknown,
  });
  const typedAsIs = { autoCapitalize: "none", autoCorrect: "off", spellCheck: false };

  return (
    <>
      <BackButton
        aria-disabled={isPending}
        onClick={() => {
          if (!busy.current) onDone();
        }}
      />
      <h1 ref={heading} tabIndex={-1} className="m-0 text-headline-md outline-none">
        {panelMessages.newCompany}
      </h1>
      <form ref={form} onSubmit={onSubmit} className="grid gap-4" noValidate>
        {problem.alert && (
          <PanelAlert ref={alertRef} tabIndex={-1}>
            {problem.alert}
          </PanelAlert>
        )}
        <div className="grid items-start gap-4 md:grid-cols-2">
          <section className={CARD}>
            <h2 className={CARD_TITLE}>{panelMessages.companySection}</h2>
            <PanelField
              label={panelMessages.companyNameLabel}
              maxLength={100}
              autoComplete="off"
              {...field("name")}
            />
            <PanelField
              label={messages.companyCodeLabel}
              hint={panelMessages.companyCodeHint}
              autoComplete="off"
              {...typedAsIs}
              {...field("code")}
            />
          </section>
          <section className={CARD}>
            <h2 className={CARD_TITLE}>{panelMessages.firstAccountSection}</h2>
            <PanelField
              label={panelMessages.personNameLabel}
              maxLength={100}
              autoComplete="off"
              {...field("displayName")}
            />
            <PanelField
              label={messages.usernameLabel}
              maxLength={64}
              autoComplete="off"
              {...typedAsIs}
              {...field("username")}
            />
            <PanelField
              type="password"
              label={panelMessages.initialPasswordLabel}
              hint={panelMessages.initialPasswordHint}
              maxLength={1024}
              autoComplete="new-password"
              {...field("password")}
            />
          </section>
        </div>
        <div className="grid gap-2 md:flex md:flex-row-reverse">
          <button type="submit" className={ACTION} aria-disabled={isPending}>
            {isPending
              ? panelMessages.creatingCompany
              : unknown
                ? panelMessages.retryCreation
                : panelMessages.createCompany}
          </button>
          {!isPending && (
            <button type="button" className={ACTION} onClick={onDone}>
              {panelMessages.cancel}
            </button>
          )}
        </div>
      </form>
    </>
  );
}
