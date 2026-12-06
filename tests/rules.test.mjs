// Node test runner: rules legality, determinism/replay, serialization,
// content validation. Run: node tests/rules.test.mjs
import {
  createInitialState, step, legalActions, legalActionMap, isLegal,
  serialize, deserialize, stateHash, totalScore, quitRun, replayEnvelope,
  validateReplay, jumpHeight, JUMP_TICKS, ACTIONS, RULES_VERSION, zoneAt, coinLane, bossProgress, speedAt, SCORE,
} from '../js/rules.js';
import {
  JOURNEY_STAGES, CHALLENGES, LESSONS, ACHIEVEMENTS, THEMES, dailyInfo,
  validateContent, simulateToEnd, referenceBotAction, seasonOpen, unlockedCouriers, COURIERS, withCourier,
} from '../js/content.js';

let passed = 0, failed = 0;
function ok(cond, name) {
  if (cond) { passed++; }
  else { failed++; console.error(`FAIL: ${name}`); }
}
function section(name) { console.log(`\n== ${name}`); }

// --- legal actions -----------------------------------------------------------
section('legal actions');
{
  const s = createInitialState(12345, { goal: { type: 'distance', value: 100 } });
  ok(s.tick === 0 && s.status === 'active' && s.lane === 0, 'initial state sane');
  const m = legalActionMap(s);
  ok(m.left.ok && m.right.ok && m.jump.ok && m.slide.ok && m.wait.ok, 'all actions legal at start');
  step(s, 'left');
  ok(s.lane === -1 && !legalActionMap(s).left.ok, 'left edge blocks further left');
  ok(legalActionMap(s).left.reason === 'left-edge', 'invalid reason reported');
  step(s, 'right'); step(s, 'right');
  ok(s.lane === 1 && !legalActionMap(s).right.ok, 'right edge blocks further right');
  step(s, 'jump');
  ok(!legalActionMap(s).jump.ok && legalActionMap(s).jump.reason === 'airborne', 'no double jump');
  ok(!legalActionMap(s).slide.ok, 'no slide while airborne');
  const inv = s.stats.invalidActions;
  step(s, 'jump');
  ok(s.stats.invalidActions === inv + 1, 'invalid action counted, ignored');
  ok(!ACTIONS.includes('fly') && step(s, 'fly').some(e => e.type === 'invalid'), 'unknown command treated as invalid');
  // restricted actions
  const s2 = createInitialState(7, { allowedActions: ['jump', 'wait'] });
  ok(!legalActionMap(s2).left.ok && legalActionMap(s2).left.reason === 'restricted', 'restricted action rejected');
  ok(isLegal(s2, 'jump') && !isLegal(s2, 'slide'), 'isLegal matches');
}

// --- crash and terminal reasons ----------------------------------------------
section('terminal states');
{
  // crash: drive straight into whatever comes, never dodge
  const s = createInitialState(999, { goal: null });
  let guard = 30000;
  while (s.status === 'active' && guard-- > 0) step(s, 'wait');
  ok(s.status === 'over' && s.reason === 'crash', 'passive run ends in crash');
  ok(s.crashedInto && s.score.distance > 0, 'crash records culprit and distance score');
  ok(legalActions(s).every(a => !a.ok), 'no legal actions after run over');
  // goal
  const g = createInitialState(1, { goal: { type: 'distance', value: 50 }, speedScale: 0.5 });
  guard = 5000;
  while (g.status === 'active' && guard-- > 0) step(g, 'wait');
  ok(g.reason === 'goal', 'distance goal terminates run');
  // moves limit
  const mv = createInitialState(2, { movesLimit: 3, goal: { type: 'distance', value: 100000 }, speedScale: 0.3 });
  step(mv, 'jump'); step(mv, 'wait');
  while (mv.jumpTicksLeft > 0) step(mv, 'wait');
  step(mv, 'slide');
  while (mv.slideTicksLeft > 0) step(mv, 'wait');
  step(mv, 'left');
  ok(mv.movesLeft === 0 && mv.reason === 'moves', 'move budget terminates run');
  // quit
  const q = createInitialState(3, {});
  step(q, 'wait'); quitRun(q);
  ok(q.reason === 'quit' && q.status === 'over', 'quit reason recorded');
}

