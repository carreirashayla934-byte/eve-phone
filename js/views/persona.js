// 人设 tab: the active character as a dossier card + live status panel.
import { h, icon, push, toast } from '../ui.js';
import { activeChar, avatarUrl, messages } from '../store.js';
import { counts } from '../memory.js';
import { fmtTime } from '../prompt.js';
import { CharEdit } from './character.js';
import MemoryView from './memory.js';
import DiaryView from './diary.js';
import Moments from './moments.js';

export default {
  id: 'persona', title: '人设', sub: 'dossier',
  render(el, p, { head, entry }) {
    const box = h('div.wrap'); el.append(box);
    const draw = async () => {
      const c = await activeChar();
      head.querySelector('.vh-r').replaceChildren(c ? h('button.glass', { 'aria-label': '编辑', onclick: () => push(CharEdit, { id: c.id }) }, icon('edit')) : '');
      if (!c) {
        box.replaceChildren(h('div.empty', {}, h('b', {}, '还没有人住进来'), '从左上角的工具栏新建一个角色，写下他的名字、样子和说话方式。',
          h('div.btns', {}, h('button.btn.dark', { onclick: () => push(CharEdit, {}) }, icon('plus', 18), '新建角色'))));
        return;
      }
      const u = await avatarUrl(c);
      const photo = h('div.photo'); if (u) photo.style.backgroundImage = `url(${u})`; else photo.textContent = c.name.slice(0, 1);
      const msgs = await messages(c.id); const mc = await counts(c.id);
      const last = msgs.filter(m => m.kind !== 'sys').slice(-1)[0];
      const days = Math.max(1, Math.ceil((Date.now() - (c.createdAt || Date.now())) / 86400000));
      const fr = (k, v) => v ? h('div.fieldrow', {}, h('span', {}, k), h('div', {}, v)) : null;
      box.replaceChildren(
        h('article.dossier.glass', {},
          h('div.top', {}, photo, h('div', { style: { minWidth: 0 } },
            h('div.no', {}, `No.${String(c.createdAt || 0).slice(-6)}`), h('h2', {}, c.name), c.enName ? h('div.en', {}, c.enName) : null)),
          h('div.rule'),
          fr('PROFILE', c.persona ? c.persona.slice(0, 120) + (c.persona.length > 120 ? '…' : '') : '还没写设定，点右上角编辑'),
          fr('VOICE', c.personality ? c.personality.slice(0, 80) + (c.personality.length > 80 ? '…' : '') : ''),
          fr('MODE', c.mode === 'offline' ? '线下 · 在你身边' : '线上 · 隔着屏幕')),
        h('div.section-t', {}, 'Status', h('span', { style: { fontFamily: 'var(--script)', fontSize: '18px', letterSpacing: 0 } }, last ? '最近 ' + fmtTime(last.at) : 'not yet')),
        h('div.statgrid', {},
          stat('Mood', c.mood || '——'),
          stat('Doing', c.doing || '——'),
          stat('Days', `第 ${days} 天`),
          stat('Memory', `${mc.total} 条${mc.candidate ? ` · 待确认 ${mc.candidate}` : ''}`, () => push(MemoryView, { charId: c.id })),
          h('div.stat.wide.glass', {}, h('small', {}, 'Last Words'), h('b', { style: { fontSize: '15px', fontFamily: 'var(--sans)', fontWeight: 400, marginTop: '8px' } }, last ? (last.role === 'user' ? '你：' : '') + last.content.split('|')[0].slice(0, 60) : '你们还没说过话'))),
        h('div.quick', {},
          h('button.btn', { onclick: () => push(MemoryView, { charId: c.id }) }, icon('spark', 18), '记忆'),
          h('button.btn', { onclick: () => push(DiaryView, { charId: c.id }) }, icon('diary', 18), '日记'),
          h('button.btn', { onclick: () => push({ ...Moments, header: undefined, title: '动态', sub: 'moments' }) }, icon('orbit', 18), '动态'),
          h('button.btn', { onclick: () => push(CharEdit, { id: c.id }) }, icon('edit', 18), '编辑人设')),
      );
      function stat(k, v, fn) { return h(fn ? 'button.stat.glass' : 'div.stat.glass', { onclick: fn, style: { textAlign: 'left', alignItems: 'flex-start' } }, h('small', {}, k), h('b', {}, v)); }
    };
    entry.reload = draw; draw();
  },
  onResume(b, p, e) { e.reload && e.reload(); },
};
