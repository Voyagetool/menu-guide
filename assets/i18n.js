/* =========================================================
   i18n.js — 溝通卡多語言（依餐廳國別自動切換）
   每個語言包含：14 句通用點餐句子、人數句、點餐開場與數量說法、
   「請給我這個」、合計、忌口／過敏卡、朗讀語音代碼
   ========================================================= */
(function (global) {
  'use strict';

  // 國家 → 語言（未列出的國家一律用英文）
  const LANG_BY_COUNTRY = {
    '日本': 'ja',
    '韓國': 'ko', '南韓': 'ko',
    '泰國': 'th',
    '越南': 'vi',
    '台灣': 'zh', '臺灣': 'zh', '香港': 'zh', '澳門': 'zh', '中國': 'zh'
  };

  // 通用句子的中文意思（所有語言共用，第 3 句為人數句）
  const PHRASE_ZH = [
    '不好意思，我要點餐', '請給我這個（手指菜單）', '__PAX__', '請問推薦什麼？', '大概要等多久？',
    '有英文或中文菜單嗎？', '請給我水', '請給我小盤子', '這是什麼？', '麻煩結帳',
    '可以刷卡嗎？', '可以分開付嗎？', '可以外帶嗎？', '謝謝招待，很好吃（離開時說）'
  ];

  const COUNT_JA = ['', 'ひとつ', 'ふたつ', 'みっつ', 'よっつ', 'いつつ', 'むっつ', 'ななつ', 'やっつ', 'ここのつ'];
  const PAX_JA_RO = ['', 'Hitori desu', 'Futari desu', 'Sannin desu', 'Yonin desu', 'Gonin desu', 'Rokunin desu', 'Shichinin desu', 'Hachinin desu', 'Kyūnin desu', 'Jūnin desu'];
  const NUM_KO = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
  const NUM_KO_RO = ['', 'han', 'du', 'se', 'ne', 'daseot', 'yeoseot', 'ilgop', 'yeodeol', 'ahop', 'yeol'];
  const NUM_TH_RO = ['', 'nueng', 'song', 'sam', 'si', 'ha', 'hok', 'chet', 'paet', 'kao', 'sip'];

  const LANGS = {
    ja: {
      name: '日文', tts: 'ja-JP',
      phrases: [
        ['すみません、注文お願いします', 'Sumimasen, chūmon onegaishimasu'],
        ['これをください', 'Kore o kudasai'],
        null,
        ['おすすめは何ですか？', 'Osusume wa nan desu ka?'],
        ['待ち時間はどのくらいですか？', 'Machi-jikan wa dono kurai desu ka?'],
        ['英語か中国語のメニューはありますか？', 'Eigo ka Chūgokugo no menyū wa arimasu ka?'],
        ['お水をください', 'Omizu o kudasai'],
        ['取り皿をください', 'Torizara o kudasai'],
        ['これは何ですか？', 'Kore wa nan desu ka?'],
        ['お会計お願いします', 'Okaikei onegaishimasu'],
        ['カードは使えますか？', 'Kādo wa tsukaemasu ka?'],
        ['別々に払えますか？', 'Betsubetsu ni haraemasu ka?'],
        ['持ち帰りできますか？', 'Mochikaeri dekimasu ka?'],
        ['ごちそうさまでした', 'Gochisōsama deshita']
      ],
      pax: n => [`${n}人です`, PAX_JA_RO[n] || `${n}-nin desu`],
      count: q => (q < 10 ? COUNT_JA[q] : `${q}こ`),
      greet: 'すみません、注文をお願いします。',
      orderLine(items) { return this.greet + items.map(([n, q]) => `${n}を${this.count(q)}`).join('、') + '、お願いします。'; },
      thisPlease(q) { return `これを${this.count(q)}ください`; },
      total: (n, m, taxNote) => `合計 ${n} 点・${m}${taxNote ? '（税込）' : ''}`,
      foods: { beef: '牛肉', pork: '豚肉', chicken: '鶏肉', seafood: '魚介類', shellfish: 'えび・かに（甲殻類）', raw: '生もの', spicy: '辛いもの', wasabi: 'わさび', alcohol: 'お酒（アルコール）', egg: '卵', dairy: '乳製品', cilantro: 'パクチー' },
      sep: '・',
      diet: (f, allergy) => allergy
        ? `すみません、私は「${f}」のアレルギーがあります。入っている料理を教えてください。`
        : `すみません、私は「${f}」が食べられません。この料理に入っていますか？`,
      noWasabi: 'わさび抜きでお願いします。'
    },

    ko: {
      name: '韓文', tts: 'ko-KR',
      phrases: [
        ['저기요, 주문할게요', 'Jeogiyo, jumunhalgeyo'],
        ['이거 주세요', 'Igeo juseyo'],
        null,
        ['추천 메뉴가 뭐예요?', 'Chucheon menyu-ga mwoyeyo?'],
        ['얼마나 기다려야 해요?', 'Eolmana gidaryeoya haeyo?'],
        ['영어나 중국어 메뉴 있어요?', 'Yeongeo-na junggugeo menyu isseoyo?'],
        ['물 좀 주세요', 'Mul jom juseyo'],
        ['앞접시 좀 주세요', 'Apjeopsi jom juseyo'],
        ['이건 뭐예요?', 'Igeon mwoyeyo?'],
        ['계산해 주세요', 'Gyesanhae juseyo'],
        ['카드 돼요?', 'Kadeu dwaeyo?'],
        ['따로 계산할 수 있어요?', 'Ttaro gyesanhal su isseoyo?'],
        ['포장 돼요?', 'Pojang dwaeyo?'],
        ['잘 먹었습니다', 'Jal meogeotseumnida']
      ],
      pax: n => (n <= 10 ? [`${NUM_KO[n]} 명이에요`, `${NUM_KO_RO[n]} myeong-ieyo`] : [`${n}명이에요`, `${n} myeong-ieyo`]),
      count: q => (q <= 10 ? `${NUM_KO[q]} 개` : `${q}개`),
      greet: '저기요, 주문할게요.',
      orderLine(items) { return this.greet + ' ' + items.map(([n, q]) => `${n} ${this.count(q)}`).join(', ') + ' 주세요.'; },
      thisPlease(q) { return `이거 ${this.count(q)} 주세요`; },
      total: (n, m) => `합계 ${n}개 · ${m}`,
      foods: { beef: '소고기', pork: '돼지고기', chicken: '닭고기', seafood: '해산물', shellfish: '새우·게(갑각류)', raw: '날음식(회)', spicy: '매운 음식', wasabi: '와사비', alcohol: '술(알코올)', egg: '달걀', dairy: '유제품', cilantro: '고수' },
      sep: '·',
      diet: (f, allergy) => allergy
        ? `저는 ${f} 알레르기가 있어요. 들어간 음식을 알려 주세요.`
        : `저는 ${f} 못 먹어요. 이 음식에 들어가 있나요?`,
      noWasabi: '와사비는 빼 주세요.'
    },

    th: {
      name: '泰文', tts: 'th-TH',
      phrases: [
        ['ขอโทษ ขอสั่งอาหารหน่อย', 'Khor thot, khor sang ahan noi'],
        ['ขออันนี้', 'Khor an nii'],
        null,
        ['มีเมนูแนะนำไหม', 'Mii menu nae-nam mai?'],
        ['ต้องรอนานไหม', 'Tong ror nan mai?'],
        ['มีเมนูภาษาอังกฤษหรือภาษาจีนไหม', 'Mii menu phasa angkrit rue phasa jiin mai?'],
        ['ขอน้ำเปล่าหน่อย', 'Khor nam plao noi'],
        ['ขอจานเล็กหน่อย', 'Khor jaan lek noi'],
        ['นี่คืออะไร', 'Nii khue arai?'],
        ['เช็คบิลด้วย', 'Check bin duay'],
        ['จ่ายด้วยบัตรได้ไหม', 'Jai duay bat dai mai?'],
        ['แยกจ่ายได้ไหม', 'Yaek jai dai mai?'],
        ['ห่อกลับบ้านได้ไหม', 'Hor klap baan dai mai?'],
        ['อร่อยมาก ขอบคุณ', 'Aroi mak, khop khun']
      ],
      pax: n => [`มา ${n} คน`, `Maa ${NUM_TH_RO[n] || n} khon`],
      count: q => `${q} จาน`,
      greet: 'ขอโทษ ขอสั่งอาหารหน่อย',
      orderLine(items) { return this.greet + ' ' + items.map(([n, q]) => `${n} ${this.count(q)}`).join(' ') + ' ขอบคุณ'; },
      thisPlease(q) { return `ขออันนี้ ${this.count(q)}`; },
      total: (n, m) => `รวม ${n} รายการ · ${m}`,
      foods: { beef: 'เนื้อวัว', pork: 'เนื้อหมู', chicken: 'ไก่', seafood: 'อาหารทะเล', shellfish: 'กุ้งและปู', raw: 'อาหารดิบ', spicy: 'อาหารเผ็ด', wasabi: 'วาซาบิ', alcohol: 'แอลกอฮอล์', egg: 'ไข่', dairy: 'ผลิตภัณฑ์นม', cilantro: 'ผักชี' },
      sep: ', ',
      diet: (f, allergy) => allergy
        ? `ฉันแพ้ ${f} ช่วยบอกหน่อยว่าอาหารไหนมี`
        : `ฉันกิน ${f} ไม่ได้ อาหารนี้มีไหม`,
      noWasabi: 'ไม่ใส่วาซาบิ'
    },

    vi: {
      name: '越南文', tts: 'vi-VN',
      phrases: [
        ['Xin lỗi, cho tôi gọi món', ''],
        ['Cho tôi cái này', ''],
        null,
        ['Bạn gợi ý món nào?', ''],
        ['Phải đợi bao lâu?', ''],
        ['Có thực đơn tiếng Anh hoặc tiếng Trung không?', ''],
        ['Cho tôi nước lọc', ''],
        ['Cho tôi cái đĩa nhỏ', ''],
        ['Cái này là gì?', ''],
        ['Tính tiền giúp tôi', ''],
        ['Trả bằng thẻ được không?', ''],
        ['Trả riêng được không?', ''],
        ['Mang về được không?', ''],
        ['Ngon lắm, cảm ơn!', '']
      ],
      pax: n => [`Chúng tôi có ${n} người`, ''],
      count: q => `${q} phần`,
      greet: 'Xin lỗi, cho tôi gọi món:',
      orderLine(items) { return this.greet + ' ' + items.map(([n, q]) => `${this.count(q)} ${n}`).join(', ') + '. Cảm ơn!'; },
      thisPlease(q) { return `Cho tôi ${this.count(q)} này`; },
      total: (n, m) => `Tổng ${n} phần · ${m}`,
      foods: { beef: 'thịt bò', pork: 'thịt heo', chicken: 'thịt gà', seafood: 'hải sản', shellfish: 'tôm cua', raw: 'đồ sống', spicy: 'đồ cay', wasabi: 'wasabi', alcohol: 'rượu bia', egg: 'trứng', dairy: 'sữa', cilantro: 'rau mùi (ngò)' },
      sep: ', ',
      diet: (f, allergy) => allergy
        ? `Tôi bị dị ứng với ${f}. Vui lòng cho tôi biết món nào có.`
        : `Tôi không ăn được ${f}. Món này có không?`,
      noWasabi: 'Không cho wasabi.'
    },

    en: {
      name: '英文', tts: 'en-US',
      phrases: [
        ["Excuse me, we'd like to order.", ''],
        ['This one, please.', ''],
        null,
        ['What do you recommend?', ''],
        ['How long is the wait?', ''],
        ['Do you have an English or Chinese menu?', ''],
        ['Could I have some water, please?', ''],
        ['Could we have some small plates?', ''],
        ['What is this?', ''],
        ['Check, please.', ''],
        ['Do you take credit cards?', ''],
        ['Can we pay separately?', ''],
        ['Can I get this to go?', ''],
        ['Thank you, it was delicious!', '']
      ],
      pax: n => [`Table for ${n}, please.`, ''],
      count: q => `× ${q}`,
      greet: "Excuse me, we'd like to order:",
      orderLine(items) { return this.greet + ' ' + items.map(([n, q]) => `${q} ${n}`).join(', ') + '. Thank you!'; },
      thisPlease: q => (q > 1 ? `${q} of this, please.` : 'This one, please.'),
      total: (n, m) => `Total ${n} items · ${m}`,
      foods: { beef: 'beef', pork: 'pork', chicken: 'chicken', seafood: 'seafood', shellfish: 'shrimp & crab (shellfish)', raw: 'raw food', spicy: 'spicy food', wasabi: 'wasabi', alcohol: 'alcohol', egg: 'eggs', dairy: 'dairy', cilantro: 'cilantro' },
      sep: ', ',
      diet: (f, allergy) => allergy
        ? `I'm allergic to ${f}. Please tell me which dishes contain them.`
        : `I can't eat ${f}. Does this dish contain any?`,
      noWasabi: 'No wasabi, please.'
    },

    zh: {
      name: '中文', tts: 'zh-TW',
      phrases: PHRASE_ZH.map(z => (z === '__PAX__' ? null : [z.replace(/（.*）$/, ''), ''])),
      pax: n => [`我們 ${n} 位`, ''],
      count: q => `${q} 份`,
      greet: '不好意思，我要點以下餐點：',
      orderLine(items) { return this.greet + items.map(([n, q]) => `${n} ${this.count(q)}`).join('、') + '，謝謝。'; },
      thisPlease(q) { return `這個請給我 ${this.count(q)}`; },
      total: (n, m) => `合計 ${n} 份・${m}`,
      foods: { beef: '牛肉', pork: '豬肉', chicken: '雞肉', seafood: '海鮮', shellfish: '蝦蟹', raw: '生食', spicy: '辣', wasabi: '芥末', alcohol: '酒精', egg: '蛋', dairy: '奶製品', cilantro: '香菜' },
      sep: '、',
      diet: (f, allergy) => allergy ? `我對「${f}」過敏，請告訴我哪些料理有含。` : `我不吃「${f}」，請問這道菜有含嗎？`,
      noWasabi: '請不要加芥末。'
    }
  };

  function langOf(country) { return LANG_BY_COUNTRY[(country || '').trim()] || (country ? 'en' : 'ja'); }

  global.I18N = { LANGS, LANG_BY_COUNTRY, PHRASE_ZH, langOf };
})(window);
