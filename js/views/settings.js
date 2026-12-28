import { h, icon, push, pop, toast, field, input, area, toggle, confirmBox, sheet, pickImage, pickFile, shrinkImage } from '../ui.js';
import { all, get, put, del, uid, kvGet, kvSet, exportAll, importAll, usage, saveBlob, blobUrl } from '../db.js';
import { listModels, testProfile } from '../api.js';
import { MARKERS, SCENES, defaultPreset } from '../prompt.js';
import { DEFAULTS as GLASS_DEF, setParams, params as glassParams, setWallpaper } from '../glass.js';

const card = (...k) => h('section.card.glass', {}, ...k);
const listCard = (...k) => h('section.group-card.glass', {}, ...k);
const row = (ic, t, sub, fn, right) => h('button.row', { onclick: fn }, ic ? icon(ic) : null, h('div.t', {}, h('b', {}, t), sub ? h('span', {}, sub) : null), right ?? icon('chev', 16));
function addBtn(head, fn) { head.querySelector('.vh-r').append(h('button.glass', { 'aria-label': '新建', onclick: fn }, icon('plus'))); }

/* ================= API ================= */
export const ApiList = {
  id: 'api', title: 'API', sub: 'connections',
  render(el, p, { head, entry }) {
    addBtn(head, () => push(ApiEdit, {}));
    const box = h('div.wrap'); el.append(box);
    const draw = async () => {
      const list = await kvGet('apiProfiles', []); const bind = await kvGet('binding', {});
      const name = id => list.find(x => x.id === id)?.name || (list[0] ? list[0].name + '（默认）' : '未设置');
      box.replaceChildren(
        h('div.section-t', {}, 'Profiles'),
        list.length ? listCard(...list.map(x => row('link', x.name, `${x.model || '未选模型'} · ${hostOf(x.url)}`, () => push(ApiEdit, { id: x.id })))) :
          h('div.empty', {}, h('b', {}, '还没有连接'), '填入接口地址、密钥和模型，就能让他开口说话。支持 DeepSeek、Kimi、智谱、硅基流动、OpenAI 等所有 OpenAI 兼容接口。', h('div.btns', {}, h('button.btn.dark', { onclick: () => push(ApiEdit, {}) }, '添加 API'))),
        h('div.section-t', {}, 'Binding'),
        listCard(
          row('chat', '聊天用', name(bind.chat), () => pickBind('chat', list, draw)),
          row('spark', '整理记忆用', bind.summary ? name(bind.summary) : '跟随聊天', () => pickBind('summary', list, draw)),
          row('doc', '使用的预设', bind.preset || 'default', async () => pickPreset(draw))),
        h('p.note', {}, '密钥只存在这台设备的浏览器里，不会上传到任何地方；导出备份时默认不带密钥。'),
      );
    };
    entry.reload = draw; draw();
  },
  onResume(b, p, e) { e.reload && e.reload(); },
};
const hostOf = u => { try { return new URL(u).host; } catch { return u || '未填地址'; } };
async function pickBind(slot, list, done) {
  const bind = await kvGet('binding', {});
  const s = sheet('选择 API', listCard(
    slot === 'summary' ? row(null, '跟随聊天', '', async () => { delete bind.summary; await kvSet('binding', bind); s.close(); done(); }, bind.summary ? h('i') : icon('check', 18)) : null,
    ...list.map(x => row(null, x.name, x.model, async () => { bind[slot] = x.id; await kvSet('binding', bind); s.close(); done(); }, bind[slot] === x.id ? icon('check', 18) : h('i')))));
}
async function pickPreset(done) {
  const bind = await kvGet('binding', {}); const ps = await all('presets');
  const s = sheet('选择预设', listCard(...ps.map(x => row(null, x.name, `${x.entries.length} 个条目`, async () => { bind.preset = x.id; await kvSet('binding', bind); s.close(); done(); }, (bind.preset || 'default') === x.id ? icon('check', 18) : h('i')))));
}
const PRESETS = [
  ['DeepSeek', 'https://api.deepseek.com/v1', 'deepseek-chat'],
  ['Kimi', 'https://api.moonshot.cn/v1', 'moonshot-v1-8k'],
  ['智谱', 'https://open.bigmodel.cn/api/paas/v4', 'glm-4-flash'],
  ['硅基流动', 'https://api.siliconflow.cn/v1', ''],
  ['OpenAI', 'https://api.openai.com/v1', 'gpt-4o-mini'],
];
export const ApiEdit = {
  id: 'api-edit', title: 'API 设置', sub: 'connection',
  render(el, { id }) {
    const box = h('div.wrap'); el.append(box);
    (async () => {
      const list = await kvGet('apiProfiles', []);
      const pf = list.find(x => x.id === id) || { id: uid('a_'), name: '', url: '', key: '', model: '', temperature: 0.8, stream: true };
      const f = { name: input(pf.name, '给它起个名字'), url: input(pf.url, 'https://api.deepseek.com/v1'), key: input(pf.key, 'sk-…', 'password'), model: input(pf.model, '模型名，可点「拉取模型」'), temp: input(String(pf.temperature ?? 0.8), '0.8', 'number') };
      let stream = pf.stream !== false;
      const quick = h('div.tagrow', {}, ...PRESETS.map(([n, u, m]) => h('button.tag', { onclick: () => { f.url.value = u; if (m && !f.model.value) f.model.value = m; if (!f.name.value) f.name.value = n; } }, n)));
      const models = h('div.tagrow', { style: { marginTop: '10px' } });
      const result = h('p.note');
      const cur = () => ({ ...pf, name: f.name.value.trim() || '未命名', url: f.url.value.trim(), key: f.key.value.trim(), model: f.model.value.trim(), temperature: +f.temp.value || 0.8, stream });
      box.append(
        card(h('span.fl', {}, '快速填入'), quick, field('名称', f.name), field('接口地址', f.url, '一般以 /v1 结尾；只填到域名也行，会自动补。'), field('密钥 API Key', f.key)),
        card(field('模型', f.model), h('div.btns', { style: { marginTop: '10px' } }, h('button.btn.sm', { onclick: async () => {
          models.replaceChildren(h('span.note', {}, '拉取中…'));
          try { const ms = await listModels(cur()); models.replaceChildren(...ms.slice(0, 60).map(m => h('button.tag', { onclick: () => { f.model.value = m; } }, m))); if (!ms.length) models.replaceChildren(h('span.note', {}, '没有返回模型列表，手动填写即可')); }
          catch (e) { models.replaceChildren(h('span.note.err', {}, e.message)); }
        } }, '拉取模型')), models,
        field('温度', f.temp, '越高越活泼，0.7~1.0 比较像人。'),
        h('div.kv', {}, h('span', {}, '流式输出（边想边回）'), toggle(stream, v => { stream = v; }))),
        card(h('div.kv', {}, h('span', {}, '连接测试'), h('button.btn.sm', { onclick: async () => {
          result.className = 'note'; result.textContent = '正在测试…';
          try { const r = await testProfile(cur()); result.className = 'note ok'; result.textContent = `连接成功 · ${r.ms}ms · 回复：「${r.text.trim().slice(0, 30)}」`; }
          catch (e) { result.className = 'note err'; result.textContent = '失败：' + e.message; }
        } }, '测试')), result),
        h('div.btns', {},
          id ? h('button.btn.danger', { onclick: async () => { if (!(await confirmBox('删除这个 API？', '删除', true))) return; await kvSet('apiProfiles', list.filter(x => x.id !== id)); pop(); } }, '删除') : null,
          h('button.btn.dark', { onclick: async () => {
            const v = cur(); if (!v.url) { toast('请填接口地址'); return; }
            const i = list.findIndex(x => x.id === v.id); if (i >= 0) list[i] = v; else list.push(v);
            await kvSet('apiProfiles', list);
            const bind = await kvGet('binding', {}); if (!bind.chat) { bind.chat = v.id; await kvSet('binding', bind); }
            toast('已保存'); pop();
          } }, '保存')),
      );
    })();
  },
};

