/* Pollo Jhon Suc. Metates — Bot editor por Telegram (Vercel Serverless Function).
 *
 * Adaptado de Barber Shop 24K (~/workspace/barber-24k-vercel/api/telegram-bot.js).
 * La dueña cambia PRECIOS del menú escribiendo en Telegram, como por
 * WhatsApp; el bot muestra VISTA PREVIA y solo aplica el cambio cuando
 * la dueña toca Confirmar. Nada cambia sin confirmación.
 *
 * Alcance: SOLO precios del menú (tabla menu_items) y la promoción de
 * alitas (settings promo_text / promo_active). El bot NO toca:
 *   - el héroe / video de hamburguesas ni ninguna imagen,
 *   - el WhatsApp de pedidos (311 102 6984),
 *   - el horario (3 pm a 11 pm, todos los días).
 * Si la dueña pide cambiar el horario, el bot le dice que eso se hace
 * con Miguel / autosocio, y no guarda nada.
 *
 * Variables de entorno en Vercel (NUNCA en archivos ni en el chat):
 *   TELEGRAM_BOT_TOKEN      token de BotFather
 *   TELEGRAM_OWNER_CHAT_ID  chat id de la dueña (el bot lo dice si no está puesto)
 *   TELEGRAM_WEBHOOK_SECRET secreto del webhook (opcional pero recomendado;
 *                           se pasa como secret_token al activar el webhook)
 *   SUPABASE_URL            URL del proyecto Supabase
 *   SUPABASE_ANON_KEY       anon key del proyecto Supabase
 *
 * Sin token o sin Supabase configurado, responde 200 con
 * {"ok": false, "error": "bot no configurado"} y no rompe nada.
 *
 * Escrituras por RPC validadas (mismo patrón que 24K, Sesión 27): el bot
 * ya NO hace upsert/PATCH directo en `settings`/`menu_items` (anon ya no
 * puede): precios por `actualizar_precio_menu`, ajustes por
 * `guardar_ajuste` y borrado del pendiente por `borrar_ajuste`
 * (ver supabase-schema.sql).
 * Tablas que usa:
 *   menu_items (item_id text PK, name, category, price integer, detail, active)
 *   settings   (key text PK, value text, updated_at)
 * El cambio pendiente se guarda en settings con key
 * "pending_telegram_<chatId>" para que sobreviva entre invocaciones
 * serverless; se borra al confirmar o al cancelar.
 *
 * Despliegue: en el proyecto de Vercel este archivo va en
 * api/telegram-bot.js, y el webhook queda en
 * https://<TU-DOMINIO>/api/telegram-bot
 */

'use strict';

// Precios reales de Pollo Jhon Suc. Metates (verificados). Son el respaldo
// local: si Supabase responde, manda lo que hay en menu_items.
const DEFAULT_PRICES = [
  // Hamburguesas
  { id: 'clasica', name: 'Hamburguesa Clásica', category: 'Hamburguesas', price: 110, detail: 'La de siempre' },
  { id: 'cheese', name: 'Hamburguesa Cheese', category: 'Hamburguesas', price: 120, detail: '' },
  { id: 'boneles', name: 'Hamburguesa Boneles', category: 'Hamburguesas', price: 120, detail: '' },
  { id: 'super-jhon', name: 'Super Jhon', category: 'Hamburguesas', price: 134, detail: 'Con tocino' },
  { id: 'pollo-con-botas', name: 'Pollo con Botas', category: 'Hamburguesas', price: 134, detail: 'Con chorizo' },
  // Alitas — paquete con promo vigente 30 nov – 15 dic 2026
  { id: 'alitas-8', name: 'Alitas 8 piezas', category: 'Alitas', price: 110, detail: 'Te llevas 12' },
  { id: 'alitas-16', name: 'Alitas 16 piezas', category: 'Alitas', price: 200, detail: 'Te llevas 20' },
  { id: 'alitas-24', name: 'Alitas 24 piezas', category: 'Alitas', price: 250, detail: 'Te llevas 28' },
  // Boneless
  { id: 'boneless-250', name: 'Boneless 250 g', category: 'Boneless', price: 119, detail: '' },
  { id: 'boneless-500', name: 'Boneless 500 g', category: 'Boneless', price: 224, detail: '' },
  { id: 'boneless-1kg', name: 'Boneless 1 kg', category: 'Boneless', price: 330, detail: '' },
  // Jhon Tiritas
  { id: 'tiritas-4', name: 'Jhon Tiritas 4 piezas', category: 'Jhon Tiritas', price: 129, detail: '' },
  { id: 'tiritas-8', name: 'Jhon Tiritas 8 piezas', category: 'Jhon Tiritas', price: 254, detail: '' },
  { id: 'tiritas-12', name: 'Jhon Tiritas 12 piezas', category: 'Jhon Tiritas', price: 379, detail: '' },
];

