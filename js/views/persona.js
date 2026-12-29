// 人设 tab = a little phone home (after the user's lover desktop):
// widgets + app icons on one 4-column grid; long-press to wiggle, drag to rearrange, × to remove, + to add widgets back.
import { h, icon, push, sheet, toast, input, field } from '../ui.js';
import { activeChar, avatarUrl, messages, kvGet, kvSet } from '../store.js';
import { counts } from '../memory.js';
import { fmtTime } from '../prompt.js';
import { CharEdit } from './character.js';
import MemoryView from './memory.js';
import DiaryView from './diary.js';
import Moments from './moments.js';

const WK = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const KEY = 'homeLayout';
// size: wide = full row, sq = half row square, app = one icon
const CATALOG = {
  together: { size: 'wide', name: '在一起', sub: '第几天和最后一句话' },
  online: { size: 'sq', name: '状态', sub: '他的头像、心情和在做什么' },
  today: { size: 'sq', name: '今天', sub: '日期和记忆条数' },
  message: { size: 'wide', name: '最新消息', sub: '最近一条聊天' },
  bubble: { size: 'sq', name: '一句话', sub: '自己写一句挂在桌面' },
  memory: { size: 'sq', name: '记得的事', sub: '随机一条长期记忆' },
};
const APPS = {
  card: { name: '人设卡', icon: 'edit' }, memory: { name: '记忆', icon: 'spark' },
  diary: { name: '日记', icon: 'diary' }, moments: { name: '动态', icon: 'orbit' },
};
const DEFAULT = [{ id: 'w1', t: 'together' }, { id: 'w2', t: 'online' }, { id: 'w3', t: 'today' },
  { id: 'a1', app: 'card' }, { id: 'a2', app: 'memory' }, { id: 'a3', app: 'diary' }, { id: 'a4', app: 'moments' }];
const uid = () => 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

