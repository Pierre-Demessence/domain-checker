import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchRdap } from "./rdap";

describe("fetchRdap", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // rdap.org's Cloudflare front rejects requests without a User-Agent (HTTP 403).
  it("sends a User-Agent header", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response("", { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);

    await fetchRdap("example.com");

    const init = fetchMock.mock.calls[0][1] as RequestInit;
    const headers = new Headers(init.headers);
    expect(headers.get("User-Agent")).toMatch(/^domain-checker\//);
  });
});