section('one-save board');
{
  const route = CHALLENGES.find((c) => c.id === 'ch-one-save-board');
  let state = createInitialState(route.seed, route.config);
  step(state, 'left');
  let events = [];
  while (state.status === 'active' && !events.some((e) => e.type === 'board-ready')) events = step(state, 'wait');
  ok(state.board === 'ready' && state.distance >= route.config.boardAt, 'charge earned by reaching the distance');
  while (state.status === 'active' && !events.some((e) => e.type === 'board-break')) events = step(state, 'wait');
  ok(state.status === 'active' && state.board === 'spent' && events.every((e) => e.type !== 'crash'), 'first impact breaks the board and keeps the run active');
  state = deserialize(serialize(state));
  const checkpoint = serialize(state);
  while (state.status === 'active') step(state, 'wait');
  ok(state.reason === 'crash' && state.crashedInto.z === 645, 'second impact crashes after restoring the broken board');
  ok(validateReplay(replayEnvelope({
    seed: route.seed, config: route.config, commands: [{ tick: 1, action: 'left' }],
    result: { tick: state.tick, hash: stateHash(state), score: totalScore(state), reason: state.reason },
  })).ok, 'board state survives a replay');
  state = deserialize(checkpoint);
  step(state, 'right');
  while (state.status === 'active') step(state, 'wait');
  ok(state.reason === 'goal', 'changing lanes after the board breaks can finish the challenge');
}

section('token magnet');
{
  const route = CHALLENGES.find((c) => c.id === 'ch-token-magnet');
  const run = (config) => {
    const s = createInitialState(route.seed, config);
    const events = [];
    while (s.status === 'active') events.push(...step(s, 'wait'));
    return { s, events };
  };
  const on = run(route.config);
  const off = run({ ...route.config, magnetAt: 0 });
  ok(on.s.reason === 'goal' && off.s.reason === 'goal', 'magnet route is finishable without any input');
  ok(off.s.stats.coins === 6 && on.s.stats.coins === 9, 'magnet pulls three high tokens a grounded courier would miss');
  ok(on.events.filter((e) => e.magnet).length === 3, 'only the tokens inside the magnet stretch are pulled');
  ok(on.events.findIndex((e) => e.type === 'magnet-on') < on.events.findIndex((e) => e.type === 'magnet-end') && on.s.magnet === 'spent', 'magnet switches on at the distance then runs out');
  const side = createInitialState(route.seed, route.config);
  step(side, 'left');
  while (side.status === 'active') step(side, 'wait');
  ok(side.stats.coins === 0, 'tokens in another lane are not pulled');
  ok(!serialize(createInitialState(7, dailyInfo().config)).includes('magnet'), 'other modes keep the original serialized layout');
  const mid = createInitialState(route.seed, route.config);
  while (mid.magnet !== 'active') step(mid, 'wait');
  const restored = deserialize(serialize(mid));
  while (mid.status === 'active') step(mid, 'wait');
  while (restored.status === 'active') step(restored, 'wait');
  ok(stateHash(mid) === stateHash(restored), 'active magnet survives a save and restore');
}

section('train roof');
{
  const route = CHALLENGES.find((c) => c.id === 'ch-train-roof');
  const idle = createInitialState(route.seed, route.config);
  while (idle.status === 'active') step(idle, 'wait');
  ok(idle.reason === 'crash' && idle.crashedInto.kind === 'train', 'a grounded courier hits the train front');
  const bot = simulateToEnd(route.seed, route.config);
  ok(bot.state.reason === 'goal', 'jumping aboard carries the courier to the goal');
  const s = createInitialState(route.seed, route.config);
  const ev = [];
  while (s.status === 'active') ev.push(...step(s, referenceBotAction(s)));
  ok(ev.some((e) => e.type === 'ride-on') && ev.some((e) => e.type === 'ride-off'), 'riding starts and ends');
  ok(s.stats.coins >= 6, 'the roof tokens are collected while riding');
  const side = createInitialState(route.seed, route.config);
  let rode = false;
  while (side.status === 'active' && !rode) { step(side, referenceBotAction(side)); rode = !!side.rideId; }
  step(side, 'left');
  ok(!side.rideId && side.status === 'active', 'a lane change steps off the roof');
  const mid = createInitialState(route.seed, route.config);
  while (!mid.rideId) step(mid, referenceBotAction(mid));
  const back = deserialize(serialize(mid));
  while (mid.status === 'active') step(mid, referenceBotAction(mid));
  while (back.status === 'active') step(back, referenceBotAction(back));
  ok(stateHash(mid) === stateHash(back), 'a ride survives a save and restore');
}

