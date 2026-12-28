import { h, icon, push } from '../ui.js';
import { chars, avatarEl, setActive } from '../store.js';
import { fmtTime } from '../prompt.js';
import Chat from './chat.js';
import { CharEdit } from './character.js';

export default {
  id: 'chats', header: false,
  render(el, p, { entry }) {
    const box = h('div.wrap'); el.append(box);
    const draw = async () => {
      const list = await chars();
      const top = h('div.section-t', { style: { marginTop: '8px' } }, 'MESSAGES', h('button.btn.sm', { onclick: () => push(CharEdit, {}) }, icon('plus', 16), '新角色'));
      if (!list.length) { box.replaceChildren(top, h('div.empty', {}, h('b', {}, '还没有对话'), '先创建一个角色，他就会出现在这里。')); return; }
      const card = h('section.group-card.glass');
      for (const c of list) {
        card.append(h('button.chat-row', { onclick: async () => { await setActive(c.id); push(Chat, { charId: c.id }); } },
          await avatarEl(c), h('div.t', {}, h('b', {}, c.name, c.mode === 'offline' ? h('span.badge', { style: { marginLeft: '6px' } }, '线下') : null), h('span', {}, c.lastText || c.greeting?.split('\n')[0] || '还没有说过话')),
          c.lastAt ? h('time', {}, fmtTime(c.lastAt)) : null));
      }
      box.replaceChildren(top, card);
    };
    entry.reload = draw; draw();
  },
  onResume(b, p, e) { e.reload && e.reload(); },
};
