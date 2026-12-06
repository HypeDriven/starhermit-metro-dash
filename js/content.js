// Versioned content: themes, lessons, journey stages, challenges, dailies,
// achievements. All content is plain data with identifier, seed, initial
// config, goals, allowed mechanics, par values, tutorial flags, and theme.

import { fnv1a } from './rng.js';
import { N } from './lang.js';
import { createInitialState, step, totalScore, legalActionMap, speedAt, zoneAt, TICKS_PER_SECOND } from './rules.js';

export const CONTENT_VERSION = 1;

// ---------------------------------------------------------------------------
// Themes (five visual themes; colors are consumed by the render layer)
// ---------------------------------------------------------------------------

export const THEMES = {
  dawn: {
    id: 'dawn',
    label: N('Harbor Dawn'),
    skyTop: 0x2e3a67, skyBottom: 0xf2a56b, fog: 0xd98f6a,
    sun: 0xffd9a0, sunIntensity: 1.6, hemi: 0.7,
    building: 0x3b3f5c, window: 0xffd38a, ground: 0x4a4550, accent: 0xffb347,
    phaseOffset: 0.0,
  },
  day: {
    id: 'day',
    label: N('Civic Noon'),
    skyTop: 0x3f7fd0, skyBottom: 0xbfe3f2, fog: 0xa8c8d8,
    sun: 0xfff4d6, sunIntensity: 2.0, hemi: 0.9,
    building: 0x5a6b7d, window: 0xe8f4ff, ground: 0x5d6066, accent: 0x2f9e8f,
    phaseOffset: 0.3,
  },
  dusk: {
    id: 'dusk',
    label: N('Ember Dusk'),
    skyTop: 0x35255c, skyBottom: 0xe2614d, fog: 0xb06a6a,
    sun: 0xff9a5c, sunIntensity: 1.4, hemi: 0.6,
    building: 0x413553, window: 0xffc27a, ground: 0x4a4148, accent: 0xff7a59,
    phaseOffset: 0.6,
  },
  night: {
    id: 'night',
    label: N('Neon Night'),
    skyTop: 0x070b1e, skyBottom: 0x1b2440, fog: 0x141a30,
    sun: 0x9db4ff, sunIntensity: 0.7, hemi: 0.35,
    building: 0x1c2238, window: 0x7fe7ff, ground: 0x232636, accent: 0x7fe7ff,
    phaseOffset: 0.85,
  },
  mono: {
    id: 'mono',
    label: N('Monorail Mist'),
    skyTop: 0x46555e, skyBottom: 0x9db4b8, fog: 0x8aa0a4,
    sun: 0xf2f2e8, sunIntensity: 1.5, hemi: 0.8,
    building: 0x55666c, window: 0xfff2c8, ground: 0x525a58, accent: 0xd9f26b,
    phaseOffset: 0.45,
  },
};
export const THEME_IDS = Object.keys(THEMES);

// ---------------------------------------------------------------------------
// Learn mode — interactive lessons; each requires the player to perform the
// rule being taught. Scripted content keeps lessons identical for everyone.
// ---------------------------------------------------------------------------

function lessonScript(builders) {
  const script = [];
  for (const b of builders) script.push(...b);
  return script;
}
const barrierAt = (z, lane) => [{ z, lane, kind: 'barrier' }];
const signAt = (z, lane) => [{ z, lane, kind: 'sign' }];
const blockAt = (z, lane) => [{ z, lane, kind: 'block' }];
const coinLine = (z, lane, n = 4) => Array.from({ length: n }, (_, i) => ({ z: z + i * 10, lane, coin: true }));

const trainAt = (z, lane, depth = 60) => [{ z, lane, kind: 'train', depth }];
const roofCoins = (z, lane, n = 4) => Array.from({ length: n }, (_, i) => ({ z: z + i * 10, lane, coin: true, high: true }));
// A full-width row of one hazard: the boss's jump or slide tell.
const bossRow = (z, kind) => [-1, 0, 1].map((lane) => ({ z, lane, kind, boss: true }));
const rider = (z, path) => ({ z, lane: path[0], coin: true, rider: { path, period: 24 } });

