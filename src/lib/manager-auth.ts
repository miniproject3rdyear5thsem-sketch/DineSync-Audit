
import {
  findFirstRestaurantByOwner,
} from "@/repositories/restaurant.repository";

import { getCurrentUserId } from "./auth-helpers";

export interface ManagerContext {
  readonly userId: string;
  readonly restaurantId: string;
}

export const getManagerContextOrNull =
  async (): Promise<ManagerContext | null> => {
    // Public demo access is restricted to the dedicated demo manager.
    if (process.env.DEMO_MODE === "true") {
      const demoUserId = process.env.DEMO_MANAGER_USER_ID;

      if (!demoUserId) {
        return null;
      }

      const restaurant =
        await findFirstRestaurantByOwner(demoUserId);

      if (!restaurant || !restaurant.isActive) {
        return null;
      }

      return {
        userId: demoUserId,
        restaurantId: restaurant.id,
      };
    }

    // Normal authenticated manager access.
    const userId = await getCurrentUserId();

    if (!userId) {
      return null;
    }

    const restaurant = await findFirstRestaurantByOwner(userId);

    if (!restaurant || !restaurant.isActive) {
      return null;
    }

    return {
      userId,
      restaurantId: restaurant.id,
    };
  };
