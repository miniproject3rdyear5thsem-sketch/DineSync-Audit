
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/repositories/reservation.repository", () => ({
  findReservationForArrival: vi.fn(),
}));

import { findReservationForArrival } from "@/repositories/reservation.repository";
import {
  authorizeReservationArrival,
  ARRIVAL_SESSION_REQUIRED,
  ARRIVAL_RESERVATION_NOT_FOUND,
  ARRIVAL_RESERVATION_MISMATCH,
  ARRIVAL_RESERVATION_NOT_ACTIVE,
  ARRIVAL_MONITORING_WINDOW_CLOSED,
} from "./arrival-authorization.service";

const startAt = new Date("2026-12-10T10:00:00.000Z");
const endAt = new Date("2026-12-10T11:30:00.000Z");

const session = {
  reservationId: "reservation-1",
  restaurantId: "restaurant-1",
  phone: "+919876543210",
};

const reservation = {
  id: "reservation-1",
  restaurantId: "restaurant-1",
  customerPhone: "+919876543210",
  startAt,
  endAt,
  status: "CONFIRMED",
  restaurant: {
    id: "restaurant-1",
    latitude: 12.9716,
    longitude: 77.5946,
  },
};

beforeEach(() => {
  vi.clearAllMocks();

  vi.mocked(findReservationForArrival).mockResolvedValue(
    reservation as never,
  );
});

describe("authorizeReservationArrival", () => {
  it("authorizes a valid reservation inside the monitoring window", async () => {
    const result = await authorizeReservationArrival(
      session,
      new Date("2026-12-10T09:30:00.000Z"),
    );

    expect(result.reservationId).toBe("reservation-1");
    expect(result.restaurant.latitude).toBe(12.9716);
  });

  it("rejects a missing session", async () => {
    await expect(
      authorizeReservationArrival(null),
    ).rejects.toThrow(ARRIVAL_SESSION_REQUIRED);

    expect(findReservationForArrival).not.toHaveBeenCalled();
  });

  it("rejects a missing reservation", async () => {
    vi.mocked(findReservationForArrival).mockResolvedValue(null);

    await expect(
      authorizeReservationArrival(session),
    ).rejects.toThrow(ARRIVAL_RESERVATION_NOT_FOUND);
  });

  it("rejects a restaurant or phone mismatch", async () => {
    await expect(
      authorizeReservationArrival(
        { ...session, phone: "+919999999999" },
        new Date("2026-12-10T09:30:00.000Z"),
      ),
    ).rejects.toThrow(ARRIVAL_RESERVATION_MISMATCH);
  });

  it("rejects a cancelled reservation", async () => {
    vi.mocked(findReservationForArrival).mockResolvedValue({
      ...reservation,
      status: "CANCELLED",
    } as never);

    await expect(
      authorizeReservationArrival(
        session,
        new Date("2026-12-10T09:30:00.000Z"),
      ),
    ).rejects.toThrow(ARRIVAL_RESERVATION_NOT_ACTIVE);
  });

  it("rejects requests before the monitoring window", async () => {
    await expect(
      authorizeReservationArrival(
        session,
        new Date("2026-12-10T08:59:59.999Z"),
      ),
    ).rejects.toThrow(ARRIVAL_MONITORING_WINDOW_CLOSED);
  });

  it("rejects requests after reservation end", async () => {
    await expect(
      authorizeReservationArrival(
        session,
        new Date("2026-12-10T11:30:00.001Z"),
      ),
    ).rejects.toThrow(ARRIVAL_MONITORING_WINDOW_CLOSED);
  });

  it("allows requests exactly at both monitoring boundaries", async () => {
    await expect(
      authorizeReservationArrival(
        session,
        new Date("2026-12-10T09:00:00.000Z"),
      ),
    ).resolves.toBeDefined();

    await expect(
      authorizeReservationArrival(
        session,
        endAt,
      ),
    ).resolves.toBeDefined();
  });
});