export const LESSONS = [
  {
    id: 'learn-lanes',
    label: N('Lesson 1: Switch Lanes'),
    teaches: 'left/right',
    briefing: N('Trains own the rails — you own the gaps. Switch lanes to dodge the kiosks ahead.'),
    seed: fnv1a('lesson:lanes'),
    config: {
      goal: { type: 'actions', action: 'laneChange', value: 2 },
      speedScale: 0.55,
      script: lessonScript([
        blockAt(160, 0), // force a lane change from center
        coinLine(260, -1),
        blockAt(380, -1), blockAt(380, 1), // both sides blocked: change back to center
        coinLine(480, 0),
      ]),
    },
    par: { ticks: 30 * TICKS_PER_SECOND },
  },
  {
    id: 'learn-jump',
    label: N('Lesson 2: Jump'),
    teaches: 'jump',
    briefing: N('Track barriers are knee-high. Jump clears them — time it as you arrive.'),
    seed: fnv1a('lesson:jump'),
    config: {
      goal: { type: 'actions', action: 'jump', value: 3 },
      speedScale: 0.55,
      allowedActions: ['left', 'right', 'jump', 'wait'],
      script: lessonScript([
        barrierAt(160, 0), barrierAt(320, 0), barrierAt(480, 0),
        coinLine(640, 0),
      ]),
    },
    par: { ticks: 40 * TICKS_PER_SECOND },
  },
  {
    id: 'learn-slide',
    label: N('Lesson 3: Slide'),
    teaches: 'slide',
    briefing: N('Overhead signs hang low. Slide under them and pop back up running.'),
    seed: fnv1a('lesson:slide'),
    config: {
      goal: { type: 'actions', action: 'slide', value: 3 },
      speedScale: 0.55,
      allowedActions: ['left', 'right', 'slide', 'wait'],
      script: lessonScript([
        signAt(160, 0), signAt(320, 0), signAt(480, 0),
        coinLine(640, 0),
      ]),
    },
    par: { ticks: 40 * TICKS_PER_SECOND },
  },
  {
    id: 'learn-coins',
    label: N('Lesson 4: Collect'),
    teaches: 'coins',
    briefing: N('Metro tokens line the fastest routes. Ride the line and grab 6 of them.'),
    seed: fnv1a('lesson:coins'),
    config: {
      goal: { type: 'coins', value: 6 },
      speedScale: 0.6,
      script: lessonScript([
        coinLine(140, 0, 3), coinLine(260, -1, 4), coinLine(380, 1, 4),
        barrierAt(520, 1), coinLine(520, 0, 3),
      ]),
    },
    par: { ticks: 45 * TICKS_PER_SECOND },
  },
  {
    id: 'learn-combo',
    label: N('Lesson 5: Full Run'),
    teaches: 'combined',
    briefing: N('Everything at once: lanes, jumps, slides, tokens. Reach the marker.'),
    seed: fnv1a('lesson:combo'),
    config: {
      goal: { type: 'distance', value: 900 },
      speedScale: 0.7,
      script: lessonScript([
        barrierAt(160, 0), signAt(300, 0), blockAt(440, 0),
        coinLine(440, 1, 3), barrierAt(580, 1), signAt(700, 1),
        coinLine(820, 0, 4),
      ]),
    },
    par: { ticks: 45 * TICKS_PER_SECOND },
  },
];

// ---------------------------------------------------------------------------
// Journey — 40 authored stages. Mechanics layer in one at a time: introduce
// in isolation, combine with known mechanics, then a mastery stage.
// ---------------------------------------------------------------------------

