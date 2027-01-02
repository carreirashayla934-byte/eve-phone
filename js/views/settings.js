import { h, icon, push, pop, toast, field, input, area, toggle, confirmBox, sheet, pickImage, pickFile, shrinkImage } from '../ui.js';
import '../deco.js';
import { all, get, put, del, uid, kvGet, kvSet, exportAll, importAll, usage, saveBlob, blobUrl } from '../db.js';
import { listModels, testProfile } from '../api.js';
import { MARKERS, SCENES, defaultPreset } from '../prompt.js';
import { ApiPage } from './apiface.js';
import * as TTS from '../tts.js';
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
      const cur = () => ({ ...pf, name: f.name.value.trim() || '未命名', url: f.url.value.trim(), key: f.key.value.trim(), model: f.model.value.trim(), stream });
      box.append(
        card(h('span.fl', {}, '快速填入'), quick, field('名称', f.name), field('接口地址', f.url, '一般以 /v1 结尾；只填到域名也行，会自动补。'), field('密钥 API Key', f.key)),
        card(field('模型', f.model), h('div.btns', { style: { marginTop: '10px' } }, h('button.btn.sm', { onclick: async () => {
          models.replaceChildren(h('span.note', {}, '拉取中…'));
          try { const ms = await listModels(cur()); models.replaceChildren(...ms.slice(0, 60).map(m => h('button.tag', { onclick: () => { f.model.value = m; } }, m))); if (!ms.length) models.replaceChildren(h('span.note', {}, '没有返回模型列表，手动填写即可')); }
          catch (e) { models.replaceChildren(h('span.note.err', {}, e.message)); }
        } }, '拉取模型')), models,
        h('div.kv', {}, h('span', {}, '流式输出（边想边回）'), toggle(stream, v => { stream = v; }))),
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
      // ID-card layout (user 2027-01-02: 面具也改一下ui, folders unchanged): photo with tape, big name, stamps, lined paper
      const f = { name: h('input.mk-name', { value: m.name || '', placeholder: '名字', maxLength: 16 }), persona: h('textarea.mk-txt', { rows: 9, placeholder: '你是谁、你们是什么关系……' }) };
      f.persona.value = m.persona || '';
      const no = String([...(m.id || 'new')].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 100000, 7)).padStart(5, '0');
      const photo = h('button.mk-photo', { type: 'button', 'aria-label': '换照片' });
      const paintPhoto = async () => { const u = m.avatar ? await blobUrl(m.avatar) : ''; photo.style.backgroundImage = u ? `url(${u})` : ''; photo.replaceChildren(u ? '' : h('b', {}, (m.name || '我').slice(0, 1)), h('dc-tape.mk-dct.a', { kind: 'washi', pattern: 'pinstripe', color: 'silver', seed: 'mka' + (m.id || '') }), h('dc-tape.mk-dct.b', { kind: 'masking', color: 'white', seed: 'mkb' + (m.id || '') })); };
      photo.onclick = async () => { const file = await pickImage(); if (!file) return; try { m.avatar = await saveBlob(await shrinkImage(file, 512)); await paintPhoto(); } catch (e) { toast('换照片失败：' + (e.message || e)); } };
      await paintPhoto();
      // 给谁用
      const chars = await all('characters'); const pick = new Set(m.charIds || []); const whoRow = h('div.mk-stamps', {});
      const forTxt = h('span.mk-for');
      const drawWho = () => { whoRow.replaceChildren(h('button' + (!pick.size ? '.on' : ''), { type: 'button', onclick: () => { pick.clear(); drawWho(); } }, 'ALL · 所有人'),
        ...chars.map(c => h('button' + (pick.has(c.id) ? '.on' : ''), { type: 'button', onclick: () => { pick.has(c.id) ? pick.delete(c.id) : pick.add(c.id); drawWho(); } }, c.remark || c.name)));
        forTxt.textContent = pick.size ? '→ ' + chars.filter(c => pick.has(c.id)).map(c => c.remark || c.name).join(' · ') : '→ EVERYONE'; }; drawWho();
      const bars = h('span.mk-bar', {}, ...Array.from({ length: 26 }, (_, k) => h('i', { style: { width: ((no.charCodeAt(k % 5) + k * 7) % 3 + 1) + 'px' } })));
      const card0 = h('section.mk-id.glass', {},
        h('div.mk-top', {}, h('span', {}, 'PERSONA ID'), h('span', {}, 'No.' + no), bars),
        h('div.mk-mid', {}, photo, h('div.mk-who', {},
          h('small', {}, 'NAME · 이름'), f.name,
          h('small', {}, 'STATUS'), h('span.mk-pill', {}, create ? 'NEW' : (m.id === act ? 'WEARING' : 'IN ARCHIVE')),
          forTxt)),
        h('div.mk-foot', {}, h('span', {}, 'eve · starbound'), h('span', {}, '♡ ' + (new Date().getFullYear()) + ' ♡')));
      // a little tilt that follows the finger
      card0.addEventListener('pointermove', e => { const r = card0.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5; card0.style.transform = `perspective(700px) rotateY(${x * 6}deg) rotateX(${-y * 6}deg)`; });
      card0.addEventListener('pointerleave', () => { card0.style.transform = ''; });
      box.classList.add('mk');
      box.append(card0,
        chars.length ? h('div.mk-sec', {}, h('div.mk-lab', {}, h('b', {}, 'TO'), h('span', {}, '给谁用')), whoRow) : '',
        h('section.mk-paper', {}, h('div.mk-lab', {}, h('b', {}, 'ABOUT ME'), h('span', {}, '你的设定')), f.persona),
        h('div.btns', {},
          !create && list.length > 1 ? h('button.btn.danger', { onclick: async () => { if (await confirmBox('删除这个面具？', '删除', true)) { const { removeMask } = await import('../store.js'); await removeMask(m.id); pop(); } } }, '删除') : null,
          h('button.btn.dark', { onclick: async () => { Object.assign(m, { name: f.name.value.trim(), persona: f.persona.value.trim(), charIds: [...pick] });
            // one character is bound to one mask: take them off any other mask
            if (pick.size) for (const o of list) if (o.id !== m.id && o.charIds?.some(x => pick.has(x))) { o.charIds = o.charIds.filter(x => !pick.has(x)); await saveMask(o); }
            await saveMask(m); if (create) await useMask(m.id); toast(create ? '已创建并戴上' : '已保存'); pop(); } }, create ? '创建并使用' : '保存')));
    })();
  },
};

