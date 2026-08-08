# DeFi Yield Screener Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a local, wallet-free Chinese DeFi yield screener that calculates costs and risk before suggesting skip, observe, or small test.

**Architecture:** Keep financial rules in a pure ES module and browser behavior in a separate DOM adapter. Serve one static page locally; use Node.js built-in tests so the project has no third-party runtime or test dependencies.

**Tech Stack:** HTML5, CSS3, JavaScript ES modules, Node.js 18+ built-in test runner, Python 3 static server.

## Global Constraints

- Do not connect a wallet, process keys, make network requests, execute trades, or persist user input.
- Use simple APR without compounding.
- Accept principal from USD 1 to 1,000,000; APR from 0% to 1,000%; holding days from 1 to 3,650; gas from USD 0 to 100,000; slippage and risk reserve from 0% to 100%; and integer risk levels from 1 to 5.
- Use protocol, asset, and liquidity risk weights of 40%, 35%, and 25%.
- Apply decision rules in this order: non-positive net profit skips; any risk level at least 4 or score below 60 skips; otherwise score below 80, net ROI below 0.5%, or break-even after the holding period observes; all remaining cases allow a small test.
- Label every preset as educational sample data, never as a live opportunity or guaranteed return.
- Keep the site local as requested; no hosting or framework initializer.

---

### Task 1: Tested financial calculation engine

**Files:**
- Create: `package.json`
- Create: `tests/calculator.test.js`
- Create: `src/calculator.js`

**Interfaces:**
- Consumes: an object with numeric `principal`, `apr`, `days`, `gas`, `slippage`, `riskReserve`, `protocolRisk`, `assetRisk`, and `liquidityRisk` fields.
- Produces: `calculateOpportunity(input)` returning `grossYield`, `slippageCost`, `riskReserveCost`, `totalCost`, `netProfit`, `netRoi`, `breakEvenDays`, `riskScore`, `action`, and `reasons`; throws `ValidationError` with a field-keyed `errors` object.

- [x] **Step 1: Add the package manifest and failing behavior tests**

Create `package.json`:

```json
{
  "name": "defi-yield-screener-demo",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "node --test",
    "start": "python3 -m http.server 4173"
  }
}
```

Create `tests/calculator.test.js` with real calls and no mocks:

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { ValidationError, calculateOpportunity } from '../src/calculator.js';

const safe = {
  principal: 10000,
  apr: 12,
  days: 365,
  gas: 20,
  slippage: 0.1,
  riskReserve: 0.2,
  protocolRisk: 1,
  assetRisk: 1,
  liquidityRisk: 1
};

test('calculates simple APR yield for the holding period', () => {
  const result = calculateOpportunity(safe);
  assert.equal(result.grossYield, 1200);
});

test('deducts gas, slippage and reserve from gross yield', () => {
  const result = calculateOpportunity(safe);
  assert.equal(result.totalCost, 50);
  assert.equal(result.netProfit, 1150);
  assert.equal(result.netRoi, 11.5);
  assert.equal(result.breakEvenDays, 15.208333333333334);
});

test('weights the three risk dimensions into a 100-point score', () => {
  const result = calculateOpportunity({ ...safe, protocolRisk: 2, assetRisk: 2, liquidityRisk: 2 });
  assert.equal(result.riskScore, 75);
});

test('allows a small test only when all gates pass', () => {
  const result = calculateOpportunity(safe);
  assert.equal(result.riskScore, 100);
  assert.equal(result.action, 'small-test');
});

test('zero APR cannot break even and skips', () => {
  const result = calculateOpportunity({ ...safe, apr: 0 });
  assert.equal(result.breakEvenDays, null);
  assert.equal(result.action, 'skip');
});

test('high costs skip a negative result', () => {
  assert.equal(calculateOpportunity({ ...safe, days: 7, gas: 100 }).action, 'skip');
});

test('a risk level of four skips even with positive profit', () => {
  assert.equal(calculateOpportunity({ ...safe, protocolRisk: 4 }).action, 'skip');
});

test('a score below 60 skips when no risk level reaches four', () => {
  const result = calculateOpportunity({ ...safe, protocolRisk: 3, assetRisk: 3, liquidityRisk: 3 });
  assert.equal(result.riskScore, 50);
  assert.equal(result.action, 'skip');
});

test('positive but low ROI observes', () => {
  assert.equal(calculateOpportunity({ ...safe, apr: 0.9 }).action, 'observe');
});

