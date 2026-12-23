import { CHALLENGE_EVERY, DAY, FRESH_DAYS, MAX_DIFFICULTY, MISS_SKIP_STREAK, MODES, RECENT_CUE_WINDOW, RETEST_GAP, WARMUP_COUNT } from './constants';
import { deriveProgress, emptyProgress, weakness, wantedMode } from './progress';
import { propositionKey, type Attempt, type Exercise, type Pack, type Report, type Session } from './types';
export interface Candidate {
  pack: Pack;
  exercise: Exercise;
  retestKey?: string;
}
const stable = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
export function dependentCount(pack: Pack, id: string): number {
  return pack.propositions.filter(p => {
    const todo = [...p.dependsOn],
      seen = new Set<string>();
    while (todo.length) {
      const d = todo.pop()!;
      if (d === id) return true;
      if (!seen.has(d)) {
        seen.add(d);
        todo.push(...(pack.propositions.find(p => p.id === d)?.dependsOn ?? []));
      }
    }
    return false;
  }).length;
}
export function pendingRetests(s: Session) {
  const pending = new Map<string, {
    index: number;
    cueClass: string;
    exerciseId: string;
  }>();
  s.entries.forEach((e, index) => {
    if (e.retestKey) pending.delete(e.retestKey);else if (e.outcome === 'missed' || e.outcome === 'assisted') pending.set(e.primaryKey, {
      index,
      cueClass: e.cueClass,
      exerciseId: e.exerciseId
    });
  });
  return pending;
}
export function selectNext(s: Session, attempts: Attempt[], reports: Report[], now: number): Candidate | undefined {
  if (s.entries.length >= s.length) return;
  const progress = deriveProgress(s.packs, attempts),
    last = s.entries.at(-1);
  let bank: Candidate[] = s.packs.flatMap(pack => pack.exercises.filter(e => !s.entries.some(x => x.packId === pack.id && x.exerciseId === e.id) && !reports.some(r => r.suspended && r.packId === pack.id && r.exerciseId === e.id) && (s.topic === '' || e.targets.some(t => pack.propositions.find(p => p.id === t)?.topic === s.topic))).map(exercise => ({
    pack,
    exercise
  })));
  if (!bank.length) return;
  // A streak skips exactly the next choice, not the entire rest of the session.
  const lastExercise = s.packs.find(p => p.id === last?.packId)?.exercises.find(e => e.id === last?.exerciseId);
  // It is a preference: with a single topic there may be nothing else to offer.
  const rested = bank.filter(c => !c.exercise.targets.some(t => {
    const p = progress.get(propositionKey(c.pack.id, t));
    return p && p.missStreak >= MISS_SKIP_STREAK && last?.outcome === 'missed' && last.packId === c.pack.id && lastExercise?.targets.includes(t);
  }));
  if (rested.length) bank = rested;
  const avoidPrevious = bank.filter(c => propositionKey(c.pack.id, c.exercise.targets[0]) !== last?.primaryKey);
  if (avoidPrevious.length) bank = avoidPrevious;
  // Hard slot: composition does not wait for recall to be demonstrated here, but an idea she
  // just missed is not pushed further, and a miss gives her an easier next exercise.
  // Only this session counts: yesterday's miss must not lock today's cases.
  const missedNow = (c: Candidate, t: string) => {
    const p = progress.get(propositionKey(c.pack.id, t))?.last;
    return p?.outcome === 'missed' && p.sessionId === s.id;
  };
  const seenAt = (c: Candidate) => Math.max(-1, ...attempts.filter(t => t.packId === c.pack.id && t.exerciseId === c.exercise.id).map(t => t.at));
  const justSeen = (c: Candidate) => seenAt(c) >= 0 && now - seenAt(c) < FRESH_DAYS * DAY;
  const hard = (s.entries.length + 1) % CHALLENGE_EVERY === 0 && last?.outcome !== 'missed'
    ? bank.filter(c => c.exercise.difficulty === MAX_DIFFICULTY && c.exercise.targets.every(t => !missedNow(c, t)))
    : [];
  const readyComposition = bank.filter(c => c.exercise.mode !== 'composition' || c.exercise.targets.every(t => progress.get(propositionKey(c.pack.id, t))?.modes.recall.demonstrated));
  if (readyComposition.length) bank = readyComposition;
  const pending = [...pendingRetests(s)].map(([key, v]) => ({
    key,
    ...v,
    choices: bank.filter(c => propositionKey(c.pack.id, c.exercise.targets[0]) === key && c.exercise.id !== v.exerciseId && c.exercise.cueClass !== v.cueClass)
  })).filter(p => p.choices.length);
  const eligible = pending.filter(p => s.entries.length - p.index - 1 >= RETEST_GAP);
  const notPending = (c: Candidate) => !pending.some(p => p.key === propositionKey(c.pack.id, c.exercise.targets[0]));
  const other = bank.filter(c => !pending.some(p => p.key === propositionKey(c.pack.id, c.exercise.targets[0])));
  let retestKey: string | undefined;
  if (eligible.length && (s.length - s.entries.length <= pending.length || !other.length)) {
    const p = eligible.sort((a, b) => a.index - b.index || stable(a.key, b.key))[0];
    bank = p.choices;
    retestKey = p.key;
  } else if (hard.some(notPending)) {
    // Oldest first, so every case is seen before any comes back.
    const free = hard.filter(notPending), oldest = Math.min(...free.map(seenAt));
    bank = free.filter(c => seenAt(c) === oldest);
  }
  else if (other.length) bank = other;
  // Otherwise only pending ideas remain and the gap is not met yet: keep practising them
  // rather than ending the session early.
  const avoid = bank.filter(c => propositionKey(c.pack.id, c.exercise.targets[0]) !== last?.primaryKey);
  if (avoid.length) bank = avoid;
  if (!retestKey && s.entries.length < WARMUP_COUNT) {
    const recall = bank.filter(c => c.exercise.mode === 'recall');
    if (recall.length) bank = recall;
  }
  const ranked = bank.flatMap(c => (retestKey ? [c.exercise.targets[0]] : c.exercise.targets).filter(t => retestKey || !s.topic || c.pack.propositions.find(p => p.id === t)?.topic === s.topic).map(target => ({
    ...c,
    target
  })));
  ranked.sort((a, b) => {
    const ak = propositionKey(a.pack.id, a.target),
      bk = propositionKey(b.pack.id, b.target),
      ap = progress.get(ak) ?? emptyProgress(),
      bp = progress.get(bk) ?? emptyProgress();
    if (ak !== bk) {
      const due = (p: typeof ap) => p.dueAt === undefined || p.dueAt <= now ? 1 : 0;
      return due(bp) - due(ap) || weakness(bp) - weakness(ap) || dependentCount(b.pack, b.target) - dependentCount(a.pack, a.target) || ap.lastAt - bp.lastAt || stable(ak, bk);
    }
    const wanted = wantedMode(ap),
      wi = MODES.indexOf(wanted),
      modeRank = (c: Candidate) => c.exercise.mode === wanted ? 0 : MODES.indexOf(c.exercise.mode) < wi ? wi - MODES.indexOf(c.exercise.mode) : 10;
    const recentCues = new Set(attempts.filter(t => t.packId === a.pack.id && t.targets.includes(a.target)).sort((a, b) => b.at - a.at || stable(b.id, a.id)).slice(0, RECENT_CUE_WINDOW).map(t => t.cueClass));
    return modeRank(a) - modeRank(b) || Number(justSeen(a)) - Number(justSeen(b)) || Math.abs(a.exercise.difficulty - ap.modes[a.exercise.mode].difficulty) - Math.abs(b.exercise.difficulty - bp.modes[b.exercise.mode].difficulty) || Number(recentCues.has(a.exercise.cueClass)) - Number(recentCues.has(b.exercise.cueClass)) || seenAt(a) - seenAt(b) || stable(a.exercise.id, b.exercise.id);
  });
  if (!ranked.length) return;
  return {
    pack: ranked[0].pack,
    exercise: ranked[0].exercise,
    retestKey
  };
}
