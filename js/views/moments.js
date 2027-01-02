import { maskFor } from '../store.js';
import { h, icon, toast, sheet, area, push } from '../ui.js';
import { all, put, del, uid, kvGet, blobUrl } from '../db.js';
import { chars, activeChar, avatarEl, messages } from '../store.js';
import { build, fmtTime } from '../prompt.js';
import { complete, profileFor } from '../api.js';
import * as mem from '../memory.js';

// a character posts a moment (text given, or generated)
export async function postMoment(c, text) {
  if (!text) {
    const hist = (await messages(c.id)).filter(m => m.kind !== 'sys').slice(-12).map(m => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.content }));
    const { messages: prompt } = await build({ scene: 'moments', char: c, history: hist });
    text = (await complete(await profileFor('chat'), prompt, { stream: false, feature: '动态' })).split('\n').filter(l => !/^\s*\[[^\]]+\]/.test(l)).join('\n').trim().replace(/^["“]|["”]$/g, '');
  }
  const p = { id: uid('p_'), author: c.id, text, at: Date.now(), likes: [], comments: [] };
  await put('moments', p);
  await mem.add(c.id, 'event', `发了一条动态：「${text.slice(0, 40)}」`);
  return p;
}
async function commentAs(c, post, mask) {
  const hist = [{ role: 'user', content: `${mask.name || '我'}发了一条动态：「${post.text}」` + (post.comments.length ? '\n已有评论：' + post.comments.map(x => x.text).join(' / ') : '') }];
  const { messages: prompt } = await build({ scene: 'moments', char: c, history: [] });
  prompt.splice(prompt.length - 1, 1, { role: 'system', content: '现在你在看对方的朋友圈，写一句你的评论，口语、简短，只输出评论本身。' }, ...hist);
  return (await complete(await profileFor('chat'), prompt, { stream: false, feature: '动态' })).trim();
}

export default {
  id: 'moments', header: false,
  render(el, p, { entry }) {
    const box = h('div.wrap'); el.append(box);
    let drawN = 0;   // only the newest draw paints: an older one finishing late used to wipe his fresh comment (user 2027-01-03: 动态回复不了)
    const draw = async () => { const my = ++drawN;
      const posts = (await all('moments')).sort((a, b) => b.at - a.at);
      const cs = await chars(); const byId = Object.fromEntries(cs.map(c => [c.id, c]));
      const mask = await kvGet('mask', {});
      const head = h('div', {}, h('div.section-t', { style: { marginTop: '8px' } }, 'Moments',
        h('div', { style: { display: 'flex', gap: '8px' } },
          h('button.btn.sm', { onclick: write }, icon('pen', 16), '发动态'),
          h('button.btn.sm.dark', { onclick: async () => { const c = await activeChar(); if (!c) return toast('先创建一个角色'); toast(`${c.name}在想发什么…`); try { await postMoment(c); draw(); } catch (e) { toast(e.message); } } }, '让他发'))));
      if (!posts.length) { box.replaceChildren(head, h('div.empty', {}, h('b', {}, '还没有动态'), '他会在聊天里偶尔发一条，你也可以让他现在就发，或者自己写一条给他看。')); return; }
      const cards = [];
      for (const post of posts) {
        const isMe = post.author === 'me'; const c = byId[post.author];
        let av;
        if (isMe) { av = h('div.av'); const u = mask.avatar ? await blobUrl(mask.avatar) : ''; if (u) av.style.backgroundImage = `url(${u})`; else av.textContent = (mask.name || '我').slice(0, 1); }
        else av = await avatarEl(c);
        const liked = post.likes.includes('me');
        cards.push(h('article.post.glass', {},
          h('div.ph', {}, av, h('div', {}, h('b', {}, isMe ? (mask.name || '我') : (c?.name || '已删除的角色')), h('small', {}, fmtTime(post.at)))),
          h('div.pt', {}, post.text),
          h('div.pa', {},
            h('button' + (liked ? '.on' : ''), { onclick: async () => { post.likes = liked ? post.likes.filter(x => x !== 'me') : [...post.likes, 'me']; await put('moments', post); draw(); } }, icon('heart', 16), post.likes.length || '赞'),
            h('button', { onclick: () => reply(post, byId, mask) }, icon('chat', 16), '评论'),
            h('button', { style: { marginLeft: 'auto' }, onclick: async () => { await del('moments', post.id); draw(); } }, icon('trash', 16))),
          post.comments.length ? h('div.cm', {}, ...post.comments.map(x => h('div', { onclick: () => reply(post, byId, mask, x) }, h('b', {}, (x.by === 'me' ? (mask.name || '我') : byId[x.by]?.name || '') + (x.to ? ' 回复 ' + (x.to === 'me' ? (mask.name || '我') : byId[x.to]?.name || '') : '') + '：'), x.text))) : null));
      }
      if (my === drawN) box.replaceChildren(head, ...cards);
    };
    async function write() {
      const t = area('', '此刻的想法…', 4);
      const s = sheet('发动态', t, { actions: [h('button.btn.ghost', { onclick: () => s.close() }, '取消'), h('button.btn.dark', { onclick: async () => {
        if (!t.value.trim()) return; s.close();
        const post = { id: uid('p_'), author: 'me', text: t.value.trim(), at: Date.now(), likes: [], comments: [] };
        await put('moments', post); draw();
        const c = await activeChar(); if (!c) return;
        try { const mask = await maskFor(c.id); const txt = await commentAs(c, post, mask); post.comments.push({ by: c.id, text: txt, at: Date.now() }); post.likes.push(c.id); await put('moments', post); await mem.add(c.id, 'event', `看到了${mask.name || '对方'}的动态「${post.text.slice(0, 30)}」并评论了`); draw(); } catch (e) { toast('他暂时没法评论：' + e.message); }
      } }, '发布')] });
    }
    async function reply(post, byId, mask, to) {
      const toName = to ? (to.by === 'me' ? (mask.name || '我') : byId[to.by]?.name || '') : '';
      const t = area('', to ? '回复 ' + toName : '写评论…', 2);
      const s = sheet(to ? '回复 ' + toName : '评论', t, { actions: [h('button.btn.dark', { onclick: async () => {
        if (!t.value.trim()) return; s.close();
        post.comments.push({ by: 'me', text: t.value.trim(), at: Date.now(), ...(to && to.by !== 'me' ? { to: to.by } : {}) }); await put('moments', post); draw();
        const c = post.author !== 'me' ? byId[post.author] : await activeChar(); if (!c) return;
        try {
          const { messages: prompt } = await build({ scene: 'moments', char: c, history: [] });
          prompt.splice(prompt.length - 1, 1, { role: 'system', content: '你在朋友圈的评论区回复对方，口语、简短，只输出回复本身。' }, { role: 'user', content: `动态：「${post.text}」\n评论区：\n` + post.comments.map(x => `${x.by === 'me' ? (mask.name || '我') : byId[x.by]?.name}：${x.text}`).join('\n') });
          const txt = (await complete(await profileFor('chat'), prompt, { stream: false, feature: '动态' })).trim();
          post.comments.push({ by: c.id, text: txt, at: Date.now() }); await put('moments', post); draw();
        } catch (e) { toast(e.message); }
      } }, '发送')] });
    }
    entry.reload = draw; draw();
  },
  onResume(b, p, e) { e.reload && e.reload(); },
};