/* ================= MASK ================= */
export const MaskEdit = {
  id: 'mask', title: '面具', sub: 'who you are',
  render(el, { id, create } = {}) {
    const box = h('div.wrap'); el.append(box);
    (async () => {
      const { masks, saveMask, useMask } = await import('../store.js');
      const list = await masks(); const act = await kvGet('activeMask');
      const m = create ? { name: '', persona: '' } : { ...(list.find(x => x.id === (id || act)) || list[0] || {}) };
      const f = { name: input(m.name || '', '他怎么称呼你'), cap1: input(m.cap1 || '', '你的头像旁第一行'), cap2: input(m.cap2 || '', '第二行（英文花体）'), persona: area(m.persona || '', '你是谁、你们是什么关系、他应该知道的关于你的事……', 7) };
      const avEl = async () => { const u = m.avatar ? await blobUrl(m.avatar) : ''; const d = h('div.av.lg'); if (u) d.style.backgroundImage = `url(${u})`; else d.textContent = (m.name || '我').slice(0, 1); return d; };
      const avBtn = h('button', { style: { margin: '8px auto 0', display: 'flex' }, onclick: async () => { const file = await pickImage(); if (!file) return; try { m.avatar = await saveBlob(await shrinkImage(file, 512)); avBtn.replaceChildren(await avEl()); toast('头像已更换，记得保存'); } catch (e) { toast('换头像失败：' + (e.message || e)); } } }, await avEl());
      box.append(avBtn, h('p.note', { style: { textAlign: 'center' } }, '点头像更换'),
        card(field('你的名字', f.name), field('头像旁·第一行', f.cap1), field('头像旁·第二行', f.cap2)),
        card(field('你的设定', f.persona, '会作为「你的面具」放进预设。不同的面具可以是不同的你。')),
        h('div.btns', {},
          !create && list.length > 1 ? h('button.btn.danger', { onclick: async () => { if (await confirmBox('删除这个面具？', '删除', true)) { const { removeMask } = await import('../store.js'); await removeMask(m.id); pop(); } } }, '删除') : null,
          h('button.btn.dark', { onclick: async () => { Object.assign(m, { name: f.name.value.trim(), cap1: f.cap1.value.trim(), cap2: f.cap2.value.trim(), persona: f.persona.value.trim() }); await saveMask(m); if (create) await useMask(m.id); toast(create ? '已创建并戴上' : '已保存'); pop(); } }, create ? '创建并使用' : '保存')));
    })();
  },
};

