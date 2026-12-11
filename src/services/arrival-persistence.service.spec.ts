import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  findReservationArrivalState,
  updateReservationArrivalState,
} from "@/repositories/reservation.repository";

import {
  ARRIVAL_LOCATION_OUT_OF_ORDER,
  ARRIVAL_LOCATION_TIMESTAMP_INVALID,
  ARRIVAL_RESERVATION_NOT_ACTIVE,
  ARRIVAL_RESERVATION_NOT_FOUND,
  ARRIVAL_UPDATE_CONFLICT,
  persistArrivalReading,
} from "@/services/arrival-persistence.service";

vi.mock("@/repositories/reservation.repository", () => ({
  findReservationArrivalState: vi.fn(),
  updateReservationArrivalState: vi.fn(),
}));

const mockedFind = vi.mocked(findReservationArrivalState);
const mockedUpdate = vi.mocked(updateReservationArrivalState);

const reservation = {
  id: "reservation-1",
  status: "CONFIRMED" as const,
  arrivalState: "NOT_ARRIVED" as const,
  consecutiveArrivalReadings: 0,
  lastLocationTimestamp: null,
  lastDistanceMeters: null,
  lastLocationAccuracyMeters: null,
  arrivedAt: null,
};

const timestamp = (seconds: number) =>
  new Date(`2026-12-10T10:00:${String(seconds).padStart(2, "0")}.000Z`);

describe("persistArrivalReading", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedFind.mockResolvedValue(reservation);
    mockedUpdate.mockResolvedValue(true);
  });

  it("rejects an invalid location timestamp", async () => {
    await expect(
      persistArrivalReading("reservation-1", new Date("invalid"), "OUTSIDE"),
    ).rejects.toThrow(ARRIVAL_LOCATION_TIMESTAMP_INVALID);

    expect(mockedFind).not.toHaveBeenCalled();
  });

  it("rejects an invalid server receive timestamp", async () => {
    await expect(
      persistArrivalReading(
        "reservation-1",
        timestamp(1),
        "OUTSIDE",
        new Date("invalid"),
      ),
    ).rejects.toThrow(ARRIVAL_LOCATION_TIMESTAMP_INVALID);
  });

  it("rejects a missing reservation", async () => {
    mockedFind.mockResolvedValue(null);

    await expect(
      persistArrivalReading("reservation-1", timestamp(1), "OUTSIDE"),
    ).rejects.toThrow(ARRIVAL_RESERVATION_NOT_FOUND);
  });

  it("rejects a reservation that is not confirmed", async () => {
    mockedFind.mockResolvedValue({
      ...reservation,
      status: "CANCELLED" as const,
    });

    await expect(
      persistArrivalReading("reservation-1", timestamp(1), "OUTSIDE"),
    ).rejects.toThrow(ARRIVAL_RESERVATION_NOT_ACTIVE);
  });

  it("rejects duplicate or out-of-order readings", async () => {
    mockedFind.mockResolvedValue({
      ...reservation,
      lastLocationTimestamp: timestamp(5),
    });

    await expect(
      persistArrivalReading("reservation-1", timestamp(5), "OUTSIDE"),
    ).rejects.toThrow(ARRIVAL_LOCATION_OUT_OF_ORDER);

    expect(mockedUpdate).not.toHaveBeenCalled();
  });

  it("persists a successful first location reading", async () => {
    const receivedAt = timestamp(10);

    const result = await persistArrivalReading(
      "reservation-1",
      timestamp(1),
      "APPROACHING",
      receivedAt,
    );

    expect(mockedUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "reservation-1",
        expectedState: "NOT_ARRIVED",
        arrivalState: "APPROACHING",
        consecutiveArrivalReadings: 0,
        locationTimestamp: timestamp(1),
        receivedAt,
        arrivalConfirmed: false,
      }),
    );

    expect(result).toMatchObject({
      reservationId: "reservation-1",
      previousState: "NOT_ARRIVED",
      currentState: "APPROACHING",
      arrivalConfirmed: false,
      processed: true,
    });
  });

  it("confirms arrival after two consecutive candidate readings", async () => {
    mockedFind
      .mockResolvedValueOnce({
        ...reservation,
        arrivalState: "NEAR_RESTAURANT",
        consecutiveArrivalReadings: 0,
      })
      .mockResolvedValueOnce({
        ...reservation,
        arrivalState: "NEAR_RESTAURANT",
        consecutiveArrivalReadings: 1,
        lastLocationTimestamp: timestamp(1),
      });

    const first = await persistArrivalReading(
      "reservation-1",
      timestamp(1),
      "ARRIVAL_CANDIDATE",
      timestamp(10),
    );

    const second = await persistArrivalReading(
      "reservation-1",
      timestamp(2),
      "ARRIVAL_CANDIDATE",
      timestamp(11),
    );

    expect(first.currentState).toBe("NEAR_RESTAURANT");
    expect(first.arrivalConfirmed).toBe(false);

    expect(second).toMatchObject({
      previousState: "NEAR_RESTAURANT",
      currentState: "ARRIVED",
      consecutiveArrivalReadings: 0,
      arrivalConfirmed: true,
      arrivedAt: timestamp(11),
    });

    expect(mockedUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({
        arrivalState: "ARRIVED",
        consecutiveArrivalReadings: 0,
        arrivalConfirmed: true,
        receivedAt: timestamp(11),
      }),
    );
  });

  it("retries after a concurrent update conflict", async () => {
    mockedFind.mockResolvedValueOnce(reservation).mockResolvedValueOnce({
      ...reservation,
      arrivalState: "APPROACHING",
    });

    mockedUpdate.mockResolvedValueOnce(false).mockResolvedValueOnce(true);

    const result = await persistArrivalReading(
      "reservation-1",
      timestamp(1),
      "NEAR_RESTAURANT",
    );

    expect(mockedFind).toHaveBeenCalledTimes(2);
    expect(mockedUpdate).toHaveBeenCalledTimes(2);
    expect(result.currentState).toBe("NEAR_RESTAURANT");
  });

  it("throws when all concurrency retries fail", async () => {
    mockedUpdate.mockResolvedValue(false);

    await expect(
      persistArrivalReading("reservation-1", timestamp(1), "APPROACHING"),
    ).rejects.toThrow(ARRIVAL_UPDATE_CONFLICT);

    expect(mockedFind).toHaveBeenCalledTimes(5);
    expect(mockedUpdate).toHaveBeenCalledTimes(5);
  });

  it("does not confirm arrival again after already ARRIVED", async () => {
    mockedFind.mockResolvedValue({
      ...reservation,
      arrivalState: "ARRIVED",
      arrivedAt: timestamp(5),
      consecutiveArrivalReadings: 2,
      lastLocationTimestamp: timestamp(1),
    });

    const result = await persistArrivalReading(
      "reservation-1",
      timestamp(2),
      "ARRIVAL_CANDIDATE",
      timestamp(12),
    );

    expect(result.currentState).toBe("ARRIVED");
    expect(result.arrivalConfirmed).toBe(false);
    expect(result.arrivedAt).toEqual(timestamp(5));
  });
});
