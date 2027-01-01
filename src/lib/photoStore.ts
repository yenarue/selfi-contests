import type { DateSource } from "./photoDate";

export interface StoredPhoto {
  id: string;
  month: string | null;
  dateSource: DateSource;
  image: Blob;
  thumb: Blob;
}

const DB_NAME = "photo-trial";
const STORE = "photos";

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch((error) => {
    opening = null;
    throw error;
  });
  return opening;
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    const request = action(transaction.objectStore(STORE));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = () => reject(transaction.error ?? request.error);
    transaction.onerror = () => reject(transaction.error ?? request.error);
  });
}

export const savePhoto = (photo: StoredPhoto) => run("readwrite", (store) => store.put(photo));
export const loadPhotos = (): Promise<StoredPhoto[]> => run("readonly", (store) => store.getAll());
export const clearPhotos = () => run("readwrite", (store) => store.clear());
