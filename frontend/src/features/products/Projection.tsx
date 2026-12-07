import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "../../shared/api";
import { refusalOf } from "../../shared/apiRefusal";
import { messages } from "../../shared/messages";

export interface ProjectedProduct {
  id: string;
  name: string;
  unit: string;
  currentQty: string; // 3-decimal string
  projectedQty: string; // current minus what the upcoming appointments take; may be negative
}

// Read-only: nothing here lowers stock; it shows what the agenda will take.
export function useProjection() {
  return useQuery({
    queryKey: ["projection"],
    queryFn: async (): Promise<ProjectedProduct[]> => {
      const res = await apiFetch("/api/projection");
      if (!res.ok) throw await refusalOf(res);
      return ((await res.json()) as { products: ProjectedProduct[] }).products;
    },
  });
}

export function Projection() {
  const projection = useProjection();
  return (
    <section aria-label={messages.projectionTitle}>
      {projection.isPending && <p role="status">{messages.loading}</p>}
      {projection.isError && <p role="alert">{messages.genericError}</p>}
      {projection.data?.length === 0 && <p>{messages.productsEmpty}</p>}
      <ul className="record-list">
        {projection.data?.map((p) => (
          <li key={p.id} className="record">
            <span className="record-title">{p.name}</span>
            <span className="record-detail">
              {messages.currentQtyLabel}: <span>{p.currentQty}</span> {p.unit} ·{" "}
              {messages.projectedQtyLabel}: <span>{p.projectedQty}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
