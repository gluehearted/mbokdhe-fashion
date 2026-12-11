"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import CustomerForm, { type Customer } from "@/components/forms/CustomerForm";
import { MAX_MONEY, ORDER_STATUSES } from "@/lib/crm/contracts";

const currency = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const fieldClass = "block w-full rounded-[6px] border border-[#eaeaea] bg-white p-2.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#1f6c9f] dark:border-slate-700 dark:bg-[#1c1d1f]";
const buttonClass = "inline-flex min-h-9 items-center rounded-[6px] border border-[#eaeaea] bg-[#f5f5f5] px-3 py-1.5 text-xs font-bold hover:bg-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1f6c9f] dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700";
const cardClass = "min-w-0 space-y-4 rounded-[8px] border border-[#eaeaea] bg-white p-4 shadow-[0_2px_8px_rgba(0,0,0,0.01)] sm:p-5 dark:border-slate-800 dark:bg-[#141517]";
const titleClass = "border-b border-[#eaeaea] pb-3 text-xs font-bold uppercase font-technical dark:border-slate-800";
const submitClass = "w-full rounded-[6px] bg-[#111111] px-4 py-3 text-xs font-bold uppercase font-technical text-white hover:bg-[#333333] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1f6c9f] disabled:opacity-50 dark:bg-white dark:text-black dark:hover:bg-slate-200";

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
  products?: { id: string }[];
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
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchPending, setSearchPending] = useState(false);
  const searchBox = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const searchResults = useRef<HTMLDivElement>(null);
  const [customerModal, setCustomerModal] = useState(false);
  const [subtotal, setSubtotal] = useState("");
  const [shippingOverride, setShippingOverride] = useState<string | null>(null);
  const [status, setStatus] = useState("Menunggu");
  const [dp, setDp] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [outcomeUnknown, setOutcomeUnknown] = useState(false);
  const pending = useRef<{ body: string; key: string } | null>(null);
  const submitLock = useRef(false);

  const historical = Boolean(saved && (saved.merchandiseSubtotal == null || saved.products?.length));
  const usesSnapshot = Boolean(saved && customer?.id === saved.customer?.id);
  const courier = usesSnapshot ? saved?.shippingCourier : customer?.courier?.trim();
  const defaultShipping = usesSnapshot ? saved?.shippingCost : customer?.shippingCost;
  const shippingCost = shippingOverride == null || !validMoney(shippingOverride) ? defaultShipping : Number(shippingOverride);
  const goodsTotal = Number(subtotal) || 0;
  const total = goodsTotal + (shippingCost ?? 0);
  const locked = submitting || outcomeUnknown;
  const showCustomerPicker = !historical && !customer;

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
        setSubtotal(String(order.merchandiseSubtotal ?? Math.max(0, order.totalPrice - (order.shippingCost ?? 0))));
        setShippingOverride(null);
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
    if (!showCustomerPicker || !searchOpen || locked || loading) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ search: search.trim(), page: "1", limit: search.trim() ? "20" : "10" });
        const response = await fetch(`/api/customers?${params}`, { signal: controller.signal });
        const result = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok || !result.success) throw new Error();
        setResults(result.data);
      } catch {
        if (!controller.signal.aborted) setSearchError("Daftar pelanggan gagal dimuat. Coba cari kembali.");
      } finally {
        if (!controller.signal.aborted) setSearchPending(false);
      }
    }, search.trim() ? 200 : 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [search, showCustomerPicker, searchOpen, locked, loading]);

  useEffect(() => {
    if (!searchOpen) return;
    function closeOutside(event: PointerEvent) {
      if (!searchBox.current?.contains(event.target as Node)) setSearchOpen(false);
    }
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [searchOpen]);

  function openSearch() {
    if (searchOpen) return;
    setSearchError("");
    setSearchPending(true);
    setSearchOpen(true);
  }

  function updateSearch(value: string) {
    setSearchError("");
    setSearchPending(true);
    setResults([]);
    setSearch(value);
    setSearchOpen(true);
  }

  function selectCustomer(value: Customer) {
    setCustomer(value);
    setShippingOverride(null);
    setSearch("");
    setResults([]);
    setSearchOpen(false);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitLock.current || (orderId && !saved)) return;
    if (!outcomeUnknown) {
      if (!historical && (!saved || !usesSnapshot) && (!customer || !courier || defaultShipping == null || defaultShipping < 0)) {
        setError("Pilih pelanggan dengan ekspedisi dan ongkir yang lengkap.");
        return;
      }
      if (!validMoney(subtotal) || total > MAX_MONEY) {
        setError("Masukkan total harga barang dalam rupiah bulat yang valid.");
        return;
      }
      if (shippingOverride != null && !validMoney(shippingOverride)) {
        setError("Masukkan ongkir dalam rupiah bulat yang valid.");
        return;
      }
      const subtotalBefore = saved?.merchandiseSubtotal ?? Math.max(0, (saved?.totalPrice ?? 0) - (saved?.shippingCost ?? 0));
      const shippingChanged = shippingOverride != null && Number(shippingOverride) !== defaultShipping;
      const unchangedLegacyDp = historical && saved?.status === "DP" && total === saved.totalPrice && Number(dp) === saved.dpAmount;
      if (status === "DP" && !unchangedLegacyDp && (!validMoney(dp) || Number(dp) <= 0 || Number(dp) >= total)) {
        setError("Nominal DP harus positif dan lebih kecil dari total tagihan.");
        return;
      }
      const data = {
        mode: orderId ? "summary" : "simple",
        ...(saved ? { expectedUpdatedAt: saved.updatedAt } : {}),
        ...(status !== saved?.status ? { status } : {}),
        ...(status === "DP" && !unchangedLegacyDp ? { dpAmount: Number(dp) } : {}),
        ...(!saved || goodsTotal !== subtotalBefore || shippingChanged ? { merchandiseSubtotal: goodsTotal } : {}),
        ...(shippingChanged ? { shippingCostOverride: Number(shippingOverride) } : {}),
        ...(!historical && !usesSnapshot ? { customerId: customer?.id, courier, shippingCost: defaultShipping } : {}),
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
        updateSearch(customer.name);
        setCustomer(null);
      }
    } catch {
      setOutcomeUnknown(!orderId);
      setError(orderId ? "Hasil simpan belum pasti. Muat ulang pesanan untuk memeriksa." : "Hasil simpan belum pasti. Coba lagi dengan data yang sama.");
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col overflow-hidden">
      <header className="flex min-h-16 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#eaeaea] bg-white py-2 pl-14 pr-3 md:px-6 dark:border-slate-800 dark:bg-[#141517]">
        <h1 className="text-sm font-bold uppercase font-technical">
          {orderId ? `Edit Pesanan #${orderId.slice(0, 8).toUpperCase()}` : "Buat Pesanan Baru"}
        </h1>
        <Link href="/orders" className={buttonClass}>Kembali ke Pesanan</Link>
      </header>

      <div className="flex-1 overflow-auto px-3.5 pb-20 pt-4 sm:p-6 sm:pb-20">
        <div className="mx-auto max-w-6xl">
          {error && <p role="alert" className="mb-4 rounded-[6px] border border-red-200 bg-red-50 p-3 text-sm text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-200">{error}</p>}
          {loading ? <p role="status" className="py-8 text-center text-sm text-slate-600 dark:text-slate-300">Memuat pesanan…</p> :
            (!orderId || saved) && (
              <form onSubmit={submit}>
                <fieldset disabled={locked} className="grid min-w-0 gap-4 lg:grid-cols-12 lg:gap-6">
                  <div className="min-w-0 space-y-4 lg:col-span-7">
                    <section className={cardClass}>
                      <div className={`flex flex-wrap items-center justify-between gap-2 ${titleClass}`}>
                        <h2>Pelanggan</h2>
                        {!historical && <button type="button" className="text-xs font-bold normal-case text-[#1f6c9f] hover:underline focus-visible:outline-2 dark:text-sky-300" onClick={() => setCustomerModal(true)}>Tambah Pelanggan</button>}
                      </div>
                      {customer && (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-[#111111] bg-white p-3 shadow-sm dark:border-slate-400 dark:bg-[#141517]">
                          <div className="flex min-w-0 items-center gap-3">
                            <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-[#111111] text-xs font-bold text-white dark:bg-white dark:text-black">{customer.name.slice(0, 1).toUpperCase()}</span>
                            <div className="min-w-0">
                              <p className="flex flex-wrap items-baseline gap-x-2 text-xs font-bold"><span>{customer.name}</span><span className="break-all text-[10px] text-slate-500 font-technical dark:text-slate-400">#{customer.id.toUpperCase()}</span></p>
                              <p className="mt-0.5 text-[10px] text-slate-600 font-technical dark:text-slate-300">WA: {customer.whatsapp || "—"}{customer.domisili ? ` · ${customer.domisili}` : ""}</p>
                            </div>
                          </div>
                          {!historical && <button type="button" className={buttonClass} onClick={() => { setCustomer(null); updateSearch(""); }}>Ganti Pelanggan</button>}
                        </div>
                      )}
                      {showCustomerPicker && (
                        <div
                          ref={searchBox}
                          className="relative"
                          onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setSearchOpen(false); }}
                          onKeyDown={event => {
                            if (event.key === "Escape") {
                              searchInput.current?.focus();
                              setSearchOpen(false);
                              event.preventDefault();
                            }
                          }}
                        >
                          <label className="sr-only" htmlFor="order-customer">Cari pelanggan</label>
                          <div className="relative">
                            <span aria-hidden="true" className="material-symbols-outlined pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-base text-slate-500">search</span>
                            <input
                              ref={searchInput}
                              id="order-customer"
                              value={search}
                              autoComplete="off"
                              onFocus={openSearch}
                              onClick={openSearch}
                              onChange={event => updateSearch(event.target.value)}
                              onKeyDown={event => {
                                if (event.key === "Enter") event.preventDefault();
                                if (event.key === "ArrowDown") {
                                  event.preventDefault();
                                  if (!searchOpen) openSearch();
                                  else searchResults.current?.querySelector("button")?.focus();
                                }
                              }}
                              className={`${fieldClass} py-2.5 pr-9 pl-9 text-xs`}
                              placeholder="Ketik nama pelanggan, nomor WA, atau domisili..."
                            />
                            {search && <button type="button" aria-label="Hapus pencarian" className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800" onClick={() => { searchInput.current?.focus(); updateSearch(""); }}>
                              <span aria-hidden="true" className="material-symbols-outlined text-base">close</span>
                            </button>}
                          </div>
                          {searchOpen && (
                            <div ref={searchResults} className="absolute inset-x-0 z-30 mt-1 max-h-64 overflow-auto rounded-[8px] border border-[#eaeaea] bg-white shadow-[0_8px_24px_rgba(0,0,0,0.12)] dark:border-slate-800 dark:bg-[#141517]">
                              {searchPending ? <p role="status" className="p-3 text-xs text-slate-500 dark:text-slate-400">Mencari pelanggan…</p> :
                                searchError ? <p role="status" className="p-3 text-xs text-slate-500 dark:text-slate-400">{searchError}</p> :
                                  !results.length ? (
                                    <div className="space-y-2 p-4 text-center text-xs">
                                      <p>Pelanggan tidak ditemukan.</p>
                                      <button type="button" className="font-semibold text-[#1f6c9f] hover:underline dark:text-sky-300" onClick={() => { setSearchOpen(false); setCustomerModal(true); }}>Tambah Pelanggan Baru</button>
                                    </div>
                                  ) : (
                                    <ul className="divide-y divide-[#f1f1f1] dark:divide-slate-800">
                                      {results.map(item => <li key={item.id}>
                                        <button type="button" className="flex w-full items-center justify-between gap-2 p-3 text-left text-xs hover:bg-[#f9f9f8] focus-visible:bg-[#e1f3fe] dark:hover:bg-[#1c1d1f] dark:focus-visible:bg-slate-800" onClick={() => selectCustomer(item)}>
                                          <span className="min-w-0">
                                            <span className="flex flex-wrap gap-x-2 font-bold"><span>{item.name}</span><span className="break-all text-[10px] text-[#1f6c9f] font-technical dark:text-sky-300">#{item.id.toUpperCase()}</span></span>
                                            <span className="mt-0.5 block text-[10px] text-slate-600 font-technical dark:text-slate-300">WA: {item.whatsapp || "—"}{item.domisili ? ` · ${item.domisili}` : ""}{item.courier ? ` · ${item.courier}` : ""}</span>
                                          </span>
                                          <span aria-hidden="true" className="shrink-0 text-[10px] font-bold uppercase text-slate-500 font-technical dark:text-slate-400">Pilih</span>
                                        </button>
                                      </li>)}
                                    </ul>
                                  )}
                            </div>
                          )}
                        </div>
                      )}
                    </section>

                    <section className={cardClass}>
                      <h2 className={titleClass}>Nilai Pesanan</h2>
                      <label className="block space-y-1 text-sm">
                        <span>Total harga barang</span>
                        <input required inputMode="numeric" value={subtotal} onChange={event => setSubtotal(event.target.value)} className={fieldClass} />
                      </label>
                    </section>
                    <section className={cardClass}>
                      <h2 className={titleClass}>Ekspedisi &amp; Ongkos Kirim</h2>
                      <dl className="grid grid-cols-2 gap-3 rounded-[6px] bg-[#f5f5f5] p-3 text-sm dark:bg-[#1c1d1f]">
                        <div className="min-w-0"><dt className="text-xs text-slate-600 dark:text-slate-300">Ekspedisi</dt><dd className="mt-1 font-semibold wrap-break-word">{courier || "—"}</dd></div>
                        <div className="min-w-0">
                          <dt className="text-xs text-slate-600 dark:text-slate-300">{orderId ? <label htmlFor="order-shipping-cost">Ongkir</label> : "Ongkir"}</dt>
                          <dd className="mt-1 font-semibold">{orderId ? (
                            <input id="order-shipping-cost" required={defaultShipping != null} inputMode="numeric" className={fieldClass}
                              value={shippingOverride ?? (defaultShipping == null ? "" : String(defaultShipping))}
                              onChange={event => setShippingOverride(event.target.value)} />
                          ) : shippingCost != null ? currency.format(shippingCost) : "—"}</dd>
                        </div>
                      </dl>
                    </section>
                  </div>

                  <div className="min-w-0 space-y-4 lg:col-span-5">
                    <section className={cardClass}>
                      <h2 className={titleClass}>Status Pesanan &amp; Catatan</h2>
                      <label className="block space-y-1 text-sm">Status pesanan
                        <select className={fieldClass} value={status} onChange={event => setStatus(event.target.value)}>
                          {!ORDER_STATUSES.some(value => value === status) && <option value={status}>{status}</option>}
                          {ORDER_STATUSES.map(value => <option key={value} value={value}>{statusLabels[value]}</option>)}
                        </select>
                      </label>
                      {status === "DP" && <label className="block space-y-1 text-sm">Nominal DP
                        <input required inputMode="numeric" className={fieldClass} value={dp} onChange={event => setDp(event.target.value)} />
                      </label>}
                      <label className="block space-y-1 text-sm">Catatan pesanan
                        <textarea className={fieldClass} rows={3} maxLength={2000} value={notes} onChange={event => setNotes(event.target.value)} />
                      </label>
                    </section>

                    <section className={cardClass}>
                      <h2 className={titleClass}>Ringkasan Tagihan</h2>
                      <dl className="space-y-2 text-sm">
                        <div className="flex justify-between gap-3"><dt className="text-slate-600 dark:text-slate-300">Subtotal barang</dt><dd className="tabular-nums">{currency.format(goodsTotal)}</dd></div>
                        <div className="flex justify-between gap-3"><dt className="text-slate-600 dark:text-slate-300">Ongkir</dt><dd className="tabular-nums">{shippingCost == null ? "—" : currency.format(shippingCost)}</dd></div>
                        <div className="flex items-baseline justify-between gap-3 border-t border-[#eaeaea] pt-2 font-bold dark:border-slate-800"><dt>Total tagihan</dt><dd className="text-xl tabular-nums">{currency.format(total)}</dd></div>
                        {status === "DP" && <div className="flex justify-between gap-3 text-[#1f6c9f] dark:text-sky-300"><dt>Sisa tagihan</dt><dd className="font-semibold tabular-nums">{currency.format(Math.max(0, total - (Number(dp) || 0)))}</dd></div>}
                      </dl>
                      {!outcomeUnknown && <button type="submit" className={submitClass}>{submitting ? "Menyimpan…" : orderId ? "Simpan Perubahan Pesanan" : "Simpan Pesanan"}</button>}
                    </section>
                  </div>
                </fieldset>
                {outcomeUnknown && <div className="mt-4 flex flex-wrap items-center gap-3">
                  <button type="submit" disabled={submitting} className={`${submitClass} max-w-44`}>{submitting ? "Memeriksa…" : "Coba Lagi"}</button>
                  <Link href="/orders" className={buttonClass}>Lihat Daftar Pesanan</Link>
                </div>}
              </form>
            )}
        </div>
      </div>
      {customerModal && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Tambah Pelanggan">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-lg bg-white p-4 dark:bg-[#141517]">
            <CustomerForm showExtendedFields onCancel={() => setCustomerModal(false)} onSubmitSuccess={value => { selectCustomer(value); setCustomerModal(false); }} />
          </div>
        </div>
      )}
    </div>
  );
}
