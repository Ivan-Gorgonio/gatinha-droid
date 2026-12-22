import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { buildBackup, emptyData, validateBackup } from '../src/core/backup';
import { openDatabase, readData, restoreBackup, saveData } from '../src/storage/db';
import { advanceSession, newSession } from '../src/core/session';
import { attempt, dataFor } from './fixtures';
describe('backup and IndexedDB', () => {
  it('accepts a resumable multi-answer field after every selection has been unchecked', () => {
    const data = dataFor();
    data.packs[0].exercises[0].fields.push({id:'multi',label:'Selecione',type:'multi',options:[{value:'x',label:'X'}],answer:['x']});
    data.activeSession = advanceSession(newSession('partial',data),[],[],0);
    data.activeSession.draft!.answers = {multi:[]};
    expect(validateBackup(buildBackup(data,1000))).toEqual([]);
  });
  it('round trips all stores and resumable draft', async () => {
    const db = await openDatabase(`round-${crypto.randomUUID()}`);
    try {
      const data = dataFor();
      data.attempts = [attempt()];
      data.reports = [{
        id: 'r',
        packId: 'test',
        exerciseId: 'a-0',
        at: 1000,
        note: 'Rever',
        suspended: true
      }];
      data.activeSession = advanceSession(newSession('session', data), data.attempts, data.reports, 2000);
      data.activeSession.draft!.reasoning = 'Meu caminho';
      data.activeSession.draft!.answers = {
        fc: 'up'
      };
      const backup = JSON.parse(JSON.stringify(buildBackup(data, 3000)));
      expect(validateBackup(backup)).toEqual([]);
      await saveData(db, data);
      expect(await readData(db)).toEqual(data);
      await restoreBackup(db, buildBackup(emptyData(), 4000));
      expect(await readData(db)).toEqual(emptyData());
      await restoreBackup(db, backup);
      expect(await readData(db)).toEqual(data);
    } finally {
      db.close();
    }
  });
  it('rejects invalid backup before writing, leaving every store intact', async () => {
    const db = await openDatabase(`bad-${crypto.randomUUID()}`);
    try {
      const data = dataFor();
      data.attempts = [attempt()];
      await saveData(db, data);
      const bad = buildBackup(emptyData(), 0);
      (bad.data as unknown as {
        attempts: unknown[];
      }).attempts = [{
        id: 'broken',
        at: 'today'
      }];
      await expect(restoreBackup(db, bad)).rejects.toThrow('data.attempts');
      expect(await readData(db)).toEqual(data);
    } finally {
      db.close();
    }
  });
  it('aborted single-transaction restore cannot partially replace packs', async () => {
    const db = await openDatabase(`abort-${crypto.randomUUID()}`);
    try {
      const data = dataFor();
      await saveData(db, data);
      const backup = buildBackup(dataFor(), 1);
      const original = db.transaction.bind(db);
      db.transaction = ((...args: Parameters<IDBDatabase['transaction']>) => {
        const tx = original(...args);
        if (args[1] === 'readwrite') queueMicrotask(() => tx.abort());
        return tx;
      }) as IDBDatabase['transaction'];
      await expect(restoreBackup(db, backup)).rejects.toThrow();
      db.transaction = original;
      expect(await readData(db)).toEqual(data);
    } finally {
      db.close();
    }
  });
  it('ordinary writes preserve append-only attempts even if a stale snapshot omits or changes them', async () => {
    const db = await openDatabase(`append-${crypto.randomUUID()}`);
    try {
      const data = dataFor();
      data.attempts = [attempt()];
      await saveData(db, data);
      await saveData(db, {
        ...data,
        attempts: [attempt({
          outcome: 'missed'
        })]
      });
      expect((await readData(db)).attempts[0].outcome).toBe('clean');
      await saveData(db, {
        ...data,
        attempts: []
      });
      expect((await readData(db)).attempts).toHaveLength(1);
    } finally {
      db.close();
    }
  });
  it('validates arbitrary JSON, malformed nested packs, reports/settings, drafts and duplicates', () => {
    for (const value of [null, {}, [], {
      format: 'x'
    }, {
      format: 'gatinha-droid-backup',
      version: 1,
      exportedAt: 0,
      data: {
        packs: [],
        attempts: [{
          mode: {
            toString: null
          },
          outcome: {
            toString: null
          },
          confidence: {
            toString: null
          }
        }],
        reports: [null],
        settings: {
          sessionLength: {
            toString: null
          }
        },
        activeSession: {
          length: {
            toString: null
          }
        }
      }
    }]) {
      expect(() => validateBackup(value)).not.toThrow();
      expect(validateBackup(value).length).toBeGreaterThan(0);
    }
    const good = buildBackup(dataFor(), 0);
    good.data.attempts = [attempt(), attempt()];
    expect(validateBackup(good).some(e => e.path.endsWith('.id'))).toBe(true);
    good.data.attempts = [];
    good.data.activeSession = advanceSession(newSession('s', good.data), [], [], 0);
    good.data.activeSession.draft!.exerciseId = 'missing';
    expect(validateBackup(good).length).toBeGreaterThan(0);
  });
});
