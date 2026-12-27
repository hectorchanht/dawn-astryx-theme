# @dawn-studio/astryx-theme

**[繁體中文](README.md) | [English](README.en.md)**

**Meta Astryx 的 Dawn theme** — 所有 Dawn app（兩個 stack 皆然）共用的唯一 token 來源。
它以 CSS custom property override 的形式，把 Dawn Design v1.7 §5/§8 疊加在
`@astryxdesign/theme-neutral` 之上：

- **§8 One Accent（單一強調色）** — 把 Dawn teal 對應到 Astryx 的 accent token 家族
  （`--color-accent`、`--color-on-accent`、`--color-text-accent`、
  `--color-icon-accent`、`--color-accent-muted`）；凡 token 承載文字之處，
  兩個 mode 的對比度均已驗證 ≥4.5:1（由測試強制執行）。
- **§5 No Pure White（不用純白）** — 上游在 light mode 以 `#ffffff` 出貨的每個 surface，
  一律改為米白 `#fbf8f1`（surface / card / popover / syntax）。
- **§5 Default Dark（預設深色）** — theme 透過由 `color-scheme` 驅動的 CSS `light-dark()`
  決定深色或淺色；下文的使用約定預設為 dark（見〈使用約定（Consumer contract）〉）。
- **CJK 字型 fallback** — body／heading 的 font stack 在 Figtree 之後加入 Noto Sans TC /
  PingFang TC / PingFang HK / Microsoft JhengHei。

Dawn Design v1.7 把 Astryx 列為 Dawn 的首要視覺系統
（`~/workspace/dawn-anatomy/Dawn-Design.md` §2）。本 package 是整個 fleet 優化浪潮的第 0 步：
若沒有一份共用的 theme 產物，每個 app 採用 Astryx 時都會自創一套對應，
在新系統之內重演「十種方言」的問題。

---

## 存放位置與形式的決定（2026-11-28 — 改動前必讀）

**一個獨立的 theme package，沿用 `@astryxdesign/theme-*` 的形態** — 每個 theme 一個 package，
以 CSS 為先的 exports，沒有 component 程式碼，沒有 JS entry。另一方案（把 theme 留在
`@dawn-studio/astryx-svelte` 之內，由 React app 從那裡 import CSS）已被否決：

- React app 若從 Svelte port import，便會繼承其 `svelte` peer 及 Svelte 形態的 package 邊界 —
  依賴方向錯誤。theme 與 stack 無關，其 package 亦必須如此：
  **零 peer dependency、零 runtime dependency、純 CSS。**
- Astryx 本身就以獨立 package 發佈 theme（`theme-neutral`、`theme-butter`……）。
  沿用此形態，Dawn theme 便是可直接替換上游 theme 的同類，而非新發明。

**Singleton 機制（ONE FUNCTION ONE PATH）：**

- Dawn 的數值只存在於一個檔案：`src/dawn-overrides.css`。
  Dawn 其他地方一律不手抄任何 token 數值。
- 本 package 是整個 fleet 引入 `@astryxdesign/theme-neutral` 的**唯一入口**。它在這裡是
  *devDependency*（否則其 react/core peer 鏈會自動安裝到每個使用者的專案）；
  `scripts/build.mjs` 由已安裝的產物生成出貨的 CSS。使用者永遠不會安裝那條 peer 鏈。
- override 層**只**重新宣告上游語意詞彙之內的 token — 與 theme-neutral 的 token 詞彙一致性
  由測試強制執行（不缺、不改名、不自創）。尺寸、間距、圓角及動態常數均來自同一套上游詞彙；
  本 package 沒有加入任何自己的常數。
- `@dawn-studio/astryx-svelte` 使用本 package（devDependency），並把其 CSS 轉交 Svelte app；
  它自己不保留任何 token 副本。

## 內容

| Export | 說明 |
|---|---|
| `@dawn-studio/astryx-theme/theme.css` | 完整的 Dawn theme（沿用上游 `./theme.css` 慣例 — 可直接替換 `@astryxdesign/theme-neutral/theme.css`） |
| `@dawn-studio/astryx-theme/dawn.css` | 與上一項為同一檔案 |
| `@dawn-studio/astryx-theme/neutral.css` | 上游 neutral theme，一字不改（供比較／fallback） |
| `@dawn-studio/astryx-theme/overrides.css` | 只有 Dawn override 層（`src/dawn-overrides.css`）— 供自行載入 neutral、只需要 Dawn 差異的使用者，須最後附加 |

## Options

只有 CSS — 沒有 JS entry，因此設定介面是一組**輸入用 custom property**
（`package.json` 為 `dawn-config-surface` guard 宣告了
`"dawn": { "configSurface": "none — CSS tokens only, …" }`）。每個輸入均在
`src/dawn-overrides.css` 以 `@property` 註冊；其 `initial-value` 即預設值，亦是該字面值的唯一一份。
可在 theme scope 或任何祖先元素上設定任何輸入 — 所有讀取它的 token 都會跟隨：

```css
:root {
  --dawn-accent-light: #0b8f86;
  --dawn-cream: #f7f3ea;
}
```

