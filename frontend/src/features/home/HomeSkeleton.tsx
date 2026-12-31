import { Bar, Skeleton, times } from "../../shared/Skeleton";

// Shared with Home so the loading shapes and the real tiles keep the same size.
export const STAT_CARD =
  "flex flex-col justify-between gap-1 p-3.5 rounded-xl bg-surface-container-lowest shadow-sm";
export const TILE =
  "flex min-h-[88px] flex-col items-center justify-center gap-space-sm rounded-xl border-0 bg-surface-container-lowest p-3.5 font-label-md text-label-md text-on-surface shadow-sm transition-transform active:scale-95";
export const HOME_ROW =
  "flex w-full min-h-[44px] items-center justify-between gap-space-sm border-0 p-3.5 rounded-xl bg-surface-container-lowest shadow-sm text-left font-label-lg text-label-lg text-on-surface";

const GRID = "grid grid-cols-2 gap-gutter";

function StatCardShape() {
  return (
    <div className={STAT_CARD}>
      <Bar text="text-label-sm" className="w-1/2" />
      <Bar text="text-headline-lg" className="w-1/4" />
    </div>
  );
}

// The two figures at the top of Home while the agenda is on its way.
export function StatCardsSkeleton() {
  return <Skeleton className={GRID}>{times(2, StatCardShape)}</Skeleton>;
}

// The app start lands on Home: date, greeting, two figures, six tiles and two rows.
export function HomeSkeleton() {
  return (
    <Skeleton className="flex flex-col gap-space-md py-space-sm">
      {/* The real date line and heading carry browser and legacy margins; mb-4 stands for the empty offline banner slot. */}
      <div className="mb-4 flex flex-col">
        <Bar text="text-body-sm" className="my-[13px] w-1/3" />
        <div className="mb-5 mt-2 flex h-7 items-center">
          <Bar className="h-5 w-1/2 rounded" />
        </div>
      </div>
      <div className={GRID}>{times(2, StatCardShape)}</div>
      <div className="flex h-10 items-center">
        <Bar className="h-3 w-1/2 rounded" />
      </div>
      <div className="grid grid-cols-3 gap-gutter">
        {times(6, () => (
          <div className={TILE}>
            <Bar className="h-10 w-10 rounded-xl" />
            <Bar text="text-label-md" className="w-3/4" />
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-space-sm">
        {times(2, () => (
          <div className={HOME_ROW}>
            <Bar text="text-label-lg" className="w-1/3" />
          </div>
        ))}
      </div>
    </Skeleton>
  );
}
