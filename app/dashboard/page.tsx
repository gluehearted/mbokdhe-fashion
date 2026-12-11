"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

interface RecentOrder {
  id: string;
  status: string;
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

const panelClass = "rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#141517]";
const textLinkClass = "text-sm font-medium underline underline-offset-4";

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
    <div className="flex-1 overflow-auto">
      <div className="mx-auto max-w-4xl space-y-5 px-4 pb-8 pt-15 md:p-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-semibold">Dashboard</h1>
          <Link href="/orders/new" className="rounded-md bg-[#111111] px-4 py-2 text-sm font-semibold text-white dark:bg-white dark:text-black">
            Buat Pesanan
          </Link>
        </header>

        <nav aria-label="Akses cepat" className="flex flex-wrap gap-x-5 gap-y-2">
          <Link href="/customers" className={textLinkClass}>Kelola Pelanggan</Link>
          <Link href="/orders" className={textLinkClass}>Semua Pesanan</Link>
          <Link href="/ready-to-ship" className={textLinkClass}>Antrean Pengiriman</Link>
        </nav>

        {loadFailed ? (
          <div role="alert" className={panelClass}>
            <p className="text-sm">Ringkasan pesanan belum dapat dimuat.</p>
            <button type="button" className={`mt-2 ${textLinkClass}`} onClick={() => { setLoadFailed(false); setAttempt(value => value + 1); }}>
              Coba lagi
            </button>
          </div>
        ) : data ? (
          <>
            <dl className="grid gap-3 sm:grid-cols-2">
              <div className={panelClass}>
                <dt className="text-sm text-slate-600 dark:text-slate-300">Menunggu Pembayaran</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums">{data.waiting}</dd>
              </div>
              <div className={panelClass}>
                <dt className="text-sm text-slate-600 dark:text-slate-300">Siap Dikirim</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums">{data.ready}</dd>
              </div>
            </dl>

            <section aria-labelledby="recent-orders" className={panelClass}>
              <h2 id="recent-orders" className="font-semibold">Pesanan Terbaru</h2>
              {data.recent.length ? (
                <ul className="mt-2 divide-y divide-slate-200 dark:divide-slate-800">
                  {data.recent.map(order => (
                    <li key={order.id}>
                      <Link href={`/orders/${encodeURIComponent(order.id)}/edit`} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm hover:underline">
                        <span className="font-medium">{order.customer?.name || "Pelanggan tidak tersedia"} <span className="text-xs text-slate-500 dark:text-slate-400">#{order.id.slice(0, 8).toUpperCase()}</span></span>
                        <span className="text-slate-600 dark:text-slate-300">{order.status === "Menunggu" ? "Menunggu Pembayaran" : order.status}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">Belum ada pesanan.</p>}
            </section>
          </>
        ) : <p role="status" className="text-sm text-slate-600 dark:text-slate-300">Memuat ringkasan pesanan…</p>}
      </div>
    </div>
  );
}
