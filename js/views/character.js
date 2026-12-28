import { h, icon, push, pop, toast, field, input, area, confirmBox, pickImage, shrinkImage } from '../ui.js';
import { chars, char, saveChar, removeChar, setActive, activeChar, avatarEl } from '../store.js';
import { saveBlob } from '../db.js';

export const CharList = {
  id: 'chars', title: '角色', sub: 'characters',
  render(el, params, { head, entry }) {
    head.querySelector('.vh-r').append(h('button.glass', { 'aria-label': '新建', onclick: () => push(CharEdit, {}) }, icon('plus')));
    const box = h('div.wrap'); el.append(box);
    const draw = async () => {
      const list = await chars(); const act = await activeChar();
      if (!list.length) {
        box.replaceChildren(h('div.empty', {}, h('b', {}, '还没有人住进来'), '创建一个角色，写下他的名字、样子和说话方式。', h('div.btns', {}, h('button.btn.dark', { onclick: () => push(CharEdit, {}) }, icon('plus', 18), '创建角色'))));
        return;
      }
      const card = h('section.group-card.glass');
      for (const c of list) {
        const av = await avatarEl(c);
        card.append(h('button.row', { onclick: async () => { await setActive(c.id); const Chat = (await import('./chat.js')).default; push(Chat, { charId: c.id }); } },
          av, h('div.t', {}, h('b', {}, c.name, act?.id === c.id ? h('span.badge', { style: { marginLeft: '8px' } }, '当前') : null), h('span', {}, c.persona ? c.persona.slice(0, 30) : '还没写设定')),
          h('button', { style: { width: '36px', height: '36px' }, onclick: e => { e.stopPropagation(); push(CharEdit, { id: c.id }); } }, icon('edit', 18))));
      }
      box.replaceChildren(card, h('p.note', {}, '点角色进入聊天，铅笔图标编辑设定。主页显示的是当前角色。'));
    };
    entry.reload = draw; draw();
    if (params.create) setTimeout(() => push(CharEdit, {}), 300);
  },
  onResume(b, p, entry) { entry.reload && entry.reload(); },
};

export const CharEdit = {
  id: 'char-edit', title: '角色设定', sub: 'persona',
  render(el, { id }, { head }) {
    const box = h('div.wrap'); el.append(box);
    (async () => {
      const c = id ? await char(id) : { name: '', mode: 'online' };
      const f = {
        name: input(c.name, '他的名字'),
        enName: input(c.enName || '', '英文名 / 署名，比如 Eve'),
        subtitle: input(c.subtitle || '', '聊天页标题下的小字，比如 always online'),
        cap1: input(c.cap1 || '', '头像旁第一行，比如 正在想你'),
        cap2: input(c.cap2 || '', '头像旁第二行（英文花体），比如 thinking of you'),
        persona: area(c.persona || '', '他是谁：年龄、身份、外貌、经历、和你的关系……', 7),
        personality: area(c.personality || '', '性格与说话方式：口头禅、语气、打字习惯、不会做的事……', 5),
        greeting: area(c.greeting || '', '第一次见面时他发的话，一行一条（可不填）', 3),
        homeLine: input((c.homeLine || '').replace(/\n/g, ' / '), '主页大卡片上的那句话，用 / 换行（可不填）'),
      };
      const avWrap = h('button', { style: { margin: '8px auto 0', display: 'flex' }, onclick: async () => {
        const file = await pickImage(); if (!file) return;
        try { c.avatar = await saveBlob(await shrinkImage(file, 512)); avWrap.replaceChildren(await avatarEl(c, 'lg')); toast('头像已更换，记得保存'); } catch (e) { toast('换头像失败：' + (e.message || e)); }
      } }, await avatarEl(c, 'lg'));
      box.append(
        avWrap, h('p.note', { style: { textAlign: 'center' } }, '点头像更换'),
        h('section.card.glass', {}, field('名字', f.name), field('英文署名', f.enName), field('标题小字', f.subtitle), field('头像旁·第一行', f.cap1), field('头像旁·第二行', f.cap2)),
        h('section.card.glass', {}, field('角色设定', f.persona, '会作为「角色描述」放进预设对应的位置。'), field('性格与说话方式', f.personality), field('开场白', f.greeting), field('主页句子', f.homeLine)),
        h('div.btns', {},
          id ? h('button.btn.danger', { onclick: async () => { if (await confirmBox(`删除「${c.name}」以及和他的聊天、记忆、日记？这不能撤销。`, '删除', true)) { await removeChar(id); toast('已删除'); pop(); } } }, '删除') : null,
          h('button.btn.dark', { onclick: async () => {
            if (!f.name.value.trim()) { toast('先写一个名字'); return; }
            Object.assign(c, { name: f.name.value.trim(), enName: f.enName.value.trim(), subtitle: f.subtitle.value.trim(), cap1: f.cap1.value.trim(), cap2: f.cap2.value.trim(), persona: f.persona.value.trim(), personality: f.personality.value.trim(), greeting: f.greeting.value.trim(), homeLine: f.homeLine.value.trim().replace(/\s*\/\s*/g, '\n') });
            await saveChar(c); if (!id) await setActive(c.id);
            toast('已保存'); pop();
          } }, '保存')),
      );
    })();
  },
};
