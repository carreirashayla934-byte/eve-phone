import { h, icon, toast, sheet, confirmBox, area, toggle, pickFile } from '../ui.js';
import '../deco.js';
import { char, kvGet, kvSet } from '../store.js';
import { kvGet as kvg } from '../db.js';
import * as mem from '../memory.js';
import { fmtTime } from '../prompt.js';

const TABS = [['candidate', '待确认'], ['core', '核心'], ['long', '长期'], ['event', '事件流'], ['summary', '回顾']];
const EN = { candidate: 'Pending', core: 'Core', long: 'Long', event: 'Events', summary: 'Recap' };
const HINT = {
  candidate: '他想记住、或整理旧对话时提出的事。点 ✓ 才会放进长期记忆；和已有记忆相似的会标出来，不会自动合并。',
  core: '每次说话都会带上：你们是什么关系、绝对不能忘的事。',
  long: '按话题召回：聊到相关的词时才会想起来。被想起越多次越靠前。',
  event: '最近发生的事，按时间带上最新的十几条。',
  summary: '旧对话被整理成的回顾。可以改，可以删。',
};

export default {
  id: 'memory', title: '记忆', sub: 'memories',
  render(el, { charId }, { head }) {
    let tab = 'candidate'; let cat = '';
    head.querySelector('.vh-r').append(h('button.glass', { 'aria-label': '记忆工具', onclick: () => tools() }, icon('more')), h('button.glass', { 'aria-label': '新增', onclick: () => editor() }, icon('plus')));
    // folders on an isometric floor (cover flow): the one in front is the layer you read below
    const flow = h('div.mflow'), floor = h('i.mf-floor'), stage = h('div.mf-stage');
    flow.append(floor, stage);
    const cap = h('div.mf-cap'), nav = h('div.mf-nav');
    const seg = h('div.mf-head', {}, flow, cap, nav);
    let fx = 0, dragX = null;
    const pos = (f) => stage.querySelectorAll('.mfd').forEach((n, i) => { const d = i - f, a = Math.abs(d), s = Math.sign(d);
      n.style.transform = `perspective(900px) translate3d(${d * 72}px, ${-d * 26 - (a < .5 ? 18 * (1 - a * 2) : 0)}px, ${-a * 70}px) rotateY(${Math.max(-1, Math.min(1, d)) * -40}deg) scale(${Math.max(.62, 1.12 - a * .16)})`;
      n.style.zIndex = String(100 - Math.round(a * 10)); n.style.opacity = a > 3.2 ? '0' : String(1 - Math.max(0, a - 2.2) * .8);
      n.classList.toggle('front', a < .5); });
    flow.addEventListener('pointerdown', e => { dragX = { x: e.clientX, f: fx, moved: false }; try { flow.setPointerCapture(e.pointerId); } catch {} stage.classList.add('drag'); });
    flow.addEventListener('pointermove', e => { if (!dragX) return; const dx = e.clientX - dragX.x; if (Math.abs(dx) > 5) dragX.moved = true; fx = Math.max(-.4, Math.min(TABS.length - .6, dragX.f - dx / 70)); pos(fx); });
    const end = () => { if (!dragX) return; const moved = dragX.moved; dragX = null; stage.classList.remove('drag'); const i = Math.max(0, Math.min(TABS.length - 1, Math.round(fx))); if (moved) go(i); };
    flow.addEventListener('pointerup', end); flow.addEventListener('pointercancel', end);
    const go = i => { fx = i; pos(i); if (TABS[i][0] !== tab) { tab = TABS[i][0]; cat = ''; draw(); } };
    const list = h('div');
    const cats = h('div.memcats');
    const box = h('div.wrap', {}, seg, cats, list); el.append(box);
    let c;
    async function draw() {
      c = c || await char(charId);
      head.querySelector('.vh-t b').textContent = `${c?.name || ''}的记忆`;
      const cnt = await mem.counts(charId);
      if (tab === 'candidate' && !cnt.candidate) tab = cnt.total ? 'long' : 'candidate';
      const ti = TABS.findIndex(x => x[0] === tab);
      if (!stage.children.length) {
        for (const [i, [k, n]] of TABS.entries()) {
          const first = (await mem.list(charId, k))[0];
          const paper = h('div.ph', {}, first ? h('p', {}, String(first.text).slice(0, 46)) : h('b', {}, n.slice(0, 1)));
          const fd = h('button.fd.mfd', { 'data-k': k, onclick: () => { if (dragX?.moved) return; if (i !== Math.round(fx)) { go(i); return; } fd.classList.add('open'); setTimeout(() => fd.classList.remove('open'), 900); list.scrollIntoView({ behavior: 'smooth', block: 'start' }); } },
            h('div.fo.gf', {}, h('div.bk'), paper, h('div.fr'), h('div.gf-t', {}, h('small', {}, `${cnt[k] || 0} memories`), h('b', {}, EN[k])),
              k !== 'summary' ? h('i.gf-add', { role: 'button', 'aria-label': '新增', onclick: e => { e.stopPropagation(); tab = k; editor(); } }) : null));
          stage.append(fd);
        }
        fx = ti; requestAnimationFrame(() => pos(fx));
      }
      cap.replaceChildren(h('b', {}, TABS[ti][1] + '记忆'.slice(0, TABS[ti][0] === 'summary' || TABS[ti][0] === 'candidate' || TABS[ti][0] === 'event' ? 0 : 2)), h('span', {}, `${cnt[tab] || 0} 条 · ${EN[tab]}`));
      nav.replaceChildren(...TABS.map((x, i) => h('i' + (i === ti ? '.on' : ''), { onclick: () => go(i) })));
      let rows = await mem.list(charId, tab);
      const catTab = ['candidate', 'core', 'long'].includes(tab);
      if (catTab && rows.length) {
        const cn = {}; rows.forEach(m => { const k = mem.catOf(m); cn[k] = (cn[k] || 0) + 1; });
        if (cat && !cn[cat]) cat = '';
        const chip = (k, label) => h('button.mt' + (cat === k ? '.on' : ''), { onclick: () => { cat = k; draw(); } }, label);
        cats.replaceChildren(chip('', '全部'), ...mem.CATS.filter(k => cn[k]).map(k => chip(k, `${k} ${cn[k]}`)),
          h('button.mt.ai', { onclick: async (e) => { const b = e.currentTarget; b.disabled = true; try { const n = await mem.autoCat(charId, t => { b.textContent = t; }); toast(n ? `已分好 ${n} 条` : '都分好了'); } catch (er) { toast(er.message); } draw(); } }, 'AI 分类'));
        cats.hidden = false;
        if (cat) rows = rows.filter(m => mem.catOf(m) === cat);
      } else cats.hidden = true;
      if (!rows.length) { list.replaceChildren(h('div.empty', {}, h('b', {}, '还没有东西'))); return; }
      // memories as paper slips pulled out of the folder; tap one for its tools (same glass row as chat)
      const act = (ic, label, fn) => h('button', { 'aria-label': label, onclick: e => { e.stopPropagation(); fn(); } }, icon(ic, 15));
      list.replaceChildren(h('div.slips', {}, ...rows.map((m, i) => {
        const meta = [catTab ? mem.catOf(m) : '', fmtTime(m.createdAt), m.from, m.hits ? `想起 ${m.hits} 次` : ''].filter(Boolean).join(' · ');
        const sl = h('div.slip' + (tab === 'long' && mem.faded(m) ? '.fade' : ''), { style: { '--r': `${(i % 3 - 1) * .5}deg`, '--i': i } },
          h('dc-tape.sl-dct', { kind: ['washi', 'masking', 'paper'][i % 3], pattern: ['pinstripe', 'plain', 'dots', 'grid'][i % 4], color: ['silver', 'white', 'cream'][i % 3], seed: m.id || i }),
          h('p', {}, m.text), h('small', {}, meta), m.conflict ? h('em', {}, `像：「${m.conflict}」`) : null);
        sl.onclick = () => { const open = sl.querySelector('.qt'); list.querySelectorAll('.slip .qt').forEach(x => x.remove()); if (open) return;
          sl.append(h('div.qt', {},
            tab === 'candidate' ? act('check', '记住', async () => { await mem.approve(m, 'long'); toast('已放进长期记忆'); draw(); }) : null,
            tab === 'long' ? act('up', '升为核心', async () => { m.layer = 'core'; await mem.update(m); toast('升为核心记忆'); draw(); }) : null,
            act('edit', '编辑', () => editor(m)),
            act('trash', '删除', async () => { if (await confirmBox('删掉这条记忆？', '删除', true)) { await mem.remove(m.id); draw(); } }))); };
        return sl; })));
    }
    function editor(m) {
      const t = area(m?.text || '', '写下要记住的事', 4);
      let layer = m?.layer || (tab === 'candidate' ? 'long' : tab);
      const lr = h('div.seg', { style: { marginTop: '12px' } }, ...TABS.filter(x => x[0] !== 'candidate').map(([k, n]) => { const b = h('button' + (layer === k ? '.on' : ''), { onclick: () => { layer = k; lr.querySelectorAll('button').forEach(x => x.classList.remove('on')); b.classList.add('on'); } }, n); return b; }));
      let ct = m ? mem.catOf(m) : (cat || '');
      const cr = h('div.memcats', { style: { marginTop: '12px' } }, ...mem.CATS.map(k => { const b = h('button.mc' + (ct === k ? '.on' : ''), { onclick: () => { ct = k; cr.querySelectorAll('button').forEach(x => x.classList.remove('on')); b.classList.add('on'); } }, k); return b; }));
      const s = sheet(m ? '编辑记忆' : '新增记忆', h('div', {}, t, lr, cr), { actions: [h('button.btn.ghost', { onclick: () => s.close() }, '取消'), h('button.btn.dark', { onclick: async () => {
        if (!t.value.trim()) return;
        const cx = ct ? { cat: ct, catBy: 'user' } : {}; if (m) { m.text = t.value.trim(); m.layer = layer; Object.assign(m, cx); await mem.update(m); } else await mem.add(charId, layer, t.value, { from: '手写', ...cx });
        s.close(); tab = layer; draw();
      } }, '保存')] });
    }
    function tools() {
      const R = (ic, t, fn) => h('button.row', { onclick: () => { s.close(); fn(); } }, icon(ic), h('div.t', {}, h('b', {}, t)));
      const s = sheet(null, h('div.group-card', { style: { marginTop: 0 } },
        R('spark', '现在总结', summarizeNow),
        R('layers', '合并相似', mergeDup),
        R('doc', '导出记忆', exportMem),
        R('book', '导入记忆', importMem),
        R('tune', '整理设置', settings)));
    }
    async function mergeDup() {
      // near-identical ones (no API) + similar ones (one call); nothing is deleted until 合并 in the preview
      const lex = (await mem.dupPlan(charId)).map(items => ({ items, text: items[0].text }));
      toast('正在找相似的…');
      let ai = []; try { ai = await mem.similarPlan(charId); } catch (e) { if (!lex.length) { toast(e.message); return; } }
      const used = new Set(lex.flatMap(x => x.items.map(m => m.id)));
      const g = [...lex, ...ai.filter(x => x.items.every(m => !used.has(m.id)))];
      if (!g.length) { toast('没有相似的'); return; }
      const on = g.map(() => true);
      const body = h('div.mg-list', {}, ...g.map((x, i) => { const row = h('button.mg-row.on', { type: 'button', onclick: () => { on[i] = !on[i]; row.classList.toggle('on', on[i]); } },
        ...x.items.map(m => h('s', {}, m.text)), h('b', {}, x.text)); return row; }));
      const s = sheet('合并相似', body, { actions: [h('button.btn.ghost', { onclick: () => s.close() }, '取消'),
        h('button.btn.dark', { onclick: async () => { const n = await mem.applySimilar(g.filter((_, i) => on[i])); s.close(); toast(`合并了 ${n} 条`); draw(); } }, '合并')] });
    }
    async function summarizeNow() {
      c = c || await char(charId);
      const mask = await kvg('mask', { name: '你' });
      try { const n = await mem.maybeSummarize(c, mask.name || '我', t => toast(t), { force: true }); toast(n ? `整理了 ${n} 条对话` : '没有可以整理的新对话'); if (n) { tab = 'summary'; draw(); } }
      catch (e) { toast(e.message); }
    }
    async function exportMem() {
      c = c || await char(charId);
      const data = await mem.exportFor(c);
      const b = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = h('a', { href: URL.createObjectURL(b), download: `${c.name || 'Starbound'}-记忆-${new Date().toISOString().slice(0, 10)}.json` }); document.body.append(a); a.click(); setTimeout(() => a.remove(), 100);
      toast(`导出 ${data.items.length} 条`);
    }
    async function importMem() {
      const raw = await new Promise(res => { const ta = area('', '', 9); let done = false; const fin = v => { if (done) return; done = true; s.close(); res(v); };
        const s = sheet('导入记忆', h('div', {}, ta), { actions: [
          h('button.btn.ghost', { onclick: async () => { const f = await pickFile('.json,.txt,.md,text/plain,application/json'); if (f) fin(await f.text()); } }, '选文件'),
          h('button.btn.dark', { onclick: () => { if (ta.value.trim()) fin(ta.value); else toast('还没粘贴内容'); } }, '导入')] }); });
      if (!raw) return;
      const n = await mem.importFor(charId, raw, ['core', 'long', 'candidate'].includes(tab) ? tab : 'long');
      toast(n ? `导入 ${n} 条` : '没有新的记忆'); draw();
    }
    async function settings() {
      const cf = await mem.cfg();
      const f = (k, label) => { const i = h('input.in', { type: 'number', value: cf[k] }); i.onchange = () => { cf[k] = +i.value; }; return h('div.kv', {}, h('span', {}, label), h('div', { style: { width: '90px' } }, i)); };
      const em = h('input.in', { value: cf.embedModel || '' }); em.onchange = () => { cf.embedModel = em.value.trim() || 'text-embedding-3-small'; };
      const s = sheet('整理设置', h('div', {}, f('summarizeAfter', '未整理消息超过多少条开始整理'), f('keepRaw', '保留最近多少条原文'), f('recallTop', '每次最多想起几条长期记忆'), f('eventsShown', '带上多少条最近事件'),
        h('div.kv', {}, h('span', {}, '按意思想起'), toggle(cf.semantic !== false, v => { cf.semantic = v; })),
        h('div.kv', {}, h('span', {}, '向量模型'), h('div', { style: { width: '190px' } }, em))),
        { actions: [h('button.btn.dark', { onclick: async () => { await kvSet('memoryCfg', cf); s.close(); toast('已保存'); } }, '保存')] });
    }
    draw();
  },
};
