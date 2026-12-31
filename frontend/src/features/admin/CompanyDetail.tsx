import { useEffect, useRef, useState } from "react";
import { NetworkError } from "../../shared/api";
import { messages } from "../../shared/messages";
import { Bar, Skeleton, times } from "../../shared/Skeleton";
import { useScreenFocus } from "../../shared/useScreenFocus";
import { Blank } from "./Blank";
import { ChangeDialog, Note, type ChangeDialogProps } from "./ChangeDialog";
import {
  formatDate,
  useCompany,
  useCompanyChange,
  type Account,
  type Company,
  type CompanyDetails,
} from "./companies";
import { panelMessages } from "./messages";
import { PanelAlert } from "./PanelAlert";
import { ActionButton, BackButton, StatusPill } from "./pieces";

const TEXT_BUTTON = "border-transparent bg-transparent px-2!";

const renameDialog = ({ name }: CompanyDetails): ChangeDialogProps => ({
  title: panelMessages.renameTitle,
  fields: [
    {
      key: "name",
      label: panelMessages.companyNameLabel,
      initial: name,
      maxLength: 100,
    },
  ],
  submit: panelMessages.saveName,
  request: (body) => ({ method: "PATCH", path: "", body }),
  taken: { code: "NAME_TAKEN", key: "name", text: panelMessages.nameTaken },
});

const suspendDialog = ({ name }: CompanyDetails): ChangeDialogProps => ({
  title: panelMessages.suspendTitle(name),
  text: panelMessages.suspendText,
  submit: panelMessages.suspendConfirm(name),
  danger: true,
  request: () => ({ path: "/suspend" }),
});

const passwordField = (label: string) => ({
  key: "password",
  label,
  hint: panelMessages.initialPasswordHint,
  maxLength: 1024,
});

const addDialog = (): ChangeDialogProps => ({
  title: panelMessages.addAccount,
  fields: [
    { key: "displayName", label: panelMessages.personNameLabel, maxLength: 100 },
    { key: "username", label: messages.usernameLabel, maxLength: 64, typedAsIs: true },
    passwordField(panelMessages.initialPasswordLabel),
  ],
  submit: panelMessages.addAccount,
  request: (body) => ({ path: "/staff", body }),
  taken: { code: "USERNAME_TAKEN", key: "username", text: panelMessages.usernameTaken },
  unknown: panelMessages.addUnknown,
});

const passwordDialog = ({ id, displayName }: Account): ChangeDialogProps => ({
  title: panelMessages.changePasswordTitle(displayName),
  text: panelMessages.changePasswordText,
  fields: [passwordField(panelMessages.newPasswordLabel)],
  submit: panelMessages.changePassword,
  request: (body) => ({ path: `/staff/${id}/reset-password`, body }),
});

const disableDialog = (
  { id, displayName }: Account,
  { name, staff }: CompanyDetails,
): ChangeDialogProps => ({
  title: panelMessages.disableTitle(displayName),
  text: panelMessages.disableText,
  warning:
    staff && !staff.some((other) => other.active && other.id !== id)
      ? panelMessages.disableLastText(name)
      : undefined,
  submit: panelMessages.disableConfirm,
  danger: true,
  request: () => ({ path: `/staff/${id}/disable` }),
});

// Made from the company on every render: it may change while the dialog is open.
type Asking = { dialog: (company: CompanyDetails) => ChangeDialogProps; done?: string };