function formatPrice(price) {
  if (price === null || price === undefined) return 'sin precio';
  return '$' + price;
}

function norm(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Alias que la dueña puede escribir, del más específico al más general.
// El orden importa: "alitas 8" debe ganar a "alitas", "boneless 1 kg"
// a "boneless", "tiritas 8" a "tiritas".
const ITEM_ALIASES = [
  ['alitas 8', 'alitas-8'],
  ['alitas 16', 'alitas-16'],
  ['alitas 24', 'alitas-24'],
  ['boneless 1 kg', 'boneless-1kg'],
  ['boneless 1 kilo', 'boneless-1kg'],
  ['boneless 1k', 'boneless-1kg'],
  ['boneless 250', 'boneless-250'],
  ['boneless 500', 'boneless-500'],
  ['tiritas 12', 'tiritas-12'],
  ['tiritas 8', 'tiritas-8'],
  ['tiritas 4', 'tiritas-4'],
  ['jhon tiritas', 'tiritas-4'],
  ['tiritas', 'tiritas-4'],
  ['pollo con botas', 'pollo-con-botas'],
  ['super jhon', 'super-jhon'],
  ['super', 'super-jhon'],
  ['hamburguesa clasica', 'clasica'],
  ['clasica', 'clasica'],
  ['hamburguesa cheese', 'cheese'],
  ['cheese', 'cheese'],
  ['hamburguesa boneles', 'boneles'],
  ['boneles', 'boneles'],
  ['boneless', 'boneless-250'],
  ['alitas', 'alitas-8'],
];

function findItem(text) {
  const n = norm(text);
  for (const [alias, id] of ITEM_ALIASES) {
    if (n.includes(alias)) {
      return DEFAULT_PRICES.find((s) => s.id === id) || null;
    }
  }
  return null;
}

const HELP =
  'Bot editor de Pollo Jhon Suc. Metates 🍔\n' +
  'Solo la dueña puede usarme. Escribe el cambio, te muestro cómo queda\n' +
  'y solo lo aplico si tocas Confirmar.\n\n' +
  'Comandos:\n' +
  '/precios — ver los precios actuales del menú\n' +
  '/ayuda — ver esta lista\n\n' +
  'Cambiar un precio (escribe así, sin comando también vale):\n' +
  '  Clásica $115\n' +
  '  /precio Clásica 115\n' +
  '  Alitas 8 $120\n' +
  '  Boneless 500 g $230\n\n' +
  'Promoción de alitas (vigente 30 nov – 15 dic 2026):\n' +
  '  /promo Alitas 8 piezas $110 te llevas 12\n' +
  '  /sinpromo — quita la promoción activa\n\n' +
  'El horario (3 pm a 11 pm) y el WhatsApp de pedidos (311 102 6984)\n' +
  'no se cambian por aquí: eso se hace con Miguel.\n\n' +
  'Si escribes algo que no entiendo, te muestro esta lista y no cambio nada.';

// ---------- Telegram API ----------

function tgApi(token) {
  return 'https://api.telegram.org/bot' + token;
}

async function tgSend(token, chatId, text, replyMarkup) {
  const body = { chat_id: chatId, text };
  if (replyMarkup) body.reply_markup = replyMarkup;
  const res = await fetch(tgApi(token) + '/sendMessage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) console.error('Telegram sendMessage falló:', res.status);
  return res.ok;
}

async function tgAnswerCallback(token, callbackId, text) {
  try {
    await fetch(tgApi(token) + '/answerCallbackQuery', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ callback_query_id: callbackId, text: text || '' }),
    });
  } catch (e) {
    console.error('answerCallbackQuery falló:', e.message);
  }
}

const CONFIRM_KEYBOARD = {
  inline_keyboard: [
    [
      { text: '✅ Confirmar', callback_data: 'tg_confirm' },
      { text: '❌ Cancelar', callback_data: 'tg_cancel' },
    ],
  ],
};

// ---------- Supabase REST ----------

function sbHeaders(anonKey) {
  return {
    apikey: anonKey,
    Authorization: 'Bearer ' + anonKey,
    'Content-Type': 'application/json',
  };
}

