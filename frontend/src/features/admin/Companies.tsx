import { useRef, useState } from "react";
import { NetworkError } from "../../shared/api";
import { SIGN_IN_INPUT, SIGN_IN_LABEL } from "../../shared/formClasses";
import { messages } from "../../shared/messages";
import { useScreenFocus } from "../../shared/useScreenFocus";
import { Blank } from "./Blank";
import { formatDate, useCompanies, type Company } from "./companies";
import { panelMessages } from "./messages";
import { ActionButton, LoadingRows, StatusPill } from "./pieces";

const COLUMNS =
  "md:grid md:grid-cols-[2.4fr_1.3fr_1.1fr_1.1fr_1.1fr_1.5rem] md:items-center md:gap-3";

// "san martin" finds "San Martín".
const searchable = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

function Row({ company, onOpen }: { company: Company; onOpen: () => void }) {
  const { name, code, staffCount, createdAt, status } = company;
  return (
    <li className="rounded-xl bg-surface-container-lowest shadow-sm md:rounded-none md:border-t md:border-surface-container-high md:shadow-none">
      <button
        type="button"
        onClick={onOpen}
        className={`relative box-border grid w-full gap-1 rounded-xl border-0 bg-transparent p-4 text-left font-body-md text-body-md text-on-surface-variant md:min-h-14 md:rounded-none md:px-5 md:py-3 md:text-on-surface ${COLUMNS}`}
      >
        <span
          data-testid="company-name"
          className="pr-28 font-title-md text-title-md font-semibold text-on-surface [overflow-wrap:anywhere] md:pr-0"
        >
          {name}
        </span>
        <span>
          <span className="md:sr-only">{panelMessages.columnCode}: </span>
          {code}
        </span>
        <span>
          {staffCount === null ? panelMessages.staffUnknown : panelMessages.staffCount(staffCount)}
        </span>
        <span className="tabular-nums">
          <span className="md:sr-only">{panelMessages.createdOn} </span>
          {formatDate(createdAt)}
        </span>
        <StatusPill
          on={status === "active"}
          off={panelMessages.suspended}
          className="absolute top-4 right-4 md:static md:justify-self-start"
        />
        <span
          className="material-symbols-outlined absolute right-4 bottom-8 text-primary md:static"
          aria-hidden="true"
        >
          chevron_right
        </span>
      </button>
    </li>
  );
}

export function Companies({
  onNew,
  onOpen,
}: {
  onNew: () => void;
  onOpen: (company: Company) => void;
}) {
  const heading = useScreenFocus();
  const searchRef = useRef<HTMLInputElement>(null);
  const [term, setTerm] = useState("");
  const { data, error, isFetching, refetch } = useCompanies();
  // After a failure the last list is not shown: it may no longer be true, nor this person's to see.
  const companies = error ? undefined : data;
  const found = companies?.filter((c) => searchable(c.name).includes(searchable(term)));
  const newButton = (place: string) => (
    <ActionButton filled icon="add" className={place} onClick={onNew}>
      {panelMessages.newCompany}
    </ActionButton>
  );

  const title = (
    <h1 ref={heading} tabIndex={-1} className="m-0 text-headline-md outline-none">
      {panelMessages.companiesTitle}
    </h1>
  );
  if (companies?.length === 0) {
    return (
      <>
        {title}
        <Blank
          icon="domain_add"
          title={panelMessages.noCompanies}
          hint={panelMessages.noCompaniesHint}
        >
          {newButton("")}
        </Blank>
      </>
    );
  }
  return (
    <>
      <div className="flex min-h-11 items-center justify-between gap-4">
        {title}
        {/* Within reach of the thumb on a phone, next to the title on a computer. */}
        {newButton(
          "fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom,0px))] z-10 shadow-lg md:static md:shadow-none",
        )}
      </div>
      <div>
        <label className={SIGN_IN_LABEL} htmlFor="company-search">
          {panelMessages.companySearchLabel}
        </label>
        <input
          id="company-search"
          type="search"
          ref={searchRef}
          className={SIGN_IN_INPUT + " px-3.5"}
          placeholder={panelMessages.companySearchPlaceholder}
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          autoComplete="off"
        />
      </div>
      {error && !isFetching ? (
        <Blank
          icon="cloud_off"
          role="alert"
          title={panelMessages.companiesFailed}
          hint={
            error instanceof NetworkError ? panelMessages.checkConnection : messages.genericError
          }
        >
          <button
            type="button"
            onClick={() => {
              heading.current?.focus(); // this button goes away while loading
              void refetch();
            }}
          >
            {messages.retryButton}
          </button>
        </Blank>
      ) : !found ? (
        <LoadingRows label={panelMessages.companiesLoading} />
      ) : found.length === 0 ? (
        <Blank
          icon="search_off"
          role="status"
          title={panelMessages.noMatch(term.trim())}
          hint={panelMessages.noMatchHint}
        >
          <button
            type="button"
            onClick={() => {
              setTerm("");
              searchRef.current?.focus();
            }}
          >
            {panelMessages.clearSearch}
          </button>
        </Blank>
      ) : (
        <div className="md:overflow-hidden md:rounded-xl md:bg-surface-container-lowest md:shadow-sm">
          <div
            aria-hidden="true"
            className={`hidden px-5 py-3 font-body-sm text-body-sm font-semibold text-on-surface-variant ${COLUMNS}`}
          >
            <span>{panelMessages.columnCompany}</span>
            <span>{panelMessages.columnCode}</span>
            <span>{panelMessages.columnStaff}</span>
            <span>{panelMessages.columnCreated}</span>
            <span>{panelMessages.columnStatus}</span>
          </div>
          <ul className="mb-14 gap-3 md:mb-0 md:gap-0">
            {found.map((company) => (
              <Row key={company.id} company={company} onOpen={() => onOpen(company)} />
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
