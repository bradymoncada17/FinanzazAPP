/* FinanzApp Pro — Asistente guiado y Facturero personal. Sin claves ni servicios externos: compatible con GitHub Pages. */
(function () {
  'use strict';

  const STORE = {
    chat: 'fp_assistant_chat', draft: 'fp_assistant_draft',
    catalog: 'fp_billing_catalog', invoices: 'fp_billing_invoices', profile: 'fp_billing_profile'
  };
  const KEEP_MESSAGES = 80;
  const CATEGORY_ICONS = [
    { value:'bi-tag-fill', label:'Etiqueta' }, { value:'bi-house-fill', label:'Vivienda' },
    { value:'bi-basket-fill', label:'Compras' }, { value:'bi-car-front-fill', label:'Transporte' },
    { value:'bi-heart-pulse-fill', label:'Salud' }, { value:'bi-book-fill', label:'Educación' },
    { value:'bi-controller', label:'Entretenimiento' }, { value:'bi-bag-fill', label:'Negocio' },
    { value:'bi-cash-coin', label:'Dinero' }, { value:'bi-gift-fill', label:'Regalos' },
    { value:'bi-airplane-fill', label:'Viajes' }, { value:'bi-lightning-charge-fill', label:'Servicios' }
  ];
  let pending = read(STORE.draft, null);

  function key(name) { return window.getK ? window.getK(name) : name; }
  function read(name, fallback) {
    try { const raw = localStorage.getItem(key(name)); return raw === null ? fallback : JSON.parse(raw); }
    catch (_) { return fallback; }
  }
  function writeRaw(name, value) {
    try { localStorage.setItem(key(name), JSON.stringify(value)); if (window.FinanceSpaces) window.FinanceSpaces.refresh(); return true; } catch (e) { console.warn('[FinanzApp] No se pudo guardar', name, e); return false; }
  }
  function requestSync() {
    if (!window.saveToFirestore) return;
    try {
      const result = window.saveToFirestore();
      if (result && typeof result.catch === 'function') result.catch((e) => console.warn('[FinanzApp] No se pudo sincronizar', e));
    } catch (e) { console.warn('[FinanzApp] No se pudo iniciar la sincronización', e); }
  }
  function write(name, value) {
    if(!writeRaw(name,value))throw new Error('No se pudo guardar en este navegador. Revisa el espacio disponible e inténtalo de nuevo.');
    requestSync();
  }
  function itemsFor(entity) {
    const map = {
      transaction: () => window.lsGet(window.KEYS.TX), debt: () => window.lsGet(window.KEYS.DEBTS),
      saving: () => window.lsGet(window.KEYS.SAV), card: () => window.getTarjetas(),
      client: () => window.getClientes(), loan: () => window.getPrestamos(),
      category: () => window.getCatsData(), catalog: () => read(STORE.catalog, []), invoice: () => read(STORE.invoices, [])
    };
    try { return map[entity] ? (map[entity]() || []) : []; } catch (_) { return []; }
  }
  function setItems(entity, rows) {
    const map = {
      transaction: () => window.lsSet(window.KEYS.TX, rows), debt: () => window.lsSet(window.KEYS.DEBTS, rows),
      saving: () => window.lsSet(window.KEYS.SAV, rows), card: () => window.setTarjetas(rows),
      client: () => window.setClientes(rows), loan: () => window.setPrestamos(rows),
      category: () => window.setCatsData(rows), catalog: () => write(STORE.catalog, rows), invoice: () => write(STORE.invoices, rows)
    };
    if (map[entity]) {
      map[entity]();
      if (JSON.stringify(itemsFor(entity)) !== JSON.stringify(rows)) throw new Error('No se pudo guardar el cambio en este espacio. Revisa el almacenamiento disponible e inténtalo de nuevo.');
      requestSync();
    }
  }
  function norm(value) {
    return String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9$.,\s_-]/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }
  function todayLocal() {
    const d = new Date(); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  }
  function parseAmount(value) {
    let s = String(value || '').toLowerCase().replace(/\$/g, '').replace(/\s/g, '');
    const mult = /mill[oó]n|millon/.test(s) ? 1000000 : /mil/.test(s) ? 1000 : 1;
    s = s.replace(/mill[oó]nes?|mil/g, '');
    if (!s) return NaN;
    if (s.includes('.') && s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if (s.includes(',')) {
      const parts = s.split(','); s = parts.length === 2 && parts[1].length <= 2 ? parts[0].replace(/\./g, '') + '.' + parts[1] : parts.join('');
    } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    else s = s.replace(/,/g, '');
    const n = Number(s) * mult; return Number.isFinite(n) ? n : NaN;
  }
  function parseDate(value) {
    const n = norm(value);
    if (/^(hoy|ahora)$/.test(n)) return todayLocal();
    if (/^ayer$/.test(n)) { const d = new Date(); d.setDate(d.getDate() - 1); return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-'); }
    const iso = n.match(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/);
    if (iso) {
      const d = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
      if (d.getFullYear() !== Number(iso[1]) || d.getMonth() !== Number(iso[2]) - 1 || d.getDate() !== Number(iso[3])) return '';
      return `${iso[1]}-${String(iso[2]).padStart(2,'0')}-${String(iso[3]).padStart(2,'0')}`;
    }
    const dmy = n.match(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/);
    if (dmy) {
      const d = new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
      if (d.getFullYear() !== Number(dmy[3]) || d.getMonth() !== Number(dmy[2]) - 1 || d.getDate() !== Number(dmy[1])) return '';
      return `${dmy[3]}-${String(dmy[2]).padStart(2,'0')}-${String(dmy[1]).padStart(2,'0')}`;
    }
    return '';
  }
  function formatMoney(value) {
    if (window.fmt) return window.fmt(Number(value) || 0);
    return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(Number(value) || 0);
  }
  function addRecord(entity, record) {
    const rows = itemsFor(entity); rows.push(record); setItems(entity, rows);
  }
  function currentMessages() { const messages = read(STORE.chat, []); return Array.isArray(messages) ? messages : []; }
  function saveMessages(messages) { try { write(STORE.chat, messages.slice(-KEEP_MESSAGES)); } catch (e) { console.warn('[FinanzApp] No se pudo guardar el historial del asistente', e); } }
  function renderChoices(body, choices, messageId, resolved) {
    if (!Array.isArray(choices) || !choices.length) return;
    const row = document.createElement('div'); row.className = 'fa-quick-replies';
    choices.forEach((choice) => {
      if (!choice || choice.value == null) return;
      const b = document.createElement('button'); b.type = 'button'; b.className = 'fa-quick'; b.textContent = choice.label || String(choice.value); b.disabled = !!resolved;
      b.addEventListener('click', () => {
        if (b.disabled) return;
        if (messageId) resolveChoice(messageId);
        row.querySelectorAll('button').forEach((button) => { button.disabled = true; });
        safeSubmitMessage(choice.value);
      });
      row.appendChild(b);
    });
    if (row.childElementCount) body.appendChild(row);
  }
  function resolveChoice(messageId) {
    const messages = currentMessages();
    const message = messages.find((item) => item.id === messageId);
    if (message) { message.choicesResolved = true; saveMessages(messages); }
  }
  function appendMessage(role, text, choices) {
    const message = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, role, text: String(text), time: Date.now() };
    if (Array.isArray(choices) && choices.length) message.choices = choices.map((choice) => ({ value: String(choice.value), label: String(choice.label || choice.value) }));
    const messages = currentMessages(); messages.push(message); saveMessages(messages);
    const box = document.getElementById('assistantMessages'); if (!box) return;
    const bubble = document.createElement('div'); bubble.className = `fa-message fa-${role}`;
    const avatar = document.createElement('div'); avatar.className = 'fa-avatar'; avatar.textContent = role === 'assistant' ? 'F' : 'Tú';
    const body = document.createElement('div'); body.className = 'fa-bubble';
    const p = document.createElement('p'); p.textContent = String(text); body.appendChild(p);
    renderChoices(body, message.choices, message.id, false);
    bubble.append(avatar, body); box.appendChild(bubble); box.scrollTop = box.scrollHeight;
  }
  function renderChat() {
    const box = document.getElementById('assistantMessages'); if (!box) return;
    const scopeLabel=document.getElementById('assistantWorkspaceLabel');if(scopeLabel&&window.FinanceSpaces)scopeLabel.textContent=window.FinanceSpaces.activeName;
    box.innerHTML = '';
    const messages = currentMessages();
    if (!messages.length) {
      addMessageWithoutSave(box, 'assistant', 'Hola. Soy tu asistente financiero guiado. Puedo consultar y gestionar los apartados de la app. Para guardar o modificar algo te preguntaré los datos que falten y te mostraré un resumen antes de aplicarlo.');
    } else messages.forEach((m) => addMessageWithoutSave(box, m.role, m.text, m.choices, m.id, m.choicesResolved));
    box.scrollTop = box.scrollHeight;
  }
  function addMessageWithoutSave(box, role, text, choices, messageId, resolved) {
    const bubble = document.createElement('div'); bubble.className = `fa-message fa-${role}`;
    const avatar = document.createElement('div'); avatar.className = 'fa-avatar'; avatar.textContent = role === 'assistant' ? 'F' : 'Tú';
    const body = document.createElement('div'); body.className = 'fa-bubble'; const p = document.createElement('p'); p.textContent = text; body.appendChild(p); renderChoices(body, choices, messageId, resolved); bubble.append(avatar, body); box.appendChild(bubble);
  }
  function setPending(value) {
    pending = value;
    if (value) writeRaw(STORE.draft, value); else { pending = null; try { localStorage.removeItem(key(STORE.draft)); } catch (_) {} }
  }
  function openView(view) { if (window.navigateTo) window.navigateTo(view); }

  const entities = {
    transaction: { label: 'transacción', plural: 'transacciones', view: 'transactions', names: (x) => x.description || 'Movimiento',
      fields: ['description','amount','date','category'], updates: [
        ['description','descripción','text'],['amount','monto','amount'],['date','fecha','date'],['category','categoría','text']
      ] },
    debt: { label: 'deuda', plural: 'deudas', view: 'debts', names: (x) => x.creditor || 'Deuda', fields: ['creditor','totalAmount','debtType','interestRate','months','startDate','description'], updates: [
      ['creditor','acreedor','text'],['totalAmount','monto original','amount'],['remainingBalance','saldo pendiente','amount'],['interestRate','tasa de interés','number'],['months','plazo en meses','number'],['description','descripción','text']
    ] },
    saving: { label: 'ahorro', plural: 'ahorros', view: 'savings', names: (x) => x.name || 'Ahorro', fields: ['name','goal','currentBalance','description','frecuencia'], updates: [
      ['name','nombre','text'],['goal','meta','amount'],['description','descripción','text'],['frecuencia','frecuencia','frequency']
    ] },
    card: { label: 'tarjeta', plural: 'tarjetas', view: 'tarjetas', names: (x) => x.nombre || 'Tarjeta', fields: ['nombre','cupoAprobado','franquicia','tasa','diaCorte','diaPago','descripcion'], updates: [
      ['nombre','nombre','text'],['cupoAprobado','cupo aprobado','amount'],['franquicia','franquicia','brand'],['tasa','tasa','number'],['diaCorte','día de corte','number'],['diaPago','día de pago','number'],['descripcion','descripción','text']
    ] },
    client: { label: 'cliente', plural: 'clientes', view: 'clientes', names: (x) => x.nombre || 'Cliente', fields: ['nombre','telefono','documento','direccion','notas'], updates: [
      ['nombre','nombre','text'],['telefono','teléfono','text'],['documento','documento','text'],['direccion','dirección','text'],['notas','notas','text']
    ] },
    loan: { label: 'préstamo', plural: 'préstamos', view: 'prestamos', names: (x) => (window.getClientes().find((c) => c.id === x.clienteId)?.nombre || 'Préstamo') + (x.descripcion ? ' · ' + x.descripcion : ''), fields: ['clienteId','monto','tasa','cuotas','frecuencia','fecha','descripcion','source'], updates: [
      ['descripcion','descripción','text'],['tasa','tasa de interés','number'],['cuotas','número de cuotas','number'],['frecuencia','frecuencia','frequency']
    ] },
    category: { label: 'categoría', plural: 'categorías', view: 'categorias', names: (x) => x.name || 'Categoría', fields: ['name','type','color'], updates: [
      ['name','nombre','text'],['color','color hexadecimal','color']
    ] },
    catalog: { label: 'producto/servicio', plural: 'productos y servicios', view: 'facturero', names: (x) => x.name || 'Ítem', fields: ['name','kind','price','description'], updates: [
      ['name','nombre','text'],['kind','tipo (producto/servicio)','kind'],['price','precio','amount'],['description','descripción','text']
    ] },
    invoice: { label: 'factura personal', plural: 'facturas', view: 'facturero', names: (x) => x.number + ' · ' + (x.client?.name || 'Cliente'), fields: ['clientName','clientDocument','date','invoiceItem','quantity','unitPrice','taxPercent','note'], updates: [
      ['client.name','nombre del cliente','text'],['date','fecha','date'],['status','estado (pendiente/pagada/anulada)','invoiceStatus'],['notes','nota','text']
    ] }
  };
  function detectEntity(text) {
    const n = norm(text);
    if (/\b(dashboard|tablero|inicio|panorama general)\b/.test(n)) return 'dashboard';
    if (/\b(historial|movimientos anteriores)\b/.test(n)) return 'history';
    if (/\b(configuracion|sincronizacion|ajustes|preferencias)\b/.test(n)) return 'config';
    if (/\b(acerca de|sobre la app|informacion de la app)\b/.test(n)) return 'about';
    if (/factur|comprobante|recibo/.test(n)) return 'invoice';
    if (/producto|servicio|catalogo|articulo/.test(n)) return 'catalog';
    if (/ahorr|meta de ahorro|alcancia/.test(n)) return 'saving';
    if (/deuda|acreedor|debo|deber|credito recibido/.test(n)) return 'debt';
    if (/tarjeta|cupo|franquicia/.test(n)) return 'card';
    if (/cliente|comprador/.test(n)) return 'client';
    if (/prestamo|prestamos|me deben|deudor/.test(n)) return 'loan';
    if (/categor[ií]a|categoria/.test(n)) return 'category';
    if (/transaccion|movimiento|gasto|egreso|ingreso|compra|pago|recibi|cobre|cobro|gaste|pague|gane|dinero|plata/.test(n)) return 'transaction';
    return '';
  }
  function detectAction(text) {
    const n = norm(text);
    if (/\b(cancelar|cancela|detener|olvidalo|olvida)\b/.test(n)) return 'cancel';
    if (/\b(cuanto|cuanta|cuantos|cuantas|cuando|donde|cual|cuales|quien|quienes|hay|tengo|tiene|quedo|resumen|balance|saldo)\b/.test(n) && !/\b(registra|registrar|anota|anotar|guarda|guardar|crea|crear|agrega|agregar|anade|anadir)\b/.test(n)) return 'query';
    if (/\b(anula|anular)\b/.test(n) && /\b(factura|comprobante)\b/.test(n)) return 'update';
    if (/\b(elimina|eliminar|borra|borrar|quita|quitar|anula|anular)\b/.test(n)) return 'delete';
    if (/\b(cambia|cambiar|modifica|modificar|edita|editar|actualiza|actualizar|corrige|corregir)\b/.test(n)) return 'update';
    if (/\b(muestra|mostrar|ver|ve|lista|listar|consulta|consultar|buscar|busca|abre|abrir|dime|cuentame|explicame)\b/.test(n)) return 'query';
    if (/\b(registra|registrar|anota|anotar|guarda|guardar|crea|crear|agrega|agregar|anade|anadir|nuevo|nueva|factura|facturar|gaste|pague|compre|recibi|cobre|gane|ingreso|me pagaron|me ingresaron)\b/.test(n)) return 'create';
    return '';
  }
  function categoryChoices(type) {
    try {
      const base=window.getCats(type),custom=window.getCatsData?window.getCatsData():[];
      const names=[...(Array.isArray(base)?base:[]).map((x)=>typeof x==='string'?x:x.name),...(Array.isArray(custom)?custom.filter((x)=>x.type===type).map((x)=>x.name):[])].filter(Boolean);
      if(names.length)return Array.from(new Set(names));
    } catch (_) {}
    return ['Otro'];
  }
  function fieldDefinitions(entity, data) {
    const date = { key:'date', label:'¿Qué fecha tuvo?', kind:'date', required:true, hint:'Puedes escribir hoy, ayer o AAAA-MM-DD.' };
    if (entity === 'transaction') {
      const fs = [
        {key:'type',label:'¿Fue un ingreso o un gasto?',kind:'choice',choices:[{value:'income',label:'Ingreso'},{value:'expense',label:'Gasto'}],required:true},
        {key:'amount',label:'¿Cuál fue el monto?',kind:'amount',required:true},
        {key:'description',label:'¿Cuál es el concepto o descripción?',kind:'text',required:true}, date,
        {key:'category',label:'¿En qué categoría va?',kind:'dynamicCategory',required:true}
      ];
      if (data.type === 'expense') {
        fs.push({key:'sourceType',label:'¿De dónde salió el dinero?',kind:'choice',choices:[],required:true});
        if (data.sourceType && data.sourceType !== 'libre') fs.push({key:'sourceName',label:'¿Cuál cuenta, tarjeta o categoría?',kind:'sourceName',required:true});
      }
      return fs;
    }
    if (entity === 'debt') {
      const fs=[
        {key:'creditor',label:'¿Quién es el acreedor?',kind:'text',required:true},
        {key:'totalAmount',label:'¿Cuál es el monto original?',kind:'amount',required:true},
        {key:'debtType',label:'¿Es una deuda de efectivo o una tarjeta de crédito?',kind:'choice',choices:[{value:'efectivo',label:'Efectivo / préstamo recibido'},{value:'tarjeta',label:'Tarjeta de crédito'}],required:true}
      ];
      if(data.debtType==='tarjeta')fs.push({key:'cardLimit',label:'¿Cuál es el cupo aprobado de la tarjeta?',kind:'amount',required:true},{key:'cardUsed',label:'¿Cuánto está usado actualmente? Escribe 0 si no tiene saldo usado.',kind:'number',required:true},{key:'cardCutDay',label:'¿Qué día del mes es el corte? Escribe 0 si no lo sabes.',kind:'number',required:true},{key:'cardPayDay',label:'¿Qué día del mes vence el pago? Escribe 0 si no lo sabes.',kind:'number',required:true});
      fs.push({key:'interestRate',label:'¿Qué tasa de interés mensual tiene? Escribe 0 si no aplica.',kind:'number',required:true},{key:'months',label:'¿A cuántos meses?',kind:'positiveNumber',required:true},{key:'startDate',label:'¿Cuál fue la fecha de inicio? Escribe hoy si inicia hoy.',kind:'date',required:true},{key:'description',label:'¿Quieres añadir una descripción? Escribe omitir si no.',kind:'text',required:false});
      return fs;
    }
    if (entity === 'saving') return [
      {key:'name',label:'¿Qué nombre tendrá el ahorro?',kind:'text',required:true},
      {key:'goal',label:'¿Cuál es la meta de ahorro? Escribe 0 si todavía no tienes una.',kind:'amountOrZero',required:true},
      {key:'currentBalance',label:'¿Con cuánto inicia el ahorro? Escribe 0 si empieza vacío.',kind:'amountOrZero',required:true},
      {key:'description',label:'¿Para qué es este ahorro? Escribe omitir si no quieres agregar una descripción.',kind:'text',required:false},
      {key:'frecuencia',label:'¿Con qué frecuencia planeas ahorrar?',kind:'choice',choices:[{value:'semanal',label:'Semanal'},{value:'quincenal',label:'Quincenal'},{value:'mensual',label:'Mensual'},{value:'libre',label:'Sin frecuencia fija'}],required:true}
    ];
    if (entity === 'card') return [
      {key:'nombre',label:'¿Qué nombre identifica la tarjeta?',kind:'text',required:true},
      {key:'cupoAprobado',label:'¿Cuál es el cupo aprobado?',kind:'amount',required:true},
      {key:'franquicia',label:'¿Qué franquicia es?',kind:'choice',choices:[{value:'visa',label:'Visa'},{value:'mastercard',label:'Mastercard'},{value:'amex',label:'American Express'},{value:'otra',label:'Otra'}],required:true},
      {key:'tasa',label:'¿Cuál es la tasa de interés mensual? Escribe 0 si no la sabes.',kind:'number',required:true},
      {key:'diaCorte',label:'¿Qué día del mes es el corte? Escribe 0 si no lo sabes.',kind:'number',required:true},
      {key:'diaPago',label:'¿Qué día del mes vence el pago? Escribe 0 si no lo sabes.',kind:'number',required:true},
      {key:'descripcion',label:'¿Quieres añadir una nota? Escribe omitir si no.',kind:'text',required:false}
    ];
    if (entity === 'client') return [
      {key:'nombre',label:'¿Cuál es el nombre del cliente?',kind:'text',required:true},
      {key:'telefono',label:'¿Cuál es el teléfono? Escribe omitir si no lo tienes.',kind:'text',required:false},
      {key:'documento',label:'¿Cuál es el documento? Escribe omitir si no lo tienes.',kind:'text',required:false},
      {key:'direccion',label:'¿Cuál es la dirección? Escribe omitir si no aplica.',kind:'text',required:false},
      {key:'notas',label:'¿Quieres guardar una nota? Escribe omitir si no.',kind:'text',required:false}
    ];
    if (entity === 'loan') {
      const fs=[
      {key:'clienteId',label:'¿A qué cliente le prestaste?',kind:'clientChoice',required:true},
      {key:'monto',label:'¿Cuánto dinero prestaste?',kind:'amount',required:true},
      {key:'tasa',label:'¿Qué tasa mensual acordaron? Escribe 0 si no hay intereses.',kind:'number',required:true},
      {key:'cuotas',label:'¿En cuántas cuotas se pagará?',kind:'positiveNumber',required:true},
      {key:'frecuencia',label:'¿Cada cuánto se paga?',kind:'choice',choices:[{value:'semanal',label:'Semanal'},{value:'quincenal',label:'Quincenal'},{value:'mensual',label:'Mensual'}],required:true},
      {key:'fecha',label:'¿En qué fecha entregaste el préstamo?',kind:'date',required:true},
      {key:'descripcion',label:'¿Quieres añadir una descripción? Escribe omitir si no.',kind:'text',required:false},
      {key:'source',label:'¿De dónde sale el dinero?',kind:'choice',choices:[],required:true}
      ];
      if(data.source==='saving')fs.push({key:'sourceSaving',label:'¿De cuál ahorro saldrá el dinero?',kind:'savingChoice',required:true});
      return fs;
    }
    if (entity === 'category') return [
      {key:'name',label:'¿Cómo se llamará la categoría?',kind:'text',required:true},
      {key:'type',label:'¿La categoría será para ingresos o gastos?',kind:'choice',choices:[{value:'income',label:'Ingresos'},{value:'expense',label:'Gastos'}],required:true},
      {key:'icon',label:'¿Qué icono quieres para identificar esta fuente?',kind:'choice',choices:CATEGORY_ICONS,required:true},
      {key:'color',label:'¿Qué color hexadecimal tendrá? Escribe omitir para usar el color por defecto.',kind:'color',required:false}
    ];
    if (entity === 'catalog') return [
      {key:'name',label:'¿Cuál es el nombre del producto o servicio?',kind:'text',required:true},
      {key:'kind',label:'¿Es producto o servicio?',kind:'choice',choices:[{value:'producto',label:'Producto'},{value:'servicio',label:'Servicio'}],required:true},
      {key:'price',label:'¿Cuál es el precio unitario?',kind:'amount',required:true},
      {key:'description',label:'¿Quieres añadir una descripción? Escribe omitir si no.',kind:'text',required:false}
    ];
    if (entity === 'invoice') {
      const fs=[];const profile=read(STORE.profile,{});
      if(!profile.name)fs.push({key:'issuerName',label:'Antes de crear el comprobante, ¿cuál es el nombre de quien lo emite?',kind:'text',required:true},{key:'issuerDocument',label:'¿Qué documento tiene el emisor? Escribe omitir si no aplica.',kind:'text',required:false},{key:'issuerAddress',label:'¿Cuál es la dirección del emisor? Escribe omitir si no aplica.',kind:'text',required:false},{key:'issuerPhone',label:'¿Cuál es el teléfono del emisor? Escribe omitir si no aplica.',kind:'text',required:false},{key:'issuerEmail',label:'¿Cuál es el correo del emisor? Escribe omitir si no aplica.',kind:'text',required:false});
      fs.push(
      {key:'invoiceClientChoice',label:'¿A qué cliente de tu lista vinculamos el comprobante? También puedes elegir captura manual.',kind:'invoiceClientChoice',required:true},
      {key:'clientName',label:'¿A quién se emitirá el comprobante? Escribe el nombre del cliente.',kind:'text',required:true},
      {key:'clientDocument',label:'¿Qué documento tiene el cliente? Escribe omitir si no aplica.',kind:'text',required:false},
      {key:'clientAddress',label:'¿Cuál es la dirección del cliente? Escribe omitir si no aplica.',kind:'text',required:false},
      {key:'clientPhone',label:'¿Cuál es el teléfono del cliente? Escribe omitir si no aplica.',kind:'text',required:false},
      {key:'date',label:'¿Cuál es la fecha del comprobante?',kind:'date',required:true},
      {key:'invoiceItem',label:'¿Qué producto o servicio vas a incluir?',kind:'catalogChoice',required:true},
      {key:'quantity',label:'¿Qué cantidad entera?',kind:'positiveInteger',required:true},
      {key:'unitPrice',label:'¿Cuál será el precio por unidad?',kind:'amount',required:true},
      {key:'taxPercent',label:'¿Qué porcentaje de impuesto quieres aplicar? Escribe 0 si no aplica.',kind:'number',required:true},
      {key:'note',label:'¿Quieres añadir una nota? Escribe omitir si no.',kind:'text',required:false}
      );return fs;
    }
    return [];
  }
  function choicesFor(field) {
    if(field.key==='sourceType'){
      const opts=[{value:'libre',label:'Dinero libre'}];
      if(itemsFor('saving').length)opts.push({value:'saving',label:'Ahorros'});
      if(itemsFor('card').length)opts.push({value:'card',label:'Tarjeta de crédito'});
      if(categoryChoices('expense').length)opts.push({value:'category',label:'Saldo de categoría'});
      return opts;
    }
    if(field.key==='source'){
      const opts=[{value:'libre',label:'Dinero libre'}];if(itemsFor('saving').length)opts.push({value:'saving',label:'Ahorros'});return opts;
    }
    if (field.kind === 'dynamicCategory') return categoryChoices(pending.data.type).map((x) => ({value:x,label:x}));
    if (field.kind === 'sourceName') {
      const type = pending.data.sourceType;
      if (type === 'saving') return itemsFor('saving').map((x) => ({value:x.id,label:x.name}));
      if (type === 'card') return itemsFor('card').map((x) => ({value:x.id,label:x.nombre}));
      if (type === 'category') return categoryChoices('expense').map((x) => ({value:x,label:x}));
    }
    if (field.kind === 'clientChoice') return itemsFor('client').map((x) => ({value:x.id,label:x.nombre}));
    if (field.kind === 'invoiceClientChoice') return [...itemsFor('client').map((x) => ({value:x.id,label:x.nombre})),{value:'__manual__',label:'Captura manual (sin ficha guardada)'}];
    if (field.kind === 'savingChoice') return itemsFor('saving').map((x) => ({value:x.id,label:x.name+' · '+formatMoney(x.currentBalance)}));
    if (field.kind === 'catalogChoice') return itemsFor('catalog').map((x) => ({value:x.id,label:`${x.name} · ${formatMoney(x.price)}`}));
    return field.choices || [];
  }
  function fieldValue(field, input) {
    const n = norm(input);
    if (!field.required && /^(omitir|saltar|no|ninguno|ninguna|no aplica|n\/a)$/.test(n)) return {ok:true,value:''};
    if (field.kind === 'choice' || field.kind === 'dynamicCategory' || field.kind === 'sourceName' || field.kind === 'clientChoice' || field.kind === 'invoiceClientChoice' || field.kind === 'catalogChoice' || field.kind === 'savingChoice') {
      const opts = choicesFor(field); const found = opts.find((o) => norm(o.value) === n || norm(o.label) === n);
      if (found) return {ok:true,value:found.value};
      if (!opts.length && (field.kind === 'clientChoice' || field.kind === 'catalogChoice' || field.kind === 'savingChoice')) return {ok:false,error:field.kind === 'clientChoice' ? 'Todavía no hay clientes. Crea primero el cliente desde el apartado Clientes.' : field.kind === 'catalogChoice' ? 'Todavía no hay productos o servicios. Crea uno desde Facturero → Productos y servicios.' : 'Todavía no hay cuentas de ahorro para elegir.'};
      return {ok:false,error:'Elige una de las opciones mostradas para evitar guardar un valor incorrecto.'};
    }
    if (field.kind === 'amount') { const v=parseAmount(input); return Number.isFinite(v) && v > 0 ? {ok:true,value:v} : {ok:false,error:'Escribe un monto mayor que cero, por ejemplo 85000.'}; }
    if (field.kind === 'amountOrZero') { const v=parseAmount(input); return Number.isFinite(v) && v >= 0 ? {ok:true,value:v} : {ok:false,error:'Escribe un monto igual o mayor que cero.'}; }
    if (field.kind === 'number') { const v=Number(String(input).replace(',','.')); return Number.isFinite(v) && v >= 0 ? {ok:true,value:v} : {ok:false,error:'Escribe un número válido igual o mayor que cero.'}; }
    if (field.kind === 'positiveNumber') { const v=Number(String(input).replace(',','.')); return Number.isFinite(v) && v > 0 ? {ok:true,value:v} : {ok:false,error:'Escribe un número mayor que cero.'}; }
    if (field.kind === 'positiveInteger') { const v=Number(String(input).replace(',','.')); return Number.isInteger(v) && v > 0 ? {ok:true,value:v} : {ok:false,error:'Escribe una cantidad entera mayor que cero.'}; }
    if (field.kind === 'date') { const d=parseDate(input); return d ? {ok:true,value:d} : {ok:false,error:'Escribe hoy, ayer o una fecha como 2026-12-12.'}; }
    if (field.kind === 'color') { const c=String(input).trim(); return /^#[0-9a-f]{6}$/i.test(c) ? {ok:true,value:c} : {ok:false,error:'Escribe un color hexadecimal como #177F71, o escribe omitir.'}; }
    if (field.kind === 'frequency') {
      const m={semanal:'semanal',quincenal:'quincenal',mensual:'mensual',libre:'libre'}; return m[n] ? {ok:true,value:m[n]} : {ok:false,error:'Responde semanal, quincenal, mensual o libre.'};
    }
    if (field.kind === 'brand') { const allowed=['visa','mastercard','amex','otra']; return allowed.includes(n) ? {ok:true,value:n} : {ok:false,error:'Responde Visa, Mastercard, American Express o Otra.'}; }
    if (field.kind === 'kind') return ['producto','servicio'].includes(n) ? {ok:true,value:n} : {ok:false,error:'Responde producto o servicio.'};
    if (field.kind === 'invoiceStatus') return ['pendiente','pagada','anulada'].includes(n) ? {ok:true,value:n} : {ok:false,error:'Responde pendiente, pagada o anulada.'};
    const value=String(input || '').trim(); return value ? {ok:true,value} : (field.required ? {ok:false,error:'Este dato es obligatorio. Escríbelo para continuar.'} : {ok:true,value:''});
  }
  function transactionSeed(text) {
    const n=norm(text); const data={};
    if (/\b(recibi|me ingresaron|me pagaron|ingreso|gan[eé])\b/.test(n)) data.type='income';
    if (/\b(gaste|pague|compre|pago de|gasto)\b/.test(n)) data.type='expense';
    const amountMatch=String(text).match(/\$?\s*(\d[\d.,]*(?:\s*(?:mil|millones?))?)/i);
    if (amountMatch) { const a=parseAmount(amountMatch[1]); if (a>0) data.amount=a; }
    if (/\bhoy\b/i.test(text)) data.date=todayLocal(); else if (/\bayer\b/i.test(text)) data.date=parseDate('ayer'); else { const d=parseDate(text); if(d)data.date=d; }
    let desc=String(text).replace(/\b(gaste|pague|compre|recibi|gan[eé]|me ingresaron|me pagaron|ingreso|registre|registrar|anota|anotar)\b/ig,' ');
    if (amountMatch) desc=desc.replace(amountMatch[0],' ');
    desc=desc.replace(/\b(hoy|ayer|en|por|de|un|una|el|la|mi|me)\b/ig,' ').replace(/[,.;]/g,' ').replace(/\s+/g,' ').trim();
    if (desc) data.description=desc;
    const cats=categoryChoices(data.type || 'expense');
    const matched=cats.find((c)=>n.includes(norm(c)));
    if(matched)data.category=matched;
    if(data.type==='expense') data.sourceType='libre';
    return data;
  }
  function beginCreate(entity, seed) {
    if (!entities[entity]) { appendMessage('assistant','No identifiqué ese apartado. Puedo trabajar con transacciones, deudas, ahorros, tarjetas, clientes, préstamos, categorías, productos/servicios y facturas.'); return; }
    if (entity==='invoice' && !itemsFor('catalog').length) { appendMessage('assistant','Para hacer un comprobante primero necesitas crear al menos un producto o servicio. Te llevo a Facturero; al volver podremos terminarlo.'); openView('facturero'); return; }
    pending={mode:'create',entity,data:Object.assign({},seed||{}),step:'fields',fields:fieldDefinitions(entity,seed||{}),index:0}; setPending(pending); appendMessage('assistant',`Vamos a crear ${entities[entity].label}. Te preguntaré los campos necesarios, uno por uno. No se guardará hasta que revises y confirmes el resumen.`); askNext();
  }
  function askNext() {
    if (!pending || pending.step!=='fields') return;
    const defs=fieldDefinitions(pending.entity,pending.data);
    pending.fields=defs;
    while (pending.index<defs.length && Object.prototype.hasOwnProperty.call(pending.data,defs[pending.index].key)) pending.index++;
    if (pending.index>=defs.length) { showCreatePreview(); return; }
    const field=defs[pending.index]; const options=choicesFor(field);
    setPending(pending); appendMessage('assistant',field.label,options.length?options:undefined);
  }
  function labelForField(entity,key) {
    const all=fieldDefinitions(entity,{}); const f=all.find((x)=>x.key===key); return f?f.label.replace(/^¿|\?$/g,''):key;
  }
  function showCreatePreview() {
    pending.step='confirm'; setPending(pending);
    const d=pending.data; let summary='';
    if(pending.entity==='transaction') summary=`${d.type==='income'?'Ingreso':'Gasto'} · ${d.description} · ${formatMoney(d.amount)} · ${d.date} · ${d.category}`;
    else if(pending.entity==='saving') summary=`Ahorro “${d.name}” · meta ${formatMoney(d.goal)} · inicia con ${formatMoney(d.currentBalance)} · ${d.frecuencia}`;
    else if(pending.entity==='invoice') summary=`Comprobante para ${d.clientName} · ${d.date} · ${d.quantity} × ítem seleccionado · precio ${formatMoney(d.unitPrice)} · impuesto ${d.taxPercent}%`;
    else summary=`${entities[pending.entity].label}: `+Object.entries(d).map(([k,v])=>`${labelForField(pending.entity,k)}: ${typeof v==='number'&&/amount|monto|goal|price|cupo|balance/i.test(k)?formatMoney(v):String(v)}`).join(' · ');
    appendMessage('assistant',`Revisa antes de guardar:\n${summary}\n¿Confirmas este registro?`,[{value:'confirmar',label:'Confirmar y guardar'},{value:'cancelar',label:'Cancelar'}]);
  }
  function handleFieldAnswer(input) {
    const field=pending.fields[pending.index]; if (!field) return askNext();
    const parsed=fieldValue(field,input);
    if(!parsed.ok){appendMessage('assistant',parsed.error);return;}
    pending.data[field.key]=parsed.value;
    if(field.key==='invoiceClientChoice'){
      if(parsed.value==='__manual__')pending.data.clientId='';
      else{
        const client=itemsFor('client').find((x)=>x.id===parsed.value);if(!client){appendMessage('assistant','Ese cliente ya no está disponible. Elige otro o usa captura manual.');return;}
        pending.data.clientId=client.id;pending.data.clientName=client.nombre||'';pending.data.clientDocument=client.documento||'';pending.data.clientAddress=client.direccion||'';pending.data.clientPhone=client.telefono||'';
      }
    }
    if(field.key==='type' && parsed.value==='income') pending.data.sourceType='libre';
    pending.index++; setPending(pending); askNext();
  }
  function handleCreateConfirm(answer) {
    if (/^(confirmar|si|sí|guardar|confirmar y guardar)$/i.test(norm(answer))) {
      try { commitCreate(pending.entity,pending.data); appendMessage('assistant',`Listo. Guardé ${entities[pending.entity].label} en tu cuenta y en la vista correspondiente.`); const view=entities[pending.entity].view; setPending(null); openView(view); }
      catch(e){appendMessage('assistant',`No pude guardar el cambio: ${e.message}`, [{value:'confirmar',label:'Reintentar guardado'},{value:'cancelar',label:'Cancelar'}]);}
    } else if (/^(cancelar|no)$/i.test(norm(answer))) { setPending(null); appendMessage('assistant','Cancelé el registro. No guardé cambios.'); }
    else appendMessage('assistant','Responde “confirmar” o “cancelar” para continuar.');
  }
  function commitCreate(entity,d) {
    if(entity==='transaction') {
      let sourceCat=null,sourceType='libre',sourceTarjetaId=null;
      if(d.type==='expense') {
        if(d.sourceType==='saving') { const sav=itemsFor('saving').find((x)=>x.id===d.sourceName); if(!sav) throw new Error('No encontré ese ahorro.'); if(d.amount>Number(sav.currentBalance||0)) throw new Error('El monto excede el saldo de ese ahorro.'); sav.currentBalance-=d.amount; sav.transactions=sav.transactions||[]; sav.transactions.push({id:window.genId(),type:'use',amount:d.amount,description:'Gasto: '+d.description,date:d.date}); setItems('saving',itemsFor('saving').map((x)=>x.id===sav.id?sav:x)); sourceType='saving'; }
        if(d.sourceType==='card') { const card=itemsFor('card').find((x)=>x.id===d.sourceName);if(!card)throw new Error('No encontré esa tarjeta.');if(d.amount>Number(window.calcTcCupoDisponible?window.calcTcCupoDisponible(card):card.cupoAprobado||0))throw new Error('El gasto supera el cupo disponible de esa tarjeta.');sourceType='tarjeta';sourceTarjetaId=d.sourceName; }
        if(d.sourceType==='category') { sourceCat=d.sourceName; sourceType='category'; }
      }
      addRecord('transaction',{id:window.genId(),type:d.type,description:d.description,amount:d.amount,date:d.date,category:d.category,concepto:'',sourceCat,sourceType,sourceTarjetaId});
      if(window.renderTransactions)window.renderTransactions(); if(window.updateChips)window.updateChips(); if(window.renderDashboard)window.renderDashboard(); return;
    }
    if(entity==='debt') {
      const rate=Number(d.interestRate)||0,months=Math.max(1,Number(d.months)||12),type=d.debtType;
      if(type==='tarjeta'&&(Number(d.cardUsed)>Number(d.cardLimit)||Number(d.cardLimit)<=0))throw new Error('El saldo usado no puede superar el cupo aprobado.');
      const debt={id:window.genId(),creditor:d.creditor,description:d.description||'',debtType:type,totalAmount:d.totalAmount,interestRate:rate,months,cuota:window.calcCuotaMensual?window.calcCuotaMensual(d.totalAmount,rate,months):Math.round(d.totalAmount/months),hasAporte:false,aporteBase:0,aporteAjustes:[],hasSeguro:false,seguroBase:0,seguroAjustes:[],startDate:d.startDate,remainingBalance:type==='tarjeta'?Number(d.cardUsed||0):d.totalAmount,gastado:0,tarjeta:type==='tarjeta'?{cupoAprobado:Number(d.cardLimit),cupoUsado:Number(d.cardUsed||0),diaCorte:Number(d.cardCutDay)||0,diaPago:Number(d.cardPayDay)||0,tasaTarjeta:rate}:null,payments:[]};
      addRecord('debt',debt);
      if(type==='efectivo')addRecord('transaction',{id:window.genId(),type:'income',description:'Préstamo: '+d.creditor+(d.description?' — '+d.description:''),amount:d.totalAmount,date:d.startDate,category:'Préstamo recibido',origin:'debt_income',debtId:debt.id});
      if(window.renderDebts)window.renderDebts();if(window.updateChips)window.updateChips();return;
    }
    if(entity==='saving') {
      const amount=Number(d.currentBalance)||0;const transactions=amount>0?[{id:window.genId(),type:'deposit',amount,date:todayLocal(),description:'Saldo inicial'}]:[];
      addRecord('saving',{id:window.genId(),name:d.name,description:d.description||'',goal:Number(d.goal)||0,frecuencia:d.frecuencia,currentBalance:amount,transactions});
      if(window.renderSavings)window.renderSavings();if(window.updateChips)window.updateChips();return;
    }
    if(entity==='card') { addRecord('card',{id:window.genId(),nombre:d.nombre,franquicia:d.franquicia,cupoAprobado:d.cupoAprobado,cupoUsado:0,tasa:Number(d.tasa)||0,diaCorte:Number(d.diaCorte)||0,diaPago:Number(d.diaPago)||0,descripcion:d.descripcion||'',fechaInicio:''});if(window.renderTarjetas)window.renderTarjetas();return; }
    if(entity==='client') { addRecord('client',{id:window.genId(),nombre:d.nombre,telefono:d.telefono||'',documento:d.documento||'',direccion:d.direccion||'',notas:d.notas||''});if(window.renderClientes)window.renderClientes();if(window.rebuildClienteSelect)window.rebuildClienteSelect();return; }
    if(entity==='loan') {
      const client=itemsFor('client').find((x)=>x.id===d.clienteId);if(!client)throw new Error('El cliente ya no está disponible.');
      const months=Math.max(1,Number(d.cuotas)||1),amount=Number(d.monto),rate=Number(d.tasa)||0,frequency=d.frecuencia;
      let sourceType='libre',sourceSavingId=null;
      if(d.source==='saving'){
        const saving=itemsFor('saving').find((x)=>x.id===d.sourceSaving);if(!saving)throw new Error('No encontré la cuenta de ahorro elegida.');
        if(amount>Number(saving.currentBalance||0))throw new Error('El préstamo supera el saldo disponible en esa cuenta de ahorro.');
        saving.currentBalance-=amount;saving.transactions=saving.transactions||[];saving.transactions.push({id:window.genId(),type:'use',amount,description:'Préstamo a '+client.nombre,date:d.fecha,origin:'loan_disbursement'});setItems('saving',itemsFor('saving').map((x)=>x.id===saving.id?saving:x));sourceType='saving';sourceSavingId=saving.id;
      }
      const plan=window.generarPlanPagos?window.generarPlanPagos(amount,rate,months,frequency,d.fecha):[];
      const cuota=window.calcCuotaPrestamo?window.calcCuotaPrestamo(amount,rate,months):Math.round(amount/months);
      const loan={id:window.genId(),clienteId:client.id,monto:amount,saldo:amount,tasa:rate,cuotas:months,frecuencia:frequency,cuotaFija:Math.round(cuota),fecha:d.fecha,descripcion:d.descripcion||'',planPagos:plan,abonos:[]};
      addRecord('loan',loan);addRecord('transaction',{id:window.genId(),type:'expense',description:'Préstamo a '+client.nombre+(loan.descripcion?' — '+loan.descripcion:''),amount,date:d.fecha,category:'Otro',origin:'prestamo_salida',prestamoId:loan.id,sourceCat:null,sourceType,sourceSavingId});if(window.renderPrestamos)window.renderPrestamos();if(window.updateChips)window.updateChips();return;
    }
    if(entity==='category') { const icon=CATEGORY_ICONS.some((item)=>item.value===d.icon)?d.icon:'bi-tag-fill';addRecord('category',{id:window.genId(),name:d.name.trim(),type:d.type,icon,color:d.color||'#177f71',concepts:[]});if(window.renderCategorias)window.renderCategorias();if(window.rebuildCatSelects)window.rebuildCatSelects();return; }
    if(entity==='catalog') { const now=Date.now();addRecord('catalog',{id:window.genId(),name:d.name.trim(),kind:d.kind,price:Number(d.price),description:d.description||'',createdAt:new Date(now).toISOString()});renderFacturero();return; }
    if(entity==='invoice') {
      const item=itemsFor('catalog').find((x)=>x.id===d.invoiceItem);if(!item)throw new Error('El producto o servicio elegido ya no existe.');
      if(d.issuerName)write(STORE.profile,{name:d.issuerName,document:d.issuerDocument||'',address:d.issuerAddress||'',phone:d.issuerPhone||'',email:d.issuerEmail||''});
      createInvoiceRecord({clientId:d.clientId||null,client:{name:d.clientName,document:d.clientDocument||'',address:d.clientAddress||'',phone:d.clientPhone||''},date:d.date,lines:[{itemId:item.id,name:item.name,kind:item.kind,quantity:Number(d.quantity),unitPrice:Number(d.unitPrice)}],taxPercent:Number(d.taxPercent)||0,notes:d.note||''});return;
    }
    throw new Error('Ese tipo de registro todavía no tiene una acción de alta configurada.');
  }
  function queryTerms(query, entity) {
    const stop=new Set(('quiero puedes por favor me mi mis el la los las un una de del en para que cuales cual cuanto cuanta cuantos cuantas mostrar muestra ver lista listar consulta consultar buscar busca dime abre abrir tengo tiene hay resumen balance saldo total monto mes mensual semana semanal semana hoy ayer este esta registrar registra registrar anotar anota crear crea agregar agrega anadir anade borrar eliminar editar modificar actualizar gasto gastos gaste gastado egreso egresos ingreso ingresos recibi recibido ingresaron pagaron pague cobre cobro gane ganancia transaccion transacciones movimiento movimientos ahorro ahorros ahorrado deuda deudas debo deben tarjeta tarjetas cliente clientes prestamo prestamos categoria categorias producto productos servicio servicios facturero factura facturas comprobante comprobantes').split(' '));
    const entityWords={transaction:'transaccion transacciones movimiento movimientos gasto gastos gaste gastado egreso egresos ingreso ingresos recibi pague cobre cobro gane pago pagos compra compras',debt:'deuda deudas acreedor acreedores debo deben',saving:'ahorro ahorros ahorrado meta',card:'tarjeta tarjetas cupo',client:'cliente clientes',loan:'prestamo prestamos deben',category:'categoria categorias',catalog:'producto productos servicio servicios catalogo',invoice:'factura facturas comprobante comprobantes recibo recibos'};
    (entityWords[entity]||'').split(' ').forEach((word)=>stop.add(word));
    return norm(query).split(' ').filter((word)=>word.length>1&&!stop.has(word));
  }
  function recordSearchText(entity, row) {
    const fields={transaction:[row.description,row.category,row.type==='income'?'ingreso entrada recibido':'gasto egreso salida',row.date],debt:[row.creditor,row.description,row.debtType],saving:[row.name,row.description],card:[row.nombre,row.descripcion,row.franquicia],client:[row.nombre,row.telefono,row.documento,row.direccion,row.notas],loan:[entities.loan.names(row),row.descripcion,row.fecha],category:[row.name,row.type],catalog:[row.name,row.kind,row.description],invoice:[row.number,row.client?.name,row.status,row.notes,row.date]};
    return norm(`${entities[entity].names(row)} ${JSON.stringify(row)} ${(fields[entity]||[]).filter(Boolean).join(' ')}`);
  }
  function recordsForQuery(entity, query) {
    let rows=itemsFor(entity); const n=norm(query), terms=queryTerms(query,entity);
    if(entity==='transaction'){
      if(/\bhoy\b/.test(n))rows=rows.filter((r)=>r.date===todayLocal());
      else if(/\bayer\b/.test(n)){const d=new Date();d.setDate(d.getDate()-1);const yesterday=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');rows=rows.filter((r)=>r.date===yesterday);}
      else if(/\b(esta semana|semanal)\b/.test(n)){const now=new Date(),day=(now.getDay()+6)%7;now.setDate(now.getDate()-day);const start=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');rows=rows.filter((r)=>String(r.date||'')>=start&&String(r.date||'')<=todayLocal());}
      else if(/\b(este mes|del mes|mensual)\b/.test(n)){const month=todayLocal().slice(0,7);rows=rows.filter((r)=>String(r.date||'').startsWith(month));}
      else if(/\b(este ano|del ano|anual)\b/.test(n)){const year=todayLocal().slice(0,4);rows=rows.filter((r)=>String(r.date||'').startsWith(year));}
      if(/\b(gaste|gastado|gastos|egreso|egresos|pague|compre)\b/.test(n))rows=rows.filter((r)=>r.type==='expense');
      else if(/\b(recibi|ingreso|ingresos|cobre|cobro|gane|ganancia)\b/.test(n))rows=rows.filter((r)=>r.type==='income');
    }
    if(terms.length)rows=rows.filter((r)=>{const text=recordSearchText(entity,r);return terms.every((term)=>text.includes(term));});
    return rows;
  }
  function summarizeQuery(entity, text, rows) {
    if(!/\b(cuanto|cuanta|cuantos|cuantas|total|saldo|balance|resumen)\b/.test(norm(text)))return false;
    const n=norm(text);let message='';
    if(entity==='transaction'){
      const income=rows.filter((r)=>r.type==='income').reduce((sum,r)=>sum+Number(r.amount||0),0),expense=rows.filter((r)=>r.type==='expense').reduce((sum,r)=>sum+Number(r.amount||0),0);
      const period=/\bhoy\b/.test(n)?'de hoy':/\bayer\b/.test(n)?'de ayer':/semana/.test(n)?'de esta semana':/mes/.test(n)?'de este mes':'del periodo consultado';
      message=`Resumen ${period}: ingresos ${formatMoney(income)}, gastos ${formatMoney(expense)}, balance neto ${formatMoney(income-expense)} (${rows.length} movimientos).`;
    } else if(entity==='saving'){
      const balance=rows.reduce((sum,r)=>sum+Number(r.currentBalance||0),0),goal=rows.reduce((sum,r)=>sum+Number(r.goal||0),0);message=`Ahorros: saldo acumulado ${formatMoney(balance)}${goal?` · metas acumuladas ${formatMoney(goal)}`:''} (${rows.length} cuentas).`;
    } else if(entity==='debt'){
      const balance=rows.reduce((sum,r)=>sum+Number(r.remainingBalance??r.totalAmount??0),0);message=`Deudas: saldo pendiente total ${formatMoney(balance)} (${rows.length} registros).`;
    } else if(entity==='loan'){
      const balance=rows.reduce((sum,r)=>sum+Number(r.saldo??r.monto??0),0);message=`Préstamos: saldo por cobrar ${formatMoney(balance)} (${rows.length} registros).`;
    } else if(entity==='card'){
      const limit=rows.reduce((sum,r)=>sum+Number(r.cupoAprobado||0),0),used=rows.reduce((sum,r)=>sum+Number(r.cupoUsado||0),0);message=`Tarjetas: cupo aprobado ${formatMoney(limit)} · utilizado ${formatMoney(used)} · disponible ${formatMoney(Math.max(0,limit-used))} (${rows.length} tarjetas).`;
    } else if(entity==='invoice'){
      const total=rows.filter((r)=>r.status!=='anulada').reduce((sum,r)=>sum+Number(r.total||0),0),pendingTotal=rows.filter((r)=>r.status==='pendiente').reduce((sum,r)=>sum+Number(r.total||0),0);message=`Facturas: total vigente ${formatMoney(total)} · pendiente de pago ${formatMoney(pendingTotal)} (${rows.length} registros).`;
    } else return false;
    appendMessage('assistant',message);openView(entities[entity].view);return true;
  }
  function allRecordsText(entity, query) {
    const def=entities[entity], rows=recordsForQuery(entity,query), terms=queryTerms(query,entity);
    if(summarizeQuery(entity,query,rows))return '';
    if(!rows.length)return `No encontré ${def.plural}${terms.length?' que coincidan con “'+terms.join(' ')+'”':''}.`;
    const lines=rows.slice(0,12).map((r,i)=>{
      const amount=r.amount!=null?formatMoney(r.amount):r.totalAmount!=null?formatMoney(r.remainingBalance??r.totalAmount):r.currentBalance!=null?'saldo '+formatMoney(r.currentBalance):r.price!=null?formatMoney(r.price):r.monto!=null?formatMoney(r.saldo??r.monto):r.total!=null?formatMoney(r.total):'';
      const detail=entity==='transaction'?` · ${r.type==='income'?'Ingreso':'Gasto'} · ${r.date||''} · ${r.category||''}`:entity==='invoice'?` · ${r.status||'pendiente'} · ${r.date||''}`:r.description?` · ${r.description}`:'';
      return `${i+1}. ${def.names(r)}${amount?' · '+amount:''}${detail}`;
    });
    appendMessage('assistant',`${def.plural[0].toUpperCase()+def.plural.slice(1)} (${rows.length}):\n${lines.join('\n')}${rows.length>12?'\n…mostrando las primeras 12.':''}`);
    openView(def.view); return '';
  }
  function startTargetAction(action, entity) {
    pending={mode:action,entity,step:'target',data:{}};setPending(pending);
    const rows=itemsFor(entity);if(!rows.length){appendMessage('assistant',`No hay ${entities[entity].plural} para ${action==='delete'?'eliminar':'modificar'}.`);setPending(null);return;}
    appendMessage('assistant',`¿Cuál ${entities[entity].label} quieres ${action==='delete'?'eliminar':'modificar'}? Escríbeme el nombre, concepto o parte de la descripción.`);
  }
  function findRecord(entity, query) {
    const q=norm(query);if(!q)return [];
    const tokens=queryTerms(query,entity);
    return itemsFor(entity).filter((r)=>{const text=recordSearchText(entity,r),hits=tokens.filter((t)=>text.includes(t)).length;return text.includes(q)||(tokens.length>0&&hits>=Math.max(1,Math.ceil(tokens.length*.7)));});
  }
  function handleTargetAnswer(text) {
    const matches=findRecord(pending.entity,text);
    if(matches.length!==1){
      if(matches.length>1){appendMessage('assistant','Encontré varios registros parecidos. Escribe más del nombre o la descripción para no modificar el equivocado:\n'+matches.slice(0,8).map((r)=>'• '+entities[pending.entity].names(r)).join('\n'));return;}
      appendMessage('assistant','No encontré una coincidencia exacta. Revisa el nombre y vuelve a escribirlo; no haré cambios si no identifico un solo registro.');return;
    }
    pending.data.targetId=matches[0].id; pending.data.targetName=entities[pending.entity].names(matches[0]);
    if(pending.mode==='delete'){pending.step='confirm';setPending(pending);appendMessage('assistant',`Voy a eliminar “${pending.data.targetName}”. Esto no se puede deshacer. ¿Confirmas?`,[{value:'confirmar',label:'Sí, eliminar'},{value:'cancelar',label:'Cancelar'}]);return;}
    pending.step='field';setPending(pending);
    const fields=entities[pending.entity].updates||[];
    appendMessage('assistant',`¿Qué dato quieres cambiar de “${pending.data.targetName}”?`,fields.map((f)=>({value:f[0],label:f[1]})));
  }
  function handleUpdateField(text) {
    const fields=entities[pending.entity].updates||[];const n=norm(text);let field=fields.find((f)=>norm(f[0])===n||norm(f[1])===n);
    if(!field){appendMessage('assistant','Elige uno de los campos mostrados para editar.');return;}
    pending.data.field=field[0];pending.data.fieldLabel=field[1];pending.data.kind=field[2];
    if(pending.entity==='category'&&field[0]==='name'){const old=itemsFor('category').find((x)=>x.id===pending.data.targetId);pending.data.oldValue=old?.name||'';}
    pending.step='value';setPending(pending);appendMessage('assistant',`¿Cuál es el nuevo valor para ${field[1]}?`);
  }
  function applyUpdateValue(text) {
    const kind=pending.data.kind;let value=text.trim();
    if(kind==='amount'){value=parseAmount(text);if(!Number.isFinite(value)||value<=0){appendMessage('assistant','Escribe un monto válido mayor que cero.');return;}}
    if(kind==='number'){value=Number(text.replace(',','.'));if(!Number.isFinite(value)||value<0){appendMessage('assistant','Escribe un número válido igual o mayor que cero.');return;}}
    if(kind==='date'){value=parseDate(text);if(!value){appendMessage('assistant','Escribe hoy, ayer o la fecha AAAA-MM-DD.');return;}}
    if(kind==='color'&&!/^#[0-9a-f]{6}$/i.test(value)){appendMessage('assistant','Escribe el color hexadecimal, por ejemplo #177F71.');return;}
    if(kind==='frequency'&&!['semanal','quincenal','mensual','libre'].includes(norm(value))){appendMessage('assistant','Responde semanal, quincenal, mensual o libre.');return;}
    if(kind==='brand'&&!['visa','mastercard','amex','otra'].includes(norm(value))){appendMessage('assistant','Responde Visa, Mastercard, Amex u Otra.');return;}
    if(kind==='kind'&&!['producto','servicio'].includes(norm(value))){appendMessage('assistant','Responde producto o servicio.');return;}
    if(kind==='invoiceStatus'&&!['pendiente','pagada','anulada'].includes(norm(value))){appendMessage('assistant','Responde pendiente, pagada o anulada.');return;}
    pending.data.newValue=value;pending.step='confirm';setPending(pending);appendMessage('assistant',`Cambiaré ${pending.data.fieldLabel} de “${pending.data.targetName}” a “${value}”. ¿Confirmas?`,[{value:'confirmar',label:'Confirmar cambio'},{value:'cancelar',label:'Cancelar'}]);
  }
  function commitUpdate(p) {
    const rows=itemsFor(p.entity), idx=rows.findIndex((r)=>r.id===p.data.targetId);if(idx<0)throw new Error('El registro ya no existe.');
    if(p.entity==='invoice'&&p.data.field==='status'){if(!setInvoiceStatus(p.data.targetId,p.data.newValue))throw new Error('No se cambió el estado. Revisa el mensaje sobre posibles ingresos duplicados.');return rows[idx];}
    const row=rows[idx], field=p.data.field, val=p.data.newValue;
    if(p.entity==='transaction'&&row.origin)throw new Error('Este movimiento está vinculado a otro registro y no se puede editar directamente. Adminístralo desde su panel de origen para conservar la conciliación.');
    if(p.entity==='invoice'&&field.startsWith('client.'))row.client.name=val;else row[field]=val;
    if(p.entity==='category'&&field==='name')itemsFor('transaction').forEach((t)=>{if(t.category===p.data.oldValue)t.category=val;});
    if(p.entity==='loan'&&['tasa','cuotas','frecuencia'].includes(field)){
      const months=Number(row.cuotas)||1;row.planPagos=window.generarPlanPagos?window.generarPlanPagos(row.monto,Number(row.tasa)||0,months,row.frecuencia,row.fecha):row.planPagos;
      row.cuotaFija=window.calcCuotaPrestamo?Math.round(window.calcCuotaPrestamo(row.monto,Number(row.tasa)||0,months)):row.cuotaFija;
    }
    setItems(p.entity,rows);
    if(p.entity==='category'&&field==='name')setItems('transaction',itemsFor('transaction'));
    return row;
  }
  function commitDelete(p) {
    const before=itemsFor(p.entity), row=before.find((r)=>r.id===p.data.targetId);if(!row)throw new Error('El registro ya no existe.');
    if(p.entity==='client'&&(itemsFor('invoice').some((x)=>x.clientId===row.id)||itemsFor('loan').some((x)=>x.clienteId===row.id)))throw new Error('No se puede eliminar un cliente con comprobantes o préstamos vinculados. Primero conserva o reasigna esos registros desde sus paneles.');
    if(p.entity==='invoice'&&(row.status==='pagada'||row.status==='anulada'||row.incomeTransactionId))throw new Error('No se puede borrar un comprobante con historial de pago. Anúlalo para registrar la reversión y conservar la trazabilidad.');
    if(p.entity==='transaction'&&row.origin)throw new Error('Este movimiento está vinculado a otro registro. Adminístralo desde su panel de origen para conservar la conciliación.');
    setItems(p.entity,before.filter((r)=>r.id!==p.data.targetId));
    if(p.entity==='saving'&&row.currentBalance>0)appendMessage('assistant','Nota: el ahorro eliminado tenía saldo. El historial de movimientos no se borra automáticamente de Transacciones.');
    if(p.entity==='invoice')renderFacturero();
  }
  function handlePending(text) {
    const answer=norm(text);
    if(/^(cancelar|cancela|detener|olvidalo|olvida|salir|no continuar|descartar)$/.test(answer)){setPending(null);appendMessage('assistant','Cancelé la operación; no guardé cambios.');return;}
    if(pending.mode==='create'){
      if(pending.step==='fields')return handleFieldAnswer(text);
      if(pending.step==='confirm')return handleCreateConfirm(text);
    }
    if(pending.mode==='update'){
      if(pending.step==='target')return handleTargetAnswer(text);
      if(pending.step==='field')return handleUpdateField(text);
      if(pending.step==='value')return applyUpdateValue(text);
      if(pending.step==='confirm'){
        if(/^(confirmar|si|sí|guardar|confirmar cambio|reintentar guardado)$/.test(answer)){const p=pending;try{commitUpdate(p);setPending(null);appendMessage('assistant','Cambio aplicado. Ya quedó guardado.');openView(entities[p.entity].view);}catch(e){appendMessage('assistant',`No pude modificarlo: ${e.message}`, [{value:'confirmar',label:'Reintentar cambio'},{value:'cancelar',label:'Cancelar'}]);}}
        else appendMessage('assistant','Responde “confirmar” o “cancelar”.');return;
      }
    }
    if(pending.mode==='await-entity'){
      const action=pending.action||'query';let entity=entities[answer]?answer:detectEntity(text);
      if(!entity)entity=Object.keys(entities).find((e)=>norm(entities[e].label)===answer||norm(entities[e].plural)===answer)||'';
      if(!entity){appendMessage('assistant','No identifiqué el apartado. Elige uno de los botones para continuar.',Object.keys(entities).map((e)=>({value:e,label:entities[e].plural})));return;}
      const originalText=pending.originalText||text;setPending(null);routeAction(action,entity,originalText);return;
    }
    if(pending.mode==='delete'){
      if(pending.step==='target')return handleTargetAnswer(text);
      if(pending.step==='confirm'){
        if(/^(confirmar|si|sí|eliminar|si eliminar|confirmar y eliminar|reintentar eliminacion)$/.test(answer)){const p=pending;try{commitDelete(p);setPending(null);appendMessage('assistant','Registro eliminado.');openView(entities[p.entity].view);}catch(e){appendMessage('assistant',`No pude eliminarlo: ${e.message}`, [{value:'confirmar',label:'Reintentar eliminación'},{value:'cancelar',label:'Cancelar'}]);}}
        else appendMessage('assistant','Responde “confirmar” o “cancelar”.');return;
      }
    }
    if(pending.mode==='await-action'){
      const act=detectAction(text);
      if(!['create','update','delete','query'].includes(act)){const ent=pending.entity;appendMessage('assistant',`No identifiqué la acción para ${entities[ent].plural}. Elige una opción.`,[{value:'consultar',label:'Consultar'},{value:'crear',label:'Crear'},{value:'modificar',label:'Modificar'},{value:'eliminar',label:'Eliminar'}]);return;}
      const ent=pending.entity,originalText=pending.originalText||text;setPending(null);routeAction(act,ent,act==='create'&&ent==='transaction'?text:originalText);return;
    }
    appendMessage('assistant','No pude recuperar el paso pendiente. Escribe “cancelar” para detenerlo, o vuelve a indicar qué quieres hacer.');
  }
  function routeAction(action,entity,text) {
    if(['dashboard','history','config','about'].includes(entity)){
      const views={dashboard:'dashboard',history:'historial',config:'config',about:'about'};
      if(action==='query'){openView(views[entity]);appendMessage('assistant',`Abrí el apartado ${entity==='history'?'Historial':entity==='config'?'Configuración':entity==='about'?'Acerca de':'Dashboard'}.`);return;}
      appendMessage('assistant','Ese apartado es de consulta y navegación. Para gestionar información, dime qué quieres hacer con transacciones, categorías, deudas, ahorros, tarjetas, clientes, préstamos o facturas.');return;
    }
    if(action==='query'){
      if(entity){const response=allRecordsText(entity,text);if(response)appendMessage('assistant',response);return;}
      const tx=itemsFor('transaction'), month=todayLocal().slice(0,7), current=tx.filter((t)=>String(t.date||'').startsWith(month));
      const income=current.filter((t)=>t.type==='income').reduce((s,t)=>s+Number(t.amount||0),0), expense=current.filter((t)=>t.type==='expense').reduce((s,t)=>s+Number(t.amount||0),0);
      appendMessage('assistant',`Resumen del mes: ingresos ${formatMoney(income)}, gastos ${formatMoney(expense)}, balance ${formatMoney(income-expense)}. También puedo consultar ahorros, deudas, tarjetas, préstamos, clientes, categorías, productos/servicios y facturas.`);return;
    }
    if(action==='create'){
      const seed=entity==='transaction'?transactionSeed(text):{};
      if(entity==='invoice'&&!itemsFor('catalog').length){appendMessage('assistant','Para emitir un comprobante, registra primero un producto o servicio en Facturero.');openView('facturero');return;}
      beginCreate(entity,seed);return;
    }
    if(action==='update'||action==='delete'){startTargetAction(action,entity);return;}
  }
  function submitMessage(text) {
    const input=String(text||'').trim();if(!input)return;
    appendMessage('user',input);
    const field=document.getElementById('assistantInput');if(field&&field.value===input)field.value='';
    if(pending)return handlePending(input);
    const entity=detectEntity(input),action=detectAction(input),n=norm(input);
    if(/^(ayuda|help|hola|buenas|buenos dias|buenas tardes)$/.test(n)){
      appendMessage('assistant','Puedo consultar, resumir, crear, modificar o eliminar transacciones, categorías, deudas, ahorros, tarjetas, clientes, préstamos, productos/servicios y facturas. También puedo abrir Dashboard, Historial y Configuración. Ejemplos: “¿cuánto gasté este mes?”, “muéstrame mis categorías”, “registra un gasto de 25.000 en mercado”, “crea un cliente”, “modifica la deuda de Banco X” o “abre el historial”. Para guardar te pediré los datos faltantes y confirmaré contigo.');return;
    }
    if(entity&&['dashboard','history','config','about'].includes(entity)){routeAction(action||'query',entity,input);return;}
    if(!action&&entity){pending={mode:'await-action',entity,originalText:input};setPending(pending);appendMessage('assistant',`¿Qué quieres hacer con ${entities[entity].plural}?`,[{value:'consultar',label:'Consultar'},{value:'crear',label:'Crear'},{value:'modificar',label:'Modificar'},{value:'eliminar',label:'Eliminar'}]);return;}
    if(action==='cancel'){appendMessage('assistant','No hay una operación pendiente.');return;}
    if(!entity&&action){pending={mode:'await-entity',action,originalText:input};setPending(pending);appendMessage('assistant','¿En qué apartado quieres trabajar?',Object.keys(entities).map((e)=>({value:e,label:entities[e].plural})));return;}
    if(action&&entity)return routeAction(action,entity,input);
    appendMessage('assistant','No entendí la solicitud. Dime el apartado (transacciones, deudas, ahorros, tarjetas, clientes, préstamos, categorías, facturero) y si quieres consultar, crear, modificar o eliminar. No haré cambios por una instrucción ambigua.');
  }
  function safeSubmitMessage(text) {
    try { return submitMessage(text); }
    catch(e) {
      console.error('[FinanzApp] Error del asistente financiero',e);
      try { appendMessage('assistant','Tuve un problema procesando esa respuesta. No confirmaré que se guardó. Inténtalo otra vez o escribe “cancelar” para detener la operación.'); }
      catch(_) { const box=document.getElementById('assistantMessages');if(box){const p=document.createElement('p');p.textContent='Error al procesar. No confirmé el guardado; inténtalo de nuevo o cancela.';box.appendChild(p);} }
      return false;
    }
  }

  function htmlList(items, render) { return items.map(render).join(''); }
  function renderFacturero() {
    const catalog=read(STORE.catalog,[]), invoices=read(STORE.invoices,[]), profile=read(STORE.profile,{});
    const tbody=document.getElementById('billingCatalogRows');
    if(tbody)tbody.innerHTML=catalog.length?htmlList(catalog,(x)=>`<tr><td>${escapeHtml(x.name)}</td><td><span class="fa-pill">${x.kind==='servicio'?'Servicio':'Producto'}</span></td><td>${formatMoney(x.price)}</td><td>${escapeHtml(x.description||'—')}</td><td><button class="btn btn-sm fa-icon-btn" data-item-edit="${escapeHtml(x.id)}" title="Editar"><i class="bi bi-pencil"></i></button> <button class="btn btn-sm fa-icon-btn text-danger" data-item-delete="${escapeHtml(x.id)}" title="Eliminar"><i class="bi bi-trash"></i></button></td></tr>`).join(''):'<tr><td colspan="5" class="text-center py-4 text-muted">Aún no hay productos o servicios.</td></tr>';
    const sel=document.getElementById('invoiceItemSelect');
    if(sel){const previous=sel.value;sel.innerHTML='<option value="">Selecciona producto o servicio…</option>'+catalog.map((x)=>`<option value="${escapeHtml(x.id)}">${escapeHtml(x.name)} · ${formatMoney(x.price)}</option>`).join('');if(previous)sel.value=previous;}
    const clientSelect=document.getElementById('invoiceClientId');
    if(clientSelect){const previous=clientSelect.value,clients=itemsFor('client');clientSelect.innerHTML='<option value="">Selecciona un cliente guardado o captura uno manualmente…</option>'+clients.map((x)=>`<option value="${escapeHtml(x.id)}">${escapeHtml(x.nombre)}${x.documento?' · '+escapeHtml(x.documento):''}</option>`).join('')+'<option value="__manual__">Capturar datos manualmente (sin vincular a Clientes)</option>';if(previous&&Array.from(clientSelect.options).some((o)=>o.value===previous))clientSelect.value=previous;}
    const invBody=document.getElementById('billingInvoiceRows');
    if(invBody)invBody.innerHTML=invoices.length?invoices.slice().reverse().map((x)=>`<tr><td>${escapeHtml(x.number)}</td><td>${escapeHtml(x.client?.name||'—')}${x.clientId?'<br><small class="text-muted">Vinculado a Clientes</small>':''}</td><td>${escapeHtml(x.date)}</td><td>${formatMoney(x.total)}</td><td><span class="fa-pill ${x.status==='pagada'?'fa-pill-paid':x.status==='anulada'?'fa-pill-cancelled':''}">${escapeHtml(x.status||'pendiente')}</span></td><td><button class="btn btn-sm fa-icon-btn" data-invoice-print="${escapeHtml(x.id)}" title="Imprimir"><i class="bi bi-printer"></i></button> ${x.status==='pendiente'?`<button class="btn btn-sm fa-icon-btn text-success" data-invoice-paid="${escapeHtml(x.id)}" title="Marcar como pagado"><i class="bi bi-check2-circle"></i></button><button class="btn btn-sm fa-icon-btn text-danger" data-invoice-cancel="${escapeHtml(x.id)}" title="Anular comprobante"><i class="bi bi-x-circle"></i></button><button class="btn btn-sm fa-icon-btn text-danger" data-invoice-delete="${escapeHtml(x.id)}" title="Eliminar pendiente"><i class="bi bi-trash"></i></button>`:x.status==='pagada'?`<button class="btn btn-sm fa-icon-btn text-danger" data-invoice-cancel="${escapeHtml(x.id)}" title="Anular con reversión del ingreso"><i class="bi bi-arrow-counterclockwise"></i></button>`:''}</td></tr>`).join(''):'<tr><td colspan="6" class="text-center py-4 text-muted">Todavía no has emitido comprobantes.</td></tr>';
    ['issuerName','issuerDocument','issuerAddress','issuerPhone','issuerEmail'].forEach((id)=>{const el=document.getElementById(id);if(el)el.value=profile[id.replace('issuer','').replace(/^./,(c)=>c.toLowerCase())]||'';});
    const date=document.getElementById('invoiceDate');if(date&&!date.value)date.value=todayLocal();
    syncInvoiceClientFields();
    ensureInvoiceLine();
  }
  function syncInvoiceClientFields() {
    const select=document.getElementById('invoiceClientId');if(!select)return;
    const client=itemsFor('client').find((x)=>x.id===select.value);
    const manual=select.value==='__manual__';
    const fields={invoiceClient:client?.nombre||'',invoiceClientDocument:client?.documento||'',invoiceClientAddress:client?.direccion||'',invoiceClientPhone:client?.telefono||''};
    Object.keys(fields).forEach((id)=>{const el=document.getElementById(id);if(!el)return;el.value=client?fields[id]:'';el.readOnly=!manual;el.classList.toggle('bg-light',!manual);});
  }
  function ensureInvoiceLine() { const rows=document.getElementById('invoiceLineRows');if(rows&&!rows.children.length)addInvoiceLine(); }
  function addInvoiceLine() {
    const rows=document.getElementById('invoiceLineRows');if(!rows)return;
    const catalog=read(STORE.catalog,[]);const tr=document.createElement('tr');tr.className='fa-invoice-line';
    tr.innerHTML=`<td><select class="form-select fa-control bill-item"><option value="">Elige del catálogo…</option>${catalog.map((x)=>`<option value="${escapeHtml(x.id)}">${escapeHtml(x.name)} — ${escapeHtml(x.kind)}</option>`).join('')}</select></td><td><input class="form-control fa-control bill-qty" type="number" min="1" step="1" value="1"/></td><td><input class="form-control fa-control bill-price" type="number" min="0" step="1" placeholder="Precio"/></td><td class="bill-subtotal">${formatMoney(0)}</td><td><button type="button" class="btn btn-sm text-danger fa-icon-btn bill-remove" aria-label="Quitar producto"><i class="bi bi-x-lg"></i></button></td>`;
    const sel=tr.querySelector('.bill-item');sel.addEventListener('change',()=>{const item=catalog.find((x)=>x.id===sel.value);if(item)tr.querySelector('.bill-price').value=item.price;updateInvoiceTotal();});
    tr.querySelector('.bill-qty').addEventListener('input',updateInvoiceTotal);tr.querySelector('.bill-price').addEventListener('input',updateInvoiceTotal);
    tr.querySelector('.bill-remove').addEventListener('click',()=>{if(rows.children.length>1)tr.remove();updateInvoiceTotal();});rows.appendChild(tr);
  }
  function lineData() {
    const catalog=read(STORE.catalog,[]);return Array.from(document.querySelectorAll('.fa-invoice-line')).map((tr)=>{
      const item=catalog.find((x)=>x.id===tr.querySelector('.bill-item').value);
      return item?{itemId:item.id,name:item.name,kind:item.kind,quantity:Number(tr.querySelector('.bill-qty').value),unitPrice:Number(tr.querySelector('.bill-price').value)}:null;
    }).filter(Boolean);
  }
  function updateInvoiceTotal() {
    const subtotal=lineData().reduce((s,x)=>s+x.quantity*x.unitPrice,0), taxRate=Number(document.getElementById('invoiceTax')?.value)||0, total=subtotal+Math.round(subtotal*taxRate/100), el=document.getElementById('invoiceTotal');if(el)el.textContent=formatMoney(total);
    document.querySelectorAll('.fa-invoice-line').forEach((tr)=>{const q=Number(tr.querySelector('.bill-qty').value)||0,p=Number(tr.querySelector('.bill-price').value)||0;tr.querySelector('.bill-subtotal').textContent=formatMoney(q*p);});
  }
  function invoiceNumber() {
    const y=new Date().getFullYear(), prefix=`FP-${y}-`;
    const max=read(STORE.invoices,[]).map((x)=>Number(String(x.number||'').replace(prefix,''))||0).filter(Number.isFinite).reduce((a,b)=>Math.max(a,b),0);
    return prefix+String(max+1).padStart(4,'0');
  }
  function createInvoiceRecord(input) {
    const profile=read(STORE.profile,{});if(!profile.name)throw new Error('Completa primero el nombre de quien emite en Facturero → Datos del emisor.');
    if(!input.client?.name)throw new Error('El nombre del cliente es obligatorio.');
    let clientSnapshot={...input.client};
    if(input.clientId){const linked=itemsFor('client').find((x)=>x.id===input.clientId);if(!linked)throw new Error('El cliente vinculado ya no existe en esta finanza.');clientSnapshot={name:linked.nombre||'',document:linked.documento||'',address:linked.direccion||'',phone:linked.telefono||''};}
    if(!input.date)throw new Error('La fecha es obligatoria.');
    if(!input.lines?.length||input.lines.some((x)=>!x.name||!Number.isFinite(x.quantity)||x.quantity<=0||!Number.isInteger(x.quantity)||!Number.isFinite(x.unitPrice)||x.unitPrice<0))throw new Error('Añade al menos un producto o servicio con cantidad entera y precio válidos.');
    const subtotal=input.lines.reduce((s,x)=>s+x.quantity*x.unitPrice,0), taxRate=Number(input.taxPercent)||0;if(!Number.isFinite(subtotal)||!Number.isFinite(taxRate)||taxRate<0||taxRate>100)throw new Error('El subtotal debe ser válido y el impuesto debe estar entre 0 y 100 %.');const tax=Math.round(subtotal*taxRate/100), now=new Date().toISOString();
    const invoice={id:window.genId(),number:invoiceNumber(),date:input.date,clientId:input.clientId||null,client:clientSnapshot,lines:input.lines,notes:input.notes||'',taxPercent:taxRate,subtotal,tax,total:subtotal+tax,status:'pendiente',profile:{...profile},createdAt:now};
    const all=read(STORE.invoices,[]);all.push(invoice);write(STORE.invoices,all);renderFacturero();return invoice;
  }
  function saveInvoiceForm(event) {
    event.preventDefault();
    const profile={name:document.getElementById('issuerName').value.trim(),document:document.getElementById('issuerDocument').value.trim(),address:document.getElementById('issuerAddress').value.trim(),phone:document.getElementById('issuerPhone').value.trim(),email:document.getElementById('issuerEmail').value.trim()};
    if(!profile.name){alert('Escribe el nombre de quien emite el comprobante.');document.getElementById('issuerName').focus();return;}
    const selectedClient=document.getElementById('invoiceClientId').value;
    const linkedClient=itemsFor('client').find((x)=>x.id===selectedClient);
    if(!selectedClient){alert('Selecciona un cliente guardado o elige captura manual.');return;}
    if(selectedClient!=='__manual__'&&!linkedClient){alert('El cliente seleccionado ya no está disponible. Actualiza la lista de Clientes.');return;}
    const client={name:document.getElementById('invoiceClient').value.trim(),document:document.getElementById('invoiceClientDocument').value.trim(),address:document.getElementById('invoiceClientAddress').value.trim(),phone:document.getElementById('invoiceClientPhone').value.trim()};
    const date=document.getElementById('invoiceDate').value, taxPercent=Number(document.getElementById('invoiceTax').value)||0, notes=document.getElementById('invoiceNotes').value.trim(), lines=lineData();
    try {
      if(!client.name)throw new Error('El nombre del cliente es obligatorio.');if(!date)throw new Error('La fecha es obligatoria.');if(!lines.length)throw new Error('Añade al menos un producto o servicio del catálogo.');
      if(lines.length!==document.querySelectorAll('.fa-invoice-line').length)throw new Error('Selecciona un producto o servicio en cada línea.');
      write(STORE.profile,profile);const invoice=createInvoiceRecord({clientId:linkedClient?linkedClient.id:null,client,date,taxPercent,notes,lines});
      document.getElementById('invoiceClientForm').reset();document.getElementById('invoiceClientId').value='';syncInvoiceClientFields();document.getElementById('invoiceDate').value=todayLocal();document.getElementById('invoiceTax').value='0';document.getElementById('invoiceLineRows').innerHTML='';ensureInvoiceLine();
      renderFacturero();printInvoice(invoice.id);
    } catch(e){alert(e.message);}
  }
  function printInvoice(id) {
    const inv=read(STORE.invoices,[]).find((x)=>x.id===id);if(!inv)return;
    const p=inv.profile||read(STORE.profile,{});
    const area=document.getElementById('invoicePrintArea');if(!area)return;
    area.innerHTML=`<article class="fa-print-invoice"><header><div><h1>COMPROBANTE PERSONAL</h1><p>${escapeHtml(inv.number)}</p></div><div class="fa-print-status">${escapeHtml(inv.status||'pendiente')}</div></header><section class="fa-print-parties"><div><h3>EMISOR</h3><strong>${escapeHtml(p.name||'')}</strong><p>${escapeHtml(p.document||'')}</p><p>${escapeHtml(p.address||'')}</p><p>${escapeHtml(p.phone||'')} ${escapeHtml(p.email||'')}</p></div><div><h3>CLIENTE</h3><strong>${escapeHtml(inv.client?.name||'')}</strong><p>${escapeHtml(inv.client?.document||'')}</p><p>${escapeHtml(inv.client?.address||'')}</p><p>${escapeHtml(inv.client?.phone||'')}</p><p>Fecha: ${escapeHtml(inv.date)}</p></div></section><table><thead><tr><th>Descripción</th><th>Tipo</th><th>Cant.</th><th>Precio</th><th>Total</th></tr></thead><tbody>${inv.lines.map((x)=>`<tr><td>${escapeHtml(x.name)}</td><td>${escapeHtml(x.kind)}</td><td>${x.quantity}</td><td>${formatMoney(x.unitPrice)}</td><td>${formatMoney(x.quantity*x.unitPrice)}</td></tr>`).join('')}</tbody></table><section class="fa-print-totals"><p>Subtotal <b>${formatMoney(inv.subtotal)}</b></p><p>Impuesto (${Number(inv.taxPercent)||0}%) <b>${formatMoney(inv.tax)}</b></p><p class="fa-print-grand">TOTAL <b>${formatMoney(inv.total)}</b></p></section><p class="fa-print-note">${escapeHtml(inv.notes||'')}</p><footer>Documento personal imprimible. No es una factura electrónica fiscal ni reemplaza los requisitos tributarios aplicables.</footer></article>`;
    window.print();
  }
  function setInvoiceStatus(id,status) {
    const all=read(STORE.invoices,[]), inv=all.find((x)=>x.id===id);if(!inv)return false;
    if(!['pagada','anulada','pendiente'].includes(status))throw new Error('Estado de comprobante no válido.');
    if(status==='pendiente'&&(inv.status==='pagada'||inv.status==='anulada'))throw new Error('Un comprobante pagado o anulado no puede volver a pendiente. Anula el pago para conservar su historial.');
    if(status==='anulada'&&inv.status==='anulada')return true;
    let txs=itemsFor('transaction');
    if(status==='pagada'){
      if(inv.status==='anulada')throw new Error('Un comprobante anulado no se puede pagar.');
      let matches=txs.filter((t)=>t.type==='income'&&t.origin==='invoice_payment'&&t.invoiceId===inv.id);
      if(matches.length>1){const keep=matches[0];txs=txs.filter((t)=>t.origin!=='invoice_payment'||t.invoiceId!==inv.id||t.id===keep.id);setItems('transaction',txs);matches=[keep];}
      let linked=matches[0];
      if(!linked&&inv.status!=='pagada'){
        const candidates=txs.filter((t)=>t.type==='income'&&!t.origin&&Number(t.amount)===Number(inv.total)&&(t.date===todayLocal()||t.date===inv.date));
        if(candidates.length){
          let candidate=candidates[0];
          if(candidates.length>1){const menu=candidates.map((t,i)=>`${i+1}. ${t.description||'Ingreso'} · ${t.date} · ${formatMoney(t.amount)}`).join('\n');const choice=Number(window.prompt('Hay varios ingresos coincidentes. Escribe el número del ingreso que corresponde al comprobante; deja vacío para cancelar:\n'+menu));if(!Number.isInteger(choice)||choice<1||choice>candidates.length)return false;candidate=candidates[choice-1];}
          const useExisting=window.confirm(`¿Vincular el ingreso “${candidate.description||'Ingreso'}” del ${candidate.date} por ${formatMoney(candidate.amount)} al comprobante para evitar duplicarlo?`);
          if(!useExisting){if(window.showToast)window.showToast('No se cambió el estado para evitar un posible ingreso duplicado.','info');return false;}
          linked=candidate;linked.origin='invoice_payment';linked.invoiceId=inv.id;linked.invoiceNumber=inv.number;setItems('transaction',txs);
        }
      }
      if(!linked){linked={id:window.genId(),type:'income',description:'Pago de comprobante '+inv.number,amount:Number(inv.total),date:todayLocal(),category:'Facturación',origin:'invoice_payment',invoiceId:inv.id,invoiceNumber:inv.number};addRecord('transaction',linked);}
      inv.incomeTransactionId=linked.id;inv.status='pagada';inv.paidAt=new Date().toISOString();
    } else if(status==='anulada'){
      if(inv.status==='pagada'){
        const paid=txs.find((t)=>t.type==='income'&&t.origin==='invoice_payment'&&t.invoiceId===inv.id);
        const reversed=txs.some((t)=>t.origin==='invoice_reversal'&&t.invoiceId===inv.id);
        if(paid&&!reversed)addRecord('transaction',{id:window.genId(),type:'expense',description:'Reversión de pago de comprobante '+inv.number,amount:Number(paid.amount)||Number(inv.total),date:todayLocal(),category:'Facturación',origin:'invoice_reversal',invoiceId:inv.id,invoicePaymentId:paid.id});
        inv.reversedAt=new Date().toISOString();
      }
      inv.status='anulada';
    }
    write(STORE.invoices,all);renderFacturero();if(window.updateChips)window.updateChips();if(window.renderTransactions)window.renderTransactions();if(window.renderDashboard)window.renderDashboard();
    if(window.FinanceSpaces)window.FinanceSpaces.refresh();return true;
  }
  function renderFactureroTabs(tab) {
    document.querySelectorAll('[data-fa-tab]').forEach((b)=>b.classList.toggle('active',b.dataset.faTab===tab));
    document.querySelectorAll('.fa-tab-panel').forEach((p)=>p.classList.toggle('d-none',p.id!=='fa-tab-'+tab));
  }
  function handleBillingClick(event) {
    const edit=event.target.closest('[data-item-edit]');if(edit){const id=edit.dataset.itemEdit,x=read(STORE.catalog,[]).find((z)=>z.id===id);if(!x)return;document.getElementById('catalogItemId').value=id;document.getElementById('catalogName').value=x.name;document.getElementById('catalogKind').value=x.kind;document.getElementById('catalogPrice').value=x.price;document.getElementById('catalogDescription').value=x.description||'';document.getElementById('catalogSaveButton').textContent='Guardar cambios';return;}
    const del=event.target.closest('[data-item-delete]');if(del){const id=del.dataset.itemDelete;if(!confirm('¿Eliminar este producto o servicio del catálogo?'))return;write(STORE.catalog,read(STORE.catalog,[]).filter((x)=>x.id!==id));renderFacturero();return;}
    const pr=event.target.closest('[data-invoice-print]');if(pr){printInvoice(pr.dataset.invoicePrint);return;}
    const di=event.target.closest('[data-invoice-delete]');if(di){const id=di.dataset.invoiceDelete;if(!confirm('¿Eliminar este comprobante pendiente?'))return;const all=read(STORE.invoices,[]),inv=all.find((x)=>x.id===id);if(!inv||inv.status!=='pendiente'||inv.incomeTransactionId){alert('Solo se pueden eliminar comprobantes pendientes sin pagos. Anula los demás para conservar el historial.');return;}write(STORE.invoices,all.filter((x)=>x.id!==id));renderFacturero();return;}
    const paid=event.target.closest('[data-invoice-paid]');if(paid){try{setInvoiceStatus(paid.dataset.invoicePaid,'pagada');}catch(e){alert(e.message);}return;}
    const cancel=event.target.closest('[data-invoice-cancel]');if(cancel){const inv=read(STORE.invoices,[]).find((x)=>x.id===cancel.dataset.invoiceCancel);if(!inv||!confirm(inv.status==='pagada'?'¿Anular el comprobante? Se conservará el ingreso original y se registrará una reversión.':'¿Anular este comprobante pendiente?'))return;try{setInvoiceStatus(cancel.dataset.invoiceCancel,'anulada');}catch(e){alert(e.message);}return;}
    const pend=event.target.closest('[data-invoice-pending]');if(pend){try{setInvoiceStatus(pend.dataset.invoicePending,'pendiente');}catch(e){alert(e.message);}}
  }
  function saveCatalogForm(event) {
    event.preventDefault();const id=document.getElementById('catalogItemId').value, name=document.getElementById('catalogName').value.trim(), kind=document.getElementById('catalogKind').value, price=Number(document.getElementById('catalogPrice').value), description=document.getElementById('catalogDescription').value.trim();
    if(!name||!Number.isFinite(price)||price<0){alert('Completa el nombre y un precio válido.');return;}
    const all=read(STORE.catalog,[]);if(id){const idx=all.findIndex((x)=>x.id===id);if(idx>=0)all[idx]={...all[idx],name,kind,price,description};}else all.push({id:window.genId(),name,kind,price,description,createdAt:new Date().toISOString()});
    write(STORE.catalog,all);event.target.reset();document.getElementById('catalogItemId').value='';document.getElementById('catalogSaveButton').textContent='Añadir al catálogo';renderFacturero();
  }
  function saveProfileForm(event) {
    event.preventDefault();const profile={name:document.getElementById('issuerName').value.trim(),document:document.getElementById('issuerDocument').value.trim(),address:document.getElementById('issuerAddress').value.trim(),phone:document.getElementById('issuerPhone').value.trim(),email:document.getElementById('issuerEmail').value.trim()};
    if(!profile.name){alert('El nombre del emisor es obligatorio.');return;}write(STORE.profile,profile);renderFacturero();alert('Datos del emisor guardados.');
  }
  function initFacturero() {
    const catForm=document.getElementById('catalogForm');if(catForm)catForm.addEventListener('submit',saveCatalogForm);
    const profileForm=document.getElementById('invoiceProfileForm');if(profileForm)profileForm.addEventListener('submit',saveProfileForm);
    const invoiceForm=document.getElementById('invoiceClientForm');if(invoiceForm)invoiceForm.addEventListener('submit',saveInvoiceForm);
    document.getElementById('invoiceClientId')?.addEventListener('change',syncInvoiceClientFields);
    document.getElementById('billingCatalogRows')?.addEventListener('click',handleBillingClick);
    document.getElementById('billingInvoiceRows')?.addEventListener('click',handleBillingClick);
    document.getElementById('invoiceAddLine')?.addEventListener('click',addInvoiceLine);
    document.querySelectorAll('[data-fa-tab]').forEach((b)=>b.addEventListener('click',()=>renderFactureroTabs(b.dataset.faTab)));
    document.getElementById('invoiceTax')?.addEventListener('input',updateInvoiceTotal);
    document.querySelectorAll('.fa-invoice-line').forEach((tr)=>tr.addEventListener('input',updateInvoiceTotal));
    renderFacturero();renderFactureroTabs('create');
  }

  function syncExtensions() {
    // El módulo de espacios serializa chat, catálogo, facturas y emisor dentro de cada snapshot.
    if(window.FinanceSpaces)return;
    const specs=[['getAllUserData','assistantChat','get'],['buildSyncPayload','assistantChat','get']];
    specs.forEach(([name,field])=>{const original=window[name];if(typeof original!=='function'||original.__faExtended)return;const wrapped=function(){const data=original.apply(this,arguments)||{};data[field]=currentMessages();data.invoiceCatalog=read(STORE.catalog,[]);data.invoiceRecords=read(STORE.invoices,[]);data.invoiceProfile=read(STORE.profile,{});return data;};wrapped.__faExtended=true;window[name]=wrapped;});
    [['applyAllUserData','assistantChat'],['applySyncPayload','assistantChat']].forEach(([name])=>{const original=window[name];if(typeof original!=='function'||original.__faExtended)return;const wrapped=function(data){const result=original.apply(this,arguments);if(data){if(Array.isArray(data.assistantChat))writeRaw(STORE.chat,data.assistantChat.slice(-KEEP_MESSAGES));if(Array.isArray(data.invoiceCatalog))writeRaw(STORE.catalog,data.invoiceCatalog);if(Array.isArray(data.invoiceRecords))writeRaw(STORE.invoices,data.invoiceRecords);if(data.invoiceProfile&&typeof data.invoiceProfile==='object')writeRaw(STORE.profile,data.invoiceProfile);}return result;};wrapped.__faExtended=true;window[name]=wrapped;});
  }
  function initChat() {
    const form=document.getElementById('assistantForm');if(!form)return;
    form.addEventListener('submit',(e)=>{e.preventDefault();const field=document.getElementById('assistantInput');const val=field.value;field.value='';safeSubmitMessage(val);});
    document.querySelectorAll('[data-chat-command]').forEach((b)=>b.addEventListener('click',()=>safeSubmitMessage(b.dataset.chatCommand)));
    const clear=document.getElementById('assistantClear');if(clear)clear.addEventListener('click',()=>{if(!confirm('¿Borrar el historial del chat? Esto no borra tus datos financieros.'))return;write(STORE.chat,[]);setPending(null);renderChat();});
    renderChat();
    if(pending){appendMessage('assistant','Retomemos la operación que quedó pendiente. Escribe “cancelar” para detenerla o responde la pregunta pendiente.');if(pending.step==='fields')askNext();}
  }
  function init() {
    syncExtensions();
    const original=window.navigateTo;
    if(typeof original==='function'&&!original.__faExtended){const wrapped=function(view){original.apply(this,arguments);document.querySelectorAll('.fp-view').forEach((el)=>el.classList.toggle('d-none',el.id!=='view-'+view));document.querySelectorAll('.sidebar-link').forEach((el)=>el.classList.toggle('active',el.dataset.view===view||el.id==='nav-'+view));if(view==='chat')renderChat();if(view==='facturero')renderFacturero();};wrapped.__faExtended=true;window.navigateTo=wrapped;}
    initChat();initFacturero();
  }
  window.FinanzAssistant={submit:safeSubmitMessage,createInvoice:createInvoiceRecord,renderFacturero:renderFacturero,printInvoice:printInvoice,addInvoiceLine:addInvoiceLine,clearPending:()=>setPending(null),getInvoicesForClient:function(id){return read(STORE.invoices,[]).filter((x)=>x.clientId===id);},openInvoiceForClient:function(id){if(window.navigateTo)window.navigateTo('facturero');setTimeout(()=>{const select=document.getElementById('invoiceClientId');if(select){select.value=id;select.dispatchEvent(new Event('change',{bubbles:true}));}renderFactureroTabs('create');},60);},workspaceChanged:function(){pending=read(STORE.draft,null);renderChat();renderFacturero();}};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
