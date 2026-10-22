import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { BillingProvider } from "../index";
import { usePlans } from "../hooks/use-plans";
import { formatPlanPrice } from "../components/pricing/plan-features";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("formatPlanPrice", () => {
  it.each([
    [1000, "JPY", "¥1,000"],
    [1499, "USD", "$14.99"],
    [1000, "USD", "$10"],
    [1234567, "KWD", "KWD 1,234.567"],
    [1000, "KWD", "KWD 1"],
  ])("%s %s is %s", (amount, currency, expected) => {
    expect(formatPlanPrice(amount, currency).replace(/ /g, " ")).toBe(expected);
  });
});

describe("usePlans pagination", () => {
  function serve(total: number, perPage = 100) {
    const pages = Math.ceil(total / perPage);
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const page = Number(new URL(String(input)).searchParams.get("page"));
      const from = (page - 1) * perPage;
      const plans = Array.from({ length: Math.min(perPage, total - from) }, (_, i) => ({
        code: `p${from + i}`, name: "P", amount_cents: 100, amount_currency: "USD", interval: "monthly",
      }));
      return new Response(JSON.stringify({ plans, meta: { current_page: page, next_page: page < pages ? page + 1 : null, total_pages: pages } }));
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <BillingProvider publishableKey="pk_test">{children}</BillingProvider>
  );

  it("returns all 130 plans over two pages", async () => {
    const fetchMock = serve(130);
    const { result } = renderHook(() => usePlans(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.plans).toHaveLength(130);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns 100 plans from one page", async () => {
    const fetchMock = serve(100);
    const { result } = renderHook(() => usePlans(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.plans).toHaveLength(100);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("stops when next_page does not advance", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ plans: [{ code: "a" }], meta: { next_page: 1 } })));
    vi.stubGlobal("fetch", fetchMock);
    const { result } = renderHook(() => usePlans(), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.plans).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
