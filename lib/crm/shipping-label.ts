interface ShippingLabelOrder {
  customer: {
    name?: string | null;
    whatsapp?: string | null;
    addressDetail?: string | null;
    domisili?: string | null;
    courier?: string | null;
  };
  shippingCourier?: string | null;
  notes?: string | null;
}

export function shippingLabel(order: ShippingLabelOrder) {
  const customer = order.customer;
  let phone = customer.whatsapp?.replace(/\D/g, "") || "";
  if (phone.startsWith("62")) phone = "0" + phone.slice(2);
  else if (phone.startsWith("8")) phone = "0" + phone;

  return {
    courier: order.shippingCourier?.trim() || customer.courier?.trim() || "Ekspedisi",
    recipient: [
      `Nama: ${customer.name?.trim() || "-"}`,
      `No. WA: ${phone || "-"}`,
      `Alamat: ${customer.addressDetail?.trim() || "-"}`,
      `DOMISILI / KOTA: ${customer.domisili?.trim() || "-"}`,
    ],
    notes: order.notes?.trim() || "",
  };
}
