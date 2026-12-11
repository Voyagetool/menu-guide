/* =========================================================
   app.js — 旅遊點餐攻略 V3 主程式
   ========================================================= */
'use strict';

const APP_VERSION = 'V3.7.2';
const STORAGE_KEY = 'mg_state_v3';
const LEGACY_KEY = 'tokyo_dining_planner_v2_state';
const LS = { active: 'mg_active_shop', gKey: 'mg_gemini_key', gModel: 'mg_gemini_model', board: 'mg_board', hideAvoid: 'mg_hide_avoid', country: 'mg_filter_country', city: 'mg_filter_city', cover: 'mg_hide_cover' };
const DEFAULT_IDS = ['hanamaru', 'hanayama', 'bouya', 'tobiccho'];
// 內建 4 店的國別・城市（舊資料沒有這兩個欄位時自動補上）
const DEFAULT_LOC = { hanamaru: ['日本', '東京'], hanayama: ['日本', '東京'], bouya: ['日本', '東京'], tobiccho: ['日本', '江之島'] };
// 國名 → ISO 代碼（flag-icons 國旗圖示）
const COUNTRY_CODES = {
  '日本': 'jp', '韓國': 'kr', '南韓': 'kr', '台灣': 'tw', '臺灣': 'tw', '中國': 'cn', '香港': 'hk', '澳門': 'mo', '泰國': 'th',
  '新加坡': 'sg', '馬來西亞': 'my', '越南': 'vn', '菲律賓': 'ph', '印尼': 'id', '印度': 'in', '美國': 'us', '加拿大': 'ca',
  '英國': 'gb', '法國': 'fr', '德國': 'de', '義大利': 'it', '西班牙': 'es', '葡萄牙': 'pt', '紐西蘭': 'nz', '澳洲': 'au', '澳大利亞': 'au',
  '荷蘭': 'nl', '瑞士': 'ch', '奧地利': 'at', '捷克': 'cz', '土耳其': 'tr', '汶萊': 'ae', '杀亞': 'ae'
};
const NO_LOC = '未分類';
const MI = window.MenuImporter;

// ---------- 狀態 ----------
function freshState() {
  return {
    title: '',
    titles: {},   // 各國家／城市的自訂標題，key 為「國家|城市」
    rate: 0.215, pax: 2, budgetCapTwd: 8000,
    shops: JSON.parse(JSON.stringify(window.DEFAULT_SHOPS || [])),
    carts: {}, schedules: {},
    diet: [], dietAllergy: false,
    updatedAt: 0
  };
}
let state = freshState();
let activeShopId = localStorage.getItem(LS.active) || 'hanamaru';
let activeCat = 'ALL';
let activeTab = 'menu';
let hideAvoid = localStorage.getItem(LS.hideAvoid) === '1';
let filterCountry = localStorage.getItem(LS.country) || '';
let filterCity = localStorage.getItem(LS.city) || '';
let shopKw = '';
let parsedPreview = [];
let pendingMeta = null;      // Gemini／JSON 帶來的 shop/phrases/guides
let pendingFiles = [];       // 可交給 Gemini 的 PDF／圖片
const today = new Date();
let calYear = today.getFullYear(), calMonth = today.getMonth();

// 溝通卡語言：依目前餐廳的國家自動切換（見 assets/i18n.js）
const L = () => I18N.LANGS[I18N.langOf(curShop() && curShop().country)];
function commonPhrases() {
  const lang = L(), pax = shopPax(curShop());
  return lang.phrases.map((p, i) => {
    if (!p) { const [t, ro] = lang.pax(pax); return { jp: t, zh: `我們 ${pax} 位`, ro }; }
    return { jp: p[0], zh: I18N.PHRASE_ZH[i], ro: p[1] };
  });
}

