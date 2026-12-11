const rupiah = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });

export function formatWhatsAppNumber(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("0")) return "62" + digits.slice(1);
  if (digits.startsWith("8")) return "62" + digits;
  return digits;
}

export function whatsappOrderLabel(phone: string, quantity: number, merchandiseSubtotal: number, shippingCost: number) {
  const number = formatWhatsAppNumber(phone);
  if (!/^[1-9]\d{6,14}$/.test(number) || !Number.isSafeInteger(quantity) || quantity < 1) return null;

  const message = [
    "Detail Pesanan",
    `Jumlah tas: ${quantity}`,
    `Total harga barang: ${rupiah.format(merchandiseSubtotal)}`,
    `Ongkos kirim: ${rupiah.format(shippingCost)}`,
  ].join("\n");
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}
