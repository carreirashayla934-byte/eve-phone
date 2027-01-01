import { h, icon, push, pop, toast, field, input, area, confirmBox, pickImage, shrinkImage } from '../ui.js';
import { chars, char, saveChar, removeChar, setActive, activeChar, avatarEl } from '../store.js';
import { saveBlob } from '../db.js';
import { complete, profileFor } from '../api.js';

export const CharList = {
  id: 'chars', title: '角色', sub: 'characters',
  render(el, params, { head, entry }) {
    head.querySelector('.vh-r').append(h('button.glass', { 'aria-label': '新建', onclick: () => push(CharEdit, {}) }, icon('plus')));
    const box = h('div.wrap'); el.append(box);
    const draw = async () => {
      const list = await chars(); const act = await activeChar();
      if (!list.length) {
        box.replaceChildren(h('div.empty', {}, h('b', {}, '还没有人住进来')));
        return;
      }
      const card = h('section.group-card.glass');
      for (const c of list) {
        const av = await avatarEl(c);
        card.append(h('button.row', { onclick: async () => { await setActive(c.id); const Chat = (await import('./chat.js')).default; push(Chat, { charId: c.id }); } },
          av, h('div.t', {}, h('b', {}, c.name, act?.id === c.id ? h('span.badge', { style: { marginLeft: '8px' } }, '当前') : null), h('span', {}, c.persona ? c.persona.slice(0, 30) : '还没写设定')),
          h('button', { style: { width: '36px', height: '36px' }, onclick: e => { e.stopPropagation(); push(CharEdit, { id: c.id }); } }, icon('edit', 18))));
      }
      box.replaceChildren(card);
    };
    entry.reload = draw; draw();
    if (params.create) setTimeout(() => push(CharEdit, {}), 300);
  },
  onResume(b, p, entry) { entry.reload && entry.reload(); },
};