/* ================= SETTINGS HOME (tab) ================= */
export const SettingsHome = {
  id: 'settings', title: '设置', sub: 'settings',
  render(el, p, { entry }) {
    const box = h('div.wrap'); el.append(box);
    const draw = async () => {
      const api = await (await import('../api.js')).profileFor('chat');
      const bi = await kvGet('bilingual', { on: false, lang: '英语' });
      const ax = await kvGet('anxious', { on: false, wait: 5, count: 3 });
      const langSeg = h('div.seg', { style: { marginTop: '10px' } }, ...['英语', '韩语', '日语', '法语'].map(l => { const b = h('button' + (bi.lang === l ? '.on' : ''), { onclick: async () => { bi.lang = l; await kvSet('bilingual', bi); langSeg.querySelectorAll('button').forEach(x => x.classList.remove('on')); b.classList.add('on'); } }, l); return b; }));
      const num = (k, label, unit) => { const i = h('input.in', { type: 'number', value: ax[k], min: 1, style: { width: '72px', textAlign: 'center', padding: '8px' } }); i.onchange = async () => { ax[k] = Math.max(1, +i.value || 1); await kvSet('anxious', ax); }; return h('div.kv', {}, h('span', {}, label), h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } }, i, h('span', {}, unit))); };
      box.replaceChildren(
        h('div.section-t', { style: { marginTop: '4px' } }, 'Connection'),
        listCard(row('link', 'API 配置', api ? `${api.name} · ${api.model || '未选模型'}` : '未连接，点这里添加', () => push(ApiList))),
        h('div.section-t', {}, 'Bilingual'),
        card(h('div.kv', {}, h('span', {}, '双语回复'), toggle(bi.on, async v => { bi.on = v; await kvSet('bilingual', bi); })),
          h('p.note', { style: { margin: '4px 0 0' } }, '他用外语说话，每条下面带一行中文翻译。'), langSeg),
        h('div.section-t', {}, 'Anxious'),
        card(h('div.kv', {}, h('span', {}, '焦虑连发'), toggle(ax.on, async v => { ax.on = v; await kvSet('anxious', ax); })),
          h('p.note', { style: { margin: '4px 0 0' } }, '你太久没回，他会按自己的性格连着发几条：追问、撒娇、生闷气或者假装不在意。'),
          num('wait', '多久没回开始', '分钟'), num('count', '最多连发几轮', '轮')),
        h('div.section-t', {}, 'Prompt'),
        listCard(row('doc', '预设', '条目顺序 · 场景标签', () => push(PresetEditor)), row('regex', '正则美化', '只改显示', () => push(RegexList))),
        h('div.section-t', {}, 'Look & Data'),
        listCard(row('tune', '玻璃与壁纸', '折射 · 高光 · 波动 · 开屏', () => push(GlassTuner)), row('box', '备份与存储', '导出 · 导入 · 空间', () => push(BackupView)),
          row('wave', '语音', '待接', () => toast('语音待接：下一版接入'), h('span.badge', {}, '待接'))),
        h('p.note', { style: { textAlign: 'center', marginTop: '24px' } }, 'eve · v0.2 · 数据只在这台设备'));
    };
    entry.reload = draw; draw();
  },
  onResume(b, p, e) { e.reload && e.reload(); },
};

