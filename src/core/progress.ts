import { ASSISTED_RETURN_DAYS, DAY, DEMONSTRATION_COUNT, INITIAL_DIFFICULTY, INTERVAL_DAYS, MAX_DIFFICULTY, MAX_STAGE, MIN_DIFFICULTY, MODES } from './constants';
import { propositionKey, type Attempt, type Mode, type Pack } from './types';
export interface ModeProgress {
  difficulty: number;
  demonstrated: boolean;
  cleanExercises: string[];
  lastAt: number;
}
export interface Progress {
  stage: number;
  dueAt?: number;
  lastAt: number;
  last?: Attempt;
  missStreak: number;
  modes: Record<Mode, ModeProgress>;
}
const emptyMode = (): ModeProgress => ({
  difficulty: INITIAL_DIFFICULTY,
  demonstrated: false,
  cleanExercises: [],
  lastAt: 0
});
export const emptyProgress = (): Progress => ({
  stage: 0,
  lastAt: 0,
  missStreak: 0,
  modes: {
    recall: emptyMode(),
    discrimination: emptyMode(),
    composition: emptyMode()
  }
});
export function deriveProgress(packs: Pack[], attempts: Attempt[]): Map<string, Progress> {
  const result = new Map<string, Progress>(),
    missedSessions = new Map<string, Set<string>>();
  for (const p of packs) for (const prop of p.propositions) result.set(propositionKey(p.id, prop.id), emptyProgress());
  for (const a of [...attempts].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id, 'en'))) {
    for (const target of a.targets) {
      const key = propositionKey(a.packId, target),
        p = result.get(key) ?? emptyProgress(),
        seen = p.last !== undefined;
      const hadClean = MODES.some(mode => p.modes[mode].cleanExercises.length > 0);
      if (a.outcome === 'clean') {
        if (!missedSessions.get(key)?.has(a.sessionId) && (!seen || p.dueAt === undefined || a.at >= p.dueAt)) {
          p.stage = hadClean ? Math.min(MAX_STAGE, p.stage + 1) : 0;
          p.dueAt = a.at + INTERVAL_DAYS[p.stage] * DAY;
        }
      } else {
        if (a.outcome === 'missed') p.stage = 0;
        p.dueAt = a.at + ASSISTED_RETURN_DAYS * DAY;
      }
      const m = p.modes[a.mode];
      m.difficulty = Math.max(MIN_DIFFICULTY, Math.min(MAX_DIFFICULTY, m.difficulty + (a.outcome === 'clean' ? 1 : a.outcome === 'missed' ? -1 : 0)));
      m.lastAt = a.at;
      if (a.outcome === 'missed') {
        m.demonstrated = false;
        const sessions = missedSessions.get(key) ?? new Set<string>();
        sessions.add(a.sessionId);
        missedSessions.set(key, sessions);
      }
      if (a.outcome === 'clean') {
        if (!m.cleanExercises.includes(a.exerciseId)) m.cleanExercises.push(a.exerciseId);
        const available = packs.find(p => p.id === a.packId)?.exercises.filter(e => e.mode === a.mode && e.targets.includes(target)) ?? [];
        m.demonstrated = m.cleanExercises.length >= DEMONSTRATION_COUNT ||
          (available.length > 0 && available.length < DEMONSTRATION_COUNT &&
            available.every(e => m.cleanExercises.includes(e.id)));
      }
      p.missStreak = a.outcome === 'missed' ? p.missStreak + 1 : 0;
      p.last = a;
      p.lastAt = a.at;
      result.set(key, p);
    }
  }
  return result;
}
export const weakness = (p: Progress) => p.last?.overconfident ? 4 : p.last?.outcome === 'missed' ? 3 : p.last?.outcome === 'assisted' ? 2 : !p.last ? 1 : 0;
export function wantedMode(p: Progress): Mode {
  if (p.last?.outcome === 'missed' && p.last.mode !== 'recall') return 'recall';
  return MODES.find(m => !p.modes[m].demonstrated) ?? [...MODES].sort((a, b) => p.modes[a].lastAt - p.modes[b].lastAt || MODES.indexOf(a) - MODES.indexOf(b))[0];
}
