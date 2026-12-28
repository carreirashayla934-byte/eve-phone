import { h, icon, push, toast } from '../ui.js';
import { kvGet, blobUrl } from '../db.js';
import { stats } from '../store.js';
import { profileFor } from '../api.js';
import { CharList } from './character.js';
import { ApiList, MaskEdit, PresetEditor, WorldbookList, RegexList, GlassTuner, BackupView } from './settings.js';

export default {
  id: 'me', header: false,
  render(el, p, { entry }) {
    const box = h('div.wrap'); el.append(box);
    const row = (ic, t, sub, fn, badge) => h('button.row', { onclick: fn }, icon(ic), h('div.t', {}, h('b', {}, t), sub ? h('span', {}, sub) : null), badge ? h('span.badge', {}, badge) : null, icon('chev', 16));
    const draw = async () => {
      const m = await kvGet('mask', {}); const st = await stats(); const api = await profileFor('chat');
      const av = h('div.av.lg'); const u = m.avatar ? await blobUrl(m.avatar) : ''; if (u) av.style.backgroundImage = `url(${u})`; else av.textContent = (m.name || '我').slice(0, 1);
      box.replaceChildren(
        h('section.hero.glass', { style: { marginTop: '8px' } }, h('div.msg', { style: { padding: '32px 24px 24px' }, onclick: () => push(MaskEdit) },
          h('div', { style: { display: 'flex', justifyContent: 'center' } }, av),
          h('h1', { style: { fontSize: '22px', marginTop: '14px' } }, m.name || '设置你的名字'),
          h('div.eyebrow', { style: { marginTop: '4px' } }, m.cap2 || 'my mask')),
          h('div.stats', {}, h('div', {}, h('span', {}, '角色'), h('b', {}, st.chars)), h('div', {}, h('span', {}, '消息'), h('b', {}, st.messages)), h('div', {}, h('span', {}, '记忆'), h('b', {}, st.memories)))),
        h('div.section-t', {}, 'SETTINGS'),
        h('section.group-card.glass', {},
          row('link', 'API 与绑定', api ? `${api.name} · ${api.model}` : '未连接', () => push(ApiList), api ? '' : '待接'),
          row('user', '角色', '人设 · 头像 · 开场白', () => push(CharList)),
          row('mask', '面具', '你的名字与设定', () => push(MaskEdit)),
          row('doc', '预设', '条目顺序 · 场景标签', () => push(PresetEditor)),
          row('book', '世界书', '常驻 · 关键词 · 插入深度', () => push(WorldbookList)),
          row('regex', '正则美化', '只改显示', () => push(RegexList))),
        h('section.group-card.glass', {},
          row('tune', '玻璃与壁纸', '折射 · 高光 · 波动 · 开屏', () => push(GlassTuner)),
          row('box', '备份与存储', '导出 · 导入 · 空间', () => push(BackupView)),
          row('wave', '语音', 'MiniMax 等语音接口', () => toast('语音待接：下一版接入'), '待接'),
          row('tool', '工具箱 / MCP', '天气 · 搜索 · 外部工具', () => toast('工具箱待接：下一版接入'), '待接')),
        h('p.note', { style: { textAlign: 'center', marginTop: '24px' } }, 'eve · v0.1 · 数据只在这台设备'));
    };
    entry.reload = draw; draw();
  },
  onResume(b, p, e) { e.reload && e.reload(); },
};
