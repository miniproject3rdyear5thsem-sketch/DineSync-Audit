import { DashboardView } from "@/components/dashboard/dashboard-view";
import { getManagerContextOrNull } from "@/lib/manager-auth";
import { listKitchenTickets } from "@/services/kitchen.service";
import type { DashboardDTO } from "@/types/dashboard";

export const dynamic = "force-dynamic";

const demoDashboard: DashboardDTO = {
  today: {
    sales: 18500,
    orders: 42,
    aov: 440.48,
    tax: 925,
    discount: 450,
  },
  yesterdaySales: 16200,
  month: {
    sales: 325000,
    orders: 735,
    aov: 442.18,
    tax: 16250,
    discount: 7200,
  },
  lastMonthSales: 298000,
  openNow: {
    count: 5,
    value: 2450,
    oldestMinutes: 18,
  },
  occupancy: {
    occupied: 8,
    total: 12,
  },
  voidsToday: 1,
  paymentMixToday: [
    { mode: "UPI", amount: 10500 },
    { mode: "CASH", amount: 5000 },
    { mode: "CARD", amount: 3000 },
  ],
  orderTypeToday: [
    { type: "DINE_IN", orders: 30 },
    { type: "TAKEAWAY", orders: 9 },
    { type: "DELIVERY", orders: 3 },
  ],
  trend: [
    { date: "2026-12-04", label: "4", sales: 12500 },
    { date: "2026-12-05", label: "5", sales: 15800 },
    { date: "2026-12-06", label: "6", sales: 14200 },
    { date: "2026-12-07", label: "7", sales: 18900 },
    { date: "2026-12-08", label: "8", sales: 16500 },
    { date: "2026-12-09", label: "9", sales: 16200 },
    { date: "2026-12-10", label: "10", sales: 18500 },
  ],
  topItemsToday: [
    { name: "Paneer Butter Masala", quantity: 18 },
    { name: "Chicken Biryani", quantity: 15 },
    { name: "Masala Dosa", quantity: 12 },
    { name: "Veg Fried Rice", quantity: 9 },
    { name: "Butter Naan", quantity: 24 },
  ],
};

export default async function DashboardPage() {
  const manager = await getManagerContextOrNull();

  const kitchenTickets = manager
    ? await listKitchenTickets(manager.restaurantId)
    : [];

  return (
    <div className="flex flex-col gap-4">
      <div className="mx-4 mt-4 rounded-lg border bg-muted/40 px-4 py-3 text-sm">
        <strong>Demonstration Mode</strong>
        <p className="text-muted-foreground">
          Dashboard figures are sample data. Kitchen estimates are generated
          from actual active restaurant orders using the trained ML model.
        </p>
      </div>

      <DashboardView data={demoDashboard} lowStock={3} />

      <section className="mx-4 mb-6 rounded-xl border bg-card p-5 lg:mx-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">
              AI Kitchen Preparation Estimates
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Food preparation time predicted by the DineSync Random Forest
              machine learning model.
            </p>
          </div>
          <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
            ML Powered
          </span>
        </div>

        {kitchenTickets.length === 0 ? (
          <div className="rounded-lg border border-dashed p-6 text-center">
            <p className="font-semibold">No active kitchen orders</p>
            <p className="mt-2 text-sm text-muted-foreground">
              Create an order in POS, add food items, and fire the order to
              the kitchen. Its ML preparation estimate will appear here.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {kitchenTickets.map((ticket) => (
              <article
                key={ticket.orderId}
                className="rounded-xl border p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-bold">
                      {ticket.orderType === "DINE_IN"
                        ? ticket.tableLabel ?? "Dine-in"
                        : `Order #${ticket.orderNumber}`}
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      Order #{ticket.orderNumber}
                    </p>
                  </div>
                  <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">
                    {ticket.status}
                  </span>
                </div>

                <div className="my-4 space-y-2">
                  {ticket.batches.flatMap((batch) =>
                    batch.lines.map((line) => (
                      <div
                        key={line.id}
                        className="flex justify-between gap-3 text-sm"
                      >
                        <span>{line.quantity} × {line.name}</span>
                        <span className="text-muted-foreground">
                          {line.state}
                        </span>
                      </div>
                    )),
                  )}
                </div>

                <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-4">
                  <p className="text-sm font-semibold text-indigo-800">
                    ML estimated preparation time
                  </p>
                  <p className="mt-1 text-3xl font-bold text-indigo-950">
                    ~{ticket.estimatedPrepMinutes} min
                  </p>
                  <p className="mt-1 text-xs text-indigo-700">
                    Random Forest prediction
                  </p>
                </div>
              </article>
            ))}
          </div>
        )}

        <p className="mt-4 text-xs text-muted-foreground">
          Predictions are estimates, not guaranteed serving times. They do
          not automatically change kitchen order statuses.
        </p>
      </section>
    </div>
  );
}
