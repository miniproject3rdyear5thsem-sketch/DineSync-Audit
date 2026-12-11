
import { notFound } from "next/navigation";

import { CustomerReservationPage } from "@/components/reservation/customer-reservation-page";
import { resolveReservationRestaurant } from "@/services/reservation.service";
import { getMenu } from "@/services/menu-item.service";

export default async function ReservePage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;

  try {
    const restaurant = await resolveReservationRestaurant(username);
    const menu = await getMenu(restaurant.id);

    return (
      <CustomerReservationPage
        username={username}
        restaurantName={restaurant.name}
        menu={menu}
      />
    );
  } catch (error) {
    console.error(
      "[DineSync Reservation Page] Failed to load:",
      error
    );
    notFound();
  }
}
