// 自主生成: characters with autoOn message you on their own after autoMin minutes of quiet, while the app is open
import { chars, messages } from './store.js';
let iv = 0;
export function startAuto() {
  if (iv) return;
  const tick = async () => {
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