// 人设档案 (after lover persona editor: 6 sections + AI 提取, laid out as an eve dossier — photo card, No., big serif name)
export const FIELD_GROUPS = [
  { id: 'basic', title: '一、基础档案', en: 'Basic Profile', fields: [
    { k: 'summary', label: '一句话概述', en: 'Summary' },
    { k: 'legacy', label: '原设定', en: 'Original Text', area: true, rows: 6 },
    { k: 'aliases', label: '别名与昵称', en: 'Aliases & Nicknames', area: true },
    { k: 'preferNick', label: '希望我怎么称呼你', en: 'Preferred Nicknames for User', area: true },
    { k: 'age', label: '年龄', en: 'Age' },
    { k: 'birthday', label: '生日与星座', en: 'Birthday & Zodiac' },
    { k: 'residence', label: '住所', en: 'Residence', area: true },
    { k: 'occupation', label: '职业', en: 'Occupation', area: true },
    { k: 'family', label: '家庭背景与成长', en: 'Family Background & Upbringing', area: true },
  ] },
  { id: 'look', title: '二、外貌与感官', en: 'Appearance & Sensory Profile', fields: [
    { k: 'physique', label: '体型', en: 'Physique & Body Type', area: true },
    { k: 'facial', label: '面部特征', en: 'Facial Features', area: true },
    { k: 'marks', label: '显著标记', en: 'Distinguishing Marks', area: true },
    { k: 'scent', label: '气息 / 体味', en: 'Scent Profile', area: true },
    { k: 'wardrobe', label: '着装与配饰', en: 'Wardrobe & Accessories', area: true },
  ] },
  { id: 'habit', title: '三、日常习惯与饮食', en: 'Daily Habits & Dietary Preferences', fields: [
    { k: 'taste', label: '口味偏好', en: 'Taste & Flavor Preferences', area: true },
    { k: 'cuisines', label: '喜欢的菜系', en: 'Favorite Cuisines', area: true },
    { k: 'restrictions', label: '饮食禁忌与厌恶', en: 'Dietary Restrictions & Dislikes', area: true },
    { k: 'beverages', label: '饮品与习惯', en: 'Beverages & Habits', area: true },
  ] },
  { id: 'core', title: '四、性格与心理核心', en: 'Personality & Psychological Core', fields: [
    { k: 'contradictions', label: '矛盾点', en: 'Contradictions', area: true },
    { k: 'vulnerabilities', label: '脆弱点', en: 'Vulnerabilities', area: true },
    { k: 'fears', label: '恐惧', en: 'Fears', area: true },
    { k: 'backstory', label: '背景与兴趣', en: 'Backstory & Interests', area: true },
    { k: 'milestones', label: '动态与里程碑', en: 'Dynamic & Milestones', area: true },
    { k: 'relationships', label: '关键关系', en: 'Key Relationships', area: true },
    { k: 'mannerisms', label: '习惯动作', en: 'Mannerisms', area: true },
    { k: 'speech', label: '说话风格', en: 'Speech Style', area: true },
  ] },
  { id: 'ban', title: '五、严格禁止', en: 'Strict Forbidden List', fields: [
    { k: 'banGreasy', label: '油腻 / CEO 套路禁词', en: 'Banned Terms', area: true },
    { k: 'banRude', label: '粗鲁 / 不耐烦', en: 'Rude / Impatient', area: true },
    { k: 'banOneshot', label: '一次性 / 敷衍', en: 'One-Shot', area: true },
  ] },
  { id: 'intimate', title: '六、亲密与隐私', en: 'Intimate Dynamics', fields: [
    { k: 'intimateBody', label: '身体与私密特征', en: 'Physical & Intimate Profile', area: true },
    { k: 'intimateAttitude', label: '亲密态度与经验', en: 'Attitude & Experience', area: true },
    { k: 'intimateAtmosphere', label: '亲密氛围与核心', en: 'Atmosphere & Core', area: true },
  ] },
];
const ALL = FIELD_GROUPS.flatMap(g => g.fields);
const SPEECH_KEYS = ['speech', 'mannerisms', 'banGreasy', 'banRude', 'banOneshot'];
// the prompt still reads c.persona / c.personality: compose them from the fields
export function composePersona(fl) {
  const blk = (keys) => FIELD_GROUPS.map(g => { const it = g.fields.filter(x => keys(x.k) && fl[x.k]).map(x => x.k === 'legacy' ? fl[x.k] : `${x.label}：${fl[x.k]}`); return it.length ? `〔${g.title}〕\n${it.join('\n')}` : ''; }).filter(Boolean).join('\n\n');
  return { persona: blk(k => !SPEECH_KEYS.includes(k)), personality: blk(k => SPEECH_KEYS.includes(k)) };
}
const noOf = id => { let x = 0; for (const ch of String(id || 'eve')) x = (x * 31 + ch.charCodeAt(0)) % 1000000; return 'No.' + String(x).padStart(6, '0'); };

