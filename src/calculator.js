const LIMITS = {
  principal: [1, 1_000_000],
  apr: [0, 1_000],
  days: [1, 3_650],
  gas: [0, 100_000],
  slippage: [0, 100],
  riskReserve: [0, 100],
  protocolRisk: [1, 5],
  assetRisk: [1, 5],
  liquidityRisk: [1, 5],
};

const INTEGER_FIELDS = new Set([
  'days',
  'protocolRisk',
  'assetRisk',
  'liquidityRisk',
]);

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
    const isInvalid = !Number.isFinite(value)
      || value < min
      || value > max
      || (INTEGER_FIELDS.has(field) && !Number.isInteger(value));

    if (isInvalid) {
      errors[field] = `请输入 ${min}–${max}${INTEGER_FIELDS.has(field) ? ' 的整数' : ''}`;
    }
  }

  if (Object.keys(errors).length > 0) {
    throw new ValidationError(errors);
  }
}

export function calculateOpportunity(input) {
  validate(input);

  const grossYield = input.principal * (input.apr / 100) * (input.days / 365);
  const slippageCost = input.principal * (input.slippage / 100);
  const riskReserveCost = input.principal * (input.riskReserve / 100);
  const totalCost = input.gas + slippageCost + riskReserveCost;
  const netProfit = grossYield - totalCost;
  const netRoi = (netProfit / input.principal) * 100;
  const annualYield = input.principal * (input.apr / 100);
  const breakEvenDays = annualYield === 0
    ? null
    : (totalCost / annualYield) * 365;
  const riskScore = 100
    - ((input.protocolRisk - 1) / 4) * 40
    - ((input.assetRisk - 1) / 4) * 35
    - ((input.liquidityRisk - 1) / 4) * 25;
  const highRisk = input.protocolRisk >= 4
    || input.assetRisk >= 4
    || input.liquidityRisk >= 4
    || riskScore < 60;

  let action = 'small-test';
  const reasons = [];

  if (netProfit <= 0) {
    action = 'skip';
    reasons.push('预计净收益不为正');
  } else if (highRisk) {
    action = 'skip';
    reasons.push('风险超过筛选上限');
  } else if (
    riskScore < 80
    || netRoi < 0.5
    || breakEvenDays > input.days
  ) {
    action = 'observe';
    reasons.push('回报或风险尚未达到小额测试门槛');
  } else {
    reasons.push('通过成本和风险门槛，仍需人工尽调');
  }

  return {
    grossYield,
    slippageCost,
    riskReserveCost,
    totalCost,
    netProfit,
    netRoi,
    breakEvenDays,
    riskScore,
    action,
    reasons,
  };
}
