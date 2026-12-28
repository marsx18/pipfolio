const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const sourcePath = path.join(__dirname, '..', 'src', 'utils', 'setupDetector.ts');
const source = fs.readFileSync(sourcePath, 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const detectorModule = { exports: {} };
new Function('module', 'exports', compiled)(detectorModule, detectorModule.exports);
const {
  getHistorySetupStatus,
  setupEntryFilled,
  setupStopHit,
  setupTargetHit,
} = detectorModule.exports;

function setup(overrides = {}) {
  return {
    id: 'test-setup',
    direction: 'BUY',
    method: 'FVG',
    timeframe: 'M5',
    entry: 100,
    sl: 95,
    initialSl: 95,
    tp1: 107.5,
    tp2: 112.5,
    tp3: 117.5,
    confluence: { htfBias: true, freshZone: true, killzone: false, rrAtLeast2: true, newsClear: false },
    status: 'CUT LOSS',
    createdAt: 1,
    ...overrides,
  };
}

test('history labels zero-R and legacy entry-stop outcomes as breakeven, but keeps losses red', () => {
  assert.equal(getHistorySetupStatus(setup({ resultR: 0 })), 'BREAKEVEN');
  assert.equal(getHistorySetupStatus(setup({ resultR: undefined, sl: 100.04 })), 'BREAKEVEN');
  assert.equal(getHistorySetupStatus(setup({ resultR: -1, sl: 100 })), 'CUT LOSS');
});

test('BUY entry is tested on ask OHLC while BUY exits use bid OHLC', () => {
  const buy = setup({ direction: 'BUY' });
  const candle = { time: 2, open: 100, high: 101, low: 99.7, close: 100 };
  assert.equal(setupEntryFilled({ ...buy, entry: 100 }, { ...candle, low: 99.71 }), false);
  assert.equal(setupEntryFilled({ ...buy, entry: 100 }, candle), true);
  assert.equal(setupStopHit(buy, { ...candle, low: 95 }), true);
  assert.equal(setupStopHit(buy, { ...candle, low: 95.01 }), false);
  assert.equal(setupTargetHit(buy, { ...candle, high: 107.5 }, buy.tp1), true);
});

test('SELL entry is tested on bid OHLC while SELL exits use ask OHLC', () => {
  const sell = setup({ direction: 'SELL', entry: 100, sl: 105, tp1: 92.5 });
  const candle = { time: 2, open: 100, high: 104.7, low: 99, close: 100 };
  assert.equal(setupEntryFilled(sell, candle), true);
  assert.equal(setupStopHit(sell, { ...candle, high: 104.7 }, 105), true);
  assert.equal(setupStopHit(sell, { ...candle, high: 104.69 }, 105), false);
  assert.equal(setupTargetHit(sell, { ...candle, low: 92.2 }, sell.tp1), true);
  assert.equal(setupTargetHit(sell, { ...candle, low: 92.21 }, sell.tp1), false);
});
