-- DineSync Module 1B: reservations and per-restaurant default seating duration.
CREATE TYPE "ReservationStatus" AS ENUM ('CONFIRMED', 'CANCELLED', 'COMPLETED', 'NO_SHOW');

ALTER TABLE "Restaurant"
ADD COLUMN "reservationDurationMinutes" INTEGER NOT NULL DEFAULT 90;

CREATE TABLE "Reservation" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "tableId" TEXT,
    "customerName" TEXT NOT NULL,
    "customerPhone" TEXT NOT NULL,
    "partySize" INTEGER NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "durationMinutes" INTEGER NOT NULL,
    "status" "ReservationStatus" NOT NULL DEFAULT 'CONFIRMED',
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "cancelledAt" TIMESTAMP(3),

    CONSTRAINT "Reservation_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Reservation_restaurantId_startAt_endAt_idx" ON "Reservation"("restaurantId", "startAt", "endAt");
CREATE INDEX "Reservation_tableId_startAt_endAt_idx" ON "Reservation"("tableId", "startAt", "endAt");
CREATE INDEX "Reservation_restaurantId_customerPhone_startAt_idx" ON "Reservation"("restaurantId", "customerPhone", "startAt");

ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_restaurantId_fkey"
FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Reservation" ADD CONSTRAINT "Reservation_tableId_fkey"
FOREIGN KEY ("tableId") REFERENCES "DiningTable"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Link the DineSync pre-order to its booking. Pre-order lines remain UNSENT
-- until the separate GPS/proximity release workflow is implemented.
ALTER TABLE "Order"
ADD COLUMN "reservationId" TEXT,
ADD COLUMN "isDineSyncPreOrder" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "preparationReleasedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "Order_reservationId_key" ON "Order"("reservationId");
ALTER TABLE "Order" ADD CONSTRAINT "Order_reservationId_fkey"
FOREIGN KEY ("reservationId") REFERENCES "Reservation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
