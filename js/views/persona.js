// 人设 tab = a little phone home (after the user's lover desktop):
// widgets + app icons on one 4-column grid; long-press to wiggle, drag to rearrange, × to remove, + to add widgets back.
import { h, icon, push, sheet, toast, input, field, area } from '../ui.js';
import { activeChar, avatarUrl, messages, kvGet, kvSet, chars } from '../store.js';
import { saveBlob, blobUrl as bUrl } from '../db.js';
import { pickImage, pickImages, shrinkImage } from '../ui.js';
import { counts } from '../memory.js';
import { fmtTime } from '../prompt.js';
import { CharEdit } from './character.js';
import MemoryView from './memory.js';
import DiaryView from './diary.js';
import Moments from './moments.js';
import CalendarView from './calendar.js';
import LettersView from './letters.js';
import MusicView from './music.js';
import { widgetTracks } from '../music.js';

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
  hero: { size: 'wide', name: '此刻', sub: '时间和问候' },
  nowis: { size: 'wide', name: 'NOW IS', sub: '他那边现在几点' },
  date: { size: 'sq', name: '日历', sub: '今天几号' },
  countdown: { size: 'sq', name: '倒数日', sub: '离那一天还有几天' },
  rain: { size: 'wide', name: '雨夜简讯', sub: '点开两条简讯' },
  listen: { size: 'wide', name: '一起听', sub: '双人听歌' },
  code: { size: 'big', name: '代码组件', sub: '粘贴一段 HTML' },
  fate: { size: 'big', name: '命运', sub: '红线' },
  frame: { size: 'sq', name: '相框', sub: '拍立得、胶片、信封、夹子' },
  pic: { size: 'sq', name: '图片', sub: '2×2 · 放自己的图' },
  picw: { size: 'wide', name: '图片', sub: '4×2 · 放自己的图' },
};
export const APPS = {
  card: { name: '人设卡', icon: 'edit' }, memory: { name: '记忆', icon: 'spark' },
  diary: { name: '日记', icon: 'diary' }, moments: { name: '动态', icon: 'orbit' },
  calendar: { name: '日历', icon: 'cal' }, letters: { name: '慢递', icon: 'mail' }, music: { name: '音乐', icon: 'music' },
};
const DEFAULT = [{ id: 'w1', t: 'together' }, { id: 'w2', t: 'online' }, { id: 'w3', t: 'today' },
  { id: 'a1', app: 'card' }, { id: 'a2', app: 'memory' }, { id: 'a3', app: 'diary' }, { id: 'a4', app: 'moments' }, { id: 'a5', app: 'calendar' }, { id: 'a6', app: 'letters' }];
let customIc = {};
const uid = () => 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

