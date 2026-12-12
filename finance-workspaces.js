/* FinanzApp Pro — espacios financieros aislados por usuario, con resumen global. */
(function () {
  'use strict';
  const GLOBAL_KEYS = new Set(['fp_gt','fp_gi','fp_sd','fp_finance_workspaces','fp_active_finance']);
  const DATA_KEYS = ['fp_tx','fp_debts','fp_sav','fp_init','fp_categories','fp_cats_inc','fp_cats_exp','fp_conceptos','fp_last_view','fp_tarjetas','fp_clientes','fp_prestamos','fp_assistant_chat','fp_assistant_draft','fp_billing_catalog','fp_billing_invoices','fp_billing_profile'];
  const defaults = [
    { id:'personal', name:'Finanzas personales', type:'personal' },
    { id:'torneo', name:'Finanzas del torneo', type:'torneo' }
  ];
  const state = { active:'personal', uid:'', workspaces:[], selected:false, sessionUid:'', initialized:false, refreshTimer:null };
  const originalGetK = window.getK;

  function userId() { return window.getUID ? window.getUID() : (localStorage.getItem('fp_user_uid') || 'guest'); }
  function globalKey(key) { return originalGetK ? originalGetK(key) : `${userId()}_${key}`; }
  function scopedKey(key, id) { return `${userId()}_${id || state.active}_${key}`; }
  function metaKey(name) { return globalKey(name); }
  function rawRead(key, fallback, id) {
    try { const v=localStorage.getItem(scopedKey(key,id));return v===null?fallback:JSON.parse(v); } catch (_) { return fallback; }
  }
  function rawWrite(key, value, id) { try { localStorage.setItem(scopedKey(key,id),JSON.stringify(value)); } catch(e) { console.warn('[Finanzas] No se pudo guardar un espacio.',e); } }
  function readMeta(uid, key, fallback) { try {const v=localStorage.getItem(`${uid}_${key}`);return v===null?fallback:JSON.parse(v);}catch(_){return fallback;} }
  function writeMeta(uid,key,value) { try {localStorage.setItem(`${uid}_${key}`,JSON.stringify(value));}catch(_){} }
  function html(s) { return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function scopeGetK(key) {
    if (GLOBAL_KEYS.has(key)) return globalKey(key);
    return scopedKey(key);
  }
  function installGetK() {
    if (!originalGetK || originalGetK.__financeSpaces) return;
    const wrapped=function(key){ return scopeGetK(key); };
    wrapped.__financeSpaces=true;window.getK=wrapped;
  }
  function ensureWorkspaceMeta(uid) {
    let spaces=readMeta(uid,'fp_finance_workspaces',null);
    if(!Array.isArray(spaces)||!spaces.length)spaces=defaults.map(x=>({...x}));
    // Add the requested default spaces to older accounts without replacing any user-created spaces.
    for(const d of defaults)if(!spaces.some(x=>x.id===d.id))spaces.unshift({...d});
    state.workspaces=spaces;writeMeta(uid,'fp_finance_workspaces',spaces);
    if(!readMeta(uid,'fp_active_finance',null))writeMeta(uid,'fp_active_finance','personal');
  }
  function migrateLegacyData(uid) {
    for(const key of DATA_KEYS){
      const legacy=`${uid}_${key}`, target=`${uid}_personal_${key}`;
      if(localStorage.getItem(target)===null&&localStorage.getItem(legacy)!==null){
        try{localStorage.setItem(target,localStorage.getItem(legacy));}catch(_){}
      }
    }
    // Las versiones anteriores podían persistir ambas listas bajo la clave literal "undefined".
    const oldCats=localStorage.getItem('undefined');
    if(oldCats){for(const k of ['fp_cats_inc','fp_cats_exp']){const target=`${uid}_personal_${k}`;if(localStorage.getItem(target)===null){try{localStorage.setItem(target,oldCats);}catch(_){}}}}
    // Keep existing Google Gist settings global, not duplicated in every finance space.
  }
  function ensureUser(uid) {
    if(!uid)return;
    ensureWorkspaceMeta(uid);migrateLegacyData(uid);
    state.uid=uid;
  }
  function initSpaceData(id) {
    const defaultsMap={'fp_tx':[],'fp_debts':[],'fp_sav':[],'fp_init':true,'fp_conceptos':{},'fp_last_view':'dashboard','fp_tarjetas':[],'fp_clientes':[],'fp_prestamos':[],'fp_assistant_chat':[],'fp_assistant_draft':null,'fp_billing_catalog':[],'fp_billing_invoices':[],'fp_billing_profile':{}};
    for(const [k,v] of Object.entries(defaultsMap))if(localStorage.getItem(scopedKey(k,id))===null)rawWrite(k,v,id);
    if(localStorage.getItem(scopedKey('fp_categories',id))===null){
      const personal=rawRead('fp_categories',window.DEFAULT_CATEGORIES_DATA||[], 'personal');rawWrite('fp_categories',Array.isArray(personal)?personal:(window.DEFAULT_CATEGORIES_DATA||[]),id);
    }
  }
  function snapshot(uid,id) {
    const result={};for(const k of DATA_KEYS){try{const raw=localStorage.getItem(`${uid}_${id}_${k}`);if(raw!==null)result[k]=JSON.parse(raw);}catch(_){}}
    return result;
  }
  function saveSnapshot(uid,id,data) {
    if(!data||typeof data!=='object')return;
    for(const k of DATA_KEYS)if(Object.prototype.hasOwnProperty.call(data,k)){
      try{localStorage.setItem(`${uid}_${id}_${k}`,JSON.stringify(data[k]));}catch(_){}
    }
  }
  function allSpaceSnapshots(uid) {
    const out={};for(const space of state.workspaces)out[space.id]=snapshot(uid,space.id);return out;
  }
  function workspacesEnvelope(uid) {
    return {version:1,workspaces:state.workspaces.map(x=>({...x})),activeWorkspaceId:'personal',snapshots:allSpaceSnapshots(uid)};
  }
  function withPersonal(fn) {
    const before=state.active;state.active='personal';let value;
    try{value=fn();}finally{state.active=before;}
    return value;
  }
  function wrapSyncMethods() {
    [['getAllUserData','__financeSpaces'],['buildSyncPayload','__financeSpaces']].forEach(([name,flag])=>{
      const original=window[name];if(typeof original!=='function'||original[flag])return;
      const wrapped=function(){const uid=userId();ensureUser(uid);const data=withPersonal(()=>original.apply(this,arguments))||{};data.financeSpaces=workspacesEnvelope(uid);return data;};wrapped[flag]=true;window[name]=wrapped;
    });
    [['applyAllUserData','__financeSpaces'],['applySyncPayload','__financeSpaces']].forEach(([name,flag])=>{
      const original=window[name];if(typeof original!=='function'||original[flag])return;
      const wrapped=function(data){const uid=userId();ensureUser(uid);const previous=state.active;state.active='personal';let result;
        try{result=original.apply(this,arguments);}finally{state.active=previous;}
        const pack=data&&data.financeSpaces;
        if(pack&&Array.isArray(pack.workspaces)){
          state.workspaces=pack.workspaces.map(x=>({...x}));writeMeta(uid,'fp_finance_workspaces',state.workspaces);
          Object.entries(pack.snapshots||{}).forEach(([id,s])=>saveSnapshot(uid,id,s));
        }else{
          // Legacy Firestore/SQL payloads are the original personal finance.
          migrateLegacyData(uid);
        }
        setTimeout(refresh,80);return result;
      };wrapped[flag]=true;window[name]=wrapped;
    });
  }
  function calculate(id) {
    const tx=rawRead('fp_tx',[],id)||[], sav=rawRead('fp_sav',[],id)||[], debts=rawRead('fp_debts',[],id)||[];
    const income=tx.filter(x=>x.type==='income').reduce((s,x)=>s+(Number(x.amount)||0),0);
    const expense=tx.filter(x=>x.type==='expense').reduce((s,x)=>s+(Number(x.amount)||0),0);
    const savings=sav.reduce((s,x)=>s+(Number(x.currentBalance)||0),0);
    const debt=debts.reduce((s,x)=>s+(Number(x.remainingBalance??x.totalAmount)||0),0);
    return {income,expense,movement:income-expense,savings,debt,net:income-expense+savings-debt};
  }
  function renderPicker(force) {
    if(!state.workspaces.length)return;
    let overlay=document.getElementById('financeWorkspacePicker');
    if(!overlay){overlay=document.createElement('div');overlay.id='financeWorkspacePicker';overlay.className='fa-space-overlay';document.body.appendChild(overlay);}
    const cards=state.workspaces.map(s=>{const b=calculate(s.id);return `<button type="button" class="fa-space-card" data-space-select="${html(s.id)}"><span class="fa-space-icon"><i class="bi ${s.type==='torneo'?'bi-trophy':'bi-wallet2'}"></i></span><span class="fa-space-info"><strong>${html(s.name)}</strong><small>Movimientos ${format(b.movement)} · Ahorros ${format(b.savings)} · Deudas ${format(b.debt)}</small></span><i class="bi bi-arrow-up-right"></i></button>`;}).join('');
    const canClose=state.selected;
    overlay.innerHTML=`<div class="fa-space-dialog"><div class="fa-space-header"><div><span class="fa-eyebrow">Espacios financieros</span><h2>¿A qué finanzas quieres entrar?</h2><p>Cada espacio mantiene sus propios movimientos, ahorros, deudas, productos y facturas. El resumen global no mezcla los registros.</p></div>${canClose?'<button type="button" class="fa-space-close" data-space-close aria-label="Cerrar">×</button>':''}</div><div class="fa-space-list">${cards}</div><div class="fa-space-footer"><button type="button" class="fa-space-add" data-space-add><i class="bi bi-plus-lg"></i> Crear otro espacio financiero</button><span>Los saldos se conservan por separado en tu cuenta.</span></div></div>`;
    overlay.classList.toggle('show',!!force||overlay.classList.contains('show'));
    overlay.querySelectorAll('[data-space-select]').forEach(b=>b.addEventListener('click',()=>select(b.dataset.spaceSelect)));
    overlay.querySelector('[data-space-close]')?.addEventListener('click',()=>overlay.classList.remove('show'));
    overlay.querySelector('[data-space-add]')?.addEventListener('click',createSpace);
  }
  function format(value) { return window.fmt?window.fmt(value):new Intl.NumberFormat('es-CO',{style:'currency',currency:'COP',maximumFractionDigits:0}).format(value||0); }
  function refresh() {
    clearTimeout(state.refreshTimer);state.refreshTimer=setTimeout(()=>{
      const list=document.getElementById('faWorkspaceBalanceList');if(list)list.innerHTML=state.workspaces.map(s=>{const b=calculate(s.id);return `<button type="button" class="fa-balance-chip ${s.id===state.active?'is-current':''}" data-space-open="${html(s.id)}"><span>${html(s.name)}</span><strong>${format(b.movement)}</strong><small>Ahorros ${format(b.savings)} · Deudas ${format(b.debt)}</small></button>`;}).join('');
      const total=document.getElementById('faWorkspaceGlobalTotal');if(total)total.textContent=format(state.workspaces.reduce((sum,s)=>sum+calculate(s.id).movement,0));
      const active=document.getElementById('faWorkspaceActiveName');const curr=state.workspaces.find(x=>x.id===state.active);if(active)active.textContent=curr?curr.name:'Mis finanzas';
      document.querySelectorAll('.fa-nav-space-name').forEach(el=>{el.textContent=curr?curr.name:'Mis finanzas';});
      const dock=document.getElementById('faWorkspaceDock');if(dock&&!state.selected)dock.classList.add('d-none');else if(dock)dock.classList.remove('d-none');
      list?.querySelectorAll('[data-space-open]').forEach(b=>b.addEventListener('click',()=>select(b.dataset.spaceOpen)));
      const picker=document.getElementById('financeWorkspacePicker');if(picker?.classList.contains('show'))renderPicker(true);
    },90);
  }
  function mountDock() {
    if(document.getElementById('faWorkspaceDock'))return;
    const dock=document.createElement('aside');dock.id='faWorkspaceDock';dock.className='fa-workspace-dock d-none';
    dock.innerHTML='<div class="fa-dock-heading"><div><span>Movimientos netos</span><strong id="faWorkspaceGlobalTotal">$0</strong></div><button type="button" id="faWorkspaceOpenPicker" aria-label="Cambiar de finanzas"><i class="bi bi-grid"></i></button></div><div class="fa-dock-active">Espacio actual: <b id="faWorkspaceActiveName">—</b></div><div id="faWorkspaceBalanceList" class="fa-balance-list"></div><small class="fa-dock-caption">Toca un espacio para entrar. Los datos permanecen separados.</small>';
    document.body.appendChild(dock);document.getElementById('faWorkspaceOpenPicker').addEventListener('click',()=>renderPicker(true));
  }
  function select(id) {
    if(!state.workspaces.some(s=>s.id===id))return;
    state.active=id;state.selected=true;writeMeta(state.uid,'fp_active_finance',id);initSpaceData(id);
    const overlay=document.getElementById('financeWorkspacePicker');if(overlay)overlay.classList.remove('show');
    mountDock();refresh();if(window.FinanzAssistant?.workspaceChanged)window.FinanzAssistant.workspaceChanged();
    if(window.saveToFirestore)window.saveToFirestore();
    if(window.navigateTo)window.navigateTo('dashboard');
  }
  function createSpace() {
    const name=window.prompt('¿Cómo se llamará este espacio? Ejemplos: Torneo Brisas, Hogar, Negocio:');if(!name||!name.trim())return;
    const typeRaw=window.prompt('¿Qué tipo de finanzas son? Escribe personal, torneo o negocio.','personal')||'personal';
    const type=/torneo/i.test(typeRaw)?'torneo':/negocio|empresa/i.test(typeRaw)?'negocio':'personal';
    const id='finance_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,7);
    state.workspaces.push({id,name:name.trim().slice(0,60),type});writeMeta(state.uid,'fp_finance_workspaces',state.workspaces);initSpaceData(id);if(window.saveToFirestore)window.saveToFirestore();renderPicker(true);refresh();
  }
  function showGlobal() { renderPicker(true); }
  function wrapInitSession() {
    const original=window.initAppSession;if(typeof original!=='function'||original.__financeSpaces)return;
    const wrapped=function(user){const uid=userId();if(state.sessionUid!==uid){ensureUser(uid);state.sessionUid=uid;state.uid=uid;state.active='personal';state.selected=false;state.initialized=true;}
      const result=original.apply(this,arguments);mountDock();setTimeout(()=>{if(!state.selected)renderPicker(true);refresh();},350);return result;};wrapped.__financeSpaces=true;window.initAppSession=wrapped;
  }
  function wrapLocalWrites() {
    const orig=window.lsSet;if(typeof orig==='function'&&!orig.__financeSpaces){const wrapped=function(){const r=orig.apply(this,arguments);refresh();return r;};wrapped.__financeSpaces=true;window.lsSet=wrapped;}
    ['setTarjetas','setClientes','setPrestamos','setCatsData'].forEach(name=>{const orig=window[name];if(typeof orig==='function'&&!orig.__financeSpaces){const wrapped=function(){const r=orig.apply(this,arguments);refresh();return r;};wrapped.__financeSpaces=true;window[name]=wrapped;}});
  }
  function init() {
    installGetK();wrapSyncMethods();wrapInitSession();wrapLocalWrites();mountDock();
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>{mountDock();refresh();});else refresh();
    setTimeout(()=>{
      const login=document.getElementById('view-login');if(!login||!login.classList.contains('d-none'))return;
      const uid=userId();if(!state.sessionUid){ensureUser(uid);state.sessionUid=uid;state.active='personal';state.selected=false;}
      if(!state.selected)renderPicker(true);mountDock();refresh();
    },900);
  }
  window.FinanceSpaces={get activeId(){return state.active;},get activeName(){return (state.workspaces.find(s=>s.id===state.active)||{}).name||'Finanzas';},get list(){return state.workspaces.map(x=>({...x}));},show:showGlobal,select,refresh,
    workspaceChanged:function(){if(window.FinanzAssistant?.workspaceChanged)window.FinanzAssistant.workspaceChanged();refresh();},
    getAllSnapshots:()=>workspacesEnvelope(userId())};
  init();
})();