function buildJourney() {
  const stages = [];
  const mechanics = [
    { key: 'barrier', label: N('Barriers'), at: 1 },
    { key: 'sign', label: N('Overhead signs'), at: 6 },
    { key: 'block', label: N('Kiosks (lane change only)'), at: 11 },
    { key: 'coins', label: N('Token routes'), at: 16 },
    { key: 'speed', label: N('Express speed'), at: 21 },
    { key: 'dense', label: N('Rush hour density'), at: 26 },
    { key: 'mixed', label: N('Mixed traffic'), at: 31 },
  ];
  for (let i = 1; i <= 40; i++) {
    const mastery = i % 5 === 0;
    const mech = mechanics.filter((m) => m.at <= i).map((m) => m.key);
    const tier = Math.floor((i - 1) / 5); // 0..7
    const speedScale = 0.6 + tier * 0.09 + (mastery ? 0.05 : 0);
    const goalDist = 700 + i * 90 + (mastery ? 300 : 0);
    const theme = THEME_IDS[tier % THEME_IDS.length];
    const newest = mechanics.filter((m) => m.at === i).map((m) => m.label);
    stages.push({
      id: `journey-${String(i).padStart(2, '0')}`,
      index: i,
      label: mastery ? `Stage ${i} — Mastery` : `Stage ${i}`,
      kind: 'journey',
      mastery,
      seed: fnv1a(`journey:v${CONTENT_VERSION}:${i}`),
      theme,
      introduces: newest,
      mechanics: mech,
      config: {
        goal: { type: 'distance', value: goalDist },
        speedScale,
      },
      par: {
        score: Math.floor(goalDist * 0.1 + goalDist / 60 * 10),
        ticks: Math.ceil(goalDist / (2.1 * speedScale)) + 120,
      },
      tutorial: i === 1,
    });
  }
  return stages;
}
export const JOURNEY_STAGES = buildJourney();

// ---------------------------------------------------------------------------
// Challenges — constrained goals
// ---------------------------------------------------------------------------

