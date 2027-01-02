import { maskFor } from './store.js';
// Prompt assembly: one shared pipeline for every app (chat / moments / diary).
// A preset is an ordered list of entries. Marker entries are placeholders filled at build time.
import { all, get, kvGet, uid } from './db.js';
import { upcomingText, scheduleText } from './views/calendar.js';
import { recall, catOf } from './memory.js';

export const MARKERS = {
  user_persona: '你的面具',
  wb_before: '世界书（角色前）',
  char_desc: '角色描述',
  char_personality: '角色性格',
  wb_after: '世界书（角色后）',
  core_memory: '核心记忆',
  long_memory: '长期记忆（按话题召回）',
  summary: '对话回顾',
  event_stream: '短期记忆事件流',
  history: '最近对话',
};
export const SCENES = { chat: '聊天', offline: '线下', moments: '动态', diary: '日记' };

export function defaultPreset() {
  const m = (key) => ({ id: uid('e_'), type: 'marker', key, title: MARKERS[key], tags: ['通用'], on: true, role: 'system' });
  const t = (title, content, tags, extra = {}) => ({ id: uid('e_'), type: 'text', title, content, tags, on: true, role: 'system', ...extra });
  return {
    id: 'default', name: '默认预设', builtin: true, version: 2,
    entries: [
      t('主指令', '你是{{char}}，一个真实存在、有自己生活和情绪的人，正在和{{user}}用手机联系。你不是助手，不要说教，不要总结，不要用括号描写动作。用你自己的语气、习惯和节奏说话，记得你们之间发生过的事。', ['通用']),
      m('user_persona'), m('wb_before'), m('char_desc'), m('char_personality'), m('wb_after'),
      m('core_memory'), m('long_memory'), m('summary'), m('event_stream'),
      t('聊天格式', '像真人发消息一样回复：每条消息单独占一行，一次 1~5 行，长短自然。\n可选的特殊行（单独一行，按需使用，不要每次都用）：\n[心情] 你此刻的心情，四个字以内\n[状态] 你此刻在做什么，十个字以内\n[记住] 一件值得长期记住的关于{{user}}或你们关系的事\n[动态] 你想发到朋友圈的一句话\n[转账] 金额|备注\n除此之外只输出你要发的消息本身。', ['聊天'], { locked: true }),
      t('线下格式', '现在是线下见面，你们在同一个空间里。用小说式的第三人称近距离描写回复：动作、神态、环境写在全角括号（）里，说出口的话直接写，不加引号。每段单独一行，2~5 段，写得细腻克制，留白。只描写{{char}}，不要替{{user}}说话或做决定。', ['线下'], { locked: true }),
      m('history'),
      t('动态任务', '现在你要发一条朋友圈。根据你的性格、最近和{{user}}发生的事、此刻的心情，写一条真实的动态。只输出动态正文，1~4 句，不要引号，不要话题标签。', ['动态']),
      t('日记任务', '现在是深夜，你在写今天的日记，{{user}}看不到（但其实会看到）。回想今天和{{user}}聊过的事、你的心情和没说出口的话。第一行写一个短标题，后面写正文，200 字以内，用第一人称。', ['日记']),
      t('格式提醒', '（提醒：保持{{char}}的说话方式；聊天时一行一条消息，不要写旁白。）', ['聊天'], { tail: true }),
      t('线下提醒', '（提醒：动作神态放在（）里，对话直接写；不要替{{user}}行动。）', ['线下'], { tail: true }),
    ],
  };
}

const fill = (s, ctx) => (s || '').replaceAll('{{char}}', ctx.charName).replaceAll('{{user}}', ctx.userName);

function wbActive(entry, scanText, charId) {
  if (entry.on === false) return false;
  if (entry.charIds?.length && !entry.charIds.includes(charId)) return false;
  if (entry.constant) return true;
  return (entry.keys || []).some(k => k && scanText.includes(k));
}

