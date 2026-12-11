import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/reservation-session", () => ({
  getReservationSession: vi.fn(),
}));
vi.mock("@/services/arrival-authorization.service", () => ({
  ARRIVAL_MONITORING_WINDOW_CLOSED: "ARRIVAL_MONITORING_WINDOW_CLOSED",
  ARRIVAL_RESERVATION_MISMATCH: "ARRIVAL_RESERVATION_MISMATCH",
  ARRIVAL_RESERVATION_NOT_ACTIVE: "ARRIVAL_RESERVATION_NOT_ACTIVE",
  ARRIVAL_RESERVATION_NOT_FOUND: "ARRIVAL_RESERVATION_NOT_FOUND",
  ARRIVAL_SESSION_REQUIRED: "ARRIVAL_SESSION_REQUIRED",
  authorizeReservationArrival: vi.fn(),
}));
vi.mock("@/services/arrival-persistence.service", () => ({
  ARRIVAL_LOCATION_OUT_OF_ORDER: "ARRIVAL_LOCATION_OUT_OF_ORDER",
  ARRIVAL_LOCATION_TIMESTAMP_INVALID: "ARRIVAL_LOCATION_TIMESTAMP_INVALID",
  ARRIVAL_RESERVATION_NOT_ACTIVE: "PERSIST_ARRIVAL_RESERVATION_NOT_ACTIVE",
  ARRIVAL_RESERVATION_NOT_FOUND: "PERSIST_ARRIVAL_RESERVATION_NOT_FOUND",
  ARRIVAL_UPDATE_CONFLICT: "ARRIVAL_UPDATE_CONFLICT",
  persistArrivalReading: vi.fn(),
}));

import { getReservationSession } from "@/lib/reservation-session";
import {
  ARRIVAL_MONITORING_WINDOW_CLOSED,
  ARRIVAL_RESERVATION_MISMATCH,
  ARRIVAL_RESERVATION_NOT_ACTIVE,
  ARRIVAL_SESSION_REQUIRED,
  authorizeReservationArrival,
} from "@/services/arrival-authorization.service";
import {
  ARRIVAL_LOCATION_OUT_OF_ORDER,
  persistArrivalReading,
} from "@/services/arrival-persistence.service";
import { POST } from "./route";

const session = {
  reservationId: "res_1",
  restaurantId: "rst_1",
  phone: "+919876543210",
};
const authorized = {
  reservationId: "res_1",
  restaurantId: "rst_1",
  customerPhone: session.phone,
  startAt: new Date("2026-12-10T11:00:00.000Z"),
  endAt: new Date("2026-12-10T13:00:00.000Z"),
  status: "CONFIRMED" as const,
  restaurant: { id: "rst_1", latitude: 12.9716, longitude: 77.5946 },
};
const validLocation = {
  latitude: 12.9716,
  longitude: 77.5946,
  accuracyMeters: 8,
  timestamp: new Date().toISOString(),
};
const makeReq = (body: unknown): Request =>
  new Request("http://localhost/api/reservations/arrival", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

const persisted = {
  reservationId: "res_1",
  previousState: "NOT_ARRIVED" as const,
  currentState: "ARRIVED" as const,
  consecutiveArrivalReadings: 2,
  arrivalConfirmed: true,
  arrivedAt: new Date("2026-12-10T11:30:00.000Z"),
  processed: true,
};

const setupAuthorized = () => {
  vi.mocked(getReservationSession).mockResolvedValue(session);
  vi.mocked(authorizeReservationArrival).mockResolvedValue(authorized);
  vi.mocked(persistArrivalReading).mockResolvedValue(persisted);
};

describe("POST /api/reservations/arrival", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupAuthorized();
  });

  it("rejects invalid GPS coordinates and accuracy", async () => {
    const response = await POST(
      makeReq({ ...validLocation, latitude: 91, accuracyMeters: 0 }),
    );
    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe("INVALID_LOCATION");
    expect(persistArrivalReading).not.toHaveBeenCalled();
  });

  it("rejects a missing reservation session", async () => {
    vi.mocked(getReservationSession).mockResolvedValue(null);
    vi.mocked(authorizeReservationArrival).mockRejectedValue(
      new Error(ARRIVAL_SESSION_REQUIRED),
    );
    const response = await POST(makeReq(validLocation));
    expect(response.status).toBe(401);
    expect((await response.json()).code).toBe("ARRIVAL_SESSION_REQUIRED");
    expect(persistArrivalReading).not.toHaveBeenCalled();
  });

  it("rejects a reservation/session ownership mismatch", async () => {
    vi.mocked(authorizeReservationArrival).mockRejectedValue(
      new Error(ARRIVAL_RESERVATION_MISMATCH),
    );
    const response = await POST(makeReq(validLocation));
    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe("RESERVATION_SESSION_MISMATCH");
  });

  it("rejects cancelled or otherwise inactive reservations", async () => {
    vi.mocked(authorizeReservationArrival).mockRejectedValue(
      new Error(ARRIVAL_RESERVATION_NOT_ACTIVE),
    );
    const response = await POST(makeReq(validLocation));
    expect(response.status).toBe(409);
    expect((await response.json()).code).toBe("RESERVATION_NOT_ACTIVE");
  });

  it("rejects readings outside the reservation monitoring window", async () => {
    vi.mocked(authorizeReservationArrival).mockRejectedValue(
      new Error(ARRIVAL_MONITORING_WINDOW_CLOSED),
    );
    const response = await POST(makeReq(validLocation));
    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe(
      "ARRIVAL_MONITORING_WINDOW_CLOSED",
    );
  });

  it("rejects stale GPS timestamps", async () => {
    const staleLocation = {
      ...validLocation,
      timestamp: new Date(Date.now() - 3 * 60 * 1000).toISOString(),
    };
    const response = await POST(makeReq(staleLocation));
    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe("INVALID_LOCATION");
    expect(persistArrivalReading).not.toHaveBeenCalled();
  });

  it("rejects a reading older than the last persisted reading", async () => {
    vi.mocked(persistArrivalReading).mockRejectedValue(
      new Error(ARRIVAL_LOCATION_OUT_OF_ORDER),
    );
    const response = await POST(makeReq(validLocation));
    expect(response.status).toBe(409);
    expect((await response.json()).code).toBe("STALE_LOCATION_READING");
  });

  it("evaluates proximity and persists arrival state without returning raw coordinates", async () => {
    const response = await POST(makeReq(validLocation));
    const data = await response.json();
    expect(response.status).toBe(200);
    expect(data).toMatchObject({
      reservationId: "res_1",
      arrivalState: "ARRIVED",
      proximityLevel: "ARRIVAL_CANDIDATE",
      arrivalConfirmed: true,
    });
    expect(data).not.toHaveProperty("latitude");
    expect(data).not.toHaveProperty("longitude");
    expect(persistArrivalReading).toHaveBeenCalledWith(
      "res_1",
      new Date(validLocation.timestamp),
      "ARRIVAL_CANDIDATE",
      expect.any(Date),
      expect.any(Number),
      validLocation.accuracyMeters,
    );
  });

  it("does not persist when the restaurant location is missing", async () => {
    vi.mocked(authorizeReservationArrival).mockResolvedValue({
      ...authorized,
      restaurant: { id: "rst_1", latitude: null, longitude: null },
    });
    const response = await POST(makeReq(validLocation));
    expect(response.status).toBe(503);
    expect((await response.json()).code).toBe(
      "RESTAURANT_LOCATION_UNAVAILABLE",
    );
    expect(persistArrivalReading).not.toHaveBeenCalled();
  });
});
