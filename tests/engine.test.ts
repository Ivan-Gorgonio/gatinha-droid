import { describe, expect, it } from 'vitest';
import { DAY, INTERVAL_DAYS, MODES } from '../src/core/constants';
import { answerFingerprint, fieldCorrect, grade, isAnswered, isOverconfident, normalizeText, outcomeFor } from '../src/core/answers';
import { deriveProgress, emptyProgress, wantedMode, weakness } from '../src/core/progress';
import { dependentCount, pendingRetests, selectNext } from '../src/core/select';
import { advanceSession, concludeAttempt, newSession, submitAnswer } from '../src/core/session';
import type { Answers, Attempt, Mode, Session } from '../src/core/types';
import { attempt, bank, copyDemo, dataFor, demoPack, exercise, sessionFor } from './fixtures';
describe('grading and conclusions', () => {
  it('grades direction and choice exactly, multi as sets, text normalized', () => {
    expect(normalizeText('  ÁGUA   fria!!!  ')).toBe('agua fria');
    expect(fieldCorrect({
      id: 'x',
      label: 'x',
      type: 'direction',
      answer: 'up'
    }, 'UP')).toBe(false);
    expect(fieldCorrect({
      id: 'x',
      label: 'x',
      type: 'choice',
      options: [{
        value: 'A',
        label: 'a'
      }],
      answer: 'A'
    }, 'a')).toBe(false);
    const f = {
      id: 'x',
      label: 'x',
      type: 'multi' as const,
      options: [{
        value: 'a',
        label: 'A'
      }, {
        value: 'b',
        label: 'B'
      }],
      answer: ['a', 'b']
    };
    expect(fieldCorrect(f, ['b', 'a'])).toBe(true);
    expect(fieldCorrect(f, ['a'])).toBe(false);
    expect(isAnswered(f, [])).toBe(false);
    expect(fieldCorrect({
      id: 'x',
      label: 'x',
      type: 'text',
      accepted: ['Débito cardíaco']
    }, '  debito   CARDIACO. ')).toBe(true);
    expect(answerFingerprint({
      b: ['z', 'a'],
      a: 'x'
    })).toBe(answerFingerprint({
      a: 'x',
      b: ['a', 'z']
    }));
  });
  it('returns only the first wrong field and most specific mistake', () => {
    const e = copyDemo().exercises.find(e => e.id === 'adh-r1')!;
    const result = grade(e, {
      vol: 'down',
      conc: 'down'
    });
    expect(result.firstWrong).toBe('conc');
    expect(result.mistake?.kind).toBe('execution');
    expect(grade(e, {
      vol: 'same',
      conc: 'same'
    }).feedback).toBe('Reveja este ponto.');
  });
  it.each([[true, 0, 0, 'clean'], [true, 1, 0, 'assisted'], [true, 0, 3, 'assisted'], [true, 3, 0, 'missed'], [true, 0, 4, 'missed'], [false, 0, 0, 'missed']] as const)('classifies %s / %s / %s as %s', (solved, wrong, hints, outcome) => expect(outcomeFor(solved, wrong, hints)).toBe(outcome));
  it('overconfidence is only sure + first submission wrong', () => {
    expect(isOverconfident('sure', true)).toBe(true);
    expect(isOverconfident('unsure', true)).toBe(false);
    expect(isOverconfident('sure', false)).toBe(false);
  });
  it('requires completeness and confidence; blocks identical wrong answers; snapshots first answer', () => {
    const s = advanceSession(sessionFor(), [], [], 1000),
      e = s.packs[0].exercises.find(x => x.id === s.draft!.exerciseId)!;
    let d = s.draft!;
    expect(submitAnswer(e, d)).toEqual(d);
    d = {
      ...d,
      confidence: 'sure',
      answers: {
        fc: 'down',
        rvp: 'down'
      }
    };
    d = submitAnswer(e, d);
    expect(d.wrongTries).toBe(1);
    expect(d.firstWrong).toBe(true);
    expect(submitAnswer(e, d).wrongTries).toBe(1);
    d = {
      ...d,
      answers: {
        fc: 'up',
        rvp: 'up'
      }
    };
    d = submitAnswer(e, d);
    expect(d.resolved).toBe(true);
    expect(d.firstAnswer).toEqual({
      fc: 'down',
      rvp: 'down'
    });
    s.draft = d;
    const a = concludeAttempt('new', s, e, 2000, true);
    expect(a.outcome).toBe('assisted');
    expect(a.overconfident).toBe(true);
    expect(a.targets).not.toBe(e.targets);
  });
});
describe('event-derived progress', () => {
  it('walks every interval, caps stage 5, applies out-of-order events in time order', () => {
    const attempts: Attempt[] = [];
    let at = 1000;
    for (let i = 0; i < 8; i++) {
      attempts.push(attempt({
        id: `a${i}`,
        at
      }));
      const p = deriveProgress([bank()], attempts.slice().reverse()).get('test/a')!;
      const stage = Math.min(i, 5);
      expect(p.stage).toBe(stage);
      expect(p.dueAt).toBe(at + INTERVAL_DAYS[stage] * DAY);
      at = p.dueAt!;
    }
  });
  it('same-day clean leaves stage and deadline unchanged', () => {
    const p = deriveProgress([bank()], [attempt(), attempt({
      id: 'b',
      at: 2000
    })]).get('test/a')!;
    expect(p.stage).toBe(0);
    expect(p.dueAt).toBe(1000 + DAY);
  });
  it('first clean after unseen assisted/missed is stage 0', () => {
    for (const outcome of ['assisted', 'missed'] as const) {
      const p = deriveProgress([bank()], [attempt({
        outcome
      }), attempt({
        id: 'b',
        at: 1000 + DAY,
        sessionId: 'next'
      })]).get('test/a')!;
      expect(p.stage).toBe(0);
      expect(p.dueAt).toBe(1000 + 2 * DAY);
    }
  });
  it('assisted preserves stage; missed resets stage; both return tomorrow', () => {
    const prior = [attempt(), attempt({
      id: 'b',
      at: 1000 + DAY
    })];
    expect(deriveProgress([bank()], prior).get('test/a')!.stage).toBe(1);
    for (const outcome of ['assisted', 'missed'] as const) {
      const p = deriveProgress([bank()], [...prior, attempt({
        id: 'c',
        at: 1000 + 2 * DAY,
        outcome
      })]).get('test/a')!;
      expect(p.stage).toBe(outcome === 'assisted' ? 1 : 0);
      expect(p.dueAt).toBe(1000 + 3 * DAY);
    }
  });
  it('same-session clean retest after miss does not advance or reschedule', () => {
    const a = attempt({
        outcome: 'missed'
      }),
      b = attempt({
        id: 'b',
        at: 2000,
        exerciseId: 'a-1'
      });
    const p = deriveProgress([bank()], [a, b]).get('test/a')!;
    expect(p.stage).toBe(0);
    expect(p.dueAt).toBe(1000 + DAY);
  });
  it('a session resumed days later still cannot advance a clean retest after its own miss', () => {
    const p = deriveProgress([bank()], [attempt(), attempt({
      id: 'm',
      at: 1000 + DAY,
      outcome: 'missed'
    }), attempt({
      id: 'r',
      at: 1000 + 3 * DAY,
      exerciseId: 'a-1'
    })]).get('test/a')!;
    expect(p.stage).toBe(0);
    expect(p.dueAt).toBe(1000 + 2 * DAY);
  });
  it('applies every target, namespaces packs, retains history after removal', () => {
    const p = deriveProgress([], [attempt({
      targets: ['a', 'b']
    })]);
    expect(p.has('test/a')).toBe(true);
    expect(p.has('test/b')).toBe(true);
    expect(p.has('other/a')).toBe(false);
  });
  it('difficulty starts in the middle, adapts separately per mode, clamps 1..3', () => {
    const seq = [attempt(), attempt({
      id: 'b'
    }), attempt({
      id: 'c'
    }), attempt({
      id: 'd',
      mode: 'discrimination',
      outcome: 'assisted'
    })];
    let p = deriveProgress([bank()], seq).get('test/a')!;
    expect(p.modes.recall.difficulty).toBe(3);
    expect(p.modes.discrimination.difficulty).toBe(2);
    p = deriveProgress([bank()], [...seq, ...Array.from({
      length: 5
    }, (_, i) => attempt({
      id: `m${i}`,
      at: 2000 + i,
      outcome: 'missed'
    }))]).get('test/a')!;
    expect(p.modes.recall.difficulty).toBe(1);
    expect(p.missStreak).toBe(5);
  });
  it('demonstrates on distinct exercises, miss clears until a new clean; assisted preserves', () => {
    const pack = bank(['a'], 3),
      seq = [attempt(), attempt({
        id: 'b',
        at: 2000
      })];
    expect(deriveProgress([pack], seq).get('test/a')!.modes.recall.demonstrated).toBe(false);
    seq.push(attempt({
      id: 'c',
      at: 3000,
      exerciseId: 'a-1'
    }));
    expect(deriveProgress([pack], seq).get('test/a')!.modes.recall.demonstrated).toBe(true);
    seq.push(attempt({
      id: 'd',
      at: 4000,
      outcome: 'assisted'
    }));
    expect(deriveProgress([pack], seq).get('test/a')!.modes.recall.demonstrated).toBe(true);
    seq.push(attempt({
      id: 'e',
      at: 5000,
      outcome: 'missed'
    }));
    expect(deriveProgress([pack], seq).get('test/a')!.modes.recall.demonstrated).toBe(false);
    seq.push(attempt({
      id: 'f',
      at: 6000
    }));
    expect(deriveProgress([pack], seq).get('test/a')!.modes.recall.demonstrated).toBe(true);
  });
  it('a mode with only one exercise demonstrates on that clean', () => {
    const p = deriveProgress([bank(['a'], 1)], [attempt()]).get('test/a')!;
    expect(p.modes.recall.demonstrated).toBe(true);
    expect(wantedMode(p)).toBe('discrimination');
  });
  it('an old removed exercise alone cannot demonstrate a replacement exercise', () => {
    const pack = bank(['a'], 1);
    pack.exercises[0].id = 'replacement';
    const p = deriveProgress([pack], [attempt()]).get('test/a')!;
    expect(p.modes.recall.demonstrated).toBe(false);
    const updated = deriveProgress([pack], [attempt(), attempt({id:'new',exerciseId:'replacement',at:2000})]).get('test/a')!;
    expect(updated.modes.recall.demonstrated).toBe(true);
  });
  it('weakness order, consecutive miss reset and wanted mode fallback', () => {
    const p = emptyProgress();
    expect(weakness(p)).toBe(1);
    p.last = attempt();
    expect(weakness(p)).toBe(0);
    p.last.outcome = 'assisted';
    expect(weakness(p)).toBe(2);
    p.last.outcome = 'missed';
    expect(weakness(p)).toBe(3);
    p.last.overconfident = true;
    expect(weakness(p)).toBe(4);
    p.last.mode = 'composition';
    for (const m of MODES) p.modes[m].demonstrated = true;
    expect(wantedMode(p)).toBe('recall');
    p.last.outcome = 'clean';
    p.modes.recall.lastAt = 3;
    p.modes.discrimination.lastAt = 2;
    p.modes.composition.lastAt = 1;
    expect(wantedMode(p)).toBe('composition');
    expect(deriveProgress([bank()], [attempt({
      outcome: 'missed'
    }), attempt({
      id: 'b',
      at: 2000
    })]).get('test/a')!.missStreak).toBe(0);
  });
});
function completed(s: Session, target: string, index: number, outcome: Attempt['outcome'] = 'clean', retestKey?: string) {
  s.entries.push({
    packId: 'test',
    exerciseId: `${target}-${index}`,
    primaryKey: `test/${target}`,
    cueClass: `${target}-${index}`,
    outcome,
    retestKey
  });
}
describe('deterministic selection', () => {
  it('stable order, never repeats, stops at bank exhaustion and session limit', () => {
    const s = sessionFor(bank(['a'], 1));
    const c = selectNext(s, [], [], 0)!;
    expect(c.exercise.id).toBe('a-0');
    completed(s, 'a', 0);
    expect(selectNext(s, [], [], 0)).toBeUndefined();
    const large = sessionFor(bank());
    large.length = 5;
    for (let i = 0; i < 5; i++) completed(large, 'a', i);
    expect(selectNext(large, [], [], 0)).toBeUndefined();
  });
  it('skips suspended exercises, supports reactivation', () => {
    const s = sessionFor(),
      report = {
        id: 'r',
        packId: 'test',
        exerciseId: 'a-0',
        note: 'x',
        at: 0,
        suspended: true
      };
    expect(selectNext(s, [], [report], 0)!.exercise.id).toBe('a-1');
    report.suspended = false;
    expect(selectNext(s, [], [report], 0)!.exercise.id).toBe('a-0');
  });
  it('avoids previous primary when alternatives exist, falls back otherwise', () => {
    const s = sessionFor();
    completed(s, 'a', 0);
    expect(selectNext(s, [], [], 0)!.exercise.targets[0]).toBe('b');
    s.packs = [bank(['a'])];
    expect(selectNext(s, [], [], 0)!.exercise.id).toBe('a-1');
  });
  it('prioritizes due / unseen, weakness, transitive dependents, and least active', () => {
    const pack = bank(['a', 'b', 'c']);
    let s = sessionFor(pack);
    expect(selectNext(s, [attempt()], [], 2000)!.exercise.targets[0]).toBe('b');
    expect(selectNext(s, [attempt({
      outcome: 'missed',
      overconfident: true
    })], [], 2000)!.exercise.targets[0]).toBe('b');
    expect(selectNext(s, [attempt({
      outcome: 'missed',
      overconfident: true
    })], [], 1000 + DAY)!.exercise.targets[0]).toBe('a');
    pack.propositions[1].dependsOn = ['c'];
    pack.propositions[0].dependsOn = ['b'];
    expect(dependentCount(pack, 'c')).toBe(2);
    expect(selectNext(s, [], [], 0)!.exercise.targets[0]).toBe('c');
    s = sessionFor(bank(['a', 'b']));
    expect(selectNext(s, [attempt({
      at: 2000
    }), attempt({
      id: 'b',
      targets: ['b'],
      exerciseId: 'b-0',
      at: 1000
    })], [], DAY + 3000)!.exercise.targets[0]).toBe('b');
  });
  it('skips the next selection after two consecutive misses', () => {
    const s = sessionFor();
    completed(s, 'a', 0, 'missed');
    completed(s, 'a', 1, 'missed', 'test/a');
    const history = [attempt({
      outcome: 'missed'
    }), attempt({
      id: 'b',
      exerciseId: 'a-1',
      at: 2000,
      outcome: 'missed'
    })];
    expect(selectNext(s, history, [], DAY + 3000)!.exercise.targets[0]).not.toBe('a');
  });
  it('retets need different exercise, cue and two intervening exercises; reserve slots', () => {
    const s = sessionFor();
    s.length = 5;
    completed(s, 'a', 0, 'assisted');
    expect(selectNext(s, [], [], 0)!.exercise.targets[0]).not.toBe('a');
    completed(s, 'b', 0);
    expect(selectNext(s, [], [], 0)!.retestKey).toBeUndefined();
    completed(s, 'c', 0);
    expect(selectNext(s, [], [], 0)!.retestKey).toBeUndefined();
    completed(s, 'd', 0);
    const c = selectNext(s, [], [], 0)!;
    expect(c.retestKey).toBe('test/a');
    expect(c.exercise.id).not.toBe('a-0');
    expect(c.exercise.cueClass).not.toBe('a-0');
  });
  it('every retest outcome removes pending flag, including miss; no loops', () => {
    for (const outcome of ['clean', 'assisted', 'missed'] as const) {
      const s = sessionFor();
      completed(s, 'a', 0, 'missed');
      completed(s, 'b', 0);
      completed(s, 'c', 0);
      completed(s, 'a', 1, outcome, 'test/a');
      expect(pendingRetests(s).size).toBe(0);
    }
  });
  it('drops impossible retests silently, serves eligible retest when no ordinary candidate', () => {
    const pack = bank(['a', 'b', 'c'], 1);
    pack.exercises.push(exercise('a-1', 'a', {
      cueClass: 'a-0'
    }));
    const s = sessionFor(pack);
    completed(s, 'a', 0, 'missed');
    expect(selectNext(s, [], [], 0)!.exercise.targets[0]).toBe('b');
    completed(s, 'b', 0);
    completed(s, 'c', 0);
    expect(selectNext(s, [], [], 0)!.retestKey).toBeUndefined();
    pack.exercises.at(-1)!.cueClass = 'different';
    expect(selectNext(s, [], [], 0)!.retestKey).toBe('test/a');
  });
  it('warmup prefers recall even when discrimination is wanted', () => {
    const pack = bank(['a'], 3);
    pack.exercises.push(exercise('d', 'a', {
      mode: 'discrimination'
    }));
    const history = [attempt(), attempt({
      id: 'b',
      at: 2000,
      exerciseId: 'a-1'
    })];
    expect(wantedMode(deriveProgress([pack], history).get('test/a')!)).toBe('discrimination');
    expect(selectNext(sessionFor(pack), history, [], 3000)!.exercise.mode).toBe('recall');
    const s = sessionFor(pack);
    completed(s, 'a', 0);
    completed(s, 'a', 1);
    expect(selectNext(s, history, [], 3000)!.exercise.mode).toBe('discrimination');
  });
  it('wanted mode, nearest easier fallback, closest difficulty, cue then never/least seen', () => {
    const pack = bank(['a'], 4),
      s = sessionFor(pack);
    s.entries = [{
      packId: 'other',
      exerciseId: 'x',
      primaryKey: 'other/x',
      cueClass: 'x',
      outcome: 'clean'
    }, {
      packId: 'other',
      exerciseId: 'y',
      primaryKey: 'other/y',
      cueClass: 'y',
      outcome: 'clean'
    }];
    pack.exercises[0].difficulty = 2;
    pack.exercises[1].difficulty = 3;
    expect(selectNext(s, [attempt()], [], 2000)!.exercise.id).toBe('a-1');
    pack.exercises.forEach(e => e.difficulty = 1);
    pack.exercises[1].cueClass = 'a-0';
    expect(selectNext(s, [attempt()], [], 2000)!.exercise.id).toBe('a-2');
    const history = [attempt(), attempt({
      id: 'b',
      at: 2000,
      exerciseId: 'a-1'
    })];
    pack.exercises.push(exercise('comp', 'a', {
      targets: ['a', 'a'],
      mode: 'composition'
    }));
    expect(selectNext(s, history, [], 3000)!.exercise.mode).toBe('recall');
  });
  it('composition requires recall on every target except when no alternative exists', () => {
    const pack = bank(['a', 'b'], 1);
    pack.exercises.push(exercise('comp', 'a', {
      targets: ['a', 'b'],
      mode: 'composition'
    }));
    const s = sessionFor(pack);
    expect(selectNext(s, [], [], 0)!.exercise.mode).toBe('recall');
    completed(s, 'a', 0);
    completed(s, 'b', 0);
    expect(selectNext(s, [], [], 0)!.exercise.id).toBe('comp');
    const history = [attempt(), attempt({
      id: 'b',
      targets: ['b'],
      exerciseId: 'b-0'
    })];
    expect(selectNext(s, history, [], 0)!.exercise.id).toBe('comp');
  });
  it('topic filter and early end, immutable session snapshots', () => {
    const data = dataFor();
    data.settings.topic = 'Absent';
    const s = newSession('id', data);
    data.packs[0].title = 'Updated';
    expect(s.packs[0].title).toBe('Teste');
    expect(advanceSession(s, [], [], 0).ended).toBe(true);
  });
  it('ranks secondary targets too, and two misses never end the session while exercises remain', () => {
    const pack = bank(['a', 'b', 'c'], 1);
    pack.exercises = pack.exercises.filter(e => e.targets[0] !== 'b');
    pack.exercises[0].targets = ['a', 'b'];
    const s = sessionFor(pack),
      history = [attempt(), attempt({
        id: 'c',
        exerciseId: 'c-0',
        targets: ['c']
      })];
    expect(selectNext(s, history, [], 2000)!.exercise.id).toBe('a-0');
    const lone = sessionFor(bank(['a'], 3));
    completed(lone, 'a', 0, 'missed');
    completed(lone, 'a', 1, 'missed', 'test/a');
    expect(selectNext(lone, [attempt({
      outcome: 'missed'
    }), attempt({
      id: 'b',
      exerciseId: 'a-1',
      at: 2000,
      outcome: 'missed'
    })], [], 3000)?.exercise.id).toBe('a-2');
  });
  it('considers all modes equally when no wanted or easier mode exists', () => {
    const pack = bank(['a', 'b', 'c'], 1);
    pack.exercises = [exercise('far', 'a', {
      mode: 'discrimination',
      difficulty: 3
    }), exercise('near', 'a', {
      mode: 'composition',
      difficulty: 1,
      targets: ['a', 'b']
    })];
    const s = sessionFor(pack);
    completed(s, 'b', 0);
    completed(s, 'c', 0);
    const history = [
      attempt({id:'a0',at:10}),
      attempt({id:'a1',at:20,exerciseId:'a-1'}),
      attempt({id:'b0',at:30,targets:['b'],exerciseId:'b-0'}),
      attempt({id:'b1',at:40,targets:['b'],exerciseId:'b-1'}),
      attempt({id:'miss',at:50,mode:'discrimination',exerciseId:'far',outcome:'missed'})
    ];
    expect(wantedMode(deriveProgress([pack],history).get('test/a')!)).toBe('recall');
    expect(selectNext(s, history, [], DAY+100)!.exercise.id).toBe('near');
  });
  it('simulates multiple days on the unchanged demo, no repeated exercises or crashes', () => {
    const data = dataFor(demoPack);
    const attempts: Attempt[] = [];
    for (let day = 0; day < 20; day++) {
      let s = newSession(`day-${day}`, data);
      s.length = 15;
      s = advanceSession(s, attempts, [], day * DAY);
      while (!s.ended) {
        const d = s.draft!,
          e = s.packs.find(p => p.id === d.packId)!.exercises.find(e => e.id === d.exerciseId)!;
        d.confidence = 'unsure';
        d.resolved = true;
        const a = concludeAttempt(`${day}-${s.entries.length}`, s, e, day * DAY + s.entries.length * 1000, s.entries.length % 4 !== 0);
        attempts.push(a);
        s.entries.at(-1)!.outcome = a.outcome;
        s = advanceSession(s, attempts, [], day * DAY + 20000);
      }
      expect(new Set(s.entries.map(e => e.exerciseId)).size).toBe(s.entries.length);
      expect(s.entries.length).toBeLessThanOrEqual(15);
    }
    expect([...deriveProgress([demoPack], attempts).values()].every(p => p.stage >= 0 && p.stage <= 5)).toBe(true);
  });
});
