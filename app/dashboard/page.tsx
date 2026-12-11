"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

interface RecentOrder {
  id: string;
  status: string;
  totalPrice?: number;
  customer?: { name: string } | null;
}

interface OrderList {
  success: boolean;
  data: RecentOrder[];
  totalCount: number;
}

interface DashboardData {
  waiting: number;
  ready: number;
  recent: RecentOrder[];
}

const money = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#a8456f]";

function statusBadge(status: string) {
  switch (status) {
    case "Menunggu":
      return { label: "Menunggu Pembayaran", color: "bg-[#f8eed8] text-[#765219] dark:bg-[#3a2f1b] dark:text-[#f5d38f]" };
    case "DP":
      return { label: "DP", color: "bg-[#f0e8fa] text-[#654782] dark:bg-[#342641] dark:text-[#e3c8ff]" };
    case "Siap Kirim":
    case "Siap_Kirim":
    case "Siap Packing":
    case "Siap_Packing":
      return { label: "Siap Dikirim", color: "bg-[#e4efe8] text-[#355b49] dark:bg-[#20372f] dark:text-[#afddc5]" };
    case "Dibatalkan":
      return { label: status, color: "bg-[#f7e5e8] text-[#8b3d4c] dark:bg-[#43252e] dark:text-[#ffc2cf]" };
    default:
      return { label: status, color: "bg-[#f0edf2] text-[#52475a] dark:bg-[#332b38] dark:text-[#e1d6e8]" };
  }
}

