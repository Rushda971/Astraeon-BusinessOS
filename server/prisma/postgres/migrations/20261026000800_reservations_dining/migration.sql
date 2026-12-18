CREATE TYPE "DiningTableStatus" AS ENUM ('AVAILABLE', 'RESERVED', 'OCCUPIED', 'CLEANING', 'INACTIVE');
CREATE TYPE "ReservationStatus" AS ENUM ('BOOKED', 'CONFIRMED', 'CHECKED_IN', 'SEATED', 'COMPLETED', 'CANCELLED', 'NO_SHOW', 'WAITLISTED');

CREATE TABLE "dining_tables" (
  "id" SERIAL NOT NULL,
  "restaurantId" INTEGER NOT NULL,
  "tableNumber" TEXT NOT NULL,
  "area" TEXT,
  "seats" INTEGER NOT NULL DEFAULT 2,
  "status" "DiningTableStatus" NOT NULL DEFAULT 'AVAILABLE',
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "dining_tables_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "reservations" (
  "id" SERIAL NOT NULL,
  "restaurantId" INTEGER NOT NULL,
  "createdById" INTEGER NOT NULL,
  "tableId" INTEGER,
  "customerName" TEXT NOT NULL,
  "phone" TEXT,
  "email" TEXT,
  "partySize" INTEGER NOT NULL,
  "startsAt" TIMESTAMP(3) NOT NULL,
  "durationMinutes" INTEGER NOT NULL DEFAULT 90,
  "status" "ReservationStatus" NOT NULL DEFAULT 'BOOKED',
  "specialRequests" TEXT,
  "waitlistPosition" INTEGER,
  "quotedWaitMinutes" INTEGER,
  "checkedInAt" TIMESTAMP(3),
  "seatedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "cancelledAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "reservations_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "orders" ADD COLUMN "diningTableId" INTEGER, ADD COLUMN "reservationId" INTEGER;

CREATE UNIQUE INDEX "dining_tables_restaurantId_tableNumber_key" ON "dining_tables"("restaurantId", "tableNumber");
CREATE INDEX "dining_tables_restaurantId_status_idx" ON "dining_tables"("restaurantId", "status");
CREATE INDEX "reservations_restaurantId_startsAt_status_idx" ON "reservations"("restaurantId", "startsAt", "status");
CREATE INDEX "reservations_restaurantId_status_createdAt_idx" ON "reservations"("restaurantId", "status", "createdAt");
CREATE INDEX "reservations_tableId_startsAt_status_idx" ON "reservations"("tableId", "startsAt", "status");
CREATE INDEX "orders_diningTableId_idx" ON "orders"("diningTableId");
CREATE INDEX "orders_reservationId_idx" ON "orders"("reservationId");

ALTER TABLE "dining_tables" ADD CONSTRAINT "dining_tables_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reservations"
  ADD CONSTRAINT "reservations_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "reservations_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "reservations_tableId_fkey" FOREIGN KEY ("tableId") REFERENCES "dining_tables"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "orders"
  ADD CONSTRAINT "orders_diningTableId_fkey" FOREIGN KEY ("diningTableId") REFERENCES "dining_tables"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "orders_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "reservations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