export default {
  id: 'persona', title: '人设', sub: 'home',
  render(el, p, { head, entry, page }) {
    // home pages: swipe left/right; a page holds ROWS rows, a new page opens when one fills up (user 2026-12-30)
    const grid = h('div.ph-pages'), dots = h('div.ph-dots'); el.append(grid, dots);
    let ROWS = 6, grids = [];
    const calcRows = () => { const cell = Math.floor((Math.min(innerWidth, 520) - 24 - 12 - 30) / 4); ROWS = Math.max(4, Math.floor((innerHeight - 230 + 16) / (cell + 16))); };
    calcRows();
    grid.addEventListener('scroll', () => { const i = Math.round(grid.scrollLeft / Math.max(1, grid.clientWidth)); [...dots.children].forEach((d, k) => d.classList.toggle('on', k === i)); }, { passive: true });
    let items = [], editing = false, c = null, data = {};
    const bar = h('div.ph-edit', {},
      h('button.ph-eb', { onclick: () => openAdd() }, icon('plus', 18), '小组件'),
      h('button.ph-eb.dk', { onclick: () => stopEdit() }, '完成'));
    page.append(bar);

    const open = (app) => {
      if (app === 'card') push(CharEdit, { id: c.id });
      else if (app === 'memory') push(MemoryView, { charId: c.id });
      else if (app === 'diary') push(DiaryView, { charId: c.id });
      else if (app === 'calendar') push(CalendarView, { charId: c.id });
      else if (app === 'letters') push(LettersView, { charId: c.id });
      else if (app === 'music') push(MusicView);
      else if (app === 'moments') push({ ...Moments, header: undefined, title: '动态', sub: 'moments' });
    };
    const av = (cls = '') => { const d = h('i.ph-av' + cls); if (data.u) d.style.backgroundImage = `url(${data.u})`; else d.textContent = c.name.slice(0, 1); return d; };

    function widget(it) {
      const t = it.t, now = new Date();
      if (t === 'together') return h('div.ph-w.ph-wide.glass', {},
        h('div.ph-top', {}, av('.lg'), h('div.ph-id', {}, h('b', {}, c.remark || c.name), c.enName ? h('em', {}, c.enName) : null), h('small', {}, 'TOGETHER')),
        h('div.ph-num', {}, h('b', {}, String(it.since ? Math.max(1, Math.floor((Date.now() - new Date(it.since).getTime()) / 864e5) + 1) : (data.days ?? 1))), h('span', {}, '天')),
        h('div.ph-foot', {}, h('span', {}, data.lastTxt), h('em', {}, c.mode === 'offline' ? '线下' : '线上')));
      if (t === 'online') return h('div.ph-w.ph-sq.ph-on.glass', {}, h('div.ph-onav', {}, av(), h('i.ph-dot')), h('b', {}, c.mood || '——'),
        h('div.ph-pills', {}, h('span.ph-pill', {}, c.doing || '在等你'), data.last ? h('span.ph-pill.dk', {}, fmtTime(data.last.at)) : null));
      if (t === 'today') return h('div.ph-w.ph-sq.ph-today.glass', {}, h('div.ph-d', {}, h('b', {}, String(now.getDate())), h('span', {}, WK[now.getDay()])),
        h('p', {}, c.thought || `记忆 ${data.mc?.total || 0} 条`), c.thought ? h('small', {}, (c.remark || c.name) + ' 的心声') : null);
      if (t === 'message') return h('div.ph-w.ph-wide.ph-msg.glass', {}, h('div.ph-top', {}, av(), h('div.ph-id', {}, h('b', {}, c.remark || c.name)), h('small', {}, data.last ? fmtTime(data.last.at) : 'MESSAGE')),
        h('p', {}, data.lastTxt));
      if (t === 'bubble') return h('div.ph-w.ph-sq.ph-bub.glass', {}, h('small', {}, 'NOTE'), h('p', {}, it.text || '写一句话'));
      if (t === 'hero') { const hr = now.getHours(); const greet = hr < 6 ? '夜深了' : hr < 11 ? '早上好' : hr < 14 ? '中午好' : hr < 18 ? '下午好' : '晚上好';
        return h('div.ph-w.ph-wide.ph-hero.glass', {}, h('div', {}, h('small', {}, `${now.getMonth() + 1}月${now.getDate()}日 · 周${'日一二三四五六'[now.getDay()]}`), h('b', {}, now.toTimeString().slice(0, 5)), h('span', {}, greet)), h('em', {}, c.mode === 'offline' ? '在你身边' : '在线')); }
      if (t === 'nowis') return h('div.ph-w.ph-wide.ph-now.glass', {}, av('.xl'), h('div.ph-now-m', {}, h('em', {}, c.remark || c.name), h('b', {}, 'NOW IS：'),
        h('span', {}, (() => { try { return c.tz ? new Date().toLocaleString('zh-CN', { timeZone: c.tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }) : `周${'日一二三四五六'[now.getDay()]} ${now.toTimeString().slice(0, 5)}`; } catch { return now.toTimeString().slice(0, 5); } })()), h('small', {}, (c.city || '和你同一个时间') + (c.mood ? ' · ' + c.mood : ''))));
      if (t === 'date') return h('div.ph-w.ph-sq.ph-cal.glass', {}, h('span.ph-rings', {}, h('i'), h('i')), h('b.ph-cal-t', {}, 'today'), h('b.ph-cal-d', {}, `${now.getMonth() + 1}.${now.getDate()}`));
      if (t === 'fate') {
        const fr = h('iframe.ph-frame', { sandbox: 'allow-scripts allow-same-origin', loading: 'lazy', scrolling: 'no' });
        const P = it._fp || [], av = it._av ?? data.u, bare = it.plate === 'none';
        const css = '<style>' + (P[0] ? `.fate-square{background:url(${P[0]}) center/cover;border-color:rgba(255,255,255,.75)!important}.fate-square:before{display:none}` : '')
          + (P[1] ? `.fate-square:after{background:url(${P[1]}) center/cover;border-color:rgba(255,255,255,.6)!important}` : '')
          + (av ? `.fate-circle{background:url(${av}) center/cover;border:1.5px solid rgba(255,255,255,.7)!important}.fate-circle span{opacity:0!important;animation:none!important}` : '')
          + '.fate-title .red{color:#e8101e!important}.fate-redline path{stroke:#ff1a2b!important}' + (bare ? '.fate-banner{color:#141416}.fate-title span{color:#141416!important;text-shadow:none!important}.fate-title .light{color:#77777e!important}.fate-title .red{color:#e8101e!important}.fate-english,.fate-english.bottom{color:rgba(20,20,22,.6)!important}.fate-star{color:#88888f!important}.fate-star.s1{color:rgba(20,20,22,.55)!important}.fate-star.s3{color:rgba(20,20,22,.25)!important}.fate-heart{color:rgba(232,16,30,.7)!important}.fate-square{border-color:rgba(20,20,22,.45)!important}.fate-square:before{color:#99999f}.fate-square:after{border-color:rgba(20,20,22,.2)!important}.fate-circle{border-color:rgba(20,20,22,.35)!important;color:#2a2a2e!important}' : '') + '</style>';
        const play = async () => { fr.srcdoc = (await (await fetch('assets/wg/fate.html')).text()) + css; }; play();
        return h('div.ph-w.ph-code' + (bare ? '.listen' : '.dark'), { onclick: e => { if (!e.currentTarget.closest('.editing')) play(); } }, fr, h('div.ph-code-shield'));
      }
      if (t === 'listen' || t === 'code') {
        const fr = h('iframe.ph-frame', { sandbox: 'allow-scripts allow-same-origin', allow: 'autoplay', loading: 'lazy', scrolling: 'no' });
        (async () => { let src = t === 'code' ? (it.html || '') : await (await fetch('assets/wg/listen.html')).text();
          if (t === 'listen' && data.u) src = src.replace('https://pic.imgdd.cc/item/69c1224b130ccf01302d4be6.jpg', data.u);
          if (t === 'listen') { const mk = await kvGet('mask', {}); const mu = mk?.avatar ? await bUrl(mk.avatar) : ''; if (mu) src = src.replace('https://pic.imgdd.cc/item/69c12215130ccf01302d4ba1.jpg', mu); }
          if (!/<body/i.test(src)) src = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;background:transparent">' + src;
          if (t === 'listen') { const tr = await widgetTracks().catch(() => []); if (tr.length) src = src.replace(/const playlistData = \[[\s\S]*?\];/, 'const playlistData = ' + JSON.stringify(tr).replace(/</g, '\\u003c') + ';'); }
          if (t === 'listen') src += '<style>html,body{height:100%;overflow:hidden;margin:0}#censy-listen-wrapper{transform-origin:top center;height:240px!important;padding-top:14px;box-sizing:border-box}.censy-listen-data{margin-top:8px!important;gap:8px!important}.censy-design-tag{display:none}.censy-ctrl-btn{width:32px!important;height:32px!important}.censy-ctrl-btn svg{width:18px!important;height:18px!important}.censy-ctrl-btn.main-btn{width:48px!important;height:48px!important;border:1.5px solid rgba(255,255,255,.75)!important;background:rgba(255,255,255,.2)!important;color:#fff!important;box-shadow:0 2px 10px rgba(0,0,0,.35)}.censy-ctrl-btn.main-btn svg{width:22px!important;height:22px!important}</style><script>(function(){function f(){var w=document.getElementById("censy-listen-wrapper");if(!w)return;var s=Math.min(1.5,innerHeight/240,innerWidth/300);w.style.transform="scale("+s+")";w.style.width=(100/s)+"%";w.style.marginLeft=((1-1/s)*50)+"%"}addEventListener("load",f);addEventListener("resize",f);setTimeout(f,30)})()<\/script>';
          fr.srcdoc = src; })();
        const w = h('div.ph-w.ph-code' + (t === 'listen' ? '.listen' : '.glass') + (it.plate === 'dark' ? '.dark' : ''), {}, fr, h('div.ph-code-shield'));
        return w;
      }
      if (t === 'frame') return frameWidget(it);
      if (t === 'pic' || t === 'picw') { const P = (it._fp || []).filter(Boolean);
        const w = h('div.ph-w.ph-pic' + (t === 'picw' ? '.ph-wide' : '.ph-sq'), {}, ...(P.length ? P.map((u, i) => h('i', { class: i ? '' : 'on', style: { backgroundImage: `url(${u})` } })) : [h('span.ph-pic-e', {}, icon('plus', 22))]));
        if (P.length > 1) { let k = 0; const tm = setInterval(() => { if (!w.isConnected) return clearInterval(tm); const L = w.querySelectorAll('i'); L[k].classList.remove('on'); k = (k + 1) % L.length; L[k].classList.add('on'); }, 6000); }
        return w; }
      if (t === 'rain') {
        const b1 = (it.b1 || '我们之间并不是你想象的那种关系\n真是抱歉呀宝宝\n让你有了这样的感觉').split('\n').filter(Boolean);
        const b2 = (it.b2 || '在哭吗？\n下楼。我抱抱你。').split('\n').filter(Boolean);
        const lead = h('div.rn-lead', {}, h('div.rn-head', {}, it.head || 'NEED YOU'), h('div.rn-txt', {}, it.txt || 'We spend so much of our lives staring at the big picture, trying to piece together how everything is supposed to fit. We want to know the plan, the ending, the reason behind every step we take. But the truth is, forever is far too heavy to hold all at once.'));
        const s1 = h('div.rn-stream', {}, ...b1.map(x => h('div.rn-bub', {}, x))), s2 = h('div.rn-stream', {}, ...b2.map(x => h('div.rn-bub', {}, x)));
        const show = (a, b) => e => { e.stopPropagation(); lead.classList.add('hid'); b.classList.remove('on'); setTimeout(() => a.classList.add('on'), 120); window.eveBeep?.('receive'); };
        const note = (cls, time, fn) => h('div.rn-note.' + cls, { onclick: fn }, h('div.rn-nh', {}, h('span', {}, it._who || '訊息'), h('span', {}, time)), h('div.rn-nt', {}, it.note || '您收到了一條簡訊'));
        const w = h('div.ph-w.ph-rain.glass', { onclick: e => { if (!w.closest('.editing')) { e.stopPropagation(); s1.classList.remove('on'); s2.classList.remove('on'); setTimeout(() => lead.classList.remove('hid'), 120); } } },
          h('div.rn-bg', { style: it._bg ? { backgroundImage: `url(${it._bg})` } : {} }), h('div.rn-rain', {}, h('i.l1'), h('i.l2')),
          h('div.rn-left', {}, !it._ph && it._av ? h('div.rn-scr', { style: { backgroundImage: `url(${it._av})` } }) : null, h('div.rn-phone', { style: it._ph ? { backgroundImage: `url(${it._ph})` } : {} }), h('div.rn-anchor', {}, note('near', '現在', show(s1, s2)), note('far', '1分鐘前', show(s2, s1)))),
          h('div.rn-right', {}, lead, s1, s2));
        return w;
      }
      if (t === 'countdown') { const day = 864e5, mid = x => { const d = new Date(x); d.setHours(0, 0, 0, 0); return d.getTime(); };
        const left = it.date ? Math.round((mid(it.date) - mid(Date.now())) / day) : null;
        return h('div.ph-w.ph-sq.ph-cd.glass', {}, h('small', {}, 'COUNTDOWN'), h('b', {}, left == null ? '—' : String(Math.abs(left)), h('small', {}, left != null && left < 0 ? '天前' : '天')), h('span', {}, it.label || '点一下设置')); }
      if (t === 'memory') return h('div.ph-w.ph-sq.ph-bub.glass', {}, h('small', {}, 'REMEMBER'), h('p', {}, data.memTxt || '还没有记住什么'));
      return h('div');
    }
    // 相框 (user's frame materials, redrawn in eve's mono): polaroid stack, hanging clips, film strip, envelope + note, binder clip
    function frameWidget(it) {
      const st = it.fs || 'polaroid', wide = (it.sz || 'sq') === 'wide', P = it._fp || [];
      const pic = (i, cls = '') => h('div.fr-pic' + cls, { style: P[i] ? { backgroundImage: `url(${P[i]})` } : {} });
      const cap = it.cap || '';
      const clip = () => h('i.fr-clip');
      let inner;
      if (st === 'polaroid') inner = h('div.fr-pol', {}, ...(wide ? [0, 1, 2] : [0, 1]).map(i => h('div.fr-card' + ` .c${i}`.replace(' ', ''), {}, pic(i), i === (wide ? 2 : 1) ? h('em', {}, cap) : null)), h('i.fr-pclip'));
      else if (st === 'hang') inner = h('div.fr-hang', {}, h('i.fr-wire'), ...(wide ? [0, 1, 2, 3] : [0, 1]).map(i => h('div.fr-hc' + ` .h${i}`.replace(' ', ''), {}, clip(), pic(i))));
      else if (st === 'film') inner = h('div.fr-film', {}, h('div.fr-reel', {}, ...[0, 1, 2, 3, 0, 1, 2, 3].slice(0, wide ? 8 : 6).map(i => pic(i % Math.max(1, Math.min(4, P.length || 4))))), cap ? h('em', {}, cap) : null);
      else if (st === 'letter') inner = h('div.fr-let', {}, h('div.fr-env', {}, h('i')), h('div.fr-note', {}, ...(it.note2 || 'I love you\nI will always\nto my lover.').split('\n').slice(0, 4).map(l => h('p', {}, l))), h('div.fr-card.solo', {}, pic(0), cap ? h('em', {}, cap) : null));
      else inner = h('div.fr-board', {}, h('i.fr-bclip'), h('div.fr-sheet', {}, pic(0, '.gloss'), cap ? h('em', {}, cap) : null));
      return h('div.ph-w.ph-frame.fr-' + st + (wide ? '.wide' : ''), {}, inner);
    }
    function tile(it) {
      const isApp = !!it.app; const meta = isApp ? APPS[it.app] : CATALOG[it.t];
      if (!meta) return null;
      const node = isApp
        ? h('button.ph-app', {}, customIc[it.app] ? h('span.ph-box.custom', { style: { backgroundImage: `url(${customIc[it.app]})` } }) : h('span.ph-box.glass', {}, icon(meta.icon, 28)), h('span.ph-name', {}, meta.name))
        : widget(it);
      if (!isApp && (document.documentElement.dataset.wg || 'glass') !== 'glass') node.classList.remove('glass');
      const [cw, chh] = dim(it);
      const cell = h('div.ph-cell.' + (isApp ? 'app' : (it.t === 'listen' || it.t === 'rain') ? 'wide' : (it.sz || meta.size)), { 'data-id': it.id, style: { gridColumn: `${it.x + 1} / span ${cw}`, gridRow: `${it.y + 1} / span ${chh}` } }, node,
        h('button.ph-x', { 'aria-label': '移除', onclick: e => { e.stopPropagation(); items = items.filter(x => x.id !== it.id); save(); paint(); window.eveBeep?.('widgetDel'); } }, icon('close', 12)));
      cell.addEventListener('click', e => {
        if (editing) { if (EDITABLE[it.t]) editItem0(it); return; }
        if (isApp) open(it.app); else if (EDITABLE[it.t] && !['rain', 'code', 'listen', 'frame', 'fate'].includes(it.t) && (it.t !== 'together' || !it.since)) editItem(it); else if (it.t === 'together') open('card'); else if (it.t === 'memory') open('memory');
        else if (it.t === 'message' || it.t === 'online') window.__eveGo && window.__eveGo('chat');
      });
      bindDrag(cell);
      return cell;
    }
    // free placement on a 4-column grid: app 1×1, square 2×2, wide 4×2; empty cells allowed
    const dim = it => it.app ? [1, 1] : (it.t === 'listen' || it.t === 'rain') ? [4, 2] : ({ wide: [4, 2], big: [4, 3] }[it.sz || CATALOG[it.t]?.size] || [2, 2]);
    const hits = (a, ax, ay, b) => { const [aw, ah] = dim(a), [bw, bh] = dim(b); return ax < b.x + bw && ax + aw > b.x && ay < b.y + bh && ay + ah > b.y; };
    const fits = (it, x, y, skip, pg = it.pg || 0) => { const [w, hh] = dim(it); return x >= 0 && y >= 0 && x + w <= 4 && y + hh <= ROWS && !items.some(o => o !== it && o !== skip && o.x != null && (o.pg || 0) === pg && hits(it, x, y, o)); };
    function place(it) { for (let pg = 0; pg < 40; pg++) for (let y = 0; y < ROWS; y++) for (let x = 0; x < 4; x++) if (fits(it, x, y, null, pg)) { it.pg = pg; it.x = x; it.y = y; return; } }
    function layout() { for (const o of items) if (o.x != null && o.y + dim(o)[1] > ROWS) o.x = null; for (const o of items) if (o.x == null) place(o); }
    function paint() {
      layout();
      const n = Math.max(1, ...items.map(o => (o.pg || 0) + 1)) + (editing ? 1 : 0);
      grids = Array.from({ length: n }, (_, k) => h('div.ph', { 'data-pg': k, style: { gridTemplateRows: `repeat(${ROWS}, var(--cell))` } }, ...items.filter(o => (o.pg || 0) === k).map(tile).filter(Boolean)));
      grid.replaceChildren(...grids); grid.classList.toggle('editing', editing);
      dots.replaceChildren(...(n > 1 ? grids.map((_, k) => h('i', { class: k === Math.round(grid.scrollLeft / Math.max(1, grid.clientWidth)) ? 'on' : '' })) : []));
    }
    new ResizeObserver(() => { grid.style.setProperty('--cell', Math.floor((grid.clientWidth - 44 - 3 * 10) / 4) + 'px'); const r = ROWS; calcRows(); if (r !== ROWS && items.length) paint(); }).observe(grid);
    const save = () => kvSet(KEY, items.map(({ _bg, _ph, _who, _av, _fp, ...r }) => r));

    // long-press → wiggle + pick up; drag follows the finger; drop onto another tile = take its place
    let dragEl = null, flipT = 0;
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
        // hold at a screen edge to flip to the neighbouring page
        const edge = e.clientX < 26 ? -1 : e.clientX > innerWidth - 26 ? 1 : 0;
        if (edge && !flipT) flipT = setTimeout(() => { flipT = 0; if (dragEl !== cell) return; if (edge > 0 && Math.round(grid.scrollLeft / grid.clientWidth) >= grids.length - 1) { grids.push(h('div.ph', { 'data-pg': grids.length, style: { gridTemplateRows: `repeat(${ROWS}, var(--cell))` } })); grid.append(grids[grids.length - 1]); } grid.scrollBy({ left: edge * grid.clientWidth, behavior: 'smooth' }); }, 520);
        if (!edge && flipT) { clearTimeout(flipT); flipT = 0; }
      });
      const up = e => {
        cancel(); if (dragEl !== cell) return;
        dragEl = null; cell.classList.remove('drag'); cell.style.transform = '';
        if (!moved) return;
        clearTimeout(flipT); flipT = 0;
        const it = items.find(x => x.id === cell.dataset.id); const pg = Math.round(grid.scrollLeft / Math.max(1, grid.clientWidth));
        const gEl = grids[pg] || grids[0]; const g = gEl.getBoundingClientRect(); const step = (g.width - 44) / 4 + 2.5, cellPx = parseFloat(getComputedStyle(grid).getPropertyValue('--cell')) || step, stepY = cellPx + 16;
        const [w, hh2] = dim(it); const left = e.clientX - gx - g.left - 22, top = e.clientY - gy - g.top;
        const nx = Math.max(0, Math.min(4 - w, Math.round(left / step))), ny = Math.max(0, Math.min(ROWS - hh2, Math.round(top / stepY)));
        if (fits(it, nx, ny, null, pg)) { it.pg = pg; it.x = nx; it.y = ny; }
        else { // swap with one same-size item sitting exactly there
          const o = items.find(o => o !== it && (o.pg || 0) === pg && o.x === nx && o.y === ny && dim(o)[0] === w && dim(o)[1] === hh2);
          if (o) { o.x = it.x; o.y = it.y; o.pg = it.pg || 0; it.pg = pg; it.x = nx; it.y = ny; }
        }
        save(); paint();
      };
      cell.addEventListener('pointerup', up); cell.addEventListener('pointercancel', up);
      cell.addEventListener('touchmove', e => { if (dragEl === cell) e.preventDefault(); }, { passive: false });
      cell.addEventListener('contextmenu', e => e.preventDefault());
      cell.addEventListener('click', e => { if (moved) { e.stopPropagation(); moved = false; } }, true);
    }
    function startEdit() { if (editing) return; editing = true; grid.classList.add('editing'); bar.classList.add('show'); const keep = grid.scrollLeft; requestAnimationFrame(() => { if (!dragEl) { paint(); grid.scrollLeft = keep; } else { const k = grids.length; grids.push(h('div.ph', { 'data-pg': k, style: { gridTemplateRows: `repeat(${ROWS}, var(--cell))` } })); grid.append(grids[k]); } }); }
    function stopEdit() { editing = false; grid.classList.remove('editing'); bar.classList.remove('show'); const keep = grid.scrollLeft; paint(); grid.scrollLeft = Math.min(keep, (grids.length - 1) * grid.clientWidth); }

    // 添加小组件: iOS-style gallery (after lover) — dark sheet, search, live previews, tap to drop it on the home
    function openAdd() {
      const have = new Set(items.filter(x => x.app).map(x => x.app));
      const pv = { text: 'miss you', label: '期末考试', date: '' };
      const NEW = ['pic', 'picw', 'frame', 'listen', 'rain', 'fate', 'code']; // newest first so they are seen without scrolling
      const cards = Object.entries(CATALOG).sort(([a], [b]) => (NEW.includes(b) ? 1 : 0) - (NEW.includes(a) ? 1 : 0) || NEW.indexOf(a) - NEW.indexOf(b)).map(([t, m], i) => {
        const b = h('button.gal-item.' + m.size, { style: { '--i': i }, 'data-q': m.name + m.sub },
          h('div.gal-pv', {}, widget({ id: 'pv', t, ...pv })), h('b', {}, m.name), h('small', {}, m.sub));
        b.onclick = () => pick(b, () => { const it = { id: uid(), t }; if (t === 'bubble') it.text = 'miss you'; items.push(it); place(it); return it; });
        return b;
      });
      const apps = Object.entries(APPS).filter(([a]) => !have.has(a)).map(([a, m], i) => {
        const b = h('button.gal-chip', { style: { '--i': cards.length + i }, 'data-q': m.name }, icon(m.icon, 20), h('b', {}, m.name));
        b.onclick = () => pick(b, () => { const it = { id: uid(), app: a }; items.push(it); place(it); return it; });
        return b;
      });
      const q = h('input', { type: 'search', placeholder: '搜索小组件' });
      const none = h('p.gal-none', { hidden: true }, '没找到');
      const sh = h('div.gal-sheet', {}, h('div.gal-top', {}, h('i.gal-grab'), h('label.gal-search', {}, icon('search', 17), q)),
        h('div.gal-body', {}, h('div.gal-grid', {}, ...cards), apps.length ? h('div.gal-h', {}, 'Apps') : null, apps.length ? h('div.gal-apps', {}, ...apps) : null, none));
      const mask = h('div.gal-mask', {}, sh); document.body.append(mask);
      requestAnimationFrame(() => requestAnimationFrame(() => mask.classList.add('show')));
      let closing = false;
      const close = after => { if (closing) return; closing = true; sh.style.transition = ''; sh.style.transform = ''; mask.classList.remove('show'); mask.classList.add('out'); setTimeout(() => { mask.remove(); after && after(); }, 320); };
      mask.addEventListener('click', e => { if (e.target === mask) close(); });
      q.addEventListener('input', () => { const k = q.value.trim().toLowerCase(); let n = 0; sh.querySelectorAll('[data-q]').forEach(b => { const hit = !k || b.dataset.q.toLowerCase().includes(k); b.hidden = !hit; if (hit) n++; }); none.hidden = n > 0; });
      function pick(btn, add) {
        if (closing) return; btn.classList.add('picked'); try { navigator.vibrate?.(8); } catch {}
        const it = add(); save(); window.eveBeep?.('widgetAdd');
        setTimeout(() => close(() => { paint(); const el2 = grid.querySelector(`[data-id="${it.id}"]`); el2 && el2.classList.add('fresh'); el2 && grid.scrollTo({ left: (it.pg || 0) * grid.clientWidth, behavior: 'smooth' }); if (EDITABLE[it.t]) setTimeout(() => editItem0(it), 380); }), 260);
      }
      // drag the top (or the list when scrolled to top) down to dismiss
      const top = sh.querySelector('.gal-top'), body = sh.querySelector('.gal-body'); let d = null;
      const down = e => { if (e.target.closest('input')) return; if (e.currentTarget === body && body.scrollTop > 0) return; d = { y: e.clientY, t: performance.now(), dy: 0, src: e.currentTarget, id: e.pointerId }; };
      const move = e => { if (!d) return; const dy = e.clientY - d.y; if (d.src === body && !d.on && dy < 4) { if (dy < -4) d = null; return; }
        if (!d.on) { d.on = true; sh.style.transition = 'none'; try { d.src.setPointerCapture(d.id); } catch {} } d.dy = Math.max(0, dy); sh.style.transform = `translateY(${d.dy}px)`; };
      const up = () => { if (!d) return; const g = d; d = null; if (!g.on) return; const v = g.dy / Math.max(1, performance.now() - g.t);
        if (g.dy > sh.offsetHeight / 4 || v > .9) close(); else { sh.style.transition = ''; sh.style.transform = ''; } };
      for (const el2 of [top, body]) { el2.addEventListener('pointerdown', down); el2.addEventListener('pointermove', move); el2.addEventListener('pointerup', up); el2.addEventListener('pointercancel', up); }
    }
    const EDITABLE = { fate: 1, bubble: 1, countdown: 1, together: 1, rain: 1, code: 1, listen: 1, frame: 1, pic: 1, picw: 1 };
    function choose(opts, cur) { const seg = h('div.seg'); seg.value = cur;
      const d = v => { seg.value = v; seg.replaceChildren(...opts.map(([k, n]) => h('button' + (k === v ? '.on' : ''), { type: 'button', onclick: e => { e.preventDefault(); d(k); } }, n))); }; d(cur); return seg; }
    let charList = [];
    function rainPics(it) {
      const pick = (key, max, label) => h('button.btn.sm', { type: 'button', onclick: async e => { const f = await pickImage(); if (!f) return; const b = await shrinkImage(f, max); it[key] = await saveBlob(b); it[key === 'bgId' ? '_bg' : '_ph'] = await bUrl(it[key]); save(); paint(); e.target.textContent = label + ' ✓'; } }, label);
      const reset = h('button.btn.sm.ghost', { type: 'button', onclick: e => { delete it.bgId; delete it.phId; it._bg = it._ph = ''; save(); paint(); e.target.textContent = '已还原'; } }, '还原图片');
      return h('div.rn-pics', {}, pick('bgId', 1200, '换背景'), pick('phId', 700, '换手机图'), reset);
    }
    async function editItem0(it) { charList = await chars(); editItem(it); }
    function editItem(it) {
      const f = {};
      const body = it.t === 'bubble' ? [field('气泡里写什么', f.text = input(it.text || '', 'miss you'))]
        : it.t === 'code' || it.t === 'listen' ? [
            ...(it.t === 'code' ? [field('HTML', f.html = area(it.html || '', '<style>…</style><div>…</div>', 6))] : []),
            ...(it.t === 'code' ? [field('大小', f.sz = choose([['wide', '宽'], ['big', '大'], ['sq', '方']], it.sz || 'big'))] : []),
            field('底板', f.plate = choose([['dark', '深色'], ['none', '无']], it.plate || 'none'))]
        : it.t === 'rain' ? [rainPics(it), field('是谁发来的', f.charId = choose([['', '不显示'], ...charList.map(x => [x.id, x.remark || x.name])], it.charId || '')), field('大字', f.head = input(it.head || '', 'NEED YOU')), field('英文段落', f.txt = area(it.txt || '', '', 3)), field('简讯标题', f.note = input(it.note || '', '您收到了一條簡訊')),
            field('第一条简讯点开（一行一句）', f.b1 = area(it.b1 || '我们之间并不是你想象的那种关系\n真是抱歉呀宝宝\n让你有了这样的感觉', '', 3)), field('第二条简讯点开（一行一句）', f.b2 = area(it.b2 || '在哭吗？\n下楼。我抱抱你。', '', 2))]
        : it.t === 'fate' ? [
            field('方框里的两张图', h('div.rn-pics', {}, h('button.btn.sm', { type: 'button', onclick: async e => { const fs = await pickImages(2); if (!fs || !fs.length) return; const ids = []; for (const fl of fs.slice(0, 2)) ids.push(await saveBlob(await shrinkImage(fl, 700))); it.ph = ids; it._fp = await Promise.all(ids.map(x => bUrl(x))); save(); paint(); e.target.textContent = `已选 ${ids.length} 张`; } }, '选两张图'),
              h('button.btn.sm.ghost', { type: 'button', onclick: e => { delete it.ph; it._fp = []; save(); paint(); e.target.textContent = '已清空'; } }, '清空'))),
            field('圆圈里是谁', f.charId = choose([['', '当前角色'], ...charList.map(x => [x.id, x.remark || x.name]), ['none', '不放头像']], it.charId || '')),
            field('背景', f.plate = choose([['dark', '深色'], ['none', '不要背景']], it.plate || 'dark'))]
        : (it.t === 'pic' || it.t === 'picw') ? [
            h('div.rn-pics', {}, h('button.btn.sm', { type: 'button', onclick: async e => { const fs = await pickImages(6); if (!fs || !fs.length) return; const ids = []; for (const fl of fs) ids.push(await saveBlob(await shrinkImage(fl, 1200))); it.ph = ids; it._fp = await Promise.all(ids.map(x => bUrl(x))); save(); paint(); e.target.textContent = `换图（${ids.length}张）`; } }, it.ph?.length ? `换图（${it.ph.length}张）` : '选图'),
              h('button.btn.sm.ghost', { type: 'button', onclick: e => { delete it.ph; it._fp = []; save(); paint(); e.target.textContent = '已清空'; } }, '清空'))]
        : it.t === 'frame' ? [
            h('div.rn-pics', {}, h('button.btn.sm', { type: 'button', onclick: async e => { const fs = await pickImages(4); if (!fs || !fs.length) return; const ids = []; for (const fl of fs) ids.push(await saveBlob(await shrinkImage(fl, 900))); it.ph = ids; it._fp = await Promise.all(ids.map(x => bUrl(x))); save(); paint(); e.target.textContent = `已选 ${ids.length} 张`; } }, '选照片'),
              h('button.btn.sm.ghost', { type: 'button', onclick: e => { delete it.ph; it._fp = []; save(); paint(); e.target.textContent = '已清空'; } }, '清空')),
            field('样式', f.fs = choose([['polaroid', '拍立得'], ['hang', '夹子'], ['film', '胶片'], ['letter', '信封'], ['board', '画板']], it.fs || 'polaroid')),
            field('大小', f.sz = choose([['sq', '2×2'], ['wide', '4×2']], it.sz || 'sq')),
            field('小字', f.cap = input(it.cap || '', 'Sweet Nothings')),
            field('信纸（信封样式，一行一句）', f.note2 = area(it.note2 || 'I love you\nI will always\nto my lover.', '', 3))]
        : it.t === 'countdown' ? [field('叫什么', f.label = input(it.label || '', '比如：期末考试')), field('哪一天', f.date = input(it.date || '', '', 'date'))]
        : [field('在一起的日子', f.since = input(it.since || '', '', 'date'))];
      const s = sheet(CATALOG[it.t].name, h('div', {}, ...body), { actions: [h('button.btn.ghost', { onclick: () => s.close() }, '取消'), h('button.btn.dark', { onclick: () => {
        for (const k in f) it[k] = k === 'html' || k === 'note2' ? f[k].value : f[k].value.trim();
        if (it.t === 'fate') { const cc = charList.find(x => x.id === it.charId); if (it.charId === 'none') it._av = ''; else avatarUrl(cc || c).then(u => { it._av = u; paint(); }); }
        if (it.t === 'rain') { const cc = charList.find(x => x.id === it.charId); it._who = cc ? (cc.remark || cc.name) : ''; avatarUrl(cc || c).then(u => { it._av = u; paint(); }); }
        if ('sz' in f) { items = items.filter(x => x !== it); it.x = it.y = null; place(it); items.push(it); }
        save(); paint(); s.close(); } }, '完成')] });
    }

    const draw = async () => {
      head.querySelector('.vh-r').replaceChildren();
      c = await activeChar();
      if (!c) { grid.replaceChildren(h('div.empty', {}, h('b', {}, '还没有人住进来'))); return; }
      { const tb = head.querySelector('.vh-t b'); if (tb) tb.textContent = c.remark || c.name || '人设'; }
      items = (await kvGet(KEY)) || DEFAULT.map(x => ({ ...x }));
      if (!items.some(x => x.app === 'music') && !(await kvGet('musicAppAdded'))) { items.push({ id: uid(), app: 'music' }); kvSet('musicAppAdded', 1); kvSet(KEY, items); }
      for (const it of items) if (it.t === 'fate') { it._fp = await Promise.all((it.ph || []).map(x => bUrl(x).catch(() => ''))); const cc = it.charId && it.charId !== 'none' && (await chars()).find(x => x.id === it.charId); it._av = it.charId === 'none' ? '' : cc ? await avatarUrl(cc) : undefined; }
      for (const it of items) if (it.t === 'frame' || it.t === 'pic' || it.t === 'picw') it._fp = await Promise.all((it.ph || []).map(x => bUrl(x).catch(() => '')));
      for (const it of items) if (it.t === 'rain') { it._bg = it.bgId ? await bUrl(it.bgId).catch(() => '') : ''; it._ph = it.phId ? await bUrl(it.phId).catch(() => '') : ''; const cc = it.charId && (await chars()).find(x => x.id === it.charId); it._who = cc ? (cc.remark || cc.name) : ''; it._av = await avatarUrl(cc || c).catch(() => ''); }
      { const map = (await kvGet('appIcons', {})) || {}; const { blobUrl } = await import('../db.js'); customIc = {}; for (const k in map) { try { customIc[k] = await blobUrl(map[k]); } catch {} } }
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
