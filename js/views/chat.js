import { maskFor } from '../store.js';
import { h, icon, push, toast, sheet, confirmBox, field, input, area, toggle, banner, pickImages, shrinkImage } from '../ui.js';
import { char, saveChar, messages, addMessage, updateMessage, removeMessage, avatarUrl, applyRegex, kvGet, kvSet } from '../store.js';
import { build, fmtTime } from '../prompt.js';
import { complete, profileFor } from '../api.js';
import * as mem from '../memory.js';
import { CharEdit } from './character.js';
import MemoryView from './memory.js';
import { postMoment } from './moments.js';
import { saveBlob, blobUrl as bUrl, blobSrc as bSrc } from '../db.js';
import * as TTS from '../tts.js';
import * as STT from '../stt.js';
import { TOOLS, weather } from '../tools.js';

// replies keep generating after you leave the chat; one generation per character at a time
const inflight = new Map(); // charId -> Promise
const openReply = new Map(); // charId -> reply fn of the visible chat
export const isBusy = id => inflight.has(id);
// run a reply with no visible chat (autonomous messages, or a reply you walked away from)
export async function replyHeadless(charId, opt = {}) {
  if (inflight.has(charId)) return;
  if (openReply.has(charId)) return openReply.get(charId)(opt);
  const head = h('header', {}, h('div.vh-t'), h('div.vh-r')), page = h('section'), body = h('div'); page.append(body);
  const entry = {}; const stop = Chat.render(body, { charId, headless: true }, { head, page, entry });
  try { await entry.ready(); await entry.reply(opt); } finally { stop && stop(); }
}
const GAP_SEP = 10 * 60 * 1000, GAP_RUN = 3 * 60 * 1000;

