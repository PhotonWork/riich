// Adapted for 雀研: synchronized coaching, local history and per-seat play.
// Game loop: RiichiEnv engine + Miai opponents. The human seat answers through `choose`.
import initEngine, { Game } from '../engine/mahjong_engine.js';
import engineUrl from '../engine/mahjong_engine_bg.wasm?url';
import { AiClient } from '../ai/client.ts';
import type { MjaiEvent, StepAnalysisResult } from '../ai/protocol.ts';

export type Action = MjaiEvent;

export interface Reveal {
  hands: { hand: string[]; melds: string[][] }[];
  dora: string[];
  events: MjaiEvent[];
  wins: { seat: number; han: number; fu: number; yaku: number[]; yakuman: boolean }[];
}

export interface DriverHooks {
  events(ev: Action[]): void;
  choose(moves: Action[]): Promise<number>;
  played(action: Action, analysis: StepAnalysisResult | null, accepted: boolean): void;
  reveal(hand: Reveal, final: boolean): Promise<void>;
  finish(scores: number[], log: Action[]): void;
}
export interface Settings {
  half: boolean;
  bot: string;
  pace: number;
  volume: number;
  noCall: boolean;
  voice: boolean;
}
export type GameOptions = { seed: number; human: number; settings: Settings };
let engineReady: Promise<unknown> | null = null;
export function loadEngine() {
  return (engineReady ??= initEngine({ module_or_path: engineUrl }));
}
export function key(a: Action): string {
  switch (a.type) {
    case 'dahai':
      return `dahai:${a.pai}:${a.tsumogiri ? 1 : 0}`;
    case 'chi':
    case 'pon':
    case 'daiminkan':
    case 'ankan':
    case 'kakan':
      return `${a.type}:${a.pai ?? ''}:${[...((a.consumed as string[]) ?? [])].sort().join(',')}`;
    default:
      return a.type;
  }
}

export function matchLegal(legal: Action[], reply: Action | null): number {
  const want = key(reply ?? { type: 'none' });
  let i = legal.findIndex((a) => key(a) === want);
  if (i < 0 && reply?.type === 'dahai') i = legal.findIndex((a) => a.type === 'dahai' && a.pai === reply.pai);
  if (i < 0 && legal.length === 1) return 0;
  if (i < 0) i = legal.findIndex((a) => a.type === 'none');
  return i < 0 ? 0 : i;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class Driver {
  stopped = false;
  constructor(
    private ai: AiClient,
    private hooks: DriverHooks,
  ) {}
  async run({ seed, human, settings }: GameOptions) {
    await loadEngine();
    if (this.stopped) return;
    const game = new Game(seed, settings.half);
    const seats = [0, 1, 2, 3];
    const last: (StepAnalysisResult | null)[] = seats.map(() => null);
    let eventCount = 0;
    let buffered: Action[] = [];
    const names = seats.map((s) => 'seat' + s);
    try {
      for (const s of seats) {
        if (this.stopped) return;
        // A truncated list cannot distinguish a low-probability action from an absent one.
        await this.ai.open(names[s], s, settings.bot, !settings.half, s === human ? 64 : 1);
      }
      while (!this.stopped && !game.done()) {
        const packets = seats.map((s) => JSON.parse(game.events(s)) as Action[]);
        if (buffered.length) {
          packets[human] = buffered.concat(packets[human]);
          buffered = [];
        }
        const visible = packets[human];
        eventCount += visible.length;
        this.hooks.events(visible);
        const active = [...game.active()];
        if (!active.length) throw Error('牌局未返回行动座位');
        const began = performance.now();
        const inference = Promise.all(
          seats.map(async (s) => {
            const events = packets[s];
            if (!events.length) return;
            const start = events.findIndex((e) => e.type === 'start_kyoku');
            if (start !== -1) await this.ai.reset(names[s]);
            if (this.stopped) return;
            last[s] = await this.ai.feed(names[s], events.slice(Math.max(0, start)));
          }),
        );
        const legal = active.includes(human) ? (JSON.parse(game.legal(human)) as Action[]) : [];
        const autoSkip =
          settings.noCall &&
          legal.length > 1 &&
          legal.some((a) => a.type === 'none') &&
          legal.every((a) => ['chi', 'pon', 'daiminkan', 'none'].includes(a.type));
        const autoIndex = autoSkip ? legal.findIndex((a) => a.type === 'none') : 0;
        const [, pick] = await Promise.all([
          inference,
          legal.length > 1 && !autoSkip ? this.hooks.choose(legal) : Promise.resolve(autoIndex),
        ]);
        if (this.stopped) return;
        const moves: Record<number, number> = {};
        for (const s of active)
          moves[s] = s === human ? pick : matchLegal(JSON.parse(game.legal(s)), last[s]?.reply ?? null);
        if (!legal.length || legal.length === 1)
          await sleep(Math.max(0, settings.pace - (performance.now() - began)));
        if (this.stopped) return;
        const error = game.step(JSON.stringify(moves));
        if (error) throw Error(error);
        const rv = game.take_reveal();
        if (legal.length > 1 && !autoSkip) {
          const a = legal[pick];
          const claimed = ['chi', 'pon', 'daiminkan', 'hora'].includes(a.type);
          const recorded = claimed ? (JSON.parse(game.all_events(human)) as Action[]).slice(eventCount) : [];
          this.hooks.played(
            a,
            last[human],
            !claimed || recorded.some((e) => e.actor === human && e.type === a.type),
          );
        }
        if (rv) {
          const hand = JSON.parse(rv) as Reveal;
          // The next starting hand may already exist in the engine. Reveal only completed events.
          const tail = JSON.parse(game.all_events(human)) as Action[];
          const next = tail.findIndex((e, i) => i >= eventCount && e.type === 'start_kyoku');
          const end = game.done() || next === -1 ? tail.length : next;
          this.hooks.events(tail.slice(eventCount, end));
          eventCount = end;
          // Drain the engine cursor and retain the new hand for the next iteration.
          buffered = tail.slice(end);
          game.events(human);
          if (game.done()) {
            this.hooks.finish([...game.scores()], JSON.parse(game.log()));
          }
          await this.hooks.reveal(hand, game.done());
        }
      }
    } finally {
      game.free();
    }
  }
}
