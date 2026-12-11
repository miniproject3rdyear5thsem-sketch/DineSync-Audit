import { AutoRefresh } from "@/components/dashboard/auto-refresh";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { getManagerContextOrNull } from "@/lib/manager-auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const arrivalLabels: Record<string, string> = {
  NOT_ARRIVED: "Not arrived",
  APPROACHING: "Approaching",
  NEAR_RESTAURANT: "Near restaurant",
  ARRIVED: "Arrived",
};

const arrivalStyles: Record<string, string> = {
  NOT_ARRIVED: "bg-gray-100 text-gray-700",
  APPROACHING: "bg-blue-100 text-blue-800",
  NEAR_RESTAURANT: "bg-amber-100 text-amber-800",
  ARRIVED: "bg-emerald-100 text-emerald-800",
};

const formatDistance = (distance: number | null) => {
  if (distance === null) return "Waiting for GPS";

  if (distance >= 1000) {
    return `${(distance / 1000).toFixed(2)} km`;
  }

  return `${Math.round(distance)} m`;
};

export default async function ArrivalPredictionPage() {
  const manager = await getManagerContextOrNull();

  if (!manager) {
    return (
      <div className="p-6">
        <PageHeader
          title="Customer Arrival Tracking"
          description="Monitor reservation arrival status."
        />
        <EmptyState
          title="No restaurant found"
          description="Ask an administrator to onboard your restaurant."
        />
      </div>
    );
  }

  const reservations = await prisma.reservation.findMany({
    where: {
      restaurantId: manager.restaurantId,
      status: "CONFIRMED",
      endAt: { gte: new Date() },
    },
    select: {
      id: true,
      customerName: true,
      partySize: true,
      startAt: true,
      endAt: true,
      arrivalState: true,
      lastLocationReceivedAt: true,
      lastDistanceMeters: true,
      lastLocationAccuracyMeters: true,
      arrivedAt: true,
      table: {
        select: {
          label: true,
        },
      },
    },
    orderBy: {
      startAt: "asc",
    },
    take: 100,
  });

  return (
    <main className="flex flex-col gap-6 p-4 lg:p-6">
      <AutoRefresh intervalMs={10000} />

      <PageHeader
        title="Customer Arrival Tracking"
        description="Live reservation arrival status powered by DineSync GPS monitoring."
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {(
          ["NOT_ARRIVED", "APPROACHING", "NEAR_RESTAURANT", "ARRIVED"] as const
        ).map((state) => {
          const count = reservations.filter(
            (reservation) => reservation.arrivalState === state,
          ).length;

          return (
            <section key={state} className="rounded-xl border bg-card p-4">
              <p className="text-sm text-muted-foreground">
                {arrivalLabels[state]}
              </p>
              <p className="mt-2 text-3xl font-bold">{count}</p>
            </section>
          );
        })}
      </div>

      <section className="rounded-xl border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b p-5">
          <div>
            <h2 className="text-lg font-semibold">Confirmed Reservations</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Arrival information refreshes automatically every 10 seconds.
            </p>
          </div>

          <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
            Live monitoring
          </span>
        </div>

        {reservations.length === 0 ? (
          <div className="p-8 text-center">
            <p className="font-semibold">No upcoming confirmed reservations</p>
            <p className="mt-2 text-sm text-muted-foreground">
              Customer reservations will appear here when they are confirmed.
            </p>
          </div>
        ) : (
          <div className="divide-y">
            {reservations.map((reservation) => {
              const state = reservation.arrivalState;
              const lastUpdate = reservation.lastLocationReceivedAt;

              return (
                <article
                  key={reservation.id}
                  className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <h3 className="font-semibold">
                      {reservation.customerName}
                    </h3>

                    <p className="mt-1 text-sm text-muted-foreground">
                      {reservation.partySize} guest(s)
                      {" · "}
                      Table {reservation.table?.label ?? "Not assigned"}
                    </p>

                    <p className="mt-1 text-sm text-muted-foreground">
                      Reservation:{" "}
                      {new Date(reservation.startAt).toLocaleString()}
                    </p>

                    <p className="mt-2 text-sm font-semibold">
                      Distance: {formatDistance(reservation.lastDistanceMeters)}
                    </p>

                    <p className="text-xs text-muted-foreground">
                      GPS accuracy:{" "}
                      {reservation.lastLocationAccuracyMeters !== null
                        ? `± ${Math.round(reservation.lastLocationAccuracyMeters)} m`
                        : "Not available"}
                    </p>
                  </div>

                  <div className="flex flex-col items-start gap-2 sm:items-end">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        arrivalStyles[state] ?? arrivalStyles.NOT_ARRIVED
                      }`}
                    >
                      {arrivalLabels[state] ?? state}
                    </span>

                    {reservation.arrivedAt && (
                      <p className="text-xs text-emerald-700">
                        Arrived at{" "}
                        {new Date(reservation.arrivedAt).toLocaleTimeString()}
                      </p>
                    )}

                    <p className="text-xs text-muted-foreground">
                      {lastUpdate
                        ? `Last GPS update: ${new Date(lastUpdate).toLocaleTimeString()}`
                        : "Waiting for customer's GPS update"}
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <p className="text-xs text-muted-foreground">
        Customer arrival status is updated from accepted GPS readings. The
        dashboard stores the latest calculated distance and GPS accuracy, but
        does not store the customer's exact coordinates.
      </p>
    </main>
  );
}
