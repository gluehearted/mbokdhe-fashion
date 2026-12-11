import { NextResponse } from "next/server";
import { READY_TO_SHIP_STATUSES } from "@/lib/crm/contracts";
import { accumulateDashboardOrders, dashboardWeek } from "@/lib/crm/dashboard";
import { failure, requireStaff } from "@/lib/crm/request";

const batchSize = 250;

export async function GET(request: Request) {
  try {
    const { supabase } = await requireStaff(request, false);
    const now = new Date();
    const { today, start, end, days } = dashboardWeek(now);
    const byDate = new Map(days.map(day => [day.date, day]));

    const counts = Promise.all([
      supabase.from("orders").select("id", { count: "exact", head: true }).eq("status", "Menunggu"),
      supabase.from("orders").select("id", { count: "exact", head: true }).in("status", READY_TO_SHIP_STATUSES),
    ]);

    for (let offset = 0; ; offset += batchSize) {
      const { data, error } = await supabase.from("orders").select("createdAt,status,totalPrice")
        .gte("createdAt", start).lt("createdAt", end).lte("createdAt", now.toISOString())
        .order("createdAt").order("id").range(offset, offset + batchSize - 1);
      if (error) throw error;
      accumulateDashboardOrders(byDate, data);
      if (data.length < batchSize) break;
    }

    const [waiting, ready] = await counts;
    if (waiting.error || ready.error) throw waiting.error ?? ready.error;
    return NextResponse.json({
      success: true,
      data: { today, waiting: waiting.count ?? 0, ready: ready.count ?? 0, days },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error, "Ringkasan dashboard belum dapat dimuat.");
  }
}
