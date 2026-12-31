import { useEffect, useRef } from "react";
import { NetworkError } from "../../shared/api";
import { messages } from "../../shared/messages";
import { Bar, Skeleton, times } from "../../shared/Skeleton";
import { useScreenFocus } from "../../shared/useScreenFocus";
import { useActivity, type ActivityEntry } from "./activity";
import { Blank } from "./Blank";
import { formatDate } from "./companies";
import { panelMessages as t } from "./messages";
import { PanelAlert } from "./PanelAlert";
import { ActionButton } from "./pieces";

const WHAT: Record<ActivityEntry["action"], [icon: string, text: (account: string) => string]> = {
  "create-company": ["domain_add", t.createdCompany],
  "rename-company": ["edit", () => t.renamedCompany],
  "suspend-company": ["lock", () => t.suspendedCompany],
  "reactivate-company": ["lock_open", () => t.reactivatedCompany],
  "add-staff": ["person_add", t.addedAccount],
  "disable-staff": ["person_off", t.disabledAccount],
  "enable-staff": ["how_to_reg", t.enabledAccount],
  "reset-password": ["key", t.resetAccount],
};

const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

function Entry({ entry }: { entry: ActivityEntry }) {
  const { id, at, admin, action, company, account, confirmed } = entry;
  const [icon, text] = WHAT[action];
  return (
    <li
      data-id={id}
      tabIndex={-1}
      className="flex gap-3 rounded-xl bg-surface-container-lowest p-4 font-body-md text-body-md text-on-surface-variant shadow-sm md:rounded-none md:px-5 md:py-3 md:shadow-none md:not-first:border-t md:not-first:border-surface-container-high"
    >
      <span
        aria-hidden="true"
        className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary-fixed text-on-primary-fixed"
      >
        <span className="material-symbols-outlined text-[20px]!">{icon}</span>
      </span>
      <div className="grid min-w-0 flex-1 gap-1 md:grid-cols-[1fr_auto] md:gap-x-4">
        <span className="font-title-md text-title-md font-semibold text-on-surface [overflow-wrap:anywhere]">
          {text(account?.username ?? "")}
        </span>
        <span className="[overflow-wrap:anywhere] md:col-start-1">
          {t.whereAndWho(
            // The record keeps the name it had before.
            action === "rename-company" ? t.formerName(company.name) : company.name,
            admin.name,
          )}
        </span>
        <time dateTime={at} className="tabular-nums md:col-start-2 md:row-start-1">
          {formatDate(at)} {formatTime(at)}
        </time>
        {!confirmed && (
          <span className="flex gap-1.5 font-semibold text-on-surface md:col-start-1">
            <span className="material-symbols-outlined shrink-0 text-[18px]!" aria-hidden="true">
              help
            </span>
            {t.unconfirmed}
          </span>
        )}
      </div>
    </li>
  );
}

export function Activity() {
  const heading = useScreenFocus();
  const list = useRef<HTMLUListElement>(null);
  const lastSeen = useRef<string | null>(null);
  const {
    data,
    error,
    isFetching,
    refetch,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
  } = useActivity();
  // Failing to load older entries keeps the ones shown; failing to read them again does not.
  const entries =
    error && !isFetchNextPageError ? undefined : data?.pages.flatMap((page) => page.entries);
  const count = entries?.length ?? 0;

  // The button may be gone after loading: continue at the first of the older entries.
  useEffect(() => {
    if (lastSeen.current === null) return;
    const last = list.current?.querySelector(`[data-id="${lastSeen.current}"]`);
    if (!last?.nextElementSibling) return;
    (last.nextElementSibling as HTMLElement).focus();
    lastSeen.current = null;
  }, [count]);

  return (
    <>
      <h1 ref={heading} tabIndex={-1} className="m-0 text-headline-md outline-none">
        {t.activityTitle}
      </h1>
      {error && !isFetchNextPageError && !isFetching ? (
        <Blank
          icon="cloud_off"
          role="alert"
          title={t.activityFailed}
          hint={error instanceof NetworkError ? t.checkConnection : messages.genericError}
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
      ) : !entries ? (
        <Skeleton
          label={t.activityLoading}
          className="grid gap-3 md:gap-0 md:overflow-hidden md:rounded-xl md:bg-surface-container-lowest md:shadow-sm"
        >
          {times(3, () => (
            <div className="flex gap-3 rounded-xl bg-surface-container-lowest p-4 shadow-sm md:rounded-none md:px-5 md:py-3 md:shadow-none md:not-first:border-t md:not-first:border-surface-container-high">
              <Bar className="h-10 w-10 shrink-0 rounded-full" />
              <div className="grid min-w-0 flex-1 gap-1 md:grid-cols-[1fr_auto] md:gap-x-4">
                <Bar text="text-title-md" className="w-3/5" />
                <Bar text="text-body-md" className="w-4/5 md:col-start-1" />
                <Bar text="text-body-md" className="w-1/3 md:col-start-2 md:row-start-1 md:w-36" />
              </div>
            </div>
          ))}
        </Skeleton>
      ) : count === 0 ? (
        <Blank icon="history" title={t.noActivity} hint={t.noActivityHint} />
      ) : (
        <>
          <ul
            ref={list}
            className="gap-3 md:gap-0 md:overflow-hidden md:rounded-xl md:bg-surface-container-lowest md:shadow-sm"
          >
            {entries.map((entry) => (
              <Entry key={entry.id} entry={entry} />
            ))}
          </ul>
          {isFetchNextPageError && !isFetchingNextPage && <PanelAlert>{t.moreFailed}</PanelAlert>}
          {hasNextPage && (
            <ActionButton
              className="self-center"
              aria-disabled={isFetchingNextPage}
              onClick={() => {
                if (isFetchingNextPage) return;
                lastSeen.current = entries.at(-1)!.id;
                void fetchNextPage();
              }}
            >
              {isFetchingNextPage ? t.loadingMore : t.seeMore}
            </ActionButton>
          )}
        </>
      )}
    </>
  );
}
