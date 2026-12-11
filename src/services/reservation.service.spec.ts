import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/repositories/restaurant.repository", () => ({
  findRestaurantByUsername: vi.fn(),
}));
vi.mock("@/repositories/order.repository", () => ({
  createOrder: vi.fn(),
  findOrderByIdempotencyKey: vi.fn(),
  findReservationForPreOrder: vi.fn(),
  maxOrderNumber: vi.fn(),
}));
vi.mock("@/services/order.service", () => ({ mapOrder: vi.fn((value) => value) }));
vi.mock("@/services/menu-item.service", () => ({ getMenu: vi.fn() }));
vi.mock("@/repositories/reservation.repository", () => ({
  createReservationWithAllocation: vi.fn(),
  findReservationsForRestaurant: vi.fn(),
  updateReservationStatus: vi.fn(),
}));

import { findRestaurantByUsername } from "@/repositories/restaurant.repository";
import { createReservationWithAllocation } from "@/repositories/reservation.repository";
import {
  createGuestReservation,
  RESERVATION_RESTAURANT_NOT_FOUND,
  RESERVATION_TIME_INVALID,
} from "./reservation.service";

const restaurant = {
  id: "restaurant-1",
  isActive: true,
  deletedAt: null,
  reservationDurationMinutes: 90,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(findRestaurantByUsername).mockResolvedValue(restaurant as never);
  vi.mocked(createReservationWithAllocation).mockResolvedValue({
    id: "reservation-1",
    tableId: "table-1",
    tableLabel: "T1",
    startAt: new Date("2026-12-10T10:00:00.000Z"),
    endAt: new Date("2026-12-10T11:30:00.000Z"),
    status: "CONFIRMED",
  });
});

describe("createGuestReservation", () => {
  it("creates a booking using the restaurant's configured duration", async () => {
    const startAt = new Date(Date.now() + 60 * 60_000).toISOString();
    await createGuestReservation({
      username: "demo",
      phone: "+919876543210",
      code: "123456",
      customerName: "Guest",
      partySize: 4,
      startAt,
      tableId: "table-1",
    });

    expect(createReservationWithAllocation).toHaveBeenCalledWith(
      expect.objectContaining({
        restaurantId: "restaurant-1",
        tableId: "table-1",
        customerPhone: "+919876543210",
        partySize: 4,
        durationMinutes: 90,
      }),
    );
  });

  it("rejects a booking when the restaurant is unavailable", async () => {
    vi.mocked(findRestaurantByUsername).mockResolvedValue(null);
    await expect(createGuestReservation({
      username: "missing",
      phone: "+919876543210",
      code: "123456",
      customerName: "Guest",
      partySize: 2,
      startAt: new Date(Date.now() + 60 * 60_000).toISOString(),
    })).rejects.toThrow(RESERVATION_RESTAURANT_NOT_FOUND);
  });

  it("rejects bookings less than 30 minutes in advance", async () => {
    await expect(createGuestReservation({
      username: "demo",
      phone: "+919876543210",
      code: "123456",
      customerName: "Guest",
      partySize: 2,
      startAt: new Date(Date.now() + 5 * 60_000).toISOString(),
    })).rejects.toThrow(RESERVATION_TIME_INVALID);
    expect(createReservationWithAllocation).not.toHaveBeenCalled();
  });
});
