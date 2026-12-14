/* FinanzApp Pro — espacios por usuario, onboarding vacío y resumen global bajo demanda. */
(function () {
  'use strict';

  const GLOBAL_KEYS = new Set(['fp_gt', 'fp_gi', 'fp_sd', 'fp_finance_workspaces', 'fp_active_finance']);
  const DATA_KEYS = ['fp_tx', 'fp_debts', 'fp_sav', 'fp_init', 'fp_categories', 'fp_cats_inc', 'fp_cats_exp', 'fp_conceptos', 'fp_last_view', 'fp_tarjetas', 'fp_clientes', 'fp_prestamos', 'fp_assistant_chat', 'fp_assistant_draft', 'fp_billing_catalog', 'fp_billing_invoices', 'fp_billing_profile'];
  const RECORD_KEYS = ['fp_tx', 'fp_debts', 'fp_sav', 'fp_tarjetas', 'fp_clientes', 'fp_prestamos', 'fp_billing_catalog', 'fp_billing_invoices', 'fp_billing_profile'];
  const LEGACY_EMPTY_SPACES = new Set(['personal', 'torneo']);
  const state = { active: '', uid: '', workspaces: [], selected: false, sessionUid: '', initialized: false, refreshTimer: null, pickerWaitTimer: null };
  const originalGetK = window.getK;

  function userId() { return window.getUID ? window.getUID() : (localStorage.getItem('fp_user_uid') || 'guest'); }
  function globalKey(key) { return originalGetK ? originalGetK(key) : `${userId()}_${key}`; }
  function scopedKey(key, id) { return `${userId()}_${id || state.active || '__onboarding__'}_${key}`; }
  function readMeta(uid, key, fallback) { try { const v = localStorage.getItem(`${uid}_${key}`); return v === null ? fallback : JSON.parse(v); } catch (_) { return fallback; } }
  function writeMeta(uid, key, value) { try { localStorage.setItem(`${uid}_${key}`, JSON.stringify(value)); } catch (_) {} }
  function rawRead(key, fallback, id) { try { const v = localStorage.getItem(scopedKey(key, id)); return v === null ? fallback : JSON.parse(v); } catch (_) { return fallback; } }
  function rawWrite(key, value, id) { try { localStorage.setItem(scopedKey(key, id), JSON.stringify(value)); } catch (e) { console.warn('[Finanzas] No se pudo guardar un espacio.', e); } }
  function html(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function format(value) { return window.fmt ? window.fmt(value) : new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(value || 0); }
  function validSpace(space) { return space && typeof space.id === 'string' && space.id && typeof space.name === 'string' && space.name.trim(); }
  function dataHasRecords(data) {
    if (!data || typeof data !== 'object') return false;
    return RECORD_KEYS.some(k => {
      let value = data[k];
      if (k === 'fp_tx') value = data.tx || data.transactions || value;
      if (k === 'fp_debts') value = data.debts || value;
      if (k === 'fp_sav') value = data.sav || data.savings || value;
      if (k === 'fp_tarjetas') value = data.tarjetas || value;
      if (k === 'fp_clientes') value = data.clientes || value;
      if (k === 'fp_prestamos') value = data.prestamos || value;
      if (k === 'fp_billing_catalog') value = data.invoiceCatalog || value;
      if (k === 'fp_billing_invoices') value = data.invoiceRecords || value;
      if (k === 'fp_billing_profile') value = data.invoiceProfile || value;
      return Array.isArray(value) ? value.length > 0 : Boolean(value && typeof value === 'object' && Object.keys(value).length);
    });
  }
  function legacyHasRecords(uid) {
    const data = {};
    for (const k of DATA_KEYS) {
      try { const raw = localStorage.getItem(`${uid}_${k}`); if (raw !== null) data[k] = JSON.parse(raw); } catch (_) {}
    }
    const customized = ['fp_categories', 'fp_cats_inc', 'fp_cats_exp', 'fp_conceptos'].some(k => {
      const value = data[k]; return Array.isArray(value) ? value.length > 0 : Boolean(value && typeof value === 'object' && Object.keys(value).length);
    });
    return dataHasRecords(data) || customized;
  }
  function spaceHasRecords(uid, id) {
    const data = {};
    for (const k of RECORD_KEYS) {
      try { const raw = localStorage.getItem(`${uid}_${id}_${k}`); if (raw !== null) data[k] = JSON.parse(raw); } catch (_) {}
    }
    return dataHasRecords(data);
  }
  function ensureWorkspaceMeta(uid) {
    let spaces = readMeta(uid, 'fp_finance_workspaces', []);
    if (!Array.isArray(spaces)) spaces = [];
    spaces = spaces.filter(validSpace).map(s => ({ ...s, name: s.name.trim().slice(0, 60), type: s.type || 'personal' }));
    const unique = new Map(); spaces.forEach(s => { if (!unique.has(s.id)) unique.set(s.id, s); }); spaces = Array.from(unique.values());

    // Elimina solamente los dos espacios automáticos antiguos cuando están vacíos.
    // Los espacios con datos y todos los espacios creados por el usuario se conservan.
    spaces = spaces.filter(s => !(LEGACY_EMPTY_SPACES.has(s.id) && !spaceHasRecords(uid, s.id)));
    if (legacyHasRecords(uid) && !spaces.some(s => s.id === 'personal')) spaces.unshift({ id: 'personal', name: 'Finanzas existentes', type: 'personal' });
    if (spaces.length) writeMeta(uid, 'fp_finance_workspaces', spaces);
    else { try { localStorage.removeItem(`${uid}_fp_finance_workspaces`); } catch (_) {} }

    const savedActive = readMeta(uid, 'fp_active_finance', '');
    const active = spaces.some(s => s.id === savedActive) ? savedActive : (spaces[0]?.id || '');
    if (active) writeMeta(uid, 'fp_active_finance', active);
    else { try { localStorage.removeItem(`${uid}_fp_active_finance`); } catch (_) {} }
    state.workspaces = spaces;
    state.active = active;
  }
  function migrateLegacyData(uid) {
    if (!state.workspaces.some(s => s.id === 'personal')) return;
    for (const key of DATA_KEYS) {
      const legacy = `${uid}_${key}`, target = `${uid}_personal_${key}`;
      if (localStorage.getItem(target) === null && localStorage.getItem(legacy) !== null) {
        try { localStorage.setItem(target, localStorage.getItem(legacy)); } catch (_) {}
      }
    }
  }
  function ensureUser(uid) {
    if (!uid) return;
    ensureWorkspaceMeta(uid);
    migrateLegacyData(uid);
    state.uid = uid;
  }
  function initSpaceData(id) {
    const initial = {
      fp_tx: [], fp_debts: [], fp_sav: [], fp_init: true, fp_conceptos: {}, fp_last_view: 'dashboard',
      fp_tarjetas: [], fp_clientes: [], fp_prestamos: [], fp_assistant_chat: [], fp_assistant_draft: null,
      fp_billing_catalog: [], fp_billing_invoices: [], fp_billing_profile: {}
    };
    for (const [k, v] of Object.entries(initial)) if (localStorage.getItem(scopedKey(k, id)) === null) rawWrite(k, v, id);
    if (localStorage.getItem(scopedKey('fp_categories', id)) === null) {
      const base = id === 'personal' ? rawRead('fp_categories', window.DEFAULT_CATEGORIES_DATA || [], 'personal') : (window.DEFAULT_CATEGORIES_DATA || []);
      rawWrite('fp_categories', Array.isArray(base) && base.length ? base : (window.DEFAULT_CATEGORIES_DATA || []), id);
    }
  }
  function snapshot(uid, id) {
    const result = {};
    for (const k of DATA_KEYS) { try { const raw = localStorage.getItem(`${uid}_${id}_${k}`); if (raw !== null) result[k] = JSON.parse(raw); } catch (_) {} }
    return result;
  }
  function saveSnapshot(uid, id, data) {
    if (!data || typeof data !== 'object') return;
    for (const k of DATA_KEYS) if (Object.prototype.hasOwnProperty.call(data, k)) {
      try { localStorage.setItem(`${uid}_${id}_${k}`, JSON.stringify(data[k])); } catch (_) {}
    }
  }
  function removeSnapshotsOutside(uid, keepIds) {
    const prefix = `${uid}_`, remove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i); if (!key || !key.startsWith(prefix)) continue;
      const suffix = key.slice(prefix.length);
      for (const dataKey of DATA_KEYS) {
        const ending = `_${dataKey}`;
        if (suffix.endsWith(ending)) {
          const spaceId = suffix.slice(0, -ending.length);
          if (spaceId && !keepIds.has(spaceId)) remove.push(key);
          break;
        }
      }
    }
    remove.forEach(key => { try { localStorage.removeItem(key); } catch (_) {} });
  }
  function allSpaceSnapshots(uid) { const out = {}; for (const s of state.workspaces) out[s.id] = snapshot(uid, s.id); return out; }
  function workspacesEnvelope(uid) {
    return { version: 2, workspaces: state.workspaces.map(s => ({ ...s })), activeWorkspaceId: state.active || '', snapshots: allSpaceSnapshots(uid) };
  }
  function legacyScope() { return state.workspaces.find(s => s.id === 'personal')?.id || state.workspaces[0]?.id || '__legacy__'; }
  function withLegacy(fn) {
    const before = state.active; state.active = legacyScope();
    try { return fn(); } finally { state.active = before; }
  }
  function installGetK() {
    if (!originalGetK || originalGetK.__financeSpaces) return;
    const wrapped = function (key) { return GLOBAL_KEYS.has(key) ? globalKey(key) : scopedKey(key); };
    wrapped.__financeSpaces = true; window.getK = wrapped;
  }
  function wrapSyncMethods() {
    [['getAllUserData', '__financeSpaces'], ['buildSyncPayload', '__financeSpaces']].forEach(([name, flag]) => {
      const original = window[name]; if (typeof original !== 'function' || original[flag]) return;
      const wrapped = function () { const uid = userId(); ensureUser(uid); const data = withLegacy(() => original.apply(this, arguments)) || {}; data.financeSpaces = workspacesEnvelope(uid); return data; };
      wrapped[flag] = true; window[name] = wrapped;
    });
    [['applyAllUserData', '__financeSpaces'], ['applySyncPayload', '__financeSpaces']].forEach(([name, flag]) => {
      const original = window[name]; if (typeof original !== 'function' || original[flag]) return;
      const wrapped = function (data) {
        const uid = userId(); ensureUser(uid); const previous = state.active; const pack = data && data.financeSpaces;
        if (pack && Array.isArray(pack.workspaces)) {
          state.workspaces = pack.workspaces.filter(validSpace).map(s => ({ ...s }));
          writeMeta(uid, 'fp_finance_workspaces', state.workspaces);
          state.active = state.workspaces.some(s => s.id === pack.activeWorkspaceId) ? pack.activeWorkspaceId : legacyScope();
        } else if (dataHasRecords(data)) {
          if (!state.workspaces.some(s => s.id === 'personal')) state.workspaces.unshift({ id: 'personal', name: 'Finanzas importadas', type: 'personal' });
          writeMeta(uid, 'fp_finance_workspaces', state.workspaces); state.active = 'personal';
        } else state.active = legacyScope();
        let result;
        try { result = original.apply(this, arguments); } finally { state.active = previous; }
        if (pack && Array.isArray(pack.workspaces)) {
          state.workspaces = pack.workspaces.filter(validSpace).map(s => ({ ...s }));
          const keepIds = new Set(state.workspaces.map(s => s.id));
          removeSnapshotsOutside(uid, keepIds);
          Object.entries(pack.snapshots || {}).forEach(([id, s]) => { if (keepIds.has(id)) saveSnapshot(uid, id, s); });
          writeMeta(uid, 'fp_finance_workspaces', state.workspaces);
          state.active = state.workspaces.some(s => s.id === pack.activeWorkspaceId) ? pack.activeWorkspaceId : (state.workspaces[0]?.id || '');
          if (state.active) writeMeta(uid, 'fp_active_finance', state.active);
        } else {
          ensureWorkspaceMeta(uid); migrateLegacyData(uid);
        }
        setTimeout(refresh, 80); return result;
      };
      wrapped[flag] = true; window[name] = wrapped;
    });
  }
  function calculate(id) {
    const tx = rawRead('fp_tx', [], id) || [], sav = rawRead('fp_sav', [], id) || [], debts = rawRead('fp_debts', [], id) || [];
    let income = 0, expense = 0;
    tx.forEach(t => {
      const amount = Number(t.amount) || 0, origin = String(t.origin || '').toLowerCase(), source = String(t.sourceType || '').toLowerCase();
      const type = String(t.type || '').trim().toLowerCase();
      if (type === 'income' && origin !== 'tarjeta_pago' && origin !== 'saving_reincorp') income += amount;
      else if (type === 'expense' && origin !== 'saving_deposit' && origin !== 'saving_reincorp_egreso' && source !== 'tarjeta') expense += amount;
    });
    const savings = sav.reduce((sum, x) => sum + (Number(x.currentBalance) || 0), 0);
    const debt = debts.reduce((sum, x) => sum + (Number(x.remainingBalance) || 0), 0);
    return { income, expense, savings, debt, free: income - expense - savings, movement: income - expense };
  }
  function renderPicker(force) {
    const mode = localStorage.getItem('fp_user_mode');
    const hydration = document.getElementById('fpSyncHydration');
    if ((mode === 'auth' || mode === 'local') && hydration && !hydration.hidden) {
      clearTimeout(state.pickerWaitTimer);
      state.pickerWaitTimer = setTimeout(() => renderPicker(force), 120);
      return;
    }
    clearTimeout(state.pickerWaitTimer);
    state.pickerWaitTimer = null;
    let overlay = document.getElementById('financeWorkspacePicker');
    if (!overlay) { overlay = document.createElement('div'); overlay.id = 'financeWorkspacePicker'; overlay.className = 'fa-space-overlay'; document.body.appendChild(overlay); }
    const firstSetup = state.workspaces.length === 0;
    const cards = state.workspaces.map(s => {
      const b = calculate(s.id);
      return `<article class="fa-space-entry"><button type="button" class="fa-space-card ${s.id === state.active ? 'is-current' : ''}" data-space-select="${html(s.id)}"><span class="fa-space-icon"><i class="bi ${s.type === 'torneo' ? 'bi-trophy' : s.type === 'negocio' ? 'bi-briefcase' : 'bi-wallet2'}"></i></span><span class="fa-space-info"><strong>${html(s.name)}</strong><span class="fa-space-primary"><small>Saldo libre</small><b>${format(b.free)}</b></span><span class="fa-space-metrics"><span>Ingresos<strong>${format(b.income)}</strong></span><span>Egresos<strong>${format(b.expense)}</strong></span><span>Ahorros<strong>${format(b.savings)}</strong></span><span>Deudas<strong>${format(b.debt)}</strong></span></span></span><i class="bi bi-arrow-up-right fa-space-enter"></i></button><div class="fa-space-actions"><button type="button" data-space-rename="${html(s.id)}"><i class="bi bi-pencil"></i> Renombrar</button><button type="button" data-space-delete="${html(s.id)}"><i class="bi bi-trash3"></i> Eliminar</button></div></article>`;
    }).join('');
    const canClose = state.selected && !firstSetup;
    overlay.innerHTML = `<div class="fa-space-dialog"><div class="fa-space-header"><div><span class="fa-eyebrow">${firstSetup ? 'Primer paso' : 'Espacios financieros'}</span><h2>${firstSetup ? 'Crea tu primera finanza' : '¿A qué finanzas quieres entrar?'}</h2><p>${firstSetup ? 'Empieza con un espacio vacío y ponle el nombre que prefieras. No hay movimientos de demostración.' : 'Consulta los saldos de todas tus finanzas aquí. Cada espacio conserva sus registros por separado.'}</p></div>${canClose ? '<button type="button" class="fa-space-close" data-space-close aria-label="Cerrar">×</button>' : ''}</div>${cards ? `<div class="fa-space-list">${cards}</div>` : '<div class="fa-space-empty"><i class="bi bi-wallet2"></i><strong>Aún no hay espacios financieros</strong><span>Al crear el primero, comenzará sin movimientos.</span></div>'}<div class="fa-space-footer"><button type="button" class="fa-space-add" data-space-add><i class="bi bi-plus-lg"></i> ${firstSetup ? 'Crear mi primera finanza' : 'Añadir otra finanza'}</button><span>Los saldos se calculan con la misma regla que el saldo libre del espacio.</span></div></div>`;
    overlay.classList.toggle('show', !!force || overlay.classList.contains('show'));
    overlay.querySelectorAll('[data-space-select]').forEach(b => b.addEventListener('click', () => select(b.dataset.spaceSelect)));
    overlay.querySelector('[data-space-close]')?.addEventListener('click', () => overlay.classList.remove('show'));
    overlay.querySelector('[data-space-add]')?.addEventListener('click', createSpace);
    overlay.querySelectorAll('[data-space-rename]').forEach(b => b.addEventListener('click', () => renameSpace(b.dataset.spaceRename)));
    overlay.querySelectorAll('[data-space-delete]').forEach(b => b.addEventListener('click', () => removeSpace(b.dataset.spaceDelete)));
  }
  function refresh() {
    clearTimeout(state.refreshTimer);
    state.refreshTimer = setTimeout(() => {
      const current = state.workspaces.find(s => s.id === state.active);
      document.querySelectorAll('.fa-nav-space-name').forEach(el => { el.textContent = current ? current.name : (state.workspaces.length ? 'Mis finanzas' : 'Crear finanza'); });
      const trigger = document.querySelector('[data-space-trigger]');
      if (trigger) trigger.setAttribute('aria-label', current ? `Finanza actual: ${current.name}. Ver todas las finanzas y saldos` : 'Crear tu primera finanza');
      const picker = document.getElementById('financeWorkspacePicker');
      if (picker?.classList.contains('show')) renderPicker(true);
    }, 80);
  }
  function select(id) {
    if (!state.workspaces.some(s => s.id === id)) return;
    state.active = id; state.selected = true; writeMeta(state.uid || userId(), 'fp_active_finance', id); initSpaceData(id);
    const overlay = document.getElementById('financeWorkspacePicker'); if (overlay) overlay.classList.remove('show');
    refresh(); if (window.FinanzAssistant?.workspaceChanged) window.FinanzAssistant.workspaceChanged();
    if (window.saveToFirestore) window.saveToFirestore();
    if (window.navigateTo) window.navigateTo('dashboard');
  }
  function createSpace() {
    const name = window.prompt('¿Cómo se llamará este espacio financiero?');
    if (!name || !name.trim()) return;
    const typeRaw = window.prompt('Tipo opcional: personal, torneo o negocio.', 'personal') || 'personal';
    const type = /torneo/i.test(typeRaw) ? 'torneo' : /negocio|empresa/i.test(typeRaw) ? 'negocio' : 'personal';
    const id = 'finance_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
    state.workspaces.push({ id, name: name.trim().slice(0, 60), type }); writeMeta(state.uid || userId(), 'fp_finance_workspaces', state.workspaces); initSpaceData(id);
    if (!state.selected) select(id);
    else { if (window.saveToFirestore) window.saveToFirestore(); renderPicker(true); refresh(); }
  }
  function renameSpace(id) {
    const space = state.workspaces.find(s => s.id === id); if (!space) return;
    const name = window.prompt('Nuevo nombre para este espacio:', space.name);
    if (!name || !name.trim()) return;
    space.name = name.trim().slice(0, 60); writeMeta(state.uid || userId(), 'fp_finance_workspaces', state.workspaces);
    if (window.saveToFirestore) window.saveToFirestore(); renderPicker(true); refresh();
  }
  function removeSpace(id) {
    const space = state.workspaces.find(s => s.id === id); if (!space) return;
    const b = calculate(id);
    if (!window.confirm(`¿Eliminar “${space.name}” y todos sus datos (movimientos, ahorros, clientes, facturas y catálogo)? Esta acción no se puede deshacer. Saldo libre actual: ${format(b.free)}.`)) return;
    const uid = state.uid || userId();
    DATA_KEYS.forEach(k => { try { localStorage.removeItem(`${uid}_${id}_${k}`); } catch (_) {} });
    const wasActive = state.active === id;
    state.workspaces = state.workspaces.filter(s => s.id !== id); writeMeta(uid, 'fp_finance_workspaces', state.workspaces);
    if (wasActive) { state.active = state.workspaces[0]?.id || ''; state.selected = !!state.active; }
    if (state.active) writeMeta(uid, 'fp_active_finance', state.active); else { try { localStorage.removeItem(`${uid}_fp_active_finance`); } catch (_) {} }
    if (wasActive) { if (window.FinanzAssistant?.workspaceChanged) window.FinanzAssistant.workspaceChanged(); if (state.active && window.navigateTo) window.navigateTo('dashboard'); }
    if (window.saveToFirestore) window.saveToFirestore(); renderPicker(true); refresh();
  }
  function clearAll() {
    const uid = state.uid || userId();
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i); if (!key || !key.startsWith(uid + '_')) continue;
      const suffix = key.slice(uid.length + 1);
      if (suffix === 'fp_finance_workspaces' || suffix === 'fp_active_finance' || DATA_KEYS.some(k => suffix === k || suffix.endsWith('_' + k))) keysToRemove.push(key);
    }
    keysToRemove.forEach(k => { try { localStorage.removeItem(k); } catch (_) {} });
    state.workspaces = []; state.active = ''; state.selected = false; state.uid = uid;
    refresh();
    return true;
  }
  function wrapInitSession() {
    const original = window.initAppSession; if (typeof original !== 'function' || original.__financeSpaces) return;
    const wrapped = function (user) {
      const uid = userId();
      if (state.sessionUid !== uid) { ensureUser(uid); state.sessionUid = uid; state.uid = uid; state.selected = false; state.initialized = true; }
      const result = original.apply(this, arguments);
      setTimeout(() => { const login = document.getElementById('view-login'); if (login && !login.classList.contains('d-none')) return; if (!state.workspaces.length || !state.selected) renderPicker(true); refresh(); }, 350);
      return result;
    };
    wrapped.__financeSpaces = true; window.initAppSession = wrapped;
  }
  function wrapLocalWrites() {
    const orig = window.lsSet;
    if (typeof orig === 'function' && !orig.__financeSpaces) { const wrapped = function () { const r = orig.apply(this, arguments); refresh(); return r; }; wrapped.__financeSpaces = true; window.lsSet = wrapped; }
    ['setTarjetas', 'setClientes', 'setPrestamos', 'setCatsData'].forEach(name => {
      const fn = window[name]; if (typeof fn === 'function' && !fn.__financeSpaces) { const wrapped = function () { const r = fn.apply(this, arguments); refresh(); return r; }; wrapped.__financeSpaces = true; window[name] = wrapped; }
    });
  }
  function init() {
    installGetK(); wrapSyncMethods(); wrapInitSession(); wrapLocalWrites();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', refresh); else refresh();
    setTimeout(() => {
      const login = document.getElementById('view-login'); if (!login || !login.classList.contains('d-none')) return;
      const uid = userId(); if (!state.sessionUid) { ensureUser(uid); state.sessionUid = uid; state.selected = false; }
      if (!state.workspaces.length || !state.selected) renderPicker(true); refresh();
    }, 900);
  }
  window.FinanceSpaces = {
    get activeId() { return state.active; },
    get activeName() { return (state.workspaces.find(s => s.id === state.active) || {}).name || 'Crear finanza'; },
    get list() { return state.workspaces.map(s => ({ ...s })); },
    show: () => renderPicker(true), select, refresh, clearAll,
    workspaceChanged: function () { if (window.FinanzAssistant?.workspaceChanged) window.FinanzAssistant.workspaceChanged(); refresh(); },
    getAllSnapshots: () => workspacesEnvelope(userId())
  };
  init();
})();
