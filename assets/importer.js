/* =========================================================
   importer.js — 菜單解析引擎
   - 文字／Markdown 表格／CSV／Gemini JSON 解析
   - Excel (.xlsx) 純瀏覽器解壓
   - PDF 文字擷取（pdf.js，按需載入）
   - Gemini API：PDF／照片直接辨識、翻譯、歸類
   - 關鍵字自動歸類與飲食標籤偵測
   ========================================================= */
(function (global) {
  'use strict';

  // ---------- 飲食標籤定義（忌口卡與自動標示共用） ----------
  const DIET_DEFS = [
    { key: 'beef',      zh: '牛肉',       jp: '牛肉',           re: /牛(?!乳)|ビーフ|カルビ|ハラミ|ユッケ|ホルモン|和牛|ミノ|ギアラ|センマイ|牛舌/ },
    { key: 'pork',      zh: '豬肉',       jp: '豚肉',           re: /豚|ポーク|とんかつ|トンカツ|チャーシュー|叉焼|ベーコン|ハム(?!ス)|角煮|豬|焼売|餃子|ぎょうざ|ギョーザ/ },
    { key: 'chicken',   zh: '雞肉',       jp: '鶏肉',           re: /鶏|鳥|チキン|唐揚|からあげ|つくね|親子|手羽|雞|ささみ/ },
    { key: 'seafood',   zh: '海鮮魚類',   jp: '魚介類',         re: /魚|鮪|まぐろ|マグロ|サーモン|鮭|さば|鯖|いか|イカ|烏賊|たこ|タコ|蛸|うに|ウニ|雲丹|いくら|イクラ|貝|ほたて|帆立|あなご|穴子|うなぎ|鰻|ぶり|鰤|はまち|たい|鯛|ひらめ|えんがわ|しらす|明太|たらこ|数の子|海鮮|刺身|寿司|鮨|握り|軍艦|鮪|魷|章魚|鮭|鯛|鰻|海膽|干貝|蛤|牡蠣|かき|カキ|ねぎとろ|ネギトロ|とろ|トロ|赤身|中落|あじ|鯵|いわし|鰯|さんま|秋刀魚|かつお|鰹/ },
    { key: 'shellfish', zh: '蝦蟹甲殼類', jp: 'えび・かに（甲殻類）', re: /えび|海老|エビ|かに|蟹|カニ|蝦|甲殼|ずわい|毛ガニ|伊勢/ },
    { key: 'raw',       zh: '生食',       jp: '生もの',         re: /刺身|寿司|鮨|握り|軍艦|ユッケ|たたき|カルパッチョ|生魚片|生食|刺し|生(?!ビール|ジョッキ|中|ビ|啤|姜|薑|しょうが|クリーム|奶油|麺|麵|そば|ハム|地|ラム|活|菜|煎|炒)|月見|卵黄|生卵|いくら|うに|ねぎとろ|握壽司|生魚|生蛋/ },
    { key: 'spicy',     zh: '辣',         jp: '辛いもの',       re: /辛|キムチ|唐辛子|ラー油|担々|坦々|麻婆|辣|ピリ|激|チゲ|コチュジャン|ハバネロ/ },
    { key: 'wasabi',    zh: '山葵（芥末）', jp: 'わさび',        re: /わさび|ワサビ|山葵|つんつん|芥末/ },
    { key: 'alcohol',   zh: '酒精',       jp: 'お酒（アルコール）', re: /ビール|ハイボール|サワー|ワイン|焼酎|梅酒|日本酒|冷酒|熱燗|清酒|酎ハイ|チューハイ|サケ|啤酒|調酒|sake|beer|wine/i },
    { key: 'egg',       zh: '蛋',         jp: '卵',             re: /卵|玉子|たまご|タマゴ|蛋|月見|オムレツ|オム|茶碗蒸|親子|温玉|半熟|卵黄|マヨ|美乃滋/ },
    { key: 'dairy',     zh: '奶製品',     jp: '乳製品',         re: /チーズ|乳|ミルク|バター|クリーム|起司|奶|ヨーグルト|ラテ|グラタン|ドリア/ },
    { key: 'cilantro',  zh: '香菜',       jp: 'パクチー',       re: /パクチー|香菜|コリアンダー|シャンツァイ/ }
  ];

  // ---------- 自動歸類關鍵字（順序即優先度） ----------
  const CATEGORY_RULES = [
    { cat: '🍺 酒類',       re: /ビール|ハイボール|サワー|ワイン|焼酎|梅酒|日本酒|冷酒|熱燗|酎ハイ|チューハイ|サングリア|カクテル|啤酒|調酒|清酒/ },
    { cat: '🥤 飲料',       re: /ジュース|ソフトドリンク|コーラ|ウーロン茶|烏龍茶|緑茶|紅茶|コーヒー|珈琲|ラテ|ティー|ミルク(?!レープ)|ラムネ|カルピス|ジンジャー|水$|飲料|咖啡|果汁|可樂|ドリンク/ },
    { cat: '🍰 甜點',       re: /デザート|アイス|ケーキ|パフェ|プリン|ミルクレープ|タルト|あんみつ|わらび餅|団子|だんご|ソフトクリーム|シャーベット|甜點|冰淇淋|蛋糕|布丁|最中|大福|かき氷|パンケーキ/ },
    { cat: '🍣 壽司・刺身', re: /寿司|鮨|握り|軍艦|刺身|手巻|細巻|太巻|巻$|巻（|ちらし|壽司|生魚片|いなり|稲荷/ },
    { cat: '🍜 麵類',       re: /ラーメン|らーめん|拉麺|そば|蕎麦|うどん|饂飩|つけ麺|冷麺|素麺|そうめん|焼きそば|ちゃんぽん|パスタ|スパゲッティ|麺|麵|拉麵|烏龍麵|蕎麥/ },
    { cat: '🍚 飯類・丼', re: /丼|ご飯|ごはん|ライス|飯|カレー|定食|茶漬|おにぎり|雑炊|ぞうすい|リゾット|オムライス|チャーハン|炒飯|釜めし|ビビンバ|クッパ/ },
    { cat: '🍤 炸物',       re: /天ぷら|天婦羅|てんぷら|唐揚|からあげ|フライ|カツ|揚げ|コロッケ|ポテト|天$|炸/ },
    { cat: '🥩 燒肉・肉類', re: /カルビ|ロース|ハラミ|タン|ホルモン|焼肉|焼き肉|ステーキ|ハンバーグ|焼き鳥|焼鳥|串|つくね|手羽|角煮|しゃぶ|すき焼|和牛|牛|豚|鶏|燒肉|牛排|雞|豬/ },
    { cat: '🍲 湯品・鍋物', re: /汁|スープ|鍋|おでん|豚汁|味噌汁|みそ汁|湯$|湯品|火鍋|チゲ/ },
    { cat: '🥗 小菜・前菜', re: /サラダ|漬|小鉢|枝豆|前菜|冷奴|お通し|キムチ|ナムル|酢の物|おひたし|沙拉|小菜|茶碗蒸|玉子焼|だし巻/ }
  ];
  const GENERIC_CATS = /^(常規菜單|匯入分類|自訂分類|未分類|その他|其他|單品|メニュー|menu|)$/i;

  const REC_LABELS = ['🏆 殿堂必點', '🔥 超人氣', '⭐ 老饕激推', '一般定番'];

  function detectRec(str) {
    if (/必點|招牌|冠軍|No\.?1|殿堂|第一名|一番人気|名物/i.test(str)) return '🏆 殿堂必點';
    if (/超人氣|人氣|人気|大人気/.test(str)) return '🔥 超人氣';
    if (/推薦|激推|限定|おすすめ|オススメ|お勧め/.test(str)) return '⭐ 老饕激推';
    return '一般定番';
  }

  function detectTags(it) {
    const text = [it.jp, it.zh, it.note, it.cat, it.sub, it.ro].filter(Boolean).join(' ');
    return DIET_DEFS.filter(d => d.re.test(text)).map(d => d.key);
  }

  function classifyCategory(it) {
    const text = [it.jp, it.zh, it.sub].filter(Boolean).join(' ');
    for (const r of CATEGORY_RULES) if (r.re.test(text)) return r.cat;
    return null;
  }

  function hasKana(str) { return /[\u3040-\u30ff]/.test(str); }

  // ---------- 單筆正規化 ----------
  function toInt(v) {
    if (typeof v === 'number') return Math.round(v);
    const n = parseInt(String(v || '').replace(/[^0-9.]/g, ''), 10);
    return isNaN(n) ? 0 : n;
  }

  function normalizeItem(x, idx) {
    let inc = toInt(x.inc ?? x.price_inc ?? x.priceInc ?? x.price);
    let ex = toInt(x.ex ?? x.price_ex ?? x.priceEx);
    if (!inc && ex) inc = Math.round(ex * 1.1);
    if (!ex && inc) ex = Math.round(inc / 1.1);
    const jp = String(x.jp || x.name_jp || x.ja || x.japanese || x.zh || '').trim();
    const zh = String(x.zh || x.name_zh || x.chinese || x.jp || '').trim();
    const cat = String(x.cat || x.category || '').trim() || '未分類';
    const item = {
      cat,
      sub: String(x.sub || cat).trim(),
      rec: REC_LABELS.includes(x.rec) ? x.rec : (x.rec ? detectRec(String(x.rec)) : '一般定番'),
      jp: jp || `品項${idx + 1}`,
      zh: zh || jp || `品項${idx + 1}`,
      ro: String(x.ro || x.romaji || '').trim(),
      ex, inc,
      note: String(x.note || x.desc || x.description || '').trim()
    };
    if (Array.isArray(x.tags) && x.tags.length) {
      const valid = DIET_DEFS.map(d => d.key);
      item.tags = x.tags.map(t => String(t).toLowerCase().trim()).filter(t => valid.includes(t));
    }
    return item;
  }

  // 將「未分類／常規菜單」等籠統分類依關鍵字自動歸類
  function autoClassify(items, force) {
    return items.map(it => {
      if (force || GENERIC_CATS.test(it.cat || '')) {
        const c = classifyCategory(it);
        if (c) return Object.assign({}, it, { cat: c, sub: it.sub && !GENERIC_CATS.test(it.sub) ? it.sub : c });
      }
      return it;
    });
  }

  // ---------- JSON 容錯：清理從網頁複製時常混入的字元 ----------
  // 不換行空白（nbsp）、全形空白、零寬字元、BOM、結尾多餘逗號、// 註解
  function cleanJsonText(s) {
    return String(s || '')
      .replace(/^\uFEFF/, '')
      .replace(/[\u00a0\u2007\u202f\u3000]/g, ' ')
      .replace(/[\u200b-\u200d\u2060\uFEFF]/g, '')
      .replace(/^\s*\/\/.*$/gm, '')
      .replace(/,\s*([}\]])/g, '$1');
  }

  function tryParseJson(s) {
    if (!s || !/[{[]/.test(s)) return null;
    const attempts = [
      s,
      cleanJsonText(s),
      cleanJsonText(s).replace(/[“”„‟＂]/g, '"').replace(/[‘’]/g, "'")
    ];
    for (const a of attempts) {
      try { return JSON.parse(a); } catch (e) { /* 換下一種清理方式 */ }
      // 前後若夾雜說明文字，只取第一個 { 到最後一個 }
      const f = a.indexOf('{'), l = a.lastIndexOf('}');
      if (f >= 0 && l > f) { try { return JSON.parse(a.slice(f, l + 1)); } catch (e) { } }
      const fa = a.indexOf('['), la = a.lastIndexOf(']');
      if (fa >= 0 && la > fa) { try { return JSON.parse(a.slice(fa, la + 1)); } catch (e) { } }
    }
    return null;
  }

  // 取出所有 ```json 區塊（Gemini 長菜單常分成好幾段回覆）
  function splitJsonBlocks(text) {
    const t = String(text || '');
    const blocks = [];
    let lastEnd = 0;
    for (const m of t.matchAll(/```[a-zA-Z]*\s*([\s\S]*?)(?:```|$)/g)) {
      // ``` 區塊之外的文字（例如先貼的截斷內容）也要保留
      const outside = t.slice(lastEnd, m.index);
      if (/[{[]/.test(outside) && /"\w+"\s*:/.test(outside)) blocks.push(outside);
      if (/[{[]/.test(m[1])) blocks.push(m[1]);
      lastEnd = m.index + m[0].length;
    }
    if (blocks.length) {
      const tail = t.slice(lastEnd);
      if (/[{[]/.test(tail) && /"\w+"\s*:/.test(tail)) blocks.push(tail);
      return blocks;
    }
    // 沒有 ``` 標記時，依最外層 { … } 切開（連續貼上好幾段 JSON 的情況）
    const s = cleanJsonText(t), parts = [];
    let depth = 0, start = -1, inStr = false, esc = false;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"' || ch === '\n') inStr = false; continue; }
      if (ch === '"') inStr = true;
      else if (ch === '{') { if (depth === 0) start = i; depth++; }
      else if (ch === '}' && depth > 0) { depth--; if (depth === 0) parts.push(s.slice(start, i + 1)); }
    }
    return parts.length > 1 ? parts : [t];
  }

  function extractJson(text) {
    for (const b of splitJsonBlocks(text)) { const j = tryParseJson(b); if (j) return j; }
    return tryParseJson(text);
  }

  // 回覆被截斷或格式壞掉時，逐一找出完整的 { … } 物件救回菜色
  function isItemLike(o) {
    const hasName = o.jp || o.zh || o.name_jp || o.name_zh;
    const hasPrice = ['inc', 'ex', 'price', 'price_inc', 'priceInc', 'cat', 'category'].some(k => k in o);
    return { hasName, hasPrice, item: !!(hasName && hasPrice) };
  }

  // 把「寫到一半」的最後一筆補成完整物件：丟掉最後不完整的欄位再補上 }
  function repairPartialObject(s, start) {
    let region = s.slice(start);
    const cut = region.slice(1).search(/\{|\n\s*```/);
    if (cut >= 0) region = region.slice(0, cut + 1);
    const lines = region.split('\n');
    for (let k = lines.length - 1; k >= 1; k--) {
      const cand = lines.slice(0, k).join('\n').replace(/,\s*$/, '') + '\n}';
      try { const o = JSON.parse(cand); if (o && typeof o === 'object') return o; } catch (e) { }
    }
    return null;
  }

  function salvageJson(text) {
    const s = cleanJsonText(text).replace(/[“”„‟＂]/g, '"');
    const items = [], phrases = [], guides = [];
    let shop = null, partial = null, lastClose = -1;
    const stack = [];
    let inStr = false, esc = false;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
        else if (ch === '\n') inStr = false; // JSON 字串不會跨行：遇到換行代表字串被截斷
        continue;
      }
      if (ch === '"') inStr = true;
      else if (ch === '{') stack.push(i);
      else if (ch === '}' && stack.length) {
        const start = stack.pop();
        let o = null;
        try { o = JSON.parse(s.slice(start, i + 1)); } catch (e) { continue; }
        if (!o || typeof o !== 'object' || Array.isArray(o.items)) continue;
        lastClose = i;
        const k = isItemLike(o);
        if (k.item) items.push(o);
        else if (o.jp && !k.hasPrice) phrases.push(o);
        else if (!shop && (o.name || o.fullName) && !k.hasName) shop = o;
      }
    }
    // 最後一筆寫到一半被截斷：只要品名與價格已完整就救回
    for (let j = stack.length - 1; j >= 0; j--) {
      const o = repairPartialObject(s, stack[j]);
      if (o && isItemLike(o).item && ('inc' in o || 'ex' in o || 'price' in o)) {
        if (!items.some(x => x.jp === o.jp && x.zh === o.zh)) { items.push(o); partial = o; }
        break;
      }
    }
    const gm = s.match(/"guides"\s*:\s*(\[[^\]]*\])/);
    if (gm) { try { guides.push(...JSON.parse(gm[1])); } catch (e) { } }
    if (!items.length) return null;
    const r = parseJsonMenu({ shop, items: dedupeItems(items), phrases, guides });
    r.truncated = stack.length > 0 && Math.max(...stack) > lastClose;
    r.partialItem = partial ? (partial.jp || partial.zh) : '';
    r.lastItem = r.items.length ? r.items[r.items.length - 1].jp : '';
    return r;
  }

  // 同一道菜（日文＋中文＋價格相同）只留一筆，避免接續貼上時重複
  function dedupeItems(list) {
    const seen = new Set();
    return list.filter(it => {
      const key = `${it.jp || ''}|${it.zh || ''}|${it.inc ?? it.ex ?? it.price ?? ''}`;
      if (seen.has(key)) return false;
      seen.add(key); return true;
    });
  }

  // 合併多段 JSON 的結果
  function mergeMenus(list) {
    const out = { items: [], shop: null, phrases: [], guides: [] };
    list.forEach(r => {
      out.items.push(...r.items);
      if (!out.shop && r.shop && (r.shop.name || r.shop.fullName)) out.shop = r.shop;
      (r.phrases || []).forEach(p => { if (!out.phrases.some(x => x.jp === p.jp)) out.phrases.push(p); });
      (r.guides || []).forEach(g => { if (!out.guides.includes(g)) out.guides.push(g); });
    });
    out.items = dedupeItems(out.items);
    return out;
  }

  // 解析 Gemini 或其他來源的 JSON 結構 → { items, shop, phrases, guides, backup }
  function parseJsonMenu(data) {
    if (!data) return null;
    if (data && Array.isArray(data.shops) && data.carts !== undefined) return { backup: data };
    let items = [], shop = null, phrases = [], guides = [];
    if (Array.isArray(data)) items = data;
    else if (Array.isArray(data.items)) {
      items = data.items; shop = data.shop || null;
      phrases = Array.isArray(data.phrases) ? data.phrases : [];
      guides = Array.isArray(data.guides) ? data.guides : [];
    } else if (Array.isArray(data.menu)) items = data.menu;
    else if (Array.isArray(data.categories)) {
      // 另一種常見格式：{ categories: [{ name, items: [] }] }
      data.categories.forEach(c => (c.items || []).forEach(i => items.push(Object.assign({ cat: c.name || c.cat }, i))));
      shop = data.shop || null;
    } else return null;
    return {
      items: items.map(normalizeItem),
      shop,
      phrases: phrases.filter(p => p && p.jp).map(p => ({ jp: String(p.jp), zh: String(p.zh || ''), ro: String(p.ro || '') })),
      guides: guides.map(String).filter(Boolean)
    };
  }

  // ---------- 一般文字／Markdown／CSV 解析（沿用 V2 引擎並強化） ----------
  function smartParseMenuText(text, taxRule) {
    const lines = String(text || '').split(/\r?\n/);
    const results = [];
    let currentCat = '常規菜單';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      if (/^\|?[\s\-:|]+\|?$/.test(line)) continue; // 表格分隔線

      const priceMatches = [...line.matchAll(/(?:[¥￥]\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]{2,6}))|(?:([0-9]{1,3}(?:,[0-9]{3})+|[0-9]{2,6})\s*(?:円|yen|JPY))/gi)];
      const nums = priceMatches.map(m => parseInt((m[1] || m[2]).replace(/,/g, ''), 10)).filter(n => n >= 50 && n <= 100000);

      if (nums.length === 0) {
        if (line.includes(',') || line.includes('\t') || line.includes('|')) {
          const cols = line.replace(/^\||\|$/g, '').split(/\t|\||,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(s => s.replace(/^"|"$/g, '').trim());
          const numCols = cols.filter(c => /^[0-9]{2,6}$/.test(c.replace(/,/g, ''))).map(c => parseInt(c.replace(/,/g, ''), 10)).filter(n => n >= 50);
          if (numCols.length > 0 && !/品名|編號|日文|名稱|価格/.test(cols[0])) nums.push(...numCols);
          else continue;
        } else {
          if (line.length <= 42 && !/^[(（]?註/.test(line) && !line.includes('日文品名')) {
            currentCat = line.replace(/^[#*・•\-【\[]+\s*|[】\]]+$/g, '').replace(/^(?:[一二三四五六七八九十]+|[0-9０-９]+)[、.．)）]\s*/, '').trim() || currentCat;
          }
          continue;
        }
      }

      let ex = 0, inc = 0;
      if (nums.length >= 2 && Math.abs(nums[1] / nums[0] - 1.1) < 0.06) { ex = nums[0]; inc = nums[1]; }
      else if (nums.length >= 2 && Math.abs(nums[0] / nums[1] - 1.1) < 0.06) { inc = nums[0]; ex = nums[1]; }
      else {
        const p = nums[0];
        const isEx = (taxRule === 'ex' && !/含稅|税込/.test(line)) || /税抜|未稅|本体/.test(line);
        if (isEx) { ex = p; inc = Math.round(p * 1.1); } else { inc = p; ex = Math.round(p / 1.1); }
      }

      let jp = '', zh = '', note = '';
      if (line.includes('|') || line.includes('\t') || (line.split(',').length >= 3)) {
        const sep = line.includes('|') ? /\|/ : (line.includes('\t') ? /\t/ : /,(?=(?:[^"]*"[^"]*")*[^"]*$)/);
        const parts = line.replace(/^\||\|$/g, '').split(sep).map(s => s.replace(/^"|"$/g, '').trim()).filter(Boolean);
        const textParts = parts.filter(p => !/^(?:[¥￥]?\s*[0-9,]+(?:\s*円)?|[0-9]+)$/.test(p) && !/^[¥￥][0-9,]+.*[0-9,]+/.test(p) && !/^\(?(税込|税抜|含稅|未稅)/.test(p));
        if (!textParts.length) continue;
        if (/日文|品名|^項目$|^名稱$/.test(textParts[0])) continue;
        if (hasKana(textParts[0]) || !textParts[1] || !hasKana(textParts[1])) { jp = textParts[0]; zh = textParts[1] || textParts[0]; }
        else { zh = textParts[0]; jp = textParts[1]; }
        note = textParts.slice(2).join('｜');
      } else {
        const clean = line.replace(/^[•・\-*0-9.)\s]+/, '');
        const firstPriceIdx = clean.search(/(?:[¥￥]\s*[0-9,]+|[0-9,]+\s*円)/);
        let leftPart = firstPriceIdx > 0 ? clean.slice(0, firstPriceIdx) : clean;
        let rightPart = firstPriceIdx > 0 ? clean.slice(firstPriceIdx) : '';
        leftPart = leftPart.replace(/[：:|｜—\-…\.]+$/, '').trim();
        rightPart = rightPart.replace(/^(?:[¥￥]?\s*[0-9,]+\s*円?(?:\s*[（(][^）)]*[0-9,]+[^）)]*[）)])?\s*[—\-｜|/]*\s*)/, '').replace(/^※\s*/, '').trim();

        const colonSplit = leftPart.split(/[：:]/);
        if (colonSplit.length >= 2) { jp = colonSplit[0].trim(); zh = colonSplit.slice(1).join('：').trim(); }
        else {
          const m = leftPart.match(/^(.+?)[（(](.+?)[）)](.*)$/);
          if (m) {
            const p1 = m[1].trim(), p2 = m[2].trim(), p3 = m[3].trim();
            if (hasKana(p1) && !hasKana(p2)) { jp = p1; zh = p2; if (p3) note = p3; }
            else if (!hasKana(p1) && hasKana(p2)) { zh = p1; jp = p2; if (p3) note = p3; }
            else { jp = leftPart; zh = p2; }
          } else { jp = leftPart; zh = leftPart; }
        }
        if (rightPart) note = note ? `${note}｜${rightPart}` : rightPart;
      }
      if (!jp && !zh) continue;
      results.push({ cat: currentCat, sub: currentCat.slice(0, 12), rec: detectRec(line), jp: jp || zh, zh: zh || jp, ro: '', ex, inc, note });
    }
    return results;
  }

  // 任意文字入口：先試 JSON（含多段合併與截斷救援），再退回一般文字解析
  function parseAnyText(text, taxRule) {
    const t = String(text || '').trim();
    if (!t) return { items: [] };
    const looksJson = /[{[]/.test(t) && /"(jp|zh|items|inc|shops)"\s*:/.test(t);
    if (/[{[]/.test(t)) {
      const blocks = splitJsonBlocks(t);
      const results = [];
      let failed = 0;
      for (const b of blocks) {
        const r = parseJsonMenu(tryParseJson(b));
        if (r && r.backup) return r;
        if (r && r.items.length) results.push(r); else if (/[{[]/.test(b)) failed++;
      }
      if (!results.length && blocks.length === 1) {
        const r = parseJsonMenu(tryParseJson(t));
        if (r && r.backup) return r;
        if (r && r.items.length) results.push(r);
      }
      if (results.length && !failed) {
        const m = mergeMenus(results);
        if (results.length > 1) m.warning = `已合併 ${results.length} 段 JSON，共 ${m.items.length} 道菜。`;
        return m;
      }
      if (looksJson) {
        const s = salvageJson(t);
        if (s && s.items.length) {
          if (s.truncated) {
            const last = s.lastItem;
            s.continuePrompt = `你的回覆在「${last}」這道菜${s.partialItem ? '寫到一半' : '之後'}就中斷了。請從「${last}」的下一道開始，繼續輸出剩下的菜色，用同樣格式輸出一個完整的 JSON 物件（只需要 items）。如果還是太長，每次最多 40 道，等我說「繼續」再給下一批。`;
            s.warning = `Gemini 的回覆在第 ${s.items.length} 道「${last}」${s.partialItem ? '寫到一半' : '之後'}就中斷了（回覆太長被截斷），目前已先救回 ${s.items.length} 道。請按「複製續寫指令」貼給 Gemini，再把它的新回覆接著貼在文字框最後面，會自動合併並去除重複。`;
          } else {
            s.warning = `部分 JSON 格式不完整，已救回並合併 ${s.items.length} 道菜，請檢查預覽是否齊全。`;
          }
          return s;
        }
        return { items: [], warning: '偵測到 JSON，但找不到完整的菜色資料。請確認複製到的是 Gemini 回覆中從 { 開頭到 } 結尾的完整內容。' };
      }
    }
    return { items: smartParseMenuText(t, taxRule) };
  }

  // ---------- Excel (.xlsx) 純瀏覽器解析 ----------
  async function parseXlsxBuffer(buf) {
    const bytes = new Uint8Array(buf);
    const view = new DataView(buf);
    const entries = {};
    let i = 0;
    while (i < bytes.length - 30) {
      if (view.getUint32(i, true) === 0x04034b50) {
        const method = view.getUint16(i + 8, true);
        const compSize = view.getUint32(i + 18, true);
        const nameLen = view.getUint16(i + 26, true);
        const extraLen = view.getUint16(i + 28, true);
        const name = new TextDecoder().decode(bytes.slice(i + 30, i + 30 + nameLen));
        const dataStart = i + 30 + nameLen + extraLen;
        const compData = bytes.slice(dataStart, dataStart + compSize);
        if (name === 'xl/sharedStrings.xml' || name.startsWith('xl/worksheets/sheet')) {
          if (method === 0) entries[name] = new TextDecoder().decode(compData);
          else if (method === 8 && typeof DecompressionStream !== 'undefined') {
            const ds = new DecompressionStream('deflate-raw');
            const w = ds.writable.getWriter(); w.write(compData); w.close();
            entries[name] = new TextDecoder().decode(await new Response(ds.readable).arrayBuffer());
          }
        }
        i = dataStart + compSize;
      } else i++;
    }
    const shared = [];
    if (entries['xl/sharedStrings.xml']) {
      const doc = new DOMParser().parseFromString(entries['xl/sharedStrings.xml'], 'application/xml');
      doc.querySelectorAll('si').forEach(si => shared.push(Array.from(si.querySelectorAll('t')).map(t => t.textContent).join('')));
    }
    const sheetKey = Object.keys(entries).find(k => k.startsWith('xl/worksheets/sheet1.')) || Object.keys(entries).find(k => k.startsWith('xl/worksheets/sheet'));
    if (!sheetKey) return '';
    const sDoc = new DOMParser().parseFromString(entries[sheetKey], 'application/xml');
    const lines = [];
    sDoc.querySelectorAll('row').forEach(r => {
      const vals = [];
      r.querySelectorAll('c').forEach(c => {
        const t = c.getAttribute('t'); const v = c.querySelector('v'); const is = c.querySelector('is t');
        let val = '';
        if (t === 's' && v) val = shared[parseInt(v.textContent, 10)] || '';
        else if (is) val = is.textContent; else if (v) val = v.textContent;
        if (val !== '') vals.push(val.trim());
      });
      if (vals.length === 1) lines.push(vals[0]);
      else if (vals.length >= 2) lines.push('| ' + vals.join(' | ') + ' |');
    });
    return lines.join('\n');
  }

  // ---------- PDF 文字擷取（按需載入 pdf.js） ----------
  const PDFJS_URL = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
  const PDFJS_WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  let pdfjsPromise = null;
  function loadPdfJs() {
    if (global.pdfjsLib) return Promise.resolve(global.pdfjsLib);
    if (!pdfjsPromise) {
      pdfjsPromise = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = PDFJS_URL;
        s.onload = () => { global.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER; resolve(global.pdfjsLib); };
        s.onerror = () => { pdfjsPromise = null; reject(new Error('PDF 解析元件載入失敗，請確認網路連線')); };
        document.head.appendChild(s);
      });
    }
    return pdfjsPromise;
  }

  async function extractPdfText(file) {
    const lib = await loadPdfJs();
    const pdf = await lib.getDocument({ data: await file.arrayBuffer() }).promise;
    const out = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const tc = await page.getTextContent();
      const rows = [];
      tc.items.forEach(it => {
        if (!it.str || !it.str.trim()) return;
        const x = it.transform[4], y = it.transform[5];
        let row = rows.find(r => Math.abs(r.y - y) < 3);
        if (!row) { row = { y, parts: [] }; rows.push(row); }
        row.parts.push({ x, w: it.width || 0, s: it.str });
      });
      rows.sort((a, b) => b.y - a.y);
      rows.forEach(r => {
        r.parts.sort((a, b) => a.x - b.x);
        let line = '', lastEnd = null;
        r.parts.forEach(pt => {
          if (lastEnd !== null) line += (pt.x - lastEnd > 18) ? ' | ' : (pt.x - lastEnd > 2 ? ' ' : '');
          line += pt.s; lastEnd = pt.x + pt.w;
        });
        out.push(line.trim());
      });
      out.push('');
    }
    return { text: out.join('\n'), pages: pdf.numPages };
  }

  // ---------- Gemini ----------
  const GEMINI_PROMPT = `你是日本餐廳菜單整理助理。請閱讀我提供的菜單（PDF 或照片），整理成「旅遊點餐攻略」可匯入的 JSON。

規則：
1. 只輸出一個 JSON 物件（可放在 \`\`\`json 程式碼區塊內），不要其他說明文字。
2. 每道菜一筆：jp 保留菜單上的「原文」名稱（日本填日文、韓國填韓文、泰國填泰文…，店員看得懂的寫法），zh 翻成繁體中文台灣用語，ro 附羅馬拼音（英文或越南文等拉丁字母菜單可留空）。
3. cat 為中文大分類，優先沿用菜單原本的分類（例：握壽司、拉麵、燒肉、炸物、小菜、甜點、飲料、酒類）；沒有分類就依菜色自行歸類，同類菜色放在一起。
4. 價格（日圓整數）：inc 為含稅價、ex 為未稅價。菜單只寫未稅（税抜／本体価格）時 inc = 四捨五入(ex × 1.1)；只寫含稅（税込）時 ex = 四捨五入(inc ÷ 1.1)；看不到價格填 0。
5. note 用繁體中文簡短說明份量、主要食材、口味或注意事項（例：2貫、偏辣、含生蛋、可選麵條）。
6. tags 從這些英文代碼挑選適用的（可多選）：beef, pork, chicken, seafood, shellfish, raw, spicy, wasabi, alcohol, egg, dairy, cilantro。
7. rec：菜單標示おすすめ／人気／名物／限定／No.1 的，依程度填「🏆 殿堂必點」「🔥 超人氣」「⭐ 老饕激推」，其餘填「一般定番」。
8. shop 填店名、country（國家，繁體中文，例：日本）、city（城市或地區，繁體中文，例：東京、大阪、京都）、分店、營業時間、稅金說明（看得到才填，國家與城市可依店名判斷）；phrases 提供 3–5 句這家店點餐實用的當地語言句子（jp 欄放當地語言原文）（如麵的硬度、飯量、辣度、加點方式）；guides 列出點餐注意事項（如低消、點餐方式、用餐時間限制）。
9. 一次最多輸出 40 道菜。菜單超過 40 道時請分批：每批都是一個格式完整、可以單獨解析的 JSON 物件（shop、phrases、guides 只放在第一批），每批結尾告訴我「還有幾道」，等我說「繼續」再輸出下一批，不要在中途截斷。
10. note 盡量簡短（20 字內），沒有標籤就省略 tags 欄位，減少輸出長度。

輸出格式：
{
  "shop": { "name": "", "fullName": "", "country": "", "city": "", "area": "", "hours": "", "taxNote": "" },
  "items": [
    { "cat": "", "jp": "", "zh": "", "ro": "", "inc": 0, "ex": 0, "note": "", "tags": [], "rec": "一般定番" }
  ],
  "phrases": [ { "jp": "", "zh": "", "ro": "" } ],
  "guides": [ "" ]
}`;

  const GEMINI_SCHEMA = {
    type: 'OBJECT',
    properties: {
      shop: { type: 'OBJECT', properties: { name: { type: 'STRING' }, fullName: { type: 'STRING' }, country: { type: 'STRING' }, city: { type: 'STRING' }, area: { type: 'STRING' }, hours: { type: 'STRING' }, taxNote: { type: 'STRING' } } },
      items: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            cat: { type: 'STRING' }, jp: { type: 'STRING' }, zh: { type: 'STRING' }, ro: { type: 'STRING' },
            inc: { type: 'INTEGER' }, ex: { type: 'INTEGER' }, note: { type: 'STRING' },
            tags: { type: 'ARRAY', items: { type: 'STRING' } }, rec: { type: 'STRING' }
          },
          required: ['cat', 'jp', 'zh', 'inc']
        }
      },
      phrases: { type: 'ARRAY', items: { type: 'OBJECT', properties: { jp: { type: 'STRING' }, zh: { type: 'STRING' }, ro: { type: 'STRING' } } } },
      guides: { type: 'ARRAY', items: { type: 'STRING' } }
    },
    required: ['items']
  };

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(',')[1]);
      r.onerror = () => reject(r.error);
      r.readAsDataURL(file);
    });
  }

  function guessMime(file) {
    if (file.type) return file.type;
    const ext = file.name.split('.').pop().toLowerCase();
    return { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', heic: 'image/heic' }[ext] || 'application/octet-stream';
  }

  async function callGemini(key, model, body) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = (data.error && data.error.message) || `HTTP ${res.status}`;
      const err = new Error(msg); err.status = res.status; throw err;
    }
    const parts = (((data.candidates || [])[0] || {}).content || {}).parts || [];
    return parts.map(p => p.text || '').join('');
  }

  // files: File[]（PDF／圖片），extraText: 額外補充文字
  async function geminiParseFiles(files, key, model, extraText) {
    const total = files.reduce((s, f) => s + f.size, 0);
    if (total > 18 * 1024 * 1024) throw new Error('檔案合計超過 18MB，請分批上傳或先壓縮照片');
    const parts = [];
    for (const f of files) parts.push({ inline_data: { mime_type: guessMime(f), data: await fileToBase64(f) } });
    parts.push({ text: GEMINI_PROMPT + (extraText ? `\n\n補充說明：${extraText}` : '') });
    const base = { contents: [{ role: 'user', parts }] };
    let text;
    try {
      text = await callGemini(key, model, Object.assign({}, base, { generationConfig: { temperature: 0.2, responseMimeType: 'application/json', responseSchema: GEMINI_SCHEMA } }));
    } catch (e) {
      // 部分模型不支援 responseSchema，改用一般 JSON 模式重試
      if (e.status === 400 && /schema|response_schema|responseSchema|mime/i.test(e.message)) {
        text = await callGemini(key, model, Object.assign({}, base, { generationConfig: { temperature: 0.2, responseMimeType: 'application/json' } }));
      } else throw e;
    }
    const parsed = parseAnyText(text);
    if (!parsed || !parsed.items || !parsed.items.length) throw new Error('Gemini 沒有回傳可辨識的菜色，請確認檔案內容是菜單');
    return parsed;
  }

  async function listGeminiModels(key) {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((data.error && data.error.message) || `HTTP ${res.status}`);
    return (data.models || [])
      .filter(m => (m.supportedGenerationMethods || []).includes('generateContent') && /gemini/i.test(m.name))
      .map(m => ({ id: m.name.replace(/^models\//, ''), label: m.displayName || m.name }));
  }

  global.MenuImporter = {
    DIET_DEFS, CATEGORY_RULES, REC_LABELS, GEMINI_PROMPT,
    detectRec, detectTags, classifyCategory, autoClassify, normalizeItem,
    extractJson, parseJsonMenu, smartParseMenuText, parseAnyText, salvageJson, cleanJsonText,
    parseXlsxBuffer, extractPdfText, geminiParseFiles, listGeminiModels, hasKana
  };
})(window);
