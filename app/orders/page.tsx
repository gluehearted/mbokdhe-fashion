"use client";

import { useState, useEffect, useCallback, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { TableActionsMenu } from "@/components/TableActionsMenu";
import { useToast } from "@/components/ToastProvider";
import { ConfirmModal } from "@/components/ConfirmModal";

const emptySubscribe = () => () => {};
const getSnapshot = () => true;
const getServerSnapshot = () => false;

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
  customer: Customer;
  status: string;
  shippingCourier?: string | null;
  shippingService?: string | null;
  shippingCost: number;
  dpAmount: number;
  dpDate?: string | null;
  dpForfeited: boolean;
  totalPrice: number;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
  merchandiseSubtotal?: number | null;
}

function parseSafeDate(dateStr: string) {
  if (!dateStr) return new Date();
  let safeStr = dateStr;
  if (!safeStr.includes("T")) safeStr = safeStr.replace(" ", "T");
  if (!safeStr.includes("Z") && !safeStr.includes("+")) safeStr = `${safeStr}Z`;
  return new Date(safeStr);
}

export default function OrdersPage() {
  const router = useRouter();
  const { showToast } = useToast();

  const isMounted = useSyncExternalStore(emptySubscribe, getSnapshot, getServerSnapshot);

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const itemsPerPage = 10;

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setCurrentPage(1);
    }, 500);
    return () => clearTimeout(handler);
  }, [searchInput]);

  const [orderToDelete, setOrderToDelete] = useState<Order | null>(null);
  const [isDeletingOrder, setIsDeletingOrder] = useState(false);

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set("page", String(currentPage));
      params.set("limit", String(itemsPerPage));
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());

      const res = await fetch(`/api/orders?${params.toString()}`);
      const data = await res.json();
      if (data.success) {
        setOrders(data.data || []);
        setTotalCount(data.totalCount || 0);
        setTotalPages(data.totalPages || 1);
      }
    } catch {
      showToast("Gagal memuat data pesanan.", "error");
    } finally {
      setLoading(false);
    }
  }, [currentPage, statusFilter, debouncedSearch, itemsPerPage, showToast]);

  useEffect(() => {
    const timeout = setTimeout(() => void fetchOrders(), 0);
    return () => clearTimeout(timeout);
  }, [fetchOrders]);

  const updateOrderStatus = async (orderId: string, newStatus: string) => {
    try {
      const targetOrder = orders.find(order => order.id === orderId);
      if (!targetOrder) return;
      if (newStatus === "DP") {
        router.push(`/orders/${orderId}/edit?status=DP`);
        return;
      }
      const payload = { mode: "summary", status: newStatus, expectedUpdatedAt: targetOrder.updatedAt };

      const res = await fetch(`/api/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.success) {
        showToast(`Status pesanan #${orderId.slice(0, 8)} berhasil diubah ke '${newStatus}'.`, "success");
        fetchOrders();
      } else {
        showToast(data.error || "Gagal mengubah status pesanan.", "error");
      }
    } catch {
      showToast("Terjadi kesalahan koneksi saat mengubah status pesanan.", "error");
    }
  };

  const handleDeleteOrder = (order: Order) => {
    setOrderToDelete(order);
  };

  const confirmDeleteOrder = async () => {
    if (!orderToDelete) return;
    setIsDeletingOrder(true);
    try {
      const res = await fetch(`/api/orders/${orderToDelete.id}`, { method: "DELETE" });
      const data = await res.json();
      if (data.success) {
        showToast(`Pesanan #${orderToDelete.id.slice(0, 8)} berhasil dihapus.`, "success");
        setOrderToDelete(null);
        fetchOrders();
      } else {
        showToast(data.error || "Gagal menghapus pesanan.", "error");
      }
    } catch {
      showToast("Terjadi kesalahan koneksi saat menghapus pesanan.", "error");
    } finally {
      setIsDeletingOrder(false);
    }
  };

  const generateWhatsappMessage = (o: Order) => {
    const formattedDate = parseSafeDate(o.createdAt).toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Jakarta",
    });

    let statusDesc = o.status.toUpperCase();
    if (o.status === "Menunggu") {
      statusDesc = "MENUNGGU PEMBAYARAN";
    } else if (o.status === "DP") {
      statusDesc = `DP / UANG MUKA (DITERIMA: RP ${o.dpAmount.toLocaleString("id-ID")})`;
    } else if (o.status === "Siap Kirim" || o.status === "Siap Packing") {
      statusDesc = "SIAP KIRIM";
    } else if (o.status === "Dikirim") {
      statusDesc = "DIKIRIM";
    } else if (o.status === "Dibatalkan") {
      statusDesc = "DIBATALKAN";
    } else if (o.status === "Lunas" || o.status === "Selesai") {
      statusDesc = "LUNAS & SELESAI";
    }

    const goods = o.merchandiseSubtotal ?? Math.max(0, o.totalPrice - (o.shippingCost || 0));
    let financialLines = `Total Barang: Rp ${goods.toLocaleString("id-ID")}`;
    financialLines += `\nOngkir (${o.shippingCourier || "Ekspedisi"}): Rp ${(o.shippingCost || 0).toLocaleString("id-ID")}`;

    if (o.dpAmount > 0) {
      financialLines += `\nDP Dibayar: Rp ${o.dpAmount.toLocaleString("id-ID")}`;
      const sisa = Math.max(0, o.totalPrice - o.dpAmount);
      if (sisa > 0) {
        financialLines += `\nSisa Pelunasan: Rp ${sisa.toLocaleString("id-ID")}`;
      }
    }

    return `REKAP PESANAN
----------------------------------
Order ID: #${o.id.slice(0, 8).toUpperCase()}
Tanggal: ${formattedDate}
Status: ${statusDesc}

RINCIAN PEMBAYARAN:
${financialLines}
----------------------------------
TOTAL TAGIHAN: Rp ${o.totalPrice.toLocaleString("id-ID")}
----------------------------------
Pembayaran bisa lewat rek. berikut:
BCA 1671403539
A/N ALRON EBENHAEZER C

BRI 8017 0101 8680 504
A/N ALRON EBENHAEZER C`;
  };

  const handleSendWhatsapp = (o: Order) => {
    if (!o.customer?.whatsapp) {
      showToast("Nomor WhatsApp pelanggan tidak ditemukan.", "error");
      return;
    }

    let waNum = o.customer.whatsapp.replace(/\D/g, "");
    if (waNum.startsWith("0")) {
      waNum = "62" + waNum.slice(1);
    }

    const text = generateWhatsappMessage(o);
    const encoded = encodeURIComponent(text);
    const url = `https://wa.me/${waNum}?text=${encoded}`;
    window.open(url, "_blank");
  };

  const filteredOrders = orders;
  const currentTableData = orders;

  return (
    <div className="flex-1 flex flex-col h-screen w-full overflow-hidden bg-[#fbfbfa] dark:bg-[#0c0d0f] text-[#111111] dark:text-[#f3f3f3] font-ui transition-colors duration-200">
      {/* Top Header Bar */}
      <header className="flex justify-between items-center w-full pl-14 pr-4 md:px-6 h-16 bg-white dark:bg-[#141517] border-b border-[#eaeaea] dark:border-slate-800/80 z-30 sticky top-0 shrink-0 transition-colors">
        <div className="flex flex-col">
          <h1 className="text-sm font-bold text-[#111111] dark:text-[#f3f3f3] tracking-tight uppercase font-technical">
            Pipeline & Rekap Pesanan
          </h1>
          <span className="text-[10px] text-[#787774] dark:text-slate-400 font-technical uppercase mt-0.5 tracking-wider">
            [ Order Pipeline ]
          </span>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/orders/new"
            className="bg-[#111111] hover:bg-[#333333] dark:bg-[#f3f3f3] dark:hover:bg-slate-200 text-white dark:text-[#111111] px-4 py-2 rounded-[6px] font-semibold text-xs uppercase tracking-wider transition-colors active:scale-95 shadow-sm cursor-pointer"
          >
            Buat Pesanan
          </Link>
        </div>
      </header>

      {/* Main Content Area */}
      <div className="flex-1 overflow-auto p-3.5 sm:p-6 bg-[#fbfbfa] dark:bg-[#0c0d0f] w-full pb-8 space-y-4 sm:space-y-6">

        {/* Filter Tabs & Search Bar */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white dark:bg-[#141517] border border-[#eaeaea] dark:border-slate-800/80 p-3.5 sm:p-5 rounded-[8px] shadow-[0_2px_8px_rgba(0,0,0,0.01)]">
          <div className="flex items-center gap-2 overflow-x-auto w-full sm:w-auto pb-1">
            {[
              { label: "Semua Order", value: "ALL" },
              { label: "Keep (Belum Bayar)", value: "Keep (Belum Bayar)" },
              { label: "Keep (Lunas)", value: "Keep (Lunas)" },
              { label: "Menunggu", value: "Menunggu" },
              { label: "DP", value: "DP" },
              { label: "Siap Kirim", value: "Siap Kirim" },
              { label: "Dikirim", value: "Dikirim" },
              { label: "Dibatalkan", value: "Dibatalkan" },
            ].map((tab) => (
              <button
                key={tab.value}
                onClick={() => {
                  setStatusFilter(tab.value);
                  setCurrentPage(1);
                }}
                className={`px-3.5 py-1.5 rounded-[6px] text-xs font-semibold uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer ${
                  statusFilter === tab.value
                    ? "bg-[#111111] text-white dark:bg-[#f3f3f3] dark:text-[#111111] font-bold"
                    : "bg-[#f5f5f5] dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 border border-[#eaeaea] dark:border-slate-800"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto">
            <input
              type="text"
              placeholder="Cari ID, tanggal, nama, atau nomor telepon…"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full sm:w-64 bg-white dark:bg-[#1c1d1f] text-[#111111] dark:text-white text-xs px-3.5 py-2 rounded-[6px] border border-[#eaeaea] dark:border-slate-800 focus:border-[#111111] dark:focus:border-slate-500 focus:outline-none font-technical"
            />
          </div>
        </div>

        {/* Orders Content Area */}
        {loading ? (
          <div className="text-center py-12 text-slate-400 dark:text-slate-500 text-xs font-technical uppercase">[ Loading pesanan... ]</div>
        ) : filteredOrders.length === 0 ? (
          <div className="bg-white dark:bg-[#141517] border border-[#eaeaea] dark:border-slate-800/80 rounded-[8px] p-12 text-center text-slate-400 dark:text-slate-500 text-xs font-technical uppercase">
            Tidak ada data pesanan ditemukan.
          </div>
        ) : (
          /* TABLE VIEW LAYOUT */
          <div className="bg-white dark:bg-[#141517] border border-[#eaeaea] dark:border-slate-800/80 rounded-[8px] overflow-hidden shadow-[0_2px_8px_rgba(0,0,0,0.01)] transition-colors">
            <div className="overflow-x-auto">
              <table className="w-full text-center text-xs text-slate-700 dark:text-slate-300 border-collapse">
                <thead className="bg-[#F9F9F8] dark:bg-slate-900/60 border-b border-[#eaeaea] dark:border-slate-800 text-[10px] text-[#787774] dark:text-slate-400 font-bold uppercase tracking-wider">
                  <tr>
                    <th className="p-4 text-center border-r border-[#eaeaea] dark:border-slate-800">Order ID</th>
                    <th className="p-4 text-center border-r border-[#eaeaea] dark:border-slate-800">Pelanggan</th>
                    <th className="p-4 text-center border-r border-[#eaeaea] dark:border-slate-800">Tanggal</th>
                    <th className="p-4 text-center border-r border-[#eaeaea] dark:border-slate-800">Ekspedisi</th>
                    <th className="p-4 text-center border-r border-[#eaeaea] dark:border-slate-800">Total Price</th>
                    <th className="p-4 text-center border-r border-[#eaeaea] dark:border-slate-800">Status</th>
                    <th className="p-4 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f1f1f1] dark:divide-slate-800 font-technical text-xs text-slate-800 dark:text-slate-200">
                  {currentTableData.map((o) => (
                    <tr key={o.id} className="hover:bg-[#F9F9F8] dark:hover:bg-slate-900/20 transition-colors">
                      <td className="p-4 text-center border-r border-[#eaeaea] dark:border-slate-800 font-bold text-red-600 dark:text-emerald-400">
                        #{o.id.slice(0, 8).toUpperCase()}
                      </td>

                      <td className="p-4 text-center border-r border-[#eaeaea] dark:border-slate-800">
                        {o.customer ? (
                          <div>
                            <p className="font-semibold text-slate-900 dark:text-white">{o.customer.name}</p>
                            <p className="text-[10px] text-slate-400 dark:text-slate-500 font-mono">{o.customer.whatsapp}</p>
                            {o.notes && (
                              <div className="mt-1.5 text-[10px] text-slate-600 dark:text-slate-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 p-1.5 rounded text-left font-sans max-w-xs">
                                <span className="font-bold text-amber-800 dark:text-amber-300 font-technical uppercase">Catatan:</span> {o.notes}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">Pelanggan terhapus</span>
                        )}
                      </td>

                      <td className="p-4 text-center border-r border-[#eaeaea] dark:border-slate-800 font-mono whitespace-nowrap">
                        {isMounted && o.createdAt ? (
                          <>
                            <span className="font-semibold text-slate-900 dark:text-slate-200 block text-[11px]">
                              {parseSafeDate(o.createdAt).toLocaleDateString("id-ID", {
                                day: "numeric",
                                month: "short",
                                year: "numeric",
                                timeZone: "Asia/Jakarta",
                              })}
                            </span>
                            <span className="text-[10px] text-slate-400 dark:text-slate-500 block">
                              {parseSafeDate(o.createdAt).toLocaleTimeString("id-ID", {
                                hour: "2-digit",
                                minute: "2-digit",
                                timeZone: "Asia/Jakarta",
                              })} WIB
                            </span>
                          </>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>

                      <td className="p-4 text-center border-r border-[#eaeaea] dark:border-slate-800 font-mono">
                        <span className="font-bold text-[#111111] dark:text-white block">{o.shippingCourier || "JNE"}</span>
                        <span className="text-[10px] text-slate-400 block mt-0.5">
                          Rp {(o.shippingCost || 0).toLocaleString("id-ID")}
                        </span>
                      </td>

                      <td className="p-4 text-center border-r border-[#eaeaea] dark:border-slate-800 font-mono font-bold text-[#111111] dark:text-white">
                        Rp {o.totalPrice.toLocaleString("id-ID")}
                        {o.dpAmount > 0 && (
                          <span className="block text-[9px] text-[#787774] dark:text-slate-400 font-bold mt-0.5">
                            DP: Rp {o.dpAmount.toLocaleString("id-ID")}
                          </span>
                        )}
                      </td>

                      <td className="p-4 text-center border-r border-[#eaeaea] dark:border-slate-800">
                        <select
                          value={
                            o.status === "Keep"
                              ? o.dpAmount >= o.totalPrice && o.totalPrice > 0
                                ? "Keep (Lunas)"
                                : "Keep (Belum Bayar)"
                              : o.status
                          }
                          onChange={(e) => updateOrderStatus(o.id, e.target.value)}
                          className="bg-white dark:bg-[#1c1d1f] border border-[#eaeaea] dark:border-slate-800 text-[#111111] dark:text-white text-xs font-bold p-1.5 rounded-[6px] focus:border-[#111111] focus:outline-none cursor-pointer w-full"
                        >
                          <option value="Menunggu">Menunggu</option>
                          <option value="Keep (Belum Bayar)">Keep (Belum Bayar)</option>
                          <option value="Keep (Lunas)">Keep (Lunas)</option>
                          <option value="DP">DP (Sebagian)</option>
                          <option value="Siap Kirim">Siap Kirim</option>
                          <option value="Dikirim">Dikirim</option>
                          <option value="Dibatalkan">Dibatalkan</option>
                        </select>
                      </td>

                      <td className="p-4 text-center">
                        <TableActionsMenu
                          items={[
                            {
                              label: "Edit Pesanan",
                              icon: "edit",
                              onClick: () => router.push(`/orders/${o.id}/edit`),
                            },
                            {
                              label: "Kirim Rekap WA",
                              icon: "chat",
                              onClick: () => handleSendWhatsapp(o),
                            },
                            {
                              label: "Tandai Siap Kirim",
                              icon: "task_alt",
                              onClick: () => updateOrderStatus(o.id, "Siap Kirim"),
                            },
                            {
                              label: "Hapus Order",
                              icon: "delete",
                              danger: true,
                              onClick: () => handleDeleteOrder(o),
                            },
                          ]}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Navigasi Pagination */}
            {orders.length > 0 && (
              <div className="flex flex-col sm:flex-row justify-between items-center gap-4 bg-[#fbfbfa] dark:bg-slate-900/60 p-4 border-t border-[#eaeaea] dark:border-slate-800 font-technical uppercase">
                <span className="text-[10px] text-slate-500 dark:text-slate-450">
                  Menampilkan <span className="font-bold text-[#111111] dark:text-white">{(currentPage - 1) * itemsPerPage + 1}</span> -{" "}
                  <span className="font-bold text-[#111111] dark:text-white">
                    {Math.min(currentPage * itemsPerPage, totalCount)}
                  </span>{" "}
                  dari total <span className="font-bold text-[#111111] dark:text-white">{totalCount}</span> order
                </span>

                <div className="flex items-center gap-2 text-xs font-bold">
                  <button
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                    className="px-3 py-1.5 rounded-[6px] bg-[#f5f5f5] dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold transition-colors disabled:opacity-40 disabled:cursor-not-allowed border border-[#eaeaea] dark:border-slate-700 cursor-pointer text-[10px] tracking-wider"
                  >
                    PREV
                  </button>

                  <span className="px-3 py-1.5 bg-white dark:bg-[#141517] text-slate-700 dark:text-slate-300 border border-[#eaeaea] dark:border-slate-800 rounded-[6px] text-[10px]">
                    HAL {currentPage} / {totalPages}
                  </span>

                  <button
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    disabled={currentPage === totalPages}
                    className="px-3 py-1.5 rounded-[6px] bg-[#f5f5f5] dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold transition-colors disabled:opacity-40 disabled:cursor-not-allowed border border-[#eaeaea] dark:border-slate-700 cursor-pointer text-[10px] tracking-wider"
                  >
                    NEXT
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

      </div>

      {/* Confirm Modal Hapus Order */}
      <ConfirmModal
        isOpen={Boolean(orderToDelete)}
        onClose={() => setOrderToDelete(null)}
        onConfirm={confirmDeleteOrder}
        title="Hapus Pesanan Order"
        message={
          orderToDelete ? (
            <div className="space-y-2">
              <p>
                Apakah Anda yakin ingin menghapus pesanan{" "}
                <span className="font-bold text-[#111111] dark:text-white font-technical">
                  #{orderToDelete.id.slice(0, 8).toUpperCase()}
                </span>
                {orderToDelete.customer ? ` untuk pelanggan "${orderToDelete.customer.name}"` : ""}?
              </p>
              <p className="text-[11px] text-[#9F2F2D] dark:text-red-400 font-semibold">
                Pesanan akan dihapus permanen.
              </p>
            </div>
          ) : ""
        }
        confirmText="Ya, Hapus Pesanan"
        cancelText="Batal"
        isLoading={isDeletingOrder}
      />

    </div>
  );
}
