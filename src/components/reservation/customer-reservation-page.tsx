"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { MenuDTO } from "@/types/menu";

import {
  createGuestReservationAction,
  requestReservationOtpAction,
} from "@/actions/reservation.actions";
import { PhoneInput } from "@/components/phone-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useServerAction } from "@/hooks/use-server-action";
import { phoneSchema } from "@/lib/validators/shared";

type ReservationResult = {
  id: string;
  tableLabel: string | null;
  startAt: string;
  endAt: string;
  status: string;
};

type ArrivalPrediction = {
  reservationId: string;
  roadDistanceMeters: number;
  roadDistanceKm: number;
  trafficLevel: string;
  trafficDelaySeconds: number;
  routingEtaMinutes: number;
  predictedTravelTimeMinutes: number;
  estimatedArrivalAt: string;
  accuracyMeters: number;
  confidence: "NORMAL" | "LOW";
  predictedAt: string;
};

const TRACKING_INTERVAL_MS = 30_000;
const MAX_PREDICTION_GPS_ACCURACY_METERS = 1000;
const MAX_ARRIVAL_GPS_ACCURACY_METERS = 100;

function localDateValue() {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

async function getApiError(response: Response) {
  const result: unknown = await response.json().catch(() => null);

  if (
    typeof result === "object" &&
    result !== null &&
    "error" in result &&
    typeof result.error === "string"
  ) {
    return result.error;
  }

  return `Request failed (${response.status}).`;
}

export function CustomerReservationPage({
  username,
  restaurantName,
  menu,
}: {
  readonly username: string;
  readonly restaurantName: string;
  readonly menu: MenuDTO;
}) {
  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [partySize, setPartySize] = useState("2");
  const [date, setDate] = useState(localDateValue);
  const [time, setTime] = useState("19:00");
  const [note, setNote] = useState("");
  const [code, setCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [booking, setBooking] = useState<ReservationResult | null>(null);

  const [arrivalPrediction, setArrivalPrediction] =
    useState<ArrivalPrediction | null>(null);
  const [arrivalLoading, setArrivalLoading] = useState(false);
  const [isTracking, setIsTracking] = useState(false);

  const watchIdRef = useRef<number | null>(null);
  const lastSentAtRef = useRef(0);
  const isSendingRef = useRef(false);

  const phoneValid = phoneSchema.safeParse(phone).success;
  const codeValid = /^\d{6}$/.test(code);

  const sendOtp = useServerAction(requestReservationOtpAction, {
    onSuccess: () => {
      setOtpSent(true);
      toast.success("Verification code sent to your phone.");
    },
    onError: (message) => {
      toast.error(message);
    },
  });

  const createBooking = useServerAction(createGuestReservationAction, {
    onSuccess: (data) => {
      if (data) {
        setBooking(data as ReservationResult);
        toast.success("Your table reservation is confirmed.");
      }
    },
    onError: (message) => {
      toast.error(message);
    },
  });

  function requestCode() {
    if (!phoneValid) {
      toast.error("Enter a valid phone number.");
      return;
    }

    sendOtp.execute({ username, phone });
  }

  function confirmReservation() {
    if (!customerName.trim()) {
      toast.error("Enter your name.");
      return;
    }

    if (!phoneValid || !codeValid) {
      toast.error("Check your phone number and 6-digit code.");
      return;
    }

    const selectedDate = new Date(`${date}T${time}:00`);

    if (Number.isNaN(selectedDate.getTime())) {
      toast.error("Choose a valid reservation date and time.");
      return;
    }

    if (selectedDate.getTime() < Date.now() + 30 * 60 * 1000) {
      toast.error("Reservations must be at least 30 minutes in advance.");
      return;
    }

    if (selectedDate.getTime() > Date.now() + 90 * 24 * 60 * 60 * 1000) {
      toast.error("Reservations can only be made up to 90 days ahead.");
      return;
    }

    createBooking.execute({
      username,
      phone,
      code,
      customerName: customerName.trim(),
      partySize: Number(partySize),
      startAt: selectedDate.toISOString(),
      note: note.trim() || undefined,
    });
  }

  function stopTracking() {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }

    watchIdRef.current = null;
    isSendingRef.current = false;
    setIsTracking(false);
    setArrivalLoading(false);
  }

  async function predictFromPosition(position: GeolocationPosition) {
    const accuracyMeters = position.coords.accuracy;

    if (accuracyMeters > MAX_PREDICTION_GPS_ACCURACY_METERS) {
      toast.error(
        "GPS accuracy is too low for a reliable arrival prediction. Move to an open area and try again.",
      );
      return;
    }

    const locationPayload = {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      accuracyMeters,
      timestamp: new Date(position.timestamp).toISOString(),
    };

    // Calculate the route and arrival prediction first. This endpoint accepts
    // lower-confidence readings but never changes proximity or kitchen state.
    const predictionResponse = await fetch(
      "/api/reservations/arrival/prediction",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(locationPayload),
      },
    );

    if (!predictionResponse.ok) {
      throw new Error(await getApiError(predictionResponse));
    }

    const result: unknown = await predictionResponse.json();

    setArrivalPrediction(result as ArrivalPrediction);

    // Only high-accuracy GPS readings may update arrival/proximity state.
    if (accuracyMeters > MAX_ARRIVAL_GPS_ACCURACY_METERS) {
      toast.info(
        "Approximate arrival prediction updated. GPS accuracy is too low to update your restaurant proximity status.",
      );
      return;
    }

    const arrivalResponse = await fetch("/api/reservations/arrival", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(locationPayload),
    });

    if (!arrivalResponse.ok) {
      toast.error(
        `Arrival prediction updated, but proximity status was not updated: ${await getApiError(arrivalResponse)}`,
      );
    }
  }

  function handleGpsError(error: GeolocationPositionError) {
    stopTracking();

    if (error.code === 1) {
      toast.error("Please allow location access in your browser.");
    } else if (error.code === 2) {
      toast.error("Your current location is unavailable.");
    } else if (error.code === 3) {
      toast.error("GPS request timed out. Please try again.");
    } else {
      toast.error("Unable to obtain your location.");
    }
  }

  function startTracking() {
    if (!navigator.geolocation) {
      toast.error("GPS is not supported by this browser.");
      return;
    }

    if (!window.isSecureContext) {
      toast.error("GPS tracking requires HTTPS or localhost.");
      return;
    }

    if (watchIdRef.current !== null) {
      return;
    }

    lastSentAtRef.current = 0;
    isSendingRef.current = false;
    setIsTracking(true);
    setArrivalLoading(true);

    const watchId = navigator.geolocation.watchPosition(
      async (position) => {
        const now = Date.now();

        if (isSendingRef.current) {
          return;
        }

        if (now - lastSentAtRef.current < TRACKING_INTERVAL_MS) {
          return;
        }

        isSendingRef.current = true;
        lastSentAtRef.current = now;
        setArrivalLoading(true);

        try {
          await predictFromPosition(position);
        } catch (error) {
          toast.error(
            error instanceof Error
              ? error.message
              : "Unable to update your arrival prediction.",
          );
        } finally {
          isSendingRef.current = false;
          setArrivalLoading(false);
        }
      },
      handleGpsError,
      {
        enableHighAccuracy: true,
        timeout: 20000,
        maximumAge: 5000,
      },
    );

    watchIdRef.current = watchId;
    toast.success("Live GPS tracking started.");
  }

  function toggleTracking() {
    if (isTracking) {
      stopTracking();
      toast.info("GPS tracking stopped.");
      return;
    }

    startTracking();
  }

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  if (booking) {
    return (
      <main className="flex min-h-svh items-center justify-center p-5">
        <section className="w-full max-w-md rounded-2xl border bg-card p-6 shadow-sm">
          <div className="mb-4 flex size-14 items-center justify-center rounded-full bg-emerald-100 text-2xl text-emerald-800">
            ✓
          </div>

          <h1 className="text-2xl font-bold">Reservation confirmed!</h1>

          <p className="text-muted-foreground mt-2 text-sm">
            Your table has been reserved at {restaurantName}.
          </p>

          <div className="mt-6 space-y-3 rounded-xl bg-muted p-4 text-sm">
            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">Booking ID</span>
              <span className="font-medium">{booking.id}</span>
            </div>

            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">Name</span>
              <span className="font-medium">{customerName}</span>
            </div>

            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">Guests</span>
              <span className="font-medium">{partySize}</span>
            </div>

            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">Date and time</span>
              <span className="font-medium">
                {new Date(booking.startAt).toLocaleString()}
              </span>
            </div>

            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">Allocated table</span>
              <span className="font-semibold">
                {booking.tableLabel ?? "Assigned by restaurant"}
              </span>
            </div>

            <div className="flex justify-between gap-3">
              <span className="text-muted-foreground">Status</span>
              <span className="font-semibold text-emerald-700">
                {booking.status}
              </span>
            </div>
          </div>

          <div className="mt-6 space-y-4">
            <div>
              <h2 className="text-lg font-semibold">Track Your Arrival</h2>
              <p className="text-muted-foreground mt-1 text-sm">
                Start GPS tracking to keep your road distance, traffic
                conditions and estimated arrival time updated.
              </p>
            </div>

            <Button
              type="button"
              className="w-full"
              onClick={toggleTracking}
              disabled={arrivalLoading && !isTracking}
            >
              {isTracking ? "Stop GPS Tracking" : "Start Live GPS Tracking"}
            </Button>

            {isTracking && (
              <div className="flex items-center gap-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
                <span className="size-2 animate-pulse rounded-full bg-emerald-600" />
                Live location tracking is active.
              </div>
            )}

            {arrivalLoading && (
              <p className="text-muted-foreground text-center text-xs">
                Updating your arrival prediction...
              </p>
            )}

            {arrivalPrediction && (
              <div className="space-y-3 rounded-xl border bg-background p-4">
                <h3 className="font-semibold">Your Arrival Prediction</h3>

                <div className="flex justify-between gap-3 text-sm">
                  <span className="text-muted-foreground">GPS accuracy</span>
                  <span className="font-medium">
                    {Math.round(arrivalPrediction.accuracyMeters)} m
                  </span>
                </div>

                {arrivalPrediction.confidence === "LOW" && (
                  <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
                    Approximate prediction: GPS accuracy is low. Your
                    restaurant proximity status has not been updated.
                  </p>
                )}

                <div className="flex justify-between gap-3 text-sm">
                  <span className="text-muted-foreground">Road distance</span>
                  <span className="font-medium">
                    {arrivalPrediction.roadDistanceKm.toFixed(2)} km
                  </span>
                </div>

                <div className="flex justify-between gap-3 text-sm">
                  <span className="text-muted-foreground">
                    Estimated travel time
                  </span>
                  <span className="font-medium">
                    {arrivalPrediction.predictedTravelTimeMinutes.toFixed(1)}{" "}
                    min
                  </span>
                </div>

                <div className="flex justify-between gap-3 text-sm">
                  <span className="text-muted-foreground">Traffic level</span>
                  <span className="font-medium capitalize">
                    {arrivalPrediction.trafficLevel}
                  </span>
                </div>

                <div className="flex justify-between gap-3 text-sm">
                  <span className="text-muted-foreground">
                    Estimated arrival
                  </span>
                  <span className="font-medium">
                    {new Date(
                      arrivalPrediction.estimatedArrivalAt,
                    ).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>

                <div className="border-t pt-3">
                  <p className="text-muted-foreground text-xs">
                    Last prediction update:{" "}
                    {new Date(arrivalPrediction.predictedAt).toLocaleTimeString(
                      [],
                      {
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                      },
                    )}
                  </p>
                </div>

                <p className="text-muted-foreground text-xs">
                  Predictions use your GPS location, TomTom route information
                  and the DineSync arrival prediction model.
                </p>
              </div>
            )}

            <p className="text-muted-foreground text-center text-xs">
              Your location is accessed only while live tracking is active. You
              can stop tracking at any time.
            </p>
          </div>
        </section>
      </main>
    );
  }

  const busy = sendOtp.isPending || createBooking.isPending;

  return (
    <main className="min-h-svh bg-muted/30 px-4 py-8">
      <section className="mx-auto w-full max-w-lg rounded-2xl border bg-background p-5 shadow-sm sm:p-7">
        <div className="mb-7">
          <p className="text-primary text-sm font-semibold">DineSync</p>

          <h1 className="mt-2 text-2xl font-bold">Reserve your table</h1>

          <p className="text-muted-foreground mt-1 text-sm">
            Make your reservation at {restaurantName}.
          </p>
        </div>

        <div className="space-y-5">
          <div className="space-y-2">
            <label htmlFor="customer-name" className="text-sm font-medium">
              Your name
            </label>

            <Input
              id="customer-name"
              value={customerName}
              onChange={(event) => setCustomerName(event.target.value)}
              placeholder="Enter your full name"
              autoComplete="name"
              maxLength={100}
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Phone number</label>

            <PhoneInput
              onChange={setPhone}
              defaultCountry="IN"
              disabled={otpSent || busy}
            />
          </div>

          {!otpSent ? (
            <Button
              type="button"
              className="w-full"
              disabled={!phoneValid || sendOtp.isPending}
              onClick={requestCode}
            >
              {sendOtp.isPending ? "Sending code..." : "Send verification code"}
            </Button>
          ) : (
            <div className="space-y-3 rounded-xl border p-4">
              <p className="text-sm font-medium">Verify your phone</p>

              <p className="text-muted-foreground text-xs">
                Enter the 6-digit code sent to your phone.
              </p>

              <Input
                value={code}
                onChange={(event) =>
                  setCode(event.target.value.replace(/\D/g, "").slice(0, 6))
                }
                placeholder="000000"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                className="h-12 text-center text-lg tracking-[0.4em]"
              />

              <button
                type="button"
                className="text-primary text-sm underline"
                onClick={() => {
                  setOtpSent(false);
                  setCode("");
                }}
              >
                Change phone number
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <label htmlFor="party-size" className="text-sm font-medium">
                Number of guests
              </label>

              <Input
                id="party-size"
                type="number"
                min={1}
                max={30}
                value={partySize}
                onChange={(event) => setPartySize(event.target.value)}
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="reservation-date" className="text-sm font-medium">
                Date
              </label>

              <Input
                id="reservation-date"
                type="date"
                min={localDateValue()}
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="reservation-time" className="text-sm font-medium">
              Reservation time
            </label>

            <Input
              id="reservation-time"
              type="time"
              value={time}
              onChange={(event) => setTime(event.target.value)}
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="reservation-note" className="text-sm font-medium">
              Special requests (optional)
            </label>

            <Input
              id="reservation-note"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Any special requests?"
              maxLength={300}
            />
          </div>

          <Button
            type="button"
            className="h-12 w-full text-base"
            disabled={!otpSent || !codeValid || busy}
            onClick={confirmReservation}
          >
            {createBooking.isPending
              ? "Confirming reservation..."
              : "Verify & confirm reservation"}
          </Button>

          <p className="text-muted-foreground text-center text-xs">
            Your table is allocated automatically after your reservation is
            confirmed.
          </p>
        </div>
      </section>
    </main>
  );
}
