// Adaptadores de persistencia: misma interfaz { get(clave), put(clave, valor) } asíncrona.

/** En memoria: para tests. */
export function adaptadorMemoria(inicial = {}) {
  const datos = new Map(Object.entries(structuredClone(inicial)));
  return {
    async get(clave) {
      return datos.has(clave) ? structuredClone(datos.get(clave)) : undefined;
    },
    async put(clave, valor) {
      datos.set(clave, structuredClone(valor));
    },
  };
}

/** IndexedDB: una base «club-lectura» con un almacén «kv»; cada put es una sola transacción. */
export function adaptadorIndexedDB({ nombre = 'club-lectura', idb = globalThis.indexedDB } = {}) {
  const abrir = new Promise((resolve, reject) => {
    const req = idb.open(nombre, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const tx = async (modo, fn) => {
    const db = await abrir;
    return new Promise((resolve, reject) => {
      const t = db.transaction('kv', modo);
      const req = fn(t.objectStore('kv'));
      t.oncomplete = () => resolve(req.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  };
  return {
    get: (clave) => tx('readonly', (s) => s.get(clave)),
    put: (clave, valor) => tx('readwrite', (s) => s.put(valor, clave)),
  };
}
