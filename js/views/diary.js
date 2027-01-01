import { h, icon, toast, confirmBox, sheet } from '../ui.js';
import { byIndex, put, del, uid } from '../db.js';
import { char, messages } from '../store.js';
import { build } from '../prompt.js';
import { complete, profileFor } from '../api.js';
import * as mem from '../memory.js';

// he writes the diary for one day in his own voice; what mattered goes into his memory with weight and feeling
export async function writeDiary(c, day = new Date()) {
  const ds = new Date(day).toDateString();
  const hist = (await messages(c.id)).filter(m => m.kind !== 'sys' && new Date(m.at).toDateString() === ds).slice(-40).map(m => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.content }));
  const { messages: prompt } = await build({ scene: 'diary', char: c, history: hist });
  const p = await profileFor('chat');
  const txt = (await complete(p, prompt, { stream: false, feature: '日记' })).trim();
  const [title, ...rest] = txt.split('\n');
  const at = ds === new Date().toDateString() ? Date.now() : new Date(day).setHours(23, 30, 0, 0);
  const d = { id: uid('d_'), charId: c.id, at, title: title.replace(/^#+\s*|标题[:：]\s*/g, '').slice(0, 30), body: rest.join('\n').trim() || title, day: ds };
  await put('diary', d);
  await mem.add(c.id, 'event', `写了一篇日记「${d.title.slice(0, 20)}」`);
  try {
    const sys = `这是${c.name}今天写的日记。从${c.name}自己的视角挑出值得长期记住的事（关于对方、关于你们、你自己的感受），最多 4 条，没有就空数组。输出 JSON 数组：[{"text":"一句话","imp":1-10的重要度,"feel":"两个字以内的情绪"}]。只输出 JSON。`;
    const j = JSON.parse((await complete(p, [{ role: 'system', content: sys }, { role: 'user', content: d.title + '\n' + d.body }], { stream: false, temperature: .3, feature: '记忆' })).replace(/^```(json)?|```$/g, '').trim());
    for (const x of (Array.isArray(j) ? j : []).slice(0, 4)) {
      const tg = mem.parseTags(`${x.text} #${x.imp || 5} #${x.feel || ''}`);
      await mem.add(c.id, 'long', tg.text, { from: '日记', imp: tg.imp || 5, feel: tg.feel, val: tg.val, aro: tg.aro });
    }
  } catch {}
  return d;
}

const WD = '日一二三四五六';
const p2 = n => String(n).padStart(2, '0');
const ago = t => { const m = (Date.now() - t) / 6e4; return m < 60 ? `${Math.max(1, m | 0)} 分钟前` : m < 1440 ? `${m / 60 | 0} 小时前` : m < 43200 ? `${m / 1440 | 0} 天前` : `${m / 43200 | 0} 个月前`; };
export default {
  id: 'diary', title: '日记', sub: 'diary',
  render(el, { charId }, { head }) {
    // a notebook you flip: diary pages in a cover flow, a timeline scrubber of little pages under it; tap the front page to read it whole
    const box = h('div.dn'); el.append(box);
    let c, all = [], fx = 0;
    const pen = h('button.dy-pen.glass', { 'aria-label': '写今天' }, icon('pen', 20));
    pen.onclick = async () => { pen.disabled = true; pen.classList.add('busy'); try { await writeDiary(c); await draw(true); } catch (e) { toast(e.message); } pen.disabled = false; pen.classList.remove('busy'); };
    el.append(pen);
    const stage = h('div.dn-stage'), cap = h('div.dn-cap'), rail = h('div.dn-rail'), ticks = h('div.dn-ticks'), knob = h('i.dn-knob');
    const scrub = h('div.dn-scrub', {}, rail, ticks, knob);
    const page = (d) => { const dt = new Date(d.at);
      return h('div.dn-pg', {}, h('div.dn-holes'), h('div.dn-in', {},
        h('div.dn-date', {}, h('b', {}, p2(dt.getDate())), h('span', {}, `${dt.getFullYear()}.${p2(dt.getMonth() + 1)} · 星期${WD[dt.getDay()]}`)),
        d.title ? h('h3', {}, d.title) : null, h('p', {}, d.body))); };
    function pos(f, snap) {
      stage.querySelectorAll('.dn-pg').forEach((n, i) => { const d = i - f, a = Math.abs(d), s = Math.sign(d), k = Math.min(1, a);
        n.style.transform = `perspective(1000px) translateX(${s * (k * 118 + Math.max(0, a - 1) * 34)}px) translateZ(${-k * 120 - Math.max(0, a - 1) * 20}px) rotateY(${-s * k * 52}deg)`;
        n.style.zIndex = String(200 - Math.round(a * 10)); n.style.opacity = a > 4 ? '0' : '1'; n.classList.toggle('front', a < .5); });
      const i = Math.max(0, Math.min(all.length - 1, Math.round(f)));
      rail.querySelectorAll('i').forEach((t, j) => t.classList.toggle('on', j === i));
      if (all.length) knob.style.left = `${(all.length > 1 ? f / (all.length - 1) : .5) * 100}%`;
      const d = all[i]; if (d && cap.dataset.id !== d.id) { cap.dataset.id = d.id; cap.classList.remove('in'); void cap.offsetWidth; cap.classList.add('in');
        cap.replaceChildren(h('b', {}, d.title || `${new Date(d.at).getMonth() + 1} 月 ${new Date(d.at).getDate()} 日`), h('p', {}, d.body)); }
      if (snap) fx = i;
    }
    const go = i => { fx = Math.max(0, Math.min(all.length - 1, i)); stage.classList.remove('drag'); pos(fx, true); };
    // drag the pages
    let dg = null;
    stage.addEventListener('pointerdown', e => { dg = { x: e.clientX, f: fx, m: false }; stage.classList.add('drag'); try { stage.setPointerCapture(e.pointerId); } catch {} });
    stage.addEventListener('pointermove', e => { if (!dg) return; const dx = e.clientX - dg.x; if (Math.abs(dx) > 5) dg.m = true; fx = Math.max(-.3, Math.min(all.length - .7, dg.f - dx / 110)); pos(fx); });
    const up = e => { if (!dg) return; const m = dg.m; dg = null; if (m) return go(Math.round(fx));
      stage.classList.remove('drag'); const t = document.elementFromPoint(e.clientX, e.clientY)?.closest('.dn-pg'); if (!t) return; const i = [...stage.children].indexOf(t); if (i === Math.round(fx)) read(all[i]); else go(i); };
    stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', () => { dg = null; go(Math.round(fx)); });
    // scrub the timeline
    const at = x => { const r = rail.getBoundingClientRect(); return Math.max(0, Math.min(1, (x - r.left) / r.width)) * Math.max(0, all.length - 1); };
    let sc = false;
    scrub.addEventListener('pointerdown', e => { sc = true; stage.classList.add('drag'); fx = at(e.clientX); pos(fx); try { scrub.setPointerCapture(e.pointerId); } catch {} });
    scrub.addEventListener('pointermove', e => { if (!sc) return; fx = at(e.clientX); pos(fx); });
    const sup = () => { if (!sc) return; sc = false; go(Math.round(fx)); }; scrub.addEventListener('pointerup', sup); scrub.addEventListener('pointercancel', sup);
    function read(d) { // the front page lifts off and grows to fill the screen; tap it to put it back
      const src = stage.querySelector('.dn-pg.front'); if (!src) return; const r = src.getBoundingClientRect();
      const pg = page(d); pg.classList.add('dn-big');
      const trash = h('button.dn-del.glass', { 'aria-label': '删除', onclick: async e => { e.stopPropagation(); if (await confirmBox('删掉这篇日记？', '删除', true)) { close(true); await del('diary', d.id); await draw(true); } } }, icon('trash', 16));
      const ov = h('div.dn-ov', {}, pg, trash); document.body.append(ov);
      const W = Math.min(innerWidth - 32, 420), H = Math.min(innerHeight - 120, W * 1.42);
      Object.assign(pg.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', margin: 0 });
      src.style.visibility = 'hidden';
      requestAnimationFrame(() => requestAnimationFrame(() => { ov.classList.add('on');
        Object.assign(pg.style, { left: (innerWidth - W) / 2 + 'px', top: Math.max(50, (innerHeight - H) / 2) + 'px', width: W + 'px', height: H + 'px' }); }));
      function close(now) { ov.classList.remove('on'); const q = src.getBoundingClientRect();
        Object.assign(pg.style, { left: q.left + 'px', top: q.top + 'px', width: q.width + 'px', height: q.height + 'px' });
        setTimeout(() => { src.style.visibility = ''; ov.remove(); }, now ? 0 : 480); }
      ov.onclick = () => close();
    }
    async function draw(toEnd) {
      c = c || await char(charId);
      head.querySelector('.vh-t b').textContent = `${c?.name || ''}的日记`;
      all = (await byIndex('diary', 'charId', charId)).sort((a, b) => a.at - b.at);
      if (!all.length) { box.replaceChildren(h('div.dy-empty', {}, '日记本还是空的')); return; }
      stage.replaceChildren(...all.map(page));
      rail.replaceChildren(...all.map((d, i, A) => { const t = new Date(d.at), pv = A[i - 1] && new Date(A[i - 1].at); const nm = !pv || pv.getMonth() !== t.getMonth() || pv.getFullYear() !== t.getFullYear();
        return h('i', { style: { left: `${A.length > 1 ? i / (A.length - 1) * 100 : 50}%` } }, h('small', {}, nm ? `${t.getMonth() + 1}月` : ''), h('b', {}, p2(t.getDate()))); }));
      // month ticks under the rail
      const n = all.length, seen = new Set();
      ticks.replaceChildren(); if (0) ticks.append(...all.map((d, i) => { const dt = new Date(d.at), k = `${dt.getFullYear()}.${dt.getMonth()}`; const first = !seen.has(k); seen.add(k);
        return h('span' + (first ? '.m' : ''), { style: { left: `${n > 1 ? i / (n - 1) * 100 : 50}%` } }, first ? `${dt.getMonth() + 1}月` : ''); }));
      cap.dataset.id = '';
      box.replaceChildren(stage, scrub);
      if (toEnd || fx > n - 1) fx = n - 1;
      requestAnimationFrame(() => go(fx));
    }
    fx = 1e9; draw(true);
  },
};