/* ================= PRESET ================= */
export const PresetEditor = {
  id: 'preset', title: '预设', sub: 'prompt order',
  render(el, { id } = {}, { head, entry }) {
    const box = h('div.wrap'); el.append(box);
    head.querySelector('.vh-r').append(h('button.glass', { 'aria-label': '更多', onclick: () => presetMenu() }, icon('more')));
    let P;
    const draw = async () => {
      const bind = await kvGet('binding', {});
      P = (await get('presets', id || bind.preset || 'default')) || defaultPreset();
      const rows = P.entries.map((e, i) => {
        const r = h('div.row', { style: { cursor: 'pointer' } },
          h('div', { style: { display: 'flex', flexDirection: 'column', gap: '2px' } },
            h('button', { style: { width: '26px', height: '22px', opacity: i ? 1 : .2 }, onclick: ev => { ev.stopPropagation(); move(i, -1); } }, icon('up', 16)),
            h('button', { style: { width: '26px', height: '22px', opacity: i < P.entries.length - 1 ? 1 : .2 }, onclick: ev => { ev.stopPropagation(); move(i, 1); } }, icon('down', 16))),
          h('div.t', {}, h('b', {}, e.type === 'marker' ? '◇ ' + (MARKERS[e.key] || e.title) : e.title, e.locked ? h('span.badge', { style: { marginLeft: '6px' } }, '格式') : null),
            h('span', {}, (e.tags || ['通用']).join(' · ') + (e.type === 'marker' ? ' · 自动填入' : ' · ' + (e.content || '').slice(0, 24)))),
          toggle(e.on !== false, async v => { e.on = v; await put('presets', P); }));
        r.addEventListener('click', ev => { if (ev.target.closest('button')) return; if (e.type === 'text') push(EntryEdit, { pid: P.id, eid: e.id }); else toast('这是自动填入的位置标记，可以调顺序或关闭'); });
        return r;
      });
      box.replaceChildren(
        h('div.section-t', {}, P.name.toUpperCase ? P.name : 'PRESET', h('button.btn.sm', { onclick: () => push(EntryEdit, { pid: P.id }) }, icon('plus', 16), '条目')),
        h('section.group-card.glass', {}, ...rows),
        h('p.note', {}, '◇ 是位置标记：角色描述、记忆、世界书、最近对话会在这些位置自动放进去。标签决定条目在哪个场景生效（聊天 / 线下 / 动态 / 日记，通用=全部）。从上到下就是发给模型的顺序。'));
    };
    async function move(i, d) { const j = i + d; if (j < 0 || j >= P.entries.length) return; [P.entries[i], P.entries[j]] = [P.entries[j], P.entries[i]]; await put('presets', P); draw(); }
    async function presetMenu() {
      const s = sheet('预设管理', h('section.group-card', { style: { marginTop: 0 } },
        row('doc', '复制为新预设', '', async () => { const n = { ...structuredClone(P), id: uid('p_'), name: P.name + ' 副本', builtin: false }; await put('presets', n); const b = await kvGet('binding', {}); b.preset = n.id; await kvSet('binding', b); s.close(); toast('已复制并切换'); draw(); }),
        row('edit', '重命名', '', async () => { const n = prompt('预设名称', P.name); if (n) { P.name = n; await put('presets', P); draw(); } s.close(); }),
        row('refresh', '恢复默认预设', '', async () => { if (await confirmBox('把默认预设恢复成初始内容？', '恢复')) { await put('presets', defaultPreset()); s.close(); draw(); } }),
        row('box', '导出预设 JSON', '', () => { download(`preset-${P.name}.json`, P); s.close(); }),
        row('box', '导入预设 JSON', '', async () => { const j = await pickJson(); if (j?.entries) { j.id = uid('p_'); j.builtin = false; await put('presets', j); toast('已导入：' + j.name); } s.close(); }),
        !P.builtin ? row('trash', '删除这个预设', '', async () => { if (await confirmBox('删除预设？', '删除', true)) { await del('presets', P.id); const b = await kvGet('binding', {}); b.preset = 'default'; await kvSet('binding', b); s.close(); draw(); } }) : null));
    }
    entry.reload = draw; draw();
  },
  onResume(b, p, e) { e.reload && e.reload(); },
};
export const EntryEdit = {
  id: 'entry', title: '条目', sub: 'entry',
  render(el, { pid, eid }) {
    const box = h('div.wrap'); el.append(box);
    (async () => {
      const P = await get('presets', pid); const e = P.entries.find(x => x.id === eid) || { id: uid('e_'), type: 'text', title: '', content: '', tags: ['通用'], on: true, role: 'system' };
      const t = input(e.title, '条目名称'), c = area(e.content, '内容，可用 {{char}} {{user}}', 10);
      let tags = new Set(e.tags || ['通用']), role = e.role || 'system';
      const tagRow = h('div.tagrow', {}, ...['通用', ...Object.values(SCENES)].map(n => { const b = h('button.tag' + (tags.has(n) ? '.on' : ''), { onclick: () => { tags.has(n) ? tags.delete(n) : tags.add(n); b.classList.toggle('on'); } }, n); return b; }));
      const roleRow = h('div.seg', {}, ...[['system', '系统'], ['user', '用户'], ['assistant', '角色']].map(([v, n]) => { const b = h('button' + (role === v ? '.on' : ''), { onclick: () => { role = v; roleRow.querySelectorAll('button').forEach(x => x.classList.remove('on')); b.classList.add('on'); } }, n); return b; }));
      box.append(card(field('名称', t), field('内容', c), h('span.fl', { style: { marginTop: '16px' } }, '生效场景'), tagRow, h('span.fl', { style: { marginTop: '16px' } }, '以谁的身份发送'), roleRow),
        h('div.btns', {},
          eid ? h('button.btn.danger', { onclick: async () => { P.entries = P.entries.filter(x => x.id !== eid); await put('presets', P); pop(); } }, '删除') : null,
          h('button.btn.dark', { onclick: async () => {
            Object.assign(e, { title: t.value.trim() || '未命名', content: c.value, tags: [...tags].length ? [...tags] : ['通用'], role });
            if (!eid) { const hi = P.entries.findIndex(x => x.key === 'history'); P.entries.splice(hi >= 0 ? hi : P.entries.length, 0, e); }
            await put('presets', P); toast('已保存'); pop();
          } }, '保存')));
    })();
  },
};

