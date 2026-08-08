import { ValidationError, calculateOpportunity } from './calculator.js';

const PRESETS = {
  conservative: {
    principal: 10_000,
    apr: 12,
    days: 365,
    gas: 20,
    slippage: 0.1,
    riskReserve: 0.2,
    protocolRisk: 1,
    assetRisk: 1,
    liquidityRisk: 1,
  },
  costly: {
    principal: 800,
    apr: 8,
    days: 30,
    gas: 55,
    slippage: 0.4,
    riskReserve: 0.5,
    protocolRisk: 2,
    assetRisk: 2,
    liquidityRisk: 2,
  },
  risky: {
    principal: 3_000,
    apr: 180,
    days: 90,
    gas: 8,
    slippage: 2,
    riskReserve: 12,
    protocolRisk: 4,
    assetRisk: 5,
    liquidityRisk: 4,
  },
};

const form = document.querySelector('#calculator-form');
const results = document.querySelector('#results');
const money = new Intl.NumberFormat('zh-CN', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const actionLabels = {
  skip: '跳过',
  observe: '观察',
  'small-test': '小额测试',
};

function fillForm(values) {
  for (const [name, value] of Object.entries(values)) {
    form.elements[name].value = value;
  }
}

function clearErrors() {
  document.querySelector('#error-summary').textContent = '';
  document.querySelectorAll('[data-error]').forEach((node) => {
    node.textContent = '';
  });
}

function setPresetState(activePreset) {
  document.querySelectorAll('[data-preset]').forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.preset === activePreset));
  });
}

function render(value) {
  document.querySelector('#grossYield').textContent = money.format(value.grossYield);
  document.querySelector('#totalCost').textContent = money.format(value.totalCost);
  document.querySelector('#netProfit').textContent = money.format(value.netProfit);
  document.querySelector('#netRoi').textContent = `本金净回报 ${value.netRoi.toFixed(2)}%`;
  document.querySelector('#breakEvenDays').textContent = value.breakEvenDays === null
    ? '无法达到'
    : `${value.breakEvenDays.toFixed(1)} 天`;
  document.querySelector('#riskScore').textContent = `${value.riskScore.toFixed(0)} / 100`;
  document.querySelector('#gasCost').textContent = money.format(value.gasCost);
  document.querySelector('#slippageCost').textContent = money.format(value.slippageCost);
  document.querySelector('#riskReserveCost').textContent = money.format(value.riskReserveCost);
  document.querySelector('#action').textContent = actionLabels[value.action];
  document.querySelector('#action-badge').textContent = actionLabels[value.action];
  document.querySelector('#reason').textContent = value.reasons.join('；');
  results.dataset.action = value.action;
}

function calculate() {
  clearErrors();
  const input = Object.fromEntries(
    [...new FormData(form)].map(([key, value]) => [key, Number(value)]),
  );

  try {
    render({ ...calculateOpportunity(input), gasCost: input.gas });
  } catch (error) {
    if (!(error instanceof ValidationError)) {
      throw error;
    }

    document.querySelector('#error-summary').textContent = '请修正标出的输入。';
    for (const [field, message] of Object.entries(error.errors)) {
      document.querySelector(`[data-error="${field}"]`).textContent = message;
    }
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  setPresetState(null);
  calculate();
});

document.querySelectorAll('[data-preset]').forEach((button) => {
  button.addEventListener('click', () => {
    fillForm(PRESETS[button.dataset.preset]);
    setPresetState(button.dataset.preset);
    calculate();
  });
});

fillForm(PRESETS.conservative);
setPresetState('conservative');
calculate();
