
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required for reservation integration tests.");
}

const database = new URL(databaseUrl);

if (
  database.hostname !== "localhost" ||
  database.pathname !== "/dinesync_test"
) {
  throw new Error(
    "Safety check failed: integration tests may only use localhost/dinesync_test.",
  );
}

import { prisma } from "@/lib/prisma";
import {
  createReservationWithAllocation,
  updateReservationStatus,
} from "./reservation.repository";

let ownerId: string;
let restaurantId: string;
let tableId: string;

const bookingWindow = (offsetMinutes = 60) => {
  const startAt = new Date(Date.now() + offsetMinutes * 60_000);

  return {
    startAt,
    endAt: new Date(startAt.getTime() + 90 * 60_000),
  };
};

const createBooking = (offsetMinutes = 60) => {
  const { startAt, endAt } = bookingWindow(offsetMinutes);

  return createReservationWithAllocation({
    restaurantId,
    tableId: null,
    customerName: "Integration Test Guest",
    customerPhone: "+910000000001",
    partySize: 2,
    startAt,
    endAt,
    durationMinutes: 90,
    note: null,
  });
};

describe("reservation repository — PostgreSQL integration", () => {
  beforeAll(async () => {
    const owner = await prisma.user.create({
      data: {
        phone: `+91${Date.now().toString().slice(-10)}`,
        name: "DineSync Integration Test Owner",
      },
    });

    ownerId = owner.id;

    const restaurant = await prisma.restaurant.create({
      data: {
        name: "DineSync Integration Test Restaurant",
        slug: `integration-${Date.now()}`,
        ownerId,
        reservationDurationMinutes: 90,
      },
    });

    restaurantId = restaurant.id;

    const table = await prisma.diningTable.create({
      data: {
        restaurantId,
        label: "Integration Table 1",
        seats: 4,
      },
    });

    tableId = table.id;
  });

  beforeEach(async () => {
    await prisma.reservation.deleteMany({ where: { restaurantId } });
  });

  afterAll(async () => {
    if (restaurantId) {
      await prisma.reservation.deleteMany({ where: { restaurantId } });
      await prisma.diningTable.deleteMany({ where: { restaurantId } });
      await prisma.restaurant.deleteMany({ where: { id: restaurantId } });
    }

    if (ownerId) {
      await prisma.user.deleteMany({ where: { id: ownerId } });
    }

    await prisma.$disconnect();
  });

  it("allocates an available table automatically", async () => {
    const result = await createBooking();

    expect(result.tableId).toBe(tableId);
    expect(result.status).toBe("CONFIRMED");

    const saved = await prisma.reservation.findUnique({
      where: { id: result.id },
    });

    expect(saved).not.toBeNull();
    expect(saved?.restaurantId).toBe(restaurantId);
  });

  it("prevents overlapping bookings on the same table", async () => {
    await createBooking(120);

    await expect(createBooking(150)).rejects.toThrow(
      "RESERVATION_NO_TABLE_AVAILABLE",
    );
  });

  it("allows bookings when their time windows do not overlap", async () => {
    const first = await createBooking(120);
    const second = await createBooking(240);

    expect(first.tableId).toBe(tableId);
    expect(second.tableId).toBe(tableId);
    expect(second.id).not.toBe(first.id);
  });

  it("serializes concurrent bookings and prevents double allocation", async () => {
    const results = await Promise.allSettled([
      createBooking(360),
      createBooking(360),
    ]);

    const successful = results.filter(
      (result) => result.status === "fulfilled",
    );
    const rejected = results.filter(
      (result) => result.status === "rejected",
    );

    expect(successful).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const reservations = await prisma.reservation.findMany({
      where: {
        restaurantId,
        startAt: { gte: new Date(Date.now() + 350 * 60_000) },
      },
    });

    expect(reservations).toHaveLength(1);
  });

  it("makes a table available again after cancellation", async () => {
    const first = await createBooking(480);

    await updateReservationStatus(
      restaurantId,
      first.id,
      "CANCELLED",
    );

    const second = await createBooking(480);

    expect(second.tableId).toBe(tableId);
    expect(second.id).not.toBe(first.id);
  });
});
