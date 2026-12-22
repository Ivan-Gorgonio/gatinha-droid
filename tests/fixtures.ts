import demo from '../src/demo/demo-pack.json';
import type { AppData, Attempt, Exercise, Pack, Session } from '../src/core/types';
import { emptyData } from '../src/core/backup';
export const demoPack = demo as Pack;
export const copyDemo = () => structuredClone(demoPack);
export const exercise = (id: string, target: string, patch: Partial<Exercise> = {}): Exercise => ({
  ...structuredClone(demoPack.exercises[0]),
  id,
  targets: [target],
  cueClass: id,
  ...patch
});
export function bank(targets = ['a', 'b', 'c', 'd'], count = 3): Pack {
  return {
    formatVersion: 1,
    id: 'test',
    title: 'Teste',
    version: 1,
    demo: true,
    sources: [],
    propositions: targets.map(id => ({
      id,
      text: `Ideia ${id}`,
      topic: 'Tema',
      dependsOn: []
    })),
    exercises: targets.flatMap(t => Array.from({
      length: count
    }, (_, i) => exercise(`${t}-${i}`, t)))
  };
}
export function attempt(patch: Partial<Attempt> = {}): Attempt {
  return {
    id: 'attempt-0',
    packId: 'test',
    exerciseId: 'a-0',
    targets: ['a'],
    mode: 'recall',
    difficulty: 1,
    cueClass: 'a-0',
    at: 1000,
    sessionId: 'session',
    outcome: 'clean',
    wrongTries: 0,
    hintsUsed: 0,
    confidence: 'unsure',
    overconfident: false,
    mistakeKinds: [],
    ...patch
  };
}
export const dataFor = (pack = bank()): AppData => ({
  ...emptyData(),
  packs: [pack]
});
export const sessionFor = (pack = bank()): Session => ({
  id: 'session',
  length: 10,
  topic: '',
  packs: [pack],
  entries: [],
  ended: false
});
