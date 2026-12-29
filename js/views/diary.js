import { h, icon, toast, confirmBox } from '../ui.js';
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

export default {
  id: 'diary', title: '日记', sub: 'diary',
  render(el, { charId }, { head }) {
    const box = h('div.wrap'); el.append(box);
    let c;
    const write = async (btn) => {
      btn.disabled = true; btn.textContent = '他在写…';
      try { await writeDiary(c); draw(); }
      catch (e) { toast(e.message); btn.disabled = false; btn.textContent = '让他写今天的日记'; }
    };
    async function draw() {
      c = c || await char(charId);
      head.querySelector('.vh-t b').textContent = `${c?.name || ''}的日记`;
      const list = (await byIndex('diary', 'charId', charId)).sort((a, b) => b.at - a.at);
      const btn = h('button.btn.dark.block', {}, icon('pen', 18), '让他写今天的日记'); btn.onclick = () => write(btn);
      box.replaceChildren(btn, ...(list.length ? list.map(d => {
        const dt = new Date(d.at);
        return h('article.diary.glass', {},
          h('div.dd', {}, `${dt.getFullYear()} · ${String(dt.getMonth() + 1).padStart(2, '0')} · ${String(dt.getDate()).padStart(2, '0')}  ${'SUN MON TUE WED THU FRI SAT'.split(' ')[dt.getDay()]}`),
          h('h3', {}, d.title), h('div.db', {}, d.body),
          h('div', { style: { textAlign: 'right', marginTop: '8px' } }, h('button', { style: { color: 'var(--ink-4)' }, onclick: async () => { if (await confirmBox('删掉这篇日记？', '删除', true)) { await del('diary', d.id); draw(); } } }, icon('trash', 16))));
      }) : [h('div.empty', {}, h('b', {}, '日记本还是空的'))]));
    }
    draw();
  },
};
