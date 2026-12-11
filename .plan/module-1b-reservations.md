# Module 1B — Reservation and Pre-Ordering Backend

## Implemented in this worktree

- Added a dedicated `Reservation` model linked to `Restaurant` and optional `DiningTable`.
- Added reservation statuses: `CONFIRMED`, `CANCELLED`, `COMPLETED`, `NO_SHOW`.
- Added a per-restaurant `reservationDurationMinutes` setting (default: 90 minutes).
- Added guest reservation OTP request and create server actions. A reservation is only created after the phone OTP is verified.
- Added signed, HTTP-only reservation session cookie to authorize the pre-order submission for that booking.
- Added table allocation for customer-selected or automatic assignment. Capacity, active/deleted state, and overlapping confirmed bookings are checked.
- Reservation allocation is serialized per restaurant with a PostgreSQL transaction advisory lock and serializable transaction isolation.
- Added manager actions to list reservations and update reservation status.
- Added reservation-linked DineSync pre-order creation. Menu prices, taxes, variants, and modifiers are snapshotted server-side.
- DineSync pre-order lines are created as `UNSENT`; the order is flagged `isDineSyncPreOrder`. No inventory depletion or kitchen release happens at pre-order submission.
- Added unique `Order.reservationId` relation and `preparationReleasedAt` field for the later idempotent proximity-release workflow.
- Added a service test covering configured duration, unavailable restaurant, and minimum booking lead time.

## Server action contracts

- `requestReservationOtpAction({ username, phone })`
- `createGuestReservationAction({ username, phone, code, customerName, partySize, startAt, tableId?, note? })`
- `createReservationPreOrderAction({ reservationId, phone, idempotencyKey, note?, items })`
- `listManagerReservationsAction({ from?, to?, status? })`
- `updateManagerReservationStatusAction({ id, status })`

## Deliberate boundaries

- The existing QR self-order flow remains unchanged and still fires its orders immediately.
- Reservation pre-orders do not enter the kitchen queue until Module 1E implements GPS proximity release.
- GPS coordinates and continuous location history are not stored in the Reservation model.
- The uploaded source archive did not include `.git`; this worktree cannot establish the source branch/commit or push changes to the user's live repository.

## Validation status

- Source and migration edits are staged in this extracted worktree only.
- No database migration has been applied.
- No production/local database has been opened or modified.
- Dependency installation timed out; Prisma generation, TypeScript checks, lint, and Vitest have not yet run.
