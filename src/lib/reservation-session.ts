import { cookies } from "next/headers";
import { jwtVerify, SignJWT, type JWTPayload } from "jose";

const COOKIE_NAME = "dinesync_reservation";
const MAX_AGE_SECONDS = 48 * 60 * 60;

const getSecret = (): Uint8Array => {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set.");
  return new TextEncoder().encode(secret);
};

export interface ReservationSession {
  readonly reservationId: string;
  readonly restaurantId: string;
  readonly phone: string;
}

export const createReservationSession = async (payload: ReservationSession): Promise<void> => {
  const token = await new SignJWT({
  reservationId: payload.reservationId,
  restaurantId: payload.restaurantId,
  phone: payload.phone,
})
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE_SECONDS}s`)
    .sign(getSecret());
  const store = await cookies();
  store.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
};

export const getReservationSession = async (): Promise<ReservationSession | null> => {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getSecret());
    if (
      typeof payload.reservationId === "string" &&
      typeof payload.restaurantId === "string" &&
      typeof payload.phone === "string"
    ) {
      return {
        reservationId: payload.reservationId,
        restaurantId: payload.restaurantId,
        phone: payload.phone,
      };
    }
  } catch {
    return null;
  }
  return null;
};

export const destroyReservationSession = async (): Promise<void> => {
  const store = await cookies();
  store.delete(COOKIE_NAME);
};