/* ================= WORLDBOOK ================= */
export const WorldbookList = {
  id: 'wb', title: '世界书', sub: 'world info',
  render(el, p, { head, entry }) {
    addBtn(head, () => push(WorldbookEdit, {}));
    const box = h('div.wrap'); el.append(box);
    const draw = async () => {
      const list = await all('worldbook');
      box.replaceChildren(list.length ? h('section.group-card.glass', {}, ...list.map(w => h('div.row', { onclick: ev => { if (!ev.target.closest('.tg')) push(WorldbookEdit, { id: w.id }); } },
        icon(w.constant ? 'spark' : 'book'), h('div.t', {}, h('b', {}, w.title || '未命名'), h('span', {}, w.constant ? '常驻' : '关键词：' + (w.keys || []).join('、'))),
        toggle(w.on !== false, async v => { w.on = v; await put('worldbook', w); })))) :
        h('div.empty', {}, h('b', {}, '世界书是空的'), '把世界观、地点、人物关系写成条目。常驻条目每次都会带上；关键词条目只在聊到相关词时才出现。'),
        h('div.btns', {}, h('button.btn', { onclick: async () => { const j = await pickJson(); const arr = Array.isArray(j) ? j : j?.entries ? Object.values(j.entries) : []; let n = 0; for (const x of arr) { await put('worldbook', { id: uid('w_'), title: x.title || x.comment || x.name || '条目', content: x.content || '', keys: x.keys || x.key || [], constant: !!x.constant, position: x.position === 1 || x.position === 'after' ? 'after' : 'before', on: x.on !== false && !x.disable }); n++; } toast(`导入了 ${n} 条`); draw(); } }, '导入 JSON'), h('button.btn', { onclick: async () => download('worldbook.json', await all('worldbook')) }, '导出')));
    };
    entry.reload = draw; draw();
  },
  onResume(b, p, e) { e.reload && e.reload(); },
};
export const WorldbookEdit = {
  id: 'wb-edit', title: '世界书条目', sub: 'entry',
  render(el, { id }) {
    const box = h('div.wrap'); el.append(box);
    (async () => {
      const w = (id && await get('worldbook', id)) || { id: uid('w_'), title: '', content: '', keys: [], constant: false, position: 'before', depth: 2, on: true };
      const t = input(w.title, '条目名'), c = area(w.content, '内容', 8), k = input((w.keys || []).join('，'), '用逗号分隔，比如 学校，社团');
      const d = input(String(w.depth || 2), '2', 'number');
      let constant = !!w.constant, pos = w.position || 'before';
      const posRow = h('div.seg', {}, ...[['before', '角色前'], ['after', '角色后'], ['depth', '插入对话']].map(([v, n]) => { const b = h('button' + (pos === v ? '.on' : ''), { onclick: () => { pos = v; posRow.querySelectorAll('button').forEach(x => x.classList.remove('on')); b.classList.add('on'); } }, n); return b; }));
      box.append(card(field('名称', t), field('内容', c)),
        card(h('div.kv', {}, h('span', {}, '常驻（每次都带上）'), toggle(constant, v => { constant = v; })), field('触发关键词', k, '常驻关闭时，最近的对话里出现任一关键词才会生效。'),
          h('span.fl', { style: { marginTop: '16px' } }, '放在哪里'), posRow, field('插入深度', d, '选「插入对话」时，放在倒数第几条消息之前。')),
        h('div.btns', {},
          id ? h('button.btn.danger', { onclick: async () => { await del('worldbook', id); pop(); } }, '删除') : null,
          h('button.btn.dark', { onclick: async () => { Object.assign(w, { title: t.value.trim(), content: c.value, keys: k.value.split(/[,，、\s]+/).filter(Boolean), constant, position: pos, depth: +d.value || 2 }); await put('worldbook', w); toast('已保存'); pop(); } }, '保存')));
    })();
  },
};