| 輸入 | 預設值 | 影響 | 為何開放設定 |
|---|---|---|---|
| `--dawn-accent-light` | `#0aa79b` | `--color-accent`（light）、`--color-accent-muted`（light，alpha 為 0x29） | 品牌強調色填色；子品牌或 white-label surface 可換色而毋須 fork theme |
| `--dawn-accent-dark` | `#00c2b8` | `--color-accent`（dark）、`--color-accent-muted`（dark，alpha 為 0x2e） | 同上，dark mode |
| `--dawn-on-accent` | `#04302a` | `--color-on-accent` | 強調色填色上的文字／圖示必須隨之調整，以維持 ≥4.5:1 |
| `--dawn-text-accent-light` | `#00756c` | `--color-text-accent`、`--color-icon-accent`（light） | 在米白／body 上作文字用的強調色；為對比度而與填色分開調校 |
| `--dawn-text-accent-dark` | `#2dd4bf` | `--color-text-accent`、`--color-icon-accent`（dark） | 同上，dark mode |
| `--dawn-cream` | `#fbf8f1` | light 的 `--color-background-surface` / `-card` / `-popover`、`--color-syntax-background` | §5 No Pure White — 四個 surface 共用一種米白；印刷或 e-ink surface 可能需要另一種紙色 |
| `--dawn-font-cjk` | `"Noto Sans TC", "PingFang TC", "PingFang HK", "Microsoft JhengHei"` | `--font-family-body` / `-heading` 的 CJK 位置（在 Figtree 與系統 stack 之間） | 預設為繁體中文；簡體中文或日文 surface 只需替換 CJK fallback |

出貨的預設值已由 test suite 驗證對比度；覆寫 accent 或 cream 輸入時，
請就你的數值重新檢查 WCAG。若某輸入被讀取而未註冊、已註冊而從未被讀取，
或在此表中缺漏（或預設值寫錯），test suite 便會失敗。

## 使用約定（Consumer contract）

設定 theme scope 及 mode，預設為 dark（Dawn Design §5 — 首次開啟為 dark；
使用者其後的選擇由 app 保存，此後以該選擇為準）：

```html
<html data-theme="dark">
  …
  <div data-astryx-theme="dawn">…app surface…</div>
```

```css
@import '@dawn-studio/astryx-theme/theme.css';
```

- `data-astryx-theme="dawn"` 開啟 token scope（token 定義於 `@scope` 之下，
  因此巢狀 scope 互相隔離）。
- `<html>`（或 scope 元素）上的 `data-theme="dark" | "light"` 驅動 `color-scheme`，
  從而決定每個 `light-dark()` token 的值。app 亦可在首次開啟之後跟隨
  `prefers-color-scheme` — 出貨預設為 dark。
- **React app**（例如 HuntSteals）：在 `@astryxdesign/core` 之外執行
  `npm i @dawn-studio/astryx-theme`，於 app root import `theme.css` 一次，
  讓 component 讀取語意 token。不存在、亦不得建立其他 Dawn token 檔案。
- **Svelte app**：不要直接 import 本 package — 請使用 `@dawn-studio/astryx-svelte`，
  其 `<Theme>` component 包裝的正是這份 CSS。每個 stack 一條路徑，背後同一來源。

## 驗證

`npm test` 執行：

- **一致性（Parity）** — build 出的 Dawn theme 所宣告的 token 集合與上游 theme-neutral
  完全相同（0.7.17 版為 199 個 token）。
- **對比度（Contrast）** — 由 build 出的 CSS 計算 WCAG 比率：
  on-accent/accent、body/card/surface 上的 text-accent、body/card 上的 text-primary —
  兩個 mode 均 ≥4.5:1。
- **No Pure White** — 沒有任何 light mode 背景 surface 解析為 `#ffffff`；
  改為米白的 surface 必為 `#fbf8f1`。
- **Singleton** — `dist/dawn.css` 逐字內嵌 `src/dawn-overrides.css`；
  override 層只使用上游詞彙。
- **渲染驗證（Render proof）** — 以真實 Chromium 頁面、純 CSS 使用 `dist/dawn.css`，
  在 dark 及 light 下斷言 computed style（dark card `#1b1b1b`、米白 card `#fbf8f1`、
  accent `#00c2b8` / `#0aa79b`、on-accent、text-accent），並斷言在祖先元素上設定的
  每個 `--dawn-*` 輸入均傳到其 token。
- **設定介面（Config surface）** — 已註冊的輸入 = 被讀取的輸入 = README 的 Options 各行，
  每個預設值只寫一次。`npm run check:config-surface` 執行 fleet guard（`dawn-config-surface`）；
  `prepublishOnly` 執行 build、測試及該 guard。

## 來源

Theme CSS 衍生自 `@astryxdesign/theme-neutral@0.7.17`
（Astryx，MIT — 見 NOTICE）。Dawn override 數值屬 Dawn Studio 所有
（Apache-2.0，見 LICENSE）。Astryx 是 Meta Platforms, Inc. 的商標；
本 package 為獨立作品，並未獲 Meta 認可或背書。