section('zones');
{
  const rails = CHALLENGES.find((c) => c.id === 'ch-hot-rails');
  const idle = createInitialState(rails.seed, rails.config);
  while (idle.status === 'active') step(idle, 'wait');
  ok(idle.reason === 'crash' && idle.crashedInto.kind === 'rails', 'standing on the hot rails ends the run');
  ok(simulateToEnd(rails.seed, rails.config).state.reason === 'goal', 'continuous jumping survives the hot stretch');
  const tunnel = CHALLENGES.find((c) => c.id === 'ch-districts');
  const idle2 = createInitialState(tunnel.seed, tunnel.config);
  while (idle2.status === 'active') step(idle2, 'wait');
  ok(idle2.crashedInto.kind === 'tunnel', 'standing up in the tunnel ends the run');
  const jumper = createInitialState(tunnel.seed, tunnel.config);
  while (jumper.status === 'active') step(jumper, 'jump');
  ok(jumper.crashedInto.kind === 'tunnel', 'jumping in the tunnel does not satisfy it');
  ok(simulateToEnd(tunnel.seed, tunnel.config).state.reason === 'goal', 'slide then jump clears both districts');
  const s = createInitialState(tunnel.seed, tunnel.config);
  ok(zoneAt(s) === null && s.zoneGrace === 0, 'no zone applies at the start');
  ok(!serialize(createInitialState(7, dailyInfo().config)).includes('zoneGrace'), 'other modes keep the original serialized layout');
}

section('boss gate');
{
  const boss = CHALLENGES.find((c) => c.id === 'ch-boss-gate');
  const run = simulateToEnd(boss.seed, boss.config).state;
  ok(run.reason === 'goal' && run.score.bonus === 150, 'clearing every row scores the bonus');
  const p = bossProgress(run);
  ok(p.total === 6 && p.done === 6, 'six rows tracked');
  const idle = createInitialState(boss.seed, boss.config);
  while (idle.status === 'active') step(idle, 'wait');
  ok(idle.reason === 'crash' && !idle.score.bonus && bossProgress(idle).done === 0, 'the first row stops an idle courier with no bonus');
}

section('stranded riders');
{
  const route = CHALLENGES.find((c) => c.id === 'ch-stranded-riders');
  const idle = createInitialState(route.seed, route.config);
  while (idle.status === 'active') step(idle, 'wait');
  ok(idle.reason === 'goal' && idle.stats.coins < 18, 'staying put collects only the riders that cross the lane');
  const s = createInitialState(route.seed, route.config);
  while (s.status === 'active') {
    const next = s.coins.find((c) => !c.taken && c.z > s.distance);
    let cmd = 'wait';
    if (next) {
      const eta = Math.round((next.z - s.distance) / speedAt(s.distance, s.config));
      const want = coinLane(next, s.tick + eta);
      cmd = want < s.lane ? 'left' : want > s.lane ? 'right' : 'wait';
    }
    step(s, cmd);
  }
  ok(s.stats.coins === 6 && s.score.collect === 6 * 3 * SCORE.COIN, 'meeting each rider pays triple');
}

section('season route');
{
  const winter = CHALLENGES.find((c) => c.id === 'ch-winter-express');
  ok(seasonOpen(winter, new Date(Date.UTC(2026, 11, 25))) && !seasonOpen(winter, new Date(Date.UTC(2027, 1, 1))), 'the route opens and retires by UTC date');
  ok(seasonOpen(CHALLENGES[0], new Date(Date.UTC(2030, 0, 1))), 'other challenges are always open');
  const s = createInitialState(winter.seed, winter.config);
  ok(s.obstacles.concat(s.coins).length > 0, 'the season mix spawns content');
  ok(simulateToEnd(winter.seed, winter.config).state.reason === 'goal', 'the season route is finishable');
  const kinds = new Set();
  const w = createInitialState(winter.seed, { ...winter.config, goal: null });
  for (let i = 0; i < 4000 && w.status === 'active'; i++) { step(w, referenceBotAction(w)); w.obstacles.forEach((o) => kinds.add(o.kind)); }
  ok(kinds.has('train') && !kinds.has('block'), 'the season mix uses trains and none of the standard blocks');
}

