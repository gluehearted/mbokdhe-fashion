create or replace function public.crm_update_order_summary(p_id text,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  saved public.orders;
  customer public.customers;
  next_status text;
  next_customer text;
  next_courier text;
  next_shipping integer;
  subtotal integer;
  total bigint;
  payment integer;
  shipping_only boolean:=coalesce(p_payload->'ship'='true'::jsonb,false);
begin
  if not public.crm_has_access() then raise insufficient_privilege; end if;
  select * into saved from public.orders where id=p_id for update;
  if not found then raise sqlstate 'PT404' using message='Pesanan tidak ditemukan.'; end if;
  if shipping_only then
    if saved.status in ('Dikirim','Shipped') then
      return jsonb_build_object('id',saved.id,'status','Dikirim');
    end if;
    if saved.status not in ('Siap Kirim','Siap_Kirim','Siap Packing','Siap_Packing') then
      raise exception 'Pesanan belum siap dikirim. Muat ulang daftar pesanan.';
    end if;
    update public.orders set status='Dikirim',"updatedAt"=now() at time zone 'UTC' where id=p_id;
    update public.products set status='Terjual',"updatedAt"=now() where "orderId"=p_id;
    return jsonb_build_object('id',saved.id,'status','Dikirim');
  end if;

  if (p_payload->>'expectedUpdatedAt') is null
    or (p_payload->>'expectedUpdatedAt')::timestamp is distinct from saved."updatedAt"::timestamp then
    raise exception 'Pesanan telah diperbarui. Muat ulang sebelum menyimpan kembali.';
  end if;
  if length(coalesce(p_payload->>'notes',''))>2000 then raise exception 'Catatan terlalu panjang.'; end if;
  next_status:=coalesce(p_payload->>'status',saved.status);
  next_customer:=saved."customerId";
  next_courier:=saved."shippingCourier";
  next_shipping:=saved."shippingCost";
  subtotal:=saved."merchandiseSubtotal";
  total:=saved."totalPrice";
  if subtotal is not null and p_payload ? 'customerId'
    and (p_payload->>'customerId') is distinct from next_customer then
    if exists(select 1 from public.products where "orderId"=p_id) then
      raise exception 'Pelanggan pesanan historis tidak dapat diganti.';
    end if;
    customer:=crm_private.simple_order_shipping(p_payload);
    next_customer:=customer.id;
    next_courier:=btrim(customer.courier);
    next_shipping:=customer."shippingCost";
  end if;

  if p_payload ? 'merchandiseSubtotal' then
    subtotal:=crm_private.money(p_payload->'merchandiseSubtotal');
  end if;
  if p_payload ? 'shippingCostOverride' then
    subtotal:=coalesce(subtotal,greatest(0,total::bigint-coalesce(saved."shippingCost",0)));
    next_shipping:=crm_private.money(p_payload->'shippingCostOverride');
  end if;
  if subtotal is not null then
    total:=subtotal::bigint+coalesce(next_shipping,0);
    if total>2147483647 then raise exception 'Total pesanan melebihi batas.'; end if;
  end if;

  payment:=saved."dpAmount";
  if next_status is distinct from saved.status or total is distinct from saved."totalPrice"
    or (next_status='DP' and p_payload ? 'dpAmount' and crm_private.money(p_payload->'dpAmount') is distinct from payment) then
    if next_status in ('Menunggu','Keep (Belum Bayar)','Keep (Lunas)','DP','Siap Kirim','Dikirim','Dibatalkan') then
      payment:=crm_private.simple_order_payment(next_status,coalesce(p_payload->'dpAmount',to_jsonb(payment)),total,payment);
    elsif next_status is distinct from saved.status then
      raise exception 'Status pesanan tidak valid.';
    elsif lower(btrim(next_status)) in ('siap_kirim','siap packing','siap_packing','lunas','selesai','shipped','completed')
      or (next_status='Keep' and payment>=saved."totalPrice" and saved."totalPrice">0) then
      payment:=total;
    elsif lower(btrim(next_status)) not in ('cancelled','canceled') and payment>total then
      raise exception 'Total tagihan tidak boleh lebih kecil dari pembayaran yang sudah dicatat.';
    end if;
  end if;
  update public.orders set status=next_status,"customerId"=next_customer,"shippingCourier"=next_courier,
    "shippingCost"=next_shipping,"merchandiseSubtotal"=subtotal,"totalPrice"=total,"dpAmount"=payment,
    "dpDate"=case when payment=0 then null when payment is distinct from saved."dpAmount" then now() at time zone 'UTC' else saved."dpDate" end,
    notes=case when p_payload ? 'notes' then nullif(btrim(p_payload->>'notes'),'') else saved.notes end,
    "updatedAt"=now() at time zone 'UTC' where id=p_id;
  if next_status is distinct from saved.status and next_status in ('Dikirim','Siap Kirim','Keep (Lunas)','DP','Menunggu','Keep (Belum Bayar)') then
    update public.products set status=case when next_status='Dikirim' then 'Terjual' else 'Dibooking' end,
      "updatedAt"=now() where "orderId"=p_id;
  end if;
  return jsonb_build_object('id',saved.id,'status',next_status,'totalPrice',total);
end $$;
