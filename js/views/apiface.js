// 设置 › API — interface card + interfaces + parameters + usage, in one page.
// Layout follows the user's own lover "Interface Card" page; every surface is glass here.
import { h, icon, push, toast, confirmBox } from '../ui.js';
import { kvGet, kvSet } from '../db.js';
import { complete, usageStats, clearUsage, costOf, priceOf } from '../api.js';
import { ApiEdit } from './settings.js';

const USD_CNY = 7.2;
const no = i => String(i + 1).padStart(2, '0');
const proto = u => { try { return new URL(u).host.replace(/^api\./, '').toUpperCase(); } catch { return 'OPENAI · COMPAT'; } };
const maskKey = k => !k ? '未填' : k.length <= 10 ? '••••' : k.slice(0, 5) + '••••••' + k.slice(-4);
const shortN = n => n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1) + 'K' : Number(n || 0).toLocaleString('en-US');
const cny = usd => usd == null ? '—' : '¥' + (usd * USD_CNY < .01 && usd > 0 ? (usd * USD_CNY).toFixed(4) : (usd * USD_CNY).toFixed(2));
const two = n => String(n).padStart(2, '0');

export const ApiPage = {
  id: 'apiface', title: 'API', sub: 'interface',
  render(el, p, { entry }) {
    const box = h('div.wrap.aif'); el.append(box);
    let tab = 'feat';
    const draw = async () => {
      const list = (await kvGet('apiProfiles', [])) || [];
      const bind = await kvGet('binding', {});
      const ci = Math.max(0, list.findIndex(x => x.id === bind.chat));
      const c = list[ci];
      const { total, log } = await usageStats();
      const bm = (c && total.byModel[c.model]) || { p: 0, c: 0, n: 0 };
      const ready = c && c.url && c.key && c.model;
      const save = async () => { await kvSet('apiProfiles', list); };

      // ---- interface card
      let cardEl;
      if (c) {
        const len = (c.model || '').length;
        const sz = len > 22 ? '.xxl' : len > 15 ? '.xl' : len > 9 ? '.l' : '';
        const ping = h('button.btn.dark', { onclick: async () => {
          if (!ready) return toast('先填完地址、Key 和模型');
          if (cardEl.classList.contains('scanning')) return;
          cardEl.classList.add('scanning'); ping.textContent = '握手中…';
          const t0 = performance.now();
          try { const r = await complete(c, [{ role: 'user', content: '只回复两个字：收到' }], { max_tokens: 16, stream: false, feature: '握手' }); c.lat = Math.round(performance.now() - t0); await save(); toast(`握手成功 · ${c.lat} ms · ${r.trim().slice(0, 12)}`); }
          catch (e) { toast('握手失败：' + e.message, 4000); }
          draw();
        } }, '握手 HANDSHAKE');
        cardEl = h('section.aif-card.glass', {},
          h('div.aif-ctop', {}, h('span', {}, 'INTERFACE ', h('b', {}, no(ci))), h('span', {}, h('i.led' + (ready ? '' : '.off')), ready ? 'LIVE' : 'STANDBY')),
          h('div.aif-row', {},
            h('div.aif-sq.cglass', {}, h('span.aif-corner', {}, 'API NODE'), h('span.aif-no', {}, no(ci)),
              h('span.aif-model' + sz, {}, c.model || '未填模型'), h('span.aif-proto', {}, c.name || proto(c.url))),
            h('div.aif-metrics', {},
              h('div.aif-m.cglass', {}, h('small', {}, 'LATENCY 延迟'), h('b', {}, c.lat ? c.lat + ' ms' : '—')),
              h('div.aif-m.cglass', {}, h('small', {}, 'CALLS 调用'), h('b', {}, (bm.n || 0) + ' 次')),
              h('div.aif-m.cglass', {}, h('small', {}, 'TOKENS 用量'), h('b', {}, shortN(bm.p + bm.c))))),
          h('div.aif-url.cglass', {}, h('span.aif-port'), h('span', {}, c.url || '未填地址')),
          h('div.aif-key', {}, h('small', {}, 'KEY'), h('span', {}, maskKey(c.key)),
            c.key ? h('button', { onclick: async () => { try { await navigator.clipboard.writeText(c.key); toast('Key 已复制'); } catch { toast('复制失败'); } } }, 'COPY') : null),
          h('div.aif-acts', {}, h('button.btn', { onclick: () => push(ApiEdit, { id: c.id }) }, '编辑 EDIT'), ping));
      } else {
        cardEl = h('section.aif-card.glass.aif-empty', {}, h('b', {}, '还没有接口'));
      }

      // ---- interfaces
      const slots = list.map((x, j) => {
        const u = total.byModel[x.model] || {};
        const on = x.id === c?.id;
        return h('button.aif-slot' + (on ? '.on' : ''), { onclick: async () => { if (on) return; bind.chat = x.id; await kvSet('binding', bind); toast('已切换到 ' + (x.name || '接口 ' + no(j))); draw(); } },
          h('span.aif-ssq', {}, no(j)),
          h('span.aif-smain', {}, h('b', {}, x.name || '接口 ' + no(j)), h('small', {}, `${x.model || '—'} · ${proto(x.url)}`)),
          h('span.aif-sright', {}, h('b', {}, x.lat ? x.lat + ' ms' : (u.n ? u.n + ' 次' : '—')), h('small', {}, h('i.led' + (x.url && x.key && x.model ? '' : '.off')), on ? 'IN USE' : 'IDLE')));
      });

      // ---- parameters (per active interface)
      const param = (k, label, min, max, step, def, fmt) => {
        const v = c?.[k] ?? def;
        const out = h('b', {}, v === '' || v == null ? '默认' : fmt(v));
        const r = h('input', { type: 'range', min, max, step, value: v === '' || v == null ? def : v });
        r.oninput = () => { out.textContent = fmt(r.value); };
        r.onchange = async () => { if (!c) return; c[k] = +r.value; await save(); toast('已保存'); };
        return h('div.aif-param', {}, h('div.aif-ph', {}, h('span', {}, label), out), r);
      };
      const params = c ? h('section.aif-pcard.glass', {},
        param('temperature', 'TEMPERATURE 温度', 0, 1.5, .05, .8, v => Number(v).toFixed(2)),
        param('top_p', 'TOP P', 0, 1, .05, 1, v => Number(v).toFixed(2)),
        param('max_tokens', 'MAX TOKENS 最长输出', 256, 4096, 64, 1200, v => String(v))) : null;

      box.replaceChildren(
        cardEl,
        h('div.section-t', {}, 'Interfaces', h('span', { style: { fontFamily: 'var(--mono)', fontSize: '10px', letterSpacing: '2px' } }, `${list.length}`)),
        h('section.aif-list.glass', {}, ...slots, h('button.aif-slot.add', { onclick: () => push(ApiEdit, {}) }, h('span.aif-ssq', {}, '+'), h('span.aif-smain', {}, h('b', {}, '新建接口'), h('small', {}, 'NEW INTERFACE')))),
        c ? h('div.section-t', {}, 'Parameters') : '', params || '');
    };
    entry.reload = draw; draw();
  },
  onResume(b, p, e) { e.reload && e.reload(); },
};

