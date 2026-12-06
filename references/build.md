# 建置介面

此頁為選用的舊 Codex 引擎。跨 agent 的預設流程請使用 [portable.md](portable.md)，不需要下述 Codex 依賴。

舊引擎需要把有權使用且格式相容的六頁版型放在 `assets/question-template.pptx`。若 JSON 設定了 `topicTitle` 並需套用教材封面，也須提供 `assets/original-reference.pptx`。公開儲存庫提供可直接產生通用封面的通用建置流程。

需要 Bundled Node、Python、`@oai/artifact-tool`、ReportLab、Pillow、pypdf 與 Presentations 技能。從依賴載入工具取得路徑，將 `RUNTIME_NODE_MODULES` 設為 Node packages 目錄。腳本依自己的位置尋找模板，不依賴最初建立技能的工作目錄。

遵照 Presentations/PDF 技能，在本次首次正式製作前執行各自的 artifact operation marker。腳本本身不重複標記。

PowerShell（替換已確認的路徑）：

```powershell
$env:RUNTIME_NODE_MODULES = '<runtime node_modules>'
& '<bundled node>' '<skill>/scripts/build_deck.mjs' --manifest '<workspace>/deck.json' --output-dir '<workspace>/output/run-01' --work-dir '<workspace>/.build/run-01' --name '極限習題' --python '<bundled python>' --presentation-skill-dir '<Presentations skill directory>'
```

腳本拒絕覆寫。工作目錄包含來源清單、驗證紀錄及逐頁 PNG，不必全部交付。

投影片內容預設英文；JSON 中的 title、body、solution、result、source、notes 和 imageAlt 使用英文；cumulative 版型的 translation 與 steps[].zh 使用繁體中文。

## JSON

```json
{
  "slides": [
    {
      "layout": "text",
      "title": "Exercise 1: Limits",
      "body": [
        {
          "text": "Evaluate the following limit:"
        },
        {
          "latex": "\\lim_{x\\to 2}\\frac{x^2-4}{x-2}"
        }
      ],
      "origin": "generated",
      "source": "Original exercise on evaluating limits by factoring"
    },
    {
      "layout": "answer",
      "title": "Exercise 1: Solution",
      "body": [
        {
          "text": "For x different from 2, factor and simplify:"
        },
        {
          "latex": "\\frac{x^2-4}{x-2}=\\frac{(x-2)(x+2)}{x-2}=x+2"
        },
        {
          "text": "Therefore,"
        },
        {
          "latex": "\\lim_{x\\to 2}\\frac{x^2-4}{x-2}=\\lim_{x\\to 2}(x+2)=4"
        }
      ],
      "result": [
        {
          "latex": "\\boxed{4}"
        }
      ],
      "origin": "generated",
      "source": "Original exercise 1; verified by factoring"
    }
  ]
}
```

共同欄位：`layout`、`title`、`origin`、`source` 必填。origin 只接受 `extracted`、`generated`、`adapted`。source 填來源檔名/網址及頁碼/題號；generated 寫自編範圍。可選 notes 放教學備註，不能藏學生版答案。

| layout | 內容欄位 | 用途 |
|---|---|---|
| cumulative | prompt, body, translation, steps, rowCount（可選） | 主題通用的雙語累積解法 |
| section | 無 | 章節標題，可用換行 |
| text | body | 一般文字題目 |
| image | image | 整題 PNG/JPEG 截圖 |
| split | body, image | 左文右圖 |
| worked | body, solution | 上方題目、下方簡短解答 |
| answer | body, result | 推導與最後答案 |

image 可使用絕對路徑或相對 JSON 目錄的路徑。imageAlt 是可選替代文字。只接受已裁好的 PNG/JPEG，不接受遠端 URL。bodyFontSize 可在 24–38 px 之間調整，不是自動縮放。過長文字請拆頁。

PDF 使用每張最終 PPTX 投影片 2 倍尺寸 PNG（1920×1440）嵌入 720×540 pt 頁面，文字不具搜尋/選取能力，PPTX 中的文字仍可編輯。圖片題文仍為圖片。輸出摘要包含 `pdfMode: raster`，不能宣稱所有物件可編輯或 PDF 為向量格式。


## LaTeX（數學內容必用）

body、solution、result 可使用區塊陣列，每個區塊只能有 text 或 latex 之一。text 是英文說明；latex 是不含 $ 分隔符的 TeX/AMS 公式。JSON 中反斜線須跳脫。不要用 Unicode 上標或斜線字串代替公式排版。英文說明與公式分段，可用短行避免跨出狹窄欄位。

```json
"body": [
  {"text": "Evaluate the following limit:"},
  {"latex": "\\lim_{x\\to 2}\\frac{x^2-4}{x-2}"}
]
```

