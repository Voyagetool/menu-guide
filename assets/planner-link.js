/* =========================================================
   planner-link.js — 與「旅遊規劃 travel-planner」串接
   - 同一個 Firebase 專案：travel_planners/{roomId}
   - 讀取：appState.plans[planId].spotTips 中 category === 'food' 的餐廳
   - 回寫：用 transaction 只更新該計畫的 spotTips 陣列（以 spot.id 定位），
     欄位只用旅遊規劃認得的：menu[{name, price, qty}]、costFromMenu、ticketCost、ticketCurr、cuisine
   ========================================================= */
(function (global) {
  'use strict';

  const TP_ROOM_KEY = 'notion_travel_planner_firebase_room';   // 旅遊規劃存在同網域 localStorage 的房間代碼
  const TP_DEFAULT_ROOM = 'chongqing-2026';

  // 旅遊規劃的料理類型（SG_CUISINES）
  const CUISINES = {
    sushi: '🍣 壽司', teishoku: '🍱 定食', noodle: '🍜 麵食', izakaya: '🏮 居酒屋', bbq: '🥩 燒肉',
    hotpot: '🍲 火鍋', korean: '🇰🇷 韓式', chinese: '🥟 中式', sea: '🦐 海鮮', western: '🍝 西式',
    light: '🥗 輕食', cafe: '☕ 咖啡甜點', fruit: '🍓 水果'
  };
  const MEALS = { breakfast: '早餐', lunch: '午餐', dinner: '晚餐', snack: '點心' };
  const CODE_TO_COUNTRY = {
    jp: '日本', kr: '韓國', tw: '台灣', cn: '中國', hk: '香港', mo: '澳門', th: '泰國', sg: '新加坡', my: '馬來西亞',
    vn: '越南', ph: '菲律賓', id: '印尼', us: '美國', ca: '加拿大', gb: '英國', fr: '法國', de: '德國', it: '義大利',
    es: '西班牙', au: '澳洲', nz: '紐西蘭', ch: '瑞士'
  };
  const CUR_TO_COUNTRY = { JPY: '日本', KRW: '韓國', TWD: '台灣', CNY: '中國', HKD: '香港', MOP: '澳門', THB: '泰國', SGD: '新加坡', MYR: '馬來西亞', VND: '越南', PHP: '菲律賓', USD: '美國', GBP: '英國', AUD: '澳洲', NZD: '紐西蘭', CHF: '瑞士', CAD: '加拿大' };

  let unsub = null, room = '', lastDoc = null, onData = () => {}, onStatus = () => {};

  function db() {
    if (global.Cloud && Cloud.ensure) return Cloud.ensure();
    if (typeof firebase === 'undefined' || !firebase.apps || !firebase.apps.length) throw new Error('雲端元件尚未載入，請稍候再試');
    return firebase.firestore(firebase.apps[0]);
  }
  function ref(r) { return db().collection('travel_planners').doc(r || room); }

  function guessRoom() {
    const q = new URLSearchParams(location.search).get('tpRoom');
    return (q || localStorage.getItem(TP_ROOM_KEY) || '').trim() || TP_DEFAULT_ROOM;
  }

  // 計畫的國家：countryCode → 幣別 → 標題關鍵字
  function planCountry(plan) {
    if (plan.countryCode && CODE_TO_COUNTRY[String(plan.countryCode).toLowerCase()]) return CODE_TO_COUNTRY[String(plan.countryCode).toLowerCase()];
    if (plan.currencyCode && CUR_TO_COUNTRY[plan.currencyCode]) return CUR_TO_COUNTRY[plan.currencyCode];
    const t = `${plan.title || ''} ${plan.subtitle || ''}`;
    const hit = Object.values(CODE_TO_COUNTRY).find(n => t.includes(n));
    return hit || '';
  }
  function planCity(plan) {
    const h = (plan.hotels || []).find(x => x && x.city);
    return h ? h.city : '';
  }

  function listPlans(doc) {
    const plans = ((doc || lastDoc || {}).appState || {}).plans || {};
    return Object.values(plans).filter(Boolean).map(p => ({
      id: p.id, title: p.title || '未命名計畫', dateRange: p.dateRange || '',
      foods: (p.spotTips || []).filter(s => s && s.category === 'food').length,
      country: planCountry(p), city: planCity(p), memberCount: p.memberCount, currencyCode: p.currencyCode, exchangeRate: p.exchangeRate
    }));
  }
  function getPlan(planId) { return (((lastDoc || {}).appState || {}).plans || {})[planId] || null; }
  function foodSpots(planId) { const p = getPlan(planId); return p ? (p.spotTips || []).filter(s => s && s.category === 'food') : []; }

  function listen(r) {
    if (unsub) { unsub(); unsub = null; }
    room = r;
    onStatus('syncing', '讀取旅遊規劃中…');
    return new Promise((resolve, reject) => {
      let first = true;
      unsub = ref(r).onSnapshot(snap => {
        if (!snap.exists) { onStatus('error', `找不到旅遊規劃代碼「${r}」`); if (first) { first = false; reject(new Error(`找不到旅遊規劃代碼「${r}」`)); } return; }
        lastDoc = snap.data();
        onStatus('ok', '已連結旅遊規劃');
        onData(lastDoc);
        if (first) { first = false; resolve(lastDoc); }
      }, err => { onStatus('error', '讀取失敗'); if (first) { first = false; reject(err); } });
    });
  }
  function stop() { if (unsub) unsub(); unsub = null; lastDoc = null; room = ''; onStatus('off', ''); }

  // 與旅遊規劃 sgMenuPP 相同的人均算法
  function perPerson(total, people, rate) {
    if (!(total > 0)) return null;
    const raw = total / Math.max(1, people || 1);
    return rate < 1 ? Math.round(raw) : Math.round(raw * 100) / 100;
  }

  // 回寫一間餐廳：menu＝已點菜色，人均依菜單自動計算
  async function pushSpot(planId, spotId, payload) {
    const fsdb = db();
    const docRef = ref();
    const fp = new firebase.firestore.FieldPath('appState', 'plans', planId, 'spotTips');
    return fsdb.runTransaction(async tx => {
      const snap = await tx.get(docRef);
      if (!snap.exists) throw new Error('旅遊規劃文件不存在');
      const plan = ((snap.data().appState || {}).plans || {})[planId];
      if (!plan) throw new Error('旅遊規劃中找不到這個計畫');
      const tips = (plan.spotTips || []).map(s => Object.assign({}, s));
      const i = tips.findIndex(s => s && s.id === spotId);
      if (i < 0) throw new Error('旅遊規劃中找不到這間餐廳（可能已被刪除）');
      const s = tips[i];
      const menu = (payload.menu || []).map(m => ({ name: String(m.name).slice(0, 80), price: Number(m.price) || '', qty: Math.max(1, parseInt(m.qty, 10) || 1) }));
      if (menu.length) {
        const hadMenu = Array.isArray(s.menu) && s.menu.length > 0;
        s.menu = menu;
        const total = menu.reduce((t, m) => t + (Number(m.price) || 0) * m.qty, 0);
        const pp = perPerson(total, plan.memberCount, Number(plan.exchangeRate) || 1);
        if (pp !== null) {
          // 點餐攻略的點餐單為準：改為「人均依預計點餐自動計算」，原本手動填的人均記在 ticketCostManual 以便在旅遊規劃還原
          if (s.costFromMenu === false) { if (s.ticketCostManual === undefined) s.ticketCostManual = s.ticketCost; delete s.costFromMenu; }
          else if (!hadMenu && s.ticketCostManual === undefined && s.ticketCost !== '' && s.ticketCost !== undefined) s.ticketCostManual = s.ticketCost;
          s.ticketCost = pp; s.ticketCurr = 'LOCAL';
        }
      } else {
        delete s.menu;
      }
      if (payload.cuisine !== undefined) { if (payload.cuisine) s.cuisine = payload.cuisine; }
      tips[i] = s;
      tx.update(docRef, fp, tips, 'lastUpdated', firebase.firestore.FieldValue.serverTimestamp());
      return { pp: s.ticketCost };
    });
  }

  global.PlannerLink = {
    CUISINES, MEALS, guessRoom, listen, stop, listPlans, getPlan, foodSpots, planCountry, planCity, pushSpot, perPerson,
    get room() { return room; }, get connected() { return !!unsub && !!lastDoc; },
    init(h) { onData = h.onData || onData; onStatus = h.onStatus || onStatus; }
  };
})(window);
