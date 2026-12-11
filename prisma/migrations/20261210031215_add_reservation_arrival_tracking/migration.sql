-- CreateEnum
CREATE TYPE "ReservationArrivalState" AS ENUM ('NOT_ARRIVED', 'APPROACHING', 'NEAR_RESTAURANT', 'ARRIVED');

-- AlterTable
ALTER TABLE "Reservation" ADD COLUMN     "arrivalState" "ReservationArrivalState" NOT NULL DEFAULT 'NOT_ARRIVED',
ADD COLUMN     "arrivedAt" TIMESTAMP(3),
ADD COLUMN     "consecutiveArrivalReadings" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "lastLocationReceivedAt" TIMESTAMP(3),
ADD COLUMN     "lastLocationTimestamp" TIMESTAMP(3);