test('a score below 80 observes when profit gates pass', () => {
  const result = calculateOpportunity({ ...safe, protocolRisk: 2, assetRisk: 2, liquidityRisk: 2 });
  assert.equal(result.riskScore, 75);
  assert.equal(result.action, 'observe');
});

test('rejects each value outside its documented bounds', () => {
  for (const [field, value] of [['principal', 0], ['gas', -1], ['assetRisk', 6]]) {
    assert.throws(() => calculateOpportunity({ ...safe, [field]: value }), (error) => error instanceof ValidationError && Boolean(error.errors[field]));
  }
});

test('rejects fractional day and risk levels', () => {
  assert.throws(() => calculateOpportunity({ ...safe, days: 30.5, liquidityRisk: 1.5 }), (error) => error instanceof ValidationError && Boolean(error.errors.days) && Boolean(error.errors.liquidityRisk));
});
```

- [x] **Step 2: Run tests and verify the missing module failure**

Run: `npm test`

Expected: FAIL because `src/calculator.js` does not exist.

- [x] **Step 3: Implement the minimal calculation module**

Create `src/calculator.js` with:

```js
const LIMITS = {
  principal: [1, 1_000_000], apr: [0, 1_000], days: [1, 3_650],
  gas: [0, 100_000], slippage: [0, 100], riskReserve: [0, 100],
  protocolRisk: [1, 5], assetRisk: [1, 5], liquidityRisk: [1, 5]
};
const INTEGER_FIELDS = new Set(['days', 'protocolRisk', 'assetRisk', 'liquidityRisk']);

export class ValidationError extends Error {
  constructor(errors) {
    super('请检查输入');
    this.name = 'ValidationError';
    this.errors = errors;
  }
}

function validate(input) {
  const errors = {};
  for (const [field, [min, max]] of Object.entries(LIMITS)) {
    const value = input[field];
    if (!Number.isFinite(value) || value < min || value > max || (INTEGER_FIELDS.has(field) && !Number.isInteger(value))) {
      errors[field] = `请输入 ${min}–${max}${INTEGER_FIELDS.has(field) ? ' 的整数' : ''}`;
    }
  }
  if (Object.keys(errors).length) throw new ValidationError(errors);
}

export function calculateOpportunity(input) {
  validate(input);
  const grossYield = input.principal * (input.apr / 100) * (input.days / 365);
  const slippageCost = input.principal * (input.slippage / 100);
  const riskReserveCost = input.principal * (input.riskReserve / 100);
  const totalCost = input.gas + slippageCost + riskReserveCost;
  const netProfit = grossYield - totalCost;
  const netRoi = netProfit / input.principal * 100;
  const annualYield = input.principal * (input.apr / 100);
  const breakEvenDays = annualYield === 0 ? null : totalCost / annualYield * 365;
  const riskScore = 100
    - (input.protocolRisk - 1) / 4 * 40
    - (input.assetRisk - 1) / 4 * 35
    - (input.liquidityRisk - 1) / 4 * 25;
  const highRisk = input.protocolRisk >= 4 || input.assetRisk >= 4 || input.liquidityRisk >= 4 || riskScore < 60;
  let action = 'small-test';
  const reasons = [];
  if (netProfit <= 0) { action = 'skip'; reasons.push('预计净收益不为正'); }
  else if (highRisk) { action = 'skip'; reasons.push('风险超过筛选上限'); }
  else if (riskScore < 80 || netRoi < 0.5 || breakEvenDays > input.days) {
    action = 'observe'; reasons.push('回报或风险尚未达到小额测试门槛');
  } else reasons.push('通过成本和风险门槛，仍需人工尽调');
  return { grossYield, slippageCost, riskReserveCost, totalCost, netProfit, netRoi, breakEvenDays, riskScore, action, reasons };
}
```

- [x] **Step 4: Run tests and verify all engine behaviors pass**

Run: `npm test`

Expected: 12 tests pass, 0 fail.

- [x] **Step 5: Commit the engine**

```bash
git add package.json src/calculator.js tests/calculator.test.js
git commit -m "feat: add tested yield screening rules"
```

### Task 2: Responsive local interface

**Files:**
- Create: `index.html`
- Create: `styles.css`
- Create: `src/app.js`

**Interfaces:**
- Consumes: `calculateOpportunity(input)` and `ValidationError` from `src/calculator.js`.
- Produces: a form with field names matching the calculator input, preset buttons carrying a `data-preset` key, an error summary, metric output elements, and an action panel.

- [x] **Step 1: Verify the page is absent before implementation**

Run `npm start`, then in another shell run `curl --fail http://127.0.0.1:4173/index.html`.

Expected: FAIL with HTTP 404 because the product page does not exist. Stop this first server with `Ctrl+C` after observing the failure.

