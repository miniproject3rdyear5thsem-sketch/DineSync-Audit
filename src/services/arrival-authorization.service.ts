
import type { ReservationSession } from "@/lib/reservation-session";
import { findReservationForArrival } from "@/repositories/reservation.repository";

export const ARRIVAL_SESSION_REQUIRED =
  "ARRIVAL_SESSION_REQUIRED";

export const ARRIVAL_RESERVATION_NOT_FOUND =
  "ARRIVAL_RESERVATION_NOT_FOUND";

export const ARRIVAL_RESERVATION_MISMATCH =
  "ARRIVAL_RESERVATION_MISMATCH";

export const ARRIVAL_RESERVATION_NOT_ACTIVE =
  "ARRIVAL_RESERVATION_NOT_ACTIVE";

export const ARRIVAL_MONITORING_WINDOW_CLOSED =
  "ARRIVAL_MONITORING_WINDOW_CLOSED";

export const ARRIVAL_MONITORING_WINDOW_MINUTES = 60;

const ARRIVAL_MONITORING_WINDOW_MS =
  ARRIVAL_MONITORING_WINDOW_MINUTES * 60 * 1000;

export const authorizeReservationArrival = async (
  session: ReservationSession | null,
  now: Date = new Date(),
) => {
  if (!session) {
    throw new Error(ARRIVAL_SESSION_REQUIRED);
  }

  if (
    !session.reservationId ||
    !session.restaurantId ||
    !session.phone
  ) {
    throw new Error(ARRIVAL_SESSION_REQUIRED);
  }

  const reservation = await findReservationForArrival(
    session.reservationId,
  );

  if (!reservation) {
    throw new Error(ARRIVAL_RESERVATION_NOT_FOUND);
  }

  if (
    reservation.restaurantId !== session.restaurantId ||
    reservation.customerPhone !== session.phone
  ) {
    throw new Error(ARRIVAL_RESERVATION_MISMATCH);
  }

  if (reservation.status !== "CONFIRMED") {
    throw new Error(ARRIVAL_RESERVATION_NOT_ACTIVE);
  }

  const monitoringStartsAt =
    reservation.startAt.getTime() -
    ARRIVAL_MONITORING_WINDOW_MS;

  const monitoringEndsAt = reservation.endAt.getTime();

  const currentTime = now.getTime();

  if (
    !Number.isFinite(currentTime) ||
    currentTime < monitoringStartsAt ||
    currentTime > monitoringEndsAt
  ) {
    throw new Error(ARRIVAL_MONITORING_WINDOW_CLOSED);
  }

  return {
    reservationId: reservation.id,
    restaurantId: reservation.restaurantId,
    customerPhone: reservation.customerPhone,
    startAt: reservation.startAt,
    endAt: reservation.endAt,
    status: reservation.status,
    restaurant: reservation.restaurant,
  };
};