export function CompanyDetail({ company, onBack }: { company: Company; onBack: () => void }) {
  const heading = useScreenFocus();
  const staffHeading = useRef<HTMLHeadingElement>(null);
  const alertRef = useRef<HTMLParagraphElement>(null);
  const busy = useRef(false); // same-tick guard: isPending only updates after a render
  const [asking, setAsking] = useState<Asking | null>(null);
  const [notice, setNotice] = useState("");
  const { data: last, error, isFetching, refetch } = useCompany(company.id);
  const change = useCompanyChange(company.id);
  // After a failure the last details are not shown: they may no longer be true.
  const data = error ? undefined : last;

  useEffect(() => {
    if (change.isError) alertRef.current?.focus();
  }, [change.isError]);

  const start = () => {
    setNotice("");
    change.reset();
  };
  const ask = (dialog: Asking["dialog"], done?: string) => {
    if (busy.current) return;
    start();
    setAsking({ dialog, done });
  };
  // Giving access back needs no confirmation.
  const changeNow = (path: string) => {
    if (busy.current) return;
    busy.current = true;
    start();
    change.mutate({ path }, { onSettled: () => void (busy.current = false) });
  };
  const active = data?.status === "active";

  return (
    <>
      <BackButton onClick={onBack} />
      <div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1
            ref={heading}
            tabIndex={-1}
            className="m-0 text-headline-md outline-none [overflow-wrap:anywhere]"
          >
            {last?.name ?? company.name}
          </h1>
          {data && <StatusPill on={active} off={panelMessages.suspended} />}
        </div>
        <p
          role="status"
          className="m-0 font-body-md text-body-md text-on-surface-variant [overflow-wrap:anywhere] not-empty:mt-2"
        >
          {notice}
        </p>
      </div>
      {change.isError && (
        <PanelAlert ref={alertRef} tabIndex={-1}>
          {panelMessages.changeUnknown}
        </PanelAlert>
      )}
      {error && !isFetching ? (
        <Blank
          icon="cloud_off"
          role="alert"
          title={panelMessages.companyFailed}
          hint={
            error instanceof NetworkError ? panelMessages.checkConnection : messages.genericError
          }
        >
          <ActionButton
            onClick={() => {
              heading.current?.focus(); // this button goes away while loading
              void refetch();
            }}
          >
            {messages.retryButton}
          </ActionButton>
        </Blank>
      ) : !data ? (
        <Skeleton label={panelMessages.companyLoading} className="flex flex-col gap-4">
          <div className="m-0 grid gap-3 rounded-xl bg-surface-container-lowest p-4 shadow-sm md:grid-cols-2">
            {times(2, () => (
              <div className="flex justify-between gap-4 md:block">
                <Bar text="text-body-md" className="w-1/4" />
                <Bar text="text-body-md" className="w-1/5 md:w-1/2" />
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Bar className="h-11 w-24 rounded-full" />
            <Bar className="h-11 w-24 rounded-full" />
          </div>
          <div className="flex items-center justify-between gap-4">
            <Bar text="text-headline-sm" className="w-1/4" />
            <Bar className="h-11 w-32 rounded-full" />
          </div>
          <div className="grid gap-3 md:gap-0 md:overflow-hidden md:rounded-xl md:bg-surface-container-lowest md:shadow-sm">
            {times(2, () => (
              <div className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 rounded-xl bg-surface-container-lowest p-4 shadow-sm md:grid-cols-[1fr_1fr_8.5rem_17.5rem] md:rounded-none md:px-5 md:py-1.5 md:shadow-none md:not-first:border-t md:not-first:border-surface-container-high">
                <Bar text="text-title-md" className="w-3/5" />
                <Bar text="text-body-md" className="row-start-2 w-1/2 md:row-start-auto" />
                <Bar className="col-start-2 row-start-1 h-6 w-20 rounded-full justify-self-start md:col-start-auto md:row-start-auto" />
                <div className="col-span-2 -mb-2 -ml-2 flex flex-wrap items-center md:col-span-1 md:m-0">
                  {times(2, () => (
                    <div className="flex h-11 items-center px-2">
                      <Bar text="text-label-lg" className="w-24" />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Skeleton>
      ) : (
        <>
          {!active && <Note icon="lock">{panelMessages.suspendedNote}</Note>}
          <dl className="m-0 grid gap-3 rounded-xl bg-surface-container-lowest p-4 font-body-md text-body-md tabular-nums shadow-sm md:grid-cols-2">
            {[
              [panelMessages.columnCreated, formatDate(data.createdAt)],
              [
                panelMessages.columnStaff,
                data.staff ? panelMessages.staffCount(data.staff.length) : panelMessages.noData,
              ],
            ].map(([term, value]) => (
              <div key={term} className="flex justify-between gap-4 md:grid md:gap-0.5">
                <dt className="text-on-surface-variant">{term}</dt>
                <dd className="m-0 font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-2">
            <ActionButton onClick={() => ask(renameDialog)}>{panelMessages.rename}</ActionButton>
            {/* One button for both, so it keeps the focus when the company changes. */}
            <ActionButton
              filled={!active}
              className={active ? "text-error" : ""}
              aria-disabled={change.isPending}
              onClick={() => (active ? ask(suspendDialog) : changeNow("/reactivate"))}
            >
              {active ? panelMessages.suspend : panelMessages.reactivate}
            </ActionButton>
          </div>
          <div className="flex items-center justify-between gap-4">
            <h2
              ref={staffHeading}
              tabIndex={-1}
              className="m-0 font-headline-sm text-headline-sm font-semibold outline-none"
            >
              {panelMessages.columnStaff}
            </h2>
            <ActionButton filled={active} icon="add" onClick={() => ask(addDialog)}>
              {panelMessages.addAccount}
            </ActionButton>
          </div>
          {data.staff ? (
            <ul className="gap-3 md:gap-0 md:overflow-hidden md:rounded-xl md:bg-surface-container-lowest md:shadow-sm">
              {data.staff.map((account) => (
                <li
                  key={account.id}
                  className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 rounded-xl bg-surface-container-lowest p-4 font-body-md text-body-md shadow-sm md:grid-cols-[1fr_1fr_8.5rem_17.5rem] md:rounded-none md:px-5 md:py-1.5 md:shadow-none md:not-first:border-t md:not-first:border-surface-container-high"
                >
                  <span className="font-title-md text-title-md font-semibold [overflow-wrap:anywhere]">
                    {account.displayName}
                  </span>
                  <span className="row-start-2 text-on-surface-variant [overflow-wrap:anywhere] md:row-start-auto">
                    {account.username}
                  </span>
                  <StatusPill
                    on={account.active}
                    off={panelMessages.accountDisabled}
                    className="col-start-2 row-start-1 justify-self-start md:col-start-auto md:row-start-auto"
                  />
                  <div className="col-span-2 -mb-2 -ml-2 flex flex-wrap md:col-span-1 md:m-0">
                    <ActionButton
                      className={`${TEXT_BUTTON} text-primary`}
                      aria-label={panelMessages.changePasswordOf(account.displayName)}
                      onClick={() =>
                        ask(
                          () => passwordDialog(account),
                          panelMessages.passwordChanged(account.displayName),
                        )
                      }
                    >
                      {panelMessages.changePassword}
                    </ActionButton>
                    <ActionButton
                      className={`${TEXT_BUTTON} ${account.active ? "text-error" : "text-primary"}`}
                      aria-disabled={change.isPending}
                      aria-label={
                        account.active
                          ? panelMessages.disableAccount(account.displayName)
                          : panelMessages.enableAccount(account.displayName)
                      }
                      onClick={() =>
                        account.active
                          ? ask((now) => disableDialog(account, now))
                          : changeNow(`/staff/${account.id}/enable`)
                      }
                    >
                      {account.active ? panelMessages.disable : panelMessages.enable}
                    </ActionButton>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="rounded-xl bg-surface-container-lowest shadow-sm">
              <Blank
                icon="cloud_off"
                role="alert"
                title={panelMessages.staffFailed}
                hint={panelMessages.staffFailedHint}
              >
                <ActionButton
                  aria-disabled={isFetching}
                  onClick={() => {
                    if (isFetching) return;
                    staffHeading.current?.focus(); // this button goes away once loaded
                    void refetch();
                  }}
                >
                  {messages.retryButton}
                </ActionButton>
              </Blank>
            </div>
          )}
        </>
      )}
      {asking && last && (
        <ChangeDialog
          {...asking.dialog(last)}
          companyId={company.id}
          fallbackFocus={heading}
          onClose={() => setAsking(null)}
          onDone={() => {
            setNotice(asking.done ?? "");
            setAsking(null);
          }}
        />
      )}
    </>
  );
}
