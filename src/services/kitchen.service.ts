
import { prisma } from "@/lib/prisma";
import { predictFoodPreparationTime } from "@/lib/ml/food-prep-predictor";

import {
  KITCHEN_ACTIVE_STATES,
  deriveKitchenStatus,
  kitchenAdvanceLabel,
} from "@/lib/kitchen";

import {
  advanceLineStates,
  findOrdersByRestaurant,
  type OrderWithRelations,
} from "@/repositories/order.repository";

import {
  ORDER_NOT_OPEN,
  loadOwnedOrder,
} from "@/services/order.service";

import type {
  KitchenTicketBatch,
  KitchenTicketDTO,
  KitchenTicketLine,
} from "@/types/kitchen";

type TicketItem = OrderWithRelations["items"][number];

type FoodCategory =
  | "Biryani"
  | "Pizza"
  | "Burger"
  | "Dosa"
  | "Curry"
  | "Dessert";

// Internal ticket before the ML prediction is added.
type KitchenTicketBase = Omit<KitchenTicketDTO, "estimatedPrepMinutes">;

const isActive = (state: string): boolean =>
  (KITCHEN_ACTIVE_STATES as readonly string[]).includes(state);

const mapLine = (item: TicketItem): KitchenTicketLine => ({
  id: item.id,
  name: item.name,
  variantName: item.variantName,
  quantity: item.quantity,
  lineNote: item.lineNote,
  modifiers: item.modifiers.map((m) => m.name),
  state: item.state as KitchenTicketLine["state"],
});

const toTicket = (
  order: OrderWithRelations,
): KitchenTicketBase | null => {
  const active = order.items.filter((i) => isActive(i.state));

  if (active.length === 0) {
    return null;
  }

  // Group active lines by their exact firing time.
  const byBatch = new Map<string, TicketItem[]>();

  for (const line of active) {
    const key = line.firedAt ? line.firedAt.toISOString() : "";
    const bucket = byBatch.get(key) ?? [];

    bucket.push(line);
    byBatch.set(key, bucket);
  }

  const keys = [...byBatch.keys()].sort();

  const batches: KitchenTicketBatch[] = keys.map((key, idx) => ({
    firedAt: key || null,
    isAddOn: idx > 0,
    isSelfOrder: (byBatch.get(key) ?? []).some(
      (line) => line.source === "SELF_ORDER",
    ),
    lines: (byBatch.get(key) ?? []).map(mapLine),
  }));

  const states = active.map((item) => item.state);

  return {
    orderId: order.id,
    orderNumber: order.orderNumber,
    orderType: order.orderType,
    tableLabel: order.tableLabel,
    status: deriveKitchenStatus(states) ?? "READY",
    firstFiredAt: keys[0] || null,
    batches,
    advanceLabel: kitchenAdvanceLabel(states),
  };
};

const toFoodCategory = (name: string | undefined): FoodCategory => {
  const value = (name ?? "").toLowerCase();

  if (value.includes("biryani")) return "Biryani";
  if (value.includes("pizza")) return "Pizza";
  if (value.includes("burger")) return "Burger";
  if (value.includes("dosa")) return "Dosa";
  if (value.includes("dessert") || value.includes("sweet")) {
    return "Dessert";
  }

  return "Curry";
};

/**
 * Lists every OPEN order with active kitchen lines,
 * calculates its ML preparation estimate,
 * and returns tickets oldest-fired first.
 */
