import { h, icon, toast, sheet, confirmBox, area, toggle } from '../ui.js';
import { char, kvGet, kvSet } from '../store.js';
import * as mem from '../memory.js';
import { fmtTime } from '../prompt.js';

const TABS = [['candidate', '待确认'], ['core', '核心'], ['long', '长期'], ['event', '事件流'], ['summary', '回顾']];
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
    head.querySelector('.vh-r').append(h('button.glass', { 'aria-label': '新增', onclick: () => editor() }, icon('plus')));
    const seg = h('div.seg');
    const list = h('div');
    const cats = h('div.memcats');
    const box = h('div.wrap', {}, seg, cats, list); el.append(box);
    let c;
    async function draw() {
      c = c || await char(charId);
      head.querySelector('.vh-t b').textContent = `${c?.name || ''}的记忆`;
      const cnt = await mem.counts(charId);
      if (tab === 'candidate' && !cnt.candidate) tab = cnt.total ? 'long' : 'candidate';
      seg.replaceChildren(...TABS.map(([k, n]) => h('button' + (tab === k ? '.on' : ''), { onclick: () => { tab = k; draw(); } }, `${n} ${cnt[k] || ''}`)));
      let rows = await mem.list(charId, tab);
      const catTab = ['candidate', 'core', 'long'].includes(tab);
      if (catTab && rows.length) {
        const cn = {}; rows.forEach(m => { const k = mem.catOf(m); cn[k] = (cn[k] || 0) + 1; });
        if (cat && !cn[cat]) cat = '';
        const chip = (k, label) => h('button.mc' + (cat === k ? '.on' : ''), { onclick: () => { cat = k; draw(); } }, label);
        cats.replaceChildren(chip('', '全部'), ...mem.CATS.filter(k => cn[k]).map(k => chip(k, `${k} ${cn[k]}`)),
          h('button.mc.ai', { onclick: async (e) => { const b = e.currentTarget; b.disabled = true; try { const n = await mem.autoCat(charId, t => { b.textContent = t; }); toast(n ? `已分好 ${n} 条` : '都分好了'); } catch (er) { toast(er.message); } draw(); } }, 'AI 分类'));
        cats.hidden = false;
        if (cat) rows = rows.filter(m => mem.catOf(m) === cat);
      } else cats.hidden = true;
      if (!rows.length) { list.replaceChildren(h('div.empty', {}, h('b', {}, '还没有东西')), tab === 'summary' ? h('div.btns', {}, h('button.btn', { onclick: settings }, '整理设置')) : ''); return; }
      list.replaceChildren(h('section.group-card.glass', {}, ...rows.map(m => h('div.mem' + (tab === 'long' && mem.faded(m) ? '.fade' : ''), {},
        h('div.t', {}, m.text, h('small', {}, [catTab ? mem.catOf(m) : '', fmtTime(m.createdAt), m.from, m.imp ? '#' + m.imp : '', m.feel ? '#' + m.feel : '', m.hits ? `想起 ${m.hits} 次` : '', m.conflict ? `像：「${m.conflict.slice(0, 16)}」` : ''].filter(Boolean).join(' · '))),
        h('div.a', {},
          tab === 'candidate' ? h('button', { 'aria-label': '记住', onclick: async () => { await mem.approve(m, 'long'); toast('已放进长期记忆'); draw(); } }, icon('check', 18)) : null,
          tab === 'long' ? h('button', { 'aria-label': '升为核心', onclick: async () => { m.layer = 'core'; await mem.update(m); toast('升为核心记忆'); draw(); } }, icon('up', 18)) : null,
          h('button', { 'aria-label': '编辑', onclick: () => editor(m) }, icon('edit', 18)),
          h('button', { 'aria-label': '删除', onclick: async () => { if (await confirmBox('删掉这条记忆？', '删除', true)) { await mem.remove(m.id); draw(); } } }, icon('trash', 18)))))),
      tab === 'summary' ? h('div.btns', {}, h('button.btn', { onclick: settings }, '整理设置')) : '');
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