支援分式、上下標、根號、極限、積分及 aligned 等 AMS 環境。LaTeX 由 MathJax 轉 SVG，再以 3 倍解析度嵌入 PNG，保留原始 .tex/.svg 和備忘稿原始碼。遇到無效 LaTeX 或公式太大，腳本報錯，不會偷偷縮小或改成純文字。將長推導拆頁。result 陣列自行使用 text/latex 表達答案，沒有自動加 Answer 標籤。

MathJax 依賴宣告在 package.json 和 pnpm-lock.yaml。安裝版已安裝依賴；若從 ZIP 還原且缺少 node_modules，先以依賴載入器提供的 pnpm 執行 install --frozen-lockfile --dir <skill>。不要修改全域或 bundled runtime 的依賴。


## 原版封面與逐頁解法

一般建置在 JSON 頂層提供 topicTitle（英文主題，可用換行）。builder 自動從 assets/original-reference.pptx 保留第 1、2 張；第一張保留書籍圖片與書名，主題改為 topicTitle，移除原 Chapter 2；第二張也替換為 topicTitle，合併後驗證並輸出兩種格式。自訂版型需要手動封面時才使用以下合併流程。正文 JSON 使用 cumulative 版型，依「題目、前 1 步、前 2 步、前 3 步」排序，保留題目和已揭示步驟，每頁新增一步並附簡短英文解釋與右側中文翻譯。

正文完成後，可用 scripts/prepend_covers.py --covers <covers.pptx> --body <body.pptx> --output <candidate.pptx> 原樣合併。再經 Presentations finalizer 驗證合併檔，從合併後的投影片重新渲染所有頁面，使用 images_to_pdf.py 生成 PDF。不要交付未加入封面的舊 PDF。


## 累積步驟與旁側中文

layout 使用 cumulative。prompt 是必填的主題英文題意（如 Find the value.），不再預設極限證明；舊 manifest 也需補此欄位。body 為題目 LaTeX 字串；translation 為中文題意。steps 為已揭示的步驟陣列，每項需有 text（英文解釋）、zh（中文翻譯/說明），latex（本步公式）可省略以支援純推理步驟。題目頁 steps=[]；下一頁取前 1 步，接著前 2 步，依此類推。不可每頁只給單一步驟陣列。

內建版型左側英文及公式，右側約 200 px 中文，步驟固定位置，最新一步為藍色。此版型最多四步；更長解法需擴充版型或以明確續頁分組保留必要上下文，不可偷偷刪除早期步驟。每個 text 應為一行短句，zh 手動分成短行，長公式以 aligned 換行。合併原版兩張封面後重新產生 PDF。


## 由完整題目自動建立累積頁

先寫 `questions.json`，每題只寫一次完整解法。執行：

```powershell
& '<python>' '<skill>/scripts/expand_questions.py' --input '<workspace>/questions.json' --output '<workspace>/deck.json'
```

頂層提供 topicTitle（例如 Definite Integrals）和 questions 陣列；每題必填 prompt、body、translation、origin、source、steps，可選 title。例：

```json
{"topicTitle":"Definite Integrals","questions":[{"title":"Example 1","prompt":"Find the value.","body":"\\int_0^2 3x^2\\,dx","translation":"求定積分的值。","origin":"generated","source":"Generated elementary definite integral.","steps":[{"text":"Find an antiderivative.","latex":"F(x)=x^3","zh":"找原始函數。"},{"text":"Use the upper and lower limits.","latex":"[x^3]_0^2=2^3-0^3","zh":"代入上下限並相減。"},{"text":"Find the answer.","latex":"8-0=8","zh":"算出答案。"}]}]}
```

展開器產生題目頁與前 1、2、3…步，每題使用固定 rowCount。rowCount 為 1–4，應設為該題最終步數且在所有累積頁保持相同；少步數時每列有更多公式高度，原有步驟不跳動。省略時使用舊有四列間距。展開器對超過四步明確報錯，轉用自訂版型，不截斷。

prompt 約一行（最多約 50 個英文字符），body 公式區高最多 110 px、寬 610 px；解題區依題目公式高度向下移動，同一題所有頁使用相同位置；步驟英文需簡短，長公式用 aligned。多行題文或附圖必須轉用自訂版型。有 topicTitle 時 builder 自動加入兩張封面，並從合併後簡報產生 PDF；未填時只產生正文，限中間建置使用，不能作為預設完整交付。


封面可在展開後 manifest 指定 coverTitle 調整第一張的換行，chapterLabel 僅在使用者指定或已核實章號時填入；預設不顯示來源教材的舊章號。
