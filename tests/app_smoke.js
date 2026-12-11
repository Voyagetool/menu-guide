/* 主程式煙霧測試：由測試用 HTML 在 app.js 之後載入，結果寫入 #testResults */
(function () {
  const out = []; let pass = 0, fail = 0;
  const ok = (c, n, x) => { if (c) { pass++; out.push('PASS ' + n); } else { fail++; out.push('FAIL ' + n + ' ' + (x !== undefined ? JSON.stringify(x) : '')); } };
  const finish = () => {
    (window.__errs || []).forEach(e => { fail++; out.push('JSERROR ' + e); });
    const pre = document.createElement('pre'); pre.id = 'testResults';
    pre.textContent = `TOTAL pass=${pass} fail=${fail}\n` + out.join('\n');
    document.body.appendChild(pre);
  };
  setTimeout(async () => {
    try {
      ok(document.querySelectorAll('.shop-tab').length === 4 && !!document.querySelector('.head-cta'), '餐廳頁籤 4 間＋標題區新增餐廳按鈕');
      ok(document.querySelectorAll('.item-card').length === 111, '花丸菜單 111 道', document.querySelectorAll('.item-card').length);
      ok(document.querySelectorAll('.cat-group-title').length > 1, '分類群組標題');
      // 點餐
      const first = curShop().items[0].id;
      modItemQty(first, 1); modItemQty(first, 1);
      ok(state.carts.hanamaru[first] === 2, '加點兩份');
      ok(!document.getElementById('grandJpy') && /¥352/.test(document.getElementById('shopSubJpy').textContent), '已移除全程總計／本店 ¥352', document.getElementById('shopSubJpy').textContent);
      // 出示店員
      showOrderToStaff();
      ok(!document.getElementById('showMask').classList.contains('hidden'), '出示店員開啟');
      ok(/ふたつ/.test(document.getElementById('showBody').textContent), '數量日文ふたつ');
      closeShow();
      // 忌口
      toggleDiet('beef');
      selectShop('bouya');
      ok(document.querySelectorAll('.item-card.avoid').length > 10, '燒肉店牛肉標示', document.querySelectorAll('.item-card.avoid').length);
      toggleHideAvoid();
      const shown = document.querySelectorAll('.item-card').length;
      ok(shown < curShop().items.length, '隱藏忌口', shown);
      toggleHideAvoid();
      ok(/牛肉/.test(buildDietCard().jp), '忌口日文卡');
      // 分頁
      switchSubTab('phrase');
      ok(document.querySelectorAll('#commonPhraseList .phrase-card').length === 14, '通用句子 14 張');
      ok(/2人です/.test(document.getElementById('commonPhraseList').textContent), '人數句子');
      switchSubTab('summary');
      selectShop('hanamaru'); switchSubTab('summary');
      ok(!document.getElementById('allShopsSummary') && /含稅合計/.test(document.getElementById('billBox').textContent) && /¥352/.test(document.getElementById('billBox').textContent), '本店結帳明細', document.getElementById('billBox').textContent.slice(0, 80));
      setShopBudget('300');
      ok(!document.getElementById('shopBudgetBox').classList.contains('hidden') && /超出/.test(document.getElementById('shopBudgetStatus').textContent), '單店預算超出提示');
      setShopBudget('');
      ok(document.getElementById('shopBudgetBox').classList.contains('hidden'), '清空單店預算');
      switchSubTab('menu');
      // 日期與時間
      selectShop('hanamaru');
      pickDate('2026-12-20');
      document.getElementById('hourSel').value = '18'; saveVisitTime();
      ok(state.schedules.hanamaru.date === '2026-12-20' && state.schedules.hanamaru.min === '00', '日期與 24H 時間', state.schedules.hanamaru);
      ok(document.querySelectorAll('#hourSel option').length === 25 && document.querySelectorAll('#minSel option').length === 13, '時分選單');
      // 匯入：貼上 Gemini JSON 新增餐廳
      openImportModal('new');
      switchImpTab('paste');
      document.getElementById('rawMenuText').value = '```json\n{"shop":{"name":"🍜 一蘭 新宿","area":"新宿","hours":"24h"},"items":[{"cat":"","jp":"ラーメン","zh":"天然豚骨拉麵","inc":980,"tags":["pork"]},{"cat":"","jp":"生ビール","zh":"生啤酒","inc":600},{"cat":"","jp":"替玉","zh":"加麵","inc":210}],"phrases":[{"jp":"麺かためで","zh":"麵硬一點"}],"guides":["先在販賣機買券"]}\n```';
      previewParse();
      ok(parsedPreview.length === 3, '預覽 3 道', parsedPreview.length);
      ok(parsedPreview[0].cat === '🍜 麵類' && parsedPreview[1].cat === '🍺 酒類', '匯入自動歸類', parsedPreview.map(x => x.cat));
      confirmImportMenu();
      ok(state.shops.length === 5 && curShop().name === '🍜 一蘭 新宿', '新增第 5 間店');
      ok(curShop().phrases.length === 1 && curShop().guides.length === 1, '帶入句子與攻略');
      // 更新模式：覆蓋並保留數量
      modItemQty(curShop().items[0].id, 1);
      openImportModal('update');
      document.querySelector('input[name="mergeType"][value="replace"]').checked = true;
      document.getElementById('rawMenuText').value = '| ラーメン | 天然豚骨拉麵 | 1,080円 |';
      previewParse();
      confirmImportMenu();
      const c = state.carts[activeShopId];
      ok(curShop().items.length === 1 && Object.values(c)[0] === 1 && curShop().items[0].inc === 1080, '覆蓋後保留已點數量與新價格', { items: curShop().items, c });
      // 設定
      openSettingsModal(); stepPax(1); saveSettings();
      ok(state.pax === 3 && !document.getElementById('setRate'), '設定儲存（預設人數）');
      // 每間餐廳各自的人數與匯率／幣別
      const before = curShop().pax; stepShopPax(2);
      ok(curShop().pax === before + 2 && document.getElementById('shopPaxLabel').textContent === String(before + 2), '本店人數個別設定');
      const other = state.shops.find(s => s.id !== activeShopId);
      ok(other.pax !== curShop().pax, '其他餐廳人數不受影響');
      setShopCurrency('KRW');
      ok(shopCur(curShop()) === 'KRW' && /₩/.test(document.querySelector('.item-card .price-jpy').textContent), '幣別改韓元顯示 ₩');
      setShopRate('0.025');
      ok(curShop().rate === 0.025, '本店匯率個別設定');
      ok(!document.querySelector('#moreMenu [onclick="openGeminiSettings()"]'), '選單已移除 Gemini API');
      // 儲存
      const saved = JSON.parse(localStorage.getItem('mg_state_v3'));
      ok(saved && saved.shops.length === 5, 'localStorage 已儲存');
      // 單筆
      openItemModal(); document.getElementById('mZh').value = '黑板限定'; document.getElementById('mInc').value = '500'; saveSingleItem();
      ok(curShop().items[0].zh === '黑板限定', '單筆新增');
      // 國別・城市
      ok(document.title === '旅遊點餐攻略', '分頁標題', document.title);
      ok(!document.getElementById('coverBox').classList.contains('hidden'), '封面圖顯示');
      ok(state.shops.filter(s => s.country === '日本').length === 5 || state.shops.filter(s => s.country === '日本').length === 4, '預設店家補上國家');
      setCity('江之島');
      ok(document.querySelectorAll('.shop-tab:not(.add)').length === 1 && curShop().id === 'tobiccho', '城市篩選切換到江之島', document.querySelectorAll('.shop-tab:not(.add)').length);
      setCountry('日本');
      openShopEditModal(); document.getElementById('sCountry').value = '韓國'; document.getElementById('sCity').value = '首爾'; saveShopInfo();
      ok(curShop().country === '韓國' && filterCountry === '韓國', '改國家後篩選跟著切換', filterCountry);
      setCountry('日本');
      ok(visibleShops().every(s => s.country === '日本') && curShop().country === '日本', '國家篩選');
      setShopKw('房家');
      ok(visibleShops().length === 1 && curShop().id === 'bouya', '餐廳搜尋', visibleShops().length);
      setShopKw(''); setCountry('');
      // 標題依地區變化與可編輯
      ok(document.getElementById('boardTitle').textContent === '旅遊美食・多店點餐攻略', '全部地區自動標題', document.getElementById('boardTitle').textContent);
      setCountry('日本'); setCity('東京');
      ok(document.getElementById('boardTitle').textContent === '東京美食・點餐攻略', '城市自動標題', document.getElementById('boardTitle').textContent);
      startEditTitle(); document.getElementById('boardTitle').textContent = '東京吃到飽'; finishEditTitle();
      ok(state.titles['日本|東京'] === '東京吃到飽', '編輯城市標題');
      setCity('江之島');
      ok(document.getElementById('boardTitle').textContent === '江之島美食・點餐攻略', '切城市標題跟著變');
      setCity('東京');
      ok(document.getElementById('boardTitle').textContent === '東京吃到飽', '回到東京顯示自訂標題');
      resetTitle();
      ok(!state.titles['日本|東京'], '改回自動標題');
      setCountry('');
      toggleCover();
      ok(document.getElementById('coverBox').classList.contains('hidden'), '隱藏封面');
      toggleCover();
      // 封面功能標籤可點擊
      ok(document.querySelectorAll('.cb-chip').length === 5 && [...document.querySelectorAll('.cb-chip')].every(b => b.tagName === 'BUTTON'), '封面標籤皆為按鈕');
      coverAction('diet'); ok(activeTab === 'phrase', '忌口標籤→溝通卡');
      coverAction('budget'); ok(activeTab === 'summary', '預算標籤→點餐單總覽');
      coverAction('import'); ok(!document.getElementById('importModal').classList.contains('hidden'), '匯入標籤→匯入視窗'); closeModal('importModal');
      switchSubTab('menu');
      // 溝通卡依國別切換語言
      selectShop('hanamaru'); switchSubTab('phrase');
      ok(/すみません/.test(document.getElementById('commonPhraseList').textContent) && /日文/.test(document.getElementById('commonPhraseTitle').textContent), '日本餐廳→日文溝通卡');
      openShopEditModal(); document.getElementById('sCountry').value = '韓國'; document.getElementById('sCity').value = '首爾'; saveShopInfo();
      switchSubTab('phrase');
      ok(/저기요/.test(document.getElementById('commonPhraseList').textContent) && /韓文/.test(document.getElementById('commonPhraseTitle').textContent), '改韓國→韓文溝通卡', document.getElementById('commonPhraseTitle').textContent);
      ok(/명이에요/.test(document.getElementById('commonPhraseList').textContent), '韓文人數句');
      toggleDiet('pork');
      ok(/돼지고기/.test(buildDietCard().jp), '韓文忌口卡', buildDietCard().jp);
      modItemQty(curShop().items[0].id, 1); showOrderToStaff();
      ok(/저기요, 주문할게요/.test(document.getElementById('showBody').textContent), '韓文出示店員');
      closeShow();
      openShopEditModal(); document.getElementById('sCountry').value = '泰國'; saveShopInfo(); switchSubTab('phrase');
      ok(/ขอ/.test(document.getElementById('commonPhraseList').textContent), '泰國→泰文');
      openShopEditModal(); document.getElementById('sCountry').value = '美國'; saveShopInfo(); switchSubTab('phrase');
      ok(/Excuse me/.test(document.getElementById('commonPhraseList').textContent), '美國→英文');
      openShopEditModal(); document.getElementById('sCountry').value = '日本'; document.getElementById('sCity').value = '東京'; saveShopInfo();
      toggleDiet('pork'); switchSubTab('menu');
      ok(!document.getElementById('setCap') && !document.getElementById('metaCap'), '設定視窗與標題已移除總預算');
      // 左側餐廳目錄
      ok(document.querySelectorAll('#dirList .dir-shop').length === state.shops.length && document.querySelectorAll('#dirList .dir-country').length >= 1, '目錄依國家列出全部餐廳', document.querySelectorAll('#dirList .dir-shop').length);
      pickDirShop('tobiccho');
      ok(curShop().id === 'tobiccho' && document.querySelector('#dirList .dir-shop.active').textContent.includes('とびっちょ'), '目錄點選切換餐廳');
      document.getElementById('dirSearch').value = '房家'; renderShopDir();
      ok(document.querySelectorAll('#dirList .dir-shop').length === 1, '目錄搜尋');
      document.getElementById('dirSearch').value = ''; renderShopDir();
      toggleDirCountry('日本'); ok(document.querySelectorAll('#dirList .dir-shop').length === state.shops.filter(s => shopCountry(s) !== '日本').length, '目錄收合國家'); toggleDirCountry('日本');
      selectShop('hanamaru');
      // 旅遊規劃串接（以假資料模擬 Firestore）
      const fakePlan = { id: 'plan-x', title: '東京 5 日遊', memberCount: 3, currencyCode: 'JPY', exchangeRate: 0.21, hotels: [{ city: '東京' }],
        spotTips: [
          { id: 'sg_1', category: 'food', name: '一頭買燒肉 房家', address: '上野', cuisine: 'bbq', mealType: 'dinner', visitDate: '2026-12-22', visitStartTime: '18:30', menu: [{ name: '上タン塩', price: 2000, qty: 2 }] },
          { id: 'sg_2', category: 'food', name: '一蘭 新宿', address: '新宿', cuisine: 'noodle', openStartTime: '24H', menu: [{ name: '天然とんこつラーメン', price: 980, qty: 3 }] },
          { id: 'sg_3', category: 'spot', name: '淺草寺' }
        ] };
      PlannerLink.getPlan = id => id === 'plan-x' ? fakePlan : null;
      PlannerLink.foodSpots = id => fakePlan.spotTips.filter(s => s.category === 'food');
      Object.defineProperty(PlannerLink, 'connected', { get: () => true, configurable: true });
      let pushed = null; PlannerLink.pushSpot = async (pid, sid, payload) => { pushed = { pid, sid, payload }; return {}; };
      const shopsBefore = state.shops.length;
      state.plannerLink = { room: 'test', planId: 'plan-x', auto: true };
      const r = syncFromPlanner(true);
      ok(r.added + r.updated === 2 && state.shops.length === shopsBefore + r.added && state.shops.filter(s => s.link).length === 2, '帶入：同名餐廳綁定、其他新增', r);
      const bouya = state.shops.find(s => s.id === 'bouya');
      ok(bouya.link && bouya.link.spotId === 'sg_1' && bouya.pax === 3 && bouya.cuisine === 'bbq' && bouya.mealType === 'dinner', '餐廳資訊帶入（人數、類別、餐別）');
      ok(state.schedules.bouya && state.schedules.bouya.date === '2026-12-22' && state.schedules.bouya.hour === '18', '用餐日期時間帶入', state.schedules.bouya);
      const ichiran = state.shops.find(s => s.link && s.link.spotId === 'sg_2');
      ok(ichiran && Object.values(state.carts[ichiran.id] || {})[0] === 3 && ichiran.hours === '24 小時', '預計點餐帶入成已點數量');
      selectShop(ichiran.id);
      const ramen = ichiran.items.find(i => i.jp === '天然とんこつラーメン');
      modItemQty(ramen.id, 1);
      await new Promise(res => setTimeout(res, 1700));
      ok(pushed && pushed.sid === 'sg_2' && pushed.payload.menu.length === 1 && pushed.payload.menu[0].qty === 4 && pushed.payload.cuisine === 'noodle', '點餐變更自動回寫旅遊規劃', pushed);
      ok(!document.getElementById('curShopLinkRow').classList.contains('hidden'), '顯示已連結旅遊規劃');
      fakePlan.spotTips[1].menu = [{ name: '天然とんこつラーメン', price: 980, qty: 1 }, { name: '替玉', price: 210, qty: 2 }];
      onPlannerData();
      ok(Object.keys(state.carts[ichiran.id]).length === 2 && ichiran.items.some(i => i.jp === '替玉'), '旅遊規劃改預計點餐後同步回來');
      state.plannerLink = null;
      selectShop('hanamaru');
      // 重複餐廳比對與合併
      ok(shopNameScore({ name: '🍣 根室花丸（新宿店）' }, { name: '迴轉壽司 根室花丸' }) >= 0.6, '相似度：根室花丸');
      ok(shopNameScore({ name: '🍜 五代目 花山烏冬', fullName: '五代目 花山うどん（銀座店／日本橋店）' }, { name: '五代目 花山うどん 銀座店' }) >= 0.6, '相似度：花山烏冬／うどん');
      ok(shopNameScore({ name: '🍢権八', fullName: '権八 西麻布 (Gonpachi Nishi-Azabu)' }, { name: '權八 西麻布' }) >= 0.75, '相似度：権八／權八');
      ok(shopNameScore({ name: '🥩 一頭買燒肉 房家' }, { name: '和牛一頭燒肉 房家 大塚店' }) >= 0.75, '相似度：中間多字也能配對');
      ok(shopNameScore({ name: '🍣 根室花丸（新宿店）' }, { name: '旋轉壽司 根室花丸 明治安田新宿ビル店' }) >= 0.75, '相似度：旋轉壽司');
      ok(shopNameScore({ name: 'HARBS 麻布台之丘店' }, { name: 'HARBS LUMINE EST 新宿店' }) < 0.6, '相似度：不同分店不合併');
      // 模擬舊版已帶入、和攻略重複的旅遊規劃餐廳
      fakePlan.spotTips.push({ id: 'sg_9', category: 'food', name: '迴轉壽司 根室花丸', address: '2 Chome-1-1 Nishishinjuku, Shinjuku City, Tokyo', openStartTime: '11:00', openEndTime: '22:00', cuisine: 'sushi', mealType: 'lunch', menu: [{ name: 'サーモン', price: 319, qty: 1 }] });
      state.shops.push({ id: 'tp_sg_9', name: '迴轉壽司 根室花丸', fullName: '迴轉壽司 根室花丸', country: '日本', city: '社區：歌舞伎町', items: [], guides: [], phrases: [], link: { planId: 'plan-x', spotId: 'sg_9', sig: '' } });
      state.plannerLink = { room: 'test', planId: 'plan-x', auto: false };
      const hanaCartBefore = JSON.stringify(state.carts.hanamaru || {});
      syncFromPlanner(false);
      const tpHana = state.shops.find(s => s.id === 'tp_sg_9');
      ok(tpHana && tpHana.city === '東京' && /Tokyo/.test(tpHana.area), '旅遊規劃店：城市依地址修正為東京', tpHana && tpHana.city);
      const pairs = findDuplicatePairs();
      ok(pairs.some(p => p.g.id === 'hanamaru' && p.t.id === 'tp_sg_9'), '找出重複配對', pairs.map(p => [p.g.name, p.t.name]));
      openDupModal();
      ok(!document.getElementById('dupModal').classList.contains('hidden') && document.querySelectorAll('.dup-pair').length === pairs.length, '整理重複視窗');
      document.querySelectorAll('.dup-chk').forEach((c, i) => { c.checked = pairs[i].t.id === 'tp_sg_9'; });
      confirmMergeDuplicates();
      const hana = state.shops.find(s => s.id === 'hanamaru');
      ok(!state.shops.some(s => s.id === 'tp_sg_9') && hana.link.spotId === 'sg_9' && /Tokyo/.test(hana.area) && hana.hours === '11:00–22:00' && hana.cuisine === 'sushi', '合併：保留攻略、套用旅遊規劃資訊', { area: hana.area, hours: hana.hours });
      ok(hana.items.length === 111 && JSON.stringify(state.carts.hanamaru || {}) === hanaCartBefore, '合併：攻略菜單與點餐保留');
      syncFromPlanner(false);
      ok(!state.shops.some(s => s.link && s.link.spotId === 'sg_9' && s.id !== 'hanamaru'), '合併後再同步不會重新新增');
      // 新帶入時自動綁定同名攻略店，且保留攻略點餐
      fakePlan.spotTips.push({ id: 'sg_10', category: 'food', name: '江の島 とびっちょ 本店', address: 'Enoshima, Fujisawa', menu: [{ name: 'しらす丼', price: 1500, qty: 1 }] });
      const tobiCart = JSON.stringify(state.carts.tobiccho || {});
      state.shops.find(s => s.id === 'tobiccho').link = undefined;
      const nShops = state.shops.length;
      syncFromPlanner(false);
      const tobi = state.shops.find(s => s.id === 'tobiccho');
      ok(state.shops.length === nShops && tobi.link && tobi.link.spotId === 'sg_10' && (tobiCart === '{}' || JSON.stringify(state.carts.tobiccho) === tobiCart), '新帶入自動綁定同名攻略店並保留點餐');
      state.plannerLink = null;
      selectShop('hanamaru');
      // 點餐單 → 旅遊規劃餐費同步狀態與補寫回
      state.plannerLink = { room: 'test', planId: 'plan-x', auto: true };
      selectShop('bouya'); switchSubTab('summary');
      ok(/旅遊規劃/.test(document.getElementById('billBox').textContent) && document.querySelector('.tp-bill'), '點餐單顯示旅遊規劃同步狀態');
      pushed = null; state.shops.find(s => s.id === 'bouya').link.sig = 'stale';
      await pushAllDirty();
      ok(pushed && pushed.sid === 'sg_1' && pushed.payload.menu.length > 0, '未同步的點餐自動補寫回旅遊規劃', pushed && pushed.sid);
      state.plannerLink = null; switchSubTab('menu');
      // 菜單價格含稅／未稅事後調整
      selectShop('hanayama');
      const hy = curShop(), it0 = hy.items[0], listed = it0.inc;
      openShopEditModal(); document.getElementById('sPriceMode').value = 'ex'; document.getElementById('sTaxRate').value = '10'; previewTaxMode();
      ok(/含稅/.test(document.getElementById('sTaxPreview').textContent), '含稅預覽');
      saveShopInfo();
      ok(it0.ex === listed && it0.inc === Math.round(listed * 1.1) && hy.priceMode === 'ex', '改為未稅價：整份菜單加 10%', it0);
      openShopEditModal(); document.getElementById('sPriceMode').value = 'inc'; saveShopInfo();
      ok(it0.inc === listed && hy.priceMode === 'inc', '改回含稅價：還原', it0);
      openShopEditModal(); document.getElementById('sTaxRate').value = '8'; saveShopInfo();
      ok(it0.inc === listed && it0.ex === Math.round(listed / 1.08), '稅率改 8%', it0);
      openShopEditModal(); document.getElementById('sTaxRate').value = '10'; saveShopInfo();
      selectShop('hanamaru');
      // 版本
      ok(document.getElementById('appVersionTag').textContent === APP_VERSION, '版本標籤');
      ok(typeof Cloud.connect === 'function', '雲端模組');
      localStorage.clear();
    } catch (e) { fail++; out.push('ERROR ' + e.message + '\n' + e.stack); }
    finish();
  }, 400);
})();
