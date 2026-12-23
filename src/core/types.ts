export type Mode = 'recall' | 'discrimination' | 'composition';
export type Outcome = 'clean' | 'assisted' | 'missed';
export type Confidence = 'guess' | 'unsure' | 'sure';
export interface Source {
  id: string;
  title: string;
  kind: 'livro' | 'slides' | 'site' | 'outro';
  url?: string;
}
export interface Proposition {
  id: string;
  text: string;
  topic: string;
  dependsOn: string[];
}
export interface Option {
  value: string;
  label: string;
}
export interface Figure {
  id: string;
  src: string;
  width: number;
  height: number;
  alt: string;
  credit: string;
}
export interface Point {
  value: string;
  label: string;
  x: number;
  y: number;
}
export type Field = {
  id: string;
  label: string;
} & ({
  type: 'direction';
  answer: 'up' | 'down' | 'same';
} | {
  type: 'choice';
  options: Option[];
  answer: string;
} | {
  type: 'multi';
  options: Option[];
  answer: string[];
} | {
  type: 'point';
  points: Point[];
  answer: string;
} | {
  type: 'text';
  accepted: string[];
});
export interface Mistake {
  when: Record<string, string>;
  kind: 'cue-miss' | 'discrimination' | 'execution' | 'structural';
  feedback: string;
}
export interface Exercise {
  id: string;
  targets: string[];
  mode: Mode;
  difficulty: 1 | 2 | 3;
  cueClass: string;
  statement: string;
  figure?: { id: string; marker?: { x: number; y: number } };
  fields: Field[];
  reasoningSteps: string[];
  hints: string[];
  mistakes: Mistake[];
  solution: string;
  evidence: {
    sourceId: string;
    page: string;
    quote: string;
  }[];
}
export interface Pack {
  formatVersion: 1;
  id: string;
  title: string;
  version: number;
  demo?: boolean;
  sources: Source[];
  propositions: Proposition[];
  exercises: Exercise[];
  figures?: Figure[];
}
export interface Attempt {
  id: string;
  packId: string;
  exerciseId: string;
  targets: string[];
  mode: Mode;
  difficulty: 1 | 2 | 3;
  cueClass: string;
  at: number;
  sessionId: string;
  outcome: Outcome;
  wrongTries: number;
  hintsUsed: number;
  confidence: Confidence;
  overconfident: boolean;
  mistakeKinds: string[];
  reasoning?: string;
}
export type Answers = Record<string, string | string[]>;
export interface Draft {
  packId: string;
  exerciseId: string;
  answers: Answers;
  reasoning: string;
  confidence?: Confidence;
  firstAnswer?: Answers;
  lastWrong?: string;
  wrongTries: number;
  hintsUsed: number;
  mistakeKinds: string[];
  firstWrong: boolean;
  resolved: boolean;
  feedback?: string;
  wrongField?: string;
  checks: string[];
}
export interface SessionEntry {
  packId: string;
  exerciseId: string;
  primaryKey: string;
  cueClass: string;
  outcome?: Outcome;
  retestKey?: string;
}
export interface Session {
  id: string;
  length: 5 | 10 | 15;
  topic: string;
  packs: Pack[];
  entries: SessionEntry[];
  draft?: Draft;
  ended: boolean;
}
export interface Report {
  id: string;
  packId: string;
  exerciseId: string;
  note: string;
  at: number;
  suspended: boolean;
}
export interface Settings {
  sessionLength: 5 | 10 | 15;
  topic: string;
  lastBackupAt?: number;
  installDismissed?: boolean;
}
export interface AppData {
  packs: Pack[];
  attempts: Attempt[];
  reports: Report[];
  settings: Settings;
  activeSession: Session | null;
}
export interface ValidationError {
  path: string;
  message: string;
}
export const propositionKey = (packId: string, id: string) => `${packId}/${id}`;
