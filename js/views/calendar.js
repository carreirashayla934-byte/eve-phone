import { maskFor } from '../store.js';
// 日历 · 纪念日 (after lover calendar): month glass card, marks from 纪念日 / his diary / home countdowns
import { h, icon, sheet, toast, input, field, toggle, confirmBox } from '../ui.js';
import { kvGet, kvSet, byIndex, all, get } from '../db.js';
import { complete, profileFor } from '../api.js';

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

// ── 他的本周日程 (#10, after lover calendar-system) ── kv 'schedule:<charId>' = { weekStart, items:[{date,start,end,title,owner}] }
export function weekStart(d = new Date()) { const t = new Date(d); t.setHours(0, 0, 0, 0); t.setDate(t.getDate() - ((t.getDay() + 6) % 7)); return t; }
const weekDates = (ws) => Array.from({ length: 7 }, (_, i) => { const t = new Date(ws); t.setDate(t.getDate() + i); return dayKey(t); });
const WKC = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
const nt = t => /^\d{1,2}:\d{2}$/.test(String(t || '')) ? String(t).padStart(5, '0') : '';
export async function getSchedule(charId) {
  const s = await kvGet('schedule:' + charId, null);
  return s && s.weekStart === dayKey(weekStart()) ? s : null;
}
export async function genSchedule(char) {
  const ws = weekStart(), dates = weekDates(ws);
  const p = await profileFor('chat'); if (!p) throw new Error('还没有设置 API');
  const mask = { name: '她', ...(await maskFor(char?.id)) };
  const sys = [char.persona ? `【${char.name}的设定】\n${char.persona}` : '', char.personality ? `【性格】\n${char.personality}` : '',
    `【周日程生成】为${char.name}排这一周可执行的日程。只输出严格 JSON 数组，每项 {"date":"YYYY-MM-DD","start":"HH:MM","end":"HH:MM","title":"不超过20字","owner":"${char.name} 或 我"}。`,
    `可用日期：${dates.map((d, i) => d + WKC[i]).join('、')}。时间在 06:00–24:00，end>start，每天 3~6 项。owner 写「我」表示和${mask.name || '她'}一起的约定，其余写${char.name}。`,
    '日程要符合他的职业、作息和性格，像真实的人的一周，不要写成叙事。'].filter(Boolean).join('\n\n');
  const raw = await complete(p, [{ role: 'system', content: sys }, { role: 'user', content: '排本周日程' }], { stream: false, temperature: 0.8, max_tokens: 1600, feature: '日程' });
  let arr = []; try { arr = JSON.parse(raw.replace(/^[\s\S]*?\[/, '[').replace(/\][\s\S]*$/, ']')); } catch {}
  const items = (Array.isArray(arr) ? arr : []).map(x => ({ date: String(x.date || ''), start: nt(x.start), end: nt(x.end), title: String(x.title || '').slice(0, 24), owner: x.owner === '我' ? '我' : char.name }))
    .filter(x => dates.includes(x.date) && x.title && x.start).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  if (!items.length) throw new Error('没排出来，换个模型再试');
  await kvSet('schedule:' + char.id, { weekStart: dayKey(ws), items, at: Date.now() });
  return items;
}
// for the prompt: what he's doing now, the rest of today, and the week at a glance
export async function scheduleText(charId, userName = '她') {
  const s = await getSchedule(charId); if (!s) return '';
  const now = new Date(), today = dayKey(now), hm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const td = s.items.filter(x => x.date === today);
  const cur = td.find(x => x.start <= hm && (!x.end || x.end > hm));
  const fmt = x => `${x.start}${x.end ? '–' + x.end : ''} ${x.title}${x.owner === '我' ? `（和${userName}）` : ''}`;
  const lines = ['【你这周的日程】'];
  if (cur) lines.push('现在：' + fmt(cur));
  const rest = td.filter(x => x.start > hm); if (rest.length) lines.push('今天接下来：' + rest.map(fmt).join('；'));
  const later = s.items.filter(x => x.date > today);
  const byDay = {}; later.forEach(x => (byDay[x.date] ||= []).push(x));
  for (const [d, xs] of Object.entries(byDay).slice(0, 6)) { const i = (new Date(d).getDay() + 6) % 7; lines.push(`${WKC[i]}：${xs.map(x => x.title + (x.owner === '我' ? '（一起）' : '')).join('、')}`); }
  lines.push('按这个日程生活：被问到在干嘛时照这个说，有冲突时可以自然地改。');
  return lines.length > 2 ? lines.join('\n') : '';
}

export default {
  id: 'calendar', title: '日历', sub: 'calendar',
  render(el, { charId }, { head }) {
    const box = h('div.wrap.cal'); el.append(box);
    const now = new Date(); let y = now.getFullYear(), m = now.getMonth(), sel = dayKey(now);
    const plus = h('button.glass', { 'aria-label': '加个日子', onclick: () => edit({ date: sel }) }, icon('plus'));
    const genB = h('button.glass', { 'aria-label': '排本周日程', onclick: async () => {
      if (!charId) return; genB.disabled = true; genB.classList.add('busy'); toast('正在排这周的日程…');
      try { const c = await get('characters', charId); const it = await genSchedule(c); toast(`排好了 ${it.length} 项`); } catch (e) { toast(e.message); }
      genB.disabled = false; genB.classList.remove('busy'); draw();
    } }, icon('spark'));
    head.querySelector('.vh-r')?.append(...(charId ? [genB] : []), plus);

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
      if (charId) { const sc = await getSchedule(charId); for (const x of sc?.items || []) add(x.date, { kind: 'sch', text: x.title, x }); }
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
        ...(items.length ? items.map(x => x.kind === 'sch'
          ? h('div.cal-row.sch', {}, h('time', {}, x.x.start + (x.x.end ? '\n' + x.x.end : '')), h('span', {}, x.text), h('small', {}, x.x.owner === '我' ? '一起' : '他'))
          : h('button.cal-row', { onclick: () => x.e && edit(x.e) },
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
