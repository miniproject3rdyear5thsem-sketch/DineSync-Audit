import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { generateUsername } from "../src/lib/username";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is not set.");
}

// Safety: this development seed is restricted to the local dinesync database.
const databaseUrl = new URL(connectionString);

if (
  !["localhost", "127.0.0.1", "::1"].includes(databaseUrl.hostname) ||
  databaseUrl.pathname.replace("/", "") !== "dinesync"
) {
  throw new Error(
    "Safety check failed: expected the local PostgreSQL database named dinesync.",
  );
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

const RESTAURANT_SLUG = "dinesync-dev-restaurant";
const RESTAURANT_NAME = "DineSync Development Restaurant";

const TABLES = [
  { label: "Table 2", seats: 2, section: "Main Hall" },
  { label: "Table 4", seats: 4, section: "Main Hall" },
] as const;


const MENU_ITEMS = [
  // Existing dishes
  { name: "Paneer Butter Masala", price: "220.00", dietaryType: "VEG" },
  { name: "Veg Biryani", price: "180.00", dietaryType: "VEG" },
  { name: "Masala Tea", price: "40.00", dietaryType: "VEG" },

  // Main Course
  { name: "Chicken Biryani", price: "240.00", dietaryType: "NON_VEG" },
  { name: "Masala Dosa", price: "100.00", dietaryType: "VEG" },
  { name: "Butter Naan", price: "35.00", dietaryType: "VEG" },
  { name: "Dal Tadka", price: "160.00", dietaryType: "VEG" },

  // Starters
  { name: "Paneer Tikka", price: "180.00", dietaryType: "VEG" },
  { name: "Veg Spring Rolls", price: "130.00", dietaryType: "VEG" },
  { name: "Gobi Manchurian", price: "150.00", dietaryType: "VEG" },
  { name: "French Fries", price: "90.00", dietaryType: "VEG" },

  // Beverages
  { name: "Cold Coffee", price: "100.00", dietaryType: "VEG" },
  { name: "Lime Soda", price: "60.00", dietaryType: "VEG" },
  { name: "Mango Milkshake", price: "120.00", dietaryType: "VEG" },
  { name: "Fresh Orange Juice", price: "90.00", dietaryType: "VEG" },

  // Desserts
  { name: "Gulab Jamun", price: "70.00", dietaryType: "VEG" },
  { name: "Brownie with Ice Cream", price: "140.00", dietaryType: "EGG" },
] as const;


async function getUniqueUsername(): Promise<string> {
  for (let attempt = 0; attempt < 30; attempt++) {
    const username = generateUsername();

    const existing = await prisma.restaurant.findUnique({
      where: { username },
      select: { id: true },
    });

    if (!existing) return username;
  }

  throw new Error("Could not generate a unique restaurant username.");
}

async function main() {
  // Require exactly one active manager to avoid choosing the wrong owner.
  const managers = await prisma.user.findMany({
    where: {
      role: "MANAGER",
      isActive: true,
      deletedAt: null,
      suspendedAt: null,
    },
    take: 2,
  });

  if (managers.length !== 1) {
    throw new Error(
      `Expected exactly one active manager; found ${managers.length}. No seed data was created.`,
    );
  }

  const manager = managers[0];

  console.log(`Using existing manager account: ${manager.name ?? manager.id}`);

  await prisma.$transaction(async (tx) => {
    // Find or create the development restaurant.
    let restaurant = await tx.restaurant.findUnique({
      where: { slug: RESTAURANT_SLUG },
    });

    if (restaurant) {
      if (restaurant.ownerId !== manager.id) {
        throw new Error(
          "The development restaurant already belongs to another owner. No ownership changes were made.",
        );
      }

      if (restaurant.deletedAt || !restaurant.isActive) {
        throw new Error(
          "The existing development restaurant is inactive or deleted. Review it manually.",
        );
      }

      console.log("Reusing existing development restaurant.");
    } else {
      let username = "";

      for (let attempt = 0; attempt < 30; attempt++) {
        const candidate = generateUsername();

        const collision = await tx.restaurant.findUnique({
          where: { username: candidate },
          select: { id: true },
        });

        if (!collision) {
          username = candidate;
          break;
        }
      }

      if (!username) {
        throw new Error("Could not generate a unique restaurant username.");
      }

      restaurant = await tx.restaurant.create({
        data: {
          name: RESTAURANT_NAME,
          slug: RESTAURANT_SLUG,
          username,
          ownerId: manager.id,
          city: "Mysuru",
          country: "IN",
          timezone: "Asia/Kolkata",
          restaurantFormat: "CAFE",
          serviceDineIn: true,
          defaultOrderType: "DINE_IN",
          reservationDurationMinutes: 90,
          isActive: true,
        },
      });

      console.log("Created development restaurant.");
    }

    // Create or reuse dining tables without overwriting existing settings.
    for (const tableData of TABLES) {
      const existing = await tx.diningTable.findUnique({
        where: {
          restaurantId_label: {
            restaurantId: restaurant.id,
            label: tableData.label,
          },
        },
      });

      if (existing) {
        if (
          existing.deletedAt ||
          !existing.isActive ||
          existing.seats !== tableData.seats
        ) {
          throw new Error(
            `${tableData.label} already exists but has different or inactive settings. Review it manually.`,
          );
        }

        console.log(`Reusing ${tableData.label}.`);
      } else {
        await tx.diningTable.create({
          data: {
            restaurantId: restaurant.id,
            label: tableData.label,
            seats: tableData.seats,
            section: tableData.section,
            isActive: true,
          },
        });

        console.log(`Created ${tableData.label}.`);
      }
    }

    // Create or reuse the menu category.
    let category = await tx.menuCategory.findUnique({
      where: {
        restaurantId_name: {
          restaurantId: restaurant.id,
          name: "DineSync Test Menu",
        },
      },
    });

    if (category) {
      if (category.deletedAt || !category.isActive) {
        throw new Error(
          "The existing test menu category is inactive or deleted. Review it manually.",
        );
      }

      console.log("Reusing DineSync Test Menu category.");
    } else {
      category = await tx.menuCategory.create({
        data: {
          restaurantId: restaurant.id,
          name: "DineSync Test Menu",
          description: "Development menu for DineSync integration testing.",
          sortOrder: 0,
          isActive: true,
        },
      });

      console.log("Created DineSync Test Menu category.");
    }

    // Create or reuse menu items.
    for (const itemData of MENU_ITEMS) {
      const existing = await tx.menuItem.findFirst({
        where: {
          restaurantId: restaurant.id,
          name: itemData.name,
        },
      });

      if (existing) {
        if (
          existing.deletedAt ||
          !existing.isActive ||
          existing.categoryId !== category.id ||
          existing.dietaryType !== itemData.dietaryType ||
          Number(existing.price) !== Number(itemData.price)
        ) {
          throw new Error(
            `${itemData.name} already exists with different or inactive settings. Review it manually.`,
          );
        }

        console.log(`Reusing ${itemData.name}.`);
      } else {
        await tx.menuItem.create({
          data: {
            restaurantId: restaurant.id,
            categoryId: category.id,
            name: itemData.name,
            itemType: "SERVED",
            dietaryType: itemData.dietaryType,
            price: itemData.price,
            sortOrder: MENU_ITEMS.indexOf(itemData),
            isActive: true,
          },
        });

        console.log(`Created ${itemData.name}.`);
      }
    }

    console.log("\nDevelopment seed completed.");
    console.log(`Restaurant: ${restaurant.name}`);
    console.log(`Restaurant username: ${restaurant.username}`);
    console.log(`Restaurant ID: ${restaurant.id}`);
  });
}

main()
  .catch((error: unknown) => {
    console.error("Development seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
