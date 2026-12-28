// 面具 tab: an archive of folders. Tap one: the photo slides out, then you go in.
import { h, icon, push, toast } from '../ui.js';
import { masks, useMask, chars, activeChar, setActive, avatarUrl, kvGet } from '../store.js';
import { blobUrl } from '../db.js';
import { MaskEdit } from './settings.js';
import { CharEdit } from './character.js';

function folder({ name, photo, letter, on, mark }, onOpen) {
  const ph = h('div.ph'); if (photo) ph.style.backgroundImage = `url(${photo})`; else ph.textContent = letter;
  const el = h('button.fd' + (on ? '.on' : ''), {},
    h('div.fo', {}, h('div.bk'), h('div.ph.ph2'), ph, h('div.fr'), h('div.ic', {}, mark || '')),
    h('div.lb', {}, name));
  el.onclick = () => { if (el.classList.contains('open')) return; el.classList.add('open'); setTimeout(onOpen, 420); setTimeout(() => el.classList.remove('open'), 900); };
  return el;
}
function addFolder(label, fn) {
  return h('button.fd.add', { onclick: fn }, h('div.fo', {}, h('div.bk'), h('div.fr'), h('div.ic', {}, '+')), h('div.lb', {}, label));
}

export default {
  id: 'masks', title: '面具', sub: 'archive',
  render(el, p, { entry }) {
    const box = h('div.wrap'); el.append(box);
    const draw = async () => {
      const ms = await masks(); const am = await kvGet('activeMask');
      const cs = await chars(); const ac = await activeChar();
      const mf = [];
      for (const m of ms) {
        const on = m.id === am;
        mf.push(folder({ name: m.name || '未命名', photo: m.avatar ? await blobUrl(m.avatar) : '', letter: (m.name || '我').slice(0, 1), on, mark: on ? 'wearing' : '' },
          async () => { if (!on) { await useMask(m.id); toast(`戴上了「${m.name || '未命名'}」`); } push(MaskEdit, { id: m.id }); }));
      }
      mf.push(addFolder('新面具', () => push(MaskEdit, { create: true })));
      const cf = [];
      for (const c of cs) {
        const on = ac?.id === c.id;
        cf.push(folder({ name: c.name, photo: await avatarUrl(c), letter: c.name.slice(0, 1), on, mark: on ? 'with you' : '' },
          async () => { if (!on) { await setActive(c.id); toast(`现在和${c.name}说话`); } push(CharEdit, { id: c.id }); }));
      }
      cf.push(addFolder('新角色', () => push(CharEdit, {})));
      const note = t => h('span', { style: { fontFamily: 'var(--sans)', fontSize: '11px', letterSpacing: 0 } }, t);
      box.replaceChildren(
        h('div.section-t', { style: { marginTop: '4px' } }, 'You', note('点开就换上')),
        h('div.folders', {}, ...mf),
        h('div.section-t', { style: { marginTop: '28px' } }, 'With', note('点开就和他说话')),
        h('div.folders', {}, ...cf));
    };
    entry.reload = draw; draw();
  },
  onResume(b, p, e) { e.reload && e.reload(); },
};
