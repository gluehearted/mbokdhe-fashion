"use client";

import { useState, useEffect, useCallback, useMemo, useRef, type FormEvent } from "react";
import { useToast } from "@/components/ToastProvider";
import { ConfirmModal } from "@/components/ConfirmModal";
import { formatWhatsAppNumber, whatsappOrderLabel } from "@/lib/crm/whatsapp-label";

interface Customer {
  id: string;
  name: string;
  whatsapp: string;
  addressDetail: string;
  domisili?: string | null;
}

interface Order {
  id: string;
  customerId: string;
  customer: Customer | null;
  status: string;
  shippingCourier?: string | null;
  shippingService?: string | null;
  shippingCost: number;
  dpAmount: number;
  totalPrice: number;
  merchandiseSubtotal?: number | null;
  products?: { id: string }[];
  notes?: string | null;
  createdAt: string;
}

function generateShippingTemplate(o: Order): string {
  const c = o.customer;
  if (!c) return "";

  const wa = formatWhatsAppNumber(c.whatsapp);
  const rawAddress = c.addressDetail ? c.addressDetail.trim() : "";
  const rawDomisili = c.domisili ? c.domisili.trim() : "";

  return `Nama: ${c.name}
No. WA: ${wa}
Alamat: ${rawAddress.toUpperCase()}
DOMISILI / KOTA: ${rawDomisili.toUpperCase()} (${rawDomisili})
Ekspedisi: ${o.shippingCourier || "JNE"}`;
}

