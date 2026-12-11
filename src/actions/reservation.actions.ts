"use server";

import { withManagerValidation, withValidation } from "@/actions/helpers";
import {
  createReservationPreOrderSchema,
  createReservationSchema,
  listReservationsSchema,
  requestReservationOtpSchema,
  updateReservationStatusSchema,
} from "@/lib/validators/reservation";
import { requestGuestOtp, verifyGuestOtp } from "@/services/guest-otp.service";
import { createReservationSession, getReservationSession } from "@/lib/reservation-session";
import {
  changeManagerReservationStatus,
  createGuestReservation,
  createReservationPreOrder,
  listManagerReservations,
  resolveReservationRestaurant,
} from "@/services/reservation.service";

export const requestReservationOtpAction = withValidation(
  requestReservationOtpSchema,
  async (data) => {
    await resolveReservationRestaurant(data.username);
    await requestGuestOtp(data.phone);
  },
);

/** OTP is consumed before the booking is created; phone is not stored until verified. */
export const createGuestReservationAction = withValidation(
  createReservationSchema,
  async (data) => {
    await resolveReservationRestaurant(data.username);
    await verifyGuestOtp(data.phone, data.code);
    const reservation = await createGuestReservation(data);
    const restaurant = await resolveReservationRestaurant(data.username);
    await createReservationSession({
      reservationId: reservation.id,
      restaurantId: restaurant.id,
      phone: data.phone,
    });
    return reservation;
  },
);

export const listManagerReservationsAction = withManagerValidation(
  listReservationsSchema,
  (data, ctx) => listManagerReservations(ctx.restaurantId, data),
);

export const updateManagerReservationStatusAction = withManagerValidation(
  updateReservationStatusSchema,
  (data, ctx) => changeManagerReservationStatus(ctx.restaurantId, data),
);

export const createReservationPreOrderAction = withValidation(
  createReservationPreOrderSchema,
  async (data) => {
    const session = await getReservationSession();
    if (!session || session.reservationId !== data.reservationId || session.phone !== data.phone) {
      throw new Error("RESERVATION_SESSION_REQUIRED");
    }
    return createReservationPreOrder(data);
  },
);