/* ================= 语音 (TTS, after lover's tts.js) ================= */
export const VoicePage = {
  id: 'voice', title: '语音', sub: 'voice',
  render(el, p, { entry }) {
    const box = h('div.wrap'); el.append(box);
    (async () => {
      const cfg = await TTS.getCfg(); let prov = cfg.provider || 'system';
      const f = { key: input(cfg.apiKey || '', 'API Key', 'password'), base: input(cfg.baseUrl || '', ''), model: input(cfg.model || '', ''), group: input(cfg.groupId || '', 'Group ID'), voice: input(cfg.defaultVoice || '', '') };
      const seg = h('div.seg'); const body = h('div');
      const draw = () => {
        seg.replaceChildren(...Object.entries(TTS.PROVIDERS).map(([k, v]) => h('button' + (prov === k ? '.on' : ''), { onclick: () => { prov = k; draw(); } }, v.label)));
        const P = TTS.PROVIDERS[prov]; f.base.placeholder = P.base || ''; f.model.placeholder = P.model || ''; f.voice.placeholder = P.voiceHint || '';
        body.replaceChildren(...(P.needKey ? [card(field('API Key', f.key), field('接口地址', f.base), field('模型', f.model), prov === 'minimax' ? field('Group ID', f.group) : null, field('默认音色', f.voice))] : []));
      };
      const save = async () => TTS.setCfg({ provider: prov, apiKey: f.key.value.trim(), baseUrl: f.base.value.trim(), model: f.model.value.trim(), groupId: f.group.value.trim(), defaultVoice: f.voice.value.trim() });
      const test = h('input.in', { value: '早点睡，别熬了，我在呢。' });
      box.append(h('div.section-t', { style: { marginTop: '4px' } }, 'Provider'), seg, body,
        h('div.section-t', {}, 'Try'), card(test, h('div.btns', {}, h('button.btn', { onclick: async () => { await save(); TTS.unlock(); TTS.speak(test.value, {}); } }, '试听'), h('button.btn.dark', { onclick: async () => { await save(); toast('存好了'); pop(); } }, '保存'))));
      draw();
    })();
  },
};