export const CHALLENGES = [
  {
    id: 'ch-inspector-chase',
    label: N('Inspector Chase'),
    kind: 'challenge',
    briefing: N('The inspector is gaining on you. Jump the barrier and slide under the sign to buy time.'),
    seed: fnv1a('challenge:inspector-chase'),
    theme: 'night',
    config: {
      goal: { type: 'distance', value: 430 },
      speedScale: 0.8,
      inspectorChase: true,
      script: [...barrierAt(132, 0), ...signAt(260, 0), ...coinLine(310, 0, 5)],
    },
    par: { score: 180 },
  },
  {
    id: 'ch-token-magnet',
    label: N('Token Magnet'),
    kind: 'challenge',
    briefing: N('Reach 300 units to switch the magnet on. It pulls in tokens in your lane, even high ones, for a short stretch.'),
    seed: fnv1a('challenge:token-magnet'),
    theme: 'day',
    config: {
      goal: { type: 'distance', value: 900 },
      speedScale: 0.8,
      magnetAt: 300,
      script: [
        ...coinLine(150, 0, 3),
        ...[420, 430, 440].map((z) => ({ z, lane: 0, coin: true, high: true })),
        ...[700, 710, 720].map((z) => ({ z, lane: 0, coin: true, high: true })),
        ...coinLine(820, 0, 3),
      ],
    },
    par: { score: 200 },
  },
  {
    id: 'ch-grounded',
    label: N('Grounded'),
    kind: 'challenge',
    briefing: N('No jumping allowed. Slide and weave 1600 units through the city.'),
    seed: fnv1a('challenge:grounded'),
    theme: 'dusk',
    config: {
      goal: { type: 'distance', value: 1600 },
      speedScale: 0.8,
      allowedActions: ['left', 'right', 'slide', 'wait'],
      noFullBlocks: false,
    },
    par: { score: 400 },
  },
  {
    id: 'ch-upright',
    label: N('Stay Upright'),
    kind: 'challenge',
    briefing: N('No sliding. Jump and dodge your way to 1600 units.'),
    seed: fnv1a('challenge:upright'),
    theme: 'day',
    config: {
      goal: { type: 'distance', value: 1600 },
      speedScale: 0.8,
      allowedActions: ['left', 'right', 'jump', 'wait'],
    },
    par: { score: 400 },
  },
  {
    id: 'ch-center-lock',
    label: N('Center Lock'),
    kind: 'challenge',
    briefing: N('Locked to the center lane — only jumps and slides. Kiosks are rerouted. Survive 1200 units.'),
    seed: fnv1a('challenge:center-lock'),
    theme: 'night',
    config: {
      goal: { type: 'distance', value: 1200 },
      speedScale: 0.75,
      allowedActions: ['jump', 'slide', 'wait'],
      noFullBlocks: true,
    },
    par: { score: 300 },
  },
  {
    id: 'ch-move-budget',
    label: N('Minimalist'),
    kind: 'challenge',
    briefing: N('Only 30 moves. Plan every one and reach 1400 units.'),
    seed: fnv1a('challenge:minimalist'),
    theme: 'mono',
    config: {
      goal: { type: 'distance', value: 1400 },
      speedScale: 0.7,
      movesLimit: 30,
      noFullBlocks: true,
    },
    par: { score: 320 },
  },
  {
    id: 'ch-express',
    label: N('Express Service'),
    kind: 'challenge',
    briefing: N('Double speed. Reach 2000 units without a scratch.'),
    seed: fnv1a('challenge:express'),
    theme: 'night',
    config: {
      goal: { type: 'distance', value: 2000 },
      speedScale: 1.5,
    },
    par: { score: 500 },
  },
  {
    id: 'ch-token-rush',
    label: N('Token Rush'),
    kind: 'challenge',
    briefing: N('Collect 25 tokens before the line runs out.'),
    seed: fnv1a('challenge:token-rush'),
    theme: 'dawn',
    config: {
      goal: { type: 'coins', value: 25 },
      speedScale: 0.9,
    },
    par: { score: 800 },
  },
  {
    id: 'ch-one-save-board',
    label: N('One-Save Board'),
    kind: 'challenge',
    briefing: N('Reach 420 units to earn a board charge. It breaks on impact and saves you once.'),
    seed: fnv1a('challenge:one-save-board'),
    theme: 'mono',
    config: {
      goal: { type: 'distance', value: 1000 },
      speedScale: 0.8,
      boardAt: 420,
      script: [
        ...blockAt(150, 0), ...coinLine(200, -1), ...coinLine(215, 1),
        ...coinLine(360, 0),
        ...blockAt(515, -1), ...blockAt(515, 1),
        ...blockAt(645, -1), ...blockAt(645, 1),
        ...signAt(775, -1), ...barrierAt(775, 1), ...coinLine(875, 0),
      ],
    },
    par: { score: 220 },
  },
  {
    id: 'ch-train-roof',
    label: N('Train Roof'),
    kind: 'challenge',
    briefing: N('Jump onto the train in your lane and ride its roof. Jump off sideways or ride it out.'),
    seed: fnv1a('challenge:train-roof'),
    theme: 'dusk',
    config: {
      goal: { type: 'distance', value: 560 },
      speedScale: 0.8,
      script: [...trainAt(230, 0, 80), ...roofCoins(205, 0, 6), ...barrierAt(400, 0), ...coinLine(470, 0, 4)],
    },
    par: { score: 200 },
  },
  {
    id: 'ch-hot-rails',
    label: N('Hot Rails'),
    kind: 'challenge',
    briefing: N('The rails are live. Keep jumping, or ride a train, until the live stretch ends.'),
    seed: fnv1a('challenge:hot-rails'),
    theme: 'night',
    config: {
      goal: { type: 'distance', value: 760 },
      speedScale: 0.8,
      zones: [{ from: 90, to: 640, verb: 'jump' }],
      script: [...trainAt(330, 1, 90), ...trainAt(480, -1, 70), ...roofCoins(300, 1, 6)],
    },
    par: { score: 180 },
  },
  {
    id: 'ch-districts',
    label: N('Under and Over'),
    kind: 'challenge',
    briefing: N('A low tunnel, then a raised walk. Keep sliding in the tunnel and keep jumping on the walk.'),
    seed: fnv1a('challenge:districts'),
    theme: 'dawn',
    config: {
      goal: { type: 'distance', value: 950 },
      speedScale: 0.8,
      zones: [{ from: 120, to: 400, verb: 'slide' }, { from: 560, to: 820, verb: 'jump', name: 'walk' }],
      script: [...coinLine(160, 0, 8), ...roofCoins(600, 0, 6)],
    },
    par: { score: 220 },
  },
  {
    id: 'ch-boss-gate',
    label: N('Gatekeeper'),
    kind: 'challenge',
    briefing: N('A wide gate cycles jump and slide. Clear all six rows to earn a bonus.'),
    seed: fnv1a('challenge:boss-gate'),
    theme: 'mono',
    config: {
      goal: { type: 'distance', value: 1000 },
      speedScale: 0.8,
      boss: { endZ: 940, bonus: 150 },
      script: [
        ...bossRow(150, 'barrier'), ...bossRow(290, 'sign'), ...bossRow(430, 'barrier'),
        ...bossRow(570, 'sign'), ...bossRow(710, 'barrier'), ...bossRow(850, 'sign'),
      ],
    },
    par: { score: 420 },
  },
  {
    id: 'ch-stranded-riders',
    label: N('Stranded Riders'),
    kind: 'challenge',
    briefing: N('Riders weave between lanes. Enter their lane as you pass to pick them up for triple tokens.'),
    seed: fnv1a('challenge:stranded-riders'),
    theme: 'day',
    config: {
      goal: { type: 'distance', value: 760 },
      speedScale: 0.8,
      script: [
        rider(150, [-1, 0, 1, 0]), rider(240, [1, 0, -1, 0]), rider(330, [0, 1, 0, -1]),
        rider(420, [-1, 0, 1, 0]), rider(510, [1, 0, -1, 0]), rider(600, [0, -1, 0, 1]),
      ],
    },
    par: { score: 300 },
  },
  {
    id: 'ch-winter-express',
    label: N('Winter Express'),
    kind: 'challenge',
    season: { from: '2026-12-01', to: '2027-01-05' },
    briefing: N('A limited winter route: trains to ride, riders to meet and arcs to jump. It retires after the holidays.'),
    seed: fnv1a('challenge:winter-express'),
    theme: 'mono',
    config: {
      goal: { type: 'distance', value: 1300 },
      speedScale: 0.85,
      patternMix: { 'train-ride': 7, 'rider-weave': 6, 'coin-arc': 6, 'single-barrier': 5, 'single-sign': 4, 'coin-line': 4, gap: 2 },
    },
    par: { score: 420 },
  },
];