export const CharEdit = {
  id: 'char-edit', title: '人设', sub: 'dossier',
  render(el, { id }, { head }) {
    const box = h('div.wrap.dos'); el.append(box);
    (async () => {
      const c = id ? await char(id) : { name: '', mode: 'online' };
      const fl = { ...(c.fields || {}) };
      if (!c.fields && (c.persona || c.personality)) fl.legacy = [c.persona, c.personality].filter(Boolean).join('\n\n');
      const ctl = {};
      const grow = t => { t.style.height = 'auto'; t.style.height = Math.min(220, t.scrollHeight + 2) + 'px'; };
      const mk = fd => { const t = fd.area ? h('textarea.in.dos-in', { rows: fd.rows || 2, value: fl[fd.k] || '' }) : h('input.in.dos-in', { value: fl[fd.k] || '' }); if (fd.area) { t.addEventListener('input', () => grow(t)); requestAnimationFrame(() => grow(t)); } ctl[fd.k] = t; return t; };
      const name = h('input.in.dos-in', { value: c.name || '' }), en = h('input.in.dos-in', { value: c.enName || '' });
      const greeting = h('textarea.in.dos-in', { rows: 2, value: c.greeting || '' }), homeLine = h('input.in.dos-in', { value: (c.homeLine || '').replace(/\n/g, ' / ') });

      // dossier head: photo card · No. · big serif name
      const photo = h('button.dos-photo', { 'aria-label': '档案照片', onclick: async () => {
        const file = await pickImage(); if (!file) return;
        try { c.avatar = await saveBlob(await shrinkImage(file, 640)); photo.replaceChildren(await avatarEl(c, 'lg')); } catch (e) { toast(e.message || String(e)); }
      } }, await avatarEl(c, 'lg'));
      const bigName = h('b.dos-name', {}, c.name || '—'), bigEn = h('em.dos-en', {}, c.enName || '');
      name.addEventListener('input', () => { bigName.textContent = name.value.trim() || '—'; });
      en.addEventListener('input', () => { bigEn.textContent = en.value.trim(); });
      const prof = h('span', {}, (fl.summary || c.persona || '').slice(0, 90) || '—');
      const headCard = h('section.dos-head.glass', {},
        h('div.dos-top', {}, photo, h('div.dos-id', {}, h('small', {}, noOf(c.id)), bigName, bigEn)),
        h('i.dos-rule'),
        h('div.dos-row', {}, h('small', {}, 'PROFILE'), prof),
        h('div.dos-row', {}, h('small', {}, 'MODE'), h('span', {}, c.mode === 'offline' ? '线下 · 在你身边' : '线上 · 隔着屏幕')));

      // AI 提取 + 数据保存 (side by side)
      const src = h('textarea.in.dos-in', { rows: 4 });
      const aiBtn = h('button.btn.dark.sm', { onclick: async () => {
        const raw = src.value.trim(); if (!raw) { toast('先粘贴人设原文'); return; }
        const keys = ALL.filter(x => x.k !== 'legacy').map(x => `${x.k}(${x.label})`).concat(['cnName(中文名)', 'enName(英文名)']).join('、');
        const system = '你是人设档案整理助手。用户会粘贴一段从别处复制的角色人设原文。只从原文里提取信息并归类到指定字段，绝不改写、扩写、润色、推断或新增原文没有的内容——原文怎么写就怎么填；原文没提到的字段填空字符串。严格只输出一个 JSON 对象，不要解释、不要 markdown。JSON 只能包含这些键：' + keys + '。';
        aiBtn.disabled = true; aiBtn.textContent = '提取中…';
        try {
          const p = await profileFor('chat');
          // same call shape as lover (streamed like chat, so relays that ignore stream:false still work)
          const out0 = await complete(p, [{ role: 'system', content: system }, { role: 'user', content: '【人设原文】\n' + raw + '\n\n只输出 JSON。' }], { temperature: 0.2, max_tokens: 6000, feature: '人设提取' });
          const out = String(out0 || '').replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/```(?:json)?/gi, '');
          const a = out.indexOf('{'), b = out.lastIndexOf('}'); if (a < 0 || b <= a) throw new Error('AI 没有返回档案内容');
          let data; const js = out.slice(a, b + 1);
          try { data = JSON.parse(js); } catch { data = JSON.parse(js.replace(/,\s*([}\]])/g, '$1').replace(/"(?:[^"\\]|\\.)*"/g, m => m.replace(/\r?\n/g, '\\n'))); }
          const txt = v => v == null ? '' : Array.isArray(v) ? v.map(txt).filter(Boolean).join('\n') : typeof v === 'object' ? Object.entries(v).map(([k, x]) => k + '：' + txt(x)).join('\n') : String(v).trim();
          let n = 0;
          for (const fd of ALL) { const v = txt(data[fd.k] ?? data[fd.label]); if (v && ctl[fd.k]) { ctl[fd.k].value = v; grow(ctl[fd.k]); n++; } }
          data.cnName = txt(data.cnName ?? data['中文名']); data.enName = txt(data.enName ?? data['英文名']);
          if (data.cnName) { name.value = data.cnName; bigName.textContent = data.cnName; n++; } if (data.enName) { en.value = data.enName; bigEn.textContent = data.enName; n++; }
          if (ctl.summary.value) prof.textContent = ctl.summary.value.slice(0, 90);
          toast(n ? `已提取 ${n} 项，核对后保存` : '原文里没提取到内容');
        } catch (e) { toast('提取失败：' + (e.message || e)); }
        aiBtn.disabled = false; aiBtn.textContent = '✦ AI 提取';
      } }, '✦ AI 提取');
      const save = async (quiet) => {
        if (!name.value.trim()) { toast('先写名字'); return false; }
        const nf = {}; for (const fd of ALL) { const v = ctl[fd.k].value.trim(); if (v) nf[fd.k] = v; }
        // pasted text saves as-is into 原设定 without AI 提取 (user 2027-01-02 直接存)
        const raw = src.value.trim(); if (raw) { nf.legacy = nf.legacy && !nf.legacy.includes(raw) ? nf.legacy + '\n\n' + raw : raw; ctl.legacy.value = nf.legacy; src.value = ''; }
        const cp = composePersona(nf);
        Object.assign(c, { name: name.value.trim(), enName: en.value.trim(), fields: nf, persona: cp.persona, personality: cp.personality, greeting: greeting.value.trim(), homeLine: homeLine.value.trim().replace(/\s*\/\s*/g, '\n') });
        await saveChar(c); if (!id) await setActive(c.id);
        if (!quiet) toast('已保存'); return true;
      };
      const saveBtn = h('button.btn.sm', { onclick: async () => { if (await save()) { saveBtn.textContent = '已保存 ✓'; setTimeout(() => { saveBtn.textContent = '数据保存'; }, 1400); } } }, '数据保存');
      const aiCard = h('section.dos-card.glass.dos-ai', {}, h('div.dos-ct', {}, h('b', {}, 'AI 帮忙提取'), h('small', {}, 'EXTRACT')), src, h('div.dos-btns', {}, aiBtn, saveBtn));

      const fieldRow = (label, enL, ctlEl) => h('label.dos-f', {}, h('span.dos-fl', {}, h('b', {}, label), h('small', {}, enL)), ctlEl);
      const nameCard = h('section.dos-card.glass', {}, h('div.dos-ct', {}, h('b', {}, '名字'), h('small', {}, 'NAME')), fieldRow('中文名', 'Chinese Name', name), fieldRow('英文名', 'English Name', en));
      const groups = FIELD_GROUPS.map(g => h('section.dos-card.glass', {}, h('div.dos-ct', {}, h('b', {}, g.title), h('small', {}, g.en)),
        ...g.fields.filter(fd => fd.k !== 'legacy' || fl.legacy).map(fd => fieldRow(fd.label, fd.en, mk(fd)))));
      for (const fd of ALL) if (!ctl[fd.k]) mk(fd); // hidden legacy keeps its value
      const own = h('section.dos-card.glass', {}, h('div.dos-ct', {}, h('b', {}, '档案归属'), h('small', {}, 'FILING')),
        fieldRow('开场白', 'Greeting', greeting), fieldRow('主页句子', 'Home Line', homeLine));
      const del = id ? h('button.btn.danger.dos-del', { onclick: async () => { if (await confirmBox(`删除「${c.name}」以及和他的聊天、记忆、日记？这不能撤销。`, '删除', true)) { await removeChar(id); toast('已删除'); pop(); } } }, '删除档案') : null;
      head.querySelector('.vh-r').append(h('button.glass', { 'aria-label': '保存', onclick: async () => { if (await save()) pop(); } }, icon('check')));
      box.append(headCard, aiCard, nameCard, ...groups, own, del || '');
    })();
  },
};
