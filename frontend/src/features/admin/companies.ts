import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../../shared/api";
import { refusalOf } from "../../shared/apiRefusal";

export type Company = {
  id: string;
  name: string;
  code: string;
  status: "active" | "suspended";
  createdAt: string;
  staffCount: number | null; // null when that company's database did not answer
};

export function useCompanies() {
  return useQuery<Company[]>({
    queryKey: ["companies"],
    gcTime: 0, // read again on every visit, and gone as soon as the list is not on screen
    queryFn: async () => {
      const res = await apiFetch("/api/admin/companies");
      if (!res.ok) throw new Error(`companies ${res.status}`);
      const { companies } = (await res.json()) as { companies?: Company[] };
      if (!Array.isArray(companies)) throw new Error("unexpected response");
      return companies;
    },
  });
}

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit", year: "numeric" });

export type Account = { id: string; displayName: string; username: string; active: boolean };

// `staff` is null when that company's database did not answer.
export type CompanyDetails = Omit<Company, "staffCount"> & { staff: Account[] | null };

const detailKey = (id: string) => ["company", id];

export function useCompany(id: string) {
  return useQuery<CompanyDetails>({
    queryKey: detailKey(id),
    gcTime: 0,
    queryFn: async () => {
      const res = await apiFetch(`/api/admin/companies/${id}`);
      if (!res.ok) throw new Error(`company ${res.status}`);
      const company = (await res.json()) as CompanyDetails;
      if (company.staff !== null && !Array.isArray(company.staff)) {
        throw new Error("unexpected response");
      }
      return company;
    },
  });
}

// `path` goes after the company's address.
export type Change = { path: string; method?: "PATCH"; body?: object };

// Ends once the company was read again, so what it shows is already the result.
// After a failure it is read again too: the change may have been made.
export function useCompanyChange(id: string) {
  const client = useQueryClient();
  const readAgain = () => client.invalidateQueries({ queryKey: detailKey(id) });
  return useMutation<void, Error, Change>({
    mutationFn: async ({ path, method = "POST", body }) => {
      const res = await apiFetch(`/api/admin/companies/${id}${path}`, {
        method,
        body: body && JSON.stringify(body),
      });
      if (!res.ok) throw await refusalOf(res);
    },
    onSuccess: readAgain,
    onError: () => void readAgain(),
  });
}

export type NewCompany = {
  requestId: string;
  name: string;
  code: string;
  staff: { displayName: string; username: string; password: string };
};

export const CREATE_COMPANY = ["create-company"];

// Fails with an ApiRefusal carrying the server's code. Repeating the same `requestId` never creates
// a second company: the server answers with the one that request created.
export function useCreateCompany() {
  return useMutation<void, Error, NewCompany>({
    mutationKey: CREATE_COMPANY,
    mutationFn: async (company) => {
      const res = await apiFetch("/api/admin/companies", {
        method: "POST",
        body: JSON.stringify(company),
      });
      if (!res.ok) throw await refusalOf(res);
    },
  });
}