// ---------------------------------------------------------------------------
// Daily — one shared seed per UTC day, immutable once derived
// ---------------------------------------------------------------------------

// Courier crew: couriers unlocked by lifetime distance, each with a longer
// jump or slide (extra ticks of airtime or crouch). Applied to journey,
// practice and challenge runs; the Daily and lessons stay identical for all.
export const COURIERS = [
  { id: 'rookie', label: N('Rookie'), perk: N('No perk'), at: 0 },
  { id: 'glider', label: N('Glider'), perk: N('Longer jump'), at: 1500, jumpTicks: 20 },
  { id: 'ducker', label: N('Ducker'), perk: N('Longer slide'), at: 4000, slideTicks: 24 },
  { id: 'ace', label: N('Ace'), perk: N('Longer jump and slide'), at: 10000, jumpTicks: 20, slideTicks: 24 },
];

export function unlockedCouriers(totalDistance) {
  return COURIERS.filter((c) => totalDistance >= c.at);
}

// The chosen courier's perk merged into the content's config, only for the
// modes that allow it and only when the courier is unlocked.
export function withCourier(content, courierId, totalDistance) {
  if (!['journey', 'practice', 'challenge'].includes(content.kind)) return content;
  const c = unlockedCouriers(totalDistance).find((x) => x.id === courierId);
  if (!c || c.id === 'rookie') return content;
  const config = { ...content.config, courier: c.id };
  if (c.jumpTicks) config.jumpTicks = c.jumpTicks;
  if (c.slideTicks) config.slideTicks = c.slideTicks;
  return { ...content, config };
}