// ---------- 工具 ----------
const $ = id => document.getElementById(id);
const fmt = n => Number(n || 0).toLocaleString();
function esc(s) { return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function escAttr(s) { return String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
function countWord(q) { return L().count(q); }

function toast(msg, actionLabel, action, ms) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span>${esc(msg)}</span>`;
  if (actionLabel) {
    const b = document.createElement('button');
    b.textContent = actionLabel;
    b.onclick = () => { action(); el.remove(); };
    el.appendChild(b);
  }
  $('toastWrap').appendChild(el);
  setTimeout(() => el.remove(), ms || (actionLabel ? 9000 : 2600));
}

// ---------- 語音朗讀（依餐廳國別切換語言） ----------
let voices = [];
function pickVoice() { if ('speechSynthesis' in window) voices = speechSynthesis.getVoices(); }
if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
function speak(text, lang) {
  if (!('speechSynthesis' in window)) { toast('這個瀏覽器不支援語音朗讀'); return; }
  const code = lang || L().tts;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = code; u.rate = 0.9;
  const base = code.slice(0, 2).toLowerCase();
  const v = voices.find(x => x.lang.replace('_', '-').toLowerCase() === code.toLowerCase() && /Google|Microsoft|Kyoko|Yuna|Kanya|Linh/i.test(x.name))
    || voices.find(x => x.lang.replace('_', '-').toLowerCase() === code.toLowerCase())
    || voices.find(x => x.lang.toLowerCase().startsWith(base));
  if (v) u.voice = v;
  else if (voices.length) toast(`這台裝置沒有${L().name}語音，可能無法朗讀`);
  speechSynthesis.speak(u);
}

// ---------- 儲存／載入 ----------
function loadState() {
  try {
    let raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) raw = localStorage.getItem(LEGACY_KEY); // 自動承接 V2 離線版資料
    if (raw) {
      const saved = JSON.parse(raw);
      if (saved && Array.isArray(saved.shops) && saved.shops.length) applyState(saved);
    }
  } catch (e) { console.warn(e); }
  ensureActiveShop();
}

function applyState(s) {
  const base = freshState();
  state = Object.assign(base, s);
  delete state.activeShopId;
  if (!Array.isArray(state.diet)) state.diet = [];
  if (!state.carts) state.carts = {};
  if (!state.schedules) state.schedules = {};
  // 舊版單一標題 → 依地區分開記憶（舊預設「東京美食…」只在篩選東京時顯示）
  if (!state.titles || typeof state.titles !== 'object') state.titles = {};
  if (state.title) {
    const key = state.title === '東京美食・多店點餐攻略' ? '日本|東京' : '|';
    if (!state.titles[key]) state.titles[key] = state.title;
    state.title = '';
  }
  fillShopLocations();
}

// 補齊國別・城市欄位
function fillShopLocations() {
  state.shops.forEach(s => {
    if (!s.country && DEFAULT_LOC[s.id]) { s.country = DEFAULT_LOC[s.id][0]; s.city = s.city || DEFAULT_LOC[s.id][1]; }
    // 舊資料的全域人數／日圓匯率 → 搬到每間餐廳
    if (!s.pax) s.pax = state.pax || 2;
    if (!s.rate && shopCur(s) === 'JPY' && state.rate) s.rate = state.rate;
  });
}
const shopCountry = s => (s.country || '').trim() || NO_LOC;
const shopCity = s => (s.city || '').trim() || NO_LOC;
function flagHtml(country) {
  const code = COUNTRY_CODES[country];
  return code ? `<span class="fi fi-${code}"></span>` : '<i class="fa-solid fa-earth-asia" style="opacity:.6"></i>';
}
function visibleShops() {
  const kw = shopKw.trim().toLowerCase();
  return state.shops.filter(s =>
    (!filterCountry || shopCountry(s) === filterCountry) &&
    (!filterCity || shopCity(s) === filterCity) &&
    (!kw || `${s.name} ${s.fullName || ''} ${s.area || ''} ${s.city || ''} ${s.country || ''}`.toLowerCase().includes(kw)));
}

function ensureActiveShop() {
  fillShopLocations();
  if (!state.shops.find(s => s.id === activeShopId) && state.shops.length) {
    const vis = visibleShops();
    activeShopId = (vis[0] || state.shops[0]).id;
  }
}

function saveLocal() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
  catch (e) { toast('裝置儲存空間不足，請下載備份'); }
}

function saveState() {
  state.updatedAt = Date.now();
  saveLocal();
  Cloud.schedulePush(state);
  maybePushPlanner();
}

// ---------- 計算 ----------
function curShop() { return state.shops.find(s => s.id === activeShopId) || state.shops[0]; }

// 幣別：參考匯率（→ 新台幣），實際以各餐廳自行填寫的為準
const CURRENCIES = {
  JPY: { sym: '¥', name: '日圓', rate: 0.215 }, KRW: { sym: '₩', name: '韓元', rate: 0.024 }, TWD: { sym: 'NT$', name: '新台幣', rate: 1 },
  CNY: { sym: 'CN¥', name: '人民幣', rate: 4.5 }, HKD: { sym: 'HK$', name: '港幣', rate: 4.1 }, MOP: { sym: 'MOP$', name: '澳門幣', rate: 4.0 },
  THB: { sym: '฿', name: '泰銖', rate: 0.95 }, SGD: { sym: 'S$', name: '新加坡幣', rate: 24 }, MYR: { sym: 'RM', name: '令吉', rate: 7.2 },
  VND: { sym: '₫', name: '越南盾', rate: 0.0013 }, PHP: { sym: '₱', name: '披索', rate: 0.57 }, IDR: { sym: 'Rp', name: '印尼盾', rate: 0.002 },
  USD: { sym: 'US$', name: '美元', rate: 32 }, CAD: { sym: 'C$', name: '加幣', rate: 23.5 }, EUR: { sym: '€', name: '歐元', rate: 35 },
  GBP: { sym: '£', name: '英鎊', rate: 41 }, CHF: { sym: 'CHF ', name: '瑞士法郎', rate: 37 }, AUD: { sym: 'A$', name: '澳幣', rate: 21 }, NZD: { sym: 'NZ$', name: '紐幣', rate: 19.5 }
};
const COUNTRY_CURRENCY = {
  '日本': 'JPY', '韓國': 'KRW', '南韓': 'KRW', '台灣': 'TWD', '臺灣': 'TWD', '中國': 'CNY', '香港': 'HKD', '澳門': 'MOP', '泰國': 'THB',
  '新加坡': 'SGD', '馬來西亞': 'MYR', '越南': 'VND', '菲律賓': 'PHP', '印尼': 'IDR', '美國': 'USD', '加拿大': 'CAD',
  '英國': 'GBP', '法國': 'EUR', '德國': 'EUR', '義大利': 'EUR', '西班牙': 'EUR', '葡萄牙': 'EUR', '荷蘭': 'EUR', '奧地利': 'EUR',
  '瑞士': 'CHF', '澳洲': 'AUD', '澳大利亞': 'AUD', '紐西蘭': 'NZD'
};
const shopCur = s => (s && s.currency && CURRENCIES[s.currency]) ? s.currency : (COUNTRY_CURRENCY[(s && s.country) || ''] || 'JPY');
const shopRate = s => Number(s && s.rate) > 0 ? Number(s.rate) : CURRENCIES[shopCur(s)].rate;
const shopPax = s => Math.max(1, parseInt(s && s.pax, 10) || state.pax || 2);
const curSym = s => CURRENCIES[shopCur(s)].sym;
const money = (s, n) => `${curSym(s)}${fmt(n)}`;

function calcShopTotals(shop) {
  const c = state.carts[shop.id] || {};
  let count = 0, ex = 0, inc = 0;
  for (const it of shop.items) {
    const q = c[it.id] || 0;
    if (q > 0) { count += q; ex += (Number(it.ex) || 0) * q; inc += (Number(it.inc) || 0) * q; }
  }
  const twd = Math.round(inc * shopRate(shop)), pax = shopPax(shop);
  return { count, ex, inc, twd, pax, perTwd: Math.round(twd / pax), perLocal: Math.round(inc / pax) };
}

// 全行程：各店幣別不同，一律換算成台幣加總；人均＝各店依自己的人數分攞後相加
function calcGrandTotals() {
  let count = 0, twd = 0, perTwd = 0, shops = 0;
  for (const s of state.shops) { const t = calcShopTotals(s); count += t.count; twd += t.twd; perTwd += t.perTwd; if (t.count) shops++; }
  return { count, twd, perTwd, shops };
}

function itemTags(it) { return Array.isArray(it.tags) && it.tags.length ? it.tags : MI.detectTags(it); }
function avoidHits(it) { return state.diet.length ? itemTags(it).filter(t => state.diet.includes(t)) : []; }
function dietName(key) { const d = MI.DIET_DEFS.find(x => x.key === key); return d ? d.zh : key; }

// ---------- 渲染：頁首與 KPI ----------
// 標題依目前篩選的國家／城市各自記憶，未自訂時自動產生
function regionKey() { return `${filterCountry}|${filterCity}`; }
function autoTitle() {
  if (filterCity) return `${filterCity}美食・點餐攻略`;
  if (filterCountry) return `${filterCountry}美食・點餐攻略`;
  return '旅遊美食・多店點餐攻略';
}
function currentTitle() { return (state.titles && state.titles[regionKey()]) || autoTitle(); }

let editingTitle = false;
function startEditTitle() {
  const el = $('boardTitle');
  if (editingTitle) return;
  editingTitle = true;
  el.contentEditable = 'true';
  el.focus();
  const r = document.createRange(); r.selectNodeContents(el);
  const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
}
function titleKey(e) {
  if (!editingTitle) return;
  if (e.key === 'Enter') { e.preventDefault(); $('boardTitle').blur(); }
  if (e.key === 'Escape') { $('boardTitle').textContent = currentTitle(); $('boardTitle').blur(); }
}
function finishEditTitle() {
  if (!editingTitle) return;
  editingTitle = false;
  const el = $('boardTitle');
  el.contentEditable = 'false';
  saveTitle(el.textContent.replace(/\s+/g, ' ').trim());
}
function saveTitle(text) {
  state.titles = state.titles || {};
  if (text && text !== autoTitle()) state.titles[regionKey()] = text.slice(0, 60);
  else delete state.titles[regionKey()];
  saveState(); renderHeader();
}
function resetTitle() { saveTitle(''); toast('已改回自動標題'); }

function renderHeader() {
  if (!editingTitle) $('boardTitle').textContent = currentTitle();
  $('titleResetBtn').classList.toggle('hidden', !(state.titles && state.titles[regionKey()]));
  const code = COUNTRY_CODES[filterCountry];
  $('pageIcon').innerHTML = code ? `<span class="fi fi-${code}"></span>` : '🍱';
  document.title = '旅遊點餐攻略';
  $('metaDiet').textContent = state.diet.length ? state.diet.map(dietName).join('、') : '未設定';
}

function refreshTotals() {
  const shop = curShop();
  const st = shop ? calcShopTotals(shop) : { count: 0, inc: 0, ex: 0, twd: 0, pax: 1, perLocal: 0, perTwd: 0 };
  $('shopSubJpy').textContent = money(shop, st.inc);
  $('shopSubTwd').textContent = `≈ NT$ ${fmt(st.twd)}｜${st.pax} 人・人均 ${money(shop, st.perLocal)}`;
  $('cartTabLabel').textContent = st.count ? `點餐單 (${st.count})` : '點餐單';
  $('botShopLine').textContent = `${shop ? shop.name : ''}：${money(shop, st.inc)}（≈ NT$ ${fmt(st.twd)}）`;
  $('botGrandLine').textContent = st.count ? `已點 ${st.count} 份・${st.pax} 人・人均 ${money(shop, st.perLocal)}（≈ NT$ ${fmt(st.perTwd)}）` : '尚未點餐';

  // 本店預算（當地幣別，選填）
  const cap = Number(shop && shop.budget) || 0;
  $('shopBudgetBox').classList.toggle('hidden', !cap);
  if (cap) {
    const pct = Math.round(st.inc / cap * 100);
    const bar = $('shopBudgetBar');
    bar.style.width = `${Math.min(100, pct)}%`;
    bar.style.background = st.inc > cap ? '#e03e3e' : pct >= 85 ? '#d9730d' : '#22c55e';
    $('shopBudgetStatus').textContent = st.inc <= cap
      ? `預算 ${money(shop, cap)}・已用 ${pct}%・剩餘 ${money(shop, cap - st.inc)}`
      : `⚠️ 超出預算 ${money(shop, st.inc - cap)}`;
  }
  renderShopParams();
  renderShopTabs();
  renderShopDir();
}

// ---------- 本店人數與匯率（每間餐廳各自設定） ----------
function renderShopParams() {
  const s = curShop(); if (!s) return;
  $('shopPaxLabel').textContent = shopPax(s);
  const cur = shopCur(s);
  const sel = $('shopCurSel');
  if (!sel.options.length) sel.innerHTML = Object.entries(CURRENCIES).map(([k, v]) => `<option value="${k}">${v.sym.trim()} ${v.name}</option>`).join('');
  sel.value = cur;
  $('shopCurSym').textContent = `1 ${CURRENCIES[cur].sym.trim()} =`;
  if (document.activeElement !== $('shopRateInput')) $('shopRateInput').value = shopRate(s);
  $('shopBudgetSym').textContent = CURRENCIES[cur].sym.trim();
  if (document.activeElement !== $('shopBudgetInput')) $('shopBudgetInput').value = Number(s.budget) || '';
}
function setShopBudget(v) {
  const s = curShop();
  const n = parseInt(String(v).replace(/[^0-9]/g, ''), 10);
  s.budget = isNaN(n) ? 0 : n;
  saveState(); refreshTotals(); renderSummaryTab();
}
function stepShopPax(d) {
  const s = curShop();
  s.pax = Math.max(1, Math.min(50, shopPax(s) + d));
  saveState(); refreshTotals(); renderPhrases(); renderSummaryTab();
}
function setShopCurrency(code) {
  const s = curShop(); if (!CURRENCIES[code]) return;
  s.currency = code; s.rate = CURRENCIES[code].rate;
  saveState(); refreshAllUI();
  toast(`已套用${CURRENCIES[code].name}參考匯率 ${CURRENCIES[code].rate}，可自行修改`);
}
function setShopRate(v) {
  const r = parseFloat(v); const s = curShop();
  if (!(r > 0)) return;
  s.rate = r; saveState(); refreshTotals(); renderMenuItems(); renderSummaryTab();
}

function renderLocFilter() {
  // 篩選值已不存在時自動重設
  const countries = [...new Set(state.shops.map(shopCountry))];
  if (filterCountry && !countries.includes(filterCountry)) filterCountry = '';
  const inCountry = state.shops.filter(s => !filterCountry || shopCountry(s) === filterCountry);
  const cities = [...new Set(inCountry.map(shopCity))];
  if (filterCity && !cities.includes(filterCity)) filterCity = '';

  const countryChips = [`<button class="chip ${!filterCountry ? 'active' : ''}" onclick="setCountry('')">全部 <span class="n">${state.shops.length}</span></button>`]
    .concat(countries.map(c => `<button class="chip ${filterCountry === c ? 'active' : ''}" onclick="setCountry('${escAttr(c)}')">${flagHtml(c)} ${esc(c)} <span class="n">${state.shops.filter(s => shopCountry(s) === c).length}</span></button>`));
  const cityChips = [`<button class="chip ${!filterCity ? 'active' : ''}" onclick="setCity('')">全部 <span class="n">${inCountry.length}</span></button>`]
    .concat(cities.map(c => `<button class="chip ${filterCity === c ? 'active' : ''}" onclick="setCity('${escAttr(c)}')"><i class="fa-solid fa-location-dot" style="opacity:.55"></i> ${esc(c)} <span class="n">${inCountry.filter(s => shopCity(s) === c).length}</span></button>`));
  const searchFocused = document.activeElement && document.activeElement.id === 'shopSearch';
  $('locFilter').innerHTML = `
    <div class="loc-row"><span class="loc-label">國家</span>${countryChips.join('')}
      <input class="n-input shop-search" id="shopSearch" type="search" placeholder="🔍 找餐廳" value="${escAttr(shopKw)}" oninput="setShopKw(this.value)"></div>
    ${cities.length > 1 || filterCountry ? `<div class="loc-row"><span class="loc-label">城市</span>${cityChips.join('')}</div>` : ''}`;
  if (searchFocused) { const el = $('shopSearch'); el.focus(); el.setSelectionRange(el.value.length, el.value.length); }

  // 國別與城市候選清單（匯入與編輯餐廳時可點選）
  const allCountries = [...new Set(state.shops.map(s => s.country).filter(Boolean).concat(Object.keys(COUNTRY_CODES)))];
  $('countryDatalist').innerHTML = allCountries.map(c => `<option value="${escAttr(c)}">`).join('');
  $('cityDatalist').innerHTML = [...new Set(state.shops.map(s => s.city).filter(Boolean))].map(c => `<option value="${escAttr(c)}">`).join('');
}

function applyLocFilter() {
  localStorage.setItem(LS.country, filterCountry);
  localStorage.setItem(LS.city, filterCity);
  const vis = visibleShops();
  if (vis.length && !vis.some(s => s.id === activeShopId)) { selectShop(vis[0].id); return; }
  renderHeader(); renderLocFilter(); renderShopTabs();
}
function setCountry(c) { filterCountry = c; filterCity = ''; applyLocFilter(); }
function setCity(c) { filterCity = c; applyLocFilter(); }
function setShopKw(v) { shopKw = v; applyLocFilter(); }

// ---------- 左側餐廳目錄：國家 → 城市 → 餐廳 ----------
const dirCollapsed = new Set(JSON.parse(localStorage.getItem('mg_dir_collapsed') || '[]'));
function renderShopDir() {
  const box = $('dirList'); if (!box) return;
  const kw = ($('dirSearch').value || '').trim().toLowerCase();
  const list = state.shops.filter(s => !kw || `${s.name} ${s.fullName || ''} ${s.city || ''} ${s.country || ''} ${s.area || ''}`.toLowerCase().includes(kw));
  $('dirCount').textContent = `${state.shops.length} 間`;
  const dups = state.shops.some(isPlannerShop) ? findDuplicatePairs().length : 0;
  $('dupBtn').classList.toggle('hidden', !dups);
  $('dupCount').textContent = dups ? `(${dups})` : '';
  if (!list.length) { box.innerHTML = `<div class="dir-empty">找不到符合的餐廳</div>`; return; }
  const countries = [...new Set(list.map(shopCountry))];
  box.innerHTML = countries.map(c => {
    const inC = list.filter(s => shopCountry(s) === c);
    const collapsed = !kw && dirCollapsed.has(c);
    const cities = [...new Set(inC.map(shopCity))];
    return `<button class="dir-country ${collapsed ? 'collapsed' : ''}" onclick="toggleDirCountry('${escAttr(c)}')">
        <i class="fa-solid fa-chevron-down chev"></i>${flagHtml(c)} ${esc(c)}<span class="n">${inC.length}</span></button>
      ${collapsed ? '' : cities.map(city => {
        const inCity = inC.filter(s => shopCity(s) === city);
        return `<div class="dir-city"><i class="fa-solid fa-location-dot" style="opacity:.5"></i> ${esc(city)} <span class="n">${inCity.length}</span></div>`
          + inCity.map(s => {
            const t = calcShopTotals(s);
            return `<button class="dir-shop ${s.id === activeShopId ? 'active' : ''}" onclick="pickDirShop('${escAttr(s.id)}')" title="${escAttr(s.fullName || s.name)}">
              <span class="nm">${esc(s.name)}</span>${t.count ? `<span class="badge mono">${t.count}・${money(s, t.inc)}</span>` : ''}</button>`;
          }).join('');
      }).join('')}`;
  }).join('');
}
function toggleDirCountry(c) {
  dirCollapsed.has(c) ? dirCollapsed.delete(c) : dirCollapsed.add(c);
  localStorage.setItem('mg_dir_collapsed', JSON.stringify([...dirCollapsed]));
  renderShopDir();
}
function pickDirShop(id) {
  selectShop(id);
  if (window.matchMedia('(max-width: 1279px)').matches) toggleDir(false);
  $('shopSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function toggleDir(open) {
  $('shopDir').classList.toggle('open', open);
  $('dirMask').classList.toggle('hidden', !open);
  if (open) renderShopDir();
}

function renderShopTabs() {
  const vis = visibleShops();
  $('shopTabs').innerHTML = (vis.length ? '' : `<span class="hint" style="padding:8px 4px;">沒有符合的餐廳</span>`) + vis.map(s => {
    const t = calcShopTotals(s);
    return `<button class="shop-tab ${s.id === activeShopId ? 'active' : ''}" onclick="selectShop('${escAttr(s.id)}')">${esc(s.name)}${t.count ? `<span class="badge mono">${t.count}・${money(s, t.inc)}</span>` : ''}</button>`;
  }).join('');
}

function selectShop(id) {
  activeShopId = id; localStorage.setItem(LS.active, id);
  // 從總覽點選到篩選範圍外的餐廳時，篩選自動切過去
  const s = state.shops.find(x => x.id === id);
  if (s && !visibleShops().some(x => x.id === id)) {
    filterCountry = shopCountry(s); filterCity = ''; shopKw = '';
    localStorage.setItem(LS.country, filterCountry); localStorage.setItem(LS.city, '');
  }
  activeCat = 'ALL'; $('searchKw').value = '';
  toggleCalendar(false);
  refreshAllUI();
  const tab = document.querySelector('.shop-tab.active');
  if (tab) tab.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
}

// ---------- 餐廳資訊與造訪時間 ----------
function renderBanner() {
  const shop = curShop(); if (!shop) return;
  $('curShopTitle').textContent = shop.fullName || shop.name;
  $('curShopLoc').innerHTML = `${flagHtml(shopCountry(shop))} ${esc(shopCountry(shop))}・${esc(shopCity(shop))}`;
  $('curShopArea').textContent = shop.area || '未設定地點';
  $('curShopHours').textContent = shop.hours || '未設定營業時間';
  $('curShopTax').textContent = `${shop.taxNote || '價格以含稅計算'}（共 ${shop.items.length} 道）`;
  const cuisineLabel = shop.cuisine ? (PlannerLink.CUISINES[shop.cuisine] || shop.cuisine) : '';
  const mealLabel = shop.mealType ? PlannerLink.MEALS[shop.mealType] : '';
  $('curShopCuisineRow').classList.toggle('hidden', !cuisineLabel && !mealLabel);
  $('curShopCuisine').textContent = [cuisineLabel, mealLabel].filter(Boolean).join('・');
  const linked = !!(shop.link && state.plannerLink && state.plannerLink.planId === shop.link.planId);
  $('curShopLinkRow').classList.toggle('hidden', !linked);
  if (linked) {
    const plan = PlannerLink.getPlan(shop.link.planId);
    $('curShopLink').textContent = `已連結旅遊規劃${plan ? `「${plan.title}」` : ''}${shop.link.pushedAt ? `・上次回寫 ${new Date(shop.link.pushedAt).toLocaleTimeString('zh-TW', { hour12: false, hour: '2-digit', minute: '2-digit' })}` : ''}`;
  }
  const sc = state.schedules[shop.id] || {};
  $('dateBtn').innerHTML = `<i class="fa-regular fa-calendar-days"></i> ${sc.date ? sc.date.replace(/-/g, '/') + '（' + '日一二三四五六'[new Date(sc.date + 'T00:00').getDay()] + '）' : '點選日期'}`;
  $('hourSel').value = sc.hour || '';
  $('minSel').value = sc.min || '';
}

function initTimeSelectors() {
  $('hourSel').innerHTML = '<option value="">--</option>' + Array.from({ length: 24 }, (_, i) => { const v = String(i).padStart(2, '0'); return `<option value="${v}">${v}</option>`; }).join('');
  $('minSel').innerHTML = '<option value="">--</option>' + Array.from({ length: 12 }, (_, i) => { const v = String(i * 5).padStart(2, '0'); return `<option value="${v}">${v}</option>`; }).join('');
}

function toggleCalendar(force) {
  const pop = $('calPopup');
  const show = typeof force === 'boolean' ? force : pop.classList.contains('hidden');
  if (show) {
    const sc = state.schedules[activeShopId] || {};
    if (sc.date) { const d = new Date(sc.date + 'T00:00'); calYear = d.getFullYear(); calMonth = d.getMonth(); }
    renderCalendarGrid();
  }
  pop.classList.toggle('hidden', !show);
}
function shiftCalMonth(d) {
  calMonth += d;
  if (calMonth < 0) { calMonth = 11; calYear--; }
  if (calMonth > 11) { calMonth = 0; calYear++; }
  renderCalendarGrid();
}
function renderCalendarGrid() {
  $('calTitle').textContent = `${calYear} 年 ${calMonth + 1} 月`;
  const first = new Date(calYear, calMonth, 1).getDay();
  const days = new Date(calYear, calMonth + 1, 0).getDate();
  const sel = (state.schedules[activeShopId] || {}).date;
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  let html = '日一二三四五六'.split('').map((d, i) => `<span class="dow ${i === 0 ? 'sun' : ''}">${d}</span>`).join('');
  for (let i = 0; i < first; i++) html += '<span></span>';
  for (let d = 1; d <= days; d++) {
    const ds = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    html += `<button class="cal-day mono ${ds === sel ? 'sel' : ''} ${ds === todayStr ? 'today' : ''}" onclick="pickDate('${ds}')">${d}</button>`;
  }
  $('calGrid').innerHTML = html;
}
function pickDate(ds) {
  const sc = state.schedules[activeShopId] || {};
  sc.date = ds; state.schedules[activeShopId] = sc;
  saveState(); toggleCalendar(false); renderBanner(); renderSummaryTab();
}
function clearShopDate() {
  if (state.schedules[activeShopId]) state.schedules[activeShopId].date = '';
  saveState(); toggleCalendar(false); renderBanner(); renderSummaryTab();
}
function saveVisitTime() {
  const sc = state.schedules[activeShopId] || {};
  sc.hour = $('hourSel').value; sc.min = $('minSel').value;
  if (sc.hour && !sc.min) { sc.min = '00'; $('minSel').value = '00'; }
  state.schedules[activeShopId] = sc;
  saveState(); renderSummaryTab();
}

// ---------- 菜單 ----------
function renderChips() {
  const shop = curShop(); if (!shop) return;
  const cats = [...new Set(shop.items.map(i => i.cat))];
  const cart = state.carts[shop.id] || {};
  const pickedN = shop.items.filter(i => cart[i.id] > 0).length;
  const chips = [
    { key: 'ALL', label: `全部 ${shop.items.length}` },
    { key: 'MUST', label: '🏆 必點＆人氣' },
    ...(pickedN ? [{ key: 'PICKED', label: `🛒 已點 ${pickedN}` }] : []),
    ...cats.map(c => ({ key: c, label: `${c} ${shop.items.filter(i => i.cat === c).length}` }))
  ];
  $('catChips').innerHTML = chips.map(c => `<button class="chip ${c.key === activeCat ? 'active' : ''}" onclick="setCat('${escAttr(c.key)}')">${esc(c.label)}</button>`).join('');

  const fl = $('filterLine');
  if (state.diet.length) {
    const n = shop.items.filter(i => avoidHits(i).length).length;
    fl.innerHTML = `<i class="fa-solid fa-ban" style="color:var(--hl-red-text)"></i> 忌口：${esc(state.diet.map(dietName).join('、'))}，本店約 ${n} 道可能含有
      <button class="chip warn ${hideAvoid ? 'active' : ''}" onclick="toggleHideAvoid()">${hideAvoid ? '已隱藏' : '隱藏這些品項'}</button>
      <span class="muted">（依菜名自動判斷，僅供參考，請再向店員確認）</span>`;
  } else {
    fl.innerHTML = `<i class="fa-solid fa-circle-info"></i> 有不吃或過敏的食物？到「溝通卡」設定忌口，菜單會自動標示。`;
  }
}
function setCat(c) { activeCat = c; renderChips(); renderMenuItems(); }
function toggleHideAvoid() { hideAvoid = !hideAvoid; localStorage.setItem(LS.hideAvoid, hideAvoid ? '1' : '0'); renderChips(); renderMenuItems(); }

function modItemQty(itemId, delta) {
  const sid = activeShopId;
  if (!state.carts[sid]) state.carts[sid] = {};
  const next = (state.carts[sid][itemId] || 0) + delta;
  if (next <= 0) delete state.carts[sid][itemId]; else state.carts[sid][itemId] = next;
  saveState();
  refreshTotals();
  // 僅更新該張卡片，避免整頁重繪造成跳動
  const card = document.querySelector(`.item-card[data-id="${CSS.escape(itemId)}"]`);
  if (card && activeTab === 'menu' && activeCat !== 'PICKED') {
    const q = state.carts[sid][itemId] || 0;
    card.classList.toggle('picked', q > 0);
    card.querySelector('.qty span').textContent = q;
  } else renderMenuItems();
  renderChipsLight();
  if (activeTab === 'summary') renderSummaryTab();
}
function renderChipsLight() {
  // 已點數量變動時只更新 chips
  const prev = activeCat; renderChips(); activeCat = prev;
}

function matchKw(it, kw) {
  return `${it.jp} ${it.zh} ${it.ro || ''} ${it.note || ''} ${it.sub || ''} ${it.cat || ''}`.toLowerCase().includes(kw);
}

function renderMenuItems() {
  const shop = curShop(); if (!shop) return;
  const kw = $('searchKw').value.trim().toLowerCase();
  const cart = state.carts[shop.id] || {};
  const list = shop.items.filter(it => {
    if (activeCat === 'MUST' && !/殿堂|超人氣|老饕|特色/.test(it.rec || '')) return false;
    if (activeCat === 'PICKED' && !(cart[it.id] > 0)) return false;
    if (!['ALL', 'MUST', 'PICKED'].includes(activeCat) && it.cat !== activeCat) return false;
    if (kw && !matchKw(it, kw)) return false;
    if (hideAvoid && avoidHits(it).length && !(cart[it.id] > 0)) return false;
    return true;
  });
  const box = $('itemsList');
  if (!list.length) { box.innerHTML = `<div class="empty"><i class="fa-regular fa-face-meh"></i> 找不到符合條件的品項</div>`; return; }

  const groups = [];
  list.forEach(it => {
    let g = groups.find(x => x.cat === it.cat);
    if (!g) { g = { cat: it.cat, items: [] }; groups.push(g); }
    g.items.push(it);
  });
  const showGroupTitle = groups.length > 1;
  box.innerHTML = groups.map(g => `
    ${showGroupTitle ? `<div class="cat-group-title">${esc(g.cat)} <span class="count">${g.items.length}</span></div>` : ''}
    <div class="item-list">${g.items.map(it => itemCardHtml(it, cart[it.id] || 0)).join('')}</div>`).join('');
}

function itemCardHtml(it, q) {
  const shop = curShop();
  const twd = Math.round((Number(it.inc) || 0) * shopRate(shop));
  const hits = avoidHits(it);
  const rec = it.rec && it.rec !== '一般定番' ? `<span class="tag ${/超人氣/.test(it.rec) ? 'hot' : 'rec'}">${esc(it.rec)}</span>` : '';
  const sub = it.sub && it.sub !== it.cat ? `<span class="tag">${esc(it.sub)}</span>` : '';
  const warn = hits.length ? `<span class="tag danger">⚠ 可能含${esc(hits.map(dietName).join('、'))}</span>` : '';
  const id = escAttr(it.id);
  return `
  <div class="item-card ${q > 0 ? 'picked' : ''} ${hits.length ? 'avoid' : ''}" data-id="${id}">
    <div class="item-main">
      <div class="item-tags">${rec}${sub}${warn}</div>
      <div class="item-jp jp">${esc(it.jp)}</div>
      ${it.ro ? `<div class="item-ro">${esc(it.ro)}</div>` : ''}
      ${it.zh && it.zh !== it.jp ? `<div class="item-zh">${esc(it.zh)}</div>` : ''}
      ${it.note ? `<div class="item-note">${esc(it.note)}</div>` : ''}
      <div class="mini-actions" style="margin-top:4px;">
        <button onclick="speak('${escAttr(it.jp)}')" title="用當地語言唸出菜名"><i class="fa-solid fa-volume-high"></i></button>
        <button onclick="showSingleItem('${id}')" title="放大給店員看"><i class="fa-solid fa-expand"></i> 給店員看</button>
        <button onclick="openItemModal('${id}')" title="編輯"><i class="fa-solid fa-pen"></i></button>
      </div>
    </div>
    <div class="item-side">
      <div><div class="price-jpy mono">${money(shop, it.inc)}</div><div class="price-sub mono">≈ NT$${fmt(twd)}${it.ex && it.ex !== it.inc ? `｜未稅${money(shop, it.ex)}` : ''}</div></div>
      <div class="qty">
        <button onclick="modItemQty('${id}', -1)" aria-label="減少">−</button>
        <span class="mono">${q}</span>
        <button class="plus" onclick="modItemQty('${id}', 1)" aria-label="增加">＋</button>
      </div>
    </div>
  </div>`;
}

// ---------- 攻略 ----------
function renderGuides() {
  const shop = curShop(); if (!shop) return;
  const g = shop.guides || [];
  $('guideList').innerHTML = g.length
    ? g.map((t, i) => `<div class="guide-item"><span>💡</span><span>${esc(t)}</span><button class="icon-btn del" onclick="delGuide(${i})" title="刪除"><i class="fa-solid fa-xmark"></i></button></div>`).join('')
    : `<div class="empty">還沒有攻略筆記，可以按右上角「新增筆記」記下排隊、訂位或必點心得。</div>`;
}
function addGuideNote() {
  const t = prompt('新增本店的排隊或點餐筆記：');
  if (!t || !t.trim()) return;
  const shop = curShop(); (shop.guides = shop.guides || []).push(t.trim());
  saveState(); renderGuides();
}
function delGuide(i) {
  const shop = curShop(); if (!confirm('刪除這則筆記？')) return;
  shop.guides.splice(i, 1); saveState(); renderGuides();
}

// ---------- 溝通卡 ----------
function phraseCardHtml(p, src, idx) {
  return `<div class="phrase-card" onclick="showPhrase('${src}', ${idx})">
    <div class="p-acts">
      <button class="icon-btn" onclick="event.stopPropagation(); speak('${escAttr(p.jp)}')" title="唸出來"><i class="fa-solid fa-volume-high"></i></button>
      ${src === 'shop' ? `<button class="icon-btn" onclick="event.stopPropagation(); delPhrase(${idx})" title="刪除"><i class="fa-solid fa-xmark"></i></button>` : ''}
    </div>
    <div class="p-jp jp" style="padding-right:64px;">${esc(p.jp)}</div>
    ${p.zh && p.zh !== p.jp ? `<div class="p-zh">${esc(p.zh)}</div>` : ''}
    ${p.ro ? `<div class="p-ro">${esc(p.ro)}</div>` : ''}
  </div>`;
}
function renderPhrases() {
  const shop = curShop(); if (!shop) return;
  const lang = L();
  $('phraseLangNote').innerHTML = `${flagHtml(shopCountry(shop))} 目前餐廳在<b>${esc(shopCountry(shop))}</b>，溝通卡使用<b>${lang.name}</b>。點一下卡片會放大全螢幕給店員看，按 <i class="fa-solid fa-volume-high"></i> 會用${lang.name}唸出來。`;
  $('commonPhraseTitle').textContent = `🗣️ 通用點餐句子（${lang.name}）`;
  const sp = shop.phrases || [];
  $('shopPhraseList').innerHTML = sp.length ? sp.map((p, i) => phraseCardHtml(p, 'shop', i)).join('') : `<div class="empty" style="grid-column:1/-1; padding:14px;">本店還沒有專屬句子</div>`;
  $('commonPhraseList').innerHTML = commonPhrases().map((p, i) => phraseCardHtml(p, 'common', i)).join('');
  $('dietGrid').innerHTML = MI.DIET_DEFS.map(d => `<label class="diet-opt ${state.diet.includes(d.key) ? 'on' : ''}"><input type="checkbox" ${state.diet.includes(d.key) ? 'checked' : ''} onchange="toggleDiet('${d.key}')">${esc(d.zh)}</label>`).join('')
    + `<label class="diet-opt ${state.dietAllergy ? 'on' : ''}" style="border-style:dashed;"><input type="checkbox" ${state.dietAllergy ? 'checked' : ''} onchange="toggleAllergy()">⚕️ 屬於過敏（較嚴重）</label>`;
  const card = buildDietCard();
  $('dietPreview').classList.toggle('hidden', !card);
  if (card) { $('dietJp').textContent = card.jp; $('dietZh').textContent = `${card.zh}（點一下放大給店員看）`; }
}
function addPhrase() {
  const jp = prompt(`${L().name}句子（例：${L().phrases[1][0]}）：`); if (!jp || !jp.trim()) return;
  const zh = prompt('中文意思：') || '';
  const shop = curShop(); (shop.phrases = shop.phrases || []).push({ jp: jp.trim(), zh: zh.trim(), ro: '' });
  saveState(); renderPhrases();
}
function delPhrase(i) {
  const shop = curShop(); if (!confirm('刪除這個句子？')) return;
  shop.phrases.splice(i, 1); saveState(); renderPhrases();
}
function toggleDiet(key) {
  state.diet = state.diet.includes(key) ? state.diet.filter(k => k !== key) : [...state.diet, key];
  saveState(); renderPhrases(); renderHeader(); renderChips(); renderMenuItems();
}
function toggleAllergy() { state.dietAllergy = !state.dietAllergy; saveState(); renderPhrases(); }

function buildDietCard() {
  if (!state.diet.length) return null;
  const lang = L();
  const keys = state.diet.filter(k => k !== 'wasabi');
  const foods = keys.map(k => lang.foods[k] || k);
  const foodsZh = keys.map(dietName);
  let jp = '', zh = '';
  if (foods.length) {
    jp += lang.diet(foods.join(lang.sep), state.dietAllergy);
    zh += state.dietAllergy ? `我對「${foodsZh.join('、')}」過敏，請告訴我哪些料理有含。` : `我不吃「${foodsZh.join('、')}」，請問這道菜有含嗎？`;
  }
  if (state.diet.includes('wasabi')) { jp += (jp ? '\n' : '') + lang.noWasabi; zh += (zh ? ' ' : '') + '請不要加山葵。'; }
  return { jp, zh };
}

// ---------- 點餐單與總覽 ----------
function renderSummaryTab() {
  const shop = curShop(); if (!shop) return;
  $('cartShopHeader').innerHTML = `<i class="fa-solid fa-cart-shopping"></i> ${esc(shop.name)}・點餐單`;
  const cart = state.carts[shop.id] || {};
  const picked = shop.items.filter(i => cart[i.id] > 0);
  $('shopCartList').innerHTML = !picked.length
    ? `<div class="empty">本店還沒點餐，到「菜單點選」按 ＋ 加入</div>`
    : picked.map(it => {
      const q = cart[it.id], sub = it.inc * q, id = escAttr(it.id);
      return `<div class="cart-row">
        <div style="min-width:0;"><div class="item-jp jp">${esc(it.jp)}</div><div class="item-note">${esc(it.zh)}・單價 ${money(shop, it.inc)}</div></div>
        <div class="item-side">
          <div class="price-jpy mono">${money(shop, sub)}</div><div class="price-sub mono">NT$ ${fmt(Math.round(sub * shopRate(shop)))}</div>
          <div class="qty"><button onclick="modItemQty('${id}', -1)">−</button><span class="mono">${q}</span><button class="plus" onclick="modItemQty('${id}', 1)">＋</button></div>
        </div></div>`;
    }).join('');

  // 結帳對帳明細：未稅、稅金、含稅合計、每人分攞
  const t = calcShopTotals(shop);
  if (!t.count) { $('billBox').innerHTML = ''; return; }
  const exSum = t.ex || Math.round(t.inc / 1.1);
  const tax = t.inc - exSum;
  const cap = Number(shop.budget) || 0;
  const nt = n => `≈ NT$ ${fmt(Math.round(n * shopRate(shop)))}`;
  $('billBox').innerHTML = `<div class="bill-box">
    <div class="bill-row"><span>品項</span><span class="mono">${picked.length} 道・共 ${t.count} 份</span></div>
    ${tax > 0 ? `<div class="bill-row"><span>未稅小計</span><span class="mono">${money(shop, exSum)}</span></div>
    <div class="bill-row"><span>稅金</span><span class="mono">${money(shop, tax)}</span></div>` : ''}
    <div class="bill-row total"><span>含稅合計</span><span class="mono">${money(shop, t.inc)} <span class="muted">${nt(t.inc)}</span></span></div>
    <div class="bill-row"><span>每人分攞（${t.pax} 人）</span><span class="mono">${money(shop, t.perLocal)} <span class="muted">${nt(t.perLocal)}</span></span></div>
    ${cap ? `<div class="bill-row"><span>本店預算</span><span class="mono">${money(shop, cap)}・${t.inc <= cap ? `剩餘 ${money(shop, cap - t.inc)}` : `⚠️ 超出 ${money(shop, t.inc - cap)}`}</span></div>` : ''}
    <div class="bill-note">💡 結帳時可用這份明細對帳；實際金額以店家為準，可能另收服務費、席費（如日本的お通し）或依實際匯率而略有差異。</div>
  </div>${plannerBillHtml(shop, t)}`;
}

// 點餐單下方：與旅遊規劃的餐費同步狀態
function plannerBillHtml(shop, t) {
  const pl = state.plannerLink;
  if (!pl || !pl.planId) return `<div class="tp-bill hint"><i class="fa-solid fa-link"></i> 連結旅遊規劃後，這份點餐單會自動成為旅遊規劃的「預計點餐」與餐費。<a href="#" onclick="openPlannerModal();return false;">立即連結</a></div>`;
  if (!shop.link || shop.link.planId !== pl.planId) return `<div class="tp-bill hint"><i class="fa-solid fa-link-slash"></i> 這間店還沒有對應到旅遊規劃的餐廳（可先在旅遊規劃新增同名餐廳，會自動配對）。</div>`;
  const spot = PlannerLink.foodSpots(pl.planId).find(s => s.id === shop.link.spotId);
  const plan = PlannerLink.getPlan(pl.planId);
  const synced = menuSig(cartMenu(shop)) === shop.link.sig;
  const tpPP = spot && spot.ticketCost !== '' && spot.ticketCost !== undefined ? Number(spot.ticketCost) : null;
  const tpPax = plan ? Math.max(1, parseInt(plan.memberCount, 10) || 1) : null;
  const when = shop.link.pushedAt ? new Date(shop.link.pushedAt).toLocaleString('zh-TW', { hour12: false, month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  return `<div class="tp-bill ${synced ? 'ok' : 'pending'}">
    <div class="tp-bill-head"><i class="fa-solid ${synced ? 'fa-circle-check' : 'fa-rotate'}"></i>
      <b>${synced ? '已同步到旅遊規劃' : '點餐尚未同步到旅遊規劃'}</b>${when ? `<span class="hint">「${esc(plan ? plan.title : '')}」・${when}</span>` : ''}</div>
    <div class="tp-bill-rows">
      <span>旅遊規劃預計點餐：<b class="mono">${spot && spot.menu ? spot.menu.reduce((n, m) => n + (parseInt(m.qty, 10) || 1), 0) : 0} 份</b></span>
      <span>旅遊規劃人均餐費：<b class="mono">${tpPP !== null ? money(shop, tpPP) : '—'}</b>${tpPax ? `（依 ${tpPax} 人計算）` : ''}</span>
    </div>
    ${tpPax && tpPax !== t.pax ? `<div class="hint" style="color:var(--hl-orange-text)">⚠️ 本店用餐人數（${t.pax} 人）與旅遊規劃同行人數（${tpPax} 人）不同，旅遊規劃的人均會依 ${tpPax} 人計算。</div>` : ''}
    <button class="n-btn ${synced ? '' : 'n-btn-primary'} n-btn-sm" onclick="pushCurrentShop()"><i class="fa-solid fa-cloud-arrow-up"></i> ${synced ? '重新同步到旅遊規劃' : '確認點餐並同步到旅遊規劃'}</button>
  </div>`;
}
function clearShopCart() {
  if (!confirm('清空本店已點的餐點？')) return;
  delete state.carts[activeShopId]; saveState(); refreshAllUI();
}

// ---------- 出示給店員（全螢幕） ----------
function openShow(html, speakText) {
  $('showBody').innerHTML = html;
  $('showSpeakBtn').onclick = () => speak(speakText);
  $('showMask').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then(l => { window.__wl = l; }).catch(() => {}); } catch (e) { }
}
function closeShow() {
  $('showMask').classList.add('hidden');
  document.body.style.overflow = '';
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  if (window.__wl) { window.__wl.release().catch(() => {}); window.__wl = null; }
}
function showOrderToStaff() {
  const shop = curShop(); const cart = state.carts[shop.id] || {};
  const picked = shop.items.filter(i => cart[i.id] > 0);
  if (!picked.length) { toast('本店還沒點餐喔'); switchSubTab('menu'); return; }
  const total = picked.reduce((s, it) => s + it.inc * cart[it.id], 0);
  const diet = buildDietCard();
  const lang = L();
  const html = `
    <div class="show-greet jp">${esc(lang.greet)}</div>
    <div class="show-greet-zh">不好意思，我要點以下餐點（${lang.name}）</div>
    <div class="show-list">${picked.map(it => `
      <div class="show-item">
        <div style="min-width:0;"><div class="s-jp jp">${esc(it.jp)}</div><div class="s-zh">${esc(it.zh)}</div></div>
        <div class="s-qty"><b class="mono">×${cart[it.id]}</b><span class="jp">${countWord(cart[it.id])}</span></div>
      </div>`).join('')}</div>
    ${diet ? `<div class="show-diet jp">${esc(diet.jp).replace(/\n/g, '<br>')}</div>` : ''}
    <div class="show-total mono">${esc(lang.total(picked.reduce((s, it) => s + cart[it.id], 0), money(shop, total), shopCur(shop) === 'JPY'))}</div>`;
  const text = lang.orderLine(picked.map(it => [it.jp, cart[it.id]])) + (diet ? ' ' + diet.jp : '');
  openShow(html, text);
}
function speakOrder() {
  const shop = curShop(); const cart = state.carts[shop.id] || {};
  const picked = shop.items.filter(i => cart[i.id] > 0);
  if (!picked.length) { toast('本店還沒點餐喔'); return; }
  speak(L().orderLine(picked.map(it => [it.jp, cart[it.id]])));
}
function showSingleItem(id) {
  const it = curShop().items.find(x => x.id === id); if (!it) return;
  const q = (state.carts[activeShopId] || {})[id] || 1;
  openShow(`
    <div class="show-greet-zh" style="text-align:center;">請給我這個</div>
    <div class="show-single jp">${esc(it.jp)}</div>
    <div class="show-single-zh">${esc(it.zh)}</div>
    ${it.ro ? `<div class="show-single-ro">${esc(it.ro)}</div>` : ''}
    <div class="show-greet jp" style="text-align:center; margin-top:26px;">${esc(L().thisPlease(q))}</div>
    <div class="show-total mono" style="text-align:center;">${money(curShop(), it.inc)}</div>`, `${it.jp}。${L().thisPlease(q)}`);
}
function showPhrase(src, idx) {
  const p = src === 'shop' ? (curShop().phrases || [])[idx] : commonPhrases()[idx];
  if (!p) return;
  openShow(`<div class="show-single jp">${esc(p.jp)}</div>${p.zh && p.zh !== p.jp ? `<div class="show-single-zh">${esc(p.zh)}</div>` : ''}${p.ro ? `<div class="show-single-ro">${esc(p.ro)}</div>` : ''}`, p.jp);
}
function showDietCard() {
  const c = buildDietCard(); if (!c) return;
  openShow(`<div class="show-diet jp" style="margin-top:14vh; font-size:1.5rem;">${esc(c.jp).replace(/\n/g, '<br>')}</div><div class="show-single-zh">${esc(c.zh)}</div>`, c.jp);
}

// ---------- 子分頁 ----------
function switchSubTab(name) {
  activeTab = name;
  ['menu', 'guide', 'phrase', 'summary'].forEach(t => $('view-' + t).classList.toggle('hidden', t !== name));
  document.querySelectorAll('.seg-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  if (name === 'summary') renderSummaryTab();
  if (name === 'phrase') renderPhrases();
  if (name === 'menu') renderMenuItems();
  if (window.scrollY > 300) $('shopSection').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function refreshAllUI() {
  ensureActiveShop();
  renderHeader();
  renderLocFilter();
  renderBanner();
  renderChips();
  renderMenuItems();
  renderGuides();
  renderPhrases();
  renderSummaryTab();
  refreshTotals();
}

// ---------- 彈窗共用 ----------
function openModal(id) { $(id).classList.remove('hidden'); }
function closeModal(id) { $(id).classList.add('hidden'); }
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (!$('showMask').classList.contains('hidden')) { closeShow(); return; }
  document.querySelectorAll('.modal-mask:not(.hidden)').forEach(m => m.classList.add('hidden'));
});
document.addEventListener('click', e => {
  if (!e.target.closest('.dropdown')) $('moreMenu').classList.add('hidden');
  if (!e.target.closest('.cal-wrap')) $('calPopup').classList.add('hidden');
  if (e.target.classList && e.target.classList.contains('modal-mask') && e.target.id !== 'importModal') e.target.classList.add('hidden');
});
function toggleMoreMenu(e) { e.stopPropagation(); $('moreMenu').classList.toggle('hidden'); }

// ---------- 設定 ----------
let tmpPax = 2;
function openSettingsModal() {
  $('moreMenu').classList.add('hidden');
  $('setTitle').value = currentTitle();
  tmpPax = state.pax; $('setPaxLabel').textContent = tmpPax;
  openModal('settingsModal');
}
function stepPax(d) { tmpPax = Math.max(1, Math.min(30, tmpPax + d)); $('setPaxLabel').textContent = tmpPax; }
function saveSettings() {
  state.pax = tmpPax;
  const nt = $('setTitle').value.trim();
  if (nt) { state.titles = state.titles || {}; if (nt !== autoTitle()) state.titles[regionKey()] = nt; else delete state.titles[regionKey()]; }
  saveState(); closeModal('settingsModal'); refreshAllUI(); toast('設定已儲存');
}

// ---------- 餐廳資訊 ----------
function openShopEditModal() {
  const s = curShop();
  $('sName').value = s.name || ''; $('sFull').value = s.fullName || ''; $('sArea').value = s.area || '';
  $('sCountry').value = s.country || ''; $('sCity').value = s.city || '';
  $('sHours').value = s.hours || ''; $('sTax').value = s.taxNote || '';
  $('sPriceMode').value = s.priceMode === 'ex' ? 'ex' : 'inc';
  $('sTaxRate').value = shopTaxRate(s);
  previewTaxMode();
  $('sCuisine').innerHTML = '<option value="">（未分類）</option>' + Object.entries(PlannerLink.CUISINES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
  $('sCuisine').value = s.cuisine || '';
  openModal('shopModal');
}
function saveShopInfo() {
  const s = curShop();
  s.name = $('sName').value.trim() || s.name; s.fullName = $('sFull').value.trim();
  s.area = $('sArea').value.trim(); s.hours = $('sHours').value.trim(); s.taxNote = $('sTax').value.trim();
  applyTaxMode(s, $('sPriceMode').value, parseFloat($('sTaxRate').value));
  s.country = $('sCountry').value.trim(); s.city = $('sCity').value.trim();
  const newCuisine = $('sCuisine').value;
  if (newCuisine !== (s.cuisine || '')) { s.cuisine = newCuisine; if (s.link) s.link.dirtyCuisine = true; }
  // 國家改變且幣別不同時，自動換成該國幣別與參考匯率
  const autoCur = COUNTRY_CURRENCY[s.country];
  if (autoCur && autoCur !== shopCur(s)) { s.currency = autoCur; s.rate = CURRENCIES[autoCur].rate; toast(`幣別已改為${CURRENCIES[autoCur].name}，匯率可在餐廳資訊下方調整`); }
  // 若改完後不在目前篩選範圍內，切換篩選到該店的國家／城市
  if ((filterCountry && shopCountry(s) !== filterCountry) || (filterCity && shopCity(s) !== filterCity)) {
    filterCountry = shopCountry(s); filterCity = ''; localStorage.setItem(LS.country, filterCountry); localStorage.setItem(LS.city, '');
  }
  saveState(); closeModal('shopModal'); refreshAllUI();
}
// ---------- 菜單價格是否含稅（匯入後可調整，整份菜單重算） ----------
const shopTaxRate = s => (s && s.taxRate !== undefined && s.taxRate !== '' && !isNaN(s.taxRate)) ? Number(s.taxRate) : 10;
function taxPrices(base, mode, rate) {
  const f = 1 + rate / 100;
  return mode === 'ex' ? { ex: base, inc: Math.round(base * f) } : { inc: base, ex: Math.round(base / f) };
}
// 菜單上寫的那個數字（依目前模式）
const listedPrice = (s, it) => (s.priceMode === 'ex' ? Number(it.ex) : Number(it.inc)) || 0;
function previewTaxMode() {
  const s = curShop(); const it = s.items.find(x => Number(x.inc) > 0); if (!it) { $('sTaxPreview').textContent = ''; return; }
  const mode = $('sPriceMode').value, rate = parseFloat($('sTaxRate').value) || 0;
  const p = taxPrices(listedPrice(s, it), mode, rate);
  $('sTaxPreview').innerHTML = `例：「${esc(it.zh || it.jp)}」菜單標 ${money(s, listedPrice(s, it))} → 含稅 <b>${money(s, p.inc)}</b>（未稅 ${money(s, p.ex)}），儲存後整份菜單 ${s.items.length} 道會一起重算。`;
}
function applyTaxMode(s, mode, rate) {
  rate = isNaN(rate) ? shopTaxRate(s) : Math.max(0, Math.min(30, rate));
  const oldMode = s.priceMode === 'ex' ? 'ex' : 'inc';
  if (mode === oldMode && rate === shopTaxRate(s)) return;
  s.items.forEach(it => {
    const base = listedPrice(s, it); // 以菜單上的數字為準重算
    Object.assign(it, taxPrices(base, mode, rate));
  });
  s.priceMode = mode; s.taxRate = rate;
  const auto = /^(價格以含稅計算|價格已換算為含稅|菜單為(未稅|含稅)價.*)?$/.test(s.taxNote || '');
  if (auto) s.taxNote = mode === 'ex' ? `菜單為未稅價，已自動加 ${rate}% 稅` : `菜單為含稅價（稅率 ${rate}%）`;
  toast(`已依「${mode === 'ex' ? '未稅價' : '含稅價'}、稅率 ${rate}%」重算 ${s.items.length} 道菜的價格`);
}

function deleteCurrentShop() {
  const s = curShop();
  if (state.shops.length <= 1) { toast('至少要保留一間餐廳'); return; }
  if (!confirm(`確定刪除「${s.name}」整間餐廳？`)) return;
  state.shops = state.shops.filter(x => x.id !== s.id);
  delete state.carts[s.id]; delete state.schedules[s.id];
  activeShopId = state.shops[0].id;
  saveState(); closeModal('shopModal'); refreshAllUI();
}

// ---------- 單筆菜色 ----------
function openItemModal(id) {
  const shop = curShop();
  $('catDatalist').innerHTML = [...new Set(shop.items.map(i => i.cat))].map(c => `<option value="${escAttr(c)}">`).join('');
  const it = id ? shop.items.find(x => x.id === id) : null;
  $('itemModalTitle').textContent = it ? '編輯菜色' : '單筆新增菜色（如黑板限定）';
  $('editItemId').value = it ? it.id : '';
  $('mCat').value = it ? it.cat : '當日限定／加點';
  $('mRec').value = it ? (MI.REC_LABELS.includes(it.rec) ? it.rec : '一般定番') : '⭐ 老饕激推';
  $('mJp').value = it ? it.jp : ''; $('mZh').value = it ? it.zh : ''; $('mRo').value = it ? (it.ro || '') : '';
  $('mInc').value = it ? it.inc : ''; $('mEx').value = it ? it.ex : ''; $('mNote').value = it ? (it.note || '') : '';
  $('delItemBtn').classList.toggle('hidden', !it);
  openModal('itemModal');
}
function saveSingleItem() {
  const zh = $('mZh').value.trim(), jp = $('mJp').value.trim() || zh;
  const inc = parseInt($('mInc').value, 10);
  if (!zh || isNaN(inc)) { toast('請填寫中文名稱與含稅價格'); return; }
  const data = {
    cat: $('mCat').value.trim() || '單品', rec: $('mRec').value, jp, zh, ro: $('mRo').value.trim(),
    inc, ex: parseInt($('mEx').value, 10) || Math.round(inc / (1 + shopTaxRate(curShop()) / 100)), note: $('mNote').value.trim()
  };
  data.sub = data.cat;
  const shop = curShop(), editId = $('editItemId').value;
  if (editId) { const it = shop.items.find(x => x.id === editId); if (it) { Object.assign(it, data); delete it.tags; } }
  else {
    const nid = `${shop.id}_m_${Date.now()}`;
    shop.items.unshift(Object.assign({ id: nid }, data));
    (state.carts[shop.id] = state.carts[shop.id] || {})[nid] = 1;
  }
  saveState(); closeModal('itemModal'); refreshAllUI();
}
function deleteSingleItem() {
  const id = $('editItemId').value, shop = curShop();
  if (!confirm('刪除這道菜？')) return;
  shop.items = shop.items.filter(x => x.id !== id);
  if (state.carts[shop.id]) delete state.carts[shop.id][id];
  saveState(); closeModal('itemModal'); refreshAllUI();
}

// =========================================================
// 匯入中心
// =========================================================
function openImportModal(mode) {
  $('moreMenu').classList.add('hidden');
  document.querySelector(`input[name="importMode"][value="${mode === 'update' ? 'update' : 'new'}"]`).checked = true;
  syncImportMode();
  $('geminiPromptText').textContent = MI.GEMINI_PROMPT;
  updateGeminiButton();
  openModal('importModal');
}
function syncImportMode() {
  const mode = document.querySelector('input[name="importMode"]:checked').value;
  $('newShopFields').classList.toggle('hidden', mode !== 'new');
  $('newShopLocFields').classList.toggle('hidden', mode !== 'new');
  if (mode === 'new') {
    // 預設帶入目前篩選的國家／城市（未篩選時帶目前餐廳的）
    const cs = curShop();
    if (!$('impCountry').value) $('impCountry').value = filterCountry || (cs && cs.country) || '';
    if (!$('impCity').value) $('impCity').value = filterCity || (!filterCountry && cs && cs.city) || '';
  }
  $('updateShopFields').classList.toggle('hidden', mode !== 'update');
  $('modeCardNew').classList.toggle('on', mode === 'new');
  $('modeCardUpdate').classList.toggle('on', mode === 'update');
  $('targetShopLabel').textContent = curShop() ? curShop().name : '';
}
function switchImpTab(name) {
  document.querySelectorAll('.imp-tab').forEach(b => b.classList.toggle('active', b.dataset.imp === name));
  document.querySelectorAll('.imp-pane').forEach(p => p.classList.toggle('hidden', p.id !== 'imp-' + name));
}
function resetImport() {
  parsedPreview = []; pendingMeta = null; pendingFiles = [];
  $('rawMenuText').value = ''; $('fileList').innerHTML = '';
  $('impShopName').value = ''; $('impShopArea').value = '';
  $('impCountry').value = ''; $('impCity').value = '';
  setParseWarn('');
  renderPreviewList(); updateGeminiButton();
}

// 拖曳上傳
(function initDrop() {
  const dz = document.getElementById('dropZone');
  if (!dz) return;
  ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('drag'); }));
  ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('drag'); }));
  dz.addEventListener('drop', e => handleFiles(e.dataTransfer.files));
})();

function fileChip(name, status, icon) {
  const el = document.createElement('div');
  el.className = 'file-chip';
  el.innerHTML = `<i class="fa-solid ${icon}"></i><span class="fname">${esc(name)}</span><span class="hint fstatus">${esc(status)}</span>`;
  $('fileList').appendChild(el);
  return el;
}
function setChipStatus(el, s) { el.querySelector('.fstatus').textContent = s; }

function appendRawText(text) {
  const ta = $('rawMenuText');
  ta.value = ta.value.trim() ? ta.value.trim() + '\n\n' + text : text;
}

async function handleFiles(fileList) {
  const files = Array.from(fileList || []);
  for (const file of files) {
    const ext = file.name.split('.').pop().toLowerCase();
    if (!$('impShopName').value && !/\.json$/i.test(file.name)) $('impShopName').value = '🍴 ' + file.name.replace(/\.[^.]+$/, '');
    try {
      if (ext === 'json') {
        const chip = fileChip(file.name, '讀取中…', 'fa-file-code');
        const r = MI.parseJsonMenu(JSON.parse(await file.text()));
        if (r && r.backup) {
          setChipStatus(chip, '完整備份檔');
          if (confirm('這是完整備份檔，要直接還原所有餐廳與點餐紀錄嗎？')) { restoreFromObject(r.backup); closeModal('importModal'); return; }
        } else if (r && r.items.length) {
          addPreviewFromResult(r); setChipStatus(chip, `解析出 ${r.items.length} 道`);
        } else setChipStatus(chip, '格式無法辨識');
      } else if (ext === 'xlsx') {
        const chip = fileChip(file.name, '讀取中…', 'fa-file-excel');
        const txt = await MI.parseXlsxBuffer(await file.arrayBuffer());
        appendRawText(txt); previewParse(); setChipStatus(chip, '已轉成文字並解析');
      } else if (ext === 'pdf') {
        const chip = fileChip(file.name, '抽取文字中…', 'fa-file-pdf');
        pendingFiles.push(file); updateGeminiButton();
        try {
          const { text, pages } = await MI.extractPdfText(file);
          const meaningful = text.replace(/\s|\|/g, '').length;
          if (meaningful >= 40) {
            appendRawText(text); previewParse();
            setChipStatus(chip, `${pages} 頁・已抽出文字（想要翻譯與歸類更完整可再用 Gemini）`);
          } else {
            setChipStatus(chip, `${pages} 頁・這是掃描檔，請用 Gemini 辨識`);
          }
        } catch (e) { setChipStatus(chip, '無法抽取文字，請用 Gemini 辨識'); }
      } else if (/^(png|jpe?g|webp|heic)$/.test(ext)) {
        fileChip(file.name, '照片・請用 Gemini 辨識', 'fa-file-image');
        pendingFiles.push(file); updateGeminiButton();
      } else {
        const chip = fileChip(file.name, '讀取中…', 'fa-file-lines');
        appendRawText(await file.text()); previewParse(); setChipStatus(chip, '已讀取');
      }
    } catch (e) {
      console.error(e); fileChip(file.name, '讀取失敗：' + e.message, 'fa-triangle-exclamation');
    }
  }
}

function updateGeminiButton() {
  const btn = $('btnGeminiParse');
  btn.disabled = !pendingFiles.length;
  const hasKey = !!localStorage.getItem(LS.gKey);
  btn.innerHTML = hasKey
    ? `<i class="fa-solid fa-wand-magic-sparkles"></i> 用 Gemini 解析 ${pendingFiles.length ? pendingFiles.length + ' 個檔案' : ''}並自動歸類`
    : `<i class="fa-solid fa-key"></i> 設定 Gemini 金鑰後即可自動解析`;
}

async function parseFilesWithGemini() {
  const key = localStorage.getItem(LS.gKey);
  if (!key) { openGeminiSettings(); return; }
  if (!pendingFiles.length) return;
  const model = localStorage.getItem(LS.gModel) || 'gemini-flash-latest';
  $('impProgress').classList.remove('hidden');
  $('impProgressText').textContent = `Gemini（${model}）辨識中，菜單越長越久，約 10–60 秒…`;
  $('btnGeminiParse').disabled = true;
  try {
    const r = await MI.geminiParseFiles(pendingFiles, key, model);
    parsedPreview = []; // 以 Gemini 結果為準，取代文字擷取的粗略結果
    addPreviewFromResult(r);
    toast(`Gemini 解析完成：${r.items.length} 道菜`);
  } catch (e) {
    console.error(e);
    alert('Gemini 解析失敗：' + e.message + '\n\n可改用「Gemini 提示詞」分頁，在 Gemini 網頁整理後貼回來。');
  } finally {
    $('impProgress').classList.add('hidden');
    updateGeminiButton();
  }
}

function addPreviewFromResult(r) {
  parsedPreview = parsedPreview.concat(MI.autoClassify(r.items || []));
  if (r.shop || (r.phrases && r.phrases.length) || (r.guides && r.guides.length)) {
    pendingMeta = { shop: r.shop || null, phrases: r.phrases || [], guides: r.guides || [] };
    if (r.shop && r.shop.name) $('impShopName').value = r.shop.name;
    if (r.shop && r.shop.country) $('impCountry').value = r.shop.country;
    if (r.shop && r.shop.city) $('impCity').value = r.shop.city;
    if (r.shop && (r.shop.area || r.shop.hours)) $('impShopArea').value = [r.shop.area, r.shop.hours].filter(Boolean).join('｜');
  }
  renderPreviewList();
}

let continuePrompt = '';
function setParseWarn(msg, prompt) {
  $('parseWarn').classList.toggle('hidden', !msg);
  $('parseWarnText').textContent = msg || '';
  continuePrompt = prompt || '';
  $('btnCopyContinue').classList.toggle('hidden', !continuePrompt);
}
function copyContinuePrompt() { copyText(continuePrompt, '已複製續寫指令，貼到 Gemini 同一個對話裡送出'); }
function copyText(t, msg) {
  (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast(msg)).catch(() => {
    const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast(msg);
  });
}

function previewParse() {
  const r = MI.parseAnyText($('rawMenuText').value, $('taxRuleSel').value);
  if (r.backup) { if (confirm('貼上的是完整備份，要直接還原嗎？')) { restoreFromObject(r.backup); closeModal('importModal'); } return; }
  pendingMeta = null;
  parsedPreview = [];
  setParseWarn(r.warning, r.continuePrompt);
  addPreviewFromResult(r);
}

function fillSampleMenu() {
  $('impShopName').value = '🍰 HARBS 新宿 LUMINE EST 店';
  $('impShopArea').value = '新宿東口 LUMINE EST B2F｜11:00–21:00';
  $('rawMenuText').value = [
    '一、招牌切片蛋糕（1人低消1杯飲品）',
    'ミルクレープ（招牌水果千層蛋糕）：1,100円 ※鎮店必點招牌！6層新鮮水果與卡士達',
    'ストロベリーケーキ（鮮奶油草莓蛋糕）：1,050円 ※人氣推薦',
    'マロンタルト（蘭姆酒栗子塔）：950円',
    '二、精選茶飲與咖啡',
    '| 日文品名 | 中文翻譯 | 價格 | 備註 |',
    '| ロイヤルミルクティー | 皇家鮮奶茶 | 900円 | 香醇無糖 |',
    '| アールグレイ | 伯爵紅茶（冰/熱） | 850円 | 清新佛手柑香氣 |'
  ].join('\n');
  previewParse();
}

function copyGeminiPrompt() {
  const t = MI.GEMINI_PROMPT;
  (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('已複製提示詞，貼到 Gemini 並附上菜單檔案')).catch(() => {
    const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast('已複製提示詞');
  });
}

function autoClassifyPreview() {
  if (!parsedPreview.length) { toast('目前沒有預覽資料'); return; }
  parsedPreview = MI.autoClassify(parsedPreview, true);
  renderPreviewList(); toast('已依菜名關鍵字重新歸類');
}
function addEmptyPreviewRow() { parsedPreview.push({ cat: '未分類', sub: '未分類', rec: '一般定番', jp: '', zh: '', ro: '', ex: 0, inc: 0, note: '' }); renderPreviewList(); }
function removePreviewRow(i) { parsedPreview.splice(i, 1); renderPreviewList(); }
function updatePreviewField(i, key, val) {
  const r = parsedPreview[i]; if (!r) return;
  if (key === 'inc') { r.inc = parseInt(val, 10) || 0; r.ex = Math.round(r.inc / 1.1); }
  else { r[key] = val; if (key === 'cat') r.sub = val; }
}
function renderPreviewList() {
  const cats = new Set(parsedPreview.map(r => r.cat));
  $('parseCountLabel').textContent = parsedPreview.length ? `解析預覽：${parsedPreview.length} 道菜、${cats.size} 個分類（可直接修改）` : '解析預覽：尚無資料';
  if (!parsedPreview.length) { $('previewBox').innerHTML = `<div class="empty">上傳檔案或貼上文字後，這裡會顯示解析出的菜色，可直接修改</div>`; return; }
  $('previewBox').innerHTML = `<table class="preview-table"><thead><tr><th>分類</th><th>原文</th><th>中文</th><th>含稅價</th><th>備註</th><th></th></tr></thead><tbody>
    ${parsedPreview.map((r, i) => `<tr>
      <td><input value="${escAttr(r.cat)}" oninput="updatePreviewField(${i},'cat',this.value)"></td>
      <td><input class="jp" value="${escAttr(r.jp)}" oninput="updatePreviewField(${i},'jp',this.value)"></td>
      <td><input value="${escAttr(r.zh)}" oninput="updatePreviewField(${i},'zh',this.value)"></td>
      <td><input class="num mono" type="number" value="${r.inc}" oninput="updatePreviewField(${i},'inc',this.value)"></td>
      <td><input value="${escAttr(r.note)}" oninput="updatePreviewField(${i},'note',this.value)"></td>
      <td><button class="icon-btn" onclick="removePreviewRow(${i})"><i class="fa-solid fa-xmark"></i></button></td>
    </tr>`).join('')}</tbody></table>`;
}

function confirmImportMenu() {
  const valid = parsedPreview.filter(r => (r.jp || r.zh) && r.inc >= 0);
  if (!valid.length) { toast('至少需要 1 道有效菜色'); return; }
  const mode = document.querySelector('input[name="importMode"]:checked').value;
  const meta = pendingMeta || {};
  const stamp = Date.now();
  const clean = r => { const o = Object.assign({}, r); if (!o.sub) o.sub = o.cat; if (!o.ro) delete o.ro; return o; };

  if (mode === 'new') {
    const sid = 'shop_' + stamp;
    const name = $('impShopName').value.trim() || (meta.shop && meta.shop.name) || `🍴 餐廳 ${state.shops.length + 1}`;
    const areaInput = $('impShopArea').value.trim();
    const country = $('impCountry').value.trim() || (meta.shop && meta.shop.country) || '';
    const city = $('impCity').value.trim() || (meta.shop && meta.shop.city) || '';
    state.shops.push({
      id: sid, name, country, city, pax: state.pax || 2,
      currency: COUNTRY_CURRENCY[country] || 'JPY',
      rate: (COUNTRY_CURRENCY[country] || 'JPY') === 'JPY' ? (state.rate || CURRENCIES.JPY.rate) : CURRENCIES[COUNTRY_CURRENCY[country]].rate,
      fullName: (meta.shop && meta.shop.fullName) || name,
      area: (meta.shop && meta.shop.area) || areaInput || '',
      hours: (meta.shop && meta.shop.hours) || '',
      taxNote: (meta.shop && meta.shop.taxNote) || '價格已換算為含稅',
      priceMode: $('taxRuleSel').value === 'ex' ? 'ex' : 'inc', taxRate: 10,
      guides: meta.guides && meta.guides.length ? meta.guides : [],
      phrases: meta.phrases && meta.phrases.length ? meta.phrases : [],
      items: valid.map((r, i) => Object.assign(clean(r), { id: `${sid}_${i + 1}` }))
    });
    activeShopId = sid; localStorage.setItem(LS.active, sid);
    // 新店不在目前篩選範圍內時，切換到它的國家
    const ns = state.shops[state.shops.length - 1];
    if ((filterCountry && shopCountry(ns) !== filterCountry) || (filterCity && shopCity(ns) !== filterCity)) {
      filterCountry = shopCountry(ns); filterCity = ''; shopKw = '';
      localStorage.setItem(LS.country, filterCountry); localStorage.setItem(LS.city, '');
    }
  } else {
    const shop = curShop();
    const mergeType = document.querySelector('input[name="mergeType"]:checked').value;
    if (mergeType === 'replace') {
      const oldCart = state.carts[shop.id] || {}, qty = {};
      shop.items.forEach(o => { if (oldCart[o.id] > 0) { qty[o.jp] = oldCart[o.id]; qty[o.zh] = oldCart[o.id]; } });
      const newCart = {};
      shop.items = valid.map((r, i) => {
        const nid = `${shop.id}_u${stamp}_${i + 1}`;
        const q = qty[r.jp] || qty[r.zh] || 0; if (q) newCart[nid] = q;
        return Object.assign(clean(r), { id: nid });
      });
      state.carts[shop.id] = newCart;
    } else {
      valid.forEach((r, i) => {
        const ex = shop.items.find(x => (r.jp && x.jp === r.jp) || (r.zh && x.zh === r.zh));
        if (ex) { ex.inc = r.inc; ex.ex = r.ex; if (r.note) ex.note = r.note; if (r.rec !== '一般定番') ex.rec = r.rec; if (r.ro) ex.ro = r.ro; if (r.tags) ex.tags = r.tags; }
        else shop.items.push(Object.assign(clean(r), { id: `${shop.id}_a${stamp}_${i}` }));
      });
    }
    if (meta.phrases && meta.phrases.length) {
      shop.phrases = shop.phrases || [];
      meta.phrases.forEach(p => { if (!shop.phrases.some(x => x.jp === p.jp)) shop.phrases.push(p); });
    }
    if (meta.guides && meta.guides.length) {
      shop.guides = shop.guides || [];
      meta.guides.forEach(g => { if (!shop.guides.includes(g)) shop.guides.push(g); });
    }
  }
  const n = valid.length;
  resetImport();
  saveState(); closeModal('importModal');
  activeCat = 'ALL'; refreshAllUI(); switchSubTab('menu');
  toast(`已匯入 ${n} 道菜`);
}

// =========================================================
// Gemini 設定
// =========================================================
function openGeminiSettings() {
  $('moreMenu').classList.add('hidden');
  $('gKey').value = localStorage.getItem(LS.gKey) || '';
  $('gModel').value = localStorage.getItem(LS.gModel) || 'gemini-flash-latest';
  openModal('geminiModal');
}
function saveGeminiSettings() {
  const k = $('gKey').value.trim(), m = $('gModel').value.trim() || 'gemini-flash-latest';
  if (k) localStorage.setItem(LS.gKey, k); else localStorage.removeItem(LS.gKey);
  localStorage.setItem(LS.gModel, m);
  closeModal('geminiModal'); updateGeminiButton(); toast(k ? 'Gemini 金鑰已儲存在這台裝置' : '已清除金鑰');
}
function clearGeminiKey() { $('gKey').value = ''; localStorage.removeItem(LS.gKey); updateGeminiButton(); toast('已清除金鑰'); }
async function loadGeminiModels() {
  const k = $('gKey').value.trim();
  if (!k) { toast('請先輸入金鑰'); return; }
  $('gModelHint').textContent = '查詢中…';
  try {
    const list = await MI.listGeminiModels(k);
    $('gModelList').innerHTML = list.map(m => `<option value="${escAttr(m.id)}">${esc(m.label)}</option>`).join('');
    $('gModelHint').textContent = `找到 ${list.length} 個可用模型，點欄位即可選擇（建議選 Flash 系列，速度快又便宜）。`;
  } catch (e) { $('gModelHint').textContent = '查詢失敗：' + e.message; }
}

// =========================================================
// 雲端同步
// =========================================================
function setCloudUI(kind, text) {
  const pill = $('cloudPill');
  pill.className = 'cloud-pill ' + (kind === 'off' ? '' : kind);
  const icon = { ok: 'fa-cloud', syncing: 'fa-rotate fa-spin', error: 'fa-triangle-exclamation', off: 'fa-cloud' }[kind] || 'fa-cloud';
  pill.innerHTML = `<i class="fa-solid ${icon}"></i> <span>${esc(kind === 'off' ? '本機模式' : `${Cloud.boardId}・${text}`)}</span>`;
  const st = $('cloudModalStatus'); if (st) st.textContent = kind === 'off' ? '目前只存在這台裝置。' : `狀態：${text}`;
}
function shareUrl(id) { const u = new URL(location.href); u.search = ''; u.hash = ''; u.searchParams.set('board', id); return u.toString(); }
function openCloudModal() {
  $('cloudBoardInput').value = Cloud.boardId || localStorage.getItem(LS.board) || '';
  renderCloudShare();
  openModal('cloudModal');
}
function renderCloudShare() {
  const on = !!Cloud.boardId;
  $('cloudShareArea').classList.toggle('hidden', !on);
  $('btnCloudOff').classList.toggle('hidden', !on);
  if (!on) return;
  const url = shareUrl(Cloud.boardId);
  $('cloudShareUrl').value = url;
  const qr = $('cloudQr'); qr.innerHTML = '';
  if (window.QRCode) new QRCode(qr, { text: url, width: 150, height: 150 });
}
function randomBoardId() { $('cloudBoardInput').value = 'menu-' + Math.random().toString(36).slice(2, 8); }
function connectCloud(id, silent) {
  try {
    const bid = Cloud.connect(id);
    localStorage.setItem(LS.board, bid);
    const u = new URL(location.href); u.searchParams.set('board', bid); history.replaceState(null, '', u);
    if (!silent) toast(`已連上攻略本「${bid}」`);
    return true;
  } catch (e) { toast(e.message); return false; }
}
function connectCloudFromModal() {
  const id = $('cloudBoardInput').value.trim();
  if (!id) { randomBoardId(); }
  // 切換到不同攻略本前，先把本機資料備份一份
  try { localStorage.setItem('mg_local_backup', JSON.stringify(state)); } catch (e) { }
  if (connectCloud($('cloudBoardInput').value.trim())) renderCloudShare();
}
function disconnectCloud() {
  Cloud.disconnect(); localStorage.removeItem(LS.board);
  const u = new URL(location.href); u.searchParams.delete('board'); history.replaceState(null, '', u);
  renderCloudShare(); toast('已停止同步，資料保留在這台裝置');
}
function copyShareUrl() {
  const v = $('cloudShareUrl').value;
  (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject()).then(() => toast('已複製分享連結')).catch(() => { $('cloudShareUrl').select(); document.execCommand('copy'); toast('已複製分享連結'); });
}

// =========================================================
// 匯出／備份／還原
// =========================================================
function downloadBlob(filename, content, mime) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type: mime }));
  a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function exportBackupJSON() {
  $('moreMenu').classList.add('hidden');
  downloadBlob(`點餐攻略備份_${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(state, null, 2), 'application/json;charset=utf-8');
}
function exportCSV() {
  $('moreMenu').classList.add('hidden');
  const rows = [['餐廳', '國家', '城市', '預計用餐時間', '人數', '幣別', '匯率', '分類', '原文品名', '中文', '單價含稅', '數量', '小計含稅', '台幣(NT$)']];
  for (const s of state.shops) {
    const c = state.carts[s.id] || {}, sc = state.schedules[s.id] || {};
    const t = sc.date ? `${sc.date} ${sc.hour || ''}${sc.hour ? ':' + (sc.min || '00') : ''}`.trim() : '';
    for (const it of s.items) { const q = c[it.id] || 0; if (q > 0) rows.push([s.name, s.country || '', s.city || '', t, shopPax(s), shopCur(s), shopRate(s), it.cat, it.jp, it.zh, it.inc, q, it.inc * q, Math.round(it.inc * q * shopRate(s))]); }
  }
  const csv = '\uFEFF' + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  downloadBlob('點餐預算明細.csv', csv, 'text/csv;charset=utf-8');
}
function restoreFromObject(obj) {
  if (!obj || !Array.isArray(obj.shops)) { toast('備份格式不正確'); return; }
  applyState(obj); ensureActiveShop(); saveState(); refreshAllUI(); toast('已從備份還原');
}
async function restoreBackup(ev) {
  const f = ev.target.files[0]; ev.target.value = '';
  if (!f) return;
  try { const obj = JSON.parse(await f.text()); if (confirm('還原會覆蓋目前所有資料，確定嗎？')) restoreFromObject(obj); }
  catch (e) { toast('讀取備份失敗：' + e.message); }
}
function resetAllDefaults() {
  $('moreMenu').classList.add('hidden');
  if (!confirm('還原為內建的 4 間餐廳預設菜單，並清空所有自訂與點餐紀錄？')) return;
  const keepDiet = state.diet;
  state = freshState(); state.diet = keepDiet;
  activeShopId = state.shops[0].id;
  saveState(); refreshAllUI(); toast('已還原預設菜單');
}

// =========================================================
// 旅遊規劃串接（見 assets/planner-link.js）
// =========================================================
const tpName = it => (it.zh && it.jp && it.zh !== it.jp) ? `${it.zh}（${it.jp}）` : (it.zh || it.jp || '');
function cartMenu(shop) {
  const cart = state.carts[shop.id] || {};
  return shop.items.filter(i => cart[i.id] > 0).map(i => ({ name: tpName(i), price: Number(i.inc) || '', qty: cart[i.id] }));
}
const menuSig = m => JSON.stringify((m || []).map(x => [String(x.name), Number(x.price) || 0, Math.max(1, parseInt(x.qty, 10) || 1)]));
let tpSelectedPlan = '';
const pushTimers = {};

function openPlannerModal() {
  $('moreMenu').classList.add('hidden');
  const pl = state.plannerLink || {};
  $('tpRoomInput').value = pl.room || PlannerLink.guessRoom();
  $('tpRoomHint').textContent = localStorage.getItem('notion_travel_planner_firebase_room')
    ? '已自動帶入這台裝置上旅遊規劃正在使用的代碼'
    : '可在旅遊規劃右上角的雲端同步設定看到代碼';
  $('tpAuto').checked = pl.auto !== false;
  $('btnTpUnlink').classList.toggle('hidden', !pl.planId);
  $('tpStatus').textContent = '';
  tpSelectedPlan = pl.planId || '';
  openModal('plannerModal');
  if (PlannerLink.connected && PlannerLink.room === $('tpRoomInput').value.trim()) renderTpPlans(); else loadPlannerPlans();
}
async function loadPlannerPlans() {
  const r = $('tpRoomInput').value.trim();
  if (!r) { toast('請輸入旅遊規劃代碼'); return; }
  $('tpStatus').textContent = '讀取旅遊規劃中…';
  $('tpPlanList').innerHTML = '';
  try { await PlannerLink.listen(r); renderTpPlans(); $('tpStatus').textContent = ''; }
  catch (e) { $('tpStatus').textContent = '讀取失敗：' + e.message; }
}
function renderTpPlans() {
  if (!PlannerLink.connected) { $('tpPlanList').innerHTML = ''; return; }
  const plans = PlannerLink.listPlans();
  if (!plans.length) { $('tpPlanList').innerHTML = '<div class="hint">這個代碼裡沒有旅遊計畫</div>'; return; }
  if (!tpSelectedPlan || !plans.some(p => p.id === tpSelectedPlan)) tpSelectedPlan = (plans.find(p => p.foods) || plans[0]).id;
  $('tpPlanList').innerHTML = '<div class="form-label" style="margin-bottom:6px;">選擇要串接的旅遊計畫</div>' + plans.map(p => `
    <label class="tp-plan ${p.id === tpSelectedPlan ? 'on' : ''}">
      <input type="radio" name="tpPlan" ${p.id === tpSelectedPlan ? 'checked' : ''} onchange="tpSelectedPlan='${escAttr(p.id)}'; renderTpPlans()">
      <div><b>${esc(p.title)}</b><div class="hint">${esc(p.dateRange)}${p.country ? `・${esc(p.country)}` : ''}・餐廳 ${p.foods} 間${p.memberCount ? `・${p.memberCount} 人` : ''}</div></div>
    </label>`).join('');
}
async function confirmPlannerLink() {
  if (!PlannerLink.connected) { await loadPlannerPlans(); if (!PlannerLink.connected) return; }
  if (!tpSelectedPlan) { toast('請先選擇旅遊計畫'); return; }
  state.plannerLink = { room: PlannerLink.room, planId: tpSelectedPlan, auto: $('tpAuto').checked };
  const n = syncFromPlanner(true);
  const plan = PlannerLink.getPlan(tpSelectedPlan);
  // 標題連動：該國家的標題沿用旅遊計畫名稱（使用者自訂過就不覆蓋）
  const ctry = plan ? PlannerLink.planCountry(plan) : '';
  if (plan && ctry && !(state.titles || {})[`${ctry}|`]) { state.titles = state.titles || {}; state.titles[`${ctry}|`] = `${plan.title}・點餐攻略`; }
  saveState(); closeModal('plannerModal'); refreshAllUI(); renderPlannerBtn();
  toast(`已從旅遊規劃帶入 ${n.added} 間、更新 ${n.updated} 間餐廳`);
  setTimeout(pushAllDirty, 800);
  setTimeout(() => { if (!state.mergeOptOut) autoMergeDuplicates(); if (findDuplicatePairs().length) openDupModal(); }, 400);
}

// =========================================================
// 重複餐廳比對與合併
// 保留「點餐攻略」的店（菜單最完整），套用「旅遊規劃」的地址、營業時間、類別、用餐時間與連結
// =========================================================
const DUP_THRESHOLD = 0.6;
const isPlannerShop = s => !!(s && (s.fromPlanner || String(s.id).startsWith('tp_')));
// 名稱正規化：去掉 Emoji、空白、括號與符號，常見簡繁／日文寫法統一
const NAME_ALIAS = [
  [/うどん|ウドン|烏龍麵|烏龍/g, '烏冬'],
  [/(回転|回轉|迴轉|旋轉|回轉)(寿司|壽司|寿し|すし)/g, ''],
  [/権/g, '權'], [/焼/g, '燒'], [/麺/g, '麵'], [/まる/g, '丸'],
  [/本店|分店|店$/g, '']
];
function normName(s) {
  let t = String(s || '').toLowerCase()
    .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
    .replace(/[\s\u3000（）()\[\]【】「」・·／/、,，.．\-–—_:：!！?？'"’&＆]/g, '');
  NAME_ALIAS.forEach(([re, to]) => { t = t.replace(re, to); });
  return t;
}
// 最長共同字串（回傳長度與位置）
function lcsAt(a, b) {
  let best = 0, ai = 0, bi = 0; const prev = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    let diag = 0;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = a[i - 1] === b[j - 1] ? diag + 1 : 0;
      if (prev[j] > best) { best = prev[j]; ai = i - best; bi = j - best; }
      diag = tmp;
    }
  }
  return { len: best, ai, bi };
}
function lcsLen(a, b) { return a && b ? lcsAt(a, b).len : 0; }
// 共同字數：反覆取出最長共同片段（每段至少 2 個字）累加，可容忍中間多了分店名或「買」等字
function commonChars(a, b) {
  let x = a, y = b, total = 0;
  for (let k = 0; k < 6; k++) {
    const r = lcsAt(x, y);
    if (r.len < 2) break;
    total += r.len;
    x = x.slice(0, r.ai) + '\u0001' + x.slice(r.ai + r.len);
    y = y.slice(0, r.bi) + '\u0002' + y.slice(r.bi + r.len);
  }
  return total;
}
// 相似度：共同字數佔較短名稱的比例，取店名／完整店名組合的最高分
function shopNameScore(a, b) {
  const an = [a.name, a.fullName].map(normName).filter(Boolean);
  const bn = [b.name, b.fullName].map(normName).filter(Boolean);
  let best = 0;
  an.forEach(x => bn.forEach(y => {
    const m = Math.min(x.length, y.length);
    if (m >= 2) best = Math.max(best, Math.min(1, commonChars(x, y) / m));
  }));
  return best;
}
// 找出「點餐攻略店 ⇄ 旅遊規劃帶入店」的重複配對；同一間攻略店可對到多筆（旅遊規劃裡本身也可能重複）
function findDuplicatePairs(minScore) {
  const th = minScore || DUP_THRESHOLD;
  const tps = state.shops.filter(isPlannerShop);
  const guides = state.shops.filter(s => !isPlannerShop(s));
  const pairs = [];
  tps.forEach(t => {
    let best = null;
    guides.forEach(g => {
      if (g.country && t.country && g.country !== t.country) return;
      const sc = shopNameScore(g, t);
      if (sc >= th && (!best || sc > best.sc)) best = { g, t, sc };
    });
    if (best) pairs.push(best);
  });
  // 分數高的在前；同一間攻略店有多筆時，有預計點餐或營業時間的那筆排前面當主要連結
  const richness = s => (Object.keys(state.carts[s.id] || {}).length ? 2 : 0) + (s.hours ? 1 : 0);
  return pairs.sort((x, y) => (y.sc - x.sc) || (richness(y.t) - richness(x.t)));
}
let dupPairs = [];
function openDupModal() {
  dupPairs = findDuplicatePairs();
  if (!dupPairs.length) { toast('沒有發現重複的餐廳'); return; }
  $('dupList').innerHTML = dupPairs.map((p, i) => {
    const gt = calcShopTotals(p.g), tt = calcShopTotals(p.t);
    return `<label class="dup-pair">
      <input type="checkbox" class="dup-chk" data-i="${i}" checked>
      <div class="dup-cols">
        <div class="dup-col keep"><div class="dup-tag">保留（點餐攻略）</div><b>${esc(p.g.name)}</b>
          <div class="hint">菜單 ${p.g.items.length} 道・已點 ${gt.count} 份</div></div>
        <div class="dup-arrow"><i class="fa-solid fa-arrow-left"></i></div>
        <div class="dup-col"><div class="dup-tag tp">合併（旅遊規劃）</div><b>${esc(p.t.name)}</b>
          <div class="hint">${esc(p.t.area || '無地址')}${p.t.hours ? `・${esc(p.t.hours)}` : ''}${tt.count ? `・預計點餐 ${tt.count} 份` : ''}</div></div>
      </div>
      <span class="dup-score mono">${Math.round(p.sc * 100)}%</span>
    </label>`;
  }).join('');
  openModal('dupModal');
}
function applyMerges(picked) {
  picked.forEach(p => mergeShopPair(p.g, p.t));
  if (!state.shops.some(s => s.id === activeShopId)) activeShopId = picked[0].g.id;
  saveState(); refreshAllUI();
  // 攻略的點餐單為準 → 寫回旅遊規劃
  if (state.plannerLink && state.plannerLink.auto !== false && PlannerLink.connected) setTimeout(pushAllDirty, 300);
}
function confirmMergeDuplicates() {
  const picked = [...document.querySelectorAll('.dup-chk:checked')].map(c => dupPairs[+c.dataset.i]).filter(Boolean);
  if (!picked.length) { toast('沒有勾選要合併的餐廳'); return; }
  backupBeforeMerge();
  applyMerges(picked);
  closeModal('dupModal');
  toast(`已合併 ${picked.length} 間重複餐廳`, '復原', restoreBeforeMerge, 12000);
}
// 高相似度（同一間店的機率很高）自動整併，並保留一份可以復原的備份
const AUTO_MERGE_SCORE = 0.75;
function autoMergeDuplicates() {
  if (!state.plannerLink || !state.plannerLink.planId) return 0;
  const picked = findDuplicatePairs(AUTO_MERGE_SCORE);
  if (!picked.length) return 0;
  backupBeforeMerge();
  applyMerges(picked);
  toast(`已自動整併 ${picked.length} 間重複餐廳（保留攻略菜單、套用旅遊規劃店家資訊）`, '復原', restoreBeforeMerge, 15000);
  return picked.length;
}
function backupBeforeMerge() { try { localStorage.setItem('mg_backup_before_merge', JSON.stringify(state)); } catch (e) { } }
function restoreBeforeMerge() {
  try {
    const s = JSON.parse(localStorage.getItem('mg_backup_before_merge') || 'null');
    if (!s) return;
    state.mergeOptOut = true; // 復原後不再自動整併（避免又被併回去）
    applyState(Object.assign(s, { mergeOptOut: true })); ensureActiveShop(); saveState(); refreshAllUI();
    toast('已復原合併前的資料（之後不再自動整併，可用「整理重複」手動處理）');
  } catch (e) { toast('復原失敗：' + e.message); }
}
function mergeShopPair(g, t) {
  if (!state.shops.includes(t) || !state.shops.includes(g)) return;
  const primary = !g.link || g.link.planId !== (t.link && t.link.planId);
  if (primary) {
    // 第一筆：旅遊規劃的店家資訊較完整 → 地址、營業時間、類別、餐別、人數、幣別匯率
    if (t.area) g.area = t.area;
    if (t.hours) g.hours = t.hours;
    if (t.cuisine) g.cuisine = t.cuisine;
    if (t.mealType) g.mealType = t.mealType;
    if (t.pax) g.pax = t.pax;
    if (t.currency) g.currency = t.currency;
    if (t.rate) g.rate = t.rate;
    if (t.link) g.link = Object.assign({}, t.link, { altSpotIds: (g.link && g.link.altSpotIds) || [] });
  } else if (t.link && t.link.spotId !== g.link.spotId) {
    // 旅遊規劃裡同一間店有第二筆 → 記為別名，之後同步時略過，不會再被帶成新店
    g.link.altSpotIds = [...new Set([...(g.link.altSpotIds || []), t.link.spotId])];
    if (!g.area && t.area) g.area = t.area;
    if (!g.hours && t.hours) g.hours = t.hours;
  }
  if (!g.country && t.country) g.country = t.country;
  if (!g.city && t.city) g.city = t.city;
  (t.guides || []).forEach(x => { g.guides = g.guides || []; if (!g.guides.includes(x)) g.guides.push(x); });
  // 用餐時間：攻略沒設定就用旅遊規劃的
  const gs = state.schedules[g.id] || {}, ts = state.schedules[t.id] || {};
  if (!gs.date && ts.date) state.schedules[g.id] = Object.assign({}, ts);
  // 點餐：攻略已有點餐就以攻略為主；否則把旅遊規劃的預計點餐對應到攻略菜單
  const gCart = state.carts[g.id] || {}, tCart = state.carts[t.id] || {};
  if (!Object.keys(gCart).length && Object.keys(tCart).length) {
    const menu = t.items.filter(i => tCart[i.id] > 0).map(i => ({ name: i.zh || i.jp, price: i.inc, qty: tCart[i.id] }));
    mergeSpotMenu(g, menu);
  }
  state.shops = state.shops.filter(s => s.id !== t.id);
  delete state.carts[t.id]; delete state.schedules[t.id];
  if (activeShopId === t.id) activeShopId = g.id;
}
// 地址 → 城市（常見旅遊城市）
const CITY_RULES = [
  [/Tokyo|東京/i, '東京'], [/Osaka|大阪/i, '大阪'], [/Kyoto|京都/i, '京都'], [/Enoshima|江の島|江之島/i, '江之島'], [/Kamakura|鎌倉/i, '鎌倉'],
  [/Fujisawa|藤沢|藤澤/i, '藤澤'], [/Yokohama|横浜|橫濱/i, '橫濱'], [/Nara|奈良/i, '奈良'], [/Kobe|神戸/i, '神戶'], [/Sapporo|札幌/i, '札幌'],
  [/Fukuoka|福岡/i, '福岡'], [/Nagoya|名古屋/i, '名古屋'], [/Okinawa|Naha|沖縄|那覇/i, '沖繩'], [/Hakone|箱根/i, '箱根'],
  [/Seoul|서울|首爾/i, '首爾'], [/Busan|부산|釜山/i, '釜山'], [/Bangkok|กรุงเทพ|曼谷/i, '曼谷'], [/Chiang Mai|清邁/i, '清邁'],
  [/Taipei|台北|臺北/i, '台北'], [/Hong Kong|香港/i, '香港'], [/Singapore|新加坡/i, '新加坡'], [/Chongqing|重慶|重庆/i, '重慶']
];
function cityFromAddress(addr) { const a = String(addr || ''); const r = CITY_RULES.find(([re]) => re.test(a)); return r ? r[1] : ''; }
function cleanCity(c) { return String(c || '').replace(/^社區[：:]\s*/, '').trim(); }
function unlinkPlanner() {
  if (!confirm('取消與旅遊規劃的連結？（已帶入的餐廳與點餐會保留）')) return;
  state.plannerLink = null; PlannerLink.stop();
  saveState(); closeModal('plannerModal'); refreshAllUI(); renderPlannerBtn();
}
function renderPlannerBtn() {
  const pl = state.plannerLink;
  const plan = pl && pl.planId ? PlannerLink.getPlan(pl.planId) : null;
  $('plannerBtnText').textContent = pl && pl.planId ? `已連結旅遊規劃${plan ? `：${plan.title}` : ''}` : '從旅遊規劃帶入餐廳';
}

// 從旅遊規劃帶入／更新餐廳；force=true（使用者按下帶入）時一律套用旅遊規劃的預計點餐
function syncFromPlanner(force) {
  const pl = state.plannerLink; const res = { added: 0, updated: 0 };
  if (!pl || !pl.planId) return res;
  const plan = PlannerLink.getPlan(pl.planId); if (!plan) return res;
  const country = PlannerLink.planCountry(plan), city = PlannerLink.planCity(plan);
  PlannerLink.foodSpots(pl.planId).forEach(spot => {
    // 旅遊規劃裡重複的第二筆（已整併成別名）→ 略過
    if (state.shops.some(s => s.link && s.link.planId === pl.planId && (s.link.altSpotIds || []).includes(spot.id))) return;
    let shop = state.shops.find(s => s.link && s.link.planId === pl.planId && s.link.spotId === spot.id);
    let isNew = false;
    if (!shop && spot.name) {
      // 點餐攻略裡已有同一間餐廳（名稱相似度高）→ 直接綁定，不重複新增
      const cand = state.shops.filter(s => !s.link).map(s => ({ s, sc: shopNameScore(s, { name: spot.name }) })).filter(x => x.sc >= DUP_THRESHOLD).sort((a, b) => b.sc - a.sc)[0];
      if (cand) {
        // 綁定既有攻略店：攻略菜單較完整，保留攻略的點餐（攻略還沒點餐才帶入旅遊規劃的預計點餐）
        shop = cand.s;
        const hasCart = Object.keys(state.carts[shop.id] || {}).length > 0;
        shop.link = { planId: pl.planId, spotId: spot.id, sig: hasCart ? menuSig(spot.menu) : menuSig(cartMenu(shop)) };
      }
    }
    if (!shop) {
      shop = { id: `tp_${spot.id}`, name: spot.name, fullName: spot.name, country, city: cityFromAddress(spot.address) || cleanCity(city), fromPlanner: true, items: [], guides: [], phrases: [], taxNote: '價格以含稅計算', link: { planId: pl.planId, spotId: spot.id } };
      state.shops.push(shop); isNew = true; res.added++;
    } else res.updated++;
    applySpotMeta(shop, spot, plan, isNew);
    const sig = menuSig(spot.menu);
    const hasTpMenu = Array.isArray(spot.menu) && spot.menu.length > 0;
    if (hasTpMenu && (force || isNew || sig !== shop.link.sig) && sig !== menuSig(cartMenu(shop))) mergeSpotMenu(shop, spot.menu);
    if (hasTpMenu || isNew) shop.link.sig = sig;
  });
  return res;
}
function applySpotMeta(shop, spot, plan, isNew) {
  if (isNew || !shop.fullName) shop.fullName = spot.name;
  if (spot.address) shop.area = spot.address;
  const hours = Array.isArray(spot.openRanges) && spot.openRanges.length
    ? spot.openRanges.map(r => `${r.start}–${r.end}`).join('、')
    : (spot.openStartTime ? (spot.openStartTime === '24H' ? '24 小時' : `${spot.openStartTime}–${spot.openEndTime || ''}`) : '');
  if (hours) shop.hours = hours + (spot.openNote ? `（${spot.openNote}）` : '');
  if (!shop.country) { shop.country = PlannerLink.planCountry(plan); shop.city = shop.city || cityFromAddress(spot.address) || cleanCity(PlannerLink.planCity(plan)); }
  // 從旅遊規劃建立的店：城市以地址判斷（旅遊規劃的城市是住宿的社區，不一定是餐廳所在地）
  if (isPlannerShop(shop)) { const c = cityFromAddress(spot.address); if (c) shop.city = c; else if (/^社區/.test(shop.city || '')) shop.city = cleanCity(shop.city); }
  if (spot.cuisine && spot.cuisine !== 'none' && !(shop.link && shop.link.dirtyCuisine)) shop.cuisine = spot.cuisine;
  shop.mealType = spot.mealType || '';
  if (plan.memberCount) shop.pax = Math.max(1, parseInt(plan.memberCount, 10) || 1);
  if (plan.currencyCode && CURRENCIES[plan.currencyCode]) shop.currency = plan.currencyCode;
  if (Number(plan.exchangeRate) > 0) shop.rate = Number(plan.exchangeRate);
  if (isNew && spot.tip) shop.guides = [spot.tip];
  // 用餐日期與時間（點餐攻略還沒設定過才帶入）
  const sc = state.schedules[shop.id] || {};
  if (!sc.date) {
    const date = (spot.bookedSlot && spot.bookedSlot.date) || (spot.hasBooking && spot.bookingDate) || spot.visitDate || '';
    const time = (spot.bookedSlot && spot.bookedSlot.start) || (spot.hasBooking && spot.bookingTime) || spot.visitStartTime || '';
    if (date) {
      sc.date = date;
      if (/^\d{1,2}:\d{2}/.test(time)) { const [h, m] = time.split(':'); sc.hour = h.padStart(2, '0'); sc.min = String(Math.floor(parseInt(m, 10) / 5) * 5).padStart(2, '0'); }
      state.schedules[shop.id] = sc;
    }
  }
}
// 旅遊規劃的預計點餐 → 本店已點數量（找不到的菜色新增到「旅遊規劃帶入」分類）
function mergeSpotMenu(shop, menu) {
  const cart = {};
  menu.forEach((m, i) => {
    const name = String(m.name || '').trim(); if (!name) return;
    let it = shop.items.find(x => tpName(x) === name || x.zh === name || x.jp === name);
    if (!it) {
      const price = Number(m.price) || 0;
      it = { id: `${shop.id}_tp${Date.now()}_${i}`, cat: '📋 旅遊規劃帶入', sub: '📋 旅遊規劃帶入', rec: '一般定番', jp: name, zh: name, inc: price, ex: Math.round(price / 1.1), note: '' };
      shop.items.push(it);
    }
    cart[it.id] = (cart[it.id] || 0) + Math.max(1, parseInt(m.qty, 10) || 1);
  });
  state.carts[shop.id] = cart;
}
// 點餐有變動 → 自動回寫（同一間店 1.5 秒內合併成一次）
function maybePushPlanner() {
  const pl = state.plannerLink; const shop = curShop();
  if (!pl || pl.auto === false || !shop || !shop.link || shop.link.planId !== pl.planId || !PlannerLink.connected) return;
  if (menuSig(cartMenu(shop)) === shop.link.sig && !shop.link.dirtyCuisine) return;
  clearTimeout(pushTimers[shop.id]);
  pushTimers[shop.id] = setTimeout(() => pushShop(shop, false), 1500);
}
async function pushCurrentShop() {
  const s = curShop(); if (!s.link) return;
  if (!PlannerLink.connected) { toast('尚未連上旅遊規劃，請稍候再試'); return; }
  await pushShop(s, true);
}
async function pushShop(shop, manual) {
  const menu = cartMenu(shop);
  try {
    await PlannerLink.pushSpot(shop.link.planId, shop.link.spotId, { menu, cuisine: shop.cuisine || undefined });
    shop.link.sig = menuSig(menu); shop.link.pushedAt = Date.now(); delete shop.link.dirtyCuisine;
    saveLocal(); Cloud.schedulePush(state);
    if (shop.id === activeShopId) { renderBanner(); renderSummaryTab(); }
    if (manual) toast('已同步到旅遊規劃：預計點餐與人均餐費已更新');
  } catch (e) { console.error(e); toast('同步到旅遊規劃失敗：' + e.message); }
}
// 把所有「點餐與旅遊規劃不一致」的已連結餐廳依序寫回（攻略的點餐單為準）
let pushingAll = false;
async function pushAllDirty() {
  const pl = state.plannerLink;
  if (pushingAll || !pl || pl.auto === false || !PlannerLink.connected) return;
  const dirty = state.shops.filter(s => s.link && s.link.planId === pl.planId && cartMenu(s).length && menuSig(cartMenu(s)) !== s.link.sig
    && PlannerLink.foodSpots(pl.planId).some(sp => sp.id === s.link.spotId));
  if (!dirty.length) return;
  pushingAll = true;
  try { for (const s of dirty) await pushShop(s, false); } finally { pushingAll = false; }
}
// 旅遊規劃那邊有變動時（新增餐廳、改預計點餐…）自動帶進來
function onPlannerData() {
  const pl = state.plannerLink;
  renderPlannerBtn();
  if (!pl || !pl.planId) return;
  const snap = () => JSON.stringify([state.shops, state.carts, state.schedules]);
  const before = snap();
  syncFromPlanner(false);
  if (before !== snap()) { saveLocal(); Cloud.schedulePush(state); refreshAllUI(); }
  // 高相似度的重複餐廳自動整併（使用者按過「復原」就不再自動）
  if (!state.mergeOptOut) autoMergeDuplicates();
  else if (activeTab === 'summary') renderSummaryTab();
  // 攻略這邊已點但還沒寫回的餐廳 → 補寫回（例如剛帶入、剛合併或另一台裝置點的）
  clearTimeout(window.__pushAllTimer);
  window.__pushAllTimer = setTimeout(pushAllDirty, 1200);
}
function connectPlannerIfNeeded() {
  const pl = state.plannerLink;
  if (!pl || !pl.room || (PlannerLink.connected && PlannerLink.room === pl.room)) return;
  const tryIt = n => {
    if (typeof firebase !== 'undefined') PlannerLink.listen(pl.room).catch(e => console.warn('旅遊規劃連線失敗', e));
    else if (n > 0) setTimeout(() => tryIt(n - 1), 300);
  };
  tryIt(30);
}

// ---------- 封面功能標籤：點了直接帶到對應功能 ----------
function scrollToEl(id) {
  const el = $(id); if (!el) return;
  setTimeout(() => {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1400);
  }, 80);
}
function coverAction(kind) {
  if (kind === 'import') { openImportModal('new'); switchImpTab('file'); return; }
  if (kind === 'show') {
    const shop = curShop(); const cart = state.carts[shop.id] || {};
    if (shop.items.some(i => cart[i.id] > 0)) { showOrderToStaff(); return; }
    toast('本店還沒點餐，先在菜單按 ＋ 加入，再按「出示店員」');
    switchSubTab('menu'); scrollToEl('view-menu'); return;
  }
  if (kind === 'speak') { switchSubTab('phrase'); scrollToEl('commonPhraseList'); toast(`點卡片右上角的喇叭，就會用${L().name}唸出來`); return; }
  if (kind === 'diet') { switchSubTab('phrase'); scrollToEl('dietGrid'); return; }
  if (kind === 'budget') { switchSubTab('summary'); scrollToEl('view-summary'); return; }
}

