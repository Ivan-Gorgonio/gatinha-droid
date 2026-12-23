// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import type { Pack } from '../src/core/types';
import { validatePack } from '../src/core/validatePack';
import { answerText, fieldCorrect, grade, isAnswered } from '../src/core/answers';
import { buildBackup, emptyData, validateBackup } from '../src/core/backup';
import { advanceSession, conversationText, newSession } from '../src/core/session';
import { openDatabase, readData, restoreBackup, saveData } from '../src/storage/db';
import { ExerciseScreen } from '../src/ui/ExerciseScreen';
import { App } from '../src/ui/App';
import { checkPack } from '../tools/check-pack';

// Independent of the demo, which can be edited concurrently.
function figurePack(): Pack {
  return {
    formatVersion: 1, id: 'figures', title: 'Figuras', version: 1, demo: true, sources: [],
    propositions: [{ id: 'a', text: 'Uma ideia', topic: 'Anatomia', dependsOn: [] }],
    figures: [{ id: 'f', src: 'data:image/svg+xml;base64,PHN2Zy8+', width: 400, height: 200, alt: 'Esquema de estruturas', credit: 'Autora, CC0' }],
    exercises: [{ id: 'e', targets: ['a'], mode: 'recall', difficulty: 2, cueClass: 'figura',
      statement: 'Toque na estrutura solicitada.', figure: { id: 'f' },
      fields: [{ id: 'p', type: 'point', label: 'Estrutura', answer: 'a', points: [
        { value: 'a', label: 'Nome secreto correto', x: 0, y: 0 },
        { value: 'b', label: 'Nome secreto errado', x: 100, y: 100 }
      ] }], reasoningSteps: ['Compare as estruturas.'], hints: ['Observe o formato.'],
      mistakes: [{ when: { p: 'b' }, kind: 'discrimination', feedback: 'Observe novamente.' }],
      solution: 'Compare o formato.', evidence: [] }]
  };
}
function figureData() {
  const data = { ...emptyData(), packs: [figurePack()] };
  data.activeSession = advanceSession(newSession('s', data), [], [], 0);
  return data;
}
beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { cb(0); return 0; });
  window.scrollTo = vi.fn();
  location.hash = '#home';
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('figure contract', () => {
  it('accepts all image types and grades exact point values with labels in answer text', () => {
    const p = figurePack(), e = p.exercises[0], f = e.fields[0];
    for (const mime of ['png', 'jpeg', 'webp', 'svg+xml']) {
      p.figures![0].src = `data:image/${mime};base64,AAAA`;
      expect(validatePack(p)).toEqual([]);
    }
    expect(isAnswered(f, 'a')).toBe(true);
    for (const value of ['A', ' a ', 'Nome secreto correto', '', ['a']]) {
      expect(isAnswered(f, value)).toBe(false);
      expect(fieldCorrect(f, value)).toBe(false);
    }
    expect(fieldCorrect(f, 'a')).toBe(true);
    expect(grade(e, { p: 'b' }).mistake?.kind).toBe('discrimination');
    expect(answerText(f, 'a')).toBe('Nome secreto correto');
  });
  it('measures distance in width units, including the exact 13 boundary', () => {
    const p = figurePack(), f = p.exercises[0].fields[0];
    if (f.type !== 'point') throw Error();
    f.points[1] = { ...f.points[1], x: 0, y: 26 };
    expect(validatePack(p)).toEqual([]);
    f.points[1].y = 25.99;
    expect(validatePack(p).some(e => e.message.includes('13%'))).toBe(true);
    p.figures![0].height = 400;
    f.points[1].y = 13;
    expect(validatePack(p)).toEqual([]);
  });
  it('accepts an image at 2 MB and rejects one byte more', () => {
    const p = figurePack();
    const payload = Buffer.alloc(2 * 1024 * 1024);
    p.figures![0].src = `data:image/png;base64,${payload.toString('base64')}`;
    expect(validatePack(p)).toEqual([]);
    p.figures![0].src = `data:image/png;base64,${Buffer.concat([payload, Buffer.alloc(1)]).toString('base64')}`;
    expect(validatePack(p).some(e => e.message.includes('2 MB'))).toBe(true);
  });
  it('rejects invalid nested data without throwing', () => {
    const mutations: ((p: any) => void)[] = [
      p => p.figures = null, p => p.figures = [null], p => p.figures.push(p.figures[0]),
      p => p.figures[0].src = 'https://example.com/a.svg',
      p => p.figures[0].src = 'data:image/gif;base64,AAAA',
      p => p.figures[0].src = 'data:image/png;base64,A===',
      p => p.figures[0].src = 'data:image/png;base64,' + 'AAAA'.repeat(700000),
      p => p.figures[0].width = { toString: null }, p => p.figures[0].height = Infinity,
      p => p.figures[0].alt = '', p => p.figures[0].credit = '',
      p => p.exercises[0].figure = null, p => p.exercises[0].figure.id = 'missing',
      p => delete p.exercises[0].figure, p => p.exercises[0].figure.marker = { x: -1, y: NaN },
      p => p.exercises[0].fields[0].points = [null],
      p => p.exercises[0].fields[0].points[1].value = 'a',
      p => p.exercises[0].fields[0].points[1].x = 101,
      p => p.exercises[0].fields[0].answer = 'missing',
      p => p.exercises[0].fields[0].points = Array(9).fill(p.exercises[0].fields[0].points[0]),
      p => p.exercises[0].mistakes[0].when.p = 'a'
    ];
    for (const mutate of mutations) {
      const p = figurePack(); mutate(p);
      expect(() => validatePack(p)).not.toThrow();
      expect(validatePack(p).length).toBeGreaterThan(0);
    }
  });
  it('warns about unused figures, empty-looking credits and first point bias', async () => {
    const p = figurePack();
    p.figures!.push({ ...p.figures![0], id: 'unused', credit: ' — ' });
    p.exercises = Array.from({ length: 5 }, (_, i) => ({ ...p.exercises[0], id: `e${i}` }));
    const result = await checkPack(p);
    expect(result.errors).toEqual([]);
    expect(result.warnings.join(' ')).toContain('não utilizada');
    expect(result.warnings.join(' ')).toContain('crédito parece vazio');
    expect(result.warnings.join(' ')).toContain('primeira opção');
  });
});

