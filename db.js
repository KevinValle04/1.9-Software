// db.js - Gestor de IndexedDB para la PWA
const DB_NAME = 'RevistaPWA_DB';
const DB_VERSION = 1;
const STORE_NAME = 'articulos';

// 1. Inicializar la base de datos
function openDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = (event) => {
            const db = event.target.result;
            // Creamos el almacén de datos (tabla) con 'id' como llave primaria
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME, { keyPath: 'id' });
            }
        };

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

// 2. Guardar un artículo (PDF Blob) en IndexedDB
async function saveArticleToDB(id, pdfBlob, status = 'synced') {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        
        // Guardamos el ID, el archivo binario y un estado de sincronización
        const request = store.put({ id: id, pdf: pdfBlob, syncStatus: status });
        
        request.onsuccess = () => resolve(true);
        request.onerror = () => reject(request.error);
    });
}

// 3. Recuperar un artículo desde IndexedDB
async function getArticleFromDB(id) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const request = store.get(id);
        
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}