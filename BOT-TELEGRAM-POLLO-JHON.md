# Bot editor de Pollo Jhon por Telegram — listo para conectar

La dueña de Pollo Jhon Suc. Metates cambia los precios del menú
escribiendo en Telegram. El bot muestra la vista previa y solo aplica
el cambio si ella toca **Confirmar**. Nada cambia sin confirmación.

> ⚠️ El token NUNCA va en archivos del paquete, ni en el chat, ni en
> capturas. Solo como variable de entorno en Vercel (paso 3).

## Qué hace el bot

- `/start` y `/ayuda` — lista de comandos con ejemplos.
- `/precios` — los 14 precios actuales, leídos de Supabase, por categoría.
- `Clásica $115` o `/precio Clásica 115` — vista previa
  `Hamburguesa Clásica: $110 → $115` con botones Confirmar / Cancelar.
- También entiende: `Alitas 8 $120`, `Boneless 500 g $230`,
  `Tiritas 8 $260`, `Super Jhon $140`, `Pollo con Botas $140`.
- `/promo Alitas 8 piezas $110 te llevas 12` — cambia el texto de la
  promoción de alitas (vista previa + confirmar).
- `/sinpromo` — quita la promoción activa (vista previa + confirmar).
- Cualquier texto que no entienda: responde con `/ayuda` y **no cambia nada**.
- Solo responde al chat de la dueña (`TELEGRAM_OWNER_CHAT_ID`). A nadie
  más le contesta ni le aplica cambios.
- El cambio pendiente vive en Supabase (`settings`, clave
  `pending_telegram_<chatId>`), así que sobrevive aunque la función se
  apague entre mensajes. Se borra al confirmar o al cancelar.

## Qué NO hace (a propósito)

- No cambia el héroe ni el video de hamburguesas, ni ninguna imagen.
- No cambia el WhatsApp de pedidos (311 102 6984).
- No cambia el horario (3 pm a 11 pm, todos los días). Si la dueña
  escribe `/horario ...`, el bot le dice que eso se hace con Miguel
  y no guarda nada.
- No cambia fotos ni agrega platos nuevos: eso se hace con Miguel.

Precios reales de partida: Hamburguesa Clásica $110, Cheese $120,
Boneles $120, Super Jhon $134 (con tocino), Pollo con Botas $134
(con chorizo); Alitas 8 $110 te llevas 12, 16 $200 te llevas 20,
24 $250 te llevas 28 (promo vigente 30 nov – 15 dic 2026);
Boneless 250 g $119, 500 g $224, 1 kg $330; Jhon Tiritas 4 $129,
8 $254, 12 $379.

Escrituras por RPC (patrón validado en 24K): el bot no escribe
directo en las tablas. Precios por `actualizar_precio_menu`, ajustes
por `guardar_ajuste`, borrado del pendiente por `borrar_ajuste`
(ver `supabase-schema.sql`, sección 5). La RPC `guardar_ajuste`
rechaza cambiar el WhatsApp y el horario aunque alguien lo intente.

## Archivos del paquete

| Archivo | Qué es |
|---|---|
| `telegram-bot.js` | El bot (Vercel Serverless Function, sin dependencias). En Vercel va en `api/telegram-bot.js`. |
| `supabase-schema.sql` | Tablas `menu_items` y `settings` + RPC validadas. Ejecutar en el SQL Editor de Supabase. |
| `BOT-TELEGRAM-POLLO-JHON.md` | Esta guía. |

## Conectarlo en 5 minutos

### 1. Crear el bot en BotFather (2 min, en el teléfono de Miguel o de la dueña)

1. En Telegram busca **@BotFather** (el verificado, con la palomita).
2. Manda `/newbot`.
3. Nombre del bot: `Pollo Jhon Bot`.
4. Usuario del bot: algo como `pollojhon_bot` (tiene que terminar en
   `bot` y estar libre; si está ocupado, prueba `pollojhon_tepic_bot`).
5. BotFather te da el **token** (una cadena larga con `:` en medio).
   Cópialo. **No lo pegues en ningún chat ni archivo.**

### 2. Crear las tablas en Supabase

En el proyecto Supabase del negocio (si aún no hay proyecto para
Pollo Jhon, crear uno nuevo gratuito, como se hizo con `barber-24k`),
SQL Editor, ejecuta `supabase-schema.sql` completo.

Verifica en Table Editor que `menu_items` tiene las 14 filas con los
precios de arriba y que `settings` tiene 6 filas
(`business_name`, `whatsapp_pedidos`, `hours_text`, `promo_text`,
`promo_active`, `promo_validity`).

