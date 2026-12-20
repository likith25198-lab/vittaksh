import fs from 'fs';
import os from 'os';
import path from 'path';
import { db } from '../src/db/store.js';
import {
  InfinityShowController,
  computeRoundResults,
} from '../src/engine/InfinityShowController.js';
import type { StockConfigDoc, StockSymbol } from '../src/types.js';

function assert(cond: unknown, msg: string): void {
  if (!cond) {
    console.error('FAIL:', msg);
    process.exit(1);
  }
  console.log('PASS:', msg);
}

async function run() {
  // Use isolated temp DB directory so live server/data is NEVER modified!
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vittaksh-test-'));
  process.env.MONGODB_URI = '';
  process.env.DB_FALLBACK = 'true';
  process.env.DATA_DIR = tmpDir;

  // Manually connect to isolated file store
  await db.connect();

  let fakeNow = Date.parse('2027-01-15T09:00:00.000Z');
  const advance = (sec: number) => {
    fakeNow += sec * 1000;
  };

  let sessionStatus = 'ready';
  let openCalls = 0;
  let closeCalls = 0;
  const stocks: StockConfigDoc[] = [
    { id: '1', symbol: 'GOOGLE', name: 'Google', shortName: 'Google', sector: 'Tech', color: '#3b82f6', order: 1, openingPrice: 1750, currentPrice: 1750, previousPrice: 1750, sessionHigh: 1750, sessionLow: 1750, frozen: false, mode: 'auto', direction: 'neutral', volatility: 'low', activeTarget: null, revision: 1, updatedAt: '' },
    { id: '2', symbol: 'FEDERALBNK', name: 'Federal Bank', shortName: 'Federal', sector: 'Bank', color: '#eab308', order: 2, openingPrice: 1550, currentPrice: 1550, previousPrice: 1550, sessionHigh: 1550, sessionLow: 1550, frozen: false, mode: 'auto', direction: 'neutral', volatility: 'low', activeTarget: null, revision: 1, updatedAt: '' },
    { id: '3', symbol: 'NVDA', name: 'NVIDIA', shortName: 'NVIDIA', sector: 'AI', color: '#22c55e', order: 3, openingPrice: 1950, currentPrice: 1950, previousPrice: 1950, sessionHigh: 1950, sessionLow: 1950, frozen: false, mode: 'auto', direction: 'neutral', volatility: 'low', activeTarget: null, revision: 1, updatedAt: '' },
    { id: '4', symbol: 'NTPC', name: 'NTPC', shortName: 'NTPC', sector: 'Energy', color: '#06b6d4', order: 4, openingPrice: 1650, currentPrice: 1650, previousPrice: 1650, sessionHigh: 1650, sessionLow: 1650, frozen: false, mode: 'auto', direction: 'neutral', volatility: 'low', activeTarget: null, revision: 1, updatedAt: '' },
    { id: '5', symbol: 'TATAMOTORS', name: 'Tata Motors', shortName: 'Tata', sector: 'Auto', color: '#a855f7', order: 5, openingPrice: 1850, currentPrice: 1850, previousPrice: 1850, sessionHigh: 1850, sessionLow: 1850, frozen: false, mode: 'auto', direction: 'neutral', volatility: 'low', activeTarget: null, revision: 1, updatedAt: '' },
  ];

  const ctrl = new InfinityShowController();
  ctrl.setClockForTesting(() => fakeNow);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mockIo = { to: () => ({ emit: () => undefined }) } as any;

  await ctrl.init(mockIo, {
    getStocks: () => stocks,
    getSessionId: () => 'test-session',
    getSessionStatus: () => sessionStatus,
    getSessionDurationSec: () => 300,
    getSessionRemainingSec: () => 300,
    openRoundMarket: async (_round, carry) => {
      openCalls += 1;
      sessionStatus = 'open';
      if (carry) {
        for (const s of stocks) {
          s.openingPrice = carry[s.symbol];
          s.currentPrice = carry[s.symbol];
        }
      }
    },
    pauseRoundMarket: async () => { sessionStatus = 'paused'; },
    resumeRoundMarket: async () => { sessionStatus = 'open'; },
    closeRoundMarket: async () => { closeCalls += 1; sessionStatus = 'closed'; },
    broadcastState: () => undefined,
    logActivity: async () => undefined,
  });

  // 1. Standby initial state
  let st = ctrl.getPublicState();
  assert(st.phase === 'standby' && st.currentRound === 0, 'Initial phase is standby');

  // 2. Start exact 180-second intro + duplicate click guard
  await ctrl.startThreeMinuteIntro('host', 180);
  await ctrl.startThreeMinuteIntro('host', 180); // duplicate click!
  st = ctrl.getPublicState();
  assert(st.phase === 'intro' && st.phaseDurationSec === 180, 'Exact 180s intro started once');

  // Hold/pause mid-intro freezes remaining clock
  advance(50);
  await ctrl.tick();
  assert(Math.round(ctrl.getDerivedRemainingSec()) === 130, '130s left after 50s elapsed');
  await ctrl.holdOrResume(true, 'host');
  advance(40); // paused time must NOT consume intro clock!
  await ctrl.tick();
  assert(Math.round(ctrl.getDerivedRemainingSec()) === 130, 'Paused intro did not advance timer');
  await ctrl.holdOrResume(false, 'host');

  // Advance to 173s elapsed (7s remaining) -> Power Stone enters focus INSIDE the 180s!
  advance(123);
  await ctrl.tick();
  st = ctrl.getPublicState();
  assert(st.phase === 'intro' && st.activeStoneId === 'power', 'Power Stone revealed inside final 7s of 180s');
  assert(Math.round(st.phaseRemainingSec) === 7, '7s remaining (no extra seconds added)');

  // Advance exact 7s -> Round 1 opens immediately at exactly 180s with single opening bell!
  advance(7);
  await ctrl.tick();
  st = ctrl.getPublicState();
  assert(st.phase === 'trading' && st.currentRound === 1, 'Round 1 opened at exact 180s');
  assert(openCalls === 1 && st.openingBellRoundIds.length === 1, 'Opening bell fired ONCE for Round 1');
  assert(st.acquiredStones.includes('power'), 'Power Stone acquired');

  // Test flat / tied calculation honestly
  const flatCalc = computeRoundResults(stocks, {
    GOOGLE: 1750, FEDERALBNK: 1550, NVDA: 1950, NTPC: 1650, TATAMOTORS: 1850,
  });
  assert(flatCalc.isAllFlat === true, 'All-flat round detected honestly');

  // Simulate price move in Round 1 with a tie for strongest
  stocks[0].currentPrice = 1925; // GOOGLE +10%
  stocks[2].currentPrice = 2145; // NVDA +10% (tied!)
  stocks[4].currentPrice = 1665; // TATAMOTORS -10%
  await ctrl.onMarketClosed('host');
  st = ctrl.getPublicState();
  assert(st.phase === 'intermission', 'Entered intermission after Round 1');
  assert(st.roundSnapshots[0].strongest.length === 2, 'Tied strongest performers handled honestly');
  assert(st.roundSnapshots[0].weakest[0].symbol === 'TATAMOTORS', 'Weakest performer correct');

  // Scheduled break countdown (90s) -> reveal runs inside FINAL 7s!
  await ctrl.startBreakCountdown(90, 'host');
  advance(83);
  await ctrl.tick();
  st = ctrl.getPublicState();
  assert(st.phase === 'reveal' && st.activeStoneId === 'space', 'Space Stone reveal started inside final 7s of break');
  advance(7);
  await ctrl.tick();
  st = ctrl.getPublicState();
  assert(st.phase === 'trading' && st.currentRound === 2, 'Round 2 opened cleanly at break end');
  assert(stocks[0].openingPrice === 1925, 'Round 1 closing price carried into Round 2 opening!');
  assert(st.eventOpeningPrices?.GOOGLE === 1750, 'Original Round 1 event opening price preserved!');

  // Duplicate open-next click during trading must be ignored
  await ctrl.openNextRound(false, 'host');
  assert(openCalls === 2, 'Duplicate open click ignored while trading');

  // Fast-forward Rounds 2..6
  for (let r = 2; r <= 6; r += 1) {
    stocks[1].currentPrice += 100;
    await ctrl.onMarketClosed('host');
    if (r < 6) {
      await ctrl.openNextRound(true, 'host'); // skip reveal for fast test
    }
  }
  st = ctrl.getPublicState();
  assert(st.phase === 'post_round_6', 'Round 6 closed -> post_round_6 hold with all 6 stones lit');
  assert(st.acquiredStones.length === 6, 'All 6 stones acquired');
  assert(st.roundSnapshots.length === 6, '6 immutable round snapshots saved');

  // Trigger Snap requires explicit confirmation
  let rejectedUnconfirmed = false;
  try {
    await ctrl.triggerSnap(false, 'host');
  } catch {
    rejectedUnconfirmed = true;
  }
  assert(rejectedUnconfirmed, 'Snap rejected without explicit confirmation');

  await ctrl.triggerSnap(true, 'host');
  st = ctrl.getPublicState();
  assert(st.phase === 'snap', 'Snap finale started');
  advance(14);
  await ctrl.tick();
  st = ctrl.getPublicState();
  assert(st.phase === 'results' && st.snapCompletedAt !== null, 'Snap transitioned cleanly to saved results');

  // Re-triggering Snap after completion MUST be ignored (no replay!)
  await ctrl.triggerSnap(true, 'host');
  assert(ctrl.getPublicState().phase === 'results', 'Snap does not replay after completion');
  assert(st.finalEventResults?.stocks.find((s) => s.symbol === 'FEDERALBNK')?.openingPrice === 1550, 'Event opening preserved in final results');

  // Return to standard dashboard preserves snapshots
  await ctrl.returnToStandardDashboard(false, 'host');
  assert(ctrl.getPublicState().enabled === false && ctrl.getPublicState().roundSnapshots.length === 6, 'Standard dashboard fallback preserves all data');

  // Isolated rehearsal mode does NOT affect live state
  const reh = ctrl.startRehearsal({ introDurationSec: 10, tradingDurationSec: 10, intermissionDurationSec: 10, revealDurationSec: 4 });
  assert(reh.active && reh.phase === 'intro', 'Rehearsal sandbox started');
  assert(ctrl.getPublicState().roundSnapshots.length === 6, 'Rehearsal completely isolated from live show state');
  ctrl.stopRehearsal();
  assert(ctrl.getRehearsalState() === null, 'Rehearsal stopped cleanly');

  ctrl.stopLoop();
  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.log('\nALL INFINITY EXCHANGE CONTROLLED-CLOCK TESTS PASSED! (closeCalls=' + closeCalls + ')');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
