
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

vi.mock("@/services/arrival-prediction.service", () => ({
  predictCustomerArrivalFromLocation: vi.fn(),
}));

import { getReservationSession } from "@/lib/reservation-session";
import {
  ARRIVAL_MONITORING_WINDOW_CLOSED,
  ARRIVAL_RESERVATION_MISMATCH,
  ARRIVAL_RESERVATION_NOT_ACTIVE,
  ARRIVAL_SESSION_REQUIRED,
  authorizeReservationArrival,
} from "@/services/arrival-authorization.service";
import { predictCustomerArrivalFromLocation } from "@/services/arrival-prediction.service";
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
  restaurant: {
    id: "rst_1",
    latitude: 12.9716,
    longitude: 77.5946,
  },
};

const validLocation = {
  latitude: 12.9352,
  longitude: 77.6245,
  accuracyMeters: 8,
  timestamp: new Date().toISOString(),
};

const prediction = {
  roadDistanceMeters: 8976,
  roadDistanceKm: 8.976,
  trafficLevel: "medium" as const,
  trafficDelaySeconds: 548,
  routingEtaMinutes: 34.42,
  predictedTravelTimeMinutes: 34.42,
  estimatedArrivalAt: new Date(
    Date.now() + 35 * 60 * 1000,
  ).toISOString(),
};

const makeReq = (body: unknown): Request =>
  new Request(
    "http://localhost/api/reservations/arrival/prediction",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    },
  );

const setupAuthorized = () => {
  vi.mocked(getReservationSession).mockResolvedValue(session);
  vi.mocked(authorizeReservationArrival).mockResolvedValue(authorized);
  vi.mocked(predictCustomerArrivalFromLocation).mockResolvedValue(
    prediction,
  );
};

describe("POST /api/reservations/arrival/prediction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupAuthorized();
  });

  it("returns a customer arrival prediction successfully", async () => {
    const response = await POST(makeReq(validLocation));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data).toMatchObject({
      reservationId: "res_1",
      ...prediction,
    });

    expect(data).toMatchObject({
      accuracyMeters: validLocation.accuracyMeters,
      confidence: "NORMAL",
    });
    expect(data).toHaveProperty("predictedAt");

    expect(predictCustomerArrivalFromLocation).toHaveBeenCalledWith(
      {
        latitude: validLocation.latitude,
        longitude: validLocation.longitude,
      },
      {
        latitude: authorized.restaurant.latitude,
        longitude: authorized.restaurant.longitude,
      },
      expect.any(Date),
    );

    expect(data).not.toHaveProperty("latitude");
    expect(data).not.toHaveProperty("longitude");
  });

  it("accepts lower-accuracy GPS for prediction without treating it as normal confidence", async () => {
    const approximateLocation = {
      ...validLocation,
      accuracyMeters: 450,
    };

    const response = await POST(makeReq(approximateLocation));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data).toMatchObject({
      reservationId: "res_1",
      accuracyMeters: 450,
      confidence: "LOW",
      ...prediction,
    });
    expect(predictCustomerArrivalFromLocation).toHaveBeenCalled();
  });

  it("rejects GPS accuracy above the prediction limit", async () => {
    const response = await POST(
      makeReq({
        ...validLocation,
        accuracyMeters: 1001,
      }),
    );

    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe("INVALID_LOCATION");
    expect(predictCustomerArrivalFromLocation).not.toHaveBeenCalled();
  });

  it("rejects invalid GPS coordinates and accuracy", async () => {
    const response = await POST(
      makeReq({
        ...validLocation,
        latitude: 91,
        accuracyMeters: 0,
      }),
    );

    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe("INVALID_LOCATION");
    expect(predictCustomerArrivalFromLocation).not.toHaveBeenCalled();
  });

  it("rejects stale GPS timestamps", async () => {
    const staleLocation = {
      ...validLocation,
      timestamp: new Date(
        Date.now() - 3 * 60 * 1000,
      ).toISOString(),
    };

    const response = await POST(makeReq(staleLocation));

    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe("INVALID_LOCATION");
    expect(predictCustomerArrivalFromLocation).not.toHaveBeenCalled();
  });

  it("rejects a missing reservation session", async () => {
    vi.mocked(getReservationSession).mockResolvedValue(null);
    vi.mocked(authorizeReservationArrival).mockRejectedValue(
      new Error(ARRIVAL_SESSION_REQUIRED),
    );

    const response = await POST(makeReq(validLocation));

    expect(response.status).toBe(401);
    expect((await response.json()).code).toBe(
      "ARRIVAL_SESSION_REQUIRED",
    );
    expect(predictCustomerArrivalFromLocation).not.toHaveBeenCalled();
  });

  it("rejects a reservation/session ownership mismatch", async () => {
    vi.mocked(authorizeReservationArrival).mockRejectedValue(
      new Error(ARRIVAL_RESERVATION_MISMATCH),
    );

    const response = await POST(makeReq(validLocation));

    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe(
      "RESERVATION_SESSION_MISMATCH",
    );
    expect(predictCustomerArrivalFromLocation).not.toHaveBeenCalled();
  });

  it("rejects inactive reservations", async () => {
    vi.mocked(authorizeReservationArrival).mockRejectedValue(
      new Error(ARRIVAL_RESERVATION_NOT_ACTIVE),
    );

    const response = await POST(makeReq(validLocation));

    expect(response.status).toBe(409);
    expect((await response.json()).code).toBe(
      "RESERVATION_NOT_ACTIVE",
    );
  });

  it("rejects reservations outside the monitoring window", async () => {
    vi.mocked(authorizeReservationArrival).mockRejectedValue(
      new Error(ARRIVAL_MONITORING_WINDOW_CLOSED),
    );

    const response = await POST(makeReq(validLocation));

    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe(
      "ARRIVAL_MONITORING_WINDOW_CLOSED",
    );
  });

  it("rejects requests when restaurant coordinates are missing", async () => {
    vi.mocked(authorizeReservationArrival).mockResolvedValue({
      ...authorized,
      restaurant: {
        id: "rst_1",
        latitude: null,
        longitude: null,
      },
    });

    const response = await POST(makeReq(validLocation));

    expect(response.status).toBe(503);
    expect((await response.json()).code).toBe(
      "RESTAURANT_LOCATION_UNAVAILABLE",
    );
    expect(predictCustomerArrivalFromLocation).not.toHaveBeenCalled();
  });

  it("returns 503 when arrival prediction service fails", async () => {
    vi.mocked(predictCustomerArrivalFromLocation).mockRejectedValue(
      new Error("TomTom service unavailable"),
    );

    const response = await POST(makeReq(validLocation));

    expect(response.status).toBe(503);
    expect((await response.json()).code).toBe(
      "ARRIVAL_PREDICTION_UNAVAILABLE",
    );
  });
});