export default function ReadyToShipPage() {
  const { showToast } = useToast();

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [courierFilter, setCourierFilter] = useState("ALL");

  const [labelDraft, setLabelDraft] = useState<{ id: string; quantity: string } | null>(null);
  const [orderToShip, setOrderToShip] = useState<Order | null>(null);
  const [shipping, setShipping] = useState(false);
  const [loadError, setLoadError] = useState("");
  const shippingLock = useRef(false);

  const fetchReadyOrders = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const res = await fetch("/api/orders?status=Siap%20Kirim");
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error();
      setOrders(data.data);
    } catch {
      setLoadError("Daftar pesanan gagal dimuat.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    async function load() {
      if (isMounted) {
        await fetchReadyOrders();
      }
    }
    load();
    return () => {
      isMounted = false;
    };
  }, [fetchReadyOrders]);

  function sendLabel(order: Order, quantity: number) {
    const phone = order.customer?.whatsapp ?? "";
    const shippingCost = order.shippingCost ?? 0;
    const subtotal = order.merchandiseSubtotal ?? Math.max(0, order.totalPrice - shippingCost);
    const link = whatsappOrderLabel(phone, quantity, subtotal, shippingCost);
    if (!link) {
      showToast("Periksa nomor WhatsApp pelanggan dan jumlah tas.", "error");
      return;
    }
    window.open(link, "_blank", "noopener,noreferrer");
    setLabelDraft(null);
  }

  function prepareLabel(order: Order) {
    const phone = formatWhatsAppNumber(order.customer?.whatsapp ?? "");
    if (!/^[1-9]\d{6,14}$/.test(phone)) {
      showToast("Nomor WhatsApp pelanggan belum valid.", "error");
      return;
    }

    const quantity = order.merchandiseSubtotal == null ? order.products?.length ?? 0 : 0;
    if (quantity) sendLabel(order, quantity);
    else setLabelDraft({ id: order.id, quantity: "" });
  }

  function submitLabel(event: FormEvent, order: Order) {
    event.preventDefault();
    if (labelDraft?.id === order.id) sendLabel(order, Number(labelDraft.quantity));
  }

  async function confirmShipment() {
    if (!orderToShip || shippingLock.current) return;
    shippingLock.current = true;
    setShipping(true);
    try {
      const response = await fetch(`/api/orders/${encodeURIComponent(orderToShip.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "summary", ship: true }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || "Status pesanan gagal diperbarui.");
      setOrders(previous => previous.filter(order => order.id !== orderToShip.id));
      setOrderToShip(null);
      showToast("Pesanan berhasil ditandai dikirim.", "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Pesanan belum dikonfirmasi terkirim.", "error");
    } finally {
      shippingLock.current = false;
      setShipping(false);
    }
  }

  const availableCouriers = useMemo(() => {
    const list = Array.from(new Set(orders.map((o) => o.shippingCourier || "JNE"))).filter(Boolean);
    return list;
  }, [orders]);

  const filteredOrders = orders.filter((o) => {
    const matchesSearch =
      o.id.toLowerCase().includes(search.toLowerCase()) ||
      o.customer?.name.toLowerCase().includes(search.toLowerCase()) ||
      o.customer?.whatsapp.includes(search);

    const courier = o.shippingCourier || "JNE";
    const matchesCourier = courierFilter === "ALL" || courier.toLowerCase() === courierFilter.toLowerCase();

    return matchesSearch && matchesCourier;
  });

  return (
    <div className="flex-1 flex flex-col h-screen w-full overflow-hidden bg-[#fbfbfa] dark:bg-[#0c0d0f] text-[#111111] dark:text-[#f3f3f3] font-ui transition-colors duration-200">
      {/* Top Header Bar */}
      <header className="flex justify-between items-center w-full pl-14 pr-4 md:px-6 h-16 bg-white dark:bg-[#141517] border-b border-[#eaeaea] dark:border-slate-800/80 z-30 sticky top-0 shrink-0 transition-colors">
        <div className="flex flex-col">
          <h1 className="text-sm font-bold text-[#111111] dark:text-[#f3f3f3] tracking-tight uppercase font-technical">
            Rekap Pesanan Perlu Dikirim ({filteredOrders.length})
          </h1>
          <span className="text-[10px] text-[#787774] dark:text-slate-400 font-technical uppercase mt-0.5 tracking-wider">
            [ Shipping Queue ]
          </span>
        </div>
      </header>

      {/* Main Content Area */}
      <div className="flex-1 overflow-auto p-3.5 sm:p-6 bg-[#fbfbfa] dark:bg-[#0c0d0f] w-full pb-8 space-y-4 sm:space-y-6">

        {/* Filter Ekspedisi & Search Bar */}
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 bg-white dark:bg-[#141517] border border-[#eaeaea] dark:border-slate-800/80 p-3.5 sm:p-5 rounded-[8px] shadow-[0_2px_8px_rgba(0,0,0,0.01)]">
          {/* Ekspedisi Tabs */}
          <div className="flex items-center gap-2 overflow-x-auto w-full lg:w-auto pb-1">
            <button
              onClick={() => setCourierFilter("ALL")}
              className={`px-3.5 py-1.5 rounded-[6px] text-xs font-semibold uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                courierFilter === "ALL"
                  ? "bg-[#111111] text-white dark:bg-[#f3f3f3] dark:text-[#111111] font-bold"
                  : "bg-[#f5f5f5] dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 border border-[#eaeaea] dark:border-slate-800"
              }`}
            >
              <span>Semua Ekspedisi</span>
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-technical ${courierFilter === "ALL" ? "bg-white/20 text-white dark:bg-black/20 dark:text-[#111111]" : "bg-black/5 dark:bg-white/10"}`}>
                {orders.length}
              </span>
            </button>

            {availableCouriers.map((c) => {
              const count = orders.filter((o) => (o.shippingCourier || "JNE").toLowerCase() === c.toLowerCase()).length;
              return (
                <button
                  key={c}
                  onClick={() => setCourierFilter(c)}
                  className={`px-3.5 py-1.5 rounded-[6px] text-xs font-semibold uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                    courierFilter.toLowerCase() === c.toLowerCase()
                      ? "bg-[#111111] text-white dark:bg-[#f3f3f3] dark:text-[#111111] font-bold"
                      : "bg-[#f5f5f5] dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 border border-[#eaeaea] dark:border-slate-800"
                  }`}
                >
                  <span>{c}</span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-technical ${courierFilter.toLowerCase() === c.toLowerCase() ? "bg-white/20 text-white dark:bg-black/20 dark:text-[#111111]" : "bg-black/5 dark:bg-white/10"}`}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <input
            type="text"
            placeholder="Cari ID pesanan, nama, WA..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full sm:w-64 bg-white dark:bg-[#1c1d1f] text-[#111111] dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 text-xs px-3.5 py-2 rounded-[6px] border border-[#eaeaea] dark:border-slate-800 focus:border-[#111111] dark:focus:border-slate-500 focus:outline-none font-technical"
          />
        </div>

        {/* Cards Grid */}
        {loading ? (
          <div className="text-center py-12 text-slate-400 dark:text-slate-500 text-xs font-technical uppercase">[ Loading pesanan siap dikirim... ]</div>
        ) : loadError ? (
          <p role="alert" className="py-8 text-center text-sm">{loadError} <button type="button" className="underline" onClick={() => void fetchReadyOrders()}>Coba lagi</button></p>
        ) : filteredOrders.length === 0 ? (
          <div className="bg-white dark:bg-[#141517] border border-[#eaeaea] dark:border-slate-800/80 rounded-[8px] p-12 text-center text-slate-400 dark:text-slate-500 text-xs font-technical uppercase">
            Tidak ada pesanan yang perlu dikirim saat ini. Semua pesanan sudah terkirim!
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {filteredOrders.map((o) => {
              const labelText = generateShippingTemplate(o);

              return (
                <div
                  key={o.id}
                  className="bg-white dark:bg-[#141517] border border-[#eaeaea] dark:border-slate-800/80 rounded-[8px] p-5 shadow-[0_2px_8px_rgba(0,0,0,0.01)] hover:shadow-[0_4px_20px_rgba(0,0,0,0.02)] hover:-translate-y-0.5 transition-all duration-200 space-y-4 flex flex-col justify-between"
                >
                  {/* Card Header */}
                  <div className="flex justify-between items-start border-b border-[#eaeaea] dark:border-slate-800/80 pb-3">
                    <div>
                      <span className="font-technical text-xs font-bold text-[#111111] dark:text-[#f3f3f3] block">
                        ORDER ID: #{o.id.slice(0, 8).toUpperCase()}
                      </span>
                      <p className="text-xs text-[#787774] dark:text-slate-400 font-medium mt-0.5">
                        Pelanggan: <strong className="text-[#111111] dark:text-white font-semibold">{o.customer?.name}</strong>
                      </p>
                    </div>

                    <span className="px-2.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-[#111111] text-white dark:bg-white dark:text-[#111111]">
                      {o.status.toUpperCase()}
                    </span>
                  </div>

                  {/* Template Shipping Box Preview */}
                  <div className="space-y-1.5">
                    <pre className="bg-[#fbfbfa] dark:bg-[#1c1d1f] text-[#111111] dark:text-[#f3f3f3] font-technical text-[10px] p-3.5 rounded-[6px] whitespace-pre-wrap leading-relaxed border border-[#eaeaea] dark:border-slate-800">
                      {labelText}
                    </pre>
                  </div>

                  {/* Actions Bar */}
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-[#eaeaea] dark:border-slate-800/80">
                    <a
                      href={`my.bluetoothprint.scheme://https://mbokdhe-fashion.vercel.app/api/print-label/${o.id}`}
                      className="flex-1 py-2 bg-[#111111] hover:bg-[#333333] dark:bg-[#f3f3f3] dark:hover:bg-slate-200 text-white dark:text-[#111111] rounded-[6px] text-xs font-bold uppercase font-technical cursor-pointer flex items-center justify-center gap-1.5 transition-colors border border-[#111111] dark:border-[#f3f3f3]"
                    >
                      <span>Cetak Label Thermal</span>
                    </a>

                    <button
                      type="button"
                      onClick={() => prepareLabel(o)}
                      disabled={!o.customer}
                      className="flex-1 py-2 bg-white hover:bg-[#f5f5f5] dark:bg-[#141517] dark:hover:bg-slate-800 text-[#111111] dark:text-[#f3f3f3] font-bold text-xs rounded-[6px] transition-colors border border-[#eaeaea] dark:border-slate-800 flex items-center justify-center gap-1 cursor-pointer font-technical uppercase"
                    >
                      <span>Kirim Label</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setOrderToShip(o)}
                      className="flex-1 py-2 bg-white hover:bg-[#f5f5f5] dark:bg-[#141517] dark:hover:bg-slate-800 text-[#111111] dark:text-[#f3f3f3] font-bold text-xs rounded-[6px] transition-colors border border-[#eaeaea] dark:border-slate-800 cursor-pointer font-technical uppercase"
                    >
                      Tandai Dikirim
                    </button>
                  </div>

                  {labelDraft?.id === o.id && (
                    <form onSubmit={event => submitLabel(event, o)} className="flex flex-wrap items-end gap-2 rounded-[6px] border border-[#eaeaea] bg-[#fbfbfa] p-3 dark:border-slate-800 dark:bg-[#1c1d1f]">
                      <label className="min-w-24 flex-1 space-y-1 text-xs font-semibold">
                        <span>Jumlah tas</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[1-9][0-9]*"
                          required
                          autoFocus
                          value={labelDraft.quantity}
                          onChange={event => setLabelDraft({ id: o.id, quantity: event.target.value })}
                          className="block w-full rounded-[6px] border border-[#eaeaea] bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#141517]"
                        />
                      </label>
                      <button type="submit" className="rounded-[6px] bg-[#111111] px-3 py-2 text-xs font-bold text-white dark:bg-white dark:text-black">Buka WhatsApp</button>
                      <button type="button" onClick={() => setLabelDraft(null)} className="rounded-[6px] border border-[#eaeaea] px-3 py-2 text-xs font-semibold dark:border-slate-700">Batal</button>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmModal
        isOpen={Boolean(orderToShip)}
        onClose={() => setOrderToShip(null)}
        onConfirm={confirmShipment}
        title="Tandai Dikirim"
        message={`Tandai pesanan #${orderToShip?.id.slice(0, 8) || ""} sebagai dikirim?`}
        isLoading={shipping}
        isDestructive={false}
        confirmText="Tandai Dikirim"
      />
    </div>
  );
}
