import { maskFor } from '../store.js';
// 慢递 (after lover letters): a letter takes time to arrive; he reads it, writes back, and the reply travels too.
// kv 'letters' = [{ id, charId, from:'me'|'ta', title, body, sign, ps, sentAt, deliverAt, status, read, replyTo, replyId }]
import { h, icon, toast, confirmBox, push, pop } from '../ui.js';
import { kvGet, kvSet } from '../db.js';
import { char, messages } from '../store.js';
import { build } from '../prompt.js';
import { complete, profileFor } from '../api.js';

const KEY = 'letters', H = 36e5, D = 24 * H;
export const DURS = [['1 小时', H], ['半天', 12 * H], ['1 天', D], ['3 天', 3 * D], ['7 天', 7 * D]];
const list = async () => (await kvGet(KEY, [])) || [];
const save = async arr => { await kvSet(KEY, arr); dispatchEvent(new CustomEvent('eve-letters')); };
const uid = () => 'lt' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const pad = n => String(n).padStart(2, '0');
const fD = t => { const d = new Date(t); return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`; };
const fT = t => { const d = new Date(t); return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export function span(ms) {
  if (ms >= D) { const d = Math.floor(ms / D), hh = Math.floor((ms % D) / H); return hh ? `${d} 天 ${hh} 小时` : `${d} 天`; }
  if (ms >= H) { const hh = Math.floor(ms / H), m = Math.floor((ms % H) / 6e4); return m ? `${hh} 小时 ${m} 分` : `${hh} 小时`; }
  return `${Math.max(1, Math.round(ms / 6e4))} 分钟`;
}
const parse = raw => { const t = String(raw || ''); try { const j = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); if (j?.body) return j; } catch (_) {} return null; };

async function writeReply(l) {
  const c = await char(l.charId); if (!c) return null;
  const p = await profileFor('chat'); if (!p) return null;
  const mask = await maskFor(c.id); const who = mask.name || '你';
  const hist = (await messages(c.id)).filter(m => m.kind !== 'sys').slice(-12).map(m => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.content }));
  const { messages: pr } = await build({ scene: 'letter', char: c, history: hist });
  const thread = (await list()).filter(x => x.charId === l.charId && x.id !== l.id).sort((a, b) => a.sentAt - b.sentAt).slice(-4)
    .map(x => `${x.from === 'me' ? who : '你'}（${fT(x.sentAt)}）：${String(x.body).slice(0, 160)}`).join('\n');
  pr.push({ role: 'system', content: `这是「慢递」：信要在路上走一段时间。${who} 在 ${fT(l.sentAt)} 寄出一封信，路上走了 ${span(l.deliverAt - l.sentAt)}，${fT(l.deliverAt)} 送到你手上。
用手写信的样子回信：有称呼、有落款，150 到 400 字，用你自己的口吻，具体回应信里的事和情绪，也可以说说你这几天的事。不要写成聊天消息，不要用括号写动作，不要用表情符号，不要输出状态块。
${thread ? '你们之前的信（节选）：\n' + thread + '\n' : ''}只输出 JSON：{"title":"信封上的一句话，12 字以内","body":"正文，可分段","sign":"落款","ps":"附言，可留空"}` });
  pr.push({ role: 'user', content: `${who} 的来信：\n${l.title ? '《' + l.title + '》\n' : ''}${l.body}\n${l.sign ? '—— ' + l.sign : ''}` });
  return parse(await complete(p, pr, { stream: false, feature: '慢递' }));
}

let busy = false;
export async function checkLetters() {
  if (busy) return; busy = true;
  try {
    const now = Date.now(); let arr = await list(), dirty = false;
    for (const l of arr) {
      if (l.from === 'me' && l.status === 'transit' && l.deliverAt <= now) { l.status = 'delivered'; dirty = true; }
      if (l.from === 'ta' && l.status === 'transit' && l.deliverAt <= now) { l.status = 'arrived'; l.read = false; dirty = true; window.eveBeep?.('receive'); toast('有一封信到了'); }
    }
    if (dirty) await save(arr);
    for (const l of (await list()).filter(x => x.from === 'me' && x.status === 'delivered' && !x.replyId).slice(0, 2)) {
      let j = null; try { j = await writeReply(l); } catch (_) {}
      if (!j) continue;
      const t = Date.now(), base = Math.min(3 * D, Math.max(H, l.deliverAt - l.sentAt));
      const rep = { id: uid(), charId: l.charId, from: 'ta', title: String(j.title || '').slice(0, 24), body: String(j.body).trim(), sign: String(j.sign || ''), ps: String(j.ps || '').trim(),
        sentAt: t, deliverAt: t + Math.round(base * (0.6 + Math.random() * 0.5)), status: 'transit', read: false, replyTo: l.id };
      arr = await list(); arr.push(rep); const i = arr.findIndex(x => x.id === l.id); if (i >= 0) arr[i] = { ...arr[i], status: 'replied', replyId: rep.id };
      await save(arr);
    }
  } finally { busy = false; }
}
let timer = 0;
export function startLetters() { if (timer) return; setTimeout(() => checkLetters().catch(() => {}), 5000); timer = setInterval(() => checkLetters().catch(() => {}), 6e4);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkLetters().catch(() => {}); }); }

import '../deco.js';
const stamp = (c, url, big) => h('span.lt-stamp' + (big ? '.big' : ''), {}, url ? h('i', { style: { backgroundImage: `url(${url})` } }) : h('i', {}, (c?.name || '?').slice(0, 1)));
function postmark(t) {
  const d = new Date(t); const s = h('span.lt-pm');
  s.innerHTML = `<svg viewBox="0 0 80 80"><g fill="none" stroke="currentColor" stroke-width="1.2"><circle cx="40" cy="40" r="30"/><circle cx="40" cy="40" r="24" opacity=".45"/></g><path id="pmA" d="M16 40a24 24 0 0 1 48 0" fill="none"/><text font-size="6.5" letter-spacing="2" fill="currentColor"><textPath href="#pmA" startOffset="50%" text-anchor="middle">SLOW MAIL</textPath></text><text x="40" y="45" font-size="11" font-weight="700" text-anchor="middle" fill="currentColor">${d.getMonth() + 1}.${d.getDate()}</text><text x="40" y="56" font-size="6.5" text-anchor="middle" fill="currentColor" opacity=".6">${d.getFullYear()}</text></svg>`;
  return s;
}
const paras = t => String(t || '').split(/\n+/).map(s => s.trim()).filter(Boolean).map(s => h('p', {}, s));

const Read = {
  id: 'letter', title: '信', sub: 'letter',
  render(el, { id, c, url }) {
    const box = h('div.wrap.lt', { 'data-dc-bounds': '' }); el.append(box);
    (async () => {
      const all = await list(); const l = all.find(x => x.id === id); if (!l) return;
      const mine = l.from === 'me'; const mask = await maskFor(l.charId);
      const fresh = !mine && !l.read;
      if (fresh) { l.read = true; await save(all); }
      const rep = l.replyId && all.find(x => x.id === l.replyId), orig = l.replyTo && all.find(x => x.id === l.replyTo);
      box.replaceChildren(
        h('article.lt-paper.glass', {}, h('dc-tape.lt-dct', { kind: 'washi', pattern: 'pinstripe', color: 'silver', seed: l.id }), postmark(mine ? l.sentAt : l.deliverAt), l.title ? h('h2', {}, l.title) : null,
          h('div.lt-body', {}, ...paras(l.body)), l.ps ? h('p.lt-ps', {}, 'P.S. ' + l.ps) : null,
          h('div.lt-sign', {}, h('span', {}, l.sign || (mine ? mask.name || '我' : c?.name)), h('small', {}, fD(l.sentAt)))),
        h('div.lt-meta.glass', {}, ...[['寄出', fT(l.sentAt)], ['路上', span(l.deliverAt - l.sentAt)], [l.status === 'transit' ? '预计送达' : '送达', fT(l.deliverAt)]].map(([a, b]) => h('div', {}, h('small', {}, a), h('b', {}, b)))),
        h('div.lt-deco', {}, h('dc-ticket', { kind: 'admit', number: fD(l.sentAt), barcode: '', tearable: '', color: 'white', seed: l.id }, 'SLOW MAIL'),
          h('dc-stamp.lt-dcs', { loose: '', color: 'white', value: fD(mine ? l.sentAt : l.deliverAt).slice(5), seed: l.id }, url && !mine ? h('img', { src: url, alt: '' }) : null)),
        orig ? h('button.lt-link.glass', { onclick: () => push(Read, { id: orig.id, c, url }) }, icon('mail', 18), h('span', {}, `回你 ${fD(orig.sentAt)} 的信`)) : '',
        rep && rep.status === 'arrived' ? h('button.lt-link.glass', { onclick: () => push(Read, { id: rep.id, c, url }) }, icon('mail', 18), h('span', {}, '他的回信')) : '',
        !mine ? h('button.btn.dark.block', { onclick: () => push(Write, { c, url, replyTo: l.id }) }, icon('pen', 18), '回一封信') : '',
        h('button.lt-del', { 'aria-label': '删除', onclick: async () => { if (!(await confirmBox('删掉这封信？', '删除', true))) return; await save((await list()).filter(x => x.id !== id)); pop(); } }, icon('trash', 16)));
      // a letter from him that was never opened: tear the envelope first (user 2027-01-01)
      if (fresh) import('../envelope.js').then(m => m.tearOpen({ title: l.title, body: l.body + (l.ps ? '\nP.S. ' + l.ps : ''), sign: l.sign || c?.name, date: fD(l.sentAt) })).catch(() => {});
    })();
  },
};

const Write = {
  id: 'letter-w', title: '写信', sub: 'write a letter',
  render(el, { c, url, replyTo }) {
    let dur = 2; const box = h('div.wrap.lt'); el.append(box);
    (async () => {
      const mask = await kvGet('mask', {}); const draft = replyTo ? {} : (await kvGet('letterDraft', {})) || {};
      const ti = h('input.lt-title', { maxLength: 24, placeholder: '信封上的一句话', value: replyTo ? '回信' : draft.title || '' });
      const ta = h('textarea.lt-ta', { placeholder: `亲爱的${c?.name || ''}：`, value: draft.body || '' });
      const keep = () => { if (!replyTo) kvSet('letterDraft', { title: ti.value, body: ta.value }); };
      ti.oninput = keep; ta.oninput = keep;
      const eta = h('small'); const durs = h('div.lt-durs');
      const paint = () => { eta.textContent = '预计 ' + fT(Date.now() + DURS[dur][1]); durs.replaceChildren(...DURS.map((d, i) => h('button' + (i === dur ? '.on' : ''), { onclick: () => { dur = i; paint(); } }, d[0]))); };
      paint();
      const paper = h('article.lt-paper.edit.glass', {}, h('dc-tape.lt-dct', { kind: 'masking', color: 'cream' }), stamp(c, url, true), ti, ta, h('div.lt-sign', {}, h('span', {}, mask.name || '我'), h('small', {}, fD(Date.now()))));
      box.replaceChildren(paper, h('section.lt-card.glass', {}, h('div.lt-ch', {}, h('b', {}, '多久送到'), eta), durs),
        h('button.btn.dark.block', { onclick: async () => {
          const body = ta.value.trim(); if (body.length < 2) return toast('信还是空的');
          const t = Date.now(); const rec = { id: uid(), charId: c.id, from: 'me', title: ti.value.trim().slice(0, 24), body, sign: mask.name || '', sentAt: t, deliverAt: t + DURS[dur][1], status: 'transit', read: true, replyTo: replyTo || '' };
          const arr = await list(); arr.push(rec); await save(arr); if (!replyTo) await kvSet('letterDraft', {});
          paper.classList.add('fold'); window.eveBeep?.('send'); setTimeout(() => { toast('信寄出去了'); pop(); }, 650);
        } }, icon('send', 18), '封好寄出'));
    })();
  },
};

export default {
  id: 'letters', title: '慢递', sub: 'slow mail',
  render(el, { charId }, { head, entry }) {
    let tab = 'in'; const box = h('div.wrap.lt'); el.append(box); let c, url;
    head.querySelector('.vh-r').append(h('button.glass', { 'aria-label': '写信', onclick: () => push(Write, { c, url }) }, icon('pen')));
    const draw = async () => {
      c = c || await char(charId); if (!url && c?.avatar) { const { avatarUrl } = await import('../store.js'); url = await avatarUrl(c); }
      const all = (await list()).filter(x => x.charId === charId);
      const road = all.filter(x => x.status === 'transit').sort((a, b) => a.deliverAt - b.deliverAt); const next = road[0];
      const inbox = all.filter(x => x.from === 'ta' && x.status === 'arrived').sort((a, b) => b.deliverAt - a.deliverAt);
      const sent = all.filter(x => x.from === 'me').sort((a, b) => b.sentAt - a.sentAt);
      const unread = inbox.filter(x => !x.read).length;
      let roadEl = '';
      if (next) {
        const p = Math.min(1, Math.max(0, (Date.now() - next.sentAt) / (next.deliverAt - next.sentAt)));
        roadEl = h('section.lt-road.glass', {},
          h('div.lt-rt', {}, h('small', {}, next.from === 'me' ? 'TO · 正在寄往' : 'FROM · 正在寄来'), h('b', {}, next.from === 'me' ? c?.name : `${c?.name} 的信`)),
          h('div.lt-track', {}, h('s', { style: { width: p * 100 + '%' } }), h('span.lt-env', { style: { left: p * 100 + '%' } }, icon('mail', 16))),
          h('div.lt-rf', {}, h('span', {}, fT(next.sentAt)), h('span', {}, '还有 ' + span(next.deliverAt - Date.now()))));
      }
      const status = l => {
        if (l.from === 'ta') return l.read ? '已读' : h('em.dark', {}, '新来信');
        if (l.status === 'transit') return '在路上';
        if (l.status === 'delivered') return '他在读';
        const r = all.find(x => x.id === l.replyId); return r?.status === 'transit' ? '回信在路上' : h('em.dark', {}, '他回信了');
      };
      const rows = tab === 'in' ? inbox : sent;
      box.replaceChildren(roadEl,
        h('div.lt-seg.glass', {}, h('button' + (tab === 'in' ? '.on' : ''), { onclick: () => { tab = 'in'; draw(); } }, '收到的', unread ? h('i', {}, unread) : null),
          h('button' + (tab === 'out' ? '.on' : ''), { onclick: () => { tab = 'out'; draw(); } }, '寄出的')),
        ...(rows.length ? rows.map((l, i) => h('button.lt-env-c.glass' + (l.from === 'ta' && !l.read ? '.new' : ''), { style: { '--i': i }, onclick: () => push(Read, { id: l.id, c, url }) },
          stamp(c, url), h('span.lt-m', {}, h('small', {}, (l.from === 'me' ? '寄给 ' + c?.name : c?.name + ' 寄来') + ' · ' + fD(l.from === 'me' ? l.sentAt : l.deliverAt)),
            h('b', {}, l.title || String(l.body).slice(0, 16)), h('span.lt-st', {}, status(l))), postmark(l.from === 'me' ? l.sentAt : l.deliverAt)))
          : [h('div.empty', {}, h('b', {}, tab === 'in' ? '还没有收到信' : '还没有寄出过信'))]));
    };
    entry.reload = draw; draw();
    const on = () => { if (el.isConnected) draw(); else removeEventListener('eve-letters', on); }; addEventListener('eve-letters', on);
    checkLetters().catch(() => {});
  },
  onResume(b, p, e) { e.reload && e.reload(); },
};