/* ================= REGEX ================= */
export const RegexList = {
  id: 'regex', title: '正则美化', sub: 'display rules',
  render(el, p, { head, entry }) {
    addBtn(head, () => push(RegexEdit, {}));
    const box = h('div.wrap'); el.append(box);
    const draw = async () => {
      const list = await all('regex');
      box.replaceChildren(list.length ? h('section.group-card.glass', {}, ...list.map(r => h('div.row', { onclick: ev => { if (!ev.target.closest('.tg')) push(RegexEdit, { id: r.id }); } }, icon('regex'), h('div.t', {}, h('b', {}, r.name || r.find), h('span', {}, `/${r.find}/ → ${r.replace || '（删除）'}`)), toggle(r.on !== false, async v => { r.on = v; await put('regex', r); })))) :
        h('div.empty', {}, h('b', {}, '还没有规则'), '正则只改变显示，不改变发给模型的内容。比如把「（叹气）」换成一个小图标，或者隐藏某些标记。'));
    };
    entry.reload = draw; draw();
  },
  onResume(b, p, e) { e.reload && e.reload(); },
};
export const RegexEdit = {
  id: 'regex-edit', title: '正则规则', sub: 'rule',
  render(el, { id }) {
    const box = h('div.wrap'); el.append(box);
    (async () => {
      const r = (id && await get('regex', id)) || { id: uid('r_'), name: '', find: '', replace: '', flags: 'g', scope: 'all', on: true };
      const n = input(r.name, '规则名'), fi = input(r.find, '查找（正则），比如 \\[(.+?)\\]'), re = input(r.replace, '替换为，可用 $1，可写 HTML'), fl = input(r.flags, 'g');
      const test = input('', '在这里输入一句话试试'); const out = h('p.note');
      const run = () => { try { out.textContent = '结果：' + test.value.replace(new RegExp(fi.value, fl.value || 'g'), re.value); out.className = 'note'; } catch (e) { out.textContent = e.message; out.className = 'note err'; } };
      test.oninput = run; fi.oninput = run; re.oninput = run;
      box.append(card(field('名称', n), field('查找', fi), field('替换为', re), field('标志', fl)), card(field('测试', test), out),
        h('div.btns', {}, id ? h('button.btn.danger', { onclick: async () => { await del('regex', id); pop(); } }, '删除') : null,
          h('button.btn.dark', { onclick: async () => { try { new RegExp(fi.value, fl.value); } catch (e) { toast('正则有误：' + e.message); return; } Object.assign(r, { name: n.value.trim(), find: fi.value, replace: re.value, flags: fl.value || 'g' }); await put('regex', r); toast('已保存'); pop(); } }, '保存')));
    })();
  },
};