### 3. Poner las variables en Vercel (2 min)

En el proyecto de Vercel: **Settings → Environment Variables**,
agrega estas (sin comillas, ámbito Production):

| Variable | Valor |
|---|---|
| `TELEGRAM_BOT_TOKEN` | el token de BotFather |
| `TELEGRAM_OWNER_CHAT_ID` | el chat id de la dueña (ver paso 4) |
| `TELEGRAM_WEBHOOK_SECRET` | un secreto inventado por ti, por ejemplo una frase larga sin espacios (recomendado; debe ser el mismo del paso 4) |
| `SUPABASE_URL` | URL del proyecto (Project Settings → API) |
| `SUPABASE_ANON_KEY` | anon key (Project Settings → API) |

Después de agregarlas, haz un redeploy (Deployments → ⋯ → Redeploy)
para que la función las lea.

### 4. Sacar el chat id de la dueña y activar el webhook (1 min)

Primero, sin `TELEGRAM_OWNER_CHAT_ID` puesto, el bot dice su chat id solo:

1. Despliega el sitio en Vercel con `telegram-bot.js` en
   `api/telegram-bot.js`. La función queda en:
   `https://<TU-DOMINIO>/api/telegram-bot`
2. Activa el webhook con este curl (reemplaza `<TOKEN>`,
   `<SECRETO>` y `<TU-DOMINIO>`; el token va en la URL, no lo compartas):

```bash
curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://<TU-DOMINIO>/api/telegram-bot&secret_token=<SECRETO>"
```

Debe responder `{"ok":true,"result":true,"description":"Webhook was set"}`.

3. La dueña abre el bot en Telegram y manda `/start`.
4. El bot responde: `Tu chat id es: 123456789`. Ese número es el
   `TELEGRAM_OWNER_CHAT_ID`: ponlo en Vercel (paso 3) y redeploy.
5. La dueña manda `/start` otra vez: ahora sí ve la lista de comandos.

### 5. Probarlo

- La dueña escribe: `Clásica $115`
- El bot responde: `¿Aplico este cambio? Precio de Hamburguesa Clásica: $110 → $115`
  con botones Confirmar / Cancelar.
- Toca **Confirmar** → `Listo, ya quedó: Hamburguesa Clásica: $110 → $115 ✅`
- En Supabase, `menu_items` fila `clasica` ahora tiene `price = 115`.
- Prueba también un texto sin sentido, por ejemplo `hola que tal`:
  el bot responde con la ayuda y **no cambia nada**.
- Para volver a dejarlo en $110: `Clásica $110` → Confirmar.
- Prueba `/precios`: debe listar los 14 precios con el cambio aplicado.

## Si el bot no responde

| Síntoma | Qué revisar |
|---|---|
| No contesta nada | ¿El webhook quedó puesto? Repite el curl del paso 4 y revisa que responda `ok:true`. ¿La URL del sitio es la correcta (sin `/` al final)? |
| Contesta `Tu chat id es...` siempre | Falta `TELEGRAM_OWNER_CHAT_ID` en Vercel, o el redeploy después de ponerlo. |
| Dice `bot no configurado` (al probar la URL en el navegador) | Falta `TELEGRAM_BOT_TOKEN` en Vercel, o el redeploy. |
| Vista previa sí, pero Confirmar falla | Faltan `SUPABASE_URL` / `SUPABASE_ANON_KEY`, o no se ejecutó `supabase-schema.sql` (el bot escribe por RPC, no directo). |
| Error `403 bot was blocked` | La dueña bloqueó al bot: que lo desbloquee y mande `/start`. |
| Cambia el precio en Supabase pero la página sigue igual | La página en vivo actual (pollo-jhon-tepic) todavía no lee precios de Supabase: usa sus precios locales. Conectar la página a Supabase es el siguiente paso, después del bot. El cambio sí queda guardado en la base. |

## Qué falta para el vivo (honesto)

- Crear el bot en BotFather (paso 1) y el proyecto Supabase de
  Pollo Jhon (paso 2): solo Miguel o la dueña lo hacen desde su teléfono.
- Desplegar en Vercel con las 5 variables y el webhook (pasos 3 y 4).
- Conectar la página en vivo a Supabase para que los precios que
  cambia la dueña se vean en la página sin que Miguel los aplique a mano.
- La autenticación real de la dueña (Supabase Auth) queda para después:
  hoy las RPC las puede llamar cualquiera con la anon key dentro de su
  validación (precio $10–$2,000, claves permitidas), igual que en 24K.
