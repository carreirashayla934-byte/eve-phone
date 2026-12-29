// 日历 · 纪念日 (after lover calendar): month glass card, marks from 纪念日 / his diary / home countdowns
import { h, icon, sheet, toast, input, field, toggle, confirmBox } from '../ui.js';
import { kvGet, kvSet, byIndex, all } from '../db.js';

const K = 'calendarEvents';
const pad = n => String(n).padStart(2, '0');
export const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const WK = ['日', '一', '二', '三', '四', '五', '六'];
const MON = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];

// next occurrence (days from today) of an event; yearly repeats
export function daysUntil(e, from = new Date()) {
  const t0 = new Date(from); t0.setHours(0, 0, 0, 0);
  const [y, m, d] = e.date.split('-').map(Number);
  let t = new Date(y, m - 1, d);
  if (e.yearly) { t = new Date(t0.getFullYear(), m - 1, d); if (t < t0) t = new Date(t0.getFullYear() + 1, m - 1, d); }
  return Math.round((t - t0) / 864e5);
}
// for the prompt: dates within the next 7 days (and today)
export async function upcomingText() {
  const ev = (await kvGet(K, [])) || [];
  const near = ev.map(e => ({ e, n: daysUntil(e) })).filter(x => x.n >= 0 && x.n <= 7).sort((a, b) => a.n - b.n);
  if (!near.length) return '';
  return '【近期的日子】\n' + near.map(({ e, n }) => `· ${n === 0 ? '今天' : n === 1 ? '明天' : n + '天后'}（${e.date.slice(5).replace('-', '月')}日）：${e.text}${e.yearly ? '（每年）' : ''}`).join('\n');
}

export default {
  id: 'calendar', title: '日历', sub: 'calendar',
  render(el, { charId }, { head }) {
    const box = h('div.wrap.cal'); el.append(box);
    const now = new Date(); let y = now.getFullYear(), m = now.getMonth(), sel = dayKey(now);
    const plus = h('button.glass', { 'aria-label': '加个日子', onclick: () => edit({ date: sel }) }, icon('plus'));
    head.querySelector('.vh-r')?.append(plus);

    const edit = (e) => {
      const isNew = !e.id; const f = {};
      const yr = toggle(!!e.yearly, v => { f.yearly = v; }); f.yearly = !!e.yearly;
      const s = sheet(isNew ? '记一个日子' : '这个日子', h('div', {},
        field('是什么', f.text = input(e.text || '', '')),
        field('哪一天', f.date = input(e.date || sel, '', 'date')),
        h('label.field.row', {}, h('span.fl', {}, '每年都提醒'), yr)), {
        actions: [
          isNew ? h('button.btn.ghost', { onclick: () => s.close() }, '取消')
            : h('button.btn.ghost', { onclick: async () => { if (!(await confirmBox('删掉这个日子？', '删除', true))) return; await kvSet(K, ((await kvGet(K, [])) || []).filter(x => x.id !== e.id)); s.close(); draw(); } }, icon('trash', 16)),
          h('button.btn.dark', { onclick: async () => {
            const text = f.text.value.trim(), date = f.date.value; if (!text || !date) return toast('写上名字和日期');
            const list = ((await kvGet(K, [])) || []).filter(x => x.id !== e.id);
            list.push({ id: e.id || 'e' + Date.now().toString(36), text, date, yearly: f.yearly });
            await kvSet(K, list); sel = date; const d = new Date(date); y = d.getFullYear(); m = d.getMonth(); s.close(); draw();
          } }, '好')] });
    };

    async function marks() {
      const out = {}; const add = (k, it) => (out[k] ||= []).push(it);
      for (const e of (await kvGet(K, [])) || []) {
        if (e.yearly) { const [, mm, dd] = e.date.split('-'); add(`${y}-${mm}-${dd}`, { kind: 'day', text: e.text, e }); }
        else add(e.date, { kind: 'day', text: e.text, e });
      }
      if (charId) for (const d of await byIndex('diary', 'charId', charId)) add(dayKey(new Date(d.at)), { kind: 'diary', text: d.title || '日记' });
      for (const it of ((await kvGet('homeLayout', [])) || [])) if (it.t === 'countdown' && it.date) add(it.date, { kind: 'cd', text: it.label || '倒数日' });
      return out;
    }

    async function draw() {
      const mk = await marks();
      const first = new Date(y, m, 1), days = new Date(y, m + 1, 0).getDate(), today = dayKey(new Date());
      const cells = [];
      for (let i = 0; i < first.getDay(); i++) cells.push(h('i.cal-blank'));
      for (let d = 1; d <= days; d++) {
        const k = `${y}-${pad(m + 1)}-${pad(d)}`; const ms = mk[k] || [];
        cells.push(h('button.cal-d' + (k === today ? '.today' : '') + (k === sel ? '.sel' : '') + (ms.some(x => x.kind === 'day') ? '.has' : ''),
          { onclick: () => { sel = k; draw(); } }, h('span', {}, d), ms.length ? h('em', {}, ...ms.slice(0, 3).map(x => h('i.' + x.kind))) : null));
      }
      const card = h('section.cal-card.glass', {},
        h('div.cal-h', {},
          h('button.cal-nav', { 'aria-label': '上个月', onclick: () => { if (--m < 0) { m = 11; y--; } draw(); } }, icon('back', 18)),
          h('div.cal-t', {}, h('b', {}, pad(m + 1)), h('small', {}, `${MON[m]} · ${y}`)),
          h('button.cal-nav.r', { 'aria-label': '下个月', onclick: () => { if (++m > 11) { m = 0; y++; } draw(); } }, icon('back', 18))),
        h('div.cal-wk', {}, ...WK.map(w => h('span', {}, w))),
        h('div.cal-grid', {}, ...cells));

      const items = mk[sel] || [];
      const sd = new Date(sel);
      const dayCard = h('section.cal-day.glass', {},
        h('div.cal-dh', {}, h('b', {}, `${sd.getMonth() + 1}月${sd.getDate()}日`), h('small', {}, '星期' + WK[sd.getDay()])),
        ...(items.length ? items.map(x => h('button.cal-row', { onclick: () => x.e && edit(x.e) },
          h('i.' + x.kind), h('span', {}, x.text), h('small', {}, x.kind === 'day' ? (x.e.yearly ? '每年' : '纪念日') : x.kind === 'diary' ? '日记' : '倒数日')))
          : [h('div.cal-none', {}, '这天没有记着什么')]));

      const ev = (await kvGet(K, [])) || [];
      const next = ev.map(e => ({ e, n: daysUntil(e) })).filter(x => x.n >= 0).sort((a, b) => a.n - b.n).slice(0, 4);
      const upc = next.length ? h('section.cal-up', {}, ...next.map(({ e, n }) => h('button.cal-up-i.glass', { onclick: () => edit(e) },
        h('b', {}, n === 0 ? '今天' : n), n ? h('small', {}, 'DAYS') : null, h('span', {}, e.text)))) : null;

      box.replaceChildren(card, dayCard, upc || '');
    }
    draw();
  },
};
