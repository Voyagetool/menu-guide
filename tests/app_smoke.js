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
  setTimeout(() => {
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
      // 版本
      ok(document.getElementById('appVersionTag').textContent === APP_VERSION, '版本標籤');
      ok(typeof Cloud.connect === 'function', '雲端模組');
      localStorage.clear();
    } catch (e) { fail++; out.push('ERROR ' + e.message + '\n' + e.stack); }
    finish();
  }, 400);
})();
