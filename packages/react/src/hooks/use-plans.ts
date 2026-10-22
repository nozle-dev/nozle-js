import { QueryClient, useQuery } from "@tanstack/react-query";
import { useBillingContext, type NozleClient } from "../provider.js";
import { sanitizeSavedAppearance } from "../appearance/saved.js";
import type {
  PricingFamily,
  PricingPlan,
} from "../components/pricing/catalog.js";

/**
 * A plan from the public catalog (`GET /api/v1/plans`). The catalog also returns entitlements, credit
 * grants and charges; they are absent from an older or reduced response.
 */
export type Plan = PricingPlan;

const PLANS_PER_PAGE = 100;
const MAX_PLAN_PAGES = 100;

/** Keeps a catalog query call unconditional when there is no BillingProvider; never fetches. */
export const idleQueryClient = new QueryClient();

/**
 * One request for the catalog: the plans, the plan families (null when the API returns no `families`
 * key), whether the components show "Powered by Nozle" and the appearance saved in the dashboard.
 */
export function catalogQuery(client: NozleClient | undefined) {
  return {
    queryKey: ["nozle", "plans", client?.baseUrl, client?.publishableKey],
    queryFn: async ({ signal }: { signal: AbortSignal }) => {
      type Page = {
        plans?: Plan[];
        families?: PricingFamily[] | null;
        meta?: {
          nozle_branding?: boolean;
          sdk_appearance?: unknown;
          next_page?: number | null;
        };
      };
      const fetchPage = async (page: number) => {
        const response = await client!.catalogFetch(
          `/api/v1/plans?page=${page}&per_page=${PLANS_PER_PAGE}`,
          { signal },
        );
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return (await response.json()) as Page;
      };
      // Families, branding and appearance come with every page; the first one is used.
      const data = await fetchPage(1);
      const plans = [...(data.plans ?? [])];
      let page = 1;
      for (let i = 1; i < MAX_PLAN_PAGES; i++) {
        const next = data.meta?.next_page;
        if (typeof next !== "number" || next <= page) break;
        page = next;
        const more = await fetchPage(page);
        plans.push(...(more.plans ?? []));
        data.meta = { ...data.meta, next_page: more.meta?.next_page };
      }
      if (typeof data.meta?.next_page === "number" && data.meta.next_page > page) {
        throw new Error(`plans: more than ${MAX_PLAN_PAGES} pages`);
      }
      return {
        plans,
        families: Array.isArray(data.families) ? data.families : null,
        nozleBranding: data.meta?.nozle_branding === true,
        saved: sanitizeSavedAppearance(data.meta?.sdk_appearance),
      };
    },
    staleTime: 5 * 60_000,
    // The pricing page shows a load error at once; the app can call refetch().
    retry: false,
  };
}

/**
 * The public plan catalog, read with the publishable key and cached by TanStack Query. `families` is
 * null when the API returns no `families` key (older APIs); pass `{ plans, families }` to
 * `getPricingCards` either way.
 */
export function usePlans() {
  const { client, queryClient } = useBillingContext();
  const query = useQuery(catalogQuery(client), queryClient);
  return {
    plans: query.data?.plans ?? [],
    families: query.data?.families ?? null,
    isLoading: query.isPending,
    error: (query.error as Error | null) ?? null,
    refetch: query.refetch,
  };
}
