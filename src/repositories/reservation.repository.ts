import { prisma } from "@/lib/prisma";

export type ReservationStatusValue =
  "CONFIRMED" | "CANCELLED" | "COMPLETED" | "NO_SHOW";

export interface ReservationCreateData {
  restaurantId: string;
  tableId: string | null;
  customerName: string;
  customerPhone: string;
  partySize: number;
  startAt: Date;
  endAt: Date;
  durationMinutes: number;
  note: string | null;
}

/** Serialize bookings per restaurant so concurrent requests cannot allocate the same table/time. */
export const createReservationWithAllocation = async (
  data: ReservationCreateData,
): Promise<{
  id: string;
  tableId: string | null;
  tableLabel: string | null;
  startAt: Date;
  endAt: Date;
  status: ReservationStatusValue;
}> =>
  prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`
        WITH lock_result AS MATERIALIZED (
          SELECT pg_advisory_xact_lock(hashtext(${data.restaurantId}))
        )
        SELECT 1::int AS acquired FROM lock_result
      `;

      const candidates = await tx.diningTable.findMany({
        where: {
          restaurantId: data.restaurantId,
          deletedAt: null,
          isActive: true,
          seats: { gte: data.partySize },
          ...(data.tableId ? { id: data.tableId } : {}),
        },
        orderBy: [
          { seats: "asc" },
          { section: "asc" },
          { sortOrder: "asc" },
          { label: "asc" },
        ],
      });

      if (data.tableId && candidates.length === 0) {
        throw new Error("RESERVATION_TABLE_UNAVAILABLE");
      }

      const busy = await tx.reservation.findMany({
        where: {
          restaurantId: data.restaurantId,
          status: "CONFIRMED",
          startAt: { lt: data.endAt },
          endAt: { gt: data.startAt },
          ...(data.tableId ? { tableId: data.tableId } : {}),
        },
        select: { tableId: true },
      });

      const busyIds = new Set(
        busy.map((r) => r.tableId).filter((id): id is string => id !== null),
      );

      const table = candidates.find((candidate) => !busyIds.has(candidate.id));

      if (!table) {
        throw new Error("RESERVATION_NO_TABLE_AVAILABLE");
      }

      const created = await tx.reservation.create({
        data: {
          restaurantId: data.restaurantId,
          tableId: table.id,
          customerName: data.customerName,
          customerPhone: data.customerPhone,
          partySize: data.partySize,
          startAt: data.startAt,
          endAt: data.endAt,
          durationMinutes: data.durationMinutes,
          note: data.note,
        },
      });

      return {
        id: created.id,
        tableId: created.tableId,
        tableLabel: table.label,
        startAt: created.startAt,
        endAt: created.endAt,
        status: created.status,
      };
    },
    { isolationLevel: "ReadCommitted" },
  );

export const findReservationsForRestaurant = (
  restaurantId: string,
  query: {
    from?: Date;
    to?: Date;
    status?: ReservationStatusValue;
  },
) =>
  prisma.reservation.findMany({
    where: {
      restaurantId,
      ...(query.from || query.to
        ? {
            startAt: {
              ...(query.from ? { gte: query.from } : {}),
              ...(query.to ? { lt: query.to } : {}),
            },
          }
        : {}),
      ...(query.status ? { status: query.status } : {}),
    },
    include: { table: { select: { id: true, label: true } } },
    orderBy: { startAt: "asc" },
    take: 250,
  });

export const updateReservationStatus = async (
  restaurantId: string,
  id: string,
  status: Exclude<ReservationStatusValue, "CONFIRMED">,
) => {
  const result = await prisma.reservation.updateMany({
    where: { id, restaurantId, status: "CONFIRMED" },
    data: {
      status,
      ...(status === "CANCELLED" ? { cancelledAt: new Date() } : {}),
    },
  });

  if (result.count === 0) {
    throw new Error("RESERVATION_NOT_FOUND_OR_NOT_ACTIVE");
  }
};

/**
 * Load the minimum reservation and restaurant data required
 * to authorize customer arrival monitoring.
 */
export const findReservationForArrival = (id: string) =>
  prisma.reservation.findUnique({
    where: { id },
    select: {
      id: true,
      restaurantId: true,
      customerPhone: true,
      startAt: true,
      endAt: true,
      status: true,
      restaurant: {
        select: {
          id: true,
          latitude: true,
          longitude: true,
        },
      },
    },
  });

export interface ReservationArrivalSnapshot {
  id: string;
  status: ReservationStatusValue;
  arrivalState: "NOT_ARRIVED" | "APPROACHING" | "NEAR_RESTAURANT" | "ARRIVED";
  consecutiveArrivalReadings: number;
  lastLocationTimestamp: Date | null;
  lastDistanceMeters: number | null;
  lastLocationAccuracyMeters: number | null;
  arrivedAt: Date | null;
}

/**
 * Read the latest persisted arrival state and GPS distance information.
 */
export const findReservationArrivalState = async (
  id: string,
): Promise<ReservationArrivalSnapshot | null> =>
  prisma.reservation.findUnique({
    where: { id },
    select: {
      id: true,
      status: true,
      arrivalState: true,
      consecutiveArrivalReadings: true,
      lastLocationTimestamp: true,
      lastDistanceMeters: true,
      lastLocationAccuracyMeters: true,
      arrivedAt: true,
    },
  });

interface UpdateReservationArrivalStateInput {
  id: string;
  expectedState: ReservationArrivalSnapshot["arrivalState"];
  expectedConsecutiveReadings: number;
  expectedLocationTimestamp: Date | null;
  arrivalState: ReservationArrivalSnapshot["arrivalState"];
  consecutiveArrivalReadings: number;
  locationTimestamp: Date;
  receivedAt: Date;
  arrivalConfirmed: boolean;
  distanceMeters: number | null;
  accuracyMeters: number | null;
}

/**
 * Compare-and-swap update.
 *
 * The update succeeds only if the reservation still has
 * the state and timestamp previously read by the service.
 */
export const updateReservationArrivalState = async (
  input: UpdateReservationArrivalStateInput,
): Promise<boolean> => {
  const result = await prisma.reservation.updateMany({
    where: {
      id: input.id,
      status: "CONFIRMED",
      arrivalState: input.expectedState,
      consecutiveArrivalReadings: input.expectedConsecutiveReadings,
      lastLocationTimestamp: input.expectedLocationTimestamp,
    },
    data: {
      arrivalState: input.arrivalState,
      consecutiveArrivalReadings: input.consecutiveArrivalReadings,
      lastLocationTimestamp: input.locationTimestamp,
      lastLocationReceivedAt: input.receivedAt,
      lastDistanceMeters: input.distanceMeters,
      lastLocationAccuracyMeters: input.accuracyMeters,
      ...(input.arrivalConfirmed ? { arrivedAt: input.receivedAt } : {}),
    },
  });

  return result.count === 1;
};
