import { h, icon, push, toast, pickImage, shrinkImage } from '../ui.js';
import { activeChar, stats, kvGet, kvSet, chars } from '../store.js';
import { counts } from '../memory.js';
import { saveBlob } from '../db.js';
import { setWallpaper } from '../glass.js';
import { profileFor } from '../api.js';
import Chat from './chat.js';
import { CharList } from './character.js';
import { PresetEditor, WorldbookList, MaskEdit, ApiList, GlassTuner, RegexList } from './settings.js';
import MemoryView from './memory.js';
import DiaryView from './diary.js';

const LINES = ['你回来了。\n今天想先说哪一句？', '我一直在。\n慢慢说，不着急。', '今天过得怎么样？\n从哪里开始都可以。', '外面冷不冷？\n先和我说说话吧。'];
const LINES_EMPTY = '这里还空着。\n先让他住进来吧。';

function statusBar() {
  const clock = h('span', {}, '');
  const tick = () => { clock.textContent = new Date().toTimeString().slice(0, 5); };
  tick(); const t = setInterval(tick, 10000);
  const bar = h('div.status', {}, clock, h('span', { html: '<svg width="18" height="12" viewBox="0 0 18 12"><rect x="0" y="8" width="3" height="4" rx="1" fill="#1c1c1e"/><rect x="5" y="5" width="3" height="7" rx="1" fill="#1c1c1e"/><rect x="10" y="2.5" width="3" height="9.5" rx="1" fill="#1c1c1e"/><rect x="15" y="0" width="3" height="12" rx="1" fill="#1c1c1e"/></svg>' }));
  return { bar, stop: () => clearInterval(t) };
}
const wk = d => '周' + '日一二三四五六'[d.getDay()];
const ymd = d => `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;

export default {
  id: 'home', header: false,
  render(el) {
    const sb = statusBar();
    const wrap = h('div.wrap');
    el.append(wrap);
    const draw = async () => {
      const c = await activeChar(); const st = await stats(); const mc = c ? await counts(c.id) : { total: 0, candidate: 0 };
      const api = await profileFor('chat');
      const now = new Date();
      const line = c ? (c.homeLine || LINES[now.getDate() % LINES.length]) : LINES_EMPTY;
      wrap.replaceChildren(
        sb.bar,
        h('div.top', {},
          h('div.pill.round.glass', {}, h('button', { 'aria-label': '角色', onclick: () => push(CharList) }, icon('menu'))),
          h('div.pill.group.glass', {},
            h('button', { 'aria-label': '日记', onclick: () => c ? push(DiaryView, { charId: c.id }) : toast('先创建一个角色') }, icon('diary')),
            h('button', { 'aria-label': '壁纸', onclick: changeWall }, icon('image')),
            h('button', { 'aria-label': '玻璃', onclick: () => push(GlassTuner) }, icon('tune')))),
        h('section.hero.glass', {},
          h('div.msg', { onclick: () => c ? push(Chat, { charId: c.id }) : push(CharList, { create: true }) },
            h('div.eyebrow', {}, c ? (c.enName || 'ALWAYS HERE') : 'HELLO'),
            h('h1', {}, ...line.split('\n').flatMap((s, i) => i ? [h('br'), s] : [s])),
            h('div.who', {}, c ? `—— ${c.name}${c.mood ? ' · ' + c.mood : ''}` : '点这里创建你的第一个角色')),
          h('div.stats', {},
            h('div', {}, h('span', {}, '记忆'), h('b', {}, mc.total)),
            h('div', {}, h('span', {}, wk(now)), h('b', {}, ymd(now))),
            h('div', {}, h('span', {}, '对话'), h('b', {}, st.messages)))),
        h('section.group-card.glass', {},
          row('user', '角色', c ? `${st.chars} 位 · 当前 ${c.name}` : '还没有角色', () => push(CharList)),
          row('doc', '预设', '提示词顺序 · 输出格式', () => push(PresetEditor)),
          row('book', '世界书', '常驻 · 关键词触发', () => push(WorldbookList)),
          row('spark', '记忆', c ? `核心与长期 ${mc.total}${mc.candidate ? ` · 待确认 ${mc.candidate}` : ''}` : '跟随角色', () => c ? push(MemoryView, { charId: c.id }) : toast('先创建一个角色'), mc.candidate ? String(mc.candidate) : ''),
          row('mask', '面具', '你的名字 · 你的设定', () => push(MaskEdit)),
          row('link', 'API', api ? `${api.name} · ${api.model || '未选模型'}` : '未连接', () => push(ApiList), api ? '' : '待接')),
        h('div.tiles', {},
          tile('DIARY', '他的日记', '他今天在想什么', () => c ? push(DiaryView, { charId: c.id }) : toast('先创建一个角色')),
          tile('REGEX', '正则美化', '把输出变好看', () => push(RegexList))),
      );
    };
    function row(ic, t, sub, fn, badge) {
      return h('button.row', { onclick: fn }, icon(ic), h('div.t', {}, h('b', {}, t), h('span', {}, sub)), badge ? h('span.badge', {}, badge) : null, icon('chev', 16));
    }
    function tile(en, t, sub, fn) { return h('button.tile.glass', { onclick: fn }, h('small', {}, en), h('div', {}, h('b', {}, t), h('span', { style: { display: 'block', marginTop: '4px' } }, sub))); }
    async function changeWall() {
      const f = await pickImage(); if (!f) return;
      const blob = await shrinkImage(f, 1600); const id = await saveBlob(blob);
      await kvSet('wallpaper', id); await setWallpaper(blob); toast('壁纸已更换（自动转为黑白）');
    }
    draw();
    this._draw = draw;
    return () => sb.stop();
  },
  onResume() { this._draw && this._draw(); },
};
