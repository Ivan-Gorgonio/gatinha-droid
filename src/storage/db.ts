import { emptyData, validateBackup } from '../core/backup';
import type { AppData } from '../core/types';
// Packs are immutable in app state; keep image payloads out of draft writes.
const saved = new WeakMap<IDBDatabase, { packs: AppData['packs']; sessionPacks?: AppData['packs'] }>();
const STORES = ['packs', 'attempts', 'reports', 'settings', 'activeSession'] as const;
export function openDatabase(name = 'gatinha-droid'): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => {
      for (const name of STORES) r.result.createObjectStore(name, {
        keyPath: 'id'
      });
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
const request = <T,>(r: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});
export async function readData(db: IDBDatabase): Promise<AppData> {
  const tx = db.transaction([...STORES], 'readonly');
  const [packs, attempts, reports, settings, session, snapshot] = await Promise.all([request(tx.objectStore('packs').getAll()), request(tx.objectStore('attempts').getAll()), request(tx.objectStore('reports').getAll()), request(tx.objectStore('settings').get('settings')), request(tx.objectStore('activeSession').get('active')), request(tx.objectStore('activeSession').get('packs'))]);
  const activeSession = session?.value ?? null;
  const legacySnapshot = !!activeSession?.packs;
  if (activeSession && !activeSession.packs) activeSession.packs = snapshot?.value ?? packs;
  saved.set(db, { packs, sessionPacks: legacySnapshot ? undefined : activeSession?.packs });
  return {
    packs,
    attempts,
    reports,
    settings: settings?.value ?? emptyData().settings,
    activeSession
  };
}
function writeData(db: IDBDatabase, data: AppData, replace: boolean, reusePacks = false): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction([...STORES], 'readwrite');
    const previous = saved.get(db);
    tx.oncomplete = () => {
      saved.set(db, { packs: data.packs, sessionPacks: data.activeSession?.packs });
      resolve();
    };
    tx.onabort = () => reject(tx.error ?? new Error('Não foi possível salvar.'));
    tx.onerror = () => {};
    try {
      for (const name of ['packs', 'reports'] as const) {
        if (reusePacks && !replace && name === 'packs' && previous?.packs === data.packs) continue;
        const store = tx.objectStore(name);
        store.clear();
        for (const item of data[name]) store.put(item);
      }
      const attempts = tx.objectStore('attempts');
      if (replace) attempts.clear();
      for (const a of data.attempts) {
        if (replace) attempts.add(a);else {
          const r = attempts.getKey(a.id);
          r.onsuccess = () => {
            if (r.result === undefined) attempts.add(a);
          };
        }
      }
      tx.objectStore('settings').put({
        id: 'settings',
        value: data.settings
      });
      const sessionStore = tx.objectStore('activeSession');
      if (data.activeSession && (!reusePacks || replace || previous?.sessionPacks !== data.activeSession.packs)) sessionStore.put({ id: 'packs', value: data.activeSession.packs });
      if (!data.activeSession) sessionStore.delete('packs');
      const sessionValue = data.activeSession ? { ...data.activeSession, packs: undefined } : null;
      sessionStore.put({
        id: 'active',
        value: sessionValue
      });
    } catch (e) {
      tx.abort();
      reject(e);
    }
  });
}
// Only immutable callers may reuse references; other callers can edit loaded data in place.
export const saveData = (db: IDBDatabase, data: AppData, reusePacks = false) => writeData(db, data, false, reusePacks);
export async function restoreBackup(db: IDBDatabase, value: unknown): Promise<AppData> {
  const errors = validateBackup(value);
  if (errors.length) throw new Error(errors.map(e => `${e.path}: ${e.message}`).join('\n'));
  const data = (value as {
    data: AppData;
  }).data;
  await writeData(db, data, true);
  return structuredClone(data);
}
