import { emptyTrial, TrialError, type Trial } from "./ledger";

const database = "money-coder-public-trial-v1";
const store = "trial";
let connection: Promise<IDBDatabase> | undefined;

function open() {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(database, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(store);
    request.onblocked = () => reject(new TrialError("STORAGE"));
    request.onerror = () => reject(new TrialError("STORAGE"));
    request.onsuccess = () => {
      request.result.onversionchange = () => { request.result.close(); connection = undefined; };
      resolve(request.result);
    };
  }).catch(error => { connection = undefined; throw error; });
  return connection;
}
function snapshot(value: unknown): Trial {
  if (value === undefined) return emptyTrial();
  if (!value || typeof value !== "object" || !("version" in value) || value.version !== 1) throw new TrialError("STORAGE");
  return value as Trial;
}
export async function readTrial() {
  const db = await open();
  return new Promise<Trial>((resolve, reject) => {
    const result = db.transaction(store).objectStore(store).get("state");
    result.onerror = () => reject(new TrialError("STORAGE"));
    result.onsuccess = () => {
      try { resolve(snapshot(result.result)); } catch (error) { reject(error); }
    };
  });
}
export async function updateTrial(expectedRevision: number, write: (state: Trial) => void, reset = false) {
  const db = await open();
  return new Promise<Trial>((resolve, reject) => {
    const transaction = db.transaction(store, "readwrite");
    const table = transaction.objectStore(store);
    const read = table.get("state");
    let saved: Trial;
    let failure: unknown;
    transaction.oncomplete = () => resolve(saved);
    transaction.onabort = () => reject(failure ?? new TrialError("STORAGE"));
    read.onsuccess = () => {
      try {
        const current = snapshot(read.result);
        if (current.revision !== expectedRevision) throw new TrialError("STALE");
        saved = reset ? emptyTrial() : current;
        write(saved);
        saved.revision = current.revision + 1;
        table.put(saved, "state");
      } catch (error) {
        failure = error;
        transaction.abort();
      }
    };
  });
}
