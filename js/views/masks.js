// 面具 tab: switch which "you" is talking, and which character you're talking to.
import { h, icon, push, toast } from '../ui.js';
import { masks, useMask, chars, activeChar, setActive, avatarEl, kvGet } from '../store.js';
import { blobUrl } from '../db.js';
import { MaskEdit } from './settings.js';
import { CharEdit } from './character.js';

export default {
  id: 'masks', title: '面具', sub: 'masks & characters',
  render(el, p, { entry }) {
    const box = h('div.wrap'); el.append(box);
    const draw = async () => {
      const ms = await masks(); const am = await kvGet('activeMask');
      const cs = await chars(); const ac = await activeChar();
      const mcards = [];
      for (const m of ms) {
        const av = h('div.av'); const u = m.avatar ? await blobUrl(m.avatar) : ''; if (u) av.style.backgroundImage = `url(${u})`; else av.textContent = (m.name || '我').slice(0, 1);
        const on = m.id === am;
        mcards.push(h('button.mcard.glass', { onclick: async () => { if (on) push(MaskEdit, { id: m.id }); else { await useMask(m.id); toast(`换上了「${m.name || '未命名'}」`); draw(); } } },
          on ? h('span.on-mark', {}, 'wearing') : null, av, h('div', {}, h('b', {}, m.name || '未命名'), h('span', {}, m.persona || '还没写设定'))));
      }
      mcards.push(h('button.mcard.add', { onclick: () => push(MaskEdit, { create: true }) }, icon('plus'), '新面具'));
      const crow = [];
      for (const c of cs) {
        const on = ac?.id === c.id;
        crow.push(h('button.mcard.glass', { onclick: async () => { if (on) push(CharEdit, { id: c.id }); else { await setActive(c.id); toast(`现在和${c.name}说话`); draw(); } } },
          on ? h('span.on-mark', {}, 'with you') : null, await avatarEl(c), h('div', {}, h('b', {}, c.name), h('span', {}, c.lastText || c.persona || '还没说过话'))));
      }
      crow.push(h('button.mcard.add', { onclick: () => push(CharEdit, {}) }, icon('plus'), '新角色'));
      box.replaceChildren(
        h('div.section-t', { style: { marginTop: '4px' } }, 'You', h('span', { style: { fontFamily: 'var(--sans)', fontSize: '11px', letterSpacing: 0 } }, '点一下换上，再点编辑')),
        h('div.mcards', {}, ...mcards),
        h('div.section-t', {}, 'With', h('span', { style: { fontFamily: 'var(--sans)', fontSize: '11px', letterSpacing: 0 } }, '聊天页会换成他')),
        h('div.mcards', {}, ...crow));
    };
    entry.reload = draw; draw();
  },
  onResume(b, p, e) { e.reload && e.reload(); },
};
