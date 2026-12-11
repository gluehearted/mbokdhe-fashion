"use client";

import { use } from "react";
import OrderForm from "@/components/forms/OrderForm";

export default function EditOrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ status?: string }>;
}) {
  const { id } = use(params);
  const { status } = use(searchParams);
  return <OrderForm orderId={id} startDp={status === "DP"} />;
}
