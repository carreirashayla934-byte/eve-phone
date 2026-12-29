// 自主生成: characters with autoOn message you on their own after autoMin minutes of quiet, while the app is open
import { chars, messages } from './store.js';
let iv = 0;
export function startAuto() {
  if (iv) return;
  const tick = async () => {
    await diaries();
    const { replyHeadless, isBusy } = await import('./views/chat.js');
    for (const c of await chars()) {
      if (!c.autoOn || c.mode === 'offline' || isBusy(c.id)) continue;
      const list = (await messages(c.id)).filter(m => m.kind !== 'sys');
      const last = list[list.length - 1]; if (!last) continue;
      // jitter so it doesn't land on the exact minute every time
      const wait = (c.autoMin || 60) * 60000 * (c._j || (c._j = .85 + Math.random() * .3));
      if (Date.now() - last.at < wait) continue;
      // don't stack: after his own unanswered auto message, wait twice as long before another
      const tail = list.slice(-3).filter(m => m.role === 'assistant' && m.auto).length;
      if (tail && Date.now() - last.at < wait * 2) continue;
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
