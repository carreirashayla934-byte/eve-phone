// 自主生成: characters with autoOn message you on their own after autoMin minutes of quiet, while the app is open
import { chars, messages, kvGet, kvSet } from './store.js';
let iv = 0; const W = new Map();
const mins = s => { const [h, m] = (s || '').split(':').map(Number); return isNaN(h) ? null : h * 60 + (m || 0); };
function asleep(c) {
  const s = mins(c.sleepS ?? '00:30'), e = mins(c.sleepE ?? '08:00'); if (s == null || e == null || s === e) return false;
  const d = new Date(), n = d.getHours() * 60 + d.getMinutes();
  return s < e ? n >= s && n < e : n >= s || n < e;
}
export function startAuto() {
  if (iv) return;
  const tick = async () => {
    await diaries();
    const { replyHeadless, isBusy } = await import('./views/chat.js');
    for (const c of await chars()) {
      if (!c.autoOn || c.mode === 'offline' || isBusy(c.id)) continue;
      const list = (await messages(c.id)).filter(m => m.kind !== 'sys');
      const last = list[list.length - 1]; if (!last) continue;
      // 频率 高/中/低: a fresh random wait each time; quiet while he sleeps; at most autoCap times a day
      const R = { hi: [5, 15], mid: [30, 90], lo: [300, 480] }[c.autoFreq || 'mid'] || [30, 90];
      if (!W.has(c.id)) W.set(c.id, (R[0] + Math.random() * (R[1] - R[0])) * 60000);
      const wait = W.get(c.id);
      if (Date.now() - last.at < wait) continue;
      if (asleep(c)) continue;
      const day = new Date().toDateString(), cnt = (await kvGet('autoCnt:' + c.id)) || {};
      if (cnt.day === day && cnt.n >= (c.autoCap || 6)) continue;
      // don't stack: after his own unanswered auto message, wait twice as long before another
      const tail = list.slice(-3).filter(m => m.role === 'assistant' && m.auto).length;
      if (tail && Date.now() - last.at < wait * 2) continue;
      W.delete(c.id); await kvSet('autoCnt:' + c.id, { day, n: (cnt.day === day ? cnt.n : 0) + 1 });
      replyHeadless(c.id, { auto: true }).catch(() => {});
      return; // one character per tick
    }
  };
  setTimeout(() => tick().catch(() => {}), 20000);
  iv = setInterval(() => tick().catch(() => {}), 60000);
}

// every day he writes yesterday's diary by himself (if you talked), the first time the app is open that day
let diaryRun = false;
async function diaries() {
  if (diaryRun) return; const { kvGet, kvSet } = await import('./store.js');
  const today = new Date().toDateString(); if ((await kvGet('diaryAutoDay')) === today) return;
  diaryRun = true;
  try {
    const { writeDiary } = await import('./views/diary.js'); const { byIndex } = await import('./db.js');
    const y = new Date(Date.now() - 864e5), ys = y.toDateString();
    for (const c of await chars()) {
      const talked = (await messages(c.id)).some(m => m.kind !== 'sys' && new Date(m.at).toDateString() === ys);
      if (!talked) continue;
      const has = (await byIndex('diary', 'charId', c.id)).some(d => (d.day || new Date(d.at).toDateString()) === ys);
      if (!has) await writeDiary(c, y).catch(() => {});
    }
    await kvSet('diaryAutoDay', today);
  } finally { diaryRun = false; }
}
