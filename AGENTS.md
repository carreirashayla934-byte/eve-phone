# eve 小手机 · 开工必读

纯静态网页（ES modules，无构建步骤），部署在 GitHub Pages。数据全部存在浏览器 IndexedDB。

## 目录
- `index.html` 外壳：背景画布 #bgc、玻璃画布 #glc、视图根 #root、开屏 #splash
- `css/app.css` 设计令牌（8pt 网格、字体、颜色）+ 通用组件；`css/chat.css` 聊天页
- `fonts/` 思源宋体子集（大标题）、江城斜宋体子集（线下动作）、York（英文标题）、Italianno（英文花体小字）
- `js/db.js` 唯一的 IndexedDB 入口；图片存 Blob，记录里只存 id；整屋导出/导入
- `js/api.js` OpenAI 兼容接口（流式、拉模型、连接测试）
- `js/memory.js` 记忆：核心 / 长期（2-gram 召回）/ 事件流 / 回顾 / 待确认（用户点头才入库）
- `js/prompt.js` 统一提示词组装：预设条目顺序 + 位置标记 + 场景标签（聊天/线下/动态/日记）
- `js/glass.js` 液态玻璃：CSS 定义形，WebGL 定义光；所有 `.glass` 元素共享一张背景纹理
- `js/ui.js` 元素构建、图标、弹层、视图栈路由（左缘右滑返回）
- `js/store.js` 角色、消息、正则等领域函数
- `js/views/*` 各页面：home / chats / chat / moments / me / character / settings / memory / diary

## 规则
- 只用黑白银灰，不加彩色。
- 新页面复用 tokens 与组件，不写散落的颜色和尺寸。
- 改数据结构要兼容旧数据；改网址前先导出备份。
- 每个功能一个分支 → PR → 手动合并；合并前真机预览。