// ---------- 封面圖 ----------
function applyCover() {
  const hidden = localStorage.getItem(LS.cover) === '1';
  $('coverBox').classList.toggle('hidden', hidden);
  $('coverMenuLabel').textContent = hidden ? '顯示封面圖' : '隱藏封面圖';
}
function toggleCover() {
  $('moreMenu').classList.add('hidden');
  localStorage.setItem(LS.cover, localStorage.getItem(LS.cover) === '1' ? '0' : '1');
  applyCover();
  if (localStorage.getItem(LS.cover) === '1') toast('已隱藏封面，可從右上角「⋯」重新顯示');
}

// =========================================================
// 啟動
// =========================================================
function boot() {
  $('appVersionTag').textContent = APP_VERSION;
  applyCover();
  initTimeSelectors();
  loadState();
  refreshAllUI();
  if (hideAvoid && !state.diet.length) hideAvoid = false;

  Cloud.init({
    getLocal: () => state,
    onRemote: remote => {
      if (!remote || !Array.isArray(remote.shops)) return;
      applyState(remote); ensureActiveShop(); saveLocal(); refreshAllUI();
      connectPlannerIfNeeded();
    },
    onStatus: setCloudUI
  });
  PlannerLink.init({ onData: onPlannerData });
  renderPlannerBtn();
  connectPlannerIfNeeded();
  const urlBoard = new URLSearchParams(location.search).get('board');
  const savedBoard = urlBoard || localStorage.getItem(LS.board);
  if (savedBoard) {
    // Firebase SDK 以 defer 載入，等待就緒後再連線
    const tryConnect = (n) => {
      if (typeof firebase !== 'undefined') connectCloud(savedBoard, true);
      else if (n > 0) setTimeout(() => tryConnect(n - 1), 300);
      else setCloudUI('error', '雲端元件載入失敗');
    };
    tryConnect(30);
  }
  registerSW();
}

