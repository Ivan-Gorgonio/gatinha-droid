import { describe, expect, it } from 'vitest';
import demo from '../src/demo/demo-pack.json';
import { advanceSession, concludeAttempt, conversationText, newSession } from '../src/core/session';
import { grade } from '../src/core/answers';
import type { AppData, Attempt, Pack } from '../src/core/types';

const pack = demo as unknown as Pack;
function run(topic: string, solved: boolean) {
  const data = { packs: [pack], attempts: [], reports: [], settings: { sessionLength: 10, topic } } as unknown as AppData;
  const attempts: Attempt[] = [];
  let s = newSession('s', data), now = 1_800_000_000_000;
  for (let i = 0; i < 20; i++) {
    s = advanceSession(s, attempts, [], now);
    if (s.ended) break;
    const e = pack.exercises.find(x => x.id === s.draft!.exerciseId)!;
    const a = concludeAttempt(`a${i}`, s, e, now, solved);
    attempts.push(a);
    s.entries.at(-1)!.outcome = a.outcome;
    now += 60_000;
  }
  return attempts.map(a => a.exerciseId);
}
describe('sessão de um assunto só', () => {
  it('não termina cedo por causa de erros', () => {
    const inTopic = (t: string) => pack.exercises.filter(e => e.targets.some(id => pack.propositions.find(p => p.id === id)!.topic === t)).length;
    for (const t of ['Fisiologia renal', 'Fisiologia respiratória', 'Fisiologia cardiovascular'])
      expect([t, run(t, false).length]).toEqual([t, Math.min(10, inTopic(t))]);
  });
  it('erros em tudo não encurtam a sessão misturada', () => {
    expect(run('', false)).toHaveLength(10);
  });
});
describe('comentário do erro', () => {
  it('fala do mesmo campo que o app aponta', () => {
    const e = pack.exercises.find(x => x.id === 'baro-r1')!;
    const both = grade({ ...e, mistakes: e.mistakes.filter(m => 'rvp' in m.when) }, { fc: 'down', rvp: 'down' });
    expect(both.firstWrong).toBe('fc');
    expect(both.feedback).toBe('Reveja este ponto.');
  });
});
describe('texto para o Claude', () => {
  it('usa os nomes visíveis, não os códigos internos', () => {
    const e = pack.exercises.find(x => x.id === 'pressao-r1')!;
    const text = conversationText(e, { reasoning: '', firstAnswer: { pa: 'quad' } } as never);
    expect(text).toContain('Pressão arterial média: Quadruplica');
    expect(text).toContain('Pressão arterial média: Dobra');
  });
});