async function sbGetPrices(url, anonKey) {
  try {
    const res = await fetch(
      url + '/rest/v1/menu_items?select=item_id,price,active&order=item_id',
      { headers: sbHeaders(anonKey) }
    );
    if (!res.ok) return null;
    const rows = await res.json();
    if (!Array.isArray(rows) || !rows.length) return null;
    // Mezcla: lo de Supabase manda; lo que falte se completa con el respaldo.
    const byId = {};
    rows.forEach((r) => { byId[r.item_id] = r.price; });
    return DEFAULT_PRICES.map((s) => ({
      id: s.id,
      name: s.name,
      category: s.category,
      price: byId[s.id] === undefined ? s.price : byId[s.id],
    }));
  } catch (e) {
    console.error('sbGetPrices falló:', e.message);
    return null;
  }
}

// Llamada a una función RPC validada (patrón 24K, Sesión 27).
// Anon ya no escribe directo en las tablas: solo SELECT + EXECUTE.
async function sbRpc(url, anonKey, fn, params) {
  const res = await fetch(url + '/rest/v1/rpc/' + fn, {
    method: 'POST',
    headers: sbHeaders(anonKey),
    body: JSON.stringify(params || {}),
  });
  if (!res.ok) throw new Error('RPC ' + fn + ': ' + res.status);
  try { return await res.json(); } catch (e) { return null; }
}

async function sbPatchPrice(url, anonKey, itemId, price) {
  await sbRpc(url, anonKey, 'actualizar_precio_menu', { p_item_id: itemId, p_price: price, p_active: true });
}

async function sbUpsertSetting(url, anonKey, key, value) {
  await sbRpc(url, anonKey, 'guardar_ajuste', { p_key: key, p_value: value });
}

async function sbGetSetting(url, anonKey, key) {
  const res = await fetch(
    url + '/rest/v1/settings?select=value&key=eq.' + encodeURIComponent(key),
    { headers: sbHeaders(anonKey) }
  );
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) && rows.length ? rows[0].value : null;
}

async function sbDeleteSetting(url, anonKey, key) {
  // Solo borra pendientes del bot (claves pending_telegram_*).
  await sbRpc(url, anonKey, 'borrar_ajuste', { p_key: key });
}

// ---------- Lógica del bot ----------

function pendingKey(chatId) {
  return 'pending_telegram_' + chatId;
}

function formatPricesList(prices) {
  const cats = [];
  for (const p of prices) {
    let cat = cats.find((c) => c.name === p.category);
    if (!cat) { cat = { name: p.category, lines: [] }; cats.push(cat); }
    cat.lines.push('• ' + p.name + ': ' + formatPrice(p.price));
  }
  return cats.map((c) => c.name + ':\n' + c.lines.join('\n')).join('\n\n');
}

