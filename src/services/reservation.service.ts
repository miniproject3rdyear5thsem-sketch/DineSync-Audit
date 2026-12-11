import type { CreateReservationInput, CreateReservationPreOrderInput, ListReservationsInput, UpdateReservationStatusInput } from "@/lib/validators/reservation";
import { findRestaurantByUsername } from "@/repositories/restaurant.repository";
import {
  createOrder as createOrderRepo,
  findOrderByIdempotencyKey,
  findReservationForPreOrder,
  maxOrderNumber,
} from "@/repositories/order.repository";
import { mapOrder, type OrderContext } from "@/services/order.service";
import { getMenu } from "@/services/menu-item.service";
import {
  createReservationWithAllocation,
  findReservationsForRestaurant,
  updateReservationStatus,
} from "@/repositories/reservation.repository";

export const RESERVATION_RESTAURANT_NOT_FOUND = "RESERVATION_RESTAURANT_NOT_FOUND";
export const RESERVATION_TIME_INVALID = "RESERVATION_TIME_INVALID";

export const resolveReservationRestaurant = async (username: string) => {
  const restaurant = await findRestaurantByUsername(username);
  if (!restaurant || restaurant.deletedAt || !restaurant.isActive) {
    throw new Error(RESERVATION_RESTAURANT_NOT_FOUND);
  }
  return restaurant;
};

export const createGuestReservation = async (
  input: CreateReservationInput,
): Promise<{
  id: string;
  tableLabel: string | null;
  startAt: string;
  endAt: string;
  status: string;
}> => {
  const restaurant = await resolveReservationRestaurant(input.username);
  const startAt = new Date(input.startAt);
  const now = Date.now();
  if (!Number.isFinite(startAt.getTime()) || startAt.getTime() < now + 30 * 60_000 || startAt.getTime() > now + 90 * 24 * 60 * 60_000) {
    throw new Error(RESERVATION_TIME_INVALID);
  }
  const durationMinutes = restaurant.reservationDurationMinutes || 90;
  const endAt = new Date(startAt.getTime() + durationMinutes * 60_000);
  const created = await createReservationWithAllocation({
    restaurantId: restaurant.id,
    tableId: input.tableId ?? null,
    customerName: input.customerName,
    customerPhone: input.phone,
    partySize: input.partySize,
    startAt,
    endAt,
    durationMinutes,
    note: input.note ?? null,
  });
  return {
    id: created.id,
    tableLabel: created.tableLabel,
    startAt: created.startAt.toISOString(),
    endAt: created.endAt.toISOString(),
    status: created.status,
  };
};

export const listManagerReservations = async (
  restaurantId: string,
  query: ListReservationsInput,
) => findReservationsForRestaurant(restaurantId, {
  ...(query.from ? { from: new Date(query.from) } : {}),
  ...(query.to ? { to: new Date(query.to) } : {}),
  ...(query.status ? { status: query.status } : {}),
});

export const changeManagerReservationStatus = (
  restaurantId: string,
  input: UpdateReservationStatusInput,
) => updateReservationStatus(restaurantId, input.id, input.status);

/** Create a reservation-linked order but leave every line UNSENT. Module 1E
 * owns the idempotent proximity release into the shared kitchen queue. */
export const createReservationPreOrder = async (
  input: CreateReservationPreOrderInput,
) => {
  const reservation = await findReservationForPreOrder(input.reservationId);
  if (!reservation || reservation.status !== "CONFIRMED") {
    throw new Error("RESERVATION_NOT_FOUND_OR_NOT_ACTIVE");
  }
  if (reservation.customerPhone !== input.phone) {
    throw new Error("RESERVATION_PHONE_MISMATCH");
  }
  if (reservation.startAt.getTime() < Date.now() - 30 * 60_000) {
    throw new Error("RESERVATION_PREORDER_WINDOW_CLOSED");
  }
  const ctx: OrderContext = {
    restaurantId: reservation.restaurantId,
    userId: null,
    staffId: null,
    source: "SELF_ORDER",
  };
  // Prices/taxes are snapshotted from the server menu. Inventory is not
  // depleted here: this order is not yet released to kitchen preparation.
  return mapOrder(await createDineSyncOrder(ctx, reservation, input));
};

const createDineSyncOrder = async (
  ctx: OrderContext,
  reservation: NonNullable<Awaited<ReturnType<typeof findReservationForPreOrder>>>,
  input: CreateReservationPreOrderInput,
) => {
  const existing = await findOrderByIdempotencyKey(input.idempotencyKey);
  if (existing) {
    if (existing.restaurantId !== ctx.restaurantId || existing.reservationId !== reservation.id) {
      throw new Error("IDEMPOTENCY_KEY_CONFLICT");
    }
    return existing;
  }
  if (reservation.order) throw new Error("RESERVATION_PREORDER_ALREADY_EXISTS");
  const menu = await getMenu(ctx.restaurantId);
  const itemsById = new Map(menu.items.map((item) => [item.id, item]));
  const items = input.items.map((line, index) => {
    const item = itemsById.get(line.menuItemId);
    if (!item || !item.available) throw new Error("ITEM_UNAVAILABLE");
    const variant = line.variantId ? item.variants.find((v) => v.id === line.variantId) : undefined;
    if (line.variantId && !variant) throw new Error("VARIANT_NOT_FOUND");
    const modifiersById = new Map(item.modifierGroups.flatMap((group) => group.modifiers).map((modifier) => [modifier.id, modifier]));
    const modifiers = line.modifierIds.map((id) => {
      const modifier = modifiersById.get(id);
      if (!modifier) throw new Error("MODIFIER_NOT_FOUND");
      return { modifierId: modifier.id, name: modifier.name, priceDelta: modifier.priceDelta };
    });
    return {
      menuItemId: item.id, variantId: variant?.id ?? null, name: item.name,
      variantName: variant?.name ?? null, unitPrice: variant ? variant.price : item.price,
      quantity: line.quantity, lineNote: line.lineNote ?? null, taxRate: item.tax.rate,
      taxKind: item.tax.kind, taxInclusive: item.tax.inclusive, isComp: line.isComp,
      compReason: line.compReason ?? null, state: "UNSENT" as const, source: "SELF_ORDER" as const,
      sortOrder: index, modifiers,
    };
  });
  try {
    return await createOrderRepo({
      restaurantId: ctx.restaurantId, orderNumber: (await maxOrderNumber(ctx.restaurantId)) + 1,
      idempotencyKey: input.idempotencyKey, orderType: "DINE_IN",
      tableLabel: reservation.table?.label ?? null, tableId: reservation.tableId, reservationId: reservation.id,
      isDineSyncPreOrder: true, customerName: reservation.customerName,
      customerPhone: reservation.customerPhone, customerAddress: null,
      note: input.note ?? null, placedById: null, placedByStaffId: null, items,
    });
  } catch (error) {
    // A retry may race the first submission; resolve the idempotency key after
    // a unique-key conflict, but never return an order for another reservation.
    const retry = await findOrderByIdempotencyKey(input.idempotencyKey);
    if (retry && retry.restaurantId === ctx.restaurantId && retry.reservationId === reservation.id) {
      return retry;
    }
    throw error;
  }
};