export const listKitchenTickets = async (
  restaurantId: string,
): Promise<KitchenTicketDTO[]> => {
  const orders = await findOrdersByRestaurant(restaurantId, ["OPEN"]);

  const activeOrders = orders.filter((order) =>
    order.items.some((item) => isActive(item.state)),
  );

  // Collect menu item IDs for category lookup.
  const menuItemIds = [
    ...new Set(
      activeOrders.flatMap((order) =>
        order.items
          .filter((item) => isActive(item.state) && item.menuItemId)
          .map((item) => item.menuItemId as string),
      ),
    ),
  ];

  const menuItems = menuItemIds.length
    ? await prisma.menuItem.findMany({
        where: {
          id: { in: menuItemIds },
          restaurantId,
        },
        select: {
          id: true,
          category: {
            select: {
              name: true,
            },
          },
        },
      })
    : [];

  const categoryByMenuItem = new Map(
    menuItems.map((item) => [item.id, item.category.name]),
  );

  // Calculate current kitchen workload.
  const totalActiveQuantity = activeOrders.reduce(
    (sum, order) =>
      sum +
      order.items
        .filter((item) => isActive(item.state))
        .reduce((quantity, item) => quantity + item.quantity, 0),
    0,
  );

  const activeOrderCount = activeOrders.length;

  const kitchenWorkload = Math.min(
    100,
    activeOrderCount * 5 + totalActiveQuantity * 2,
  );

  // Generate a ticket and its ML estimate for every active order.
  const tickets = activeOrders
    .map((order): KitchenTicketDTO | null => {
      const activeLines = order.items.filter((item) =>
        isActive(item.state),
      );

      const ticket = toTicket(order);

      if (!ticket) {
        return null;
      }

      // Determine the dominant food category by quantity.
      const categoryCounts = new Map<FoodCategory, number>();

      for (const item of activeLines) {
        const category = toFoodCategory(
          categoryByMenuItem.get(item.menuItemId ?? ""),
        );

        categoryCounts.set(
          category,
          (categoryCounts.get(category) ?? 0) + item.quantity,
        );
      }

      const foodCategory: FoodCategory =
        [...categoryCounts.entries()].sort(
          (a, b) => b[1] - a[1],
        )[0]?.[0] ?? "Curry";

      const itemCount = activeLines.length;

      const totalQuantity = activeLines.reduce(
        (sum, item) => sum + item.quantity,
        0,
      );

      const modifierCount = activeLines.reduce(
        (sum, item) => sum + item.modifiers.length,
        0,
      );

      const complexity = Math.min(
        5,
        Math.max(
          1,
          1 + Math.ceil(modifierCount / Math.max(1, itemCount)),
        ),
      );

      // Run the trained Random Forest model.
      const estimatedPrepMinutes = predictFoodPreparationTime({
        foodCategory,
        itemCount,
        totalQuantity,
        complexity,
        kitchenWorkload,
        hourOfDay: new Date().getHours(),
        activeOrders: activeOrderCount,
      });

      return {
        ...ticket,
        estimatedPrepMinutes,
      };
    })
    .filter((ticket): ticket is KitchenTicketDTO => ticket !== null);

  // Preserve the existing oldest-fired-first ordering.
  return tickets.sort((a, b) =>
    (a.firstFiredAt ?? "").localeCompare(b.firstFiredAt ?? ""),
  );
};

/**
 * Advance a whole ticket one step:
 * FIRED lines start preparing; otherwise PREPARING lines are marked ready.
 */
export const advanceTicket = async (
  restaurantId: string,
  orderId: string,
): Promise<void> => {
  const order = await loadOwnedOrder(restaurantId, orderId);

  if (order.status !== "OPEN") {
    throw new Error(ORDER_NOT_OPEN);
  }

  const hasFired = order.items.some((item) => item.state === "FIRED");

  await advanceLineStates(
    orderId,
    hasFired ? "FIRED" : "PREPARING",
    hasFired ? "PREPARING" : "PREPARED",
  );
};

/**
 * Waiter clears a ready ticket by marking its prepared lines served.
 */
export const markPickedUp = async (
  restaurantId: string,
  orderId: string,
): Promise<void> => {
  const order = await loadOwnedOrder(restaurantId, orderId);

  if (order.status !== "OPEN") {
    throw new Error(ORDER_NOT_OPEN);
  }

  await advanceLineStates(orderId, "PREPARED", "SERVED");
};