- [x] **Step 2: Build the complete page**

Create `index.html` around this exact interface contract (repeat the labeled number field pattern for all six financial values and use five numbered options in every risk select):

```html
<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>DeFi 收益筛选器</title><link rel="stylesheet" href="styles.css">
</head>
<body>
  <div class="shell">
    <header class="hero"><p class="eyebrow">WALLET-FREE · LOCAL DEMO</p><h1>先算清，再上链。</h1><p>把 APR 拆成真实成本、风险缓冲和退出门槛。</p></header>
    <main class="workspace">
      <section class="panel" aria-labelledby="input-title">
        <h2 id="input-title">机会参数</h2>
        <div class="presets" aria-label="教学预设"><button type="button" data-preset="conservative">低成本示例</button><button type="button" data-preset="costly">高 Gas 示例</button><button type="button" data-preset="risky">高风险示例</button></div>
        <form id="calculator-form" novalidate>
          <div class="field-grid">
            <label>本金（USD）<input name="principal" type="number" min="1" max="1000000" required><small data-error="principal"></small></label>
            <label>APR（%）<input name="apr" type="number" min="0" max="1000" step="0.01" required><small data-error="apr"></small></label>
            <label>持有天数<input name="days" type="number" min="1" max="3650" step="1" required><small data-error="days"></small></label>
            <label>Gas 成本（USD）<input name="gas" type="number" min="0" max="100000" step="0.01" required><small data-error="gas"></small></label>
            <label>滑点（%）<input name="slippage" type="number" min="0" max="100" step="0.01" required><small data-error="slippage"></small></label>
            <label>风险准备金（%）<input name="riskReserve" type="number" min="0" max="100" step="0.01" required><small data-error="riskReserve"></small></label>
          </div>
          <div class="risk-grid">
            <label>协议风险<select name="protocolRisk"><option value="1">1 · 低</option><option value="2">2</option><option value="3">3</option><option value="4">4</option><option value="5">5 · 高</option></select><small data-error="protocolRisk"></small></label>
            <label>资产风险<select name="assetRisk"><option value="1">1 · 低</option><option value="2">2</option><option value="3">3</option><option value="4">4</option><option value="5">5 · 高</option></select><small data-error="assetRisk"></small></label>
            <label>流动性风险<select name="liquidityRisk"><option value="1">1 · 低</option><option value="2">2</option><option value="3">3</option><option value="4">4</option><option value="5">5 · 高</option></select><small data-error="liquidityRisk"></small></label>
          </div>
          <div id="error-summary" role="alert"></div><button class="primary" type="submit">计算净收益</button>
        </form>
      </section>
      <section class="panel results" id="results" aria-live="polite">
        <div class="result-head"><div><p class="eyebrow">筛选结论</p><h2 id="action">等待计算</h2></div><span id="action-badge">—</span></div>
        <p id="reason">选择示例或填写参数。</p>
        <div class="metrics">
          <article><span>毛收益</span><strong id="grossYield">—</strong></article><article><span>总成本</span><strong id="totalCost">—</strong></article>
          <article><span>净收益</span><strong id="netProfit">—</strong></article><article><span>净收益率</span><strong id="netRoi">—</strong></article>
          <article><span>盈亏平衡</span><strong id="breakEvenDays">—</strong></article><article><span>风险分</span><strong id="riskScore">—</strong></article>
        </div>
        <aside class="disclaimer"><strong>仅供学习与筛选</strong><p>通过筛选不等于适合买入；本页不连接钱包，也不保证收益。</p></aside>
      </section>
    </main>
  </div><script type="module" src="src/app.js"></script>
</body></html>
```

Create `styles.css` using these concrete tokens and layouts:

```css
:root { --ink:#17211b; --paper:#f4f0e6; --panel:#fffdf7; --lime:#c8f169; --mint:#174f3f; --coral:#ef6a58; --muted:#68736c; --line:#d9ddcf; }
body { margin:0; color:var(--ink); background:var(--paper); font:16px/1.5 Inter, ui-sans-serif, system-ui, sans-serif; }
.shell { width:min(1180px, calc(100% - 32px)); margin:auto; padding:32px 0 56px; }
.workspace { display:grid; grid-template-columns:minmax(0,1.05fr) minmax(320px,.95fr); gap:24px; align-items:start; }
.panel { background:var(--panel); border:1px solid var(--line); border-radius:24px; padding:24px; box-shadow:0 18px 50px rgb(23 33 27 / .08); }
input, select, button { min-height:44px; font:inherit; }
button { cursor:pointer; }
@media (max-width:800px) { .workspace { grid-template-columns:1fr; } .shell { width:min(100% - 20px, 680px); padding-top:18px; } }
```

