# Pollo Jhon Suc. Metates — Paquete Vercel del bot de Telegram

Bot editor por Telegram para que **la dueña** cambie los precios del
menú ella misma: escribe `Clásica $115`, ve la vista previa
`$110 → $115` y solo se aplica si toca **Confirmar**. Nada cambia sin
confirmación.

**Estado: paquete listo para desplegar, SIN desplegar todavía.**
Vercel aún no está conectado, así que este paquete no se ha subido a
ningún proyecto. No se tocó la página en vivo `pollo-jhon-tepic`.

## Qué hay aquí

| Archivo | Qué es |
|---|---|
| `api/telegram-bot.js` | El bot (Vercel Serverless Function, Node, sin dependencias). Copia exacta de `~/workspace/pollo-jhon-telegram-bot/telegram-bot.js`, verificada con `node --check`. Vive en `/api/telegram-bot` una vez desplegado. |
| `supabase-schema.sql` | Tablas `menu_items` (14 precios reales) y `settings` + RPC validadas (`actualizar_precio_menu`, `guardar_ajuste`, `borrar_ajuste`). Copia de `~/workspace/pollo-jhon-telegram-bot/supabase-schema.sql`. Ejecutar en el SQL Editor de Supabase. |
| `BOT-TELEGRAM-POLLO-JHON.md` | Guía completa del bot (qué hace, qué no hace, fallos). |
| `vercel.json` | Config mínima de Vercel. La carpeta `api/` se detecta sola como funciones serverless; no hay página web en este paquete, solo el webhook del bot. |
| `README-VERCEL-POLLO-JHON.md` | Esta guía de despliegue. |

## Qué hace el bot (resumen)

- `/start` y `/ayuda` — lista de comandos.
- `/precios` — los 14 precios actuales, por categoría, leídos de Supabase.
- `Clásica $115` o `/precio Clásica 115` — vista previa + Confirmar / Cancelar.
- También entiende: `Alitas 8 $120`, `Boneless 500 g $230`, `Tiritas 8 $260`, `Super Jhon $140`, `Pollo con Botas $140`.
- `/promo Alitas 8 piezas $110 te llevas 12` y `/sinpromo` — promoción de alitas.
- Solo responde al chat de la dueña (`TELEGRAM_OWNER_CHAT_ID`).
- **No toca**: el héroe / video de hamburguesas, el WhatsApp de pedidos (311 102 6984) ni el horario (3 pm a 11 pm). Si le piden horario, avisa que eso se hace con Miguel y no guarda nada.
- Precios de partida: Clásica $110, Cheese $120, Boneles $120, Super Jhon $134, Pollo con Botas $134; Alitas 8 $110 te llevas 12, 16 $200 te llevas 20, 24 $250 te llevas 28 (promo 30 nov – 15 dic 2026); Boneless 250 g $119, 500 g $224, 1 kg $330; Tiritas 4 $129, 8 $254, 12 $379.

> ⚠️ El token NUNCA va en archivos del paquete, ni en el chat, ni en
> capturas. Solo como variable de entorno en Vercel (paso 3).

## Antes de desplegar (prerrequisitos)

1. **Bot creado en BotFather** (2 min, en el teléfono de Miguel o de la dueña): en Telegram buscar **@BotFather** (verificado), mandar `/newbot`, nombre `Pollo Jhon Bot`, usuario algo como `pollojhon_bot` (debe terminar en `bot` y estar libre; si está ocupado, probar `pollojhon_tepic_bot`). BotFather da el **token**: copiarlo, no pegarlo en ningún chat ni archivo.
2. **Proyecto Supabase `pollo-jhon` creado** (en curso: se está creando el proyecto gratuito en la cuenta iaconnectax@gmail.com, organización contex.os, como se hizo con `barber-24k`). Cuando exista, en su SQL Editor ejecutar `supabase-schema.sql` completo y verificar en Table Editor que `menu_items` tiene las 14 filas y `settings` tiene 6 filas (`business_name`, `whatsapp_pedidos`, `hours_text`, `promo_text`, `promo_active`, `promo_validity`).
3. **Vercel conectado** (pendiente: la cuenta aún no está conectada a Muse; al conectar, usar la cuenta que Miguel indique).

## Despliegue en Vercel, paso a paso

### Paso 1. Crear el proyecto en Vercel

- Opción A (recomendada si el código está en GitHub): en Vercel → **Add New → Project** → **Import** el repositorio que contenga esta carpeta, con el nombre de proyecto `pollo-jhon-bot` (o `pollo-jhon-telegram-bot`).
- Opción B (Vercel CLI, desde la computadora): instalar la CLI y, dentro de esta carpeta `pollo-jhon-vercel/`, correr `vercel` y seguir el asistente (nombre del proyecto `pollo-jhon-bot`, ámbito el que Miguel indique). La primera ejecución pide iniciar sesión en Vercel.
- El despliegue inicial puede fallar en el bot por falta de variables: es normal, se corrige en el paso 3. Lo importante es que el proyecto exista y dé un dominio, por ejemplo `https://pollo-jhon-bot.vercel.app`. Anotar ese dominio: el webhook queda en `https://<TU-DOMINIO>/api/telegram-bot`.

### Paso 2. Confirmar que la función existe

Después del primer despliegue, abrir en el navegador:

```
https://<TU-DOMINIO>/api/telegram-bot
```

Debe responder un JSON como `{"ok":false,"error":"bot no configurado"}`. Eso significa que la función **sí está viva** y solo falta el token (paso 3). Si da 404, la carpeta `api/` no se subió: revisar que el proyecto se creó con esta carpeta como raíz.

