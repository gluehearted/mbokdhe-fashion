"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import CustomerForm, { type Customer } from "@/components/forms/CustomerForm";
import { MAX_MONEY, ORDER_STATUSES } from "@/lib/crm/contracts";

const currency = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const fieldClass = "w-full rounded-md border border-slate-300 bg-white p-2.5 text-sm dark:border-slate-700 dark:bg-[#1c1d1f]";
const buttonClass = "rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-50 dark:border-slate-700";

const statusLabels: Record<(typeof ORDER_STATUSES)[number], string> = {
  Menunggu: "Menunggu Pembayaran",
  "Keep (Belum Bayar)": "Keep Belum Lunas",
  "Keep (Lunas)": "Keep Lunas / Tahan Kirim",
  DP: "DP",
  "Siap Kirim": "Siap Kirim / Lunas",
  Dikirim: "Dikirim",
  Dibatalkan: "Dibatalkan",
};

interface SavedOrder {
  customer: Customer | null;
  status: string;
  shippingCost: number;
  shippingCourier: string | null;
  merchandiseSubtotal: number | null;
  totalPrice: number;
  dpAmount: number;
  notes: string | null;
  updatedAt: string;
}

function validMoney(value: string) {
  return /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) <= MAX_MONEY;
}

export default function OrderForm({ orderId, startDp }: { orderId?: string; startDp?: boolean }) {
  const router = useRouter();
  const [saved, setSaved] = useState<SavedOrder | null>(null);
  const [loading, setLoading] = useState(Boolean(orderId));
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [results, setResults] = useState<Customer[]>([]);
  const [search, setSearch] = useState("");
  const [searchError, setSearchError] = useState("");
  const [customerModal, setCustomerModal] = useState(false);
  const [subtotal, setSubtotal] = useState("");
  const [status, setStatus] = useState("Menunggu");
  const [dp, setDp] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [outcomeUnknown, setOutcomeUnknown] = useState(false);
  const pending = useRef<{ body: string; key: string } | null>(null);
  const submitLock = useRef(false);

  const historical = Boolean(saved && saved.merchandiseSubtotal == null);
  const usesSnapshot = Boolean(saved && customer?.id === saved.customer?.id);
  const courier = usesSnapshot ? saved?.shippingCourier : customer?.courier?.trim();
  const shippingCost = usesSnapshot ? saved?.shippingCost : customer?.shippingCost;
  const goodsTotal = historical ? Math.max(0, (saved?.totalPrice ?? 0) - (shippingCost ?? 0)) : Number(subtotal) || 0;
  const total = historical ? saved?.totalPrice ?? 0 : goodsTotal + (shippingCost ?? 0);
  const locked = submitting || outcomeUnknown;
  const showCustomerPicker = !historical && (!customer || Boolean(search));

  useEffect(() => {
    if (!orderId) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, { signal: controller.signal });
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error(result.error || "Pesanan tidak dapat dimuat.");
        const order: SavedOrder = result.data;
        setSaved(order);
        setCustomer(order.customer);
        setSubtotal(order.merchandiseSubtotal == null ? "" : String(order.merchandiseSubtotal));
        setStatus(startDp ? "DP" : order.status);
        setDp(order.dpAmount ? String(order.dpAmount) : "");
        setNotes(order.notes || "");
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Pesanan tidak dapat dimuat.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [orderId, startDp]);

  useEffect(() => {
    if (!showCustomerPicker || locked || loading) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        setSearchError("");
        const params = new URLSearchParams({ search: search.trim(), page: "1", limit: "20" });
        const response = await fetch(`/api/customers?${params}`, { signal: controller.signal });
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error();
        setResults(result.data);
      } catch {
        if (!controller.signal.aborted) setSearchError("Daftar pelanggan gagal dimuat. Coba cari kembali.");
      }
    }, 200);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [search, showCustomerPicker, locked, loading]);

  function selectCustomer(value: Customer) {
    setCustomer(value);
    setSearch("");
    setResults([]);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitLock.current || (orderId && !saved)) return;
    if (!outcomeUnknown) {
      if (!historical && (!customer || !courier || shippingCost == null || shippingCost < 0)) {
        setError("Pilih pelanggan dengan ekspedisi dan ongkir yang lengkap.");
        return;
      }
      if (!historical && (!validMoney(subtotal) || total > MAX_MONEY)) {
        setError("Masukkan total harga barang dalam rupiah bulat yang valid.");
        return;
      }
      const unchangedLegacyDp = historical && saved?.status === "DP" && Number(dp) === saved.dpAmount;
      if (status === "DP" && !unchangedLegacyDp && (!validMoney(dp) || Number(dp) <= 0 || Number(dp) >= total)) {
        setError("Nominal DP harus positif dan lebih kecil dari total tagihan.");
        return;
      }
      const data = {
        mode: orderId ? "summary" : "simple",
        ...(saved ? { expectedUpdatedAt: saved.updatedAt } : {}),
        ...(status !== saved?.status ? { status } : {}),
        ...(status === "DP" && !unchangedLegacyDp ? { dpAmount: Number(dp) } : {}),
        ...(!historical ? { merchandiseSubtotal: Number(subtotal) } : {}),
        ...(!historical && !usesSnapshot ? { customerId: customer?.id, courier, shippingCost } : {}),
        notes,
      };
      pending.current = { body: JSON.stringify(data), key: orderId ? "" : crypto.randomUUID() };
    }
    const attempt = pending.current;
    if (!attempt) return;
    submitLock.current = true;
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch(orderId ? `/api/orders/${encodeURIComponent(orderId)}` : "/api/orders", {
        method: orderId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", ...(!orderId ? { "Idempotency-Key": attempt.key } : {}) },
        body: attempt.body,
      });
      const result = await response.json();
      if (response.ok && result.success) {
        router.push("/orders");
        return;
      }
      setOutcomeUnknown(!orderId && response.status >= 500);
      setError(result.error || "Pesanan gagal disimpan.");
      if (response.status === 412 && customer) {
        setSearch(customer.name);
        setCustomer(null);
        setResults([]);
      }
    } catch {
      setOutcomeUnknown(!orderId);
      setError(orderId ? "Hasil simpan belum pasti. Muat ulang pesanan untuk memeriksa." : "Hasil simpan belum pasti. Coba lagi dengan data yang sama.");
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  }

  if (loading || (orderId && !saved)) {
    return <div className="p-6 pl-14 md:pl-6" role="status">{loading ? "Memuat pesanan…" : error}</div>;
  }

  return (
    <main className="mx-auto w-full max-w-3xl space-y-5 p-4 pt-14 md:p-6">
      <h1 className="text-xl font-semibold">{orderId ? "Edit Pesanan" : "Buat Pesanan Baru"}</h1>
      {error && <p role="alert" className="rounded-md bg-red-100 p-3 text-sm text-red-900">{error}</p>}
      <form onSubmit={submit} className="space-y-4">
        <fieldset disabled={locked} className="space-y-4">
          <section className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">Pelanggan</h2>
              {!historical && <button type="button" className={buttonClass} onClick={() => setCustomerModal(true)}>Tambah Pelanggan</button>}
            </div>
            {customer && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm">{customer.name} · {customer.whatsapp}{customer.domisili ? ` · ${customer.domisili}` : ""}</p>
                {!historical && <button type="button" className={buttonClass} onClick={() => { setCustomer(null); setSearch(""); }}>Ganti pelanggan</button>}
              </div>
            )}
            {showCustomerPicker && (
              <div className="space-y-2">
                <label className="block text-sm" htmlFor="order-customer">Cari pelanggan</label>
                <input id="order-customer" value={search} onChange={event => { setSearch(event.target.value); setResults([]); }} className={fieldClass} placeholder="Nama atau nomor WhatsApp" />
                {searchError && <p role="status" className="text-sm">{searchError}</p>}
                {!!results.length && <ul className="max-h-48 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
                  {results.map(item => <li key={item.id}><button type="button" className="w-full p-2.5 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => selectCustomer(item)}>{item.name} · {item.whatsapp}</button></li>)}
                </ul>}
              </div>
            )}
          </section>
          <section className="grid gap-4 rounded-lg border border-slate-200 p-4 dark:border-slate-800 sm:grid-cols-2">
            <label className="space-y-1 text-sm sm:col-span-2">Total harga barang
              {historical ? <span className="block font-semibold">{currency.format(goodsTotal)}</span> :
                <input required inputMode="numeric" value={subtotal} onChange={event => setSubtotal(event.target.value)} className={fieldClass} />}
            </label>
            <p className="text-sm">Ekspedisi <strong className="block">{courier || "—"}</strong></p>
            <p className="text-sm">Ongkir <strong className="block">{shippingCost != null ? currency.format(shippingCost) : "—"}</strong></p>
            <p className="text-sm sm:col-span-2">Total tagihan <strong className="block text-xl">{currency.format(total)}</strong></p>
            <label className="space-y-1 text-sm">Status pesanan
              <select className={fieldClass} value={status} onChange={event => setStatus(event.target.value)}>
                {!ORDER_STATUSES.some(value => value === status) && <option value={status}>{status}</option>}
                {ORDER_STATUSES.map(value => <option key={value} value={value}>{statusLabels[value]}</option>)}
              </select>
            </label>
            {status === "DP" && <label className="space-y-1 text-sm">Nominal DP
              <input required inputMode="numeric" className={fieldClass} value={dp} onChange={event => setDp(event.target.value)} />
              <span className="block">Sisa tagihan {currency.format(Math.max(0, total - (Number(dp) || 0)))}</span>
            </label>}
            <label className="space-y-1 text-sm sm:col-span-2">Catatan pesanan
              <textarea className={fieldClass} rows={3} maxLength={2000} value={notes} onChange={event => setNotes(event.target.value)} />
            </label>
          </section>
        </fieldset>
        <div className="flex justify-end gap-2">
          <button type="button" className={buttonClass} disabled={submitting} onClick={() => router.push("/orders")}>{outcomeUnknown ? "Lihat Daftar Pesanan" : "Kembali"}</button>
          <button type="submit" disabled={submitting} className="rounded-md bg-[#111111] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-black">
            {submitting ? "Menyimpan…" : outcomeUnknown ? "Coba Lagi" : "Simpan Pesanan"}
          </button>
        </div>
      </form>
      {customerModal && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Tambah Pelanggan">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-lg bg-white p-4 dark:bg-[#141517]">
            <CustomerForm showExtendedFields onCancel={() => setCustomerModal(false)} onSubmitSuccess={value => { selectCustomer(value); setCustomerModal(false); }} />
          </div>
        </div>
      )}
    </main>
  );
}
