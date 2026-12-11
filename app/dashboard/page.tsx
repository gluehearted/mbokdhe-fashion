"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { DashboardDay, DashboardSummary } from "@/lib/crm/dashboard";

interface RecentOrder {
  id: string;
  status: string;
  totalPrice?: number;
  createdAt?: string;
  customer?: { name: string } | null;
}

interface OrderList {
  success: boolean;
  data: RecentOrder[];
  totalCount: number;
  totalPages: number;
  page: number;
}

const money = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1f6c9f]";

function statusBadge(status: string) {
  switch (status) {
    case "Menunggu":
      return { label: "Menunggu Pembayaran", color: "bg-[#fef3c7] text-[#92400e] dark:bg-[#451a03] dark:text-[#fcd34d]" };
    case "DP":
      return { label: "DP", color: "bg-[#e1f3fe] text-[#1f6c9f] dark:bg-[#18232c] dark:text-[#6cb6e4]" };
    case "Siap Kirim":
    case "Siap_Kirim":
    case "Siap Packing":
    case "Siap_Packing":
      return { label: "Siap Dikirim", color: "bg-[#d1fae5] text-[#065f46] dark:bg-[#022c22] dark:text-[#6ee7b7]" };
    case "Dibatalkan":
      return { label: status, color: "bg-[#fdebec] text-[#9f2f2d] dark:bg-[#450a0a] dark:text-[#fca5a5]" };
    default:
      return { label: status, color: "bg-[#f5f5f5] text-[#475569] dark:bg-[#1e293b] dark:text-[#cbd5e1]" };
  }
}

const pageSize = 5;
const cardClass = "min-w-0 rounded-[8px] border border-[#eaeaea] bg-white dark:border-slate-800 dark:bg-[#141517]";
const headingClass = "text-xs font-bold uppercase font-technical";
const linkClass = `rounded-sm text-xs font-semibold text-[#1f6c9f] hover:underline dark:text-[#6cb6e4] ${focusRing}`;
const pagerClass = `rounded-[6px] border border-[#eaeaea] bg-[#f5f5f5] px-3 py-1.5 text-xs font-semibold hover:bg-slate-200 disabled:opacity-40 dark:border-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 ${focusRing}`;
const dayLabel = new Intl.DateTimeFormat("id-ID", { weekday: "short", timeZone: "Asia/Jakarta" });
const dateLabel = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", timeZone: "Asia/Jakarta" });
const compactMoney = new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 1 });

function formatOrderDate(value?: string) {
  if (!value) return "—";
  const normalized = value.replace(" ", "T");
  const timestamp = new Date(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(normalized) ? normalized : normalized + "Z");
  return Number.isNaN(timestamp.getTime()) ? "—" : dateLabel.format(timestamp);
}

function WeeklyChart({ days, today, metric, title }: {
  days: DashboardDay[];
  today: string;
  metric: "spending" | "ready";
  title: string;
}) {
  const maximum = Math.max(1, ...days.map(day => day[metric]));
  return (
    <ul aria-label={title} className="grid grid-cols-7 gap-1.5 sm:gap-3">
      {days.map(day => {
        const value = day[metric];
        const isToday = day.date === today;
        const label = dayLabel.format(new Date(day.date));
        const amount = metric === "spending" ? money.format(value) : `${value} pesanan`;
        return (
          <li key={day.date} className="grid min-w-0 grid-rows-[1.25rem_6rem_auto] gap-1 text-center sm:grid-rows-[1.25rem_7.5rem_auto]" title={`${label} ${dateLabel.format(new Date(day.date))}, ${amount}`}>
            <span className="sr-only">{label} {dateLabel.format(new Date(day.date))}{isToday ? " (hari ini)" : ""}, {amount}</span>
            <span aria-hidden="true" className="text-[10px] font-semibold tabular-nums text-slate-600 sm:text-xs dark:text-slate-300">
              {metric === "spending" ? compactMoney.format(value) : value}
            </span>
            <span aria-hidden="true" className="flex items-end border-b border-[#eaeaea] px-0.5 sm:px-1.5 dark:border-slate-700">
              <span className={`block w-full rounded-t-[4px] ${metric === "spending"
                ? isToday ? "bg-[#1f6c9f] dark:bg-sky-400" : "bg-[#a2d8fa] dark:bg-sky-800"
                : isToday ? "bg-emerald-700 dark:bg-emerald-400" : "bg-emerald-200 dark:bg-emerald-800"}`}
                style={{ height: value > 0 ? `max(2px, ${value / maximum * 100}%)` : 0 }} />
            </span>
            <span aria-hidden="true" className={`text-[10px] sm:text-xs ${isToday ? "font-bold" : "text-slate-600 dark:text-slate-300"}`}>{label}</span>
          </li>
        );
      })}
    </ul>
  );
}