/* ================= GLASS ================= */
export const GlassTuner = {
  id: 'glass', title: '玻璃与壁纸', sub: 'liquid glass',
  render(el) {
    const box = h('div.wrap'); el.append(box);
    const LABEL = { refract: '折射', tint: '染白', blur: '模糊', edge: '边宽', shine: '高光', wobble: '波动' };
    const P = glassParams();
    const sl = Object.keys(GLASS_DEF).map(k => {
      const o = h('output', {}, P[k]); const r = h('input', { type: 'range', min: 0, max: 100, value: P[k] });
      r.oninput = () => { P[k] = +r.value; o.textContent = r.value; setParams(P); kvSet('glass', P); };
      const d = h('div.sl', {}, h('span', {}, LABEL[k]), r, o); d._set = v => { r.value = v; o.textContent = v; }; d._k = k; return d;
    });
    box.append(
      card(h('span.fl', {}, 'CSS 定义形 · WebGL 定义光'), ...sl,
        h('div.btns', {}, h('button.btn.sm', { onclick: () => { Object.assign(P, GLASS_DEF); setParams(P); kvSet('glass', {}); sl.forEach(d => d._set(P[d._k])); } }, '恢复默认'))),
      card(h('div.kv', {}, h('span', {}, '壁纸（自动转黑白）'), h('div', { style: { display: 'flex', gap: '8px' } },
        h('button.btn.sm', { onclick: async () => { const f = await pickImage(); if (!f) return; try { toast('处理中…'); const b = await shrinkImage(f, 1600); const id = await saveBlob(b); await kvSet('wallpaper', id); await setWallpaper(await blobUrl(id)); toast('壁纸已更换'); } catch (e) { toast('换壁纸失败：' + (e.message || e)); } } }, '更换'),
        h('button.btn.sm', { onclick: async () => { await kvSet('wallpaper', null); await setWallpaper(null); toast('已恢复默认壁纸'); } }, '默认'))),
        h('div.kv', {}, h('span', {}, '开屏文字'), h('button.btn.sm', { onclick: async () => { const n = prompt('开屏显示的名字', await kvGet('splashName', 'eve')); if (n != null) { await kvSet('splashName', n); toast('下次打开生效'); } } }, '修改'))),
      h('p.note', {}, '基线：折射 26 · 染白 0 · 模糊 0 · 边宽 25 · 高光 13 · 波动 15。像潮湿空气里的玻璃，不像奶白塑料。'));
  },
};