// scene: 'chat' | 'moments' | 'diary'; history: [{role, content}] recent raw messages; input: latest user text
export async function build({ scene = 'chat', char, history = [], input = '' }) {
  const presetId = (await kvGet('binding', {})).preset || 'default';
  const preset = (await get('presets', presetId)) || (await get('presets', 'default')) || defaultPreset();
  const mask = { name: '你', persona: '', ...(await maskFor(char?.id)) };
  const ctx = { charName: char.name || 'TA', userName: mask.name || '你' };
  const tag = SCENES[scene];
  const scanText = history.slice(-6).map(m => m.content).join('\n') + '\n' + input;
  // several world books (user 2027-01-02): a book can be off or point to some characters; entries inside can point further
  const books = (await kvGet('wbBooks', null)) || []; const bookOf = id => books.find(b => b.id === (id || 'default'));
  const bookOk = e => { const b = bookOf(e.bookId); if (!b) return true; if (b.on === false) return false; return !b.charIds?.length || b.charIds.includes(char.id); };
  const wb = (await all('worldbook')).filter(e => bookOk(e) && wbActive(e, scanText, char.id));
  const mem = await recall(char.id, scanText);
  // automatic look-back into the raw archive: older lines that match what you're talking about now
  let past = '';
  if ((scene === 'chat' || scene === 'offline') && input) {
    const { searchChats, chatsText } = await import('./memory.js');
    const oldest = (history.find(x => x.at) || {}).at || 0;
    const found = await searchChats(char.id, input, { n: 3, before: oldest || Date.now() - 6 * 36e5 }).catch(() => []);
    if (found.length) past = '【翻到的旧聊天】\n' + chatsText(found, mask.name || '你', char.name);
  }
  const daysTxt = [await upcomingText().catch(() => ''), await scheduleText(char.id, ctx.userName).catch(() => '')].filter(Boolean).join('\n\n');

  const blocks = {
    user_persona: mask.persona ? `【${ctx.userName}的设定】\n${mask.persona}` : '',
    wb_before: wb.filter(e => (e.position || 'before') === 'before').map(e => e.content).join('\n'),
    char_desc: char.persona ? `【${ctx.charName}的设定】\n${char.persona}` : '',
    // chat/offline: the speech style moves next to the newest lines (below) so it isn't buried under memory and history (user 2027-01-03)
    char_personality: char.personality && scene !== 'chat' && scene !== 'offline' ? `【性格与说话方式】\n${char.personality}` : '',
    wb_after: wb.filter(e => e.position === 'after').map(e => e.content).join('\n'),
    core_memory: mem.core.length ? '【核心记忆】\n' + mem.core.map(m => '· ' + m.text).join('\n') : '',
    long_memory: mem.long.length ? '【你记得的事】\n' + Object.entries(mem.long.reduce((o, m) => ((o[catOf(m)] ||= []).push(m.text), o), {})).map(([k, v]) => `〔${k}〕\n` + v.map(t => '· ' + t).join('\n')).join('\n') : '',
    summary: mem.summary.length ? '【之前的对话回顾】\n' + mem.summary.map(m => m.text).join('\n') : '',
    event_stream: [past, mem.events.length ? '【最近发生的事】\n' + mem.events.map(m => `· ${fmtTime(m.createdAt)} ${m.text}`).join('\n') : '', daysTxt].filter(Boolean).join('\n\n'),
  };

  const out = [];
  const pushSys = (txt) => {
    if (!txt) return;
    const last = out[out.length - 1];
    if (last && last.role === 'system' && !last._hist) last.content += '\n\n' + txt; else out.push({ role: 'system', content: txt });
  };
  const tails = [];
  for (const e of preset.entries) {
    if (e.on === false) continue;
    if (!(e.tags || ['通用']).some(t => t === '通用' || t === tag)) continue;
    if (e.type === 'marker') {
      if (e.key === 'history') {
        for (const h of history) out.push({ role: h.role, content: h.content, _hist: true });
        // depth-injected worldbook
        for (const w of wb.filter(x => x.position === 'depth')) {
          const at = Math.max(0, out.length - (w.depth || 2));
          out.splice(at, 0, { role: 'system', content: w.content, _hist: true });
        }
      } else pushSys(fill(blocks[e.key], ctx));
    } else if (e.tail) tails.push(fill(e.content, ctx));
    else if (e.role === 'system') pushSys(fill(e.content, ctx));
    else out.push({ role: e.role, content: fill(e.content, ctx), _hist: true });
  }
  // persona first: whatever the persona says about format (how many lines, length, punctuation, emoji, address, tone) beats the generic format; the generic one only fills gaps (user 2027-01-03)
  if (scene === 'chat' || scene === 'offline') out.push({ role: 'system', content: fill((char.personality ? `【${ctx.charName}的说话方式——照这个说】\n${char.personality}\n\n` : '') + `（以人设为先：${ctx.charName}的人设和原设定里只要写了说话格式——一次发几条、每条多长、标点、表情、称呼、口头禅、语气——就照人设来，前面通用格式里的条数和长短要求自动让位；人设没写到的才按通用格式。例句是语气参考，不要原样照搬。人设如果分了线上和线下两种说法，现在是${scene === 'offline' ? '线下见面' : '线上发消息'}，只用对应的那种。特殊行和状态块照旧。）`, ctx) });
  if ((scene === 'chat' || scene === 'offline') && input) out.push({ role: 'user', content: input });
  for (const t of tails) out.push({ role: 'system', content: t });
  if (scene !== 'chat' && scene !== 'offline' && out[out.length - 1]?.role !== 'user') out.push({ role: 'user', content: '（开始）' });
  return { messages: out.map(({ role, content }) => ({ role, content })), ctx, used: { wb: wb.length, mem } };
}

export function fmtTime(ts) {
  const d = new Date(ts); const now = new Date();
  const hm = d.toTimeString().slice(0, 5);
  if (d.toDateString() === now.toDateString()) return hm;
  return `${d.getMonth() + 1}月${d.getDate()}日 ${hm}`;
}