async function readDashboard<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  const result = await response.json();
  if (!response.ok || !result.success) throw new Error("Data belum dapat dimuat.");
  return result;
}

export default function DashboardPage() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [summaryFailed, setSummaryFailed] = useState(false);
  const [summaryAttempt, setSummaryAttempt] = useState(0);
  const [orders, setOrders] = useState<OrderList | null>(null);
  const [ordersFailed, setOrdersFailed] = useState(false);
  const [ordersAttempt, setOrdersAttempt] = useState(0);
  const [page, setPage] = useState(1);

  useEffect(() => {
    const controller = new AbortController();
    void readDashboard<{ data: DashboardSummary }>("/api/dashboard", controller.signal)
      .then(result => { if (!controller.signal.aborted) setSummary(result.data); })
      .catch(() => { if (!controller.signal.aborted) setSummaryFailed(true); });
    return () => controller.abort();
  }, [summaryAttempt]);

  useEffect(() => {
    const controller = new AbortController();
    void readDashboard<OrderList>(`/api/orders?page=${page}&limit=${pageSize}`, controller.signal)
      .then(result => {
        if (controller.signal.aborted) return;
        const lastPage = Math.max(1, result.totalPages);
        if (page > lastPage) {
          setPage(lastPage);
          return;
        }
        setOrders(result);
      })
      .catch(() => { if (!controller.signal.aborted) setOrdersFailed(true); });
    return () => controller.abort();
  }, [ordersAttempt, page]);

  const currentOrders = orders?.page === page ? orders : null;
  const lastPage = orders?.totalPages ?? 1;
  const todaySpending = summary?.days.find(day => day.date === summary.today)?.spending ?? 0;
  const weekSpending = summary?.days.reduce((total, day) => total + day.spending, 0) ?? 0;

  function changePage(next: number) {
    setOrdersFailed(false);
    setPage(next);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[#fbfbfa] dark:bg-[#0c0d0f]">
      <header className="flex min-h-16 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#eaeaea] bg-white py-2 pl-14 pr-3 md:px-6 dark:border-slate-800 dark:bg-[#141517]">
        <h1 className="text-sm font-bold uppercase font-technical">Dashboard</h1>
        <Link href="/orders/new" className={`inline-flex min-h-9 items-center rounded-[6px] bg-[#111111] px-3 text-xs font-bold uppercase font-technical text-white hover:bg-[#333333] dark:bg-[#f3f3f3] dark:text-[#111111] dark:hover:bg-slate-200 ${focusRing}`}>
          Buat Pesanan
        </Link>
      </header>

      <div className="flex-1 space-y-4 overflow-auto p-3.5 pb-10 sm:p-6">
        {summaryFailed ? (
          <div role="alert" className={`${cardClass} flex flex-wrap items-center gap-3 p-4 text-sm`}>
            <p>Ringkasan dashboard belum dapat dimuat.</p>
            <button type="button" className={linkClass} onClick={() => { setSummaryFailed(false); setSummaryAttempt(attempt => attempt + 1); }}>Coba lagi</button>
          </div>
        ) : !summary ? (
          <p role="status" className={`${cardClass} p-4 text-sm text-slate-600 dark:text-slate-300`}>Memuat ringkasan dashboard…</p>
        ) : (
          <div className="grid gap-4 xl:grid-cols-2">
            <section aria-labelledby="spending" className={`${cardClass} space-y-4 p-4 sm:p-5`}>
              <div>
                <h2 id="spending" className={headingClass}>Total Pembelanjaan</h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Total tagihan pesanan di luar pembatalan, dalam rupiah. Periode WIB.</p>
              </div>
              <dl className="grid grid-cols-2 gap-3 border-b border-[#eaeaea] pb-3 dark:border-slate-800">
                <div><dt className="text-xs text-slate-600 dark:text-slate-300">Hari ini</dt><dd className="mt-1 break-words text-base font-bold tabular-nums sm:text-xl">{money.format(todaySpending)}</dd></div>
                <div><dt className="text-xs text-slate-600 dark:text-slate-300">Minggu ini</dt><dd className="mt-1 break-words text-base font-bold tabular-nums sm:text-xl">{money.format(weekSpending)}</dd></div>
              </dl>
              <WeeklyChart days={summary.days} today={summary.today} metric="spending" title="Grafik pembelanjaan harian minggu ini" />
            </section>

            <section aria-labelledby="ready" className={`${cardClass} space-y-4 p-4 sm:p-5`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 id="ready" className={headingClass}>Siap Dikirim</h2>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Antrean saat ini menurut tanggal pesanan minggu ini (WIB).</p>
                </div>
                <Link href="/ready-to-ship" className={linkClass}>Antrean Pengiriman</Link>
              </div>
              <dl className="grid grid-cols-2 gap-3 border-b border-[#eaeaea] pb-3 dark:border-slate-800">
                <div><dt className="text-xs text-slate-600 dark:text-slate-300">Siap dikirim</dt><dd className="mt-1 text-base font-bold tabular-nums sm:text-xl">{summary.ready}</dd></div>
                <div><dt className="text-xs text-slate-600 dark:text-slate-300">Menunggu pembayaran</dt><dd className="mt-1 text-base font-bold tabular-nums sm:text-xl">{summary.waiting}</dd></div>
              </dl>
              <WeeklyChart days={summary.days} today={summary.today} metric="ready" title="Grafik pesanan siap dikirim minggu ini" />
            </section>
          </div>
        )}

        <section aria-labelledby="recent-orders" className={cardClass}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eaeaea] px-4 py-3.5 sm:px-5 dark:border-slate-800">
            <h2 id="recent-orders" className={headingClass}>Pesanan Terbaru</h2>
            <Link href="/orders" className={linkClass}>Semua Pesanan</Link>
          </div>
          {ordersFailed ? (
            <div role="alert" className="flex flex-wrap items-center gap-3 p-4 text-sm">
              <p>Daftar pesanan belum dapat dimuat.</p>
              <button type="button" className={linkClass} onClick={() => { setOrdersFailed(false); setOrdersAttempt(attempt => attempt + 1); }}>Coba lagi</button>
            </div>
          ) : currentOrders == null ? (
            <p role="status" className="p-4 text-sm text-slate-600 dark:text-slate-300">Memuat pesanan…</p>
          ) : currentOrders.data.length === 0 ? (
            <p className="p-4 text-sm text-slate-600 dark:text-slate-300">Belum ada pesanan.</p>
          ) : (
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tabel pesanan terbaru">
              <table className="w-full min-w-[30rem] text-left text-xs">
                <thead className="border-b border-[#eaeaea] bg-[#f9f9f8] text-[10px] font-bold uppercase font-technical text-slate-600 dark:border-slate-800 dark:bg-slate-900/60 dark:text-slate-300">
                  <tr>
                    <th scope="col" className="px-4 py-3">ID Pesanan</th>
                    <th scope="col" className="px-4 py-3">Pelanggan</th>
                    <th scope="col" className="px-4 py-3">Tanggal</th>
                    <th scope="col" className="px-4 py-3 text-right">Total Tagihan</th>
                    <th scope="col" className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f1f1f1] dark:divide-slate-800">
                  {currentOrders.data.map(order => {
                    const orderStatus = statusBadge(order.status);
                    return (
                      <tr key={order.id} className="hover:bg-[#f9f9f8] dark:hover:bg-slate-900/20">
                        <th scope="row" className="whitespace-nowrap px-4 py-3 font-technical">
                          <Link href={`/orders/${encodeURIComponent(order.id)}/edit`} className={linkClass}>#{order.id.slice(0, 8).toUpperCase()}</Link>
                        </th>
                        <td className="px-4 py-3 font-semibold">{order.customer?.name || "Pelanggan tidak tersedia"}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-slate-600 dark:text-slate-300">{formatOrderDate(order.createdAt)}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums">{typeof order.totalPrice === "number" ? money.format(order.totalPrice) : "—"}</td>
                        <td className="px-4 py-3"><span className={`inline-block rounded-[4px] px-2 py-1 text-[11px] font-semibold ${orderStatus.color}`}>{orderStatus.label}</span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {lastPage > 1 && (
            <nav aria-label="Pagination pesanan" className="flex flex-wrap items-center justify-between gap-3 border-t border-[#eaeaea] p-4 text-xs dark:border-slate-800">
              <span aria-live="polite">Halaman {page} dari {lastPage}</span>
              <div className="flex gap-2">
                <button type="button" className={pagerClass} onClick={() => changePage(page - 1)} disabled={page <= 1 || (!currentOrders && !ordersFailed)}>Sebelumnya</button>
                <button type="button" className={pagerClass} onClick={() => changePage(page + 1)} disabled={page >= lastPage || (!currentOrders && !ordersFailed)}>Berikutnya</button>
              </div>
            </nav>
          )}
        </section>
      </div>
    </div>
  );
}