/* ================= SETTINGS HOME (tab) ================= */
export const SettingsHome = {
  id: 'settings', title: '设置', sub: 'settings',
  render(el, p, { entry }) {
    const box = h('div.wrap'); el.append(box);
    let usageEl = null;
    const draw = async () => {
      const api = await (await import('../api.js')).profileFor('chat');
      if (!usageEl) usageEl = (await import('./apiface.js')).UsageCard(); else usageEl.reload();
      const bi = await kvGet('bilingual', { on: false, lang: '英语' });
      const ax = await kvGet('anxious', { on: false, wait: 5, count: 3 });
      const tts = await TTS.getCfg();
      const langSeg = h('div.seg', { style: { marginTop: '10px' } }, ...['英语', '韩语', '日语', '法语'].map(l => { const b = h('button' + (bi.lang === l ? '.on' : ''), { onclick: async () => { bi.lang = l; await kvSet('bilingual', bi); langSeg.querySelectorAll('button').forEach(x => x.classList.remove('on')); b.classList.add('on'); } }, l); return b; }));
      const num = (k, label, unit) => { const i = h('input.in', { type: 'number', value: ax[k], min: 1, style: { width: '72px', textAlign: 'center', padding: '8px' } }); i.onchange = async () => { ax[k] = Math.max(1, +i.value || 1); await kvSet('anxious', ax); }; return h('div.kv', {}, h('span', {}, label), h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } }, i, h('span', {}, unit))); };
      box.replaceChildren(
        usageEl,
        h('div.section-t', {}, 'Connection'),
        listCard(row('link', 'API 配置', api ? `${api.name} · ${api.model || '未选模型'}` : '未连接', () => push(ApiPage))),
        h('div.section-t', {}, 'Prompt'),
        listCard(row('doc', '预设', '', () => push(PresetEditor)), row('regex', '正则美化', '', () => push(RegexList))),
        h('div.section-t', {}, 'Voice'),
        listCard(row('wave', '语音', TTS.PROVIDERS[tts.provider]?.label || '手机自带', () => push(VoicePage))),
        );
    };
    entry.reload = draw; draw().catch(e => { console.error('settings draw', e); toast('设置页出错：' + e.message); });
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
        h('section.group-card.glass', {}, ...rows));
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
// 世界书 · 票根 (after lover's ticket worldbook, in eve glass + mono): a book card with counts, filters, one ticket per entry
// world books: kv wbBooks [{id,name,charIds,on}]; entries carry bookId (none = 'default')
async function wbBooks() { let b = (await kvGet('wbBooks', null)) || []; if (!b.some(x => x.id === 'default')) { b = [{ id: 'default', name: '默认', charIds: [], on: true, createdAt: 0 }, ...b]; await kvSet('wbBooks', b); } return b; }
export const WorldbookList = {
  id: 'wb', title: '世界书', sub: 'world info',
  render(el, p, { head, entry }) {
    let bookId = 'default';
    addBtn(head, () => push(WorldbookEdit, { bookId }));
    const box = h('div.wrap.wbt'); el.append(box);
    let filter = 'all', who = ''; const open = new Set();
    const draw = async () => {
      const chars = await all('characters'); const nameOf = id => { const c = chars.find(x => x.id === id); return c ? (c.remark || c.name) : '?'; };
      const books = await wbBooks(); if (!books.some(b => b.id === bookId)) bookId = books[0].id;
      const bk = books.find(b => b.id === bookId); const allE = await all('worldbook'); const inBook = e => (e.bookId || 'default') === bookId;
      // the shelf: every book as a spine you tap to open; + starts a new one
      const shelf = h('div.wbt-shelf', {}, ...books.map((b, i) => { const n = allE.filter(e => (e.bookId || 'default') === b.id).length;
        return h('button.wbt-vol' + (b.id === bookId ? '.on' : '') + (b.on === false ? '.off' : ''), { style: { '--i': i }, onclick: () => { if (b.id === bookId) return editBook(b); bookId = b.id; open.clear(); draw(); } },
          h('small', {}, 'VOL.' + String(i + 1).padStart(2, '0')), h('b', {}, b.name || '未命名'), h('em', {}, b.charIds?.length ? '→ ' + b.charIds.map(nameOf).join(' · ') : 'ALL'), h('i', {}, n)); }),
        h('button.wbt-vol.add', { onclick: async () => { const b = { id: uid('b_'), name: '新世界书', charIds: [], on: true, createdAt: Date.now() }; books.push(b); await kvSet('wbBooks', books); bookId = b.id; editBook(b); } }, h('b', {}, '+')));
      const editBook = b => { const nm = input(b.name || '', '书名'); const pick = new Set(b.charIds || []); const row = h('div.wb-who', {});
        const dr = () => row.replaceChildren(h('button' + (!pick.size ? '.on' : ''), { type: 'button', onclick: () => { pick.clear(); dr(); } }, '所有人'), ...chars.map(c => h('button' + (pick.has(c.id) ? '.on' : ''), { type: 'button', onclick: () => { pick.has(c.id) ? pick.delete(c.id) : pick.add(c.id); dr(); } }, c.remark || c.name))); dr();
        let on = b.on !== false;
        const sh = sheet('世界书', h('div', {}, field('书名', nm), h('span.fl', { style: { marginTop: '12px' } }, '给谁用'), row, h('div.kv', { style: { marginTop: '14px' } }, h('span', {}, '启用'), toggle(on, v => on = v))), { actions: [
          b.id !== 'default' ? h('button.btn.danger', { onclick: async () => { if (!await confirmBox('删掉这本和里面的条目？', '删除', true)) return; for (const e of allE.filter(e => e.bookId === b.id)) await del('worldbook', e.id); await kvSet('wbBooks', books.filter(x => x.id !== b.id)); bookId = 'default'; sh.close(); draw(); } }, '删除') : h('button.btn.ghost', { onclick: () => sh.close() }, '取消'),
          h('button.btn.dark', { onclick: async () => { Object.assign(b, { name: nm.value.trim() || '未命名', charIds: [...pick], on }); await kvSet('wbBooks', books); sh.close(); draw(); } }, '保存')] }); };
      const list = allE.filter(inBook).sort((a, b) => ((a.position === 'after') - (b.position === 'after')) || (a.createdAt || 0) - (b.createdAt || 0));
      const nConst = list.filter(w => w.constant).length, nOn = list.filter(w => w.on !== false).length;
      const stat = (k, v, dark) => h('div.wbt-stat' + (dark ? '.dark' : ''), {}, h('small', {}, k), h('b', {}, v));
      const book = h('section.wbt-book.glass', {},
        h('div.wbt-bh', {}, h('div', {}, h('b.wbt-name', {}, bk.name || 'WORLD BOOK'), h('small', {}, (bk.charIds?.length ? '→ ' + bk.charIds.map(nameOf).join(' · ') : 'FOR EVERYONE') + ' · STARBOUND')), h('button.wbt-live', { onclick: () => editBook(bk) }, bk.on === false ? 'OFF' : nOn ? 'LIVE' : 'IDLE')),
        h('div.wbt-stats', {}, stat('ENTRIES', list.length, true), stat('CONSTANT', nConst), stat('KEYWORD', list.length - nConst)),
        h('div.wbt-io', {},
          h('button', { onclick: async () => { const n = await wbImport(bookId); if (n) { toast(`导入了 ${n} 条`); await draw(); wbAutoKeys(draw); } } }, 'IMPORT'),
          h('button', { onclick: () => wbAutoKeys(draw, true) }, 'AI KEYS'),
          h('button', { onclick: async () => download((bk.name || 'worldbook') + '.json', list) }, 'EXPORT')));
      const F = [['all', '全部'], ['const', '常驻'], ['key', '关键词'], ['before', '角色前'], ['after', '角色后']];
      const filters = h('div.wbt-filters', {}, ...F.map(([k, n]) => h('button' + (filter === k ? '.on' : ''), { onclick: () => { filter = k; draw(); } }, n)));
      const whoRow = chars.length ? h('div.wbt-filters.wbt-who', {}, h('button' + (!who ? '.on' : ''), { onclick: () => { who = ''; draw(); } }, '所有人'), ...chars.map(c => h('button' + (who === c.id ? '.on' : ''), { onclick: () => { who = c.id; draw(); } }, '→ ' + (c.remark || c.name)))) : null;
      const shown = list.filter(w => !who || !w.charIds?.length || w.charIds.includes(who)).filter(w => filter === 'all' || (filter === 'const' ? w.constant : filter === 'key' ? !w.constant : filter === 'after' ? w.position === 'after' : w.position !== 'after'));
      const tickets = shown.map((w, i) => {
        const kws = w.keys || []; const isOpen = open.has(w.id);
        const t = h('article.wbt-t.glass' + (isOpen ? '.open' : '') + (w.on === false ? '.off' : ''));
        const fold = () => { open.has(w.id) ? open.delete(w.id) : open.add(w.id); t.classList.toggle('open'); };
        t.append(
          h('div.wbt-top', { onclick: fold },
            h('span.wbt-lamp' + (w.constant ? '.const' : ''), {}, h('i'), w.constant ? '常驻' : '关键词'),
            h('span.wbt-no', {}, 'NO.' + String(i + 1).padStart(3, '0')),
            h('span.wbt-to', {}, w.charIds?.length ? '→ ' + w.charIds.map(nameOf).join(' · ') : 'ALL'),
            h('span.wbt-meta', {}, h('b', {}, w.position === 'after' ? 'AFTER' : w.position === 'depth' ? 'IN·D' + (w.depth || 2) : 'BEFORE')),
            h('span.wbt-chev', {}, icon('down', 14))),
          h('div.wbt-sum', { onclick: fold }, h('b', {}, w.title || '未命名'), h('small', {}, w.constant ? 'ALWAYS' : (kws.length ? kws.length + ' KEYS' : '—'))),
          h('div.wbt-body', {}, h('div', {},
            kws.length ? h('div.wbt-kws', {}, ...kws.map(k => h('span', {}, k))) : null,
            w.content ? h('p.wbt-text', {}, w.content) : null,
            h('div.wbt-foot', {},
              h('div.wbt-code', {}, ...Array.from({ length: 18 }, (_, j) => h('i', { style: { width: ((w.id.charCodeAt(j % w.id.length) + j) % 3 + 1) + 'px' } }))),
              toggle(w.on !== false, async v => { w.on = v; await put('worldbook', w); t.classList.toggle('off', !v); }),
              h('button.wbt-edit', { 'aria-label': '编辑', onclick: () => push(WorldbookEdit, { id: w.id }) }, icon('edit', 16))))));
        t.style.setProperty('--i', i);
        return t;
      });
      box.replaceChildren(shelf, book, filters, whoRow || '', ...(tickets.length ? tickets : [h('div.empty', {}, h('b', {}, list.length ? '这里没有条目' : '世界书是空的'))]));
    };
    entry.reload = draw; draw();
  },
  onResume(b, p, e) { e.reload && e.reload(); },
};
export const WorldbookEdit = {
  id: 'wb-edit', title: '世界书条目', sub: 'entry',
  render(el, { id, bookId }) {
    const box = h('div.wrap'); el.append(box);
    (async () => {
      const w = (id && await get('worldbook', id)) || { id: uid('w_'), bookId: bookId || 'default', createdAt: Date.now(), title: '', content: '', keys: [], constant: false, position: 'before', depth: 2, on: true };
      const t = input(w.title, '条目名'), c = area(w.content, '内容', 8), k = input((w.keys || []).join('，'), '用逗号分隔，比如 学校，社团');
      const d = input(String(w.depth || 2), '2', 'number');
      let constant = !!w.constant, pos = w.position || 'before';
      const chars = await all('characters'); const pick = new Set(w.charIds || []);
      const whoRow = h('div.wb-who', {}); const drawWho = () => whoRow.replaceChildren(
        h('button' + (!pick.size ? '.on' : ''), { type: 'button', onclick: () => { pick.clear(); drawWho(); } }, '所有人'),
        ...chars.map(c => h('button' + (pick.has(c.id) ? '.on' : ''), { type: 'button', onclick: () => { pick.has(c.id) ? pick.delete(c.id) : pick.add(c.id); drawWho(); } }, c.remark || c.name))); drawWho();
      const posRow = h('div.seg', {}, ...[['before', '角色前'], ['after', '角色后'], ['depth', '插入对话']].map(([v, n]) => { const b = h('button' + (pos === v ? '.on' : ''), { onclick: () => { pos = v; posRow.querySelectorAll('button').forEach(x => x.classList.remove('on')); b.classList.add('on'); } }, n); return b; }));
      box.append(card(field('名称', t), field('内容', c)), chars.length ? card(h('span.fl', {}, '给谁用'), whoRow) : '',
        card(h('div.kv', {}, h('span', {}, '常驻（每次都带上）'), toggle(constant, v => { constant = v; })), field('触发关键词', h('div.wb-kai', {}, k, h('button.btn.sm', { type: 'button', onclick: async e => { const b = e.currentTarget; b.disabled = true; b.textContent = '识别中'; try { const { complete, profileFor } = await import('../api.js'); const p = await profileFor('chat'); if (!p) { toast('先在设置里配好 API'); return; } const out = String(await complete(p, [{ role: 'system', content: '给这条世界书条目提取 2 到 6 个触发关键词（人名、地名、专有名词或聊天里最可能出现的词），只输出用中文逗号分隔的关键词，不要解释。' }, { role: 'user', content: `《${t.value}》\n${c.value.slice(0, 1500)}` }], { stream: false, feature: '世界书关键词' })); k.value = out.replace(/[\n。.]/g, '，').split(/[,，、]+/).map(x => x.trim()).filter(Boolean).slice(0, 8).join('，'); } catch (er) { toast('识别失败'); } finally { b.disabled = false; b.textContent = 'AI'; } } }, 'AI')), '常驻关闭时，最近的对话里出现任一关键词才会生效。'),
          h('span.fl', { style: { marginTop: '16px' } }, '放在哪里'), posRow, field('插入深度', d, '选「插入对话」时，放在倒数第几条消息之前。')),
        h('div.btns', {},
          id ? h('button.btn.danger', { onclick: async () => { await del('worldbook', id); pop(); } }, '删除') : null,
          h('button.btn.dark', { onclick: async () => { Object.assign(w, { title: t.value.trim(), content: c.value, keys: k.value.split(/[,，、\s]+/).filter(Boolean), constant, charIds: [...pick], position: pos, depth: +d.value || 2 }); await put('worldbook', w); toast('已保存'); pop(); } }, '保存')));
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
// 美化 (after lover's beautify app, in eve glass): live preview, glass style, icons, wallpapers + lock screen, splash, sounds
const LOOKS = {
  mist: { name: '雾面', glass: { refract: 18, tint: 30, blur: 40, edge: 22, shine: 10, wobble: 10 }, lg: ['rgba(48,54,62,.16)', 'blur(14px) saturate(120%)'] },
  clear: { name: '清透', glass: { ...GLASS_DEF }, lg: ['rgba(48,54,62,.10)', 'blur(6px) saturate(120%)'] },
  deep: { name: '深玻璃', glass: { refract: 34, tint: 0, blur: 10, edge: 34, shine: 20, wobble: 18 }, lg: ['rgba(14,16,20,.34)', 'blur(10px) saturate(140%)'] },
};
export function applyStyles(B = {}) {
  const d = document.documentElement; d.dataset.wg = B.wg || 'glass'; d.dataset.tg = B.tg || 'glass'; d.dataset.btn = B.btn || 'black';
  const c = B.tint || '#3a3a3e'; d.style.setProperty('--tint', c);
  const n = parseInt(c.slice(1), 16), L = (0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255;
  d.style.setProperty('--tint-ink', L > .6 ? '#141416' : '#fff'); d.dataset.tintLight = L > .6 ? '1' : '0';
}
export function applyLook(k) { const L = LOOKS[k]; if (!L) return; document.documentElement.style.setProperty('--lg-fill', L.lg[0]); document.documentElement.style.setProperty('--lg-filter', L.lg[1]); }
export function applyIconSize(v) { document.documentElement.style.setProperty('--app-ic', (v || 60) + 'px'); }
export const GlassTuner = {
  id: 'beautify', title: '美化', sub: 'beautify',
  render(el) {
    const box = h('div.wrap.bt'); el.append(box);
    const S = import('../sound.js');
    const segOf = (opts, cur, fn) => { const seg = h('div.seg'); const draw = v => seg.replaceChildren(...opts.map(([k, n]) => h('button' + (v === k ? '.on' : ''), { onclick: () => { draw(k); fn(k); } }, n))); draw(cur); return seg; };
    const kv = (label, right) => h('div.kv', {}, h('span', {}, label), right);
    const sec = (t, ...k) => [h('div.section-t', {}, t), card(...k)];
    (async () => {
      const ui = (await kvGet('beauty')) || {}; const save = patch => { Object.assign(ui, patch); kvSet('beauty', ui); };
      // preview
      const pv = h('div.bt-pv'); const pvScreen = h('div.bt-scr');
      const paintPv = async () => {
        const wp = await kvGet(ui.pvLock ? 'lockWallpaper' : 'wallpaper'); const u = wp ? await blobUrl(wp) : '';
        pvScreen.style.backgroundImage = u ? `url(${u})` : ''; pvScreen.classList.toggle('lock', !!ui.pvLock);
        const now = new Date();
        pvScreen.replaceChildren(...(ui.pvLock
          ? [h('div.bt-lk', {}, h('small', {}, `${now.getMonth() + 1}月${now.getDate()}日 周${'日一二三四五六'[now.getDay()]}`), h('b', {}, now.toTimeString().slice(0, 5)), h('span', {}, ui.lockLine || ''))]
          : [h('div.bt-w.glass'), h('div.bt-icons', {}, ...['user', 'spark', 'diary', 'orbit', 'chat', 'heart', 'image', 'grid'].map(n => h('i.glass', { style: { width: (ui.icon || 60) * .42 + 'px', height: (ui.icon || 60) * .42 + 'px' } }, icon(n, Math.round((ui.icon || 60) * .2)))))]));
      };
      pv.append(pvScreen);
      box.append(pv, h('div.bt-pvseg', {}, segOf([['home', '桌面'], ['lock', '锁屏']], ui.pvLock ? 'lock' : 'home', k => { ui.pvLock = k === 'lock'; paintPv(); })));
      paintPv();

      // glass
      const LABEL = { refract: '折射', tint: '染白', blur: '模糊', edge: '边宽', shine: '高光', wobble: '波动' };
      const P = glassParams();
      const sl = Object.keys(GLASS_DEF).map(k => { const o = h('output', {}, P[k]); const r = h('input', { type: 'range', min: 0, max: 100, value: P[k] });
        r.oninput = () => { P[k] = +r.value; o.textContent = r.value; setParams(P); kvSet('glass', P); }; const d = h('div.sl', {}, h('span', {}, LABEL[k]), r, o); d._set = v => { r.value = v; o.textContent = v; }; d._k = k; return d; });
      const fine = h('div.bt-fine', {}, ...sl);
      box.append(...sec('Glass',
        segOf(Object.entries(LOOKS).map(([k, L]) => [k, L.name]), ui.look || 'clear', k => { save({ look: k }); applyLook(k); Object.assign(P, LOOKS[k].glass); setParams(P); kvSet('glass', P); sl.forEach(d => d._set(P[d._k])); paintPv(); }),
        h('button.bt-more', { onclick: e => { fine.classList.toggle('open'); e.currentTarget.classList.toggle('open'); } }, '细调', icon('down', 14)), fine));

      // icons
      const sz = h('input', { type: 'range', min: 48, max: 76, value: ui.icon || 60 }); const szo = h('output', {}, ui.icon || 60);
      sz.oninput = () => { szo.textContent = sz.value; applyIconSize(+sz.value); ui.icon = +sz.value; paintPv(); }; sz.onchange = () => save({ icon: +sz.value });
      box.append(...sec('Icons', h('div.sl', {}, h('span', {}, '大小'), sz, szo),
        kv('风格', segOf([['line', '线条'], ['glass', '玻璃']], ui.iconStyle || 'line', k => { save({ iconStyle: k }); localStorage.setItem('eveIconStyle', k); toast('重新打开后生效'); }))),
        h('div.bt-icons', {}, ...await (async () => { const { APPS } = await import('./persona.js'); const map = (await kvGet('appIcons', {})) || {};
          const DOCK = { 'dock:persona': { name: '人设', icon: 'user' }, 'dock:world': { name: '世界', icon: 'book' }, 'dock:masks': { name: '面具', icon: 'mask' }, 'dock:settings': { name: '设置', icon: 'gear' } };
          return Promise.all([...Object.entries(APPS), ...Object.entries(DOCK)].map(async ([k, m]) => { const cell = h('div.bt-ic');
            const paintC = async () => { const id = map[k]; const u = id ? await blobUrl(id) : '';
              cell.replaceChildren(h('button.bt-ic-b' + (u ? '.custom' : '.glass'), { 'aria-label': m.name, style: u ? { backgroundImage: `url(${u})` } : {}, onclick: async () => {
                const f = await pickImage(); if (!f) return; try { const b = await shrinkImage(f, 256); map[k] = await saveBlob(b); await kvSet('appIcons', map); paintC(); window.__evePaintDock?.(); toast('换好了'); } catch (e) { toast('换图标失败'); } } }, u ? '' : icon(m.icon, 24)),
                h('small', {}, m.name), u ? h('button.bt-ic-x', { 'aria-label': '还原', onclick: async () => { delete map[k]; await kvSet('appIcons', map); paintC(); window.__evePaintDock?.(); } }, icon('close', 10)) : null); };
            await paintC(); return cell; })); })()));

      // widgets / switches / buttons
      const tint = h('input.bt-tint', { type: 'color', value: ui.tint || '#3a3a3e' });
      tint.oninput = () => { save({ tint: tint.value }); applyStyles(ui); };
      const re = () => { applyStyles(ui); paintPv(); window.__eveGo && document.dispatchEvent(new CustomEvent('eve-style')); };
      box.append(...sec('Widgets',
        kv('小组件', segOf([['glass', '玻璃'], ['clear', '透明'], ['white', '白色'], ['tint', '有色']], ui.wg || 'glass', k => { save({ wg: k }); re(); })),
        kv('开关', segOf([['glass', '玻璃'], ['clear', '透明'], ['white', '白色'], ['tint', '有色']], ui.tg || 'glass', k => { save({ tg: k }); re(); })),
        kv('按钮', segOf([['black', '全黑'], ['frost', '磨砂']], ui.btn || 'black', k => { save({ btn: k }); re(); })),
        kv('颜色', tint), kv('预览', toggle(true))));

      // wallpapers + lock
      const wpBtns = (key, apply) => h('div', { style: { display: 'flex', gap: '8px' } },
        h('button.btn.sm', { onclick: async () => { const f = await pickImage(); if (!f) return; try { const b = await shrinkImage(f, 1600); const id = await saveBlob(b); await kvSet(key, id); if (apply) await setWallpaper(await blobUrl(id)); paintPv(); toast('已更换'); } catch (e) { toast('换壁纸失败：' + (e.message || e)); } } }, '更换'),
        h('button.btn.sm', { onclick: async () => { await kvSet(key, null); if (apply) await setWallpaper(null); paintPv(); } }, '默认'));
      const line = input(ui.lockLine || '', '锁屏上的一句话'); line.onchange = () => { save({ lockLine: line.value.trim() }); paintPv(); };
      const pin = input(ui.pin || '', '四位数字，留空不设', 'tel'); pin.maxLength = 4; pin.inputMode = 'numeric';
      pin.onchange = () => { const v = pin.value.replace(/\D/g, '').slice(0, 4); if (v && v.length !== 4) { toast('密码要 4 位'); return; } save({ pin: v }); toast(v ? '锁屏密码已设置' : '已取消锁屏密码'); };
      box.append(...sec('Wallpaper', kv('桌面壁纸', wpBtns('wallpaper', true)), kv('锁屏壁纸', wpBtns('lockWallpaper', false)),
        kv('打开时显示锁屏', toggle(!!ui.lock, v => { save({ lock: v }); })), field('锁屏一句话', line), field('锁屏密码', pin)));

      // splash
      const nm = input(await kvGet('splashName', ''), 'Starbound'); nm.onchange = () => kvSet('splashName', nm.value.trim());
      box.append(...sec('Splash', kv('开屏', segOf([['light', '白色'], ['dark', '黑色']], localStorage.getItem('eveSplash') || 'light', k => { localStorage.setItem('eveSplash', k); toast('下次打开生效'); })), field('开屏文字', nm)));

      // sounds
      const snd = await S; const sc = await snd.loadSound();
      const vol = h('input', { type: 'range', min: 0, max: 100, value: sc.vol ?? 70 }); const volo = h('output', {}, sc.vol ?? 70);
      vol.oninput = () => { volo.textContent = vol.value; }; vol.onchange = () => { snd.saveSound({ vol: +vol.value }); snd.playPick(snd.pickOf('receive')); };
      const rows = snd.KINDS.map(([k, n]) => { const r = h('button.row', { onclick: () => pickSound(k, n, r) }, h('div.t', {}, h('b', {}, n)), h('span.bt-v', {}, snd.pickName(k)), icon('chev', 16)); return r; });
      function pickSound(k, n, r) {
        const cur = snd.pickOf(k);
        const item = (p, label) => h('button.row' + (cur === p ? '.on' : ''), { onclick: async e => { const pk = { ...(snd.soundCfg().pick || {}), [k]: p }; await snd.saveSound({ pick: pk }); snd.playPick(p); r.querySelector('.bt-v').textContent = snd.pickName(k); e.currentTarget.closest('.bt-snd').querySelectorAll('.row.on').forEach(x => x.classList.remove('on')); e.currentTarget.classList.add('on'); } },
          h('div.t', {}, h('b', {}, label)), cur === p ? icon('check', 16) : null);
        const s = sheet(n, h('div.bt-snd', {},
          h('div.group-card', {}, item('off', '无')), ...[...new Set(snd.LIBRARY.map(x => x[2]))].flatMap(g => [h('div.section-t', {}, g), h('div.group-card', {}, ...snd.LIBRARY.filter(x => x[2] === g).map(([id, nm2]) => item('b:' + id, nm2)))]),
          h('div.btns', {}, h('button.btn', { onclick: async () => { const f = await pickFile('audio/*'); if (!f) return; await snd.uploadSound(k, f); r.querySelector('.bt-v').textContent = '自定义'; snd.playPick(snd.pickOf(k)); s.close(); } }, '用自己的音频'))));
      }
      box.append(...sec('Sound', kv('提示音', toggle(!!sc.on, v => snd.saveSound({ on: v }))), h('div.sl', {}, h('span', {}, '音量'), vol, volo), h('div.group-card.bt-rows', {}, ...rows)));
    })();
  },
};

/* ================= BACKUP ================= */
export const BackupView = {
  id: 'backup', title: '备份与存储', sub: 'backup',
  render(el) {
    const box = h('div.wrap'); el.append(box);
    (async () => {
      const S = await import('../storage.js');
      const chars = await all('characters');
      const seg = (opts, cur, on) => { const w = h('div.cs-seg'); const draw = v => { w.replaceChildren(...opts.map(([k, t]) => h('button' + (k === v ? '.on' : ''), { onclick: () => { draw(k); on(k); } }, t))); }; draw(cur); return w; };
      const chips = (items, sel) => h('div.memcats.bk-chips', {}, ...items.map(([k, t]) => { const b = h('button.mc' + (sel.has(k) ? '.on' : ''), { onclick: () => { sel.has(k) ? sel.delete(k) : sel.add(k); b.classList.toggle('on', sel.has(k)); } }, t); return b; }));
      const kv = (label, right) => h('div.kv', {}, h('span', {}, label), right);
      const head = t => h('h3.bk-h', {}, t);
      const busy = async (btn, fn) => { if (btn.disabled) return; btn.disabled = true; const t = btn.textContent; btn.textContent = '…'; try { await fn(); } catch (e) { toast(e.message || '出错了'); } btn.disabled = false; btn.textContent = t; };
      let cfg = await S.storeCfg();

      // 存储
      const use = h('p.bk-use'), bars = h('div.bk-rows');
      const drawUse = async () => {
        const u = await usage(); use.textContent = u ? `已用 ${S.fmtBytes(u.usage)} · 可用约 ${(u.quota / 1073741824).toFixed(1)} GB` : '';
        const z = await S.sizes(); const mx = Math.max(1, ...z.map(x => x.bytes));
        bars.replaceChildren(...z.map(x => h('div.bk-row', {}, h('span', {}, x.name), h('i', {}, h('b', { style: { width: Math.max(2, x.bytes / mx * 100) + '%' } })), h('em', {}, S.fmtBytes(x.bytes)))));
      };
      drawUse();

      // 导出
      const gSel = new Set(S.GROUPS.map(g => g.id)), cSel = new Set();
      let withKeys = false;
      const exp = h('button.btn.dark', { onclick: e => busy(e.currentTarget, async () => {
        if (!gSel.size) return toast('至少选一项');
        const d = await S.exportSel({ groups: [...gSel], charIds: cSel.size ? [...cSel] : null, includeKeys: withKeys });
        const who = cSel.size === 1 ? '-' + (chars.find(c => cSel.has(c.id))?.name || '') : '';
        download(`starbound-backup${who}-${new Date().toISOString().slice(0, 10)}.json`, d); }) }, '导出所选');

      // 导入
      let mode = 'merge';
      const imp = h('button.btn', { onclick: e => busy(e.currentTarget, async () => {
        const j = await pickJson(); if (!j) return;
        if (mode === 'overwrite' && !(await confirmBox('覆盖会先清空备份里包含的那几类数据，确定吗？', '覆盖导入', true))) return;
        const n = await S.importSel(j, mode); toast(`导入了 ${n} 条，正在重启`); setTimeout(() => location.reload(), 900); }) }, '选择备份文件');

      // 快照
      const snapList = h('div.bk-snaps');
      const drawSnaps = async () => { const L = await S.listSnaps();
        snapList.replaceChildren(...L.map(x => h('div.bk-snap', {}, h('div', {}, h('b', {}, new Date(x.at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })), h('span', {}, x.label + ' · ' + S.fmtBytes(x.bytes))),
          h('button.mc', { onclick: async () => { if (!(await confirmBox('用这份快照替换现在的文字数据？图片不受影响。', '恢复', true))) return; try { await S.restoreSnap(x.key); toast('已恢复，正在重启'); setTimeout(() => location.reload(), 900); } catch (e) { toast(e.message); } } }, '恢复'),
          h('button.mc', { onclick: async () => { await S.dropSnap(x.key); drawSnaps(); drawUse(); } }, '删除')))); };
      drawSnaps();
      const snapNow = h('button.btn', { onclick: e => busy(e.currentTarget, async () => { await S.snapshot('手动'); await drawSnaps(); drawUse(); toast('已存一份'); }) }, '现在存一份');

      // 清理
      const unusedTxt = h('span.bk-sub', {}, '…');
      const drawUnused = async () => { const u = await S.unusedBlobs(); unusedTxt.textContent = u.length ? `${u.length} 张 · ${S.fmtBytes(u.reduce((a, r) => a + r.bytes, 0))}` : '没有'; };
      drawUnused();
      const cleanBtn = h('button.btn', { onclick: e => busy(e.currentTarget, async () => { const r = await S.cleanBlobs(); await S.saveStoreCfg({ lastClean: Date.now() }); toast(r.n ? `清掉 ${r.n} 张，省出 ${S.fmtBytes(r.bytes)}` : '没有可清理的图片'); drawUnused(); drawUse(); }) }, '清理无用图片');
      const zipBtn = h('button.btn', { onclick: e => busy(e.currentTarget, async () => { const r = await S.compressImages(); toast(r.n ? `压缩了 ${r.n} 张，省出 ${S.fmtBytes(r.bytes)}` : '没有需要压缩的大图'); drawUse(); }) }, '压缩大图');
      const EV = [['off', '关'], ['1d', '每天'], ['7d', '每周'], ['30d', '每月']];

      box.append(
        head('Storage'), card(use, bars),
        head('Export'), card(
          chips(S.GROUPS.map(g => [g.id, g.name]), gSel),
          chars.length > 1 ? h('div.bk-lab', {}, '角色（不选 = 全部）') : null,
          chars.length > 1 ? chips(chars.map(c => [c.id, c.remark || c.name]), cSel) : null,
          kv('包含 API 密钥', toggle(false, v => { withKeys = v; })),
          h('div.btns', {}, exp)),
        head('Import'), card(kv('方式', seg([['merge', '合并'], ['overwrite', '覆盖']], mode, v => { mode = v; })), h('div.btns', {}, imp)),
        head('Snapshot'), card(
          kv('自动快照', seg(EV, cfg.snap, v => S.saveStoreCfg({ snap: v }))),
          kv('保留份数', seg([[3, '3'], [5, '5'], [10, '10']], cfg.keep, v => S.saveStoreCfg({ keep: v }))),
          snapList, h('div.btns', {}, snapNow)),
        head('Clean'), card(
          kv('无用图片', unusedTxt),
          kv('定时清理', seg(EV, cfg.clean, v => S.saveStoreCfg({ clean: v }))),
          h('div.btns', {}, cleanBtn, zipBtn)));
    })();
  },
};

/* ================= helpers ================= */
export function download(name, obj) {
  const b = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(b), download: name }); document.body.append(a); a.click(); setTimeout(() => a.remove(), 100);
}
// 世界书导入：json（ST/数组）、txt、md、docx 以外的纯文本；文本按「## 标题」「【标题】」或空行分段
async function wbImport(bookId = 'default') {
  const raw0 = await new Promise(res => { const ta = area('', '把设定、条目或 JSON 粘贴到这里', 10); let done = false; const fin = v => { if (done) return; done = true; s.close(); res(v); };
    const s = sheet('导入世界书', h('div', {}, ta), { actions: [
      h('button.btn.ghost', { onclick: async () => { const f = await pickFile('.json,.txt,.md,text/plain,application/json'); if (f) fin({ raw: await f.text(), name: f.name }); } }, '选文件'),
      h('button.btn.dark', { onclick: () => { if (ta.value.trim()) fin({ raw: ta.value, name: '粘贴' }); else toast('还没粘贴内容'); } }, '导入')] }); });
  if (!raw0) return 0; const f = { name: raw0.name };
  const raw = raw0.raw; let arr = [];
  try { const j = JSON.parse(raw); arr = (Array.isArray(j) ? j : j?.entries ? Object.values(j.entries) : j?.data?.entries || []).map(x => ({ title: x.title || x.comment || x.name || '条目', content: x.content || '', keys: x.keys || x.key || [], constant: !!x.constant, position: x.position === 1 || x.position === 'after' ? 'after' : 'before', on: x.on !== false && !x.disable })); }
  catch {
    const txt = raw.replace(/\r/g, '');
    const parts = /^(#{1,3}\s|【)/m.test(txt) ? txt.split(/\n(?=#{1,3}\s|【)/) : txt.split(/\n\s*\n/);
    arr = parts.map(p => p.trim()).filter(Boolean).map(p => { const lines = p.split('\n'); const t = lines[0].replace(/^#{1,3}\s*|[【】]/g, '').trim();
      const body = lines.length > 1 ? lines.slice(1).join('\n').trim() : p; return { title: t.slice(0, 30) || f.name.replace(/\.\w+$/, ''), content: body, keys: [], constant: false, position: 'before', on: true }; });
  }
  let n = 0; for (const x of arr) { if (!x.content && !x.title) continue; await put('worldbook', { id: uid('w_'), createdAt: Date.now() + n, ...x, bookId }); n++; }
  return n;
}
// AI 识别关键词：给没有关键词的非常驻条目补上
async function wbAutoKeys(redraw, manual) {
  const { complete, profileFor } = await import('../api.js');
  const p = await profileFor('chat'); if (!p) { if (manual) toast('先在设置里配好 API'); return; }
  const todo = (await all('worldbook')).filter(w => !w.constant && !(w.keys || []).length && w.content);
  if (!todo.length) { if (manual) toast('条目都有关键词了'); return; }
  toast(`正在识别 ${todo.length} 条的关键词`);
  for (let i = 0; i < todo.length; i += 8) {
    const batch = todo.slice(i, i + 8);
    const prompt = [{ role: 'system', content: '你给角色扮演用的世界书条目提取触发关键词。每条给 2 到 6 个关键词：人名、地名、组织、物品、专有名词或最可能在聊天里出现的词，短，不要整句。只输出 JSON 对象，键是条目编号，值是关键词数组。' },
      { role: 'user', content: batch.map((w, k) => `#${k}《${w.title}》\n${String(w.content).slice(0, 900)}`).join('\n\n') }];
    try {
      const out = await complete(p, prompt, { stream: false, feature: '世界书关键词' }); const t = String(out);
      const j = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1));
      for (const [k, v] of Object.entries(j)) { const w = batch[+String(k).replace(/\D/g, '')]; if (w && Array.isArray(v) && v.length) { w.keys = v.map(String).map(x => x.trim()).filter(Boolean).slice(0, 8); await put('worldbook', w); } }
    } catch (e) { toast('识别失败：' + (e.message || '')); break; }
  }
  toast('关键词识别好了'); redraw && redraw();
}
export function pickJson() {
  return pickFile('.json,application/json').then(async f => { if (!f) return null; try { return JSON.parse(await f.text()); } catch { toast('文件不是有效的 JSON'); return null; } });
}
