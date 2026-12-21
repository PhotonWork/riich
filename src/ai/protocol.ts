// Modified for 雀研: east-only support.
import type { MjaiEvent, StepAnalysisResult } from '../mikiri/worker_protocol.ts';
export type { MjaiEvent, StepAnalysisResult };

export type AiRequest =
  | { kind: 'init'; modelUrl: string; wasmUrl: string; wgslUrl: string; backend: 'auto' | 'wasm' }
  | { kind: 'open'; key: string; seat: number; bot: string; topK: number; eastOnly: boolean }
  | { kind: 'feed'; key: string; events: MjaiEvent[]; withOutcome?: boolean }
  | { kind: 'probe'; key: string; events: MjaiEvent[] }
  | { kind: 'reset'; key: string }
  | { kind: 'close'; key: string };

export type AiResponse =
  | { id: number; ok: true; result?: unknown }
  | { id: number; ok: false; error: string }
  | { id: number; progress: [number, number | null] };
