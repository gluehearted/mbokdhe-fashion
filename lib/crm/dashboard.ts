import { READY_TO_SHIP_STATUSES } from "./contracts";

const DAY = 86_400_000;
const WIB_OFFSET = 7 * 3_600_000;

export interface DashboardDay {
  date: string;
  spending: number;
  ready: number;
}

export interface DashboardSummary {
  today: string;
  waiting: number;
  ready: number;
  days: DashboardDay[];
}

export interface DashboardOrder {
  createdAt: string;
  status: string;
  totalPrice: number | null;
}

const readyStatuses = new Set<string>(READY_TO_SHIP_STATUSES);
const cancelledStatuses = new Set(["dibatalkan", "cancelled", "canceled"]);

export function dashboardWeek(now: Date) {
  const localTime = now.getTime() + WIB_OFFSET;
  const localMidnight = Math.floor(localTime / DAY) * DAY;
  const weekday = (new Date(localMidnight).getUTCDay() + 6) % 7;
  const firstDay = localMidnight - weekday * DAY;
  const days: DashboardDay[] = Array.from({ length: 7 }, (_, index) => ({
    date: new Date(firstDay + index * DAY).toISOString().slice(0, 10),
    spending: 0,
    ready: 0,
  }));
  return {
    today: days[weekday].date,
    start: new Date(firstDay - WIB_OFFSET).toISOString(),
    end: new Date(firstDay + 7 * DAY - WIB_OFFSET).toISOString(),
    days,
  };
}

export function accumulateDashboardOrders(days: Map<string, DashboardDay>, orders: DashboardOrder[]) {
  for (const order of orders) {
    // Supabase can return a timestamp without a time zone for historical orders stored in UTC.
    const utc = order.createdAt.replace(" ", "T").replace(/([+-]\d{2})$/, "$1:00");
    const time = Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(utc) ? utc : utc + "Z");
    if (!Number.isFinite(time)) continue;
    const bucket = days.get(new Date(time + WIB_OFFSET).toISOString().slice(0, 10));
    if (!bucket) continue;

    if (!cancelledStatuses.has(order.status?.trim().toLowerCase()) && Number.isFinite(order.totalPrice)) {
      bucket.spending += order.totalPrice ?? 0;
    }
    if (readyStatuses.has(order.status)) bucket.ready++;
  }
}