### Paso 3. Poner las 5 variables en Vercel

En el proyecto de Vercel: **Settings → Environment Variables**, agregar estas (sin comillas, ámbito **Production**):

| Variable | Valor (dónde se consigue) |
|---|---|
| `TELEGRAM_BOT_TOKEN` | el token de BotFather (prerrequisito 1) |
| `TELEGRAM_OWNER_CHAT_ID` | el chat id de la dueña (ver paso 5; al principio se deja vacío y se pone después) |
| `TELEGRAM_WEBHOOK_SECRET` | un secreto inventado, por ejemplo una frase larga sin espacios (recomendado; debe ser el mismo del paso 4) |
| `SUPABASE_URL` | URL del proyecto Supabase (Project Settings → API) |
| `SUPABASE_ANON_KEY` | anon key del proyecto Supabase (Project Settings → API). La anon key es pública por diseño. NUNCA poner la service_role key. |

Después de agregarlas (o de cambiar cualquiera), hacer un redeploy: **Deployments → ⋯ → Redeploy** del despliegue más reciente. Sin redeploy, la función sigue leyendo las variables viejas.

### Paso 4. Activar el webhook de Telegram

Con el token de BotFather, el secreto y el dominio final, correr este curl (reemplazar `<TOKEN>`, `<SECRETO>` y `<TU-DOMINIO>`; el token va en la URL, no compartirlo):

```bash
curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://<TU-DOMINIO>/api/telegram-bot&secret_token=<SECRETO>"
```

Debe responder `{"ok":true,"result":true,"description":"Webhook was set"}`.

Para comprobar que el webhook quedó puesto:

```bash
curl "https://api.telegram.org/bot<TOKEN>/getWebhookInfo"
```

Debe mostrar la `url` de arriba y `pending_update_count` en 0 (o bajando).

### Paso 5. Sacar el chat id de la dueña

Al principio, sin `TELEGRAM_OWNER_CHAT_ID` puesto, el bot dice su chat id solo:

1. La dueña abre el bot en Telegram y manda `/start`.
2. El bot responde: `Tu chat id es: 123456789`.
3. Ese número es el `TELEGRAM_OWNER_CHAT_ID`: ponerlo en Vercel (paso 3) y hacer redeploy.
4. La dueña manda `/start` otra vez: ahora sí ve la lista de comandos.

### Paso 6. Probarlo

- La dueña escribe: `Clásica $115`
- El bot responde: `¿Aplico este cambio? Precio de Hamburguesa Clásica: $110 → $115` con botones Confirmar / Cancelar.
- Toca **Confirmar** → `Listo, ya quedó: Hamburguesa Clásica: $110 → $115 ✅`
- En Supabase, `menu_items` fila `clasica` ahora tiene `price = 115`.
- Probar también un texto sin sentido, por ejemplo `hola que tal`: el bot responde con la ayuda y **no cambia nada**.
- Para volver a dejarlo en $110: `Clásica $110` → Confirmar.
- Probar `/precios`: debe listar los 14 precios con el cambio aplicado.

## Si el bot no responde

| Síntoma | Qué revisar |
|---|---|
| No contesta nada | ¿El webhook quedó puesto? Repetir el curl del paso 4 y revisar que responda `ok:true`. ¿La URL es la correcta (sin `/` al final)? ¿El dominio es el del proyecto `pollo-jhon-bot`? |
| Contesta `Tu chat id es...` siempre | Falta `TELEGRAM_OWNER_CHAT_ID` en Vercel, o falta el redeploy después de ponerlo. |
| Al abrir la URL en el navegador dice `bot no configurado` | Falta `TELEGRAM_BOT_TOKEN` en Vercel, o falta el redeploy. |
| Vista previa sí, pero Confirmar falla | Faltan `SUPABASE_URL` / `SUPABASE_ANON_KEY`, o no se ejecutó `supabase-schema.sql` (el bot escribe por RPC, no directo). |
| Error `403 bot was blocked` | La dueña bloqueó al bot: que lo desbloquee y mande `/start`. |
| Dice `secreto no válido` | El `secret_token` del paso 4 no coincide con `TELEGRAM_WEBHOOK_SECRET` en Vercel: repetir el curl con el mismo secreto y redeploy. |
| Cambia el precio en Supabase pero la página sigue igual | La página en vivo actual (`pollo-jhon-tepic`) todavía no lee precios de Supabase: usa sus precios locales. Conectar la página a Supabase es el siguiente paso, después del bot. El cambio sí queda guardado en la base. |

## Qué falta para el vivo (honesto)

- **Vercel conectado**: la cuenta aún no está conectada a Muse. Sin eso no se puede desplegar desde aquí; el paquete está listo para importarse en cuanto se conecte.
- **Bot en BotFather** (paso 1) y **proyecto Supabase `pollo-jhon`** con el schema ejecutado (paso 2, proyecto en creación): solo Miguel o la dueña lo hacen desde su teléfono / cuenta.
- **Las 5 variables + redeploy + webhook + chat id de la dueña** (pasos 3–5).
- **Conectar la página en vivo a Supabase** para que los precios que cambia la dueña se vean en la página sin que Miguel los aplique a mano.
- **Autenticación real de la dueña (Supabase Auth)** queda para después: hoy las RPC las puede llamar cualquiera con la anon key dentro de su validación (precio $10–$2,000, claves permitidas), igual que en 24K. El bot además verifica el secreto del webhook y que solo el chat de la dueña pueda usarlo.