async function handleMessage(ctx, text) {
  const { token, sbUrl, sbKey, chatId } = ctx;
  const t = String(text || '').trim();
  const low = t.toLowerCase();

  // /start y /ayuda (también con @nombrebot pegado).
  if (/^\/(start|ayuda)(@\S+)?(\s|$)/.test(low)) {
    await tgSend(token, chatId, HELP);
    return;
  }

  // /precios
  if (/^\/precios(@\S+)?(\s|$)/.test(low)) {
    const prices = (sbUrl && sbKey && (await sbGetPrices(sbUrl, sbKey))) || DEFAULT_PRICES;
    await tgSend(
      token,
      chatId,
      'Precios actuales de Pollo Jhon:\n\n' + formatPricesList(prices) +
      '\n\nPara cambiar uno escribe, por ejemplo: Clásica $115'
    );
    return;
  }

  // /horario — NO se cambia por bot (decisión del encargo): se avisa y no se guarda nada.
  if (/^\/horario(@\S+)?(\s|$)/.test(low) || /horario/.test(norm(t)) && /^(cambiar|pon|deja|abre|cierra)/.test(norm(t))) {
    await tgSend(
      token,
      chatId,
      'El horario (3 pm a 11 pm, todos los días) no se cambia por aquí. ' +
      'Pídele el cambio a Miguel y él lo actualiza en la página. No guardé nada.'
    );
    return;
  }

  // /promo <texto> — solo el texto de la promoción de alitas.
  const promoMatch = t.match(/^\/promo(@\S+)?\s+(.+)$/i);
  if (promoMatch) {
    const promo = promoMatch[2].trim();
    if (!promo) {
      await tgSend(token, chatId, 'Escribe la promoción después de /promo. Ejemplo:\n/promo Alitas 8 piezas $110 te llevas 12');
      return;
    }
    await savePendingAndPreview(ctx, {
      type: 'promo',
      label: 'Promoción de alitas',
      detail: '“' + promo + '”',
      promo,
    });
    return;
  }

  // /sinpromo
  if (/^\/sinpromo(@\S+)?(\s|$)/.test(low)) {
    await savePendingAndPreview(ctx, {
      type: 'sinpromo',
      label: 'Quitar promoción',
      detail: 'la promoción activa dejará de mostrarse en la página',
    });
    return;
  }

  // Cambio de precio: "/precio Clásica 115" o texto libre "Clásica $115".
  const precioCmd = t.match(/^\/precio(@\S+)?\s+(.+)$/i);
  const precioText = precioCmd ? precioCmd[2] : t;
  const precioMatch = precioText.match(/^(.*?)\s+\$?\s*(\d{1,5})\s*(mxn|pesos)?\s*$/i);
  if (precioMatch) {
    const item = findItem(precioMatch[1]);
    const nuevo = parseInt(precioMatch[2], 10);
    if (item && nuevo >= 10 && nuevo <= 2000) {
      const prices = (sbUrl && sbKey && (await sbGetPrices(sbUrl, sbKey))) || DEFAULT_PRICES;
      const actual = prices.find((s) => s.id === item.id);
      const antes = actual ? actual.price : item.price;
      await savePendingAndPreview(ctx, {
        type: 'precio',
        label: 'Precio de ' + item.name,
        detail: formatPrice(antes) + ' → ' + formatPrice(nuevo),
        serviceId: item.id,
        serviceName: item.name,
        antes: antes === null ? null : antes,
        nuevo,
      });
      return;
    }
    if (item) {
      await tgSend(token, chatId, 'Ese precio se ve raro ($' + nuevo + '). Los precios van de $10 a $2,000. ¿Cuánto es en realidad?');
      return;
    }
  }

  // No se entendió: ayuda, sin cambiar nada.
  await tgSend(
    token,
    chatId,
    'No te entendí, y no cambié nada. 😅\n\n' + HELP
  );
}

async function savePendingAndPreview(ctx, pending) {
  const { token, sbUrl, sbKey, chatId } = ctx;
  if (!sbUrl || !sbKey) {
    await tgSend(
      token,
      chatId,
      'Todavía no tengo la base conectada (falta SUPABASE_URL y SUPABASE_ANON_KEY en Vercel), así que no puedo guardar el cambio.\n\nLo que pediste: ' + pending.label + ' — ' + pending.detail
    );
    return;
  }
  try {
    await sbUpsertSetting(sbUrl, sbKey, pendingKey(chatId), JSON.stringify(pending));
  } catch (e) {
    console.error('No se pudo guardar el pendiente:', e.message);
    await tgSend(token, chatId, 'No pude guardar la vista previa (falló la base). Inténtalo de nuevo en un rato.');
    return;
  }
  await tgSend(
    token,
    chatId,
    '¿Aplico este cambio?\n' + pending.label + ': ' + pending.detail + '\n\nToca Confirmar solo si está bien.',
    CONFIRM_KEYBOARD
  );
}

