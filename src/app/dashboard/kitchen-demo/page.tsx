
import { getManagerContextOrNull } from "@/lib/manager-auth";
import { listKitchenTickets } from "@/services/kitchen.service";

export const dynamic = "force-dynamic";

export default async function KitchenDemoPage() {
  const manager = await getManagerContextOrNull();

  if (!manager) {
    return (
      <main className="p-8">
        <h1 className="text-2xl font-bold">Kitchen Demo</h1>
        <p className="mt-3 text-muted-foreground">
          Manager context is unavailable. Check your demo configuration.
        </p>
      </main>
    );
  }

  const tickets = await listKitchenTickets(manager.restaurantId);

  return (
    <main className="min-h-screen space-y-6 p-6">
      <header>
        <p className="text-sm font-medium text-indigo-600">
          DineSync · Machine Learning Demonstration
        </p>
        <h1 className="mt-2 text-3xl font-bold">Kitchen Display</h1>
        <p className="mt-1 text-muted-foreground">
          Live kitchen tickets with ML-based preparation-time estimates.
        </p>
      </header>

      {tickets.length === 0 ? (
        <div className="rounded-xl border p-8 text-center">
          <h2 className="text-xl font-semibold">No kitchen tickets yet</h2>
          <p className="mt-2 text-muted-foreground">
            Create an order in POS and fire it to the kitchen to see its
            preparation-time prediction here.
          </p>
        </div>
      ) : (
        <section className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {tickets.map((ticket) => (
            <article
              key={ticket.orderId}
              className="rounded-2xl border bg-card p-5 shadow-sm"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold">
                    {ticket.orderType === "DINE_IN"
                      ? ticket.tableLabel ?? "Dine-in"
                      : `Order #${ticket.orderNumber}`}
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Order #{ticket.orderNumber}
                  </p>
                </div>
                <span className="rounded-full bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-900">
                  {ticket.status}
                </span>
              </div>

              <div className="my-4 space-y-3">
                {ticket.batches.map((batch, index) => (
                  <div key={batch.firedAt ?? index}>
                    {batch.lines.map((line) => (
                      <div
                        key={line.id}
                        className="flex justify-between gap-3 py-1"
                      >
                        <span>{line.quantity} × {line.name}</span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>

              {ticket.firstFiredAt ? (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4">
                  <p className="text-sm font-medium text-indigo-800">
                    ML estimated preparation time
                  </p>
                  <p className="mt-1 text-3xl font-bold text-indigo-900">
                    ~{ticket.estimatedPrepMinutes} min
                  </p>
                  <p className="mt-1 text-xs text-indigo-700">
                    Predicted using the trained Random Forest model
                  </p>
                </div>
              ) : (
                <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">
                  Waiting for the order to be fired to the kitchen.
                </p>
              )}
            </article>
          ))}
        </section>
      )}

      <p className="text-xs text-muted-foreground">
        Read-only demonstration. Predictions do not automatically change
        kitchen order statuses.
      </p>
    </main>
  );
}