// A season route is offered only inside its UTC date window (YYYY-MM-DD).
export function seasonOpen(item, date = new Date()) {
  if (!item.season) return true;
  const day = date.toISOString().slice(0, 10);
  return day >= item.season.from && day <= item.season.to;
}

export function dailyInfo(date = new Date()) {
  const day = date.toISOString().slice(0, 10); // YYYY-MM-DD (UTC)
  const seed = fnv1a(`metro-dash:daily:v${CONTENT_VERSION}:${day}`);
  const theme = THEME_IDS[seed % THEME_IDS.length];
  return {
    id: `daily-${day}`,
    day,
    kind: 'daily',
    label: `Daily Run — ${day}`,
    seed,
    theme,
    config: { goal: null, speedScale: 1 }, // endless; score is the competition
    ruleset: `v${CONTENT_VERSION}`,
  };
}

export function practiceConfig(difficulty) {
  const table = {
    relaxed: { speedScale: 0.7, label: N('Relaxed') },
    standard: { speedScale: 1.0, label: N('Standard') },
    intense: { speedScale: 1.3, label: N('Intense') },
  };
  const d = table[difficulty] || table.standard;
  return { id: `practice-${difficulty}`, kind: 'practice', label: `Practice — ${d.label}`, config: { goal: null, speedScale: d.speedScale }, theme: 'day' };
}

// ---------------------------------------------------------------------------
// Achievements — stable lowercase keys, idempotent unlocks
// ---------------------------------------------------------------------------

export const ACHIEVEMENTS = [
  { key: 'first_finish', label: N('First Arrival'), desc: N('Finish any run.') },
  { key: 'lesson_graduate', label: N('Graduate'), desc: N('Complete all five lessons.') },
  { key: 'journey_20', label: N('Mid-Line'), desc: N('Complete journey stage 20.') },
  { key: 'journey_40', label: N('End of the Line'), desc: N('Complete journey stage 40.') },
  { key: 'streak_3', label: N('Regular Commuter'), desc: N('Play the daily run on 3 different days.') },
  { key: 'distance_100k', label: N('Long Haul'), desc: N('Travel 100,000 units in total.') },
];

// ---------------------------------------------------------------------------
// Offline validators — legality, reachable goals, bounded duration, no soft
// locks. A deterministic "reference bot" plays each stage with a simple
// policy; if the bot can finish, the goal is reachable by construction.
// ---------------------------------------------------------------------------

