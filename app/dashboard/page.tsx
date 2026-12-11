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
    <div className="flex min-h-0 flex-1 flex-col bg-[#fbfbfa] dark:bg-[#0c0d0f]">
      <header className="flex min-h-16 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#eaeaea] bg-white py-2 pl-14 pr-3 md:px-6 dark:border-slate-800 dark:bg-[#141517]">
        <h1 className="text-sm font-bold uppercase font-technical">Dashboard</h1>
        <Link href="/orders/new" className={`inline-flex min-h-9 items-center gap-1.5 rounded-[6px] bg-[#111111] px-3 text-xs font-bold uppercase font-technical text-white hover:bg-[#333333] dark:bg-[#f3f3f3] dark:text-[#111111] dark:hover:bg-slate-200 ${focusRing}`}>
          <span aria-hidden="true" className="material-symbols-outlined text-base">add</span>
          Buat Pesanan
        </Link>
      </header>
      <div className="flex-1 space-y-4 overflow-auto p-3.5 pb-10 sm:p-6">
        <nav aria-label="Akses cepat" className="flex flex-wrap gap-2">
          <Link href="/customers" className={`inline-flex min-h-9 items-center gap-1.5 rounded-[6px] border border-[#eaeaea] bg-white px-3 text-xs font-semibold hover:bg-[#f5f5f5] dark:border-slate-800 dark:bg-[#141517] dark:hover:bg-slate-800 ${focusRing}`}>
            <span aria-hidden="true" className="material-symbols-outlined text-base text-slate-500 dark:text-slate-400">group</span>
            Kelola Pelanggan
          </Link>
        </nav>

        <section aria-label="Ringkasan pesanan" className="overflow-hidden rounded-[8px] border border-[#eaeaea] bg-white dark:border-[#1e293b] dark:bg-[#141517]">
          <dl className="grid divide-y divide-[#eaeaea] sm:grid-cols-2 sm:divide-x sm:divide-y-0 dark:divide-[#1e293b]">
            <div className="flex items-center gap-4 p-4 sm:p-5">
              <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-[6px] bg-[#fef3c7] text-[#92400e] dark:bg-[#451a03] dark:text-[#fcd34d]"><span className="material-symbols-outlined text-[1.3rem]">payments</span></span>
              <div className="grow">
                <dt className="text-sm font-semibold">Menunggu Pembayaran</dt>
                <dd className="mt-0.5 text-2xl leading-tight font-bold font-technical tabular-nums">{data?.waiting ?? "—"}</dd>
              </div>
            </div>
            <div className="flex items-center gap-4 p-4 sm:p-5">
              <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-[6px] bg-[#d1fae5] text-[#065f46] dark:bg-[#022c22] dark:text-[#6ee7b7]"><span className="material-symbols-outlined text-[1.3rem]">local_shipping</span></span>
              <div className="grow">
                <dt className="text-sm font-semibold">Siap Dikirim</dt>
                <dd className="mt-0.5 text-2xl leading-tight font-bold font-technical tabular-nums">{data?.ready ?? "—"}</dd>
              </div>
              <Link href="/ready-to-ship" className={`inline-flex min-h-10 items-center gap-1 rounded-md px-1 text-xs font-semibold text-[#1f6c9f] hover:underline dark:text-[#6cb6e4] ${focusRing}`}>
                Antrean Pengiriman
                <span aria-hidden="true" className="material-symbols-outlined text-base">chevron_right</span>
              </Link>
            </div>
          </dl>
        </section>

        <section aria-labelledby="recent-orders" className="rounded-[8px] border border-[#eaeaea] bg-white dark:border-[#1e293b] dark:bg-[#141517]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#f1f1f1] px-4 py-3.5 sm:px-5 dark:border-[#1e293b]">
            <h2 id="recent-orders" className="text-xs font-bold uppercase font-technical">Pesanan Terbaru</h2>
            <Link href="/orders" className={`inline-flex min-h-8 items-center gap-1 rounded-md px-1 text-xs font-semibold text-[#1f6c9f] hover:underline dark:text-[#6cb6e4] ${focusRing}`}>
              Semua Pesanan
              <span aria-hidden="true" className="material-symbols-outlined text-base">chevron_right</span>
            </Link>
          </div>
          {loadFailed ? (
            <div role="alert" className="flex flex-wrap items-center gap-3 p-5 text-sm">
              <p>Ringkasan pesanan belum dapat dimuat.</p>
              <button type="button" className={`rounded-sm font-semibold text-[#1f6c9f] underline underline-offset-4 dark:text-[#6cb6e4] ${focusRing}`} onClick={() => { setLoadFailed(false); setAttempt(value => value + 1); }}>
                Coba lagi
              </button>
            </div>
          ) : !data ? (
            <p role="status" className="p-5 text-sm text-[#64748b] dark:text-[#94a3b8]">Memuat ringkasan pesanan…</p>
          ) : data.recent.length ? (
            <ul className="divide-y divide-[#f1f1f1] dark:divide-[#1e293b]">
              {data.recent.map(order => {
                const name = order.customer?.name || "Pelanggan tidak tersedia";
                const status = statusBadge(order.status);
                return (
                  <li key={order.id}>
                    <Link href={`/orders/${encodeURIComponent(order.id)}/edit`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-4 py-3 text-sm hover:bg-[#f9f9f8] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#1f6c9f] sm:grid-cols-[minmax(0,1fr)_auto_auto_1.25rem] sm:gap-x-6 sm:px-5 dark:hover:bg-[#1c1d1f]">
                      <div className="flex min-w-0 items-center gap-3">
                        <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-[#f5f5f5] text-xs font-bold text-[#1f6c9f] dark:bg-[#1e293b] dark:text-[#6cb6e4]">{name.trim().charAt(0).toUpperCase()}</span>
                        <span className="min-w-0">
                          <span className="block truncate font-semibold">{name}</span>
                          <span className="block text-xs text-[#64748b] dark:text-[#94a3b8]">#{order.id.slice(0, 8).toUpperCase()}</span>
                        </span>
                      </div>
                      <span className={`justify-self-end rounded-full px-2 py-1 text-right text-[11px] leading-tight font-semibold sm:justify-self-start ${status.color}`}>{status.label}</span>
                      {typeof order.totalPrice === "number" && <span className="pl-12 text-xs font-semibold tabular-nums sm:pl-0 sm:text-right">{money.format(order.totalPrice)}</span>}
                      <span aria-hidden="true" className="material-symbols-outlined col-start-2 justify-self-end text-lg text-[#64748b] sm:col-start-4 sm:row-start-1 dark:text-[#94a3b8]">chevron_right</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : <p className="p-5 text-sm text-[#64748b] dark:text-[#94a3b8]">Belum ada pesanan.</p>}
        </section>
      </div>
    </div>
  );
}
