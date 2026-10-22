import { afterEach, describe, expect, it, vi } from "vitest";
import { Nozle } from "../index";

const nozle = () => new Nozle({ apiKey: "sk_test", host: "https://api.example" });
afterEach(() => vi.unstubAllGlobals());

function serve(total: number, perPage = 100) {
  const pages = Math.ceil(total / perPage);
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    const page = Number(url.searchParams.get("page"));
    expect(url.searchParams.get("per_page")).toBe("100");
    const from = (page - 1) * perPage;
    const plans = Array.from({ length: Math.min(perPage, total - from) }, (_, i) => ({ code: `p${from + i}` }));
    return Response.json({ plans, meta: { current_page: page, next_page: page < pages ? page + 1 : null, total_pages: pages } });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("plans() pagination", () => {
  it("follows meta.next_page across two pages", async () => {
    const fetchMock = serve(130);
    const plans = await nozle().plans();
    expect(plans).toHaveLength(130);
    expect(plans[129].code).toBe("p129");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("makes one request for 100 plans", async () => {
    const fetchMock = serve(100);
    expect(await nozle().plans()).toHaveLength(100);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("returns an empty list for a response without meta", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({})));
    expect(await nozle().plans()).toEqual([]);
  });

  it("stops when next_page does not advance", async () => {
    const fetchMock = vi.fn(async () => Response.json({ plans: [{ code: "a" }], meta: { next_page: 1 } }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await nozle().plans()).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("throws past the page cap", async () => {
    let n = 0;
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ plans: [], meta: { next_page: ++n + 1 } })));
    await expect(nozle().plans()).rejects.toThrow(/more than 100 pages/);
  });
});
