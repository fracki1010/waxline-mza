import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "../../shared/api";
import { refusalOf } from "../../shared/apiRefusal";
import { formatQuantity } from "../../shared/formatQuantity";
import { messages } from "../../shared/messages";
import { Bar, Skeleton, times } from "../../shared/Skeleton";

export interface ProjectedProduct {
  id: string;
  name: string;
  unit: string;
  currentQty: string; // 3-decimal string
  projectedQty: string; // current minus what the upcoming appointments take; may be negative
}

interface ProjectionResponse {
  products: ProjectedProduct[];
  unprojectedAppointments: number; // upcoming appointments left out because their recipe cannot be computed
}

// Read-only: nothing here lowers stock; it shows what the agenda will take.
export function useProjection() {
  return useQuery({
    queryKey: ["projection"],
    queryFn: async (): Promise<ProjectionResponse> => {
      const res = await apiFetch("/api/projection");
      if (!res.ok) throw await refusalOf(res);
      return (await res.json()) as ProjectionResponse;
    },
  });
}

const ROW =
  "flex flex-col gap-space-xs rounded-xl bg-surface-container-lowest p-space-md shadow-sm";

function ProjectionSkeleton() {
  return (
    <Skeleton>
      {times(3, () => (
        <div className={ROW}>
          <Bar text="text-title-md" className="w-1/2" />
          <Bar text="text-body-sm" className="w-4/5" />
        </div>
      ))}
    </Skeleton>
  );
}

export function Projection() {
  const projection = useProjection();
  const products = projection.data?.products;
  return (
    <section aria-label={messages.projectionTitle} className="flex flex-col gap-space-md pb-6">
      {projection.isPending && <ProjectionSkeleton />}
      {projection.isError && (
        <p role="alert" className="font-body-md text-body-md text-error">
          {messages.genericError}
        </p>
      )}
      {projection.data && projection.data.unprojectedAppointments > 0 && (
        <p
          role="status"
          className="rounded-lg bg-secondary-container px-space-md py-space-sm font-label-md text-label-md text-on-secondary-container"
        >
          {messages.unprojectedAppointments(String(projection.data.unprojectedAppointments))}
        </p>
      )}
      {products?.length === 0 && (
        <p className="font-body-md text-body-md text-on-surface-variant">
          {messages.productsEmpty}
        </p>
      )}
      <ul className="flex flex-col gap-space-sm">
        {products?.map((p) => (
          <li key={p.id} className={ROW}>
            <span className="font-title-md text-title-md text-on-surface">{p.name}</span>
            <span className="font-body-sm text-body-sm text-on-surface-variant">
              {messages.currentQtyLabel}: <span>{formatQuantity(p.currentQty)}</span> {p.unit} ·{" "}
              {messages.projectedQtyLabel}: <span>{formatQuantity(p.projectedQty)}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