const Chat = {
  id: 'chat', cls: 'chat',
  title: '', 
  render(el, { charId, headless = false }, { head, page, entry }) {
    let c, mask, list = [], busy = false, timer = null, abort = null, gone = headless, note = null;
    const shown_ = () => !gone && page.isConnected && !page.classList.contains('hidden') && document.visibilityState === 'visible';
    const msgs = h('div.msgs');
    el.append(msgs);
    const ta = h('textarea', { rows: 1, placeholder: 'iMessage', enterkeyhint: 'enter' });
    let enterSend = false; const syncEnter = () => ta.setAttribute('enterkeyhint', enterSend ? 'send' : 'enter'); kvGet('enterSend', false).then(v => { enterSend = !!v; syncEnter(); }).catch(() => {});
    const send = h('button.send', { 'aria-label': '发送', disabled: true }, icon('send', 20));
    const plus = h('button', { 'aria-label': '更多' }, icon('plus'));
    const tools = h('div.pmenu', {}, h('div.pm-bg'), h('div.pm-list'));
    // 语音输入: tap to speak, words land in the box; tap again to stop
    let micCtl = null;
    const vbtn = h('button.vbtn', { 'aria-label': '语音输入', onclick: async () => {
      if (micCtl) { micCtl.abort(); return; }
      // words already in the box: send them as a voice message instead (user 2027-01-02 发文字假装是语音)
      if (ta.value.trim()) { doSend('voice'); return; }
      if (!STT.hasSTT()) { toast('这台手机不支持语音识别'); return; }
      const base = ta.value; micCtl = new AbortController(); vbtn.classList.add('on');
      const r = await STT.listen({ lang: 'zh-CN', maxMs: 15000, signal: micCtl.signal, interim: t => { ta.value = base + t; ta.dispatchEvent(new Event('input')); } });
      micCtl = null; vbtn.classList.remove('on');
      if (r.text) { ta.value = base + r.text; ta.dispatchEvent(new Event('input')); ta.focus(); }
      else if (r.reason === 'deaf' || r.reason === 'error') toast('没听到声音');
    } }, icon('mic', 19));
    const composer = h('div.composer', {}, h('div.bar', {}, plus, h('div.fld', {}, ta), vbtn, send));
    page.append(tools, composer);
    head.querySelectorAll('.glass').forEach(x => x.classList.remove('glass'));
    const title = head.querySelector('.vh-t');
    const right = head.querySelector('.vh-r');
    const star = h('button.vh-star', { 'aria-label': '聊天设置', onclick: () => openSettings(), html:
      '<svg viewBox="0 0 24 24" width="28" height="28"><path d="M12 2.6l2.75 6.05 6.6.72-4.93 4.46 1.38 6.5L12 17l-5.8 3.33 1.38-6.5L2.65 9.37l6.6-.72z" fill="#111" stroke="rgba(255,255,255,.55)" stroke-width=".8" stroke-linejoin="round"/></svg>' });
    right.replaceChildren(star);

    ta.addEventListener('pointerdown', () => window.eveBeep?.('key'));
    ta.addEventListener('focus', () => setTimeout(() => scrollEnd(), 320));
    // 点击生成 mode: with the box empty, the send button becomes ✦ and asks him to reply
    const tapMode = () => c && c.replyMode === 'tap';
    const syncSend = () => { const has = !!ta.value.trim(), gen = !has && tapMode(); send.disabled = !has && !gen; send.classList.toggle('gen', gen); send.replaceChildren(icon('send', 20)); send.setAttribute('aria-label', gen ? '让他回复' : '发送'); };
    window.__eveSyncSend = syncSend;
    ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(120, ta.scrollHeight) + 'px'; syncSend(); });
    ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229 && (enterSend || matchMedia('(pointer:fine)').matches)) { e.preventDefault(); doSend(); } });
    send.onclick = () => { if (!ta.value.trim() && tapMode()) { if (!busy) { clearTimeout(timer); reply(); window.eveBeep?.('send'); } return; } doSend(); };
    // + opens an iOS-style app list: glass rows rise from the bottom with a staggered spring; scroll up for the rest
    const pmClose = () => { if (!tools.classList.contains('show')) return; tools.classList.remove('show'); plus.classList.remove('x'); window.eveBeep?.('sheetClose'); };
    plus.onclick = () => { if (tools.classList.contains('show')) return pmClose(); buildTools(); tools.classList.add('show'); plus.classList.add('x'); ta.blur(); window.eveBeep?.('sheetOpen'); const L = tools.querySelector('.pm-list'); L.scrollTop = L.scrollHeight; };
    tools.querySelector('.pm-bg').onclick = pmClose;

    let ready = Promise.resolve();
    function load() { ready = doLoad(); return ready; }
    async function doLoad() {
      c = await char(charId); mask = await maskFor(charId);
      if (!c) { toast('角色不存在'); return; }
      syncSend();
      page.classList.toggle('offline', c.mode === 'offline');
      title.replaceChildren(...[h('b', {}, c.remark || c.name), h('small', {}, c.subtitle || (c.mode === 'offline' ? 'face to face' : 'always online')),
        c.mood ? h('span.modechip', {}, c.mood) : null].filter(Boolean));
      title.dataset.sub = c.subtitle || 'Weep with me, mourn with me';
      page.style.setProperty('--cfs', (c.fontSize || 14) + 'px'); page.classList.toggle('no-time', c.showTime === false);
      buildTools();
      list = await messages(c.id);
      if (!list.length && c.greeting && !c.greeted) {
        c.greeted = true; await saveChar(c);
        for (const line of c.greeting.split('\n').filter(Boolean)) list.push(await addMessage({ charId: c.id, role: 'assistant', content: line, mode: c.mode || 'online' }));
      }
      await renderAll();
      scrollEnd(false);
      if (!headless) ensureKo();
      if (!headless && inflight.has(c.id)) { const t = h('div.m', { 'data-role': 'assistant' }, h('div.rail', {}, h('i')), h('div.b.typing', {}, h('span'), h('span'), h('span'))); msgs.append(t); scrollEnd(); inflight.get(c.id).finally(() => { if (!gone) load(); }); return; }
      if (headless) return;
      const lastReal = list.filter(m => m.kind !== 'sys').slice(-1)[0];
      if (lastReal && lastReal.role === 'assistant') {
        const ax = await anxCfg();
        if (ax.on && Date.now() - lastReal.at > ax.wait * 60000 && !lastReal.anxDone) { lastReal.anxDone = true; await updateMessage(lastReal); setTimeout(() => reply({ anxious: true }), 1200); }
        else armAnxious();
      }
    }

    async function callNow() {
      const { startCall } = await import('./call.js');
      startCall({ c, onLogged: async m => { const prev = list[list.length - 1]; list.push(m); msgs.append(live(await node(m, prev))); linkRails(); scrollEnd(); } });
    }
    function toolSheet() {
      const on = { ...(c.tools || {}) };
      const out = h('p.tb-out');
      const s = sheet('工具箱', h('div.cs', {}, h('div.cs-card', {}, ...TOOLS.map(([k, n]) => h('div.cs-row', {}, h('span', {}, n), toggle(!!on[k], v => on[k] = v)))),
        h('div.btns', {}, h('button.btn', { onclick: async () => { out.textContent = '…'; try { out.textContent = await weather(c.city || ''); } catch (e) { out.textContent = e.message; } } }, '看看' + (c.city || '他那边') + '的天气')), out),
        { actions: [h('button.btn.ghost', { onclick: () => s.close() }, '取消'), h('button.btn.dark', { onclick: async () => { c.tools = on; await saveChar(c); s.close(); } }, '保存')] });
    }
    function callEl(m) {
      const mine = m.role === 'user', d = m.call?.duration || 0, miss = !d;
      const wrap = h('div.cardx'); wrap.innerHTML = `<button class="cc-call${miss ? ' is-miss' : ''}"><span class="cc-call__ico"><svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M6.6 2.8c.6-.3 1.3-.1 1.6.5l1.9 3.4c.3.6.2 1.3-.3 1.7L8.4 9.6c1.1 2.4 3.4 4.8 6 6l1.2-1.4c.4-.5 1.1-.6 1.7-.3l3.4 1.9c.6.3.8 1 .5 1.6l-1 2c-.5 1-1.6 1.6-2.7 1.4C10.4 19.8 4.2 13.6 3.2 6.5c-.2-1.1.4-2.2 1.4-2.7z"/></svg></span><span class="cc-call__txt"><b>语音通话</b><span>${miss ? (mine ? '已取消' : '未接') : String(Math.floor(d / 60)).padStart(2, '0') + ':' + String(d % 60).padStart(2, '0')}</span></span><span class="cc-call__src">${mine ? '你打给' + (c.remark || c.name) : (c.remark || c.name) + ' 打来'}</span></button>`;
      wrap.onclick = () => { const tr = m.call?.transcript || []; if (!tr.length) { callNow(); return; }
        sheet('通话记录', h('div.find-l', {}, ...tr.map(x => h('div.find-r', {}, h('time', {}, x.who === 'me' ? (mask.name || '我') : (c.remark || c.name)), h('p', {}, x.text))))); };
      return wrap;
    }
    function textPhoto() {
      const d = area('', '画面里有什么', 5);
      const s = sheet('文字图', h('div', {}, d), { actions: [h('button.btn.dark', { onclick: async () => { const v = d.value.trim(); if (!v) return; s.close(); await ready;
        const m = await addMessage({ charId: c.id, role: 'user', kind: 'tpic', content: v, mode: c.mode || 'online' }); window.eveBeep?.('send');
        const prev = list[list.length - 1]; list.push(m); msgs.append(live(await node(m, prev))); linkRails(); scrollEnd();
        if (tapMode()) return; clearTimeout(timer); timer = setTimeout(reply, (c.delaySec ?? 1.4) * 1000); } }, '发送')] });
    }
    function buildTools() {
      let i = 0; const t = (ic, label, fn) => h('button.pm-row', { style: { '--i': i++ }, onclick: () => { pmClose(); fn(); } }, h('span.pm-ic', {}, icon(ic, 22)), h('span', {}, label));
      tools.querySelector('.pm-list').replaceChildren(
        t('pin', c.mode === 'offline' ? '回线上' : '见面', toggleMode),
        t('image', '图片', sendPhotos),
        t('doc', '文字图', textPhoto),
        t('mail', '转账', transfer),
        t('box', '红包', () => cardSheet('hongbao')),
        t('heart', '亲属卡', () => cardSheet('kin')),
        t('pin', '位置', () => cardSheet('loc')),
        t('wave', '分享音乐', () => cardSheet('music')),
        t('orbit', '发动态', async () => { toast('他在想发什么…'); try { await postMoment(c); toast('他发了一条动态'); } catch (e) { toast(e.message); } }),
        t('phone', '语音通话', callNow),
        t('tool', '工具箱', toolSheet),
        t('search', '查找', findSheet),
        t('trash', '清空', clearAll),
      );
    }

    // ---------- captions beside avatars: line 1 follows the name unless set; line 2 = Korean of line 1, auto ----------
    const capLine = (me) => me ? ((c.capMe || '').trim() || mask.name || '你') : ((c.cap1 || '').trim() || c.remark || c.name);
    const capKo = (me) => { const src = capLine(me); const k = me ? c.capMeKo : c.cap1Ko; return k && k.src === src ? k.ko : ''; };
    async function ensureKo() {
      let changed = false;
      for (const me of [false, true]) {
        const src = capLine(me); const key = me ? 'capMeKo' : 'cap1Ko';
        if (c[key]?.src === src) continue;
        const cache = await kvGet('ko:' + src);
        let ko = cache;
        if (!ko) { try { const p = await profileFor('chat'); ko = (await complete(p, [{ role: 'system', content: '把用户给的这一句翻译成自然、好看的韩语。只输出韩语译文，不要引号、注音或解释。' }, { role: 'user', content: src }], { stream: false, max_tokens: 60, temperature: 0.3, feature: '翻译' })).trim().split('\n')[0]; if (ko) await kvSet('ko:' + src, ko); } catch { ko = ''; } }
        if (ko) { c[key] = { src, ko }; changed = true; }
      }
      if (changed) { await saveChar(c); msgs.querySelectorAll('.m').forEach(r => { const me = r.classList.contains('me'); const k = r.querySelector('.cap2'); if (k) k.textContent = capKo(me); }); }
    }

    // ---------- 状态 / 心声 (after lover's state panel, eve glass) ----------
    let pendingState = null;
    const ST_LINE = /^[-*•\s]*(好感度?|焦虑值?|占有欲?|性欲值?|欲望值?|表层情绪|深层情绪|内心独白)\s*[:：]/;
    const KEYS = [['aff', '好感', 'AFFECTION', /好感度?/], ['anx', '焦虑', 'ANXIETY', /焦虑值?/], ['pos', '占有', 'POSSESSION', /占有欲?/], ['des', '欲望', 'DESIRE', /性欲值?|欲望/]];
    // 心声 lives only as long as its rounds stay unsummarized: every summary (每30条) clears the 心声 it folded away (user 2027-01-02)
    async function takeState(txt) {
      const get = re => { const mm = txt.match(new RegExp('(?:' + re.source + ')\\s*[:：]\\s*([^\\n]+)')); return mm ? mm[1].trim() : ''; };
      const prev = c.state || { aff: 30, anx: 10, pos: 10, des: 10 }; const nx = { ...prev }; const delta = {};
      for (const [k, , , re] of KEYS) { const v = parseInt(get(re)); if (!isNaN(v)) { nx[k] = Math.max(0, Math.min(100, v)); delta[k] = nx[k] - (prev[k] ?? nx[k]); } }
      const surface = get(/表层情绪/), deep = get(/深层情绪/), thought = get(/内心独白|心声/);
      c.state = nx; if (thought) { c.thought = thought.slice(0, 80); c.thoughtAt = Date.now(); } if (surface) c.mood = surface.split(/[、，,\s]/)[0].slice(0, 8);
      await saveChar(c);
      const snap = { at: Date.now(), ...nx, delta, surface, deep, thought };
      const arr = (await kvGet('states:' + c.id)) || []; arr.push(snap); await kvSet('states:' + c.id, arr.slice(-200));
      pendingState = snap;
    }
    function bars(st, delta = {}) {
      return h('div.st-bars', {}, ...KEYS.map(([k, zh, en]) => { const v = st[k] ?? 0, d = delta[k] || 0;
        return h('div.st-bar', {}, h('span', {}, zh), h('i', {}, h('b', { style: { width: v + '%' } })), h('em', {}, c.showNums === false ? '' : String(v)), h('small', {}, d ? (d > 0 ? '+' + d : String(d)) : '')); }));
    }
    function stateCard(m) {
      const st = m.state; if (!st || c.innerVoice === false) return null;
      const card = h('div.st-card', { 'data-sid': m.id },
        h('div.st-head', {}, h('small', {}, 'INNER'), h('span', {}, st.surface || '——'), st.deep ? h('span.deep', {}, '· ' + st.deep) : null, icon('down', 14)),
        st.thought ? h('p.st-th', {}, st.thought) : null,
        h('div.st-more', {}, bars(st, st.delta)));
      card.onclick = () => { card.classList.toggle('open'); if (card.classList.contains('open')) setTimeout(() => card.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 360); };
      return card;
    }

    // ---------- 心声: tap his avatar ----------
    async function innerCard() {
      const arr = ((await kvGet('states:' + c.id)) || []).slice().reverse();
      const old = ((await kvGet('thoughts:' + c.id)) || []).slice().reverse().map(x => ({ at: x.at, thought: x.text, surface: x.mood }));
      // every reply's 心声 ever saved on the messages themselves, plus the state log (user 2027-01-02: 大卡片保存每一句的心声)
      let allMsgs = []; try { allMsgs = await messages(c.id); } catch { allMsgs = list; }
      const live = allMsgs.filter(m => !m.summarized && !m.system); const cutAt = allMsgs.some(m => m.summarized) && live.length ? Math.min(...live.map(m => m.at || 0)) - 1 : 0;
      const onMsgs = allMsgs.filter(m => !m.summarized && m.state?.thought).map(m => ({ ...m.state, at: m.state.at || m.at }));
      const seen = new Set(); const stream = [...arr, ...onMsgs, ...old].filter(x => x.thought && (x.at || 0) > cutAt).sort((a, b) => (b.at || 0) - (a.at || 0))
        .filter(x => { const k = x.thought + '|' + Math.round((x.at || 0) / 5000); if (seen.has(k)) return false; seen.add(k); return true; });
      const st = c.state || { aff: 30, anx: 10, pos: 10, des: 10 };
      sheet(null, h('div.inner', {},
        h('div.inner-h', {}, h('small', {}, 'INNER VOICE'), h('b', {}, c.thought || '……'), h('span', {}, [c.mood, c.doing, c.thoughtAt ? fmtTime(c.thoughtAt) : ''].filter(Boolean).join(' · '))),
        h('div.inner-st.glass', {}, bars(st, arr[0]?.delta || {})),
        stream.length > 1 ? h('div.inner-l', {}, ...stream.slice(1).map(x => h('div', {}, h('time', {}, fmtTime(x.at)), h('p', {}, x.thought, x.surface ? h('em', {}, ' · ' + x.surface) : null)))) : null));
    }

    // ---------- 引用 + 查找 ----------
    let quoting = null; const qchip = h('div.qchip');
    function setQuote(m) {
      quoting = m ? { id: m.id, text: String(m.content).split('|')[0].slice(0, 60), who: m.role === 'user' ? (mask.name || '我') : (c.remark || c.name) } : null;
      qchip.replaceChildren(...(quoting ? [h('span', {}, quoting.who + '：' + quoting.text), h('button', { onclick: () => setQuote(null) }, icon('close', 14))] : []));
      qchip.classList.toggle('show', !!quoting); if (quoting) ta.focus();
    }
    composer.prepend(qchip);
    // 心声 stays tucked away; the first star of his reply reveals it
    msgs.addEventListener('click', e => {
      const rail = e.target.closest('.rail'); if (!rail) return; const row = rail.closest('.m'); if (!row || row.classList.contains('me')) return;
      let n = row.nextElementSibling;
      while (n && !n.classList.contains('st-card') && !(n.classList.contains('m') && n.querySelector('.who'))) n = n.nextElementSibling;
      if (n && n.classList.contains('st-card')) { n.classList.toggle('shown'); if (n.classList.contains('shown')) setTimeout(() => n.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 80); return; }
      // this reply carried no state: the star still opens the small 心声 card (his latest one), never the big avatar card
      if (c.innerVoice === false) return;
      let last = row; for (let x = row.nextElementSibling; x && x.classList.contains('m') && !x.querySelector('.who') && !x.classList.contains('me'); x = x.nextElementSibling) last = x;
      const open = last.nextElementSibling; if (open && open.classList.contains('st-tmp')) { open.remove(); return; }
      const prev = [...msgs.querySelectorAll('.st-card:not(.st-tmp)')].filter(x => x.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).pop();
      const card = prev ? prev.cloneNode(true) : stateCard({ id: 'tmp', state: { ...(c.state || { aff: 30, anx: 10, pos: 10, des: 10 }), surface: c.mood || '', thought: c.thought || '……' } }); if (!card) return;
      card.classList.add('st-tmp', 'shown'); card.classList.remove('open'); card.onclick = () => { card.classList.toggle('open'); if (card.classList.contains('open')) setTimeout(() => card.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 360); }; last.after(card); setTimeout(() => card.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 80);
    });
    function findSheet() {
      const q = input('', '搜索聊天记录', 'search'); const out = h('div.find-l');
      let favOnly = false;
      const run = () => { const k = q.value.trim(); out.replaceChildren(...(k || favOnly ? list.filter(m => m.kind !== 'sys' && (!favOnly || m.fav) && (!k || String(m.content).includes(k))).slice(-60).reverse().map(m =>
        h('button.find-r', { onclick: async () => { s.close(); const n = await showMsg(m.id); if (n) { n.scrollIntoView({ block: 'center', behavior: 'smooth' }); n.classList.add('flash'); setTimeout(() => n.classList.remove('flash'), 1600); } } },
          h('time', {}, (m.role === 'user' ? (mask.name || '我') : (c.remark || c.name)) + ' · ' + fmtTime(m.at)), h('p', {}, String(m.content).split('|')[0]))) : [])); };
      q.addEventListener('input', run);
      const seg = h('div.seg', { style: { marginBottom: '10px' } }); const draw = () => seg.replaceChildren(...[[false, '全部'], [true, '收藏']].map(([v, n]) => h('button' + (favOnly === v ? '.on' : ''), { onclick: () => { favOnly = v; draw(); run(); } }, n))); draw();
      const s = sheet('查找聊天记录', h('div', {}, seg, q, out)); setTimeout(() => q.focus(), 300);
    }

    // ---------- 聊天设置 (star, top-right) ----------
    async function openSettings() {
      const row = (label, ctrl) => h('div.cs-row', {}, h('span', {}, label), ctrl);
      const num = (v, min, max, step = 1) => { const i = h('input.in.cs-num', { type: 'number', value: v, min, max, step, inputmode: 'decimal' }); return i; };
      const f = {
        remark: input(c.remark || '', c.name), subtitle: input(c.subtitle || '', 'Weep with me, mourn with me'),
        cap1: input(c.cap1 || '', c.remark || c.name), capMe: input(c.capMe || '', mask.name || '你'),
        maxLines: num(c.maxLines || 5, 1, 10), delay: num(c.delaySec ?? 1.4, 0, 30, .5),
        font: num(c.fontSize || 14, 12, 20), ctx: num(c.ctxN || 24, 6, 80, 2),
      };
      let autoOn = !!c.autoOn; f.rmode = (() => { const w = h('div.cs-seg', {}); w.value = c.replyMode || 'auto';
        const bs = [['auto', '立即回复'], ['tap', '点击生成']].map(([v, n]) => h('button', { type: 'button', class: w.value === v ? 'on' : '', onclick: () => { w.value = v; bs.forEach(b => b.classList.toggle('on', b.dataset.v === v)); } }, n));
        bs.forEach((b, i) => b.dataset.v = ['auto', 'tap'][i]); w.append(...bs); return w; })();
      f.freq = h('select.in.cs-sel', {}, ...[['hi', '高 · 5–15 分钟'], ['mid', '中 · 30–90 分钟'], ['lo', '低 · 5–8 小时']].map(([v, n]) => h('option', { value: v, selected: (c.autoFreq || 'mid') === v }, n)));
      f.sleepS = h('input.in.cs-sel', { type: 'time', value: c.sleepS ?? '00:30' }); f.sleepE = h('input.in.cs-sel', { type: 'time', value: c.sleepE ?? '08:00' });
      f.autoCap = num(c.autoCap || 6, 1, 30);
      const ax0 = await anxCfg(); let anxOn = !!ax0.on; f.anxWait = num(ax0.wait, 1, 600); f.anxCount = num(ax0.count, 1, 10);
      const bi0 = c.bi || await kvGet('bilingual', { on: false, lang: '英语' }); let biOn = !!bi0.on;
      f.biLang = h('select.in.cs-sel', {}, ...['英语', '日语', '韩语', '法语', '德语', '西班牙语', '俄语', '粤语'].map(l => h('option', { value: l, selected: (bi0.lang || '英语') === l }, l)));
      f.voice = input(c.voice || '', '音色 ID');
      let vision = c.vision !== false; let showTime = c.showTime !== false, timeSense = c.timeSense !== false, innerVoice = c.innerVoice !== false, showNums = c.showNums !== false;
      f.city = input(c.city || '', '和你同一座城市');
      const TZ = [['', '和我一样'], ['Asia/Shanghai', '北京'], ['Asia/Tokyo', '东京'], ['Asia/Seoul', '首尔'], ['Europe/London', '伦敦'], ['Europe/Paris', '巴黎'], ['America/New_York', '纽约'], ['America/Los_Angeles', '洛杉矶'], ['Australia/Sydney', '悉尼']];
      f.tz = h('select.in.cs-sel', {}, ...TZ.map(([v, n]) => h('option', { value: v, selected: (c.tz || '') === v }, n)));
      const sec = (t, ...kids) => h('div.cs-sec', {}, h('div.cs-t', {}, t), h('div.cs-card', {}, ...kids));
      const s = sheet('聊天设置', h('div.cs', {},
        sec('Display', field('备注名', f.remark), field('标题小字', f.subtitle), field('他头像旁', f.cap1), field('你头像旁', f.capMe)),
        sec('Reply', row('回复方式', f.rmode), row('一次最多回几条', f.maxLines), row('等几秒再回', f.delay), row('上下文条数', f.ctx)),
        sec('Voice', field('他的音色', f.voice)),
        sec('Bilingual', row('双语回复', toggle(biOn, v => biOn = v)), row('他说的语言', f.biLang)),
        sec('Time', row('时间感知', toggle(timeSense, v => timeSense = v)), row('显示消息时间', toggle(showTime, v => showTime = v)), field('他在哪座城市', f.city), row('他的时区', f.tz)),
        sec('Inner', row('让他看图', toggle(vision, v => vision = v)), row('心声与状态', toggle(innerVoice, v => innerVoice = v)), row('显示具体数值', toggle(showNums, v => showNums = v))),
        sec('Anxious', row('焦虑连发', toggle(anxOn, v => anxOn = v)), row('多久没回开始（分钟）', f.anxWait), row('最多连发几轮', f.anxCount)),
        sec('Auto', row('自主生成', toggle(autoOn, v => autoOn = v)), row('频率', f.freq), row('他几点睡', f.sleepS), row('几点醒', f.sleepE), row('每天最多', f.autoCap)),
        sec('Input', row('回车发送', toggle(enterSend, v => { enterSend = v; syncEnter(); kvSet('enterSend', v); }))),
        sec('Look', row('聊天字号', f.font))),
        { actions: [h('button.btn.ghost', { onclick: () => s.close() }, '取消'), h('button.btn.dark', { onclick: async () => {
          Object.assign(c, { remark: f.remark.value.trim(), subtitle: f.subtitle.value.trim(), cap1: f.cap1.value.trim(), capMe: f.capMe.value.trim(),
            maxLines: Math.max(1, Math.min(10, +f.maxLines.value || 5)), delaySec: Math.max(0, Math.min(30, +f.delay.value)), ctxN: Math.max(6, Math.min(80, +f.ctx.value || 24)),
            fontSize: Math.max(12, Math.min(20, +f.font.value || 14)), vision, showTime, timeSense, innerVoice, showNums, autoOn, autoFreq: f.freq.value, sleepS: f.sleepS.value, sleepE: f.sleepE.value, autoCap: Math.max(1, Math.min(30, +f.autoCap.value || 6)), anx: { on: anxOn, wait: Math.max(1, +f.anxWait.value || 5), count: Math.max(1, Math.min(10, +f.anxCount.value || 3)) }, city: f.city.value.trim(), tz: f.tz.value, replyMode: f.rmode.value, bi: { on: biOn, lang: f.biLang.value }, voice: f.voice.value.trim() });
          await saveChar(c); s.close(); await load(); ensureKo(); syncSend();
        } }, '保存')] });
    }

    // ---------- rendering ----------
    let avatarC = '', avatarU = '';
    let win = 80, growing = false;
    el.addEventListener('scroll', async () => {
      if (growing || el.scrollTop > 120 || win >= list.length) return;
      growing = true; const h0 = el.scrollHeight; win += 80; await renderAll(); el.scrollTop += el.scrollHeight - h0; growing = false;
    }, { passive: true });
    async function showMsg(id) { const i = list.findIndex(x => x.id === id); if (i >= 0 && i < list.length - win) { win = list.length - i + 10; await renderAll(); } return msgs.querySelector(`[data-id="${id}"]`); }
    async function renderAll() {
      avatarC = await avatarUrl(c); avatarU = mask.avatar ? await (await import('../db.js')).blobUrl(mask.avatar) : '';
      const frag = document.createDocumentFragment();
      // long histories: only the newest WIN messages are drawn; scrolling to the top draws earlier ones
      const from = Math.max(0, list.length - win); let prev = list[from - 1] || null;
      if (from > 0) frag.append(h('div.more-up', {}, '· · ·'));
      for (const m of list.slice(from)) { frag.append(await node(m, prev)); prev = m; }
      msgs.replaceChildren(frag);
      linkRails(); verSwitch();
    }
    function av(isMe) {
      const u = isMe ? avatarU : avatarC; const d = h('div.av.sm');
      if (u) d.style.backgroundImage = `url(${u})`; else d.textContent = ((isMe ? mask.name : c.name) || '·').slice(0, 1);
      return d;
    }
    function actsHtml(txt) {
      // （动作） or *动作* → action font
      const esc = s => s.replace(/[&<>]/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[x]));
      return esc(txt).replace(/（([^）]*)）|\(([^)]*)\)|\*([^*]+)\*/g, (_, a, b, d) => `<span class="act">${a ?? b ?? d}</span>`);
    }
    async function node(m, prev) {
      const frag = document.createDocumentFragment();
      if (!prev || m.at - prev.at > GAP_SEP) frag.append(h('div.tsep', {}, fmtTime(m.at)));
      if (m.kind === 'sys') { frag.append(sysNote(m)); return frag; }
      if (m.role === 'assistant' && !m.kind && ST_LINE.test(m.content || '')) return frag;   // a state line that leaked in an older version
      if (m.kind === 'recall') { frag.append(recallNote(m)); return frag; }
      const isMe = m.role === 'user';
      if (m.mode === 'offline') {
        const paras = (await applyRegex(m.content, 'offline')).split('\n').filter(Boolean);
        const box = h('div.scene' + (isMe ? '.me' : ''), { 'data-id': m.id });
        if (!prev || prev.role !== m.role || prev.mode !== 'offline') box.append(h('span.nm', {}, isMe ? (mask.name || 'you') : (c.enName || c.name)));
        for (const p of paras) box.append(h('p', { html: actsHtml(p) }));
        bindPress(box, m); frag.append(box); if (m.state) { const sc = stateCard(m); if (sc) frag.append(sc); } return frag;
      }
      const run = prev && prev.role === m.role && prev.kind !== 'sys' && prev.mode !== 'offline' && m.at - prev.at < GAP_RUN;
      const row = h('div.m' + (isMe ? '.me' : '') + (m.fav ? '.fav' : ''), { 'data-id': m.id, 'data-role': m.role });
      if (!run) row.append(h('div.who', {}, isMe ? av(true) : h('button.who-av', { onclick: e => { e.stopPropagation(); innerCard(); } }, av(false)), h('div.caps', {},
        h('div.cap1', {}, capLine(isMe)),
        h('div.cap2', {}, capKo(isMe)))));
      row.append(h('div.rail', {}, h('i')));
      if (m.kind === 'photos') {
        row.append(await photoStack(m));
      } else if (m.kind === 'call') {
        row.append(callEl(m));
      } else if (CARDS[m.kind]) {
        row.append(cardEl(m));
      } else if (m.kind === 'tpic') {
        // 文字图: a picture told in words — framed like a print but clearly not a real photo (user 2027-01-02)
        if (m.quote) row.append(h('div.qref', {}, m.quote.who + '：' + m.quote.text));
        row.append(h('div.b.tpic', {}, h('div.tp-top', {}, h('span', {}, 'TEXT PHOTO'), h('span', {}, '文字图')), h('p.tp-d', {}, m.content), h('div.tp-foot', {}, h('span', {}, '◌ no image'), h('span', {}, fmtTime(m.at)))));
      } else if (m.kind === 'voice') {
        // a "voice" message: a bar with a wave and seconds; 转文字 shows what was said
        const sec = Math.max(1, Math.min(60, Math.ceil(String(m.content).length / 4)));
        const t = h('p.vc-t', {}, m.content);
        const b = h('div.b.vc', { style: { width: Math.min(100, 38 + sec * 2.4) + '%' } },
          h('span.vc-wave', {}, ...[6, 12, 9, 15].map(px => h('i', { style: { height: px + 'px' } }))), h('span.vc-s', {}, sec + '″'),
          h('button.vc-tx', { type: 'button', onclick: e => { e.stopPropagation(); b.classList.toggle('open'); } }, '转文字'), t);
        if (m.quote) row.append(h('div.qref', {}, m.quote.who + '：' + m.quote.text));
        row.append(b);
      } else if (m.kind === 'ticket') {
        const [amt, note] = (m.content || '').split('|');
        row.append(h('div.ticket', {}, h('div.amt', {}, h('small', {}, '¥'), amt || '0'), h('div.tn', {}, note || (isMe ? '给你的' : '拿去花')), h('div.ts', {}, isMe ? 'TRANSFER · SENT' : 'TRANSFER · FOR YOU')));
      } else {
        const b = h('div.b');
        const [main, tr] = m.content.split(/\s*\/\/\s*/);
        const shown = await applyRegex(tr != null && !isMe ? main : m.content, 'chat');
        if (/<[a-z][\s\S]*>/i.test(shown)) b.innerHTML = shown; else b.textContent = shown;
        if (tr != null && !isMe) b.append(h('span.tr', {}, tr));
        if (m.failed) b.classList.add('fail');
        if (m.quote) row.append(h('div.qref', {}, m.quote.who + '：' + m.quote.text));
        row.append(b);
        if (m.edited) row.append(h('div.edited', {}, '已编辑'));
      }
      bindPress(row, m);
      frag.append(row); if (m.state) { const sc = stateCard(m); if (sc) frag.append(sc); } return frag;
    }
    function recallNote(m) {
      const me = m.role === 'user';
      const n = h('div.sysn', { 'data-id': m.id }, me ? '你撤回了一条消息' : `${c.remark || c.name} 撤回了一条消息`);
      if (me && m.recalled && Date.now() - m.at < 10 * 60000) n.append(h('span.acts', {}, h('button', { onclick: () => { ta.value = m.recalled; ta.dispatchEvent(new Event('input')); ta.focus(); } }, '重新编辑')));
      if (m.recalled) { const peek = h('div.rc-peek', {}, String(m.recalled).split('|')[0]); peek.hidden = true;
        n.append(h('span.acts', {}, h('button', { onclick: e => { peek.hidden = !peek.hidden; e.currentTarget.textContent = peek.hidden ? '查看' : '收起'; } }, '查看')), peek); }
      return n;
    }
    async function recall(m) {
      m.recalled = m.content; m.kind = 'recall'; m.content = ''; await updateMessage(m);
      const old = msgs.querySelector(`[data-id="${m.id}"]`); if (old) { old.replaceWith(recallNote(m)); linkRails(); } else renderAll();
    }
    function sysNote(m) {
      const n = h('div.sysn', { 'data-id': m.id }, m.content);
      if (m.memId) {
        n.append(h('span.acts', {},
          h('button', { onclick: async () => { const r = (await mem.list(c.id, 'candidate')).find(x => x.id === m.memId); if (r) await mem.approve(r, 'long'); m.content = '已记住：' + m.content.replace(/^他想记住：/, ''); delete m.memId; await updateMessage(m); n.replaceWith(sysNote(m)); toast('已放进长期记忆'); } }, '记住'),
          h('button', { onclick: async () => { await mem.remove(m.memId); await removeMessage(m.id); n.remove(); } }, '忽略')));
      }
      if (m.retry) n.append(h('span.acts', {}, h('button', { onclick: () => { removeMessage(m.id); n.remove(); list = list.filter(x => x.id !== m.id); reply(); } }, '重试')));
      return n;
    }
    function linkRails() {
      const rows = [...msgs.querySelectorAll('.m')];
      rows.forEach((r, i) => {
        const nx = r.nextElementSibling, pv = r.previousElementSibling;
        r.classList.toggle('cont-down', !!(nx && nx.classList.contains('m') && nx.dataset.role === r.dataset.role && !nx.querySelector('.who')));
        r.classList.toggle('cont-up', !!(pv && pv.classList.contains('m') && pv.dataset.role === r.dataset.role && !r.querySelector('.who')));
      });
    }
    const live = f => { for (const x of (f.children || [f])) x.classList?.add('enter'); return f; };
    function scrollEnd(smooth = true) { requestAnimationFrame(() => el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })); }
    function bindPress(node, m) {
      // one entry: tap a bubble (his or yours) for the tool row; no long-press menu
      node.addEventListener('contextmenu', e => e.preventDefault());
      node.addEventListener('click', e => { const b = e.target.closest('.b') || (node.classList.contains('scene') ? node : null); if (b && !b.classList.contains('typing') && !e.target.closest('.qt,a,button,img,.card')) quickTools(b, m); });
    }
    // tap his bubble: a small row under it — 重回 (latest reply only), 朗读, 复制, 更多; tap again to hide
    function quickTools(b, m) {
      const row = b.closest('.m') || b; const open = row.querySelector('.qt');
      msgs.querySelectorAll('.qt,.qt2').forEach(x => x.remove()); if (open) return;
      const lastAI = [...list].reverse().find(x => x.role === 'assistant' && x.kind !== 'sys');
      const isLatest = lastAI && list.indexOf(m) >= list.findLastIndex(x => x.role === 'user');
      const btn = (ic, fn) => h('button', { onclick: e => { e.stopPropagation(); fn(); } }, icon(ic, 15));
      const speak = () => { TTS.unlock(); TTS.speak(String(m.content || '').split(/\s*\/\/\s*/)[0], { voice: c.voice || '' }); };
      // 更多: the extras open in the same row and the button rides to the end as ×; closing slides it back (inline overflow bar)
      const moreBtn = h('button.qmore', { 'aria-label': '更多', onclick: e => { e.stopPropagation(); toggleMore(); } }, h('span.qm-a', {}, icon('more', 15)), h('span.qm-b', {}, icon('close', 14)));
      let grp = null;
      const toggleMore = () => {
        if (grp && qt.classList.contains('open')) { qt.classList.remove('open'); grp.style.maxWidth = '0px'; const g = grp; grp = null; setTimeout(() => g.remove(), 420); return; }
        grp = h('span.qx-g', {}, ...more().filter(Boolean)); qt.insertBefore(grp, moreBtn);
        const w = grp.scrollWidth; grp.style.maxWidth = '0px'; grp.getBoundingClientRect(); qt.classList.add('open'); grp.style.maxWidth = w + 'px';
        setTimeout(() => qt.scrollTo({ left: qt.scrollWidth, behavior: 'smooth' }), 200); reveal(qt);
      };
      let qt; qt = h('div.qt', {}, m.role === 'assistant' && isLatest && !busy ? btn('refresh', () => { qt.remove(); regenAsk(); }) : null, m.role === 'assistant' ? btn('wave', speak) : null,
        btn('doc', () => { navigator.clipboard?.writeText(m.content); toast('已复制'); close(); }), moreBtn);
      const close = () => row.querySelectorAll('.qt,.qt2').forEach(x => x.remove());
      // 更多: the rest slide into the same row, same glass, no sheet
      const more = () => [
        btn('reply', () => { close(); setQuote(m); }),
        btn('heart', async () => { close(); m.fav = !m.fav; await updateMessage(m); row.classList.toggle('fav', !!m.fav); toast(m.fav ? '收藏了' : '取消收藏'); }),
        btn('edit', () => { close(); edit(m); }),
        m.role === 'assistant' ? btn('spark', async () => { close(); await mem.add(c.id, 'long', m.content, { from: '手动' }); toast('已存进长期记忆'); }) : null,
        m.role === 'user' && m.kind !== 'recall' ? btn('refresh', () => { close(); recall(m); }) : null,
        btn('trash', async () => { close(); await removeMessage(m.id); list = list.filter(x => x.id !== m.id); renderAll(); })];
      row.append(qt); reveal(qt);
    }
    // keep the tool row above the composer: scroll down just enough when it opens or grows
    function reveal(node) {
      requestAnimationFrame(() => { const lim = composer.getBoundingClientRect().top - 12, r = node.getBoundingClientRect();
        if (r.bottom > lim) el.scrollBy({ top: r.bottom - lim, behavior: 'smooth' }); });
    }
    function edit(m) {
      const i = h('textarea.in', { value: m.content, rows: 4 });
      const s = sheet('编辑消息', i, { actions: [h('button.btn.ghost', { onclick: () => s.close() }, '取消'), h('button.btn.dark', { onclick: async () => { if (m.content !== i.value) m.edited = true; m.content = i.value; await updateMessage(m); s.close(); renderAll(); } }, '保存')] });
    }

    // ---------- sending ----------
    async function doSend(kind) {
      const v = ta.value.trim(); if (!v) return;
      msgs.querySelectorAll('.vsw').forEach(x => x.remove());
      await ready;
      ta.value = ''; ta.style.height = 'auto'; syncSend();
      clearTimeout(anxTimer); anxRound = 0;
      const lines = c.mode === 'offline' || kind === 'voice' ? [v] : v.split('\n').filter(Boolean);
      for (const line of lines) {
        const m = await addMessage({ charId: c.id, role: 'user', content: line, mode: c.mode || 'online', ...(kind === 'voice' ? { kind: 'voice' } : {}), ...(quoting ? { quote: quoting } : {}) });
        quoting && setQuote(null); window.eveBeep?.('send');
        const prev = list[list.length - 1]; list.push(m); msgs.append(live(await node(m, prev)));
      }
      linkRails(); scrollEnd();
      if (tapMode()) return; // 点击生成: he waits until you tap ✦
      // wait a beat so several quick messages get one reply, like a real person reading
      clearTimeout(timer); const wait = c.mode === 'offline' ? 300 : (c.delaySec ?? 1.4) * 1000; timer = setTimeout(reply, wait);
      // he reads first, then starts typing while you wait
      clearTimeout(preT); preTyping?.remove();
      if (c.mode !== 'offline' && wait > 1200) preT = setTimeout(() => { if (busy) return; preTyping = h('div.m', { 'data-role': 'assistant' }, h('div.rail', {}, h('i')), h('div.b.typing', {}, h('span'), h('span'), h('span'))); msgs.append(live(preTyping)); scrollEnd(); }, Math.min(wait * .4, 4000));
    }
    let preT = 0, preTyping = null;
    // ---------- photos: several at once land as one fanned stack, like Messages ----------
    async function sendPhotos() {
      const files = await pickImages(9); if (!files.length) return; await ready;
      const imgs = []; for (const f of files) { try { imgs.push(await saveBlob(await shrinkImage(f, 1280))); } catch (e) { toast(e.message); } }
      if (!imgs.length) return;
      clearTimeout(anxTimer); anxRound = 0;
      const m = await addMessage({ charId: c.id, role: 'user', kind: 'photos', imgs, content: imgs.length > 1 ? `[${imgs.length}张图片]` : '[图片]', mode: c.mode || 'online' });
      window.eveBeep?.('send'); const prev = list[list.length - 1]; list.push(m); msgs.append(live(await node(m, prev))); linkRails(); scrollEnd();
      clearTimeout(timer); timer = setTimeout(reply, (c.delaySec ?? 1.4) * 1000 + 600);
    }
    async function photoStack(m) {
      const urls = await Promise.all((m.imgs || []).map(id => bUrl(id)));
      const st = h('div.pstack' + (urls.length > 1 ? '.multi' : ''));
      let order = urls.map((u, i) => i);
      const cards = urls.map(u => { const im = h('img', { src: u, alt: '', draggable: false }); return h('div.pcard', {}, im); });
      const n = urls.length, num = n > 1 ? h('span.pnum', {}, `1 / ${n}`) : null;
      // each depth in the fan has a pose; dragging blends every card one step toward the front
      const pose = k => { k = Math.min(k, 3); return { x: k === 0 ? 0 : (k % 2 ? 7 : -7), y: k * -3, r: k === 0 ? 0 : (k % 2 ? 4 : -4) * (k > 1 ? 1 / 1.4 : 1) * Math.min(k, 2), s: 1 - k * .03 }; };
      const put = (el, q) => { el.style.transform = `translate(${q.x}px, ${q.y}px) rotate(${q.r}deg) scale(${q.s})`; };
      const lay = (p = 0) => order.forEach((idx, k) => { const el = cards[idx]; el.style.zIndex = String(50 - k); el.style.opacity = k > 3 ? '0' : '1';
        if (k === 0) return put(el, pose(0)); const a = pose(k), b = pose(k - 1); put(el, { x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p, r: a.r + (b.r - a.r) * p, s: a.s + (b.s - a.s) * p }); });
      const count = () => { if (num) num.textContent = `${order[0] + 1} / ${n}`; };
      cards.forEach(cd => st.append(cd)); if (num) st.append(num); lay();
      // swipe right in the chat to page through, no need to open it; a tap opens it full screen
      let sx = 0, sy = 0, dx = 0, t0 = 0, drag = false, axis = '', busy = false;
      const W = () => st.clientWidth || 180;
      st.addEventListener('pointerdown', e => { if (busy) return; sx = e.clientX; sy = e.clientY; dx = 0; t0 = performance.now(); drag = true; axis = ''; try { st.setPointerCapture(e.pointerId); } catch {} });
      st.addEventListener('pointermove', e => {
        if (!drag) return; const mx = e.clientX - sx, my = e.clientY - sy;
        if (!axis) { if (Math.abs(mx) < 6 && Math.abs(my) < 6) return; axis = Math.abs(mx) > Math.abs(my) && n > 1 ? 'x' : 'y'; if (axis === 'x') cards.forEach(c => c.style.transition = 'none'); }
        if (axis !== 'x') return; e.preventDefault(); dx = mx;
        const top = cards[order[0]]; top.style.transform = `translate(${dx}px, ${Math.abs(dx) * -.04}px) rotate(${dx / 16}deg)`;
        lay(Math.min(1, Math.abs(dx) / W()));
        top.style.transform = `translate(${dx}px, ${Math.abs(dx) * -.04}px) rotate(${dx / 16}deg)`;
      });
      const settle = () => { cards.forEach(c => c.style.transition = ''); };
      const up = e => {
        if (!drag) return; drag = false;
        if (axis !== 'x') { settle(); if (!axis) viewPhoto(urls, order[0]); return; }
        const v = dx / Math.max(1, performance.now() - t0); settle();
        if (Math.abs(dx) > W() * .28 || Math.abs(v) > .45) {
          busy = true; const top = cards[order[0]], dir = dx < 0 ? -1 : 1;
          top.style.transform = `translate(${dir * 118}%, -6px) rotate(${dir * 13}deg)`; lay(1);
          setTimeout(() => { top.style.transition = 'none'; order.push(order.shift()); lay(); top.style.opacity = '0';
            requestAnimationFrame(() => { top.style.transition = ''; top.style.opacity = order.indexOf(cards.indexOf(top)) > 3 ? '0' : '1'; busy = false; }); count(); window.eveBeep?.('tick'); }, 200);
        } else lay();
      };
      st.addEventListener('pointerup', up); st.addEventListener('pointercancel', () => { drag = false; settle(); lay(); });
      return st;
    }
    function viewPhoto(urls, i) {
      const im = h('img', { src: urls[i], alt: '' }); const n = h('span', {}, urls.length > 1 ? `${i + 1} / ${urls.length}` : '');
      const ov = h('div.pview', { onclick: () => { ov.classList.remove('on'); setTimeout(() => ov.remove(), 260); } }, im, n);
      let sx = 0; ov.addEventListener('pointerdown', e => sx = e.clientX);
      ov.addEventListener('pointerup', e => { const d = e.clientX - sx; if (Math.abs(d) > 40 && urls.length > 1) { e.stopPropagation(); i = (i + (d < 0 ? 1 : urls.length - 1)) % urls.length; im.src = urls[i]; n.textContent = `${i + 1} / ${urls.length}`; } }, true);
      ov.addEventListener('click', e => { if (Math.abs(e.clientX - sx) > 40) e.stopPropagation(); }, true);
      document.body.append(ov); requestAnimationFrame(() => ov.classList.add('on'));
    }
    // ---------- cards: 红包 / 亲属卡 / 位置 / 分享音乐, both ways ----------
    const CARDS = { hongbao: ['红包', '金额', '祝福语', '塞进红包'], kin: ['亲属卡', '每月额度', '备注', '送给他'], loc: ['位置', '地点', '详细地址', '发送'], music: ['分享音乐', '歌名', '歌手', '分享'] };
    const CARD_TAG = { 红包: 'hongbao', 亲属卡: 'kin', 位置: 'loc', 分享音乐: 'music' };
    function cardSheet(kind) {
      const [title, l1, l2, go] = CARDS[kind];
      const a = input('', l1, kind === 'hongbao' || kind === 'kin' ? 'number' : 'text'), n = input('', l2);
      const s = sheet(title, h('div', {}, field(l1, a), field(l2, n)), { actions: [h('button.btn.ghost', { onclick: () => s.close() }, '取消'), h('button.btn.dark', { onclick: async () => {
        if (!a.value.trim()) return; s.close();
        const m = await addMessage({ charId: c.id, role: 'user', kind, content: `${a.value.trim()}|${n.value.trim()}`, mode: c.mode || 'online' });
        window.eveBeep?.('send'); const prev = list[list.length - 1]; list.push(m); msgs.append(live(await node(m, prev))); linkRails(); scrollEnd();
        clearTimeout(timer); timer = setTimeout(reply, 1400);
      } }, go)] });
    }
    const cardText = m => { const [x, y] = (m.content || '').split('|'); const who = m.role === 'user' ? '' : '';
      return m.kind === 'hongbao' ? `[红包 ¥${x}${y ? ' ' + y : ''}${m.opened ? '（已领取）' : '（还没领）'}]`
        : m.kind === 'kin' ? `[亲属卡 每月¥${x}${y ? ' ' + y : ''}${m.returned ? '（被退还了）' : m.opened ? '（已收下）' : '（还没收下）'}]`
        : m.kind === 'loc' ? `[位置 ${x}${y ? '，' + y : ''}]` : `[分享音乐《${x}》${y ? ' - ' + y : ''}]`; };
    // card markup and look taken from the user's own lover app (chat/cards.js)
    const LV = {
      APPLE: '<svg class="cc-apl" viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true"><path d="M16.4 12.7c0-2 1.6-3 1.7-3.1-1-1.4-2.4-1.6-2.9-1.6-1.2-.1-2.4.7-3 .7-.6 0-1.6-.7-2.6-.7-1.3 0-2.6.8-3.3 2-1.4 2.4-.4 6 1 8 .7 1 1.5 2 2.5 2 1 0 1.4-.6 2.6-.6s1.5.6 2.6.6c1.1 0 1.8-1 2.4-2 .8-1.1 1.1-2.2 1.1-2.3 0 0-2.1-.8-2.1-3zM14.5 6.5c.5-.7.9-1.6.8-2.5-.8 0-1.8.5-2.4 1.2-.5.6-1 1.5-.8 2.4.9.1 1.8-.4 2.4-1.1z"/></svg>',
      NOTE: '<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path d="M9 17.5a2.5 2.5 0 1 1-2.5-2.5c.4 0 .7.1 1 .2V5.5l11-2v11.5a2.5 2.5 0 1 1-2.5-2.5c.4 0 .7.1 1 .2V7.3l-8 1.4z"/></svg>',
      PIN: '<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path d="M12 2.5a6.5 6.5 0 0 1 6.5 6.5c0 4.6-6.5 12.5-6.5 12.5S5.5 13.6 5.5 9A6.5 6.5 0 0 1 12 2.5zm0 4a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z"/></svg>',
      PLAY: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>',
      MAP: '<svg class="cc-map__svg" viewBox="0 0 240 110" preserveAspectRatio="xMidYMid slice"><rect width="240" height="110" fill="#eef0ea"/><path d="M120 0c-10 30 30 40 20 70s-40 25-30 40h40c-6-18 30-20 26-48S150 22 160 0z" fill="#cde8c8"/><path d="M0 78c40-10 70 8 110-6s70-30 130-14v14c-55-14-80 6-126 18S36 82 0 92z" fill="#a9d4f0"/><g stroke="#fff" stroke-width="5" fill="none"><path d="M0 36h240M60 0v110M190 0v110M0 64 240 40"/></g><g stroke="#f6d58e" stroke-width="3" fill="none"><path d="M30 0 90 110M150 0l40 110"/></g><g transform="translate(120 34)"><path d="M0-16a9 9 0 0 1 9 9c0 7-9 17-9 17S-9 0-9-7a9 9 0 0 1 9-9z" fill="#ef5a4c" stroke="#fff" stroke-width="1.5"/><circle cy="-7" r="3" fill="#fff"/></g></svg>',
      ENV: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="18" rx="2.6"/><path d="M5 8.2c2.2 1.9 4.5 2.8 7 2.8s4.8-.9 7-2.8"/><circle cx="12" cy="11.2" r="1.9"/></svg>',
    };
    const esc = t => String(t ?? '').replace(/[&<>"]/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[x]));
    const fmtY = n => '¥' + (Number(n) || 0).toFixed(2);
    function cardEl(m) {
      const mine = m.role === 'user'; const [x, y] = (m.content || '').split('|');
      const wrap = h('div.cardx'); const set = html => { wrap.innerHTML = html; return wrap; };
      if (m.kind === 'music') { set(`<div class="cc-music"><div class="cc-music__art">${LV.NOTE}</div><div class="cc-music__txt"><b>${esc(x)}</b>${y ? `<span>${esc(y)}</span>` : ''}<small>${LV.APPLE}Music</small></div><button class="cc-music__play" aria-label="播放">${LV.PLAY}</button></div>`);
        wrap.onclick = () => window.open('https://music.163.com/#/search/m/?s=' + encodeURIComponent(x + (y ? ' ' + y : '')) + '&type=1', '_blank'); return wrap; }
      if (m.kind === 'loc') { set(`<div class="cc-map${mine ? ' is-mine' : ''}"><div class="cc-map__img">${LV.MAP}</div><div class="cc-map__foot"><b>${esc(x || '位置')}</b>${y ? `<span>${esc(y)}</span>` : ''}<small>${LV.PIN}Maps</small></div></div>`);
        wrap.onclick = () => window.open('https://maps.apple.com/?q=' + encodeURIComponent(x || ''), '_blank'); return wrap; }
      if (m.kind === 'hongbao') { const st = m.opened ? (mine ? '已被领取' : '已领取') : (mine ? '等待对方领取' : '领取红包');
        set(`<div class="cc-rp${m.opened ? ' is-done' : ''}"><span class="cc-rp__ic">${LV.ENV}</span><div class="cc-rp__txt"><b>${esc(y || '恭喜发财，大吉大利')}</b><span>${st}</span></div><small>红包</small></div>`);
        wrap.onclick = () => rpPop(m); return wrap; }
      const st = m.returned ? '已退还' : m.opened ? '已加入家庭' : (mine ? '等待对方接收' : '送你一张亲属卡');
      const av1 = mine ? [avatarU, mask.name] : [avatarC, c.name], av2 = mine ? [avatarC, c.name] : [avatarU, mask.name];
      const avh = ([u, n]) => u ? `<img src="${esc(u)}" alt="">` : `<span>${esc(String(n || '?').slice(0, 1))}</span>`;
      set(`<div class="cc-fam"><div class="cc-fam__avs"><i>${avh(av1)}</i><i>${avh(av2)}</i></div><b>${st}</b><button class="cc-fam__btn">查看详情</button></div>`);
      wrap.querySelector('.cc-fam__btn').onclick = e => { e.stopPropagation(); famPop(m); }; return wrap;
    }
    function ccPop(html) {
      const mk = h('div.cc-pop-mask'); const box = h('div.cc-pop'); box.innerHTML = `<button class="cc-pop__x" data-a="x" aria-label="关闭"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button>${html}`;
      mk.append(box); document.body.append(mk); requestAnimationFrame(() => mk.classList.add('on'));
      const close = () => { mk.classList.remove('on'); setTimeout(() => mk.remove(), 220); };
      mk.addEventListener('click', e => { if (e.target === mk || e.target.closest('[data-a="x"]')) close(); });
      return { box, close };
    }
    function rpPop(m) {
      const mine = m.role === 'user'; const [x, y] = (m.content || '').split('|'); const from = mine ? '我' : (c.remark || c.name);
      const body = opened => `<div class="cc-rpo"><span class="cc-rpo__ic">${LV.ENV}</span><div class="cc-rpo__from">${esc(from)}的红包</div><div class="cc-rpo__g">${esc(y || '恭喜发财，大吉大利')}</div>
        ${opened || mine ? `<div class="cc-rpo__amt">${fmtY(x)}</div><div class="cc-rpo__st">${mine ? (m.opened ? (c.remark || c.name) + ' 已领取' : '等待对方领取') : '已领取'}</div>` : '<button class="cc-rpo__open" data-a="open">拆</button>'}</div>`;
      const p = ccPop(body(mine || m.opened));
      p.box.addEventListener('click', async e => { if (!e.target.closest('[data-a="open"]')) return;
        p.box.innerHTML = p.box.querySelector('.cc-pop__x').outerHTML + body(true); await openCard(m, `你领取了${c.remark || c.name}的红包`); });
    }
    function famPop(m) {
      const mine = m.role === 'user'; const [x, y] = (m.content || '').split('|'); const canAct = !mine && !m.opened && !m.returned;
      const p = ccPop(`<h3 class="cc-fam-h">亲属卡</h3><div class="cc-fam-detail"><div><span>每月额度</span><b>${fmtY(x)}</b></div>${y ? `<div><span>备注</span><b>${esc(y)}</b></div>` : ''}
        <div><span>状态</span><b>${m.returned ? '已退还' : m.opened ? '已加入家庭' : '待接收'}</b></div><div><span>${mine ? '送给' : '来自'}</span><b>${esc(c.remark || c.name)}</b></div></div>
        ${canAct ? '<div class="cc-tro__row"><button class="cc-pill" data-a="ret">退还</button><button class="cc-pill is-on" data-a="ok">收下</button></div>' : ''}`);
      p.box.addEventListener('click', async e => { const a = e.target.closest('[data-a]')?.dataset.a; if (a !== 'ok' && a !== 'ret') return; p.close();
        if (a === 'ret') { m.returned = true; await updateMessage(m); const n = await addMessage({ charId: c.id, role: 'system', kind: 'sys', system: true, content: `你退还了${c.remark || c.name}的亲属卡` }); list.push(n); await renderAll(); scrollEnd(); }
        else openCard(m, `你收下了${c.remark || c.name}的亲属卡`); });
    }
    async function openCard(m, note) {
      m.opened = true; await updateMessage(m); window.eveBeep?.('receive');
      const n = await addMessage({ charId: c.id, role: 'system', kind: 'sys', system: true, content: note }); list.push(n);
      await renderAll(); scrollEnd();
    }
    async function transfer() {
      const a = input('', '金额', 'number'), n = input('', '备注（可不填）');
      const s = sheet('转账', h('div', {}, field('金额', a), field('备注', n)), { actions: [h('button.btn.ghost', { onclick: () => s.close() }, '取消'), h('button.btn.dark', { onclick: async () => {
        if (!a.value) return; s.close();
        const m = await addMessage({ charId: c.id, role: 'user', kind: 'ticket', content: `${a.value}|${n.value}` });
        const prev = list[list.length - 1]; list.push(m); msgs.append(live(await node(m, prev))); linkRails(); scrollEnd();
        clearTimeout(timer); timer = setTimeout(reply, 1200);
      } }, '转给他')] });
    }
    async function toggleMode() {
      c.mode = c.mode === 'offline' ? 'online' : 'offline'; if (c.mode === 'offline') clearTimeout(anxTimer); await saveChar(c);
      const m = await addMessage({ charId: c.id, role: 'system', kind: 'sys', system: true, content: c.mode === 'offline' ? '—— 你们见面了 ——' : '—— 回到手机上 ——' });
      list.push(m); await load();
    }
    async function clearAll() {
      if (!(await confirmBox('清空和他的全部聊天记录？记忆会保留。', '清空', true))) return;
      for (const m of list) await removeMessage(m.id);
      list = []; renderAll();
    }
    function regenAsk() {
      const k = input('', '关键词');
      const s = sheet('重新回', field('这次往哪个方向回', k), { actions: [
        h('button.btn.ghost', { onclick: () => { s.close(); regenerate(); } }, '直接重回'),
        h('button.btn.dark', { onclick: () => { const v = k.value.trim(); s.close(); regenerate(v); } }, '按这个回')] });
    }
    // 重回 keeps every version of his answer; ‹ 2/3 › under his last bubble flips between them
    const snap = ms => ms.map(m => ({ content: m.content, kind: m.kind, mode: m.mode, ...(m.state ? { state: m.state } : {}), ...(m.recalled != null ? { recalled: m.recalled } : {}) }));
    function anchorIdx() { let i = list.length - 1; while (i >= 0 && (list[i].role !== 'user' || list[i].kind === 'sys')) i--; return i; }
    const tailOf = a => list.slice(list.indexOf(a) + 1).filter(m => m.role === 'assistant');
    async function dropTail(tail) { for (const m of tail) await removeMessage(m.id); list = list.filter(x => !tail.includes(x)); }
    async function restore(a, batch) { let k = 0; for (const v of batch) { const m = await addMessage({ charId: c.id, role: 'assistant', ...v, at: Math.max(a.at + 1000 * ++k, Date.now() - 5000 + k) }); list.push(m); } }
    async function regenerate(hint) {
      if (busy) return;
      const ai = anchorIdx(), a = ai >= 0 ? list[ai] : null, tail = a ? tailOf(a) : list.filter(m => m.role === 'assistant').slice(-1);
      if (a && tail.length) { if (!a.vers) { a.vers = [snap(tail)]; a.vi = 0; } else a.vers[a.vi] = snap(tail); a.vers.push(null); a.vi = a.vers.length - 1; await updateMessage(a); }
      await dropTail(tail); await renderAll();
      await reply(hint ? { hint } : {});
      if (a && a.vers) {
        const nt = tailOf(a);
        if (nt.length) a.vers[a.vi] = snap(nt); else { a.vers.pop(); a.vi = a.vers.length - 1; if (a.vers[a.vi]) await restore(a, a.vers[a.vi]); }
        await updateMessage(a); await renderAll(); scrollEnd();
      }
    }
    async function switchVer(a, to) {
      if (busy || !a.vers || to < 0 || to >= a.vers.length || to === a.vi) return;
      const tail = tailOf(a); a.vers[a.vi] = snap(tail);
      await dropTail(tail); await restore(a, a.vers[to]); a.vi = to; await updateMessage(a);
      await renderAll(); scrollEnd(false);
    }
    function verSwitch() {
      const ai = anchorIdx(), a = list[ai]; if (!a || !a.vers || a.vers.length < 2) return;
      const last = tailOf(a).slice(-1)[0]; if (!last) return;
      const row = msgs.querySelector(`[data-id="${last.id}"]`); if (!row) return;
      row.append(h('div.vsw', {}, h('button', { 'aria-label': '上一个', disabled: a.vi === 0, onclick: e => { e.stopPropagation(); switchVer(a, a.vi - 1); } }, '‹'),
        h('span', {}, `${a.vi + 1} / ${a.vers.length}`),
        h('button', { 'aria-label': '下一个', disabled: a.vi === a.vers.length - 1, onclick: e => { e.stopPropagation(); switchVer(a, a.vi + 1); } }, '›')));
    }
    function historyFor() {
      const src = list.filter(m => !m.summarized && m.kind !== 'sys' && !(m.role === 'assistant' && !m.kind && ST_LINE.test(m.content || ''))).slice(-(c.ctxN || 24));
      const out = []; let prevAt = 0; const cut = src.length - 10;   // saves tokens: older lines are trimmed, old photos become text
      for (const [i, m] of src.entries()) {
        if (c.timeSense !== false && prevAt && m.at - prevAt > 30 * 60000) out.push({ role: 'system', content: `（${gapText(m.at - prevAt)}后，${fmtTime(m.at)}${partOfDay(m.at)}）` });
        prevAt = m.at;
        if (m.kind === 'recall') { out.push({ role: m.role === 'user' ? 'user' : 'assistant', content: m.role === 'user' ? '[撤回了一条消息]' : `[你发了又撤回的话：${m.recalled || ''}]`, at: m.at }); continue; }
        if (CARDS[m.kind]) { out.push({ role: m.role === 'user' ? 'user' : 'assistant', content: cardText(m), at: m.at }); continue; }
        if (m.kind === 'call') { const tr = (m.call?.transcript || []).slice(-8).map(x => (x.who === 'me' ? '对方' : '你') + '：' + x.text).join(' / ');
          out.push({ role: 'user', content: `[${m.content}${tr ? '，电话里说了：' + tr : ''}]`, at: m.at }); continue; }
        if (m.kind === 'photos') { out.push({ role: 'user', content: `[发了${(m.imgs || []).length}张图片]` + (i >= src.length - 8 ? `⟦img:${(m.imgs || []).join(',')}⟧` : ''), at: m.at }); continue; }
        let content = m.kind === 'ticket' ? `[转账 ¥${m.content.split('|')[0]} ${m.content.split('|')[1] || ''}]` : m.kind === 'voice' ? `[语音] ${m.content}` : m.kind === 'tpic' ? `[发了一张图片（用文字描述的画面）：${m.content}]` : m.content;
        if (m.mode === 'offline' && c.mode !== 'offline') content = '[当时在线下见面] ' + content;
        else if (c.mode === 'offline' && m.mode && m.mode !== 'offline') content = '[手机上] ' + content;
        if (m.quote) content = `「引用 ${m.quote.who}：${i < cut ? String(m.quote.text).slice(0, 30) : m.quote.text}」\n` + content;
        if (i < cut && content.length > 160) content = content.slice(0, 150) + '…';
        const role = m.role === 'user' ? 'user' : 'assistant', last = out[out.length - 1];
        if (last && last.role === role && !String(content).includes('⟦img:') && !String(last.content).includes('⟦img:')) { last.content += '\n' + content; last.at = m.at; continue; }
        out.push({ role, content, at: m.at });
      }
      return out;
    }
    const gapText = ms => { const mi = Math.round(ms / 60000); if (mi < 60) return mi + '分钟'; const hr = Math.round(mi / 60); if (hr < 48) return hr + '小时'; return Math.round(hr / 24) + '天'; };
    const partOfDay = t => { const hr = new Date(t).getHours(); return hr < 5 ? '（凌晨）' : hr < 9 ? '（早上）' : hr < 12 ? '（上午）' : hr < 14 ? '（中午）' : hr < 18 ? '（下午）' : hr < 23 ? '（晚上）' : '（深夜）'; };
    function timeNote() {
      const now = Date.now(), d = new Date(now); const wk = '日一二三四五六'[d.getDay()];
      const lastU = list.filter(m => m.role === 'user' && m.kind !== 'sys').slice(-2)[0];
      const lastA = list.filter(m => m.role === 'assistant').slice(-1)[0];
      let t = `【现在的时间】${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 星期${wk} ${d.toTimeString().slice(0, 5)}${partOfDay(now)}。`;
      if (lastA) t += `你上一次回消息是${gapText(now - lastA.at)}前。`;
      if (lastU && now - lastU.at > 30 * 60000) t += `${mask.name || '对方'}上一条消息之前隔了${gapText(now - lastU.at)}。`;
      if (c.tz) { try { const their = new Date().toLocaleString('zh-CN', { timeZone: c.tz, hour12: false, month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', weekday: 'short' }); t += `你在${c.city || c.tz}，你那边现在是${their}，按你那边的时间生活和作息。`; } catch {} } else if (c.city) t += `你在${c.city}。`;
      return t + '这些是你心里有数的背景：你的作息、状态和说的话自然符合这个时间和你所在的地方，不说和它矛盾的话。但不要主动报时间、报日期、报城市或时差，不要反复提“这么晚了”“快去睡”“你那边几点”“隔了多久”，除非对方问起，或者这件事真的和正在聊的内容有关；同一件事说过一次就不要再说。';
    }

    let anxTimer = null, anxRound = 0;
    // 焦虑连发 is per character (user 2027-01-02: 每个人不一样); old global kv is only the fallback
    const anxCfg = async () => ({ on: false, wait: 5, count: 3, ...((await kvGet('anxious', null)) || {}), ...(c.anx || {}) });
    async function armAnxious() {
      clearTimeout(anxTimer);
      const ax = await anxCfg();
      if (!ax.on || anxRound >= ax.count || c.mode === 'offline') return;
      anxTimer = setTimeout(() => reply({ anxious: true }), ax.wait * 60000);
    }
    function reply(opt = {}) {
      if (busy || inflight.has(c?.id)) return Promise.resolve();
      const run = replyRun(opt); inflight.set(c.id, run); run.finally(() => inflight.delete(c.id));
      // he asked to look through old chats: answer again with what he found
      return run.then(q => q && !opt.found ? new Promise(r => setTimeout(r, 400)).then(() => reply({ ...opt, found: q })) : undefined);
    }
    async function replyRun(opt = {}) {
      // 线下 = face to face: he never sends unprompted messages (auto / anxious) while you are together (user 2027-01-02)
      if ((opt.auto || opt.anxious) && c.mode === 'offline') return;
      busy = true; searchQ = ''; clearTimeout(preT); preTyping?.remove(); preTyping = null;
      const scene = c.mode === 'offline' ? 'offline' : 'chat';
      const hist = historyFor();
      // the newest user turns become `input`, the rest stays as history
      let input = '';
      while (hist.length && hist[hist.length - 1].role === 'user') input = hist.pop().content + (input ? '\n' + input : '');
      const typing = h('div.m', { 'data-role': 'assistant' }, h('div.rail', {}, h('i')), h('div.b.typing', {}, h('span'), h('span'), h('span')));
      const typingScene = h('div.scene', {}, h('p', { html: '<span class="act">……</span>' }));
      live(scene === 'offline' ? typingScene : typing); msgs.append(scene === 'offline' ? typingScene : typing); scrollEnd();
      const shown = []; let lastPrev = list[list.length - 1];
      let inSt = false, stBuf = [], looseSt = false;
      const emitLine = async (line) => {
        // models sometimes drop the <状态> tags or fence them: state lines never become messages
        if (/^(```\w*|【?状态】?|<\/?状态[^>]*>?)$/.test(line.trim())) { if (line.includes('</')) { inSt = false; } else if (line.includes('状态')) { inSt = true; stBuf = []; } return; }
        if (!inSt && ST_LINE.test(line)) { stBuf.push(line.replace(/^[-*•\s]+/, '')); looseSt = true; return; }
        if (/<\/?状态>/.test(line) || inSt) {
          const open = line.includes('<状态>'), close = line.includes('</状态>');
          const body = line.replace(/<\/?状态>/g, '').trim();
          if (open) { inSt = true; stBuf = []; }
          if (body) stBuf.push(body);
          if (close) { inSt = false; await takeState(stBuf.join('\n')); }
          return;
        }
        if (scene === 'chat' && !/^\[(心情|状态|记住|动态|转账|心声|翻记录|天气|撤回|红包|亲属卡|位置|分享音乐|收下)\]/.test(line)) { line = line.replace(/（[^）]*）|\([^)]*\)|\*[^*]+\*|＊[^＊]+＊/g, '').trim(); if (!line) return; }
        if (scene === 'chat' && shown.length >= (c.maxLines || 5) && !/^\[/.test(line)) return;
        const r = await handleSpecial(line); if (r === null) return;
        const m = await addMessage({ charId: c.id, role: 'assistant', content: r.content, kind: r.kind, mode: c.mode || 'online', ...(opt.auto ? { auto: true } : {}) });
        if (r.recallLater) setTimeout(() => recall(m).catch(() => {}), 1600 + Math.random() * 1400);
        list.push(m); shown.push(m);
        const n = await node(m, lastPrev); lastPrev = m;
        (scene === 'offline' ? typingScene : typing).before(live(n)); linkRails(); scrollEnd(); window.eveBeep?.('receive');
        if (!shown_()) { const txt = m.kind === 'ticket' ? '[转账]' : m.content; if (note && note.alive()) note.set(txt); else note = banner({ avatar: await avatarUrl(c), name: c.remark || c.name, text: txt, onTap: async () => { const { setActive } = await import('../store.js'); await setActive(c.id); window.__eveGo && window.__eveGo('chat'); } }); }
        await new Promise(r => setTimeout(r, scene === 'offline' ? 60 : Math.min(900, 280 + line.length * 28)));
      };
      try {
        const p = await profileFor('chat');
        const { messages: prompt } = await build({ scene, char: c, history: hist, input });
        if (c.timeSense !== false) prompt.splice(Math.max(0, prompt.length - 1), 0, { role: 'system', content: timeNote() });
        if (c.innerVoice !== false) { const st = c.state || { aff: 30, anx: 10, pos: 10, des: 10 };
          prompt.push({ role: 'system', content: `（每次回复的最后另起一行输出状态块，它不是消息，不要用代码块包裹：\n<状态>\n好感度: 0-100整数\n焦虑值: 0-100整数\n占有欲: 0-100整数\n性欲值: 0-100整数\n表层情绪: 表现出来的情绪，两三个词\n深层情绪: 心里真正的情绪，两三个词\n内心独白: 此刻没说出口的心里话，20-60字，第一人称\n</状态>\n数值在上一轮的基础上变化：普通闲聊 ±1~5；有分量的互动（关心、冷落、吃醋、坦白、冒犯、亲密）±6~15。上一轮：好感${st.aff} 焦虑${st.anx} 占有${st.pos} 性欲${st.des}。）` }); }
        { const you = mask.name && mask.name !== '你' ? mask.name : '对方';
          prompt.push({ role: 'system', content: `（视角铁律：你只是${c.name}，只写${c.name}自己发出的消息。绝对不要替${you}说话、不要写${you}的回复或台词、不要模仿${you}的口吻（比如用${you}对你的称呼来叫你自己），也不要替${you}做决定。${you}还没回复时，就以${c.name}的身份继续或者安静等待。）` }); }
        if (!input) prompt.push({ role: 'user', content: `（${mask.name && mask.name !== '你' ? mask.name : '对方'}这会儿还没回复。你是${c.name}，如果想主动说点什么就发，不想就只输出状态块。）` });
        if (scene === 'offline') {
          // earlier meetings that already left the window (summarized or older): he should still remember them (user 2027-01-03)
          const inWin = new Set(hist.map(x => x.at)); const before = list.filter(m => m.mode === 'offline' && m.kind !== 'sys' && !inWin.has(m.at) && (m.summarized || m.at < (hist[0]?.at || 0))).slice(-12);
          if (before.length) prompt.splice(Math.max(0, prompt.length - 1), 0, { role: 'system', content: '【之前见面时发生的】\n' + before.map(m => `${fmtTime(m.at)} ${m.role === 'user' ? (mask.name || '她') : c.name}：${String(m.content).slice(0, 120)}`).join('\n') });
        }
        if (scene === 'offline') prompt.push({ role: 'system', content: `（线下铁律：你们此刻就在同一个地方面对面，不是在发消息，没有手机聊天、没有“回我消息”这回事。前面任何“用手机联系”“不要用括号写动作”的说法都是线上的规则，现在不适用。你看得见她的样子、听得见她的语气、碰得到她，要写出此刻你们的距离、你的动作神态和身边的环境；带[手机上]的是之前隔着手机说的，现在人就在你面前。紧接着上一段的场景往下写：已经发生过的动作和场景（比如已经到了、已经进门、电梯已经到了）绝对不要再写一遍，时间和位置只能往前推进；先接住${mask.name && mask.name !== '你' ? mask.name : '她'}刚说的话和刚做的事，回应要合逻辑，听懂玩笑和反问。）` });
        if (scene === 'chat') prompt.push({ role: 'system', content: '（现在是线上：你们隔着手机在发消息，你看不到对方，对方也看不到你。只输出要发出去的文字消息本身。严禁出现任何括号里的动作、神态、旁白或场景描写，不要写（）、()、【】或*…*，哪怕之前见面时这样写过。偶尔（很少）发出一句话又后悔，可以单独一行写 [撤回] 那句话，它会发出去几秒后被你撤回。想的时候也可以单独一行发：[红包] 金额|祝福、[亲属卡] 每月额度|备注、[位置] 地点|详细地址、[分享音乐] 歌名|歌手；对方给你的红包或亲属卡你想收，就单独一行写 [收下]。都按需、很少用。）' });
        const bi = c.bi || await kvGet('bilingual', { on: false, lang: '英语' });
        if (bi.on && scene === 'chat') prompt.push({ role: 'system', content: `（双语模式：每条消息都写成「${bi.lang}原文 // 中文翻译」，特殊行除外。）` });
        // 重回的方向是写给模型的导演要求，不是她说的话（user 2027-01-02）
        if (opt.hint) prompt.push({ role: 'system', content: `【重写要求·仅供你参考，不是对方说的话】把你对她上一句的回复重写一遍，这次的内容和走向按这个方向来：${opt.hint}。\n对方并没有说过这句话，也看不到它：不要回应、复述、引用或提到它，不要说“你说的…”，不要把它当成聊天内容；只照这个方向去回她真正发来的上一句。保持你的性格、说话方式和原本的输出格式，不要提到重写。` });
        if (opt.anxious) {
          const lastAt = list.filter(m => m.role === 'assistant').slice(-1)[0]?.at || Date.now();
          const mins = Math.max(1, Math.round((Date.now() - lastAt) / 60000));
          anxRound++;
          prompt.push({ role: 'system', content: `（${mask.name || '对方'}已经${mins}分钟没回你了，这是你第${anxRound}次忍不住发消息。按你的性格再发 1~3 条：可以追问、撒娇、生闷气、担心，或者假装不在意。不要重复之前说过的话。）` });
        }
        try { const rm = await kvGet('listenRoom', null); if (rm?.cid === c.id) { const mu = await import('../music.js'); const cur = mu.player.cur, a = mu.player.audio; if (cur && a.src && !a.paused && !a.ended) prompt.push({ role: 'system', content: `（你们现在戴着耳机在一起听歌，正在放《${cur.name}》- ${(cur.artist || []).join(' / ')}。只有话题碰到时才提这首歌，大多数回复不要提音乐。）` }); } } catch {}   // only while a song is actually playing (user 2027-01-03: 音乐都停了老提)
        if (!opt.found && c.tools?.weather) prompt.push({ role: 'system', content: `（只有聊到天气、出门或对方那边情况、你确实想知道时，才单独一行写 [天气] 城市名${c.city ? '（你在' + c.city + '）' : ''}，会把实时天气给你，你再接着回。不要主动播报天气。）` });
        if (!opt.found) prompt.push({ role: 'system', content: '（你可以翻你们以前的聊天记录：想不起某件事、想确认对方以前说过什么时，单独一行写 [翻记录] 关键词，会把找到的原文给你，你再接着回。记不清的事不要编。用 [记住] 时可以在末尾加 #重要度(1-10) #情绪词，例如：[记住] 她怕打雷 #7 #担心）' });
        else if (String(opt.found.q).startsWith('⛅')) { let w = ''; try { w = await weather(opt.found.q.slice(1)); } catch (e) { w = '没查到：' + e.message; }
          prompt.push({ role: 'system', content: `（你查到的天气：${w} 自然地接着回，不要说“我查了天气”，也不要再写 [天气]。）` }); }
        else { const { searchChats, chatsText } = mem; const found = await searchChats(c.id, opt.found.q, { n: 6 });
          prompt.push({ role: 'system', content: found.length ? `（你翻到了这些以前的聊天原文，自然地接着回，不要说“我查了记录”，也不要再写 [翻记录]：\n${chatsText(found, mask.name || '你', c.name)}）` : '（你翻了翻，没找到相关的记录。记不清就照实说，不要编，也不要再写 [翻记录]。）' }); }
        if (opt.auto) {
          const lastAt = list.filter(m => m.kind !== 'sys').slice(-1)[0]?.at || Date.now();
          prompt.push({ role: 'system', content: `（你们已经${gapText(Math.max(60000, Date.now() - lastAt))}没说话了。现在你想到对方，主动给${mask.name || '对方'}发消息：分享你此刻在做的事、看到的东西、想对方、找个话题或者问候，按你的性格和现在的时间来，1~3条。不要重复之前说过的话，不要提这是你主动发的。）` });
        }
        abort = new AbortController();
        let done = 0; let queue = Promise.resolve();
        // photos: the newest few go to the model as real images; older ones stay as words
        const seen = []; for (let i = prompt.length - 1; i >= 0; i--) { const t = prompt[i].content; if (typeof t === 'string') for (const mm of t.matchAll(/⟦img:([^⟧]*)⟧/g)) seen.push(...mm[1].split(',')); }
        const keep = new Set(seen.slice(0, 4)); const textOnly = prompt.map(x => typeof x.content === 'string' ? { ...x, content: x.content.replace(/⟦img:[^⟧]*⟧/g, '') } : x);
        let withImg = textOnly;
        if (keep.size && c.vision !== false) {
          withImg = [];
          for (const x of prompt) {
            if (typeof x.content !== 'string' || !x.content.includes('⟦img:')) { withImg.push(typeof x.content === 'string' ? x : x); continue; }
            const parts = []; let rest = x.content;
            for (const mm of x.content.matchAll(/⟦img:([^⟧]*)⟧/g)) for (const id of mm[1].split(',')) if (keep.has(id)) { const u = await bSrc(id); if (u && typeof u === 'string') parts.push({ type: 'image_url', image_url: { url: u } }); }
            rest = rest.replace(/⟦img:[^⟧]*⟧/g, '');
            withImg.push(parts.length ? { ...x, role: x.role === 'system' ? 'user' : x.role, content: [{ type: 'text', text: rest }, ...parts] } : { ...x, content: rest });
          }
        }
        prompt.length = 0; prompt.push(...withImg);
        const full = await complete(p, prompt, { feature: opt.anxious ? '焦虑连发' : (scene === 'offline' ? '线下' : '聊天'), signal: abort.signal, onDelta: (txt) => {
          if (scene === 'offline') return; // offline renders as one block at the end
          const parts = txt.split('\n');
          while (done < parts.length - 1) { const ln = parts[done++].trim(); if (ln) queue = queue.then(() => emitLine(ln)); }
        } });
        await queue;
        if (scene === 'offline') {
          const stm = full.match(/<状态>([\s\S]*?)(<\/状态>|$)/); if (stm) await takeState(stm[1]);
          let body = full.replace(/<状态>[\s\S]*?(<\/状态>|$)/, '').split('\n').map(s => s.trim()).filter(Boolean);
          if (!stm) { const sl = body.filter(l => ST_LINE.test(l)); if (sl.length) await takeState(sl.join('\n')); }
          body = body.filter(l => !ST_LINE.test(l) && !/^(```\w*|【?状态】?)$/.test(l));
          const specials = body.filter(l => /^\[(心情|状态|记住|动态|心声|翻记录)\]/.test(l));
          for (const s of specials) await handleSpecial(s);
          const text = body.filter(l => !/^\[(心情|状态|记住|动态|心声|翻记录)\]/.test(l)).join('\n');
          if (text) await emitLine(text);
        } else {
          const rest = full.split('\n').slice(done).map(s => s.trim()).filter(Boolean);
          for (const ln of rest) await emitLine(ln);
        }
        // a long reply can run out of tokens before </状态>: keep what came through
        if ((inSt || looseSt) && stBuf.length) { inSt = false; looseSt = false; await takeState(stBuf.join('\n')); }
        // nothing to show: if he did write something (only a state block / [记住] etc.) he simply chose not to text — no error.
        // a truly empty answer gets one quiet retry before it is reported
        if (!shown.length && !searchQ && !String(full || '').trim()) {
          if (!opt.emptyRetry) { busy = false; typing.remove(); typingScene.remove(); return await replyRun({ ...opt, emptyRetry: true }); }
          throw new Error('他没有回复（返回为空），换个模型或重试');
        }
        // the model skipped the state block: ask for it on its own, quietly, so the 心声 card never stays empty (user 2027-01-02)
        if (!pendingState && shown.length && c.innerVoice !== false) {
          try {
            const st0 = c.state || { aff: 30, anx: 10, pos: 10, des: 10 };
            const recent = [...hist.slice(-6).map(m => (m.role === 'user' ? (mask.name || '她') : c.name) + '：' + String(m.content).slice(0, 120)), ...(input ? [(mask.name || '她') + '：' + input] : []), ...shown.map(m => c.name + '：' + String(m.content).slice(0, 120))].join('\n');
            const out = await complete(p, [{ role: 'system', content: `你是${c.name}。${String(c.persona || '').slice(0, 600)}` }, { role: 'user', content: `刚才的对话：\n${recent}\n\n只输出你此刻的状态块，别的都不要：\n<状态>\n好感度: 0-100整数\n焦虑值: 0-100整数\n占有欲: 0-100整数\n性欲值: 0-100整数\n表层情绪: 两三个词\n深层情绪: 两三个词\n内心独白: 没说出口的心里话，20-60字，第一人称\n</状态>\n上一轮：好感度${st0.aff} 焦虑值${st0.anx} 占有欲${st0.pos} 性欲值${st0.des}，普通闲聊只变±1~5。` }], { stream: false, feature: '心声', max_tokens: 300 });
            const mm = String(out || '').match(/<状态>([\s\S]*?)(<\/状态>|$)/); await takeState(mm ? mm[1] : String(out || ''));
          } catch (e) { console.warn('state fallback', e); }
        }
        if (pendingState && shown.length) { const lastM = shown[shown.length - 1]; lastM.state = pendingState; await updateMessage(lastM); const n = stateCard(lastM); if (n) (scene === 'offline' ? typingScene : typing).before(live(n)); pendingState = null; scrollEnd(); }
        if (searchQ && !opt.found) return { q: searchQ };
        armAnxious();
        mem.maybeSummarize(c, mask.name || '我', s => toast(s)).catch(() => {});
      } catch (e) {
        if (e.name !== 'AbortError') {
          const hadImg = list.slice(-12).some(x => x.kind === 'photos') && c.vision !== false;
          const m = await addMessage({ charId: c.id, role: 'system', kind: 'sys', system: true, content: '没有收到回复：' + e.message + (hadImg ? '（模型看不了图的话，在聊天设置里关掉「让他看图」）' : ''), retry: true });
          list.push(m); (scene === 'offline' ? typingScene : typing).before(sysNote(m));
        }
      } finally {
        typing.remove(); typingScene.remove(); linkRails(); busy = false; abort = null; scrollEnd();
      }
    }
    // special lines: [心情] [记住] [动态] [转账]
    let searchQ = '';
    async function handleSpecial(line) {
      const wq = line.match(/^\[天气\]\s*(.*)$/);
      if (wq) { if (!searchQ && c.tools?.weather) { searchQ = '⛅' + (wq[1].trim() || c.city || '').slice(0, 20); const m = await addMessage({ charId: c.id, role: 'system', kind: 'sys', system: true, content: '他看了看天气' }); list.push(m); msgs.lastElementChild.before(sysNote(m)); } return null; }
      const sq = line.match(/^\[翻记录\]\s*(.+)$/);
      if (sq) { if (!searchQ) { searchQ = sq[1].trim().slice(0, 30); const m = await addMessage({ charId: c.id, role: 'system', kind: 'sys', system: true, content: '他翻了翻以前的聊天' }); list.push(m); msgs.lastElementChild.before(sysNote(m)); } return null; }
      const rc = line.match(/^\[撤回\]\s*(.*)$/); if (rc) { const t = rc[1].trim();
        if (t) return { content: t, recallLater: true };
        const last = [...list].reverse().find(x => x.role === 'assistant' && x.kind !== 'recall' && !x.system); if (last && Date.now() - last.at < 5 * 60000) setTimeout(() => recall(last).catch(() => {}), 1200);
        return null; }
      if (/^\[[^\]]{1,6}\]\s*$/.test(line)) return null;
      const cd = line.match(/^\[(红包|亲属卡|位置|分享音乐)\]\s*(.+)$/); if (cd) return { content: cd[2].includes('|') ? cd[2] : cd[2] + '|', kind: CARD_TAG[cd[1]] };
      if (/^\[收下\]/.test(line)) { const t = [...list].reverse().find(x => x.role === 'user' && (x.kind === 'hongbao' || x.kind === 'kin') && !x.opened);
        if (t) { t.opened = true; await updateMessage(t); const n = await addMessage({ charId: c.id, role: 'system', kind: 'sys', system: true, content: `${c.remark || c.name}${t.kind === 'hongbao' ? '领取了你的红包' : '收下了你的亲属卡'}` }); list.push(n); const old = msgs.querySelector(`[data-id="${t.id}"]`); if (old) { const nn = await node(t, null); old.replaceWith(...[...nn.childNodes].filter(x => x.classList?.contains('m'))); } msgs.lastElementChild.before(sysNote(n)); }
        return null; }
      const mm = line.match(/^\[(心情|状态|记住|动态|转账|心声)\]\s*(.*)$/);
      if (!mm) return { content: line };
      let [, k, v] = mm;
      if (k === '心情') { c.mood = v.slice(0, 8); await saveChar(c); title.querySelector('.modechip')?.remove(); title.append(h('span.modechip', {}, c.mood)); await mem.add(c.id, 'event', `心情变成了「${c.mood}」`); return null; }
      if (k === '心声') { c.thought = v.slice(0, 40); c.thoughtAt = Date.now(); await saveChar(c); const arr = (await kvGet('thoughts:' + c.id)) || []; arr.push({ at: Date.now(), text: c.thought, mood: c.mood || '' }); await kvSet('thoughts:' + c.id, arr.slice(-60)); return null; }
      if (k === '状态') { c.doing = v.slice(0, 12); await saveChar(c); return null; }
      if (k === '记住') {
        const tg = mem.parseTags(v); const v2 = tg.text;
        const conflict = await mem.conflictOf(c.id, v2);
        const r = await mem.add(c.id, 'candidate', v2, { from: '聊天', conflict: conflict?.text, ...(tg.imp ? { imp: tg.imp } : {}), ...(tg.feel ? { feel: tg.feel, val: tg.val, aro: tg.aro } : {}) });
        v = v2;
        const m = await addMessage({ charId: c.id, role: 'system', kind: 'sys', system: true, content: '他想记住：' + v + (conflict ? '（和已有记忆有点像）' : ''), memId: r.id });
        list.push(m); msgs.lastElementChild.before(sysNote(m)); return null;
      }
      if (k === '动态') { await postMoment(c, v); const m = await addMessage({ charId: c.id, role: 'system', kind: 'sys', system: true, content: '他发了一条动态' }); list.push(m); msgs.lastElementChild.before(sysNote(m)); return null; }
      if (k === '转账') return { content: v.includes('|') ? v : v + '|', kind: 'ticket' };
      return { content: line };
    }

    entry.reload = load; entry.ready = () => ready; entry.reply = reply;
    load();
    if (!headless) openReply.set(charId, o => reply(o));
    return () => {
      // leaving the chat does not stop him: a pending or running reply finishes in the background
      if (!headless) { gone = true; if (openReply.get(charId)) openReply.delete(charId); if (timer) { clearTimeout(timer); timer = null; reply(); } }
      clearTimeout(anxTimer); composer.remove(); tools.remove();
    };
  },
  onResume(body, params, entry) { entry.reload && entry.reload(); },
};

// center tab: the chat with whoever is "with you" now
export const ChatTab = {
  id: 'chat-tab', cls: 'chat', title: '',
  render(el, p, ctx) {
    let cleanup = null, alive = true;
    // full-screen chat: dock hides; swipe up from the bottom edge to bring it back
    const dock = document.getElementById('dock'); let hideT = 0, y0 = null;
    // the composer lifts by real layout (not a transform), so messages make room and stay pinned to the bottom
    const follow = () => { const stick = el.scrollHeight - el.scrollTop - el.clientHeight < 120; if (!stick) return; const t0 = performance.now();
      const f = () => { el.scrollTop = el.scrollHeight; if (performance.now() - t0 < 560) requestAnimationFrame(f); }; requestAnimationFrame(f); };
    const hide = () => { if (document.body.classList.contains('dock-peek')) follow(); dock && dock.classList.add('hid'); document.body.classList.remove('dock-peek'); };
    const peek = () => { if (!dock) return; follow(); dock.classList.remove('hid'); document.body.classList.add('dock-peek'); clearTimeout(hideT); hideT = setTimeout(hide, 4000); };
    const vv = window.visualViewport; const onVV = () => follow(); vv?.addEventListener('resize', onVV);
    const ts = e => { const t = e.touches[0]; y0 = t.clientY > innerHeight - 70 ? t.clientY : null; };
    const te = e => { if (y0 == null) return; if (y0 - e.changedTouches[0].clientY > 30) peek(); y0 = null; };
    const tap = e => { if (document.body.classList.contains('dock-peek') && !e.target.closest('#dock')) hide(); };
    document.body.classList.add('chat-full'); hide();
    addEventListener('touchstart', ts, { passive: true }); addEventListener('touchend', te, { passive: true }); addEventListener('pointerdown', tap, true);
    const offFull = () => { clearTimeout(hideT); document.body.classList.remove('chat-full', 'dock-peek'); dock && dock.classList.remove('hid');
      removeEventListener('touchstart', ts); removeEventListener('touchend', te); removeEventListener('pointerdown', tap, true); vv?.removeEventListener('resize', onVV); };
    (async () => {
      const { activeChar } = await import('../store.js');
      const c = await activeChar(); if (!alive) return;
      if (!c) {
        ctx.head.querySelector('.vh-t').replaceChildren(h('b', {}, 'Starbound'), h('small', {}, 'nobody here yet'));
        el.append(h('div.empty', { style: { marginTop: '18vh' } }, h('b', {}, '这里还空着')));
        ctx.entry.reload = () => window.__eveGo && window.__eveGo('chat');
        return;
      }
      const Chat = (await import('./chat.js')).default;
      cleanup = Chat.render(el, { charId: c.id }, ctx);
    })();
    return () => { alive = false; offFull(); cleanup && cleanup(); };
  },
  onResume(b, p, e) { e.reload && e.reload(); },
};

export default Chat;