async function loadOrders(params: string, signal: AbortSignal): Promise<OrderList> {
  const response = await fetch(`/api/orders?page=1&${params}`, { signal });
  const result = await response.json();
  if (!response.ok || !result.success) throw new Error("Daftar pesanan belum dapat dimuat.");
  return result;
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([
      loadOrders("limit=1&status=Menunggu", controller.signal),
      loadOrders("limit=1&status=Siap%20Kirim", controller.signal),
      loadOrders("limit=5", controller.signal),
    ]).then(([waiting, ready, recent]) => {
      if (!controller.signal.aborted) setData({ waiting: waiting.totalCount, ready: ready.totalCount, recent: recent.data });
    }).catch(() => {
      if (!controller.signal.aborted) setLoadFailed(true);
    });
    return () => controller.abort();
  }, [attempt]);

  return (
    <div className="flex-1 overflow-auto bg-[#f5f2f6] dark:bg-[#17131b]">
      <div className="mx-auto max-w-[74rem] space-y-6 px-4 pb-12 pt-16 sm:px-6 md:pt-9 lg:px-10">
        <header className="relative isolate overflow-hidden rounded-[1.6rem] bg-[#35243b] px-6 py-8 text-[#fff8fa] sm:px-9 sm:py-10 lg:px-11">
          <div className="pointer-events-none absolute inset-y-0 right-0 -z-10 hidden w-2/5 opacity-50 sm:block" aria-hidden="true">
            <div className="absolute -right-20 -top-40 size-[27rem] rounded-full border border-[#a283a3]" />
            <div className="absolute -right-12 -top-32 size-[23rem] rounded-full border border-[#a283a3]" />
            <div className="absolute -right-4 -top-24 size-[19rem] rounded-full border border-dashed border-[#a283a3]" />
          </div>

          <div className="relative max-w-lg">
            <h1 className="font-editorial text-[2.75rem] leading-[0.97] sm:text-6xl lg:text-7xl">Pesanan &amp; pengiriman</h1>
            <nav aria-label="Akses cepat" className="mt-7 flex flex-wrap items-center gap-3">
              <Link href="/orders/new" className={`inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#f2d8df] px-4 py-2.5 text-sm font-bold text-[#35243b] hover:bg-[#fff0f3] ${focusRing}`}>
                <span aria-hidden="true" className="material-symbols-outlined text-lg">add</span>
                Buat Pesanan
              </Link>
              <Link href="/customers" className={`inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#967d9c] px-4 py-2.5 text-sm font-semibold text-[#fff8fa] hover:bg-white/10 ${focusRing}`}>
                <span aria-hidden="true" className="material-symbols-outlined text-lg">group</span>
                Kelola Pelanggan
              </Link>
            </nav>
          </div>
        </header>

        <section aria-label="Ringkasan pesanan" className="overflow-hidden rounded-xl border border-[#e5dce8] bg-white dark:border-[#3c3043] dark:bg-[#211928]">
          <dl className="grid divide-y divide-[#e5dce8] sm:grid-cols-2 sm:divide-x sm:divide-y-0 dark:divide-[#3c3043]">
            <div className="flex items-center gap-4 p-4 sm:p-5">
              <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#f8eed8] text-[#765219] dark:bg-[#3a2f1b] dark:text-[#f5d38f]"><span className="material-symbols-outlined text-[1.3rem]">payments</span></span>
              <div className="grow">
                <dt className="text-sm font-semibold">Menunggu Pembayaran</dt>
                <dd className="mt-0.5 text-2xl leading-tight font-semibold tabular-nums">{data?.waiting ?? "—"}</dd>
              </div>
            </div>
            <div className="flex items-center gap-4 p-4 sm:p-5">
              <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#e4efe8] text-[#355b49] dark:bg-[#20372f] dark:text-[#afddc5]"><span className="material-symbols-outlined text-[1.3rem]">local_shipping</span></span>
              <div className="grow">
                <dt className="text-sm font-semibold">Siap Dikirim</dt>
                <dd className="mt-0.5 text-2xl leading-tight font-semibold tabular-nums">{data?.ready ?? "—"}</dd>
              </div>
              <Link href="/ready-to-ship" className={`inline-flex min-h-10 items-center gap-1 rounded-md px-1 text-xs font-semibold text-[#613a65] hover:underline dark:text-[#e5bce5] ${focusRing}`}>
                Antrean Pengiriman
                <span aria-hidden="true" className="material-symbols-outlined text-base">chevron_right</span>
              </Link>
            </div>
          </dl>
        </section>

        <section aria-labelledby="recent-orders" className="rounded-xl border border-[#e5dce8] bg-white dark:border-[#3c3043] dark:bg-[#211928]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eee8ef] px-4 py-3.5 sm:px-5 dark:border-[#382d3d]">
            <h2 id="recent-orders" className="text-base font-bold">Pesanan Terbaru</h2>
            <Link href="/orders" className={`inline-flex min-h-8 items-center gap-1 rounded-md px-1 text-xs font-semibold text-[#613a65] hover:underline dark:text-[#e5bce5] ${focusRing}`}>
              Semua Pesanan
              <span aria-hidden="true" className="material-symbols-outlined text-base">chevron_right</span>
            </Link>
          </div>
          {loadFailed ? (
            <div role="alert" className="flex flex-wrap items-center gap-3 p-5 text-sm">
              <p>Ringkasan pesanan belum dapat dimuat.</p>
              <button type="button" className={`rounded-sm font-semibold text-[#613a65] underline underline-offset-4 dark:text-[#e5bce5] ${focusRing}`} onClick={() => { setLoadFailed(false); setAttempt(value => value + 1); }}>
                Coba lagi
              </button>
            </div>
          ) : !data ? (
            <p role="status" className="p-5 text-sm text-[#685b6b] dark:text-[#c9bdcd]">Memuat ringkasan pesanan…</p>
          ) : data.recent.length ? (
            <ul className="divide-y divide-[#eee8ef] dark:divide-[#382d3d]">
              {data.recent.map(order => {
                const name = order.customer?.name || "Pelanggan tidak tersedia";
                const status = statusBadge(order.status);
                return (
                  <li key={order.id}>
                    <Link href={`/orders/${encodeURIComponent(order.id)}/edit`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 text-sm hover:bg-[#f9f6fa] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#a8456f] sm:grid-cols-[minmax(0,1fr)_auto_auto_1.25rem] sm:gap-x-6 sm:px-5 dark:hover:bg-[#2b2132]">
                      <div className="flex min-w-0 items-center gap-3">
                        <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-[#f1e8f2] text-xs font-bold text-[#613a65] dark:bg-[#3b2c43] dark:text-[#e5bce5]">{name.trim().charAt(0).toUpperCase()}</span>
                        <span className="min-w-0">
                          <span className="block truncate font-semibold">{name}</span>
                          <span className="block text-xs text-[#685b6b] dark:text-[#c9bdcd]">#{order.id.slice(0, 8).toUpperCase()}</span>
                        </span>
                      </div>
                      <span className={`justify-self-end rounded-full px-2 py-1 text-right text-[11px] leading-tight font-semibold sm:justify-self-start ${status.color}`}>{status.label}</span>
                      {typeof order.totalPrice === "number" && <span className="pl-12 text-xs font-semibold tabular-nums sm:pl-0 sm:text-right">{money.format(order.totalPrice)}</span>}
                      <span aria-hidden="true" className="material-symbols-outlined col-start-2 justify-self-end text-lg text-[#685b6b] sm:col-start-4 sm:row-start-1 dark:text-[#c9bdcd]">chevron_right</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : <p className="p-5 text-sm text-[#685b6b] dark:text-[#c9bdcd]">Belum ada pesanan.</p>}
        </section>
      </div>
    </div>
  );
}