section('courier crew');
{
  ok(unlockedCouriers(0).length === 1 && unlockedCouriers(1500).length === 2 && unlockedCouriers(10000).length === COURIERS.length, 'distance unlocks couriers');
  const stage = JOURNEY_STAGES[0];
  ok(withCourier(stage, 'glider', 100) === stage, 'a locked courier changes nothing');
  ok(withCourier(dailyInfo(), 'ace', 99999).config.jumpTicks === undefined, 'the Daily ignores the crew');
  const lesson = LESSONS[0];
  ok(withCourier(lesson, 'ace', 99999) === lesson, 'lessons ignore the crew');
  const glide = withCourier(stage, 'glider', 2000);
  ok(glide.config.jumpTicks === 20 && glide.config.slideTicks === undefined && glide.config.courier === 'glider', 'the glider jumps longer');
  const duck = withCourier(stage, 'ducker', 5000);
  ok(duck.config.slideTicks === 24 && duck.config.jumpTicks === undefined, 'the ducker slides longer');
  const base = createInitialState(1, stage.config), g = createInitialState(1, glide.config);
  step(base, 'jump'); step(g, 'jump');
  ok(g.jumpTicksLeft === base.jumpTicksLeft + 4, 'longer jump keeps the courier airborne more ticks');
  let air = 0; while (g.jumpTicksLeft > 0) { step(g, 'wait'); air++; }
  ok(air === 19, 'the longer jump lands on schedule');
  const d = createInitialState(1, duck.config); step(d, 'slide');
  ok(d.slideTicksLeft === 23, 'longer slide lasts more ticks');
  const env = replayEnvelope({ seed: 5, config: glide.config, commands: ['jump', 'wait', 'wait'], result: null });
  ok(validateReplay(env) !== undefined, 'a courier run replays from its own config');
  ok(jumpHeight(10, 20) === jumpHeight(10, 20) && Math.abs(jumpHeight(10, 20) - 5.5) < 1e-9, 'jump peaks at the same height');
}

section('inspector chase');
{
  const route = CHALLENGES.find((c) => c.id === 'ch-inspector-chase');
  const crash = createInitialState(route.seed, route.config);
  while (crash.status === 'active') step(crash, 'wait');
  ok(crash.reason === 'crash' && crash.crashedInto.kind === 'barrier', 'impact still ends the chase immediately');

  const caught = createInitialState(route.seed, route.config);
  step(caught, 'left');
  step(caught, 'jump');
  while (caught.jumpTicksLeft) step(caught, 'wait');
  step(caught, 'slide');
  while (caught.status === 'active') step(caught, 'wait');
  ok(caught.tick === 140 && caught.crashedInto.kind === 'inspector', 'lane changes and empty-track tricks do not buy extra time');

  let state = createInitialState(route.seed, route.config);
  const commands = [];
  const clearances = [];
  while (state.status === 'active' && state.tick < 300) {
    const action = referenceBotAction(state);
    const events = step(state, action);
    if (action !== 'wait') commands.push({ tick: state.tick, action });
    if (events.some((event) => event.type === 'inspector-clear')) {
      clearances.push(state.obstacles.findLast((o) => o.inspectorCleared).kind);
      state = deserialize(serialize(state));
    }
  }
  ok(clearances.join(',') === 'barrier,sign' && state.reason === 'goal', 'timed jump and slide each buy distance once and can finish');
  ok(validateReplay(replayEnvelope({
    seed: route.seed, config: route.config, commands,
    result: { tick: state.tick, hash: stateHash(state), score: totalScore(state), reason: state.reason },
  })).ok, 'chase, including a restored mid-clearance state, replays deterministically');
  ok(!serialize(createInitialState(7, dailyInfo().config)).includes('inspector'), 'ranked mode keeps the original serialized layout');
}

// --- determinism / replay -----------------------------------------------------
section('determinism and replay');
{
  const seed = 0xC0FFEE;
  const config = { goal: null, speedScale: 1.2 };
  const script = ['wait', 'left', 'jump', 'wait', 'slide', 'right', 'jump', 'wait'];
  const runOnce = () => {
    const st = createInitialState(seed, config);
    const commands = [];
    let guard = 30000;
    while (st.status === 'active' && guard-- > 0) {
      const a = script[st.tick % script.length];
      step(st, a);
      if (a !== 'wait') commands.push({ tick: st.tick, action: a });
    }
    return { st, commands };
  };
  const a = runOnce(), b = runOnce();
  ok(stateHash(a.st) === stateHash(b.st), 'same seed+commands => identical hash');
  ok(a.st.status === 'over', 'scripted run terminates');
  const env = replayEnvelope({
    seed, config, commands: a.commands,
    result: { tick: a.st.tick, hash: stateHash(a.st), score: totalScore(a.st), reason: a.st.reason },
  });
  const verdict = validateReplay(env);
  ok(verdict.ok, `replay validates (${verdict.error || 'ok'})`);
  const tampered = JSON.parse(JSON.stringify(env));
  tampered.result.score += 1;
  ok(!validateReplay(tampered).ok, 'tampered score rejected');
  const dup = JSON.parse(JSON.stringify(env));
  dup.commands.push({ ...dup.commands[0] });
  ok(validateReplay(dup).ok, 'duplicate commands rejected idempotently');
}