async function handleCallback(ctx, callback) {
  const { token, sbUrl, sbKey, chatId } = ctx;
  const data = callback.data || '';
  await tgAnswerCallback(token, callback.id, '');

  if (data !== 'tg_confirm' && data !== 'tg_cancel') return;

  if (!sbUrl || !sbKey) {
    await tgSend(token, chatId, 'Falta conectar la base (SUPABASE_URL / SUPABASE_ANON_KEY). No apliqué ningún cambio.');
    return;
  }

  let pendingRaw = null;
  try {
    pendingRaw = await sbGetSetting(sbUrl, sbKey, pendingKey(chatId));
  } catch (e) {
    console.error('No se pudo leer el pendiente:', e.message);
  }
  if (!pendingRaw) {
    await tgSend(token, chatId, 'Ya no hay ningún cambio pendiente (quizá ya se aplicó o se canceló).');
    return;
  }

  let pending;
  try {
    pending = JSON.parse(pendingRaw);
  } catch (e) {
    pending = null;
  }
  if (!pending || !pending.type) {
    await tgSend(token, chatId, 'El cambio pendiente venía incompleto. No apliqué nada.');
    return;
  }

  if (data === 'tg_cancel') {
    try { await sbDeleteSetting(sbUrl, sbKey, pendingKey(chatId)); } catch (e) { /* no crítico */ }
    await tgSend(token, chatId, 'Cancelado. No cambié nada. 👍');
    return;
  }

  // Confirmar: aplicar según el tipo.
  try {
    let resumen = '';
    if (pending.type === 'precio') {
      await sbPatchPrice(sbUrl, sbKey, pending.serviceId, pending.nuevo);
      resumen = pending.serviceName + ': ' + formatPrice(pending.antes) + ' → ' + formatPrice(pending.nuevo);
    } else if (pending.type === 'promo') {
      await sbUpsertSetting(sbUrl, sbKey, 'promo_text', pending.promo);
      await sbUpsertSetting(sbUrl, sbKey, 'promo_active', 'true');
      resumen = 'Promoción activa: “' + pending.promo + '”';
    } else if (pending.type === 'sinpromo') {
      await sbUpsertSetting(sbUrl, sbKey, 'promo_active', 'false');
      resumen = 'Promoción quitada de la página';
    } else {
      await tgSend(token, chatId, 'Ese tipo de cambio no lo reconozco. No apliqué nada.');
      return;
    }
    try { await sbDeleteSetting(sbUrl, sbKey, pendingKey(chatId)); } catch (e) { /* no crítico */ }
    await tgSend(token, chatId, 'Listo, ya quedó: ' + resumen + ' ✅\nYa se ve en la página (cuando la página lea los precios de Supabase).');
  } catch (e) {
    console.error('Error al aplicar el cambio:', e.message);
    await tgSend(token, chatId, 'Quise aplicar el cambio pero falló la base. No quedó aplicado; inténtalo de nuevo.');
  }
}

// ---------- Handler de Vercel ----------
// Vercel ya parsea el body JSON cuando viene con
// Content-Type: application/json; si llega como texto, se parsea aquí.

module.exports = async (req, res) => {
  const send = (obj) => res.status(200).json(obj);
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    return send({ ok: false, error: 'bot no configurado' });
  }

  // Verificación del secreto del webhook: si TELEGRAM_WEBHOOK_SECRET
  // está puesto, solo se aceptan updates que traigan el header
  // X-Telegram-Bot-Api-Secret-Token con ese valor. Sin el secreto
  // puesto, se acepta todo (modo compatible con el bot de 24K).
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (secret) {
    const got = req.headers && (req.headers['x-telegram-bot-api-secret-token'] || req.headers['X-Telegram-Bot-Api-Secret-Token']);
    if (got !== secret) {
      return send({ ok: false, error: 'secreto no válido' });
    }
  }

  let update = req.body;
  if (typeof update === 'string') {
    try {
      update = JSON.parse(update || '{}');
    } catch (e) {
      return send({ ok: false, error: 'update inválido' });
    }
  }
  if (!update || typeof update !== 'object') update = {};

  const ownerChatId = process.env.TELEGRAM_OWNER_CHAT_ID;
  const sbUrl = process.env.SUPABASE_URL;
  const sbKey = process.env.SUPABASE_ANON_KEY;

  try {
    // Mensaje de texto.
    if (update.message && update.message.chat) {
      const chatId = String(update.message.chat.id);
      // Sin dueña configurada: el bot dice su chat id para configurarlo.
      if (!ownerChatId) {
        await tgSend(
          token,
          chatId,
          'Hola, soy el bot editor de Pollo Jhon. Todavía no tengo dueña configurada.\n\nTu chat id es: ' + chatId + '\n\nPonlo en Vercel como variable TELEGRAM_OWNER_CHAT_ID y vuelve a escribirme.'
        );
        return send({ ok: true });
      }
      // Solo la dueña: a nadie más se le responde ni se le aplica nada.
      if (chatId !== String(ownerChatId)) {
        return send({ ok: true });
      }
      await handleMessage(
        { token, ownerChatId, sbUrl, sbKey, chatId },
        update.message.text || ''
      );
      return send({ ok: true });
    }

    // Botón Confirmar / Cancelar (callback_query).
    if (update.callback_query && update.callback_query.message) {
      const chatId = String(update.callback_query.message.chat.id);
      if (!ownerChatId || chatId !== String(ownerChatId)) {
        return send({ ok: true });
      }
      await handleCallback(
        { token, ownerChatId, sbUrl, sbKey, chatId },
        update.callback_query
      );
      return send({ ok: true });
    }

    return send({ ok: true });
  } catch (e) {
    // Nunca devolver 500: Telegram reintentaría el update en bucle.
    console.error('telegram-bot error:', e.message);
    return send({ ok: false, error: 'error interno' });
  }
};