export function referenceBotAction(state) {
  // Greedy survival policy: hold when current motion already clears the
  // nearest threat, otherwise jump/slide with speed-scaled timing, otherwise
  // escape to the adjacent lane with the most clearance. Proves reachability.
  const legal = legalActionMap(state);
  const speed = speedAt(state.distance, state.config);
  const ahead = state.obstacles
    .filter((o) => !o.passed && o.z >= state.distance - 3.5 && o.id !== state.rideId)
    .sort((a, b) => a.z - b.z);
  const threat = ahead.find((o) => o.lane === state.lane);
  // A zone demands its verb whenever nothing else needs doing.
  const zone = zoneAt(state);
  if (zone && !threat) {
    if (zone.verb === 'slide' && state.slideTicksLeft === 0 && legal.slide.ok) return 'slide';
    if (zone.verb === 'jump' && !state.rideId && state.jumpTicksLeft === 0 && legal.jump.ok) return 'jump';
  }
  if (!threat) return 'wait';
  if (threat.kind === 'train' && !state.rideId && state.jumpTicksLeft === 0 && state.slideTicksLeft === 0
    && state.config.allowedActions.includes('jump')) {
    // board it: be high when the front arrives
    const eta = (threat.z - (threat.depth || 4) / 2 - 1 - state.distance) / speed;
    if (eta <= 8.5) return 'jump';
  }
  if (threat.kind === 'train' && state.jumpTicksLeft > 0) return 'wait'; // already airborne to board
  const dist = threat.z - state.distance;
  const eta = dist / speed;

  const clearance = (lane) => {
    const o = ahead.find((x) => x.lane === lane);
    return o ? o.z - state.distance : Infinity;
  };
  // Best lane globally (max clearance); move one step toward it. A margin
  // over the current threat prevents jitter without blocking two-step escapes.
  const bestLane = () => {
    let target = state.lane;
    let best = clearance(state.lane);
    for (const l of [-1, 0, 1]) {
      const c = clearance(l);
      if (c > best + 20) {
        best = c;
        target = l;
      }
    }
    if (target === state.lane) return null;
    const dir = Math.sign(target - state.lane);
    return legal[dir < 0 ? 'left' : 'right'].ok ? (dir < 0 ? 'left' : 'right') : null;
  };

  // 1. Current motion already covers this threat: hold course.
  const backEta = (threat.z + 3 - state.distance) / speed; // ticks until fully past
  if (threat.kind === 'barrier' && state.jumpTicksLeft > 0 && state.jumpTicksLeft - backEta >= 2) return 'wait';
  if (threat.kind === 'sign' && state.slideTicksLeft > 0 && state.slideTicksLeft - backEta >= 1) return 'wait';

  const canJump = state.config.allowedActions.includes('jump');
  const canSlide = state.config.allowedActions.includes('slide');
  const grounded = state.jumpTicksLeft === 0 && state.slideTicksLeft === 0;

  if (threat.kind === 'barrier') {
    if (grounded && canJump) return dist <= speed * 8 + 3 ? 'jump' : 'wait';
  } else if (threat.kind === 'sign') {
    if (grounded && canSlide) return dist <= speed * 12 + 3 ? 'slide' : 'wait';
  } else if ((threat.kind === 'block' || threat.kind === 'train') && eta <= 24) {
    const move = bestLane();
    if (move) return move;
  }

  // 2. Escape by lane: preferred action restricted, or still recovering from
  // a motion that will not cover this threat.
  if (dist <= speed * 12 + 3) {
    const move = bestLane();
    if (move) return move;
  }
  return 'wait';
}

export function simulateToEnd(seed, config, maxTicks = 30 * TICKS_PER_SECOND * 5) {
  const state = createInitialState(seed, config);
  let ticks = 0;
  while (state.status === 'active' && ticks < maxTicks) {
    step(state, referenceBotAction(state));
    ticks++;
  }
  return { state, ticks, timedOut: state.status === 'active' };
}

export function validateContent() {
  const problems = [];
  const ids = new Set();
  const all = [...JOURNEY_STAGES, ...CHALLENGES, ...LESSONS];
  for (const item of all) {
    if (ids.has(item.id)) problems.push(`duplicate id ${item.id}`);
    ids.add(item.id);
    if (typeof item.seed !== 'number') problems.push(`${item.id}: missing seed`);
    const { state, timedOut } = simulateToEnd(item.seed, item.config);
    if (timedOut) problems.push(`${item.id}: bot run exceeded time bound (possible soft lock)`);
    else if (item.config.goal && state.reason !== 'goal')
      problems.push(`${item.id}: goal not reached (reason=${state.reason})`);
  }
  // daily: generator must not soft-lock an endless run
  const daily = dailyInfo(new Date(Date.UTC(2026, 0, 1)));
  const endless = simulateToEnd(daily.seed, daily.config, 30 * TICKS_PER_SECOND * 3);
  if (endless.timedOut && endless.state.distance < 3000) {
    problems.push('daily: generator stalled at low distance');
  }
  return problems;
}

export { totalScore };
