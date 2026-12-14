/* FinanzApp Pro — sincronización remota segura y arranque explícito. */
(function () {
  'use strict';

  const MODE_KEY = 'fp_user_mode';
  const UID_KEY = 'fp_user_uid';
  const INTENT_KEY = 'fp_auth_intent';
  const LOAD_TIMEOUT_MS = 15000;
  const WRITE_DEBOUNCE_MS = 300;
  let serverReady = false;
  let applyingRemote = false;
  let localDirty = false;
  let writeInProgress = false;
  let inFlightPayload = null;
  let syncConflict = false;
  let conflictToastShown = false;
  let changeSequence = 0;
  let pullSequence = 0;
  let saveTimer = null;
  let activeUid = '';
  let activeGoogleUid = '';
  let explicitGoogleLogin = false;
  let googleObserverStarted = false;
  let hydrationTimer = null;
  const originalSaveToFirestore = window.saveToFirestore;
  const originalFlushSaveToFirestore = window.flushSaveToFirestore;

  function syncUid(uid) {
    return uid || localStorage.getItem(UID_KEY) || (window.firebase && firebase.auth && firebase.auth().currentUser ? firebase.auth().currentUser.uid : '');
  }
  function keys(uid) {
    const safe = encodeURIComponent(uid || 'unknown');
    return { pending: 'fp_sync_pending_' + safe, baseRevision: 'fp_sync_base_revision_' + safe, baseModified: 'fp_sync_base_modified_' + safe, revision: 'fp_sync_revision_' + safe, modified: 'fp_sync_modified_' + safe };
  }
  function readNumber(key, fallback) {
    const raw = localStorage.getItem(key);
    if (raw === null || raw === '') return fallback;
    const value = Number(raw);
    return Number.isFinite(value) && value >= 0 ? value : fallback;
  }
  function storeBaseline(uid, revision, modified) {
    const k = keys(uid);
    localStorage.setItem(k.revision, String(Math.max(0, Number(revision) || 0)));
    localStorage.setItem(k.modified, String(Math.max(0, Number(modified) || 0)));
    window._lastKnownSyncRevision = Math.max(0, Number(revision) || 0);
    window._lastKnownServerModified = Math.max(0, Number(modified) || 0);
  }
  function loadBaseline(uid) {
    const k = keys(uid);
    window._lastKnownSyncRevision = readNumber(k.revision, 0);
    window._lastKnownServerModified = readNumber(k.modified, 0);
    activeUid = uid;
    localDirty = localStorage.getItem(k.pending) === '1';
    syncConflict = false;
    return { revision: window._lastKnownSyncRevision, modified: window._lastKnownServerModified, pending: localDirty };
  }
  function markPending(uid, keepBase) {
    const k = keys(uid);
    if (!keepBase && localStorage.getItem(k.pending) !== '1') {
      localStorage.setItem(k.baseRevision, String(Number(window._lastKnownSyncRevision) || 0));
      localStorage.setItem(k.baseModified, String(Number(window._lastKnownServerModified) || 0));
    }
    localStorage.setItem(k.pending, '1');
    localDirty = true;
  }
  function clearPending(uid) {
    const k = keys(uid);
    [k.pending, k.baseRevision, k.baseModified].forEach(key => localStorage.removeItem(key));
    localDirty = false;
    syncConflict = false;
    conflictToastShown = false;
  }
  function timestampMillis(value) {
    if (!value) return 0;
    if (typeof value.toMillis === 'function') return value.toMillis();
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  function stable(value) {
    if (Array.isArray(value)) return value.map(stable);
    if (value && typeof value === 'object') {
      const out = {};
      Object.keys(value).sort().forEach(key => { out[key] = stable(value[key]); });
      return out;
    }
    return value;
  }
  function comparable(data) {
    const copy = Object.assign({}, data || {});
    ['lastModified', 'savedAt', 'syncRevision'].forEach(key => delete copy[key]);
    return JSON.stringify(stable(copy));
  }
  function currentPayload() {
    try { return typeof window.getAllUserData === 'function' ? window.getAllUserData() : {}; }
    catch (error) { console.warn('[Sync] No se pudo leer el estado local:', error); return {}; }
  }
  function setSyncStatus(message, state) {
    const el = document.getElementById('syncStatusMini');
    if (!el) return;
    const color = state === 'ok' ? '#68d391' : state === 'error' ? '#ef6666' : state === 'busy' ? '#fbbf24' : '#aab9b9';
    el.innerHTML = '<i class="bi bi-circle-fill" style="color:' + color + ';font-size:7px"></i><span>' + message + '</span>';
  }
  function showHydration(message) {
    let overlay = document.getElementById('fpSyncHydration');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'fpSyncHydration';
      overlay.className = 'fp-sync-hydration';
      overlay.setAttribute('role', 'status');
      overlay.setAttribute('aria-live', 'polite');
      document.body.appendChild(overlay);
    }
    overlay.innerHTML = '<div class="fp-sync-hydration-card"><span class="spinner-border" aria-hidden="true"></span><strong>' + (message || 'Comprobando tus datos…') + '</strong><small>El selector de finanzas aparecerá cuando termine la comprobación. Después, los cambios se reciben automáticamente en vivo; no necesitas pulsar actualizar.</small></div>';
    overlay.hidden = false;
    clearTimeout(hydrationTimer);
    hydrationTimer = setTimeout(() => hideHydration(), LOAD_TIMEOUT_MS + 2000);
  }
  function hideHydration() {
    clearTimeout(hydrationTimer);
    const overlay = document.getElementById('fpSyncHydration');
    if (overlay) overlay.hidden = true;
  }
  function showConflict(message) {
    syncConflict = true;
    setSyncStatus('Conflicto · cambios locales protegidos', 'error');
    if (conflictToastShown || typeof window.showToast !== 'function') return;
    conflictToastShown = true;
    window.showToast(message || 'La nube tiene cambios más recientes. Esta copia no se enviará para evitar sobrescribirlos. En Configuración puedes cargar la versión de la nube; esa acción descarta cambios locales pendientes.', 'warning');
  }
  function refreshCurrentView() {
    try {
      if (typeof window.rebuildCatSelects === 'function') window.rebuildCatSelects();
      if (typeof window.updateChips === 'function') window.updateChips();
      const view = window.State && State.currentView;
      if (view && typeof window.navigateTo === 'function') window.navigateTo(view);
    } catch (error) { console.warn('[Sync] No se pudo actualizar la vista:', error); }
  }
  function applyRemote(data) {
    applyingRemote = true;
    try {
      if (typeof window.applyAllUserData === 'function') window.applyAllUserData(data);
    } finally { applyingRemote = false; }
  }
  function firestoreRef(uid) { return window._db.collection('users').doc(uid); }
  function timed(promise) {
    let timer;
    return Promise.race([
      promise,
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Tiempo de espera agotado al consultar Firestore.')), LOAD_TIMEOUT_MS); })
    ]).finally(() => clearTimeout(timer));
  }
  function updateCloudFromSnapshot(uid, snapshot, options, callback) {
    const k = keys(uid);
    const baseRevision = readNumber(k.baseRevision, window._lastKnownSyncRevision || 0);
    const baseModified = readNumber(k.baseModified, window._lastKnownServerModified || 0);
    const revision = snapshot.exists ? Math.max(0, Number(snapshot.data().syncRevision) || 0) : 0;
    const data = snapshot.exists ? snapshot.data() : null;
    const modified = data ? timestampMillis(data.lastModified) : 0;
    const force = Boolean(options && options.force);

    if (snapshot.exists && localDirty && !force) {
      const identical = comparable(currentPayload()) === comparable(data);
      if (identical) {
        clearPending(uid);
      } else {
        const advanced = revision > baseRevision || (baseModified > 0 && modified > baseModified);
        if (advanced) {
          serverReady = true;
          syncConflict = true;
          showConflict();
          callback(true); // Se conserva la copia local; no se escribe ni se sustituye.
          return;
        }
        // La nube no avanzó desde que empezó el cambio local: es seguro reintentar
        // bajo la comparación atómica de la transacción.
        storeBaseline(uid, revision, modified);
        serverReady = true;
        markPending(uid, true);
        callback(true);
        queueSafeWrite(0);
        return;
      }
    }

    if (snapshot.exists) {
      storeBaseline(uid, revision, modified);
      if (force || !localDirty) applyRemote(data);
      clearPending(uid);
      serverReady = true;
      callback(true);
      subscribeToCloud(uid);
      return;
    }

    // Documento nuevo: la nube está disponible y la revisión de partida es cero.
    storeBaseline(uid, 0, 0);
    serverReady = true;
    if (localDirty && !force) {
      markPending(uid, true);
      callback(true);
      queueSafeWrite(0);
      return;
    }
    if (force) clearPending(uid);
    callback(false);
    subscribeToCloud(uid);
  }

  function loadFromFirestoreSafe(uid, callback, options) {
    const done = typeof callback === 'function' ? callback : function () {};
    if (!window._db || !uid) { serverReady = false; hideHydration(); done(false); return Promise.resolve(false); }
    const k = keys(uid);
    loadBaseline(uid);
    serverReady = false;
    setSyncStatus('Verificando nube…', 'busy');
    const seq = ++pullSequence;
    return timed(firestoreRef(uid).get({ source: 'server' })).then(snapshot => {
      if (seq !== pullSequence) return false;
      updateCloudFromSnapshot(uid, snapshot, options || {}, done);
      if (!syncConflict) setSyncStatus(localDirty ? 'Cambios pendientes de sincronizar' : 'Actualizado desde nube', localDirty ? 'busy' : 'ok');
      hideHydration();
      return snapshot.exists;
    }).catch(error => {
      if (seq !== pullSequence) return false;
      console.warn('[Sync] No se pudo verificar la nube; no se enviarán datos locales:', error);
      serverReady = false;
      const errorCode = String(error && error.code || '').toLowerCase();
      const denied = errorCode.endsWith('permission-denied');
      setSyncStatus(denied ? 'Acceso a Firestore denegado' : 'Sin conexión · cambios locales no confirmados', 'error');
      hideHydration();
      if (typeof window.showToast === 'function') {
        const detail = errorCode || (error && error.message) || 'error desconocido';
        window.showToast(denied
          ? 'Firestore rechazó la lectura (' + detail + '). La sesión puede abrir, pero no sincronizará hasta corregir los permisos del proyecto.'
          : 'No se pudo comprobar Firestore (' + detail + '). Se conserva lo local y no se subirá hasta confirmar la versión de la nube.', 'warning');
      }
      // No reportar "nube vacía": el caller podría inicializar datos demo y pisar lo local.
      // Se conserva el estado local y se deja la sincronización pausada hasta reconectar.
      done(true);
      return false;
    });
  }

  function queueSafeWrite(delay) {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(writeSafeSnapshot, Math.max(0, Number(delay) || 0));
  }
  async function writeSafeSnapshot() {
    const uid = syncUid();
    if (!uid || !window._db || localStorage.getItem(MODE_KEY) !== 'auth' || applyingRemote || !localDirty) return;
    if (!serverReady) { setSyncStatus('Sin conexión · cambios pendientes', 'error'); return; }
    if (syncConflict) return;
    if (writeInProgress) { queueSafeWrite(WRITE_DEBOUNCE_MS); return; }
    const ref = firestoreRef(uid);
    const expectedRevision = Number(window._lastKnownSyncRevision) || 0;
    const expectedModified = Number(window._lastKnownServerModified) || 0;
    const sequenceAtStart = changeSequence;
    const payload = currentPayload();
    writeInProgress = true;
    inFlightPayload = payload;
    setSyncStatus('Guardando de forma segura…', 'busy');
    let committedRevision = 0;
    try {
      committedRevision = await window._db.runTransaction(transaction => transaction.get(ref).then(snapshot => {
        const remote = snapshot.exists ? snapshot.data() : {};
        const remoteRevision = snapshot.exists ? Math.max(0, Number(remote.syncRevision) || 0) : 0;
        const remoteModified = timestampMillis(remote.lastModified);
        const revisionChanged = remoteRevision !== expectedRevision;
        const legacyWriteDetected = snapshot.exists && !revisionChanged && expectedModified > 0 && remoteModified > expectedModified;
        if (revisionChanged || legacyWriteDetected || (!snapshot.exists && (expectedRevision > 0 || expectedModified > 0))) {
          const error = new Error('Otra sesión guardó una revisión más reciente.');
          error.code = 'finanzapp/sync-conflict';
          throw error;
        }
        const nextRevision = remoteRevision + 1;
        const writeData = Object.assign({}, payload, {
          syncRevision: nextRevision,
          lastModified: window.firebase.firestore.FieldValue.serverTimestamp()
        });
        transaction.set(ref, writeData, { merge: true });
        return nextRevision;
      }));

      const fresh = await timed(ref.get({ source: 'server' }));
      if (!fresh.exists) throw new Error('Firestore confirmó el guardado, pero no se pudo releer la revisión.');
      const freshData = fresh.data();
      const freshRevision = Math.max(0, Number(freshData.syncRevision) || 0);
      if (freshRevision !== committedRevision) {
        storeBaseline(uid, committedRevision, expectedModified);
        showConflict('Otro dispositivo escribió justo después del guardado. No se reemplazaron sus datos; revisa Configuración y carga la versión más reciente antes de seguir.');
        return;
      }
      const modified = timestampMillis(freshData.lastModified);
      storeBaseline(uid, freshRevision, modified);
      if (sequenceAtStart === changeSequence) {
        clearPending(uid);
        setSyncStatus('Sincronizado · ' + new Date().toLocaleTimeString('es-CO'), 'ok');
      } else {
        markPending(uid, false);
        localStorage.setItem(keys(uid).baseRevision, String(freshRevision));
        localStorage.setItem(keys(uid).baseModified, String(modified));
        localDirty = true;
        queueSafeWrite(0);
      }
    } catch (error) {
      console.warn('[Sync] Guardado protegido cancelado:', error);
      const code = String(error && error.code || '').toLowerCase();
      const codeTail = code.split('/').pop();
      if (code === 'finanzapp/sync-conflict') {
        showConflict();
      } else if (codeTail === 'aborted' || codeTail === 'unavailable' || codeTail === 'deadline-exceeded') {
        // Un aborto/transitorio no demuestra que exista una edición concurrente.
        // Releer la versión autoritativa: el reconciliador decidirá si reintenta o
        // si de verdad avanzó una revisión distinta.
        setSyncStatus('Revisando la versión de Firestore…', 'busy');
        loadFromFirestoreSafe(uid, function () {}, { background: true });
      } else {
        serverReady = false;
        const denied = codeTail === 'permission-denied';
        setSyncStatus(denied ? 'Acceso a Firestore denegado' : 'Sin conexión · no sincronizado', 'error');
        if (typeof window.showToast === 'function') {
          const detail = code || (error && error.message) || 'error desconocido';
          window.showToast(denied
            ? 'Firestore rechazó el acceso (' + detail + '). Los cambios siguen guardados localmente; revisa la sesión y las reglas de acceso del proyecto.'
            : 'No se pudo confirmar el guardado en Firestore (' + detail + '). El cambio permanece local y se reintentará al reconectar.', 'warning');
        }
      }
    } finally {
      writeInProgress = false;
      inFlightPayload = null;
    }
  }

  function saveToFirestoreSafe() {
    const mode = localStorage.getItem(MODE_KEY);
    if (applyingRemote || window._remoteApplying) return;
    if (typeof window.isSqlServerLocalMode === 'function' && window.isSqlServerLocalMode()) {
      if (typeof originalSaveToFirestore === 'function') originalSaveToFirestore();
      return;
    }
    if (mode === 'local') return;
    if (mode !== 'auth' || !window._db) return;
    const uid = syncUid();
    if (!uid) return;
    changeSequence += 1;
    if (!activeUid || activeUid !== uid) loadBaseline(uid);
    markPending(uid, true);
    if (!serverReady) { setSyncStatus('Sin conexión · cambios pendientes', 'error'); return; }
    if (!syncConflict) queueSafeWrite(WRITE_DEBOUNCE_MS);
  }

  function subscribeToCloud(uid) {
    if (!window._db || !uid || typeof firestoreRef(uid).onSnapshot !== 'function') return;
    if (window._firestoreListener && window._firestoreListenerUid === uid) return;
    if (window._firestoreListener) { try { window._firestoreListener(); } catch (_) {} }
    window._firestoreListener = firestoreRef(uid).onSnapshot(snapshot => {
      if (!snapshot.exists || !snapshot.metadata || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
      const remote = snapshot.data();
      const remoteRevision = Math.max(0, Number(remote.syncRevision) || 0);
      const remoteModified = timestampMillis(remote.lastModified);
      const knownRevision = Number(window._lastKnownSyncRevision) || 0;
      const knownModified = Number(window._lastKnownServerModified) || 0;
      if (remoteRevision <= knownRevision && remoteModified <= knownModified) return;
      if (localDirty) {
        // No tratar el eco de nuestra propia escritura como conflicto mientras
        // su transacción termina de confirmar la revisión en el servidor.
        if (writeInProgress && inFlightPayload && remoteRevision === knownRevision + 1 && comparable(inFlightPayload) === comparable(remote)) return;
        if (comparable(currentPayload()) === comparable(remote)) {
          storeBaseline(uid, remoteRevision, remoteModified);
          serverReady = true;
          clearPending(uid);
          setSyncStatus('Sincronizado · ' + new Date().toLocaleTimeString('es-CO'), 'ok');
          return;
        }
        const baseline = keys(uid);
        const baseRevision = readNumber(baseline.baseRevision, knownRevision);
        const baseModified = readNumber(baseline.baseModified, knownModified);
        if (remoteRevision > baseRevision || remoteModified > baseModified) showConflict();
        return;
      }
      loadFromFirestoreSafe(uid, loaded => { if (loaded) refreshCurrentView(); }, { background: true });
    }, error => {
      const code = String(error && error.code || '').toLowerCase();
      const denied = code.endsWith('permission-denied');
      console.warn('[Sync] Listener de Firestore:', code || (error && error.message));
      setSyncStatus(denied ? 'Acceso a Firestore denegado' : 'Sin conexión · listener detenido', 'error');
      if (denied && typeof window.showToast === 'function' && listenerErrorUid !== uid) {
        listenerErrorUid = uid;
        window.showToast('Firestore rechazó la suscripción (' + code + '). Revisa la sesión y las reglas de acceso del proyecto.', 'warning');
      }
    });
    window._firestoreListenerUid = uid;
  }
  let listenerErrorUid = '';
  // El arranque legado consulta este nombre. Apuntarlo al listener único evita
  // que una segunda suscripción reemplace el reconciliador seguro.
  window.subscribeToFirestore = subscribeToCloud;

  function maybePullCloudDataSafe() {
    if (localStorage.getItem(MODE_KEY) !== 'auth' || !window._db) return;
    const uid = syncUid();
    if (!uid) return;
    const now = Date.now();
    if (now - (Number(window._lastCloudPullTs) || 0) < 8000) return;
    window._lastCloudPullTs = now;
    loadFromFirestoreSafe(uid, loaded => { if (loaded) refreshCurrentView(); }, { background: true });
  }

  window.loadFromFirestore = loadFromFirestoreSafe;
  window.saveToFirestore = saveToFirestoreSafe;
  window.maybePullCloudData = maybePullCloudDataSafe;
  window.flushSaveToFirestore = function () {
    if (typeof window.isSqlServerLocalMode === 'function' && window.isSqlServerLocalMode()) {
      if (typeof originalFlushSaveToFirestore === 'function') originalFlushSaveToFirestore.call(window);
      return;
    }
    // pagehide nunca manda una copia completa sin verificar la revisión.
    // Si queda tiempo visible, usa el mismo compare-and-set transaccional.
    clearTimeout(saveTimer);
    if (localDirty && serverReady && !syncConflict) writeSafeSnapshot();
  };
  window.forceCloudRefresh = function () {
    const uid = syncUid();
    if (!uid) return;
    if (localDirty && !window.confirm('Hay cambios locales que aún no se han sincronizado. Cargar la nube los reemplazará. ¿Quieres continuar?')) return;
    loadFromFirestoreSafe(uid, loaded => {
      if (loaded) {
        refreshCurrentView();
        setSyncStatus('Actualizado desde nube', 'ok');
        if (typeof window.showToast === 'function') window.showToast('Se cargó la versión confirmada en Firestore.', 'success');
      }
    }, { force: true });
  };

  // Conserva el guardado SQL local de la función original para su flujo de Docker.
  window._originalSaveToFirestore = originalSaveToFirestore || function () {};
  window.isCloudSyncDirty = () => localDirty;
  window.isCloudSyncReady = () => serverReady;

  // Bloqueo visual hasta que la primera lectura autoritativa haya terminado.
  const originalInitSession = window.initAppSession;
  if (typeof originalInitSession === 'function' && !originalInitSession.__syncSafety) {
    const wrappedInitSession = function (user) {
      const mode = localStorage.getItem(MODE_KEY);
      if (mode === 'auth' || mode === 'local') showHydration(mode === 'auth' ? 'Actualizando datos desde Firestore…' : 'Conectando con SQL Server…');
      return originalInitSession.apply(this, arguments);
    };
    wrappedInitSession.__syncSafety = true;
    window.initAppSession = wrappedInitSession;
  }

  // El modo SQL también usa la pantalla de espera; siempre se libera al resolver su carga.
  const originalLoadFromSqlServer = window.loadFromSqlServer;
  if (typeof originalLoadFromSqlServer === 'function' && !originalLoadFromSqlServer.__syncSafety) {
    const wrappedLoadFromSqlServer = function (uid, callback) {
      const done = typeof callback === 'function' ? callback : function () {};
      return originalLoadFromSqlServer.call(this, uid, function () {
        hideHydration();
        done.apply(this, arguments);
      });
    };
    wrappedLoadFromSqlServer.__syncSafety = true;
    window.loadFromSqlServer = wrappedLoadFromSqlServer;
  }

  // Auth restaurada por Firebase no inicia sesión hasta que se elija Google en esta apertura.
  function activateGoogleUser(user) {
    if (!user) return;
    if (typeof window.checkIdleSessionExpired === 'function' && window.checkIdleSessionExpired()) {
      window.firebase.auth().signOut();
      if (window.LocalAuthUI) window.LocalAuthUI.showChooser();
      document.getElementById('view-login')?.classList.remove('d-none');
      document.body.classList.remove('is-loading');
      if (typeof window.showToast === 'function') window.showToast('La sesión había vencido por inactividad. Elige de nuevo cómo entrar.', 'info');
      return;
    }
    if (activeGoogleUid === user.uid && localStorage.getItem(MODE_KEY) === 'auth') return;
    activeGoogleUid = user.uid;
    localStorage.setItem(MODE_KEY, 'auth');
    localStorage.setItem(UID_KEY, user.uid);
    localStorage.setItem(INTENT_KEY, 'online');
    localStorage.removeItem('fp_user_display_name');
    const email = String(user.email || '').toLowerCase();
    if (email === String(window.AUTH_ADMIN || '').toLowerCase()) localStorage.setItem('fp_user_role', 'admin');
    else localStorage.removeItem('fp_user_role');
    if (typeof window.touchSessionActivity === 'function') window.touchSessionActivity();
    if (typeof window.initAppSession === 'function') window.initAppSession(user);
  }
  window.loginWithGoogle = function (forceSelectAccount) {
    if (!window.firebase || !firebase.auth) {
      if (typeof window.showToast === 'function') window.showToast('No se pudo cargar Google. Comprueba tu conexión e inténtalo de nuevo.', 'danger');
      return;
    }
    explicitGoogleLogin = true;
    localStorage.setItem(INTENT_KEY, 'online');
    const currentUser = firebase.auth().currentUser;
    if (currentUser && !forceSelectAccount) { activateGoogleUser(currentUser); return; }
    const provider = new firebase.auth.GoogleAuthProvider();
    if (forceSelectAccount) provider.setCustomParameters({ prompt: 'select_account' });
    if (typeof window.showToast === 'function') window.showToast('Abriendo ventana de Google…', 'info');
    firebase.auth().signInWithPopup(provider).catch(error => {
      console.error('[Auth] Error en login:', error);
      if (error.code === 'auth/popup-blocked' || error.code === 'auth/operation-not-supported-in-this-environment') {
        firebase.auth().signInWithRedirect(provider);
      } else if (typeof window.showToast === 'function') window.showToast('No se pudo iniciar con Google: ' + (error.message || 'intenta de nuevo.'), 'danger');
    });
  };
  window.setupAuthObserver = function () {
    if (googleObserverStarted || !window.firebase || !firebase.auth) return;
    googleObserverStarted = true;
    let observerAnswered = false;
    const revealChoice = () => {
      document.getElementById('view-login')?.classList.remove('d-none');
      document.body.classList.remove('is-loading');
      if (window.LocalAuthUI) {
        const intent = localStorage.getItem(INTENT_KEY);
        if (intent === 'online') window.LocalAuthUI.openMode('online');
        else if (intent === 'local') window.LocalAuthUI.openMode('local');
        else window.LocalAuthUI.showChooser();
      }
    };
    const auth = firebase.auth();
    auth.getRedirectResult().then(result => {
      if (result && result.user) { observerAnswered = true; explicitGoogleLogin = true; activateGoogleUser(result.user); }
    }).catch(error => { if (error && error.code !== 'auth/no-auth-event') console.warn('[Auth] Redirect:', error.message); });
    auth.onAuthStateChanged(user => {
      observerAnswered = true;
      const mode = localStorage.getItem(MODE_KEY);
      const intent = localStorage.getItem(INTENT_KEY);
      if (user && explicitGoogleLogin) { activateGoogleUser(user); return; }
      if (mode === 'guest' && intent === 'guest') return;
      if (mode === 'local' && intent === 'local') return;
      // El usuario autenticado puede permanecer en Google, pero la app espera una elección explícita.
      if (user) localStorage.setItem(INTENT_KEY, 'choose');
      revealChoice();
    });
    setTimeout(() => { if (!observerAnswered) revealChoice(); }, 5500);
  };

  window.addEventListener('online', () => {
    if (localStorage.getItem(MODE_KEY) === 'auth' && window._db) maybePullCloudDataSafe();
  });
})();
