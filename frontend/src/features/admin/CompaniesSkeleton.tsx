import { Bar, Skeleton, times } from "../../shared/Skeleton";

export const COLUMNS =
  "md:grid md:grid-cols-[2.4fr_1.1fr_1.1fr_1.1fr_1.5rem] md:items-center md:gap-3";

function Rows() {
  return (
    <div className="md:overflow-hidden md:rounded-xl md:bg-surface-container-lowest md:shadow-sm">
      <div className={`hidden px-5 py-3 font-body-sm text-body-sm ${COLUMNS}`}>
        {times(4, () => (
          <Bar text="text-body-sm" className="w-1/2" />
        ))}
      </div>
      <div className="grid gap-3 md:gap-0">
        {times(3, () => (
          <div
            className={`relative grid gap-1 rounded-xl bg-surface-container-lowest p-4 shadow-sm md:min-h-14 md:rounded-none md:border-t md:border-surface-container-high md:px-5 md:py-3 md:shadow-none ${COLUMNS}`}
          >
            <Bar text="text-title-md" className="w-3/5 md:w-4/5" />
            <Bar text="text-body-md" className="w-1/4 md:w-2/3" />
            <Bar text="text-body-md" className="w-1/3 md:w-2/3" />
            <Bar className="absolute right-4 top-4 h-6 w-20 rounded-full md:static md:justify-self-start" />
            <Bar className="hidden h-6 w-6 rounded-full md:block" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function CompaniesSkeleton({ label }: { label: string }) {
  return (
    <Skeleton label={label}>
      <Rows />
    </Skeleton>
  );
}

// The panel while it downloads: its title, its search field and the companies. It is part of the
// staff bundle, so this file imports nothing from the panel.
export function PanelSkeleton() {
  return (
    <Skeleton className="flex flex-col gap-4 md:gap-5">
      <div className="flex min-h-11 items-center">
        <Bar className="h-5 w-32 rounded" />
      </div>
      <div>
        <Bar text="text-label-md" className="mb-1.5 w-28" />
        <Bar className="h-12 w-full rounded-lg" />
      </div>
      <Rows />
    </Skeleton>
  );
}
