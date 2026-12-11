alter table public.orders
  add column "merchandiseSubtotal" integer check ("merchandiseSubtotal" >= 0);

create function crm_private.simple_order_shipping(p jsonb)
returns public.customers language plpgsql security invoker set search_path='' as $$
declare customer public.customers;
begin
  select * into customer from public.customers where id=p->>'customerId' for share;
  if not found then raise sqlstate 'PT404' using message='Pelanggan tidak ditemukan.'; end if;
  if nullif(btrim(customer.courier),'') is null or customer."shippingCost" is null
    or customer."shippingCost"<0 then
    raise exception 'Lengkapi ekspedisi dan ongkir di profil pelanggan.';
  end if;
  if btrim(customer.courier) is distinct from p->>'courier'
    or customer."shippingCost" is distinct from crm_private.money(p->'shippingCost') then
    raise sqlstate 'PT412' using message='Ekspedisi atau ongkir berubah. Tinjau pilihan pelanggan sebelum menyimpan kembali.';
  end if;
  return customer;
end $$;

create function crm_private.simple_order_payment(p_status text,p_dp jsonb,p_total bigint,p_previous integer)
returns integer language plpgsql security invoker set search_path='' as $$
declare payment bigint;
begin
  case p_status
    when 'Dibatalkan' then return coalesce(p_previous,0);
    when 'Menunggu' then return 0;
    when 'Keep (Belum Bayar)' then return 0;
    when 'Keep (Lunas)' then return p_total;
    when 'Siap Kirim' then return p_total;
    when 'Dikirim' then return p_total;
    when 'DP' then
      payment:=crm_private.money(p_dp);
      if payment<=0 or payment>=p_total then
        raise exception 'DP harus positif dan lebih kecil dari total tagihan.';
      end if;
      return payment;
    else raise exception 'Status pesanan tidak valid.';
  end case;
end $$;

create function public.crm_create_simple_order(p_key uuid,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  saved public.crm_order_requests;
  fingerprint text:=encode(sha256(convert_to(jsonb_build_array('simple-order',p_payload)::text,'UTF8')),'hex');
  customer public.customers;
  subtotal integer;
  total bigint;
  payment integer;
  new_order public.orders;
  order_result jsonb;
begin
  if not public.crm_has_access() then raise insufficient_privilege; end if;
  if p_key is null then raise exception 'Identitas penyimpanan wajib diisi.'; end if;
  insert into public.crm_order_requests(actor_id,request_id,fingerprint)
    values(auth.uid(),p_key,fingerprint) on conflict do nothing;
  select * into saved from public.crm_order_requests where actor_id=auth.uid() and request_id=p_key for update;
  if saved.fingerprint<>fingerprint then raise exception 'Identitas penyimpanan sudah dipakai untuk data berbeda.'; end if;
  if saved.result is not null then return saved.result; end if;

  customer:=crm_private.simple_order_shipping(p_payload);
  subtotal:=crm_private.money(p_payload->'merchandiseSubtotal');
  total:=subtotal::bigint+customer."shippingCost";
  if total>2147483647 then raise exception 'Total pesanan melebihi batas.'; end if;
  if length(coalesce(p_payload->>'notes',''))>2000 then raise exception 'Catatan terlalu panjang.'; end if;
  payment:=crm_private.simple_order_payment(p_payload->>'status',p_payload->'dpAmount',total,0);

  insert into public.orders("customerId",status,"shippingCourier","shippingCost","merchandiseSubtotal","totalPrice","dpAmount","dpDate",notes,"updatedAt")
    values(customer.id,p_payload->>'status',btrim(customer.courier),customer."shippingCost",subtotal,total,payment,
      case when payment>0 then now() at time zone 'UTC' else null end,nullif(btrim(p_payload->>'notes'),''),now() at time zone 'UTC')
    returning * into new_order;
  order_result:=jsonb_build_object('id',new_order.id,'totalPrice',total);
  update public.crm_order_requests set result=order_result where actor_id=auth.uid() and request_id=p_key;
  return order_result;
end $$;

create function public.crm_update_order_summary(p_id text,p_payload jsonb)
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
  if subtotal is not null then
    if p_payload ? 'merchandiseSubtotal' then subtotal:=crm_private.money(p_payload->'merchandiseSubtotal'); end if;
    if p_payload ? 'customerId' and (p_payload->>'customerId') is distinct from next_customer then
      customer:=crm_private.simple_order_shipping(p_payload);
      next_customer:=customer.id;
      next_courier:=btrim(customer.courier);
      next_shipping:=customer."shippingCost";
    end if;
    total:=subtotal::bigint+next_shipping;
    if total>2147483647 then raise exception 'Total pesanan melebihi batas.'; end if;
  end if;
  payment:=saved."dpAmount";
  if next_status is distinct from saved.status or total is distinct from saved."totalPrice"
    or (next_status='DP' and p_payload ? 'dpAmount' and crm_private.money(p_payload->'dpAmount') is distinct from payment) then
    payment:=crm_private.simple_order_payment(next_status,coalesce(p_payload->'dpAmount',to_jsonb(payment)),total,payment);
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

revoke all on function crm_private.simple_order_shipping(jsonb),crm_private.simple_order_payment(text,jsonb,bigint,integer)
  from public,anon;
revoke all on function public.crm_create_simple_order(uuid,jsonb),public.crm_update_order_summary(text,jsonb)
  from public,anon;
grant execute on function crm_private.simple_order_shipping(jsonb),crm_private.simple_order_payment(text,jsonb,bigint,integer),
  public.crm_create_simple_order(uuid,jsonb),public.crm_update_order_summary(text,jsonb) to authenticated;
