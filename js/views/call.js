import { maskFor } from '../store.js';
// 语音通话 — ported from the user's own lover repo (js/apps/chat/call-screen.js): iPhone call screen,
// his lines via one API call per turn (spoken words only), read aloud with his voice (tts.js), your words via speech recognition (stt.js)
// or the keypad box. Hang up → a call card in the chat (kind 'call') so the next chat turn remembers it.
import { toast } from '../ui.js';
import { kvGet, addMessage, avatarUrl, messages } from '../store.js';
import { build } from '../prompt.js';
import { complete, profileFor } from '../api.js';
import * as STT from '../stt.js';
import * as TTS from '../tts.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[x]));
const SV = (d, w = 26) => `<svg viewBox="0 0 24 24" width="${w}" height="${w}" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const IC = {
  mute: SV('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M4 4l16 16"/>'),
  keypad: SV('<circle cx="6" cy="5" r="1.2"/><circle cx="12" cy="5" r="1.2"/><circle cx="18" cy="5" r="1.2"/><circle cx="6" cy="11" r="1.2"/><circle cx="12" cy="11" r="1.2"/><circle cx="18" cy="11" r="1.2"/><circle cx="6" cy="17" r="1.2"/><circle cx="12" cy="17" r="1.2"/><circle cx="18" cy="17" r="1.2"/><circle cx="12" cy="22" r="1.2"/>'),
  speaker: SV('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>'),
  speakerOff: SV('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'),
  caps: SV('<rect x="3" y="5.5" width="18" height="13" rx="3"/><path d="M7 11h4M13 11h4M7 14.5h10"/>'),
  end: SV('<path d="M3.2 13.6c4.8-4.4 12.8-4.4 17.6 0l-1.9 2.6-3.6-1.3-.4-2.4a11 11 0 0 0-5.8 0l-.4 2.4-3.6 1.3z" fill="currentColor" stroke="none"/>', 32),
  send: SV('<path d="M12 19V5M6 11l6-6 6 6"/>', 20),
  more: SV('<circle cx="5.5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="18.5" cy="12" r="1.6" fill="currentColor"/>'),
};
export const fmt = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

// avatar brightness → grey gradient (lover: 只有黑白灰)
async function avatarGradient(avatar) {
  let top = [110, 110, 115], bot = [44, 44, 46];
  if (avatar) try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = avatar; });
    const cv = document.createElement('canvas'); cv.width = cv.height = 24; const x = cv.getContext('2d'); x.drawImage(img, 0, 0, 24, 24);
    const d = x.getImageData(0, 0, 24, 24).data;
    const avg = (y0, y1) => { let s = 0, n = 0; for (let y = y0; y < y1; y++) for (let xx = 0; xx < 24; xx++) { const i = (y * 24 + xx) * 4; s += .299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2]; n++; } const v = Math.max(70, Math.min(190, s / n)); return [v, v, v]; };
    top = avg(0, 10); bot = avg(14, 24);
  } catch {}
  const hx = (c, k) => '#' + c.map(v => Math.round(v * k).toString(16).padStart(2, '0')).join('');
  return `radial-gradient(120% 70% at 15% 0%, ${hx(top, .78)} 0%, transparent 70%), radial-gradient(110% 80% at 100% 100%, ${hx(bot, .42)} 0%, transparent 75%), linear-gradient(180deg, ${hx(top, .5)} 0%, ${hx(bot, .2)} 100%)`;
}

export async function startCall({ c, onLogged, incoming = false, reason = '' }) {
  TTS.unlock();
  if (!c) return;
  document.querySelectorAll('.ios-call').forEach(x => x.remove());
  const mask = await maskFor(c.id);
  const name = c.remark || c.name || 'TA', me = mask.name && mask.name !== '你' ? mask.name : '我';
  const avatar = await avatarUrl(c);
  const grad = await avatarGradient(avatar);
  const msgs = (await messages(c.id)).filter(m => m.kind !== 'sys');

  const root = document.createElement('div'); root.className = 'ios-call ios-call--voice';
  root.innerHTML = `
    <div class="ic-bg ic-bg--plain" style="background:${grad}"></div>
    <div class="ic-shade"></div>
    <header class="ic-top">
      <div class="ic-av">${avatar ? `<img src="${esc(avatar)}" alt="">` : `<span>${esc(name.slice(0, 1))}</span>`}</div>
      <div class="ic-who"><p class="ic-status">${incoming ? '来电' : '正在呼叫…'}</p><h1 class="ic-name">${esc(name)}</h1></div>
    </header>
    <div class="ic-captions" aria-live="polite"></div>
    <form class="ic-type" hidden><input placeholder="说点什么…" enterkeyhint="send"><button type="submit" aria-label="发送">${IC.send}</button></form>
    <div class="ic-grid">
      <button class="ic-btn on" data-a="speaker"><i>${IC.speaker}</i><span>免提</span></button>
      <button class="ic-btn" data-a="caps"><i>${IC.caps}</i><span>字幕</span></button>
      <button class="ic-btn" data-a="mute"><i>${IC.mute}</i><span>静音</span></button>
      <span></span>
      <button class="ic-btn ic-btn--end" data-a="end" aria-label="挂断"><i>${IC.end}</i><span>结束</span></button>
      <button class="ic-btn" data-a="keypad"><i>${IC.keypad}</i><span>键盘</span></button>
    </div>`;
  document.body.append(root);

  const $ = s => root.querySelector(s);
  const statusEl = $('.ic-status'), caps = $('.ic-captions'), form = $('.ic-type'), inp = form.querySelector('input');
  const transcript = [];
  let secs = 0, tick = 0, connected = false, ended = false, muted = false, speakerOn = true, busy = false, abort = null;

  const say = (who, text) => {
    transcript.push({ who, text });
    const p = document.createElement('p'); p.className = `ic-cap ic-cap--${who}`; p.innerHTML = `<b>${who === 'ta' ? esc(name) : esc(me)}</b>${esc(text)}`;
    caps.append(p); while (caps.children.length > 4) caps.firstElementChild.remove();
  };
  const speak = text => new Promise(res => {
    if (!speakerOn) return res();
    stopListen();
    TTS.speak(text, { voice: c.voice || '' }).then(res);
    setTimeout(res, Math.min(40000, 4000 + text.length * 300));
  });

  const SR = STT.hasSTT(); let listenCtl = null;
  const showTyping = why => { if (!form.hidden) return; form.hidden = false; $('[data-a="keypad"]')?.classList.add('on'); if (why) toast(why); };
  async function listen() {
    if (!SR || muted || ended || busy || !connected || listenCtl) return;
    if (STT.sttDeafNow()) { showTyping('麦克风暂时没声音，先打字说'); setTimeout(listen, 8000); return; }
    const ctl = listenCtl = new AbortController();
    const r = await STT.listen({ lang: 'zh-CN', maxMs: 12000, signal: ctl.signal });
    if (listenCtl === ctl) listenCtl = null;
    if (ended || ctl.signal.aborted) return;
    if (r.reason === 'ok' && r.text) { userSays(r.text); return; }
    if (r.reason === 'deaf' || r.reason === 'error') { showTyping('语音识别没反应，已打开打字框'); setTimeout(listen, 8000); return; }
    if (!busy && !ended) setTimeout(listen, 250);
  }
  function stopListen() { try { listenCtl?.abort(); } catch {} listenCtl = null; }

  async function taReply(opening = false) {
    busy = true; stopListen(); statusEl.textContent = '…';
    let text = '';
    try {
      const p = await profileFor('chat');
      const hist = msgs.slice(-16).map(m => ({ role: m.role === 'user' ? 'user' : 'assistant', content: String(m.content || '').split('|')[0].slice(0, 160) }));
      const lastSaid = transcript.filter(t => t.who === 'me').slice(-1)[0]?.text || '';
      const { messages: pr } = await build({ scene: 'chat', char: c, history: hist, input: lastSaid });
      const callLines = transcript.map(t => `${t.who === 'me' ? me : name}：${t.text}`).join('\n');
      pr.push({ role: 'system', content: `【通话中】你是「${c.name}」，正在和「${me}」打语音电话。只输出你嘴上说出来的话：口语、自然、1 到 3 句短句；不要动作描写、不要括号旁白、不要加名字前缀、不要状态块。${incoming ? `这通电话是你主动打给「${me}」的。` : `这通电话是「${me}」打给你的。`}` });
      pr.push({ role: 'user', content: [callLines ? `【这通电话里说过的】\n${callLines}` : '', opening ? (incoming ? `（对方刚接起来，你先开口，说说为什么打来。${reason ? '大概是因为：' + reason : ''}）` : '（电话刚接通，你先开口。）') : '（轮到你说。）'].filter(Boolean).join('\n\n') });
      abort = new AbortController();
      text = await complete(p, pr, { stream: false, signal: abort.signal, feature: '通话', max_tokens: 200 });
    } catch (e) { if (!ended && e.name !== 'AbortError') toast('他没听清：' + (e.message || e)); }
    text = String(text || '').replace(/<状态>[\s\S]*?(<\/状态>|$)/, '').replace(/[（(][^）)]*[）)]/g, '').replace(/\*[^*]+\*/g, '').replace(new RegExp('^' + name + '[:：]\\s*'), '').replace(/\n+/g, ' ').trim();
    if (ended) return;
    statusEl.textContent = fmt(secs);
    if (text) { say('ta', text); await speak(text); }
    busy = false; if (!ended) listen();
  }
  function userSays(t) { if (ended || !t) return; say('me', t); taReply(false); }

  const ringT = setTimeout(() => {
    if (ended) return;
    connected = true; root.classList.add('is-live'); statusEl.textContent = '00:00';
    tick = setInterval(() => { secs++; if (!busy) statusEl.textContent = fmt(secs); }, 1000);
    taReply(true);
  }, incoming ? 300 : 2200);

  async function end() {
    if (ended) return; ended = true;
    clearTimeout(ringT); clearInterval(tick); stopListen(); try { abort?.abort(); } catch {} TTS.stop();
    statusEl.textContent = connected ? '通话结束' : '已取消'; root.classList.add('is-ending');
    try {
      const m = await addMessage({ charId: c.id, role: incoming ? 'assistant' : 'user', kind: 'call', content: connected ? `语音通话 ${fmt(secs)}` : '语音通话 已取消',
        call: { duration: connected ? secs : 0, transcript: transcript.slice(-30) }, mode: c.mode || 'online' });
      onLogged?.(m);
    } catch {}
    setTimeout(() => root.remove(), 700);
  }
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (!b) return; const a = b.dataset.a;
    if (a === 'end') return end();
    if (a === 'mute') { muted = !muted; b.classList.toggle('on', muted); muted ? stopListen() : listen(); }
    else if (a === 'speaker') { speakerOn = !speakerOn; b.classList.toggle('on', speakerOn); b.querySelector('i').innerHTML = speakerOn ? IC.speaker : IC.speakerOff; if (!speakerOn) TTS.stop(); }
    else if (a === 'caps') { const off = root.classList.toggle('no-caps'); b.classList.toggle('on', off); }
    else if (a === 'keypad') { form.hidden = !form.hidden; b.classList.toggle('on', !form.hidden); if (!form.hidden) inp.focus(); }
  });
  form.addEventListener('submit', e => { e.preventDefault(); const t = inp.value.trim(); if (!t || !connected || busy) return; inp.value = ''; userSays(t); });
  if (!SR) showTyping();
  return { end };
}
