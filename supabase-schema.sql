-- Pollo Jhon Suc. Metates — Schema Supabase (Postgres)
-- Ejecutar en el SQL Editor de Supabase, en el proyecto del negocio.
-- No contiene claves ni contraseñas.
-- Adaptado de Barber Shop 24K (supabase-schema.sql, secciones 4, 6, 7 y 8):
-- solo lo que necesita Pollo Jhon: menú con precios y ajustes del bot.
-- La página en vivo actual (pollo-jhon-tepic, artefacto Muse) todavía NO
-- lee precios de Supabase: hoy usa sus precios locales. Cuando la página
-- se conecte a Supabase, leerá menu_items y settings de aquí.
--
-- Precios reales de partida (verificados):
-- Hamburguesas: Clásica $110, Cheese $120, Boneles $120,
--   Super Jhon $134 (con tocino), Pollo con Botas $134 (con chorizo)
-- Alitas (promo vigente 30 nov – 15 dic 2026):
--   8 piezas $110 te llevas 12, 16 piezas $200 te llevas 20,
--   24 piezas $250 te llevas 28
-- Boneless: 250 g $119, 500 g $224, 1 kg $330
-- Jhon Tiritas: 4 piezas $129, 8 piezas $254, 12 piezas $379
-- WhatsApp oficial de pedidos: 311 102 6984. Horario: 3 pm a 11 pm,
-- todos los días. El bot NO cambia ni el WhatsApp ni el horario.

-- 1) Menú: un plato por fila. `detail` es el texto corto que acompaña
-- al nombre (por ejemplo "Te llevas 12" o "Con tocino").
create table if not exists public.menu_items (
  item_id text primary key,
  name text not null,
  category text not null,
  price integer not null,
  detail text not null default '',
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into public.menu_items (item_id, name, category, price, detail, active) values
  ('clasica', 'Hamburguesa Clásica', 'Hamburguesas', 110, 'La de siempre', true),
  ('cheese', 'Hamburguesa Cheese', 'Hamburguesas', 120, '', true),
  ('boneles', 'Hamburguesa Boneles', 'Hamburguesas', 120, '', true),
  ('super-jhon', 'Super Jhon', 'Hamburguesas', 134, 'Con tocino', true),
  ('pollo-con-botas', 'Pollo con Botas', 'Hamburguesas', 134, 'Con chorizo', true),
  ('alitas-8', 'Alitas 8 piezas', 'Alitas', 110, 'Te llevas 12', true),
  ('alitas-16', 'Alitas 16 piezas', 'Alitas', 200, 'Te llevas 20', true),
  ('alitas-24', 'Alitas 24 piezas', 'Alitas', 250, 'Te llevas 28', true),
  ('boneless-250', 'Boneless 250 g', 'Boneless', 119, '', true),
  ('boneless-500', 'Boneless 500 g', 'Boneless', 224, '', true),
  ('boneless-1kg', 'Boneless 1 kg', 'Boneless', 330, '', true),
  ('tiritas-4', 'Jhon Tiritas 4 piezas', 'Jhon Tiritas', 129, '', true),
  ('tiritas-8', 'Jhon Tiritas 8 piezas', 'Jhon Tiritas', 254, '', true),
  ('tiritas-12', 'Jhon Tiritas 12 piezas', 'Jhon Tiritas', 379, '', true)
on conflict (item_id) do nothing;

-- 2) Ajustes editables por la dueña (bot de Telegram).
-- Solo estas claves: la promo de alitas, su vigencia y los datos fijos
-- del negocio. El WhatsApp y el horario están aquí como LECTURA para
-- que la página los muestre, pero el bot NO los cambia: la RPC
-- guardar_ajuste (sección 5) rechaza cualquier otra clave, y el
-- pendiente del bot vive también aquí (pending_telegram_<chatId>).
create table if not exists public.settings (
  key text primary key,
  value text not null default '',
  updated_at timestamptz not null default now()
);

