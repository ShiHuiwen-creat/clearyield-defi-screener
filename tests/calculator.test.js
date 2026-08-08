import test from 'node:test';
import assert from 'node:assert/strict';

import { ValidationError, calculateOpportunity } from '../src/calculator.js';

const safe = {
  principal: 10_000,
  apr: 12,
  days: 365,
  gas: 20,
  slippage: 0.1,
  riskReserve: 0.2,
  protocolRisk: 1,
  assetRisk: 1,
  liquidityRisk: 1,
};

test('calculates simple APR yield for the holding period', () => {
  const result = calculateOpportunity(safe);

  assert.equal(result.grossYield, 1_200);
});

test('deducts gas, slippage and reserve from gross yield', () => {
  const result = calculateOpportunity(safe);

  assert.equal(result.slippageCost, 10);
  assert.equal(result.riskReserveCost, 20);
  assert.equal(result.totalCost, 50);
  assert.equal(result.netProfit, 1_150);
  assert.equal(result.netRoi, 11.5);
  assert.ok(Math.abs(result.breakEvenDays - 15.2083333333) < 1e-10);
});

test('weights the three risk dimensions into a 100-point score', () => {
  const result = calculateOpportunity({
    ...safe,
    protocolRisk: 2,
    assetRisk: 2,
    liquidityRisk: 2,
  });

  assert.equal(result.riskScore, 75);
});

test('allows a small test only when all gates pass', () => {
  const result = calculateOpportunity(safe);

  assert.equal(result.riskScore, 100);
  assert.equal(result.action, 'small-test');
  assert.deepEqual(result.reasons, ['通过成本和风险门槛，仍需人工尽调']);
});

test('zero APR cannot break even and skips', () => {
  const result = calculateOpportunity({ ...safe, apr: 0 });

  assert.equal(result.breakEvenDays, null);
  assert.equal(result.action, 'skip');
});

test('high costs skip a negative result', () => {
  const result = calculateOpportunity({ ...safe, days: 7, gas: 100 });

  assert.equal(result.action, 'skip');
  assert.deepEqual(result.reasons, ['预计净收益不为正']);
});

test('a risk level of four skips even with positive profit', () => {
  const result = calculateOpportunity({ ...safe, protocolRisk: 4 });

  assert.equal(result.action, 'skip');
  assert.deepEqual(result.reasons, ['风险超过筛选上限']);
});

test('a score below 60 skips when no risk level reaches four', () => {
  const result = calculateOpportunity({
    ...safe,
    protocolRisk: 3,
    assetRisk: 3,
    liquidityRisk: 3,
  });

  assert.equal(result.riskScore, 50);
  assert.equal(result.action, 'skip');
});

test('positive but low ROI observes', () => {
  const result = calculateOpportunity({ ...safe, apr: 0.9 });

  assert.equal(result.action, 'observe');
  assert.deepEqual(result.reasons, ['回报或风险尚未达到小额测试门槛']);
});

test('a score below 80 observes when profit gates pass', () => {
  const result = calculateOpportunity({
    ...safe,
    protocolRisk: 2,
    assetRisk: 2,
    liquidityRisk: 2,
  });

  assert.equal(result.riskScore, 75);
  assert.equal(result.action, 'observe');
});

test('rejects each value outside its documented bounds', () => {
  for (const [field, value] of [
    ['principal', 0],
    ['gas', -1],
    ['assetRisk', 6],
  ]) {
    assert.throws(
      () => calculateOpportunity({ ...safe, [field]: value }),
      (error) => error instanceof ValidationError && Boolean(error.errors[field]),
    );
  }
});

test('rejects fractional day and risk levels', () => {
  assert.throws(
    () => calculateOpportunity({ ...safe, days: 30.5, liquidityRisk: 1.5 }),
    (error) => error instanceof ValidationError
      && Boolean(error.errors.days)
      && Boolean(error.errors.liquidityRisk),
  );
});
