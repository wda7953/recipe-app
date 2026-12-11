#!/usr/bin/env node
// 把 200_Reference 底下多個主題資料夾轉成 recipe-app/data.json
// 每個主題（collection）= 一個資料夾，一則內容 = 一個 .md（唯一資料來源）
// 加主題只要在 COLLECTIONS 加一行 + 建對應資料夾；加內容就改 .md 再重跑
// 用法：node recipe-app/build.js  （零相依）

const fs = require('fs');
const path = require('path');

const REF = path.join(__dirname, '..', '200_Reference');
const OUT = path.join(__dirname, 'data.json');

// 主題設定：id＝資料夾名；emoji＝目錄圖示；subField＝該主題的次分類欄位
const COLLECTIONS = [
  { id: '食譜', emoji: '🍳', dir: '食譜', subField: '分類', layout: 'gallery', catOrder: [
    '料理', '湯品', '麵包', '甜點', '飲品', '醬料調味', '料理知識',
  ] },
  { id: '精油', emoji: '🌿', dir: '精油', subField: '分類', layout: 'index', catOrder: [
    '精油圖鑑｜情緒顯化', '精油圖鑑｜木質樹脂根部', '精油圖鑑｜花草柑橘美肌', '精油圖鑑｜居家辛香熱',
    '配方｜臉部美肌', '配方｜頭髮頭皮', '配方｜身體代謝', '配方｜居家除蟲', '配方｜情緒放鬆',
    '使用清單・對照',
  ] },
  { id: '網友推薦好物', emoji: '🛍️', dir: '網友推薦好物', subField: '國家', layout: 'catalog', catOrder: [
    '台灣', '日本', '韓國', '泰國', '德國', '芬蘭', '綜合',
  ] },
  { id: '收藏', emoji: '📌', dir: '收藏', subField: '分類', layout: 'quote', catOrder: [
    '知識｜身心靈', '知識｜健康減脂', '知識｜料理飲食', '知識｜訓練',
    '好物採買', 'AI與工具', '參考雜項',
  ] },
  { id: '清單', emoji: '📋', dir: '清單', subField: '分類' },
  { id: 'Pilates', emoji: '🧘', dir: 'pilates', subField: '分類', layout: 'catalog', catOrder: [
    '師資之路', '動作知識',
  ] },
];

// 解析簡化版 YAML frontmatter（key: value 單行；值可含引號；[a, b] 當陣列）
function parseFrontmatter(raw) {
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) return { meta: {}, body: raw.trim() };
  const meta = {};
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^([^:]+):\s*(.*)$/);
    if (!kv) continue;
    let val = kv[2].trim();
    if (val.startsWith('[') && val.endsWith(']')) {
      val = val.slice(1, -1).split(',').map(s => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
    } else if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    meta[kv[1].trim()] = val;
  }
  return { meta, body: m[2].trim() };
}

function extractTitle(body) {
  const m = body.match(/^#\s+(.+)$/m);
  return m ? m[1].trim() : null;
}

// 取次分類：陣列取第一個，沒有就「其他」
function subcat(meta, field) {
  const v = meta[field];
  if (Array.isArray(v)) return v[0] || '其他';
  return v || '其他';
}

function readCollection(c) {
  const dir = path.join(REF, c.dir);
  let items = [];
  if (fs.existsSync(dir)) {
    const files = fs.readdirSync(dir).filter(f => f.endsWith('.md') && !f.includes('MOC'));
    items = files.map(f => {
      const raw = fs.readFileSync(path.join(dir, f), 'utf8');
      const { meta, body } = parseFrontmatter(raw);
      const id = path.basename(f, '.md');
      // 照片:photos/<主題>/<id>.jpg|png 存在就掛上(相對路徑)
      let photo = '';
      for (const ext of ['jpg', 'jpeg', 'png']) {
        const rel = path.join('photos', c.dir, id + '.' + ext);
        if (fs.existsSync(path.join(__dirname, rel))) { photo = rel; break; }
      }
      // 連結欄:有填 http(s) 網址時,卡片直接開此連結(不進詳情頁),給「清單」放 App 捷徑用
      const linkRaw = String(meta['連結'] || meta['link'] || '').trim();
      const link = /^https?:\/\//.test(linkRaw) ? linkRaw : '';
      // 瓶色:精油卡照悠樂芳瓶身色的圓點色(只收 #rrggbb,其餘忽略防注入)
      const dotRaw = String(meta['瓶色'] || '').trim();
      const dot = /^#[0-9a-fA-F]{6}$/.test(dotRaw) ? dotRaw : '';
      return {
        id,
        name: extractTitle(body) || id,
        sub: subcat(meta, c.subField),
        source: meta['來源'] || '',
        summary: meta.summary || '',
        photo,
        link,
        dot,
        body,
      };
    });
    const order = c.catOrder || [];
    const ci = s => { const i = order.indexOf(s); return i < 0 ? 999 : i; };
    items.sort((a, b) =>
      ci(a.sub) - ci(b.sub) ||
      String(a.sub).localeCompare(String(b.sub), 'zh-Hant') ||
      a.name.localeCompare(b.name, 'zh-Hant'));
  }
  return { id: c.id, emoji: c.emoji, subLabel: c.subField, layout: c.layout || 'manual', count: items.length, items };
}

function build() {
  const collections = COLLECTIONS.map(readCollection);
  fs.writeFileSync(OUT, JSON.stringify({ updated: new Date().toISOString().slice(0, 10), collections }, null, 2) + '\n');
  const total = collections.reduce((s, c) => s + c.count, 0);
  console.log(`已產生 ${OUT}（${collections.map(c => c.id + ' ' + c.count).join('、')}；共 ${total} 則）`);
}

build();