insert into public.settings (key, value) values
  ('business_name', 'Pollo Jhon Suc. Metates'),
  ('whatsapp_pedidos', '3111026984'),
  ('hours_text', '3 pm a 11 pm, todos los días'),
  ('promo_text', 'Alitas 8 piezas $110 te llevas 12, 16 piezas $200 te llevas 20, 24 piezas $250 te llevas 28'),
  ('promo_active', 'true'),
  ('promo_validity', '30 nov - 15 dic 2026')
on conflict (key) do nothing;

-- 3) Realtime: que la página / el panel se entere al instante cuando
-- cambia un precio o la promo.
alter publication supabase_realtime add table public.menu_items;
alter publication supabase_realtime add table public.settings;

-- 4) Seguridad (RLS) — patrón 24K sección 6, endurecido en la 5:
-- anon SOLO lee menu_items y settings (la página del cliente los lee
-- para mostrar precios y promo). Ninguna escritura directa.
alter table public.menu_items enable row level security;
alter table public.settings enable row level security;

create policy "menu legible por anon" on public.menu_items
  for select using (true);

create policy "settings legibles por anon" on public.settings
  for select using (true);

grant usage on schema public to anon;
grant select on public.menu_items to anon;
grant select on public.settings to anon;

-- 5) ENDURECIMIENTO (patrón 24K sección 8, adaptado a Pollo Jhon).
-- Todo cambio pasa por funciones RPC SECURITY DEFINER con validación
-- en el servidor. Idempotente: se puede ejecutar entero cuantas veces
-- sea necesario (create or replace + drop if exists).
--
-- Qué cierra: cambiar precios con un upsert directo, reescribir
-- settings a voluntad, borrar filas, y poner precios fuera de rango.
-- Qué SIGUE ABIERTO (honesto, igual que en 24K): las RPC las puede
-- llamar cualquiera con la anon key dentro de su validación (precio
-- $10–$2,000, claves permitidas). La autenticación real de la dueña
-- (Supabase Auth) es el siguiente paso, no este. El bot además solo
-- responde al chat de la dueña (TELEGRAM_OWNER_CHAT_ID).

-- 5a) Cambiar un precio: plato real, $10–$2,000.
create or replace function public.actualizar_precio_menu(p_item_id text, p_price integer, p_active boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.menu_items where item_id = p_item_id) then
    raise exception 'Plato no válido.';
  end if;
  if p_price is null or p_price < 10 or p_price > 2000 then
    raise exception 'El precio debe ser de $10 a $2,000.';
  end if;
  update public.menu_items
  set price = p_price, active = coalesce(p_active, true), updated_at = now()
  where item_id = p_item_id;
end;
$$;

-- 5b) Guardar un ajuste: SOLO claves permitidas, cada una con su
-- validación. El WhatsApp (whatsapp_pedidos) y el horario (hours_text)
-- NO están en la lista: ni el bot ni nadie con la anon key los puede
-- cambiar por RPC. Nada de claves libres ni borrados.
create or replace function public.guardar_ajuste(p_key text, p_value text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_key = 'promo_text' then
    if length(p_value) > 200 then raise exception 'La promo es muy larga (máx. 200).'; end if;
  elsif p_key = 'promo_active' then
    if p_value not in ('true', 'false') then raise exception 'promo_active debe ser true o false.'; end if;
  elsif p_key = 'promo_validity' then
    if length(p_value) > 60 then raise exception 'La vigencia es muy larga (máx. 60).'; end if;
  elsif p_key like 'pending\_telegram\_%' then
    if length(p_value) > 2000 then raise exception 'Pendiente muy largo.'; end if;
  else
    raise exception 'Ajuste no permitido.';
  end if;
  insert into public.settings (key, value, updated_at)
  values (p_key, p_value, now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
end;
$$;

-- 5c) Borrar un ajuste: SOLO pendientes del bot (pending_telegram_*).
create or replace function public.borrar_ajuste(p_key text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.settings where key = p_key and key like 'pending\_telegram\_%';
$$;

grant execute on function public.actualizar_precio_menu(text, integer, boolean) to anon;
grant execute on function public.guardar_ajuste(text, text) to anon;
grant execute on function public.borrar_ajuste(text) to anon;
