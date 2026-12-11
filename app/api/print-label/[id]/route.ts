import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { CrmError } from "@/lib/crm/contracts";
import { failure, requireStaff } from "@/lib/crm/request";
import { issueLabelGrant, validLabelGrant } from "@/lib/crm/label-grant";
import { shippingLabel } from "@/lib/crm/shipping-label";

type Context = { params: Promise<{ id: string }> };
const privateHeaders = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };
const printerHeaders = { ...privateHeaders, "Access-Control-Allow-Origin": "*" };
const separator = "--------------------------------";
const textItem = (content: string, bold = 0, align = 0) => ({ type: 0, content, bold, align, format: 0 });
const escapeLabel = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r?\n/g, "<br />");

export async function POST(request: Request, { params }: Context) {
  try {
    const { supabase } = await requireStaff(request);
    const { id } = await params;
    const secret = process.env.PRINT_LABEL_SECRET || process.env.CRON_SECRET;
    if (!secret || !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new CrmError("Cetak thermal belum dikonfigurasi.", 503);

    const { data, error } = await supabase.from("orders").select("id").eq("id", id).maybeSingle();
    if (error) throw error;
    if (!data) throw new CrmError("Pesanan tidak ditemukan.", 404);
    return NextResponse.json({ success: true, grant: issueLabelGrant(secret, id) }, { headers: privateHeaders });
  } catch (error) {
    return failure(error, "Izin cetak label belum dapat dibuat.");
  }
}

export async function GET(request: Request, { params }: Context) {
  const { id } = await params;
  const secret = process.env.PRINT_LABEL_SECRET || process.env.CRON_SECRET;
  const grant = new URL(request.url).searchParams.get("grant") || "";
  if (!secret || !validLabelGrant(secret, id, grant)) {
    return NextResponse.json({ "0": textItem("Izin cetak tidak berlaku. Buka kembali dari halaman pesanan.") }, { status: 403, headers: printerHeaders });
  }

  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !serviceKey) return NextResponse.json({ "0": textItem("Cetak thermal belum dikonfigurasi.") }, { status: 503, headers: printerHeaders });
    const supabase = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: order, error } = await supabase.from("orders")
      .select("shippingCourier,notes,customer:customers(name,whatsapp,addressDetail,domisili,courier)")
      .eq("id", id).maybeSingle();
    if (error) throw error;
    const customer = Array.isArray(order?.customer) ? order.customer[0] : order?.customer;
    if (!order || !customer) return NextResponse.json({ "0": textItem("Data penerima tidak ditemukan.") }, { status: 404, headers: printerHeaders });

    const label = shippingLabel({ ...order, customer });
    const items = [
      { type: 1, path: "https://csoeufwcicpbecqzffyu.supabase.co/storage/v1/object/public/assets/logo_mbokdhe.png", align: 1 },
      textItem(separator, 0, 1),
      textItem(`Ekspedisi: ${escapeLabel(label.courier.toUpperCase())}`),
      textItem(" "),
      textItem("KEPADA (PENERIMA):", 1),
      textItem(label.recipient.map(escapeLabel).join("<br />"), 1),
      ...(label.notes ? [textItem(separator), textItem("CATATAN PESANAN:", 1), textItem(escapeLabel(label.notes))] : []),
    ];
    // Bluetooth Print expects indexed object keys for text and image instructions.
    return NextResponse.json({ ...items }, { headers: printerHeaders });
  } catch {
    return NextResponse.json({ "0": textItem("Label belum dapat dimuat. Coba kembali dari halaman pesanan.") }, { status: 503, headers: printerHeaders });
  }
}