/* ================= BACKUP ================= */
export const BackupView = {
  id: 'backup', title: '备份与存储', sub: 'backup',
  render(el) {
    const box = h('div.wrap'); el.append(box);
    let withKeys = false;
    const info = h('p.note');
    usage().then(u => { if (u) info.textContent = `已用 ${(u.usage / 1048576).toFixed(1)} MB / 可用约 ${(u.quota / 1048576 / 1024).toFixed(1)} GB`; });
    box.append(
      card(h('div.kv', {}, h('span', {}, '导出时包含 API 密钥'), toggle(false, v => { withKeys = v; })),
        h('div.btns', {}, h('button.btn.dark', { onclick: async () => { const d = await exportAll({ includeKeys: withKeys }); download(`eve-backup-${new Date().toISOString().slice(0, 10)}.json`, d); } }, '导出全部'),
          h('button.btn', { onclick: async () => { const j = await pickJson(); if (!j) return; if (!(await confirmBox('导入会覆盖这台设备上的全部数据，确定吗？', '覆盖导入', true))) return; try { await importAll(j); toast('导入完成，正在重启'); setTimeout(() => location.reload(), 800); } catch (e) { toast(e.message); } } }, '导入备份')),
        info),
      h('p.note', {}, '所有聊天、角色、记忆、图片都只存在这台设备的浏览器里。换手机、清理 Safari 数据、换网址之前，记得先导出。iPhone 用 Safari 打开后「分享 → 添加到主屏幕」体验最好。'));
  },
};

/* ================= helpers ================= */
export function download(name, obj) {
  const b = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(b), download: name }); document.body.append(a); a.click(); setTimeout(() => a.remove(), 100);
}
export function pickJson() {
  return pickFile('.json,application/json').then(async f => { if (!f) return null; try { return JSON.parse(await f.text()); } catch { toast('文件不是有效的 JSON'); return null; } });
}