// 调用记录 — its own card, shown at the top of 设置 (user 2027-01-02: 和入口分开)
export function UsageCard() {
  const wrap = h('div.tk-wrap'); let tab = 'feat';
  const draw = async () => {
    const list = (await kvGet('apiProfiles', [])) || []; const bind = await kvGet('binding', {});
    const c = list.find(x => x.id === bind.chat) || list[0];
    const { total, log } = await usageStats();
      // ---- usage (only real API-returned usage)
      const cost = c ? costOf(c.model, total.p, total.c) : null;
      const recent = log.slice(0, 24).reverse();
      const peak = Math.max(1, ...recent.map(r => r.p + r.c));
      const by = {};
      for (const r of log) { const x = by[r.f] || (by[r.f] = { n: 0, p: 0, c: 0, h: 0 }); x.n++; x.p += r.p; x.c += r.c; x.h += r.h || 0; }
      const feats = Object.entries(by).sort((a, b) => (b[1].p + b[1].c) - (a[1].p + a[1].c));
      const fsum = Math.max(1, feats.reduce((s, [, x]) => s + x.p + x.c, 0));
      let lastDay = '';
      const body = tab === 'feat'
        ? (feats.length ? feats.map(([f, x]) => { const pct = Math.round((x.p + x.c) / fsum * 100); const m = costOf(c?.model, x.p, x.c);
            return h('div.tk-feat', {}, h('span.tk-stone.cglass', {}, f.slice(0, 1)),
              h('div.tk-mid', {}, h('b', {}, f), h('span.tk-track', {}, h('i', { style: { width: Math.max(3, pct) + '%' } })),
                h('em', {}, `${x.n} 次 · 入 ${shortN(x.p)} · 出 ${shortN(x.c)}${x.h ? ` · 缓存 ${Math.round(x.h / Math.max(1, x.p) * 100)}%` : ''}${m != null ? ' · ≈' + cny(m) : ''}`)),
              h('span.tk-pct', {}, String(pct), h('small', {}, '%'))); })
          : [h('div.tk-none', {}, '——')])
        : (log.length ? log.slice(0, 80).flatMap(r => { const d = new Date(r.t); const dd = `${d.getMonth() + 1}/${d.getDate()}`; const out = [];
            if (dd !== lastDay) { out.push(h('div.tk-day', {}, dd)); lastDay = dd; }
            const m = costOf(r.model, r.p, r.c);
            out.push(h('div.tk-req', {}, h('time', {}, `${two(d.getHours())}:${two(d.getMinutes())}`), h('span.tk-dot'), h('span.tk-pill.cglass', {}, r.f),
              h('span.tk-io', {}, `↑${shortN(r.p)} `, h('i', {}, `↓${shortN(r.c)}`)), h('b', {}, shortN(r.p + r.c), m != null ? h('small', {}, ' ' + cny(m)) : null)));
            return out; })
          : [h('div.tk-none', {}, '——')]);
      const seg = h('div.seg', {}, ...[['feat', '按功能'], ['req', '每次请求']].map(([k, n]) => h('button' + (tab === k ? '.on' : ''), { onclick: () => { tab = k; draw(); } }, n)));
      const pr = c ? priceOf(c.model) : null;
      const usage = h('section.tk.glass', {},
        h('div.tk-top', {}, h('span.tk-kick', {}, 'TOKEN USAGE'), h('span.tk-ops', {},
          h('button', { 'aria-label': '刷新', onclick: draw }, icon('refresh', 16)),
          h('button', { 'aria-label': '清空', onclick: async () => { if (await confirmBox('清空用量统计？', '清空', true)) { await clearUsage(); draw(); } } }, icon('trash', 16)))),
        h('div.tk-total', {}, h('b', {}, shortN(total.p + total.c)), h('span', {}, 'tokens')),
        h('div.tk-money', {}, h('span', {}, h('small', {}, 'EST. COST 估算花费'), h('b', {}, cost != null ? cny(cost) : '—')), h('span.tk-chip.cglass', {}, cost != null ? '$' + (cost < .01 && cost > 0 ? cost.toFixed(4) : cost.toFixed(2)) : '—')),
        h('div.tk-meta', {}, `${total.n || 0} 次请求 · ${c?.model || '未配置模型'}${pr ? ` · 入 $${pr[1]}/1M · 出 $${pr[2]}/1M` : ''}`),
        h('div.tk-io2', {},
          h('div.cglass', {}, h('span.tk-arrow', {}, '↗'), h('span', {}, h('small', {}, 'INPUT 输入'), h('b', {}, Number(total.p).toLocaleString('en-US')))),
          h('div.cglass', {}, h('span.tk-arrow.w', {}, '↙'), h('span', {}, h('small', {}, 'OUTPUT 输出'), h('b', {}, Number(total.c).toLocaleString('en-US'))))),
        h('div.tk-chart', {}, h('div.tk-chart-h', {}, h('span', {}, `最近 ${recent.length} 次`), log[0] ? h('span.tk-bubble', {}, `${log[0].f} ${shortN(log[0].p + log[0].c)}`) : null),
          h('div.tk-bars', {}, ...(recent.length ? recent.map((r, i) => h('i' + (i === recent.length - 1 ? '.last' : ''), { style: { height: Math.max(6, Math.round((r.p + r.c) / peak * 100)) + '%' } })) : [h('span.tk-none', {}, '——')]))),
        seg, h('div.tk-body', {}, ...body));

    wrap.replaceChildren(usage);
  };
  draw(); wrap.reload = draw; return wrap;
}
