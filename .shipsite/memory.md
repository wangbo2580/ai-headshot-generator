# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
_(none yet)_

## Open issues
_(none yet)_

## Lessons
- 2026-12-26 · Match HeadshotTool.tsx .hs-* selectors in app/globals.css: use a single 16px stack gap, wrapping file/action flex groups and relative .hs-run at z-index 2. — why: Missing selectors left stacked controls touching and Generate unreachable; verify the actual button hit target after upload at 1280 and 1440. (from run_803f760f-39e-design)
- 2026-12-25 · 未就绪主按钮不得用 45% 透明度：改用降饱和黄铜实填（如 #B98A45），深色墨仍 ≥4.5:1；hover 明显变亮、pressed 明显加深，均超出 hairline 差。 — why: 渲染实测 not-ready 标签对比 2.9:1，hover/pressed ΔE<4 被判无回应。 (from run_9cc7b023-3c0-design)
- 2026-12-25 · 全站禁止用 hairline 分隔线（含页眉底线与区块 border-top），一律改用 surface 一档色阶加空间分隔。 — why: 渲染实测 6 条细线被 design-tell:hairline 判阻断。 (from run_9cc7b023-3c0-design)
- 2026-12-25 · 本站工具内所有块在手机 390 单列堆叠，select 与文本输入一律 width:100%，否则横向溢出（实测 468px）。 — why: 渲染实测 / 首屏在 390 宽横向滚动，溢出元素为 ss-drop、p、ss-fields。 (from run_9cc7b023-3c0-design)
