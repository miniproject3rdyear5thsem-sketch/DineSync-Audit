
import { NextRequest } from "next/server";
import { beforeAll, describe, expect, it } from "vitest";

process.env.AUTH_SECRET = "proxy-test-secret";
process.env.DEMO_MODE = "false";

import { issueMobileBearerToken } from "@/lib/mobile-session";
import { proxy } from "./proxy";

const managerPayload = {
  subjectId: "usr_1",
  kind: "manager" as const,
  restaurantId: "rst_1",
  role: "MANAGER" as const,
};

const makeReq = (
  pathname: string,
  init: { headers?: Record<string, string> } = {},
): NextRequest =>
  new NextRequest(`http://localhost${pathname}`, {
    headers: init.headers,
  });

describe("proxy — mobile API bearer gate", () => {
  beforeAll(() => {
    process.env.AUTH_SECRET = "proxy-test-secret";
    process.env.DEMO_MODE = "false";
  });

  it.each([
    "/api/mobile/auth/request-otp",
    "/api/mobile/auth/verify-otp",
    "/api/mobile/auth/verify-pin",
  ])("allows the public %s endpoint without a bearer", async (path) => {
    const res = await proxy(makeReq(path));
    expect(res.status).toBe(200);
  });

  it("returns 401 for a protected mobile route without Authorization header", async () => {
    const res = await proxy(makeReq("/api/mobile/profile"));

    expect(res.status).toBe(401);

    const body = await res.json();
    expect(body.code).toBe("UNAUTHORIZED");
  });

  it("returns 401 for a protected mobile route with a garbage token", async () => {
    const res = await proxy(
      makeReq("/api/mobile/profile", {
        headers: { Authorization: "Bearer not-a-token" },
      }),
    );

    expect(res.status).toBe(401);
  });

  it("passes a valid bearer token through", async () => {
    const token = await issueMobileBearerToken(managerPayload);

    const res = await proxy(
      makeReq("/api/mobile/profile", {
        headers: { Authorization: `Bearer ${token}` },
      }),
    );

    expect(res.status).toBe(200);
  });

  it("allows unauthenticated access to the demo dashboard landing page", async () => {
    const res = await proxy(makeReq("/dashboard"));

    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  it("redirects unauthenticated manager subroutes when demo mode is disabled", async () => {
    process.env.DEMO_MODE = "false";

    const res = await proxy(makeReq("/dashboard/orders"));

    expect(res.status).toBe(307);

    const location = new URL(res.headers.get("location")!);

    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("callbackUrl")).toBe(
      "/dashboard/orders",
    );
  });

  it("allows dashboard subroutes when demo mode is enabled", async () => {
    process.env.DEMO_MODE = "true";

    try {
      const routes = [
        "/dashboard/orders",
        "/dashboard/pos",
        "/dashboard/menu",
        "/dashboard/tables",
        "/dashboard/inventory",
        "/dashboard/staff",
      ];

      for (const route of routes) {
        const res = await proxy(makeReq(route));

        expect(res.status, `${route} should be accessible in demo mode`).toBe(200);
        expect(res.headers.get("location")).toBeNull();
      }
    } finally {
      process.env.DEMO_MODE = "false";
    }
  });
});
