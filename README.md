# Calculus TA Session Slides

微積分 TA 課簡報技能。可依指定主題出題，或從使用者提供的教材擷取題目。簡報預設採簡單英文、右側繁體中文及 LaTeX 公式，逐頁揭示解題步驟，並輸出 PowerPoint 和 PDF。

## 在 agent 中使用

將專案放在 agent 的技能資料夾，再呼叫 `$calculus-ta-slides` 或請 agent 讀取 [SKILL.md](SKILL.md)。例如「用這個技能做一份定積分代換練習，三題附逐步解法」。

## 用內附範例試跑

需要 Node.js 20+、Python 3.10+ 和 LibreOffice。

```sh
gh repo clone Paidaxin0226/calculus-ta-slides
cd calculus-ta-slides
npm ci --no-audit --no-fund
node scripts/portable.mjs --input examples/questions.json --out output/demo --name Sequences_and_Series
```

輸出在 `output/demo/`，包含 `.pptx`、同名 `.pdf`、題目來源與建置報告。更多設定見[通用建置流程](references/portable.md)。

公開版使用通用封面與章節頁。已有授權使用的 Thomas’ Calculus 原始範本可依[建置說明](references/portable.md)在本機套用。
