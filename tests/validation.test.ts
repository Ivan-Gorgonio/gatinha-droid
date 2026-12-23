import { describe, expect, it } from 'vitest';
import { validatePack } from '../src/core/validatePack';
import { copyDemo } from './fixtures';
import { checkPack, normalizeQuote, quoteExists } from '../tools/check-pack';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
describe('pack validator', () => {
  it('accepts the demo pack', () => {
    const demo = copyDemo();
    expect(demo.exercises).toHaveLength(26);
    expect(validatePack(demo)).toEqual([]);
  });
  it.each([null, 42, 'text', [], {}, {
    formatVersion: 2,
    sources: [null],
    propositions: [1],
    exercises: [null]
  }, {
    formatVersion: {
      toString: null,
      valueOf: null
    },
    sources: [{
      kind: {
        toString: null,
        valueOf: null
      }
    }],
    exercises: [{
      difficulty: {
        valueOf: null,
        toString: null
      },
      mode: {
        toString: null
      }
    }]
  }])('does not throw on arbitrary JSON (%j)', value => {
    expect(() => validatePack(value)).not.toThrow();
    expect(validatePack(value).length).toBeGreaterThan(0);
  });
  it('collects all errors with paths and messages', () => {
    const p = copyDemo();
    p.id = 'bad / id';
    p.version = 0;
    p.formatVersion = 2 as 1;
    p.propositions[0].dependsOn = ['missing'];
    p.exercises[0].targets = ['absent'];
    p.exercises[0].hints = [];
    p.exercises[0].reasoningSteps = [];
    p.exercises[0].fields = [];
    const errors = validatePack(p);
    expect(errors.length).toBeGreaterThanOrEqual(8);
    expect(errors.every(e => e.path && e.message)).toBe(true);
  });
  it('rejects duplicate identifiers, option values, nonexistent answers, targets and cycles', () => {
    const p = copyDemo();
    p.propositions[1].dependsOn = ['baro'];
    p.exercises[1].id = p.exercises[0].id;
    p.exercises[0].fields.push({
      ...p.exercises[0].fields[0]
    });
    p.exercises[0].targets = ['baro', 'baro'];
    p.exercises[2].fields = [{
      id: 'x',
      label: 'X',
      type: 'choice',
      options: [{
        value: 'a',
        label: 'A'
      }, {
        value: 'a',
        label: 'B'
      }],
      answer: 'missing'
    }];
    const messages = validatePack(p).map(e => e.message).join(' ');
    expect(messages).toContain('Ciclo');
    expect(messages).toContain('repetido');
    expect(messages).toContain('Resposta não encontrada');
  });
  it('rejects invalid mistake conditions and conditions matching correct responses', () => {
    const p = copyDemo();
    p.exercises[0].mistakes = [{
      when: {
        fc: 'up'
      },
      kind: 'execution',
      feedback: 'X'
    }, {
      when: {
        absent: 'up'
      },
      kind: 'execution',
      feedback: 'X'
    }, {
      when: {},
      kind: 'execution',
      feedback: 'X'
    }];
    const errors = validatePack(p);
    expect(errors.filter(e => e.path.includes('mistakes')).length).toBe(3);
  });
  it('requires two composition targets, evidence outside demo, safe source URLs and field schemas', () => {
    const p = copyDemo();
    p.demo = false;
    p.sources = [{
      id: 's',
      title: 'Fonte',
      kind: 'site',
      url: 'javascript:alert(1)'
    }];
    p.exercises[0].mode = 'composition';
    p.exercises[1].fields = [{
      id: 'm',
      label: 'M',
      type: 'multi',
      options: [{
        value: 'a',
        label: 'A'
      }],
      answer: ['missing']
    }, {
      id: 't',
      label: 'T',
      type: 'text',
      accepted: []
    }];
    const errors = validatePack(p);
    expect(errors.some(e => e.path === 'sources[0].url')).toBe(true);
    expect(errors.some(e => e.path === 'exercises[0].targets')).toBe(true);
    expect(errors.filter(e => e.path.endsWith('.evidence'))).toHaveLength(copyDemo().exercises.length);
    expect(errors.some(e => e.path.endsWith('.accepted'))).toBe(true);
  });
  it('permits paragraphs and bold as plain text without interpreting HTML', () => {
    const p = copyDemo();
    p.exercises[0].statement = '<script>bad()</script>\n\n**texto**';
    expect(validatePack(p)).toEqual([]);
  });
});
describe('source quote checker', () => {
  const text = '=== p. 1 ===\nO fluxo sanguí-\nneo aumenta com a pressão.\n\n=== p. 2 ===\nOutra página com um trecho diferente.';
  it('matches whitespace and end-of-line hyphenation on the cited page only', () => {
    expect(normalizeQuote('sanguí-\r\n neo')).toBe('sanguíneo');
    expect(quoteExists(text, '1', 'O fluxo sanguíneo aumenta com a pressão.')).toBe(true);
    expect(quoteExists(text, '2', 'O fluxo sanguíneo aumenta com a pressão.')).toBe(false);
    expect(quoteExists(text, '3', 'O fluxo sanguíneo aumenta com a pressão.')).toBe(false);
    expect(quoteExists(text, '1', 'Uma citação que não existe aqui.')).toBe(false);
    expect(quoteExists(text, '1', 'O fluxo')).toBe(false);
  });
  it('checks real source files, absent source, short quotes, warnings, and demo exemption', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'gatinha-quotes-'));
    try {
      await writeFile(join(dir, 's.txt'), text);
      const p = copyDemo();
      p.demo = false;
      p.sources = [{
        id: 's',
        title: 'Fonte',
        kind: 'livro'
      }];
      p.exercises.forEach(e => e.evidence = [{
        sourceId: 's',
        page: '1',
        quote: 'O fluxo sanguíneo aumenta com a pressão.'
      }]);
      expect((await checkPack(p, dir)).errors).toEqual([]);
      p.exercises[0].evidence[0].page = '2';
      expect((await checkPack(p, dir)).errors).toHaveLength(1);
      p.exercises[0].evidence[0].quote = 'fluxo';
      expect((await checkPack(p, dir)).errors[0].message).toContain('20');
      p.sources[0].id = 'missing';
      p.exercises.forEach(e => e.evidence = [{
        sourceId: 'missing',
        page: '1',
        quote: 'O fluxo sanguíneo aumenta com a pressão.'
      }]);
      expect((await checkPack(p, dir)).errors).toHaveLength(copyDemo().exercises.length);
      const d = copyDemo();
      d.exercises = d.exercises.filter(e => e.id !== 'baro-r2');
      d.exercises[0].statement = d.propositions[0].text;
      const checked = await checkPack(d, dir);
      expect(checked.errors).toEqual([]);
      expect(checked.warnings.length).toBeGreaterThanOrEqual(2);
    } finally {
      await rm(dir, {
        recursive: true,
        force: true
      });
    }
  });
});