// ---------- PWA：離線可用＋新版提示 ----------
// 直接向伺服器比對版本號（略過所有快取），若仍是舊版就提供「強制更新」
function checkOnlineVersion() {
  fetch('version.json?t=' + Date.now(), { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(v => {
    if (v && v.version && v.version !== APP_VERSION) {
      toast(`有新版本 ${v.version}（目前 ${APP_VERSION}）`, '立即更新', forceUpdate, 20000);
    }
  }).catch(() => {});
}

// 清除離線快取與 Service Worker 後重新載入（不會刪除菜單與點餐資料）
async function forceUpdate() {
  try {
    if (window.caches) { const keys = await caches.keys(); await Promise.all(keys.filter(k => k.startsWith('menu-guide-')).map(k => caches.delete(k))); }
    if (navigator.serviceWorker) { const regs = await navigator.serviceWorker.getRegistrations(); await Promise.all(regs.map(r => r.unregister())); }
  } catch (e) { console.warn(e); }
  const u = new URL(location.href); u.searchParams.set('_v', Date.now()); location.replace(u.toString());
}

function registerSW() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  // 只以伺服器上的 version.json 判斷是否真的有新版，避免畫面已是新版仍跳出提示
  checkOnlineVersion();
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    // 離線快取程式一律在背景直接換新（頁面檔案本來就是網路優先），不再另外跳提示
    if (reg.waiting) reg.waiting.postMessage('SKIP_WAITING');
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w && w.addEventListener('statechange', () => { if (w.state === 'installed') w.postMessage('SKIP_WAITING'); });
    });
    setInterval(() => { reg.update().catch(() => {}); checkOnlineVersion(); }, 30 * 60 * 1000);
  }).catch(e => console.warn('SW 註冊失敗', e));
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
