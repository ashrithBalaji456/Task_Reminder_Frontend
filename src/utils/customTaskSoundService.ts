import { syncCustomAudioToNative, clearNativeCustomAudio } from './nativeTaskAlarmBridge';

export interface CustomTaskSound {
  id: string;
  name: string;
  blob: Blob;
  sizeBytes: number;
  isDefault: boolean;
  createdAt: number;
}

const DB_NAME = 'task_reminder_alarm_sounds_db';
const DB_VERSION = 1;
const STORE_NAME = 'sounds';
const DEFAULT_ID_KEY = 'task_default_custom_sound_id';
const DEFAULT_NAME_KEY = 'task_default_custom_sound_name';

class CustomTaskSoundService {
  private dbPromise: Promise<IDBDatabase> | null = null;
  private activeBlobUrls = new Map<string, string>();

  private getDB(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;

    this.dbPromise = new Promise((resolve, reject) => {
      if (typeof window === 'undefined' || !('indexedDB' in window)) {
        reject(new Error('IndexedDB is not supported in this environment'));
        return;
      }

      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event: any) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('isDefault', 'isDefault', { unique: false });
          store.createIndex('createdAt', 'createdAt', { unique: false });
        }
      };

      request.onsuccess = (event: any) => resolve(event.target.result);
      request.onerror = (event: any) => reject(event.target.error || new Error('Failed to open IndexedDB'));
    });

    return this.dbPromise;
  }

  async getAllSounds(): Promise<CustomTaskSound[]> {
    try {
      const db = await this.getDB();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.getAll();
        req.onsuccess = () => {
          const list: CustomTaskSound[] = req.result || [];
          list.sort((a, b) => b.createdAt - a.createdAt);
          resolve(list);
        };
        req.onerror = () => reject(req.error);
      });
    } catch {
      return [];
    }
  }

  async saveSound(file: File): Promise<CustomTaskSound> {
    const db = await this.getDB();
    const id = `song_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const cleanName = file.name.replace(/\.[^/.]+$/, '') || 'Custom Song';

    const existing = await this.getAllSounds();
    // Auto-select uploaded song as active ringtone so it works immediately
    for (const item of existing) {
      if (item.isDefault) {
        item.isDefault = false;
      }
    }

    const soundItem: CustomTaskSound = {
      id,
      name: cleanName,
      blob: file,
      sizeBytes: file.size,
      isDefault: true,
      createdAt: Date.now(),
    };

    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      existing.forEach((item) => store.put(item));
      store.add(soundItem);

      tx.oncomplete = async () => {
        localStorage.setItem(DEFAULT_ID_KEY, id);
        localStorage.setItem(DEFAULT_NAME_KEY, cleanName);
        this.notifyChange();
        await syncCustomAudioToNative(soundItem.blob, cleanName);
        resolve(soundItem);
      };
      tx.onerror = () => reject(tx.error);
    });
  }

  async setDefault(id: string): Promise<void> {
    const db = await this.getDB();
    const all = await this.getAllSounds();

    let targetBlob: Blob | null = null;
    let targetName = '';

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);

      all.forEach((item) => {
        const isTarget = item.id === id;
        item.isDefault = isTarget;
        if (isTarget) {
          targetBlob = item.blob;
          targetName = item.name;
        }
        store.put(item);
      });

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    if (targetName) {
      localStorage.setItem(DEFAULT_ID_KEY, id);
      localStorage.setItem(DEFAULT_NAME_KEY, targetName);
    }
    this.notifyChange();
    if (targetBlob) {
      await syncCustomAudioToNative(targetBlob, targetName);
    }
  }

  async useBuiltInTone(): Promise<void> {
    const db = await this.getDB();
    const all = await this.getAllSounds();

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      all.forEach((item) => {
        if (item.isDefault) {
          item.isDefault = false;
          store.put(item);
        }
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    localStorage.removeItem(DEFAULT_ID_KEY);
    localStorage.removeItem(DEFAULT_NAME_KEY);
    await clearNativeCustomAudio();
    this.notifyChange();
  }

  async deleteSound(id: string): Promise<void> {
    const db = await this.getDB();
    const existingUrl = this.activeBlobUrls.get(id);
    if (existingUrl) {
      URL.revokeObjectURL(existingUrl);
      this.activeBlobUrls.delete(id);
    }

    const wasDefault = localStorage.getItem(DEFAULT_ID_KEY) === id;

    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    if (wasDefault) {
      localStorage.removeItem(DEFAULT_ID_KEY);
      localStorage.removeItem(DEFAULT_NAME_KEY);
      await clearNativeCustomAudio();
    }
    this.notifyChange();
  }

  async getSoundBlobUrl(id: string): Promise<string | null> {
    if (this.activeBlobUrls.has(id)) {
      return this.activeBlobUrls.get(id)!;
    }
    try {
      const db = await this.getDB();
      return new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(id);
        req.onsuccess = () => {
          const item: CustomTaskSound | undefined = req.result;
          if (item?.blob) {
            const url = URL.createObjectURL(item.blob);
            this.activeBlobUrls.set(id, url);
            resolve(url);
          } else {
            resolve(null);
          }
        };
        req.onerror = () => resolve(null);
      });
    } catch {
      return null;
    }
  }

  async getDefaultSound(): Promise<{ sound: CustomTaskSound; url: string } | null> {
    const defaultId = localStorage.getItem(DEFAULT_ID_KEY);
    const all = await this.getAllSounds();
    const target = (defaultId ? all.find((s) => s.id === defaultId) : null) || all.find((s) => s.isDefault);
    if (!target) return null;
    const url = await this.getSoundBlobUrl(target.id);
    if (!url) return null;
    return { sound: target, url };
  }

  getActiveSoundName(): string | null {
    return localStorage.getItem(DEFAULT_NAME_KEY);
  }

  private notifyChange(): void {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('task-custom-sounds-changed'));
    }
  }
}

export const customTaskSoundService = new CustomTaskSoundService();
export default customTaskSoundService;