export default {
  id: 'persona', title: '人设', sub: 'home',
  render(el, p, { head, entry, page }) {
    const grid = h('div.ph'); el.append(grid);
    let items = [], editing = false, c = null, data = {};
    const bar = h('div.ph-edit', {},
      h('button.ph-eb', { onclick: () => openAdd() }, icon('plus', 18), '小组件'),
      h('button.ph-eb.dk', { onclick: () => stopEdit() }, '完成'));
    page.append(bar);

    const open = (app) => {
      if (app === 'card') push(CharEdit, { id: c.id });
      else if (app === 'memory') push(MemoryView, { charId: c.id });
      else if (app === 'diary') push(DiaryView, { charId: c.id });
      else if (app === 'moments') push({ ...Moments, header: undefined, title: '动态', sub: 'moments' });
    };
    const av = (cls = '') => { const d = h('i.ph-av' + cls); if (data.u) d.style.backgroundImage = `url(${data.u})`; else d.textContent = c.name.slice(0, 1); return d; };

    function widget(it) {
      const t = it.t, now = new Date();
      if (t === 'together') return h('div.ph-w.ph-wide.glass', {},
        h('div.ph-top', {}, av('.lg'), h('div.ph-id', {}, h('b', {}, c.remark || c.name), c.enName ? h('em', {}, c.enName) : null), h('small', {}, 'TOGETHER')),
        h('div.ph-num', {}, h('b', {}, String(data.days)), h('span', {}, '天')),
        h('div.ph-foot', {}, h('span', {}, data.lastTxt), h('em', {}, c.mode === 'offline' ? '线下' : '线上')));
      if (t === 'online') return h('div.ph-w.ph-sq.ph-on.glass', {}, h('div.ph-onav', {}, av(), h('i.ph-dot')), h('b', {}, c.mood || '——'),
        h('div.ph-pills', {}, h('span.ph-pill', {}, c.doing || '在等你'), data.last ? h('span.ph-pill.dk', {}, fmtTime(data.last.at)) : null));
      if (t === 'today') return h('div.ph-w.ph-sq.ph-today.glass', {}, h('div.ph-d', {}, h('b', {}, String(now.getDate())), h('span', {}, WK[now.getDay()])),
        h('p', {}, `记忆 ${data.mc.total} 条` + (data.mc.candidate ? ` · 待确认 ${data.mc.candidate}` : '')));
      if (t === 'message') return h('div.ph-w.ph-wide.ph-msg.glass', {}, h('div.ph-top', {}, av(), h('div.ph-id', {}, h('b', {}, c.remark || c.name)), h('small', {}, data.last ? fmtTime(data.last.at) : 'MESSAGE')),
        h('p', {}, data.lastTxt));
      if (t === 'bubble') return h('div.ph-w.ph-sq.ph-bub.glass', {}, h('small', {}, 'NOTE'), h('p', {}, it.text || '写一句话'));
      if (t === 'memory') return h('div.ph-w.ph-sq.ph-bub.glass', {}, h('small', {}, 'REMEMBER'), h('p', {}, data.memTxt || '还没有记住什么'));
      return h('div');
    }
    function tile(it) {
      const isApp = !!it.app; const meta = isApp ? APPS[it.app] : CATALOG[it.t];
      if (!meta) return null;
      const node = isApp
        ? h('button.ph-app', {}, h('span.ph-box.glass', {}, icon(meta.icon, 28)), h('span.ph-name', {}, meta.name))
        : widget(it);
      const cell = h('div.ph-cell.' + (isApp ? 'app' : meta.size), { 'data-id': it.id }, node,
        h('button.ph-x', { 'aria-label': '移除', onclick: e => { e.stopPropagation(); items = items.filter(x => x.id !== it.id); save(); paint(); } }, icon('close', 12)));
      cell.addEventListener('click', e => {
        if (editing) { if (it.t === 'bubble') editBubble(it); return; }
        if (isApp) open(it.app); else if (it.t === 'bubble') editBubble(it); else if (it.t === 'together') open('card'); else if (it.t === 'memory') open('memory');
        else if (it.t === 'message' || it.t === 'online') window.__eveGo && window.__eveGo('chat');
      });
      bindDrag(cell);
      return cell;
    }
    function paint() { grid.replaceChildren(...items.map(tile).filter(Boolean)); grid.classList.toggle('editing', editing); }
    const save = () => kvSet(KEY, items);

    // long-press → wiggle + pick up; drag follows the finger; drop onto another tile = take its place
    let dragEl = null;
    function bindDrag(cell) {
      let timer = null, sx = 0, sy = 0, gx = 0, gy = 0, moved = false;
      const cancel = () => { clearTimeout(timer); timer = null; };
      const pick = e => { const r = cell.getBoundingClientRect(); gx = e.clientX - r.left; gy = e.clientY - r.top; dragEl = cell; moved = false; cell.classList.add('drag'); try { cell.setPointerCapture(e.pointerId); } catch {} try { navigator.vibrate?.(10); } catch {} };
      cell.addEventListener('pointerdown', e => {
        if (e.button) return; sx = e.clientX; sy = e.clientY;
        if (editing) { if (!e.target.closest('.ph-x')) pick(e); return; }
        timer = setTimeout(() => { timer = null; startEdit(); pick(e); }, 480);
      });
      cell.addEventListener('pointermove', e => {
        if (Math.abs(e.clientX - sx) > 8 || Math.abs(e.clientY - sy) > 8) { cancel(); moved = true; }
        if (dragEl !== cell) return;
        cell.style.transform = ''; const r = cell.getBoundingClientRect();
        cell.style.transform = `translate(${e.clientX - gx - r.left}px,${e.clientY - gy - r.top}px) scale(1.06)`;
      });
      const up = e => {
        cancel(); if (dragEl !== cell) return;
        dragEl = null; cell.classList.remove('drag'); cell.style.transform = '';
        if (!moved) return;
        cell.style.visibility = 'hidden'; const under = document.elementFromPoint(e.clientX, e.clientY)?.closest('.ph-cell'); cell.style.visibility = '';
        if (!under || under === cell) return;
        const from = items.findIndex(x => x.id === cell.dataset.id); const it = items.splice(from, 1)[0];
        let to = items.findIndex(x => x.id === under.dataset.id); const ur = under.getBoundingClientRect();
        if (e.clientX > ur.left + ur.width / 2 || e.clientY > ur.top + ur.height * .75) to++;
        items.splice(to, 0, it); save(); paint();
      };
      cell.addEventListener('pointerup', up); cell.addEventListener('pointercancel', up);
      cell.addEventListener('touchmove', e => { if (dragEl === cell) e.preventDefault(); }, { passive: false });
      cell.addEventListener('contextmenu', e => e.preventDefault());
      cell.addEventListener('click', e => { if (moved) { e.stopPropagation(); moved = false; } }, true);
    }
    function startEdit() { if (editing) return; editing = true; grid.classList.add('editing'); bar.classList.add('show'); }
    function stopEdit() { editing = false; grid.classList.remove('editing'); bar.classList.remove('show'); }

    function openAdd() {
      const have = new Set(items.filter(x => x.app).map(x => x.app));
      const row = (title, sub, ic, fn) => h('button.row', { onclick: () => { fn(); s.close(); } }, h('span.ph-addic', {}, icon(ic, 18)), h('div.t', {}, h('b', {}, title), h('span', {}, sub)), icon('plus', 16));
      const s = sheet('添加小组件', h('div', {},
        h('div.group-card', { style: { marginTop: 0 } }, ...Object.entries(CATALOG).map(([t, m]) => row(m.name, m.sub, m.size === 'wide' ? 'image' : 'box', () => { items.unshift({ id: uid(), t }); save(); paint(); }))),
        ...(Object.keys(APPS).some(a => !have.has(a)) ? [h('div.section-t', {}, 'Apps'), h('div.group-card', {}, ...Object.entries(APPS).filter(([a]) => !have.has(a)).map(([a, m]) => row(m.name, '放回桌面', m.icon, () => { items.push({ id: uid(), app: a }); save(); paint(); })))] : [])));
    }
    function editBubble(it) {
      const i = input(it.text || '', '想挂在桌面上的一句话');
      const s = sheet('一句话', field('内容', i), { actions: [h('button.btn.ghost', { onclick: () => s.close() }, '取消'), h('button.btn.dark', { onclick: () => { it.text = i.value.trim(); save(); paint(); s.close(); } }, '保存')] });
    }

    const draw = async () => {
      head.querySelector('.vh-r').replaceChildren();
      c = await activeChar();
      if (!c) { grid.replaceChildren(h('div.empty', {}, h('b', {}, '还没有人住进来'))); return; }
      items = (await kvGet(KEY)) || DEFAULT.map(x => ({ ...x }));
      const msgs = (await messages(c.id)).filter(m => m.kind !== 'sys'); const last = msgs[msgs.length - 1];
      const mc = await counts(c.id);
      let memTxt = ''; try { const { list } = await import('../memory.js'); const L = await list(c.id, 'long'); if (L.length) memTxt = L[Math.floor(Math.random() * L.length)].text; } catch {}
      data = { u: await avatarUrl(c), last, mc, memTxt,
        days: Math.max(1, Math.ceil((Date.now() - (c.createdAt || Date.now())) / 86400000)),
        lastTxt: last ? (last.role === 'user' ? '你：' : '') + (last.kind === 'ticket' ? '[转账]' : String(last.content).split(/\s*\/\/\s*/)[0]) : '还没说过话' };
      paint();
    };
    entry.reload = draw; draw();
    return () => bar.remove();
  },
  onResume(b, p, e) { e.reload && e.reload(); },
};
