import type { OfflineManifest } from '@workspace/api-client-react';

type CachedManifest = OfflineManifest & { stationKey: string };
export type PendingScan = { id: string; eventId: string; gate: string; code: string; scannedAt: string };
const DB_NAME = 'viticket-offline-v1';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('manifests', { keyPath: 'stationKey' });
      db.createObjectStore('pending', { keyPath: 'id' });
      db.createObjectStore('seen', { keyPath: 'key' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open local ticket storage.'));
  });
}

export async function cacheManifest(manifest: OfflineManifest): Promise<CachedManifest> {
  const value = { ...manifest, stationKey: `${manifest.eventId}:${manifest.gate}` };
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('manifests', 'readwrite');
    tx.objectStore('manifests').put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Could not save the offline ticket list.'));
  });
  db.close();
  return value;
}

export async function loadManifest(eventId: string, gate: string): Promise<CachedManifest | null> {
  const db = await openDb();
  const value = await new Promise<CachedManifest | null>((resolve, reject) => {
    const request = db.transaction('manifests').objectStore('manifests').get(`${eventId}:${gate}`);
    request.onsuccess = () => resolve(request.result ?? null);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return value;
}

function fromBase64Url(value: string) {
  const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '='));
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}

export async function verifyManifest(manifest: OfflineManifest) {
  if (Date.parse(manifest.expiresAt) <= Date.now()) throw new Error('This offline ticket list has expired. Reconnect and prepare it again.');
  const key = await crypto.subtle.importKey('raw', fromBase64Url(manifest.publicKey), { name: 'Ed25519' }, false, ['verify']);
  const payload = {
    eventId: manifest.eventId, eventTitle: manifest.eventTitle, gate: manifest.gate,
    issuedAt: manifest.issuedAt, expiresAt: manifest.expiresAt, tickets: manifest.tickets,
  };
  const valid = await crypto.subtle.verify('Ed25519', key, fromBase64Url(manifest.signature), new TextEncoder().encode(JSON.stringify(payload)));
  if (!valid) throw new Error('The offline ticket list signature is invalid. Reconnect before scanning.');
  return true;
}

export async function queueScan(scan: PendingScan) {
  const db = await openDb();
  const result = await new Promise<'queued' | 'duplicate'>((resolve, reject) => {
    const tx = db.transaction(['pending', 'seen'], 'readwrite');
    const seen = tx.objectStore('seen');
    const localKey = `${scan.eventId}:${scan.code}`;
    const lookup = seen.get(localKey);
    let outcome: 'queued' | 'duplicate' = 'queued';
    lookup.onsuccess = () => {
      if (lookup.result) { outcome = 'duplicate'; return; }
      seen.add({ key: localKey, at: scan.scannedAt });
      tx.objectStore('pending').add(scan);
    };
    tx.oncomplete = () => resolve(outcome);
    tx.onerror = () => reject(tx.error ?? new Error('Could not record this offline scan.'));
  });
  db.close();
  return result;
}

export async function pendingScans(eventId: string, gate: string): Promise<PendingScan[]> {
  const db = await openDb();
  const scans = await new Promise<PendingScan[]>((resolve, reject) => {
    const request = db.transaction('pending').objectStore('pending').getAll();
    request.onsuccess = () => resolve((request.result as PendingScan[]).filter(s => s.eventId === eventId && s.gate === gate));
    request.onerror = () => reject(request.error);
  });
  db.close();
  return scans;
}

export async function removePending(ids: string[]) {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('pending', 'readwrite');
    for (const id of ids) tx.objectStore('pending').delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Could not remove synced scans.'));
  });
  db.close();
}