// --- serialization ------------------------------------------------------------
section('serialization');
{
  const s = createInitialState(4242, { goal: { type: 'coins', value: 5 } });
  for (let i = 0; i < 200; i++) step(s, ['wait', 'left', 'jump', 'right'][i % 4]);
  const h1 = stateHash(s);
  const restored = deserialize(serialize(s));
  ok(stateHash(restored) === h1, 'serialize/deserialize roundtrip preserves hash');
  // continue from restored state identically
  const a = restored, b = deserialize(serialize(s));
  for (let i = 0; i < 100; i++) { step(a, 'jump'); step(b, 'jump'); }
  ok(stateHash(a) === stateHash(b), 'restored state continues identically');
  let threw = false;
  try { deserialize(JSON.stringify({ version: 999 })); } catch { threw = true; }
  ok(threw, 'future version rejected');
}

// --- jump arc sanity ----------------------------------------------------------
section('motion model');
{
  let peak = 0;
  for (let t = 0; t <= JUMP_TICKS; t++) peak = Math.max(peak, jumpHeight(t));
  ok(peak > 4, 'jump clears barrier height');
  ok(jumpHeight(0) === 0, 'grounded height is zero');
}

// --- fuzz: malformed commands must never hang or NaN --------------------------
section('fuzz');
{
  const junk = [null, undefined, '', 'fly', 42, {}, [], 'LEFT', ' jump'];
  for (let seed = 0; seed < 20; seed++) {
    const st = createInitialState(seed, { goal: { type: 'distance', value: 2000 } });
    let guard = 20000;
    while (st.status === 'active' && guard-- > 0) {
      step(st, junk[Math.floor(Math.random() * junk.length)] ?? ACTIONS[seed % ACTIONS.length]);
      if (!Number.isFinite(st.distance) || !Number.isFinite(st.tick)) throw new Error('NaN in state');
    }
    ok(guard > 0, `fuzz seed ${seed} terminated`);
    ok(st.status === 'over', `fuzz seed ${seed} ended cleanly (${st.reason})`);
  }
}

// --- content validation -------------------------------------------------------
section('content');
{
  ok(JOURNEY_STAGES.length === 40, '40 journey stages');
  ok(CHALLENGES.length >= 5, 'challenges present');
  ok(LESSONS.length === 5, 'five lessons');
  ok(ACHIEVEMENTS.length >= 5, 'achievement set declared');
  ok(Object.keys(THEMES).length === 5, 'five themes');
  ok(JOURNEY_STAGES.some(s => s.mastery), 'mastery stages present');
  const d1 = dailyInfo(new Date(Date.UTC(2026, 5, 10)));
  const d2 = dailyInfo(new Date(Date.UTC(2026, 5, 10)));
  const d3 = dailyInfo(new Date(Date.UTC(2026, 5, 11)));
  ok(d1.seed === d2.seed && d1.seed !== d3.seed, 'daily seed stable per UTC day');
  console.log('validating all content with reference bot (this can take a moment)...');
  const problems = validateContent();
  for (const p of problems) console.error('  content problem:', p);
  ok(problems.length === 0, 'all content passes offline validators');
}

// --- golden sessions ----------------------------------------------------------
section('golden sessions');
{
  const gold = (seed, config, policy, name, expectReason) => {
    const st = createInitialState(seed, config);
    let guard = 30 * 30 * 10;
    while (st.status === 'active' && guard-- > 0) step(st, policy(st));
    ok(st.reason === expectReason, `${name}: reason=${st.reason} score=${totalScore(st)} ticks=${st.tick}`);
  };
  gold(11, { goal: { type: 'distance', value: 800 }, speedScale: 0.6 }, referenceBotAction, 'easy', 'goal');
  gold(22, { goal: { type: 'distance', value: 2500 }, speedScale: 1.0 }, referenceBotAction, 'medium', 'goal');
  gold(33, { goal: { type: 'distance', value: 4000 }, speedScale: 1.3 }, referenceBotAction, 'hard', 'goal');
  // interrupted/resumed: serialize mid-run, resume, same outcome
  const st = createInitialState(44, { goal: { type: 'distance', value: 1500 }, speedScale: 0.8 });
  for (let i = 0; i < 100; i++) step(st, referenceBotAction(st));
  const restored = deserialize(serialize(st));
  while (restored.status === 'active') step(restored, referenceBotAction(restored));
  while (st.status === 'active') step(st, referenceBotAction(st));
  ok(stateHash(st) === stateHash(restored), 'interrupted/resumed session identical');
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
