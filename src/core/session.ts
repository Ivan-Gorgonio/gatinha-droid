import { answerFingerprint, answerText, correctAnswer, grade, isAnswered, isOverconfident, outcomeFor } from './answers';
import { selectNext } from './select';
import { propositionKey, type AppData, type Attempt, type Draft, type Exercise, type Pack, type Session } from './types';
export const newSession = (id: string, data: AppData): Session => ({
  id,
  length: data.settings.sessionLength,
  topic: data.settings.topic,
  packs: structuredClone(data.packs),
  entries: [],
  ended: false
});
export function advanceSession(session: Session, attempts: Attempt[], reports: AppData['reports'], now: number): Session {
  const s = structuredClone(session),
    next = selectNext(s, attempts, reports, now);
  if (!next) {
    s.ended = true;
    delete s.draft;
    return s;
  }
  const {
    pack,
    exercise,
    retestKey
  } = next;
  s.entries.push({
    packId: pack.id,
    exerciseId: exercise.id,
    primaryKey: propositionKey(pack.id, exercise.targets[0]),
    cueClass: exercise.cueClass,
    retestKey
  });
  s.draft = {
    packId: pack.id,
    exerciseId: exercise.id,
    answers: {},
    reasoning: '',
    wrongTries: 0,
    hintsUsed: 0,
    mistakeKinds: [],
    firstWrong: false,
    resolved: false,
    checks: []
  };
  return s;
}
export function submitAnswer(e: Exercise, draft: Draft): Draft {
  const d = structuredClone(draft);
  if (d.resolved || !d.confidence || !e.fields.every(f => isAnswered(f, d.answers[f.id])) || d.lastWrong === answerFingerprint(d.answers)) return d;
  const result = grade(e, d.answers);
  if (!d.firstAnswer) {
    d.firstAnswer = structuredClone(d.answers);
    d.firstWrong = !result.correct;
  }
  if (result.correct) {
    d.resolved = true;
    d.feedback = 'Certo';
    delete d.wrongField;
  } else {
    d.wrongTries++;
    d.lastWrong = answerFingerprint(d.answers);
    d.wrongField = result.firstWrong;
    d.feedback = `Ainda não está certo. ${result.feedback}`;
    if (result.mistake && !d.mistakeKinds.includes(result.mistake.kind)) d.mistakeKinds.push(result.mistake.kind);
  }
  return d;
}
export function concludeAttempt(id: string, s: Session, e: Exercise, now: number, solved: boolean): Attempt {
  const d = s.draft!;
  return {
    id,
    packId: d.packId,
    exerciseId: e.id,
    targets: [...e.targets],
    mode: e.mode,
    difficulty: e.difficulty,
    cueClass: e.cueClass,
    at: now,
    sessionId: s.id,
    outcome: outcomeFor(solved, d.wrongTries, d.hintsUsed),
    wrongTries: d.wrongTries,
    hintsUsed: d.hintsUsed,
    confidence: d.confidence ?? 'guess',
    overconfident: isOverconfident(d.confidence ?? 'guess', d.firstWrong),
    mistakeKinds: [...d.mistakeKinds],
    reasoning: d.reasoning
  };
}
export function conversationText(e: Exercise, d: Draft, pack?: Pack): string {
  const list = (value: (f: Exercise['fields'][number]) => string) => e.fields.map(f => `- ${f.label}: ${value(f)}`).join('\n');
  const figure = pack?.figures?.find(f => f.id === e.figure?.id);
  return `Ajude-me a encontrar a primeira falha no meu raciocínio fazendo perguntas, uma de cada vez.\n\nEnunciado: ${e.statement}${figure ? `\n(o exercício tem uma figura: ${figure.alt})` : ''}\n\nMeu raciocínio: ${d.reasoning || '(não escrevi)'}\n\nMinha primeira resposta:\n${d.firstAnswer ? list(f => answerText(f, d.firstAnswer![f.id])) : '(não respondi)'}\n\nRespostas corretas:\n${list(correctAnswer)}\n\nResolução: ${e.solution}`;
}