describe('figures in study and storage', () => {
  it('accepts point drafts and first answers in backups and rejects unknown values', () => {
    const data = figureData(), draft = data.activeSession!.draft!;
    draft.answers = { p: 'b' };
    draft.firstAnswer = { p: 'b' };
    draft.confidence = 'unsure';
    expect(validateBackup(buildBackup(data, 0))).toEqual([]);
    draft.answers.p = 'unknown';
    expect(validateBackup(buildBackup(data, 0)).some(e => e.path.endsWith('answers.p'))).toBe(true);
    draft.answers.p = 'a';
    draft.firstAnswer.p = 'unknown';
    expect(validateBackup(buildBackup(data, 0)).some(e => e.path.endsWith('firstAnswer'))).toBe(true);
  });
  it('solves a point exercise by tapping the correct point', async () => {
    const db = await openDatabase();
    await saveData(db, figureData());
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Continuar' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Ponto 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tenho certeza' }));
    fireEvent.click(screen.getByRole('button', { name: 'Conferir' }));
    await screen.findByRole('heading', { name: 'Respostas' });
    expect(document.querySelector('.point-legend')?.textContent).toContain('Nome secreto correto');
    expect(document.querySelector('.point-wrong')).toBeNull();
    expect(document.querySelector('dd')?.textContent).toBe('Nome secreto correto');
    await waitFor(async () => expect((await readData(db)).attempts[0]?.outcome).toBe('clean'));
    db.close();
  });
  it('resumes taps and reasoning, reveals labels only on resolution, and backs up the whole snapshot', async () => {
    const db = await openDatabase();
    const data = figureData();
    await saveData(db, data);
    const view = render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Continuar' }));
    await screen.findByRole('button', { name: 'Ponto 2' });
    expect(document.querySelectorAll('figure img')).toHaveLength(1);
    expect(document.querySelector('fieldset img')).toBeTruthy();
    expect(document.body.innerHTML).not.toContain('Nome secreto');
    expect(document.querySelector('figure img')?.getAttribute('width')).toBe('400');
    fireEvent.click(screen.getByRole('button', { name: 'Ponto 2' }));
    fireEvent.click(screen.getByRole('button', { name: 'Chutei' }));
    fireEvent.input(screen.getByLabelText(/Como você pensou/), { target: { value: 'Meu caminho' } });
    await waitFor(async () => expect((await readData(db)).activeSession?.draft?.reasoning).toBe('Meu caminho'));
    view.unmount(); location.hash = '#home';
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Continuar' }));
    await screen.findByRole('button', { name: 'Ponto 2' });
    expect(screen.getByRole('button', { name: 'Ponto 2' }).getAttribute('aria-pressed')).toBe('true');
    expect(document.body.innerHTML).not.toContain('Nome secreto');
    fireEvent.click(screen.getByRole('button', { name: 'Conferir' }));
    await screen.findByText(/Ainda não está certo/);
    fireEvent.click(screen.getByRole('button', { name: 'Encerrar e ver a resolução' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sim, ver a resolução' }));
    await screen.findByRole('heading', { name: 'Respostas' });
    expect(document.querySelector('.point-correct')?.textContent).toContain('✓');
    expect(document.querySelector('.point-wrong')?.textContent).toContain('×');
    expect(document.querySelector('.point-legend')?.textContent).toContain('Nome secreto errado');
    await waitFor(async () => expect((await readData(db)).attempts).toHaveLength(1));
    const saved = await readData(db), backup = JSON.parse(JSON.stringify(buildBackup(saved, 10)));
    expect(validateBackup(backup)).toEqual([]);
    expect(conversationText(data.packs[0].exercises[0], saved.activeSession!.draft!, data.packs[0])).toContain('(o exercício tem uma figura: Esquema de estruturas)');
    await restoreBackup(db, backup);
    expect(await readData(db)).toEqual(saved);
    db.close();
  });
  it('shows marker descriptions, repeated images for multiple point fields, and ordinary figures', () => {
    const data = figureData(), pack = data.packs[0], e = pack.exercises[0];
    e.figure!.marker = { x: 25, y: 50 };
    const props = { pack, exercise: e, session: data.activeSession!, onDraft: vi.fn(), onSubmit: vi.fn(), onGiveUp: vi.fn(), onNext: vi.fn(), onReport: vi.fn(), reported: false };
    const view = render(<ExerciseScreen {...props} />);
    expect(screen.getAllByText('Uma estrutura está marcada na figura')).toHaveLength(2);
    expect(document.querySelector('.figure-marker')?.getAttribute('aria-hidden')).toBe('true');
    expect(document.querySelectorAll('figure img')).toHaveLength(2);
    delete e.figure!.marker;
    e.fields.push({ ...e.fields[0], id: 'p2' });
    view.rerender(<ExerciseScreen {...props} />);
    expect(document.querySelectorAll('figure img')).toHaveLength(3);
    e.fields = [{ id: 't', label: 'Texto', type: 'text', accepted: ['x'] }];
    view.rerender(<ExerciseScreen {...props} />);
    expect(document.querySelectorAll('figure img')).toHaveLength(1);
    expect(document.querySelector('figure figcaption')?.textContent).toBe('Autora, CC0');
    expect(document.querySelectorAll('svg')).toHaveLength(0);
  });
  it('does not write images per keystroke and retains the session pack after installed pack updates', async () => {
    const db = await openDatabase('writes'), data = figureData();
    await saveData(db, data);
    const original = db.transaction.bind(db), writes: unknown[] = [];
    db.transaction = ((...args: Parameters<IDBDatabase['transaction']>) => {
      const tx = original(...args), objectStore = tx.objectStore.bind(tx);
      tx.objectStore = ((name: string) => {
        const store = objectStore(name), put = store.put.bind(store);
        store.put = ((value: unknown) => { writes.push(value); return put(value); }) as typeof store.put;
        return store;
      }) as typeof tx.objectStore;
      return tx;
    }) as typeof db.transaction;
    const next = { ...data, activeSession: { ...data.activeSession!, draft: { ...data.activeSession!.draft!, reasoning: 'abc' } } };
    await saveData(db, next, true);
    expect(JSON.stringify(writes)).not.toContain('data:image');
    db.transaction = original;
    await saveData(db, { ...next, packs: [{ ...data.packs[0], version: 2, figures: [] }] });
    db.close();
    const reopened = await openDatabase('writes'), loaded = await readData(reopened);
    expect(loaded.packs[0].version).toBe(2);
    expect(loaded.activeSession?.packs[0].version).toBe(1);
    expect(loaded.activeSession?.packs[0].figures?.[0].src).toContain('data:image');
    expect(loaded.activeSession?.draft?.reasoning).toBe('abc');
    reopened.close();
  });
  it('loads legacy embedded session snapshots and packs without figures', async () => {
    const db = await openDatabase('legacy'), data = figureData();
    delete data.packs[0].figures;
    delete data.packs[0].exercises[0].figure;
    data.packs[0].exercises[0].fields = [{ id: 't', type: 'text', label: 'Texto', accepted: ['x'] }];
    data.packs[0].exercises[0].mistakes = [];
    data.activeSession!.packs = data.packs;
    await saveData(db, data);
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('activeSession', 'readwrite');
      tx.objectStore('activeSession').put({ id: 'active', value: data.activeSession });
      tx.objectStore('activeSession').delete('packs');
      tx.oncomplete = () => resolve(); tx.onabort = () => reject(tx.error);
    });
    expect(await readData(db)).toEqual(data);
    await saveData(db, data);
    expect(await readData(db)).toEqual(data);
    expect(validateBackup(buildBackup(data, 0))).toEqual([]);
    db.close();
  });
});
