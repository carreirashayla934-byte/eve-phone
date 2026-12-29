// 人设 tab as a little phone home screen (layout after the user's lover desktop): widgets on top, a 4-column app grid below.
import { h, icon, push } from '../ui.js';
import { activeChar, avatarUrl, messages } from '../store.js';
import { counts } from '../memory.js';
import { fmtTime } from '../prompt.js';
import { CharEdit } from './character.js';
import MemoryView from './memory.js';
import DiaryView from './diary.js';
import Moments from './moments.js';

const WK = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];

export default {
  id: 'persona', title: '人设', sub: 'home',
  render(el, p, { head, entry }) {
    const box = h('div.ph'); el.append(box);
    const draw = async () => {
      head.querySelector('.vh-r').replaceChildren();
      const c = await activeChar();
      if (!c) { box.replaceChildren(h('div.empty', {}, h('b', {}, '还没有人住进来'))); return; }
      const u = await avatarUrl(c);
      const av = (cls) => { const d = h('i.ph-av' + cls); if (u) d.style.backgroundImage = `url(${u})`; else d.textContent = c.name.slice(0, 1); return d; };
      const msgs = (await messages(c.id)).filter(m => m.kind !== 'sys'); const mc = await counts(c.id);
      const last = msgs[msgs.length - 1];
      const days = Math.max(1, Math.ceil((Date.now() - (c.createdAt || Date.now())) / 86400000));
      const now = new Date();
      const lastTxt = last ? (last.role === 'user' ? '你：' : '') + (last.kind === 'ticket' ? '[转账]' : String(last.content).split(/\s*\/\/\s*/)[0]) : '还没说过话';
      const app = (ic, name, fn) => h('button.ph-app', { onclick: fn }, h('span.ph-box.glass', {}, icon(ic, 28)), h('span.ph-name', {}, name));
      box.replaceChildren(
        // wide: who lives here + days together
        h('button.ph-w.ph-wide.glass', { onclick: () => push(CharEdit, { id: c.id }) },
          h('div.ph-top', {}, av('.lg'), h('div.ph-id', {}, h('b', {}, c.name), c.enName ? h('em', {}, c.enName) : null), h('small', {}, 'TOGETHER')),
          h('div.ph-num', {}, h('b', {}, String(days)), h('span', {}, '天')),
          h('div.ph-foot', {}, h('span', {}, lastTxt), h('em', {}, c.mode === 'offline' ? '线下' : '线上'))),
        h('div.ph-row', {},
          // small: status
          h('div.ph-w.ph-sq.ph-on.glass', {}, h('div.ph-onav', {}, av(''), h('i.ph-dot')), h('b', {}, c.mood || '——'),
            h('div.ph-pills', {}, h('span.ph-pill', {}, c.doing || '在等你'), last ? h('span.ph-pill.dk', {}, fmtTime(last.at)) : null)),
          // small: today
          h('div.ph-w.ph-sq.ph-today.glass', {}, h('div.ph-d', {}, h('b', {}, String(now.getDate())), h('span', {}, WK[now.getDay()])),
            h('p', {}, `记忆 ${mc.total} 条` + (mc.candidate ? ` · 待确认 ${mc.candidate}` : '')))),
        h('div.ph-grid', {},
          app('edit', '人设卡', () => push(CharEdit, { id: c.id })),
          app('spark', '记忆', () => push(MemoryView, { charId: c.id })),
          app('diary', '日记', () => push(DiaryView, { charId: c.id })),
          app('orbit', '动态', () => push({ ...Moments, header: undefined, title: '动态', sub: 'moments' }))));
    };
    entry.reload = draw; draw();
  },
  onResume(b, p, e) { e.reload && e.reload(); },
};