Extend the stylesheet with these concrete component rules:

```css
.hero { max-width:760px; margin-bottom:28px; } .hero h1 { margin:.1em 0; font-size:clamp(2.8rem,8vw,6.4rem); line-height:.93; letter-spacing:-.07em; }
.eyebrow { color:var(--mint); font-size:.75rem; font-weight:800; letter-spacing:.16em; } h2 { margin-top:0; }
.presets { display:flex; flex-wrap:wrap; gap:8px; margin:18px 0; } .presets button { border:1px solid var(--line); border-radius:999px; background:white; padding:0 14px; }
.field-grid,.risk-grid,.metrics { display:grid; gap:14px; } .field-grid { grid-template-columns:repeat(2,1fr); } .risk-grid { grid-template-columns:repeat(3,1fr); margin:18px 0; }
label { display:grid; gap:6px; font-weight:700; } input,select { box-sizing:border-box; width:100%; border:1px solid var(--line); border-radius:12px; background:white; padding:9px 11px; color:var(--ink); }
input:focus-visible,select:focus-visible,button:focus-visible { outline:3px solid var(--lime); outline-offset:2px; } small { min-height:1.2em; color:var(--coral); font-weight:500; }
.primary { width:100%; border:0; border-radius:14px; background:var(--ink); color:white; font-weight:800; } .primary:hover { background:var(--mint); }
.result-head { display:flex; justify-content:space-between; gap:18px; } #action-badge { align-self:start; border-radius:999px; background:var(--lime); padding:7px 11px; font-weight:800; }
.metrics { grid-template-columns:repeat(2,1fr); margin:24px 0; } .metrics article { border-top:1px solid var(--line); padding-top:14px; } .metrics span,.metrics strong { display:block; } .metrics span { color:var(--muted); } .metrics strong { margin-top:4px; font-size:1.45rem; }
.results[data-action="skip"] #action-badge { background:#ffd4cc; color:#7e2418; } .results[data-action="observe"] #action-badge { background:#ffe7a5; color:#674600; } .results[data-action="small-test"] #action-badge { background:var(--lime); color:var(--ink); }
.disclaimer { border-radius:16px; background:#edf3ea; padding:16px; } .disclaimer p { margin:.35em 0 0; } #error-summary:not(:empty) { margin-bottom:12px; color:var(--coral); }
@media (max-width:560px) { .field-grid,.risk-grid { grid-template-columns:1fr; } .metrics { grid-template-columns:1fr 1fr; } .panel { border-radius:18px; padding:18px; } }
```

Create `src/app.js` with this event flow:

```js
import { ValidationError, calculateOpportunity } from './calculator.js';
const PRESETS = {
  conservative: { principal:10000, apr:12, days:365, gas:20, slippage:.1, riskReserve:.2, protocolRisk:1, assetRisk:1, liquidityRisk:1 },
  costly: { principal:800, apr:8, days:30, gas:55, slippage:.4, riskReserve:.5, protocolRisk:2, assetRisk:2, liquidityRisk:2 },
  risky: { principal:3000, apr:180, days:90, gas:8, slippage:2, riskReserve:12, protocolRisk:4, assetRisk:5, liquidityRisk:4 }
};
const form = document.querySelector('#calculator-form');
const results = document.querySelector('#results');
const money = new Intl.NumberFormat('zh-CN', { style:'currency', currency:'USD' });
const labels = { skip:'跳过', observe:'观察', 'small-test':'小额测试' };
function fill(values) { for (const [name,value] of Object.entries(values)) form.elements[name].value = value; }
function clearErrors() { document.querySelector('#error-summary').textContent=''; document.querySelectorAll('[data-error]').forEach((node)=>node.textContent=''); }
function render(value) {
  for (const key of ['grossYield','totalCost','netProfit']) document.querySelector(`#${key}`).textContent=money.format(value[key]);
  document.querySelector('#netRoi').textContent=`${value.netRoi.toFixed(2)}%`;
  document.querySelector('#breakEvenDays').textContent=value.breakEvenDays===null?'无法达到':`${value.breakEvenDays.toFixed(1)} 天`;
  document.querySelector('#riskScore').textContent=`${value.riskScore.toFixed(0)} / 100`;
  document.querySelector('#action').textContent=labels[value.action]; document.querySelector('#action-badge').textContent=labels[value.action];
  document.querySelector('#reason').textContent=value.reasons.join('；'); results.dataset.action=value.action;
}
function calculate() {
  clearErrors();
  const input=Object.fromEntries([...new FormData(form)].map(([key,value])=>[key,Number(value)]));
  try { render(calculateOpportunity(input)); }
  catch (error) { if (!(error instanceof ValidationError)) throw error; document.querySelector('#error-summary').textContent='请修正标出的输入。'; for (const [field,message] of Object.entries(error.errors)) document.querySelector(`[data-error="${field}"]`).textContent=message; }
}
form.addEventListener('submit',(event)=>{ event.preventDefault(); calculate(); });
document.querySelectorAll('[data-preset]').forEach((button)=>button.addEventListener('click',()=>{ fill(PRESETS[button.dataset.preset]); calculate(); }));
fill(PRESETS.conservative); calculate();
```

- [x] **Step 3: Run tests and confirm the complete site loads over HTTP**

Run: `npm test`

Expected: 12 tests pass, 0 fail.

Run: `npm start`, then in another shell run `curl --fail http://127.0.0.1:4173/` and `curl --fail http://127.0.0.1:4173/src/app.js`.

