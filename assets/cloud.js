/* =========================================================
   cloud.js — Firebase Firestore 即時同步
   - 與旅遊規劃共用同一個 Firebase 專案
   - 主要路徑：menu_guides/{boardId}
   - 若安全規則不允許新 collection，自動改用
     travel_planners/menuguide__{boardId}（不影響旅遊規劃本身的資料）
   ========================================================= */
(function (global) {
  'use strict';

  const FIREBASE_CONFIG = {
    apiKey: 'AIzaSyBqKgK7zKjy4-t7dPeOFYp8jwmMMRXO95g',
    authDomain: 'travel-plan-7f507.firebaseapp.com',
    projectId: 'travel-plan-7f507',
    storageBucket: 'travel-plan-7f507.firebasestorage.app',
    messagingSenderId: '940410528659',
    appId: '1:940410528659:web:d210557f29b0f180fb3e66'
  };
  const PRIMARY = { col: 'menu_guides', prefix: '' };
  const FALLBACK = { col: 'travel_planners', prefix: 'menuguide__' };
  const PATH_KEY = 'mg_cloud_path_mode';

  const clientId = Math.random().toString(36).slice(2, 10);
  let db = null, unsub = null, boardId = '', pushTimer = null, lastRemoteAt = 0;
  let pathMode = localStorage.getItem(PATH_KEY) === 'fallback' ? FALLBACK : PRIMARY;
  let handlers = { onRemote: () => {}, onStatus: () => {}, getLocal: () => null };

  function ensureDb() {
    if (db) return db;
    if (typeof firebase === 'undefined') throw new Error('雲端元件尚未載入（請確認網路）');
    const app = firebase.apps && firebase.apps.length ? firebase.apps[0] : firebase.initializeApp(FIREBASE_CONFIG);
    db = firebase.firestore(app);
    return db;
  }

  function docRef() { return ensureDb().collection(pathMode.col).doc(pathMode.prefix + boardId); }

  function isPermErr(e) { return e && (e.code === 'permission-denied' || /permission/i.test(e.message || '')); }

  function switchToFallback() {
    if (pathMode === FALLBACK) return false;
    pathMode = FALLBACK; localStorage.setItem(PATH_KEY, 'fallback');
    return true;
  }

  function status(kind, text) { handlers.onStatus(kind, text); }

  function listen() {
    if (unsub) { unsub(); unsub = null; }
    status('syncing', '連線中…');
    unsub = docRef().onSnapshot(snap => {
      if (!snap.exists) {
        // 雲端尚無資料 → 上傳本機資料作為初始內容
        const local = handlers.getLocal();
        if (local) pushNow(local);
        return;
      }
      const d = snap.data() || {};
      if (d.clientId === clientId && snap.metadata.hasPendingWrites) return;
      if (d.clientId !== clientId && d.payload && (d.updatedAt || 0) >= lastRemoteAt) {
        lastRemoteAt = d.updatedAt || 0;
        try { handlers.onRemote(JSON.parse(d.payload), d); } catch (e) { console.warn('雲端資料解析失敗', e); }
      }
      status('ok', '已同步');
    }, err => {
      if (isPermErr(err) && switchToFallback()) { listen(); return; }
      console.error(err);
      status('error', isPermErr(err) ? '雲端權限不足' : '連線失敗');
    });
  }

  function pushNow(state) {
    if (!boardId || !db) return Promise.resolve();
    const now = Date.now();
    lastRemoteAt = now;
    status('syncing', '儲存中…');
    return docRef().set({ payload: JSON.stringify(state), updatedAt: now, clientId, app: 'menu-guide', v: 3 })
      .then(() => status('ok', '已同步'))
      .catch(err => {
        if (isPermErr(err) && switchToFallback()) { listen(); return pushNow(state); }
        console.error(err);
        status('error', '儲存失敗');
      });
  }

  global.Cloud = {
    init(h) { handlers = Object.assign(handlers, h); },
    ensure() { return ensureDb(); },
    get boardId() { return boardId; },
    get connected() { return !!boardId && !!unsub; },
    connect(id) {
      boardId = String(id || '').trim().replace(/[^\w\-]/g, '').slice(0, 60);
      if (!boardId) throw new Error('請輸入攻略本代碼（英數字）');
      ensureDb();
      lastRemoteAt = 0;
      listen();
      return boardId;
    },
    disconnect() {
      if (unsub) unsub();
      unsub = null; boardId = '';
      status('off', '本機模式');
    },
    schedulePush(state) {
      if (!boardId || !db) return;
      clearTimeout(pushTimer);
      status('syncing', '待儲存…');
      pushTimer = setTimeout(() => pushNow(state), 700);
    },
    pushNow
  };
})(window);
