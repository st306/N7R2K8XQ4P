// Appraisal maths tests for Property Brain. Run from the repo root: node --test
// These read index.html and change nothing in it.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./extract');

const brain = load({
  consts: ['DEFAULT_APPRAISAL', 'ENGINE_REFURB_TIERS', 'EXIT_UPLIFT'],
  functions: ['numeric', 'lbttResidential', 'dealMetrics', 'refurbFromTier'],
});
const { numeric, lbttResidential, dealMetrics, refurbFromTier } = brain;
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.005, `${msg}: got ${a}, want ${b}`);

// A fully explicit model, so these cases do not move when the defaults do.
const MODEL = {
  refurb: 20000, contingencyPct: 10, professional: 1000,
  purchaseLegal: 1500, survey: 500, broker: 500,
  ltv: 75, ltvAsIsPct: 70, asIsValue: 0,
  interestRate: 12, months: 6, minInterestMonths: 0,
  arrangementPct: 2, exitPct: 1, lenderLegal: 1000, otherFinance: 0,
  monthlyHolding: 300,
  agentPct: 1.5, marketing: 0, saleLegal: 1200, staging: 0, otherSale: 0,
  ads: true, adsRate: 8,
  minProfit: 25000, minProfitPct: 0, minRoc: 20,
};

test('numeric reads money strings and rejects blanks', () => {
  assert.equal(numeric('£200,000'), 200000);
  assert.equal(numeric(1500.5), 1500.5);
  assert.equal(numeric(''), null);
  assert.equal(numeric(null), null);
});

test('LBTT residential bands (0/2/5/10/12% at 145k/250k/325k/750k)', () => {
  const cases = [
    [100000, 0], [145000, 0], [200000, 1100], [250000, 2100], [300000, 4600],
    [325000, 5850], [400000, 13350], [750000, 48350], [900000, 66350],
  ];
  for (const [price, tax] of cases) near(lbttResidential(price), tax, `LBTT on ${price}`);
  assert.equal(lbttResidential(-5), 0);
  near(lbttResidential('£200,000'), 1100, 'LBTT on a money string');
});

test('dealMetrics: worked example, checked by hand', () => {
  const d = dealMetrics(100000, 160000, MODEL, {});
  near(d.lbtt, 0, 'lbtt');
  near(d.ads, 8000, 'ads');
  near(d.purchaseFixed, 2500, 'purchaseFixed');
  near(d.loan, 75000, 'loan');
  near(d.interest, 4500, 'interest');
  near(d.finance, 7750, 'finance');
  near(d.holding, 1800, 'holding');
  near(d.saleCosts, 3600, 'saleCosts');
  near(d.works, 23000, 'works');
  near(d.totalCost, 146650, 'totalCost');
  near(d.profit, 13350, 'profit');
  near(d.cash, 68050, 'cash');
  near(d.roc, 13350 / 68050 * 100, 'roc');
  near(d.requiredProfit, 25000, 'requiredProfit');
  assert.equal(d.passes, false);
});

test('dealMetrics: passes only when profit and return on cash both clear', () => {
  assert.equal(dealMetrics(100000, 180000, MODEL, {}).passes, true);
  assert.equal(dealMetrics(100000, 180000, { ...MODEL, minRoc: 60 }, {}).passes, false);
  assert.equal(dealMetrics(100000, 180000, { ...MODEL, minProfitPct: 25 }, {}).passes, false);
});

test('dealMetrics: bridge loan is the lower of price LTV and as-is LTV', () => {
  near(dealMetrics(100000, 160000, { ...MODEL, asIsValue: 80000 }, {}).loan, 56000, 'as-is cap');
  near(dealMetrics(100000, 160000, { ...MODEL, asIsValue: 200000 }, {}).loan, 75000, 'price cap');
});

test('dealMetrics: ADS applies from 40,000 and only when switched on', () => {
  near(dealMetrics(39999, 0, MODEL, {}).ads, 0, 'below threshold');
  near(dealMetrics(40000, 0, MODEL, {}).ads, 3200, 'at threshold');
  near(dealMetrics(100000, 0, { ...MODEL, ads: false }, {}).ads, 0, 'switched off');
});

test('dealMetrics: stress adds delay, works overrun and rate', () => {
  const d = dealMetrics(100000, 160000, MODEL, { delayMonths: 2, worksPct: 10, ratePct: 1 });
  assert.equal(d.months, 8);
  near(d.works, 22000 + 2200 + 1000, 'works');
  near(d.interest, 75000 * 0.13 * (8 / 12), 'interest');
  near(d.holding, 2400, 'holding');
});

test('dealMetrics: minimum interest months is a floor', () => {
  assert.equal(dealMetrics(100000, 0, { ...MODEL, months: 2, minInterestMonths: 3 }, {}).months, 3);
});

test('refurb tiers', () => {
  assert.deepEqual(brain.ENGINE_REFURB_TIERS, { light: 13000, medium: 28000, heavy: 50000 });
  assert.equal(refurbFromTier('medium').amount, 28000);
  assert.equal(refurbFromTier('nonsense'), null);
});

// Change detectors. These fail whenever a standing assumption is edited. That
// is the point: update the expected value in the same commit, on purpose.
test('standing assumptions have not moved silently', () => {
  assert.equal(brain.EXIT_UPLIFT, 1.36);
  assert.deepEqual(brain.DEFAULT_APPRAISAL, {
    refurb: 28000, contingencyPct: 10, professional: 0, purchaseLegal: 1330, survey: 0,
    broker: 500, ltv: 90, ltvAsIsPct: 75, interestRate: 10.2, months: 4,
    minInterestMonths: 0, arrangementPct: 2, exitPct: 0, lenderLegal: 0, otherFinance: 0,
    monthlyHolding: 350, agentPct: 1.4, marketing: 0, saleLegal: 1250, staging: 0,
    otherSale: 660, ads: true, adsRate: 8, minProfit: 15000, minProfitPct: 0, minRoc: 15,
    openingBufferPct: 5, mvFloorPct: 65, mvFlagPct: 80, confidence: 'medium',
  });
});