Expected: both requests return HTTP 200 and non-empty source.

- [x] **Step 4: Commit the interface**

```bash
git add index.html styles.css src/app.js
git commit -m "feat: add responsive yield screener interface"
```

### Task 3: Operating guide and completion audit

**Files:**
- Create: `README.md`
- Modify: `docs/superpowers/plans/2026-08-08-defi-yield-screener.md`

**Interfaces:**
- Consumes: verified project commands and the exact rules from the approved design.
- Produces: a Chinese quick start, formula reference, five-stage learning route, due-diligence checklist, exit rules, and safety statement.

- [x] **Step 1: Write the operating guide**

Create `README.md` containing these exact runnable commands:

```bash
cd /Users/songbinbin/Documents/Web3
npm test
npm start
```

Create `README.md` with this complete content structure:

```markdown
# DeFi 收益筛选器 Demo
这是一个完全本地的教育工具，不连接钱包、不读取私钥、不执行交易，也不保证收益。
## 运行
```bash
cd /Users/songbinbin/Documents/Web3
npm test
npm start
```
打开 `http://localhost:4173`；按 `Ctrl+C` 停止服务器。无需安装 npm 依赖，也无需连接钱包。
## 获利公式
毛收益 = 本金 × (APR / 100) × (持有天数 / 365)。
净收益 = 毛收益 − Gas − 本金 × (滑点 / 100) − 本金 × (风险准备金比例 / 100)。
## 四条筛选规则
1. 净收益不为正：跳过。
2. 任一风险等级达到 4，或风险分低于 60：跳过。
3. 风险分低于 80、净收益率低于 0.5%，或持有期内无法回本：观察。
4. 其余情况：只进入小额测试，仍需人工尽调。
## 五阶段路线
1. 第一周零资金模拟，每天记录候选机会。
2. 第二周研究成熟协议，核对合约、审计、权限、TVL、资产和退出路径。
3. 只对通过筛选与人工调查的机会投入可承受完全损失的小额资金。
4. 入场前写明最大损失、持有期与退出条件；核心假设失效即退出，不加仓回本。
5. 每周按实际净收益复盘，完整计入 Gas、滑点、价格变化、税费和失败交易。
## 退出清单
净收益降至零、资产脱锚、协议暂停提款、管理员或预言机假设改变、退出流动性不足、达到预设最大损失，任一发生即执行预先计划的退出。
## 风险声明
APR 会变化，合约漏洞、市场波动、稳定币脱锚、流动性枯竭、预言机故障、监管和税务变化都可能导致亏损。示例数据不是实时市场机会，也不是投资建议。
```

- [x] **Step 2: Run the full verification suite**

Run: `npm test`

Expected: 12 tests pass, 0 fail.

Run: `git diff --check`

Expected: exit code 0 with no whitespace errors.

Run: `rg -n "ethereum\\.request|window\\.ethereum|WalletConnect|https?://" index.html styles.css src || true`

Expected: no matches.

- [x] **Step 3: Audit every explicit requirement**

Confirm from current files and fresh command output that the route is in `README.md`, the runnable project exists, local startup is documented and responds over HTTP, the profit formula and ordered decision rules match the design, automated tests cover every rule, and the site contains no wallet or remote dependency.

- [x] **Step 4: Mark completed plan checkboxes and commit documentation**

```bash
git add README.md docs/superpowers/plans/2026-08-08-defi-yield-screener.md
git commit -m "docs: add demo runbook and profit rules"
```
