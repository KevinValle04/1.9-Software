// VARIABLES GLOBALES PARA MANEJO DE MEMORIA
let currentPdfUrl = null;

// CONFIGURACIÓN DE BASE DE DATOS (IndexedDB)
const DB_NAME = "RevistaDB";
const STORE = "articulos";
let db;

// 1. INICIALIZAR BASE DE DATOS LOCAL
const request = indexedDB.open(DB_NAME, 1);

request.onupgradeneeded = (e) => {
    db = e.target.result;
    // Crea el almacén de objetos si no existe
    if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id", autoIncrement: true });
    }
};

request.onsuccess = (e) => {
    db = e.target.result;
    console.log("✅ Base de datos local (IndexedDB) Conectada");
    App.renderKanban(); // Cargar datos al iniciar
    
    // Intentar sincronizar al arrancar la app si hay internet
    if (navigator.onLine) {
        App.syncWithServer();
    }
};

// 2. LÓGICA DE LA APLICACIÓN
const App = {
    currentId: null,

    // Subir Artículo
    addArticle: () => {
        const title = document.getElementById('inp-title').value;
        const author = document.getElementById('inp-author').value;
        const file = document.getElementById('inp-file').files[0];

        if (!file) return alert("Falta el archivo PDF");

        const transaction = db.transaction([STORE], "readwrite");
        transaction.objectStore(STORE).add({
            title, 
            author, 
            pdfBlob: file, 
            status: 'received', 
            comments: '',
            syncStatus: 'local' // Estado inicial
        });

        transaction.oncomplete = () => {
            alert("Artículo guardado ✅");
            document.getElementById('upload-form').reset();
            App.renderKanban();
        };
    },

    // Dibujar el Tablero Kanban
    renderKanban: () => {
        ['received', 'review', 'done'].forEach(s => {
            const list = document.getElementById(`list-${s}`);
            if(list) list.innerHTML = '';
        });

        const transaction = db.transaction([STORE], "readonly");
        transaction.objectStore(STORE).openCursor().onsuccess = (e) => {
            const cursor = e.target.result;
            if (cursor) {
                const art = cursor.value;
                const card = document.createElement('div');
                card.className = 'card';
                
                // Indicadores visuales de sincronización
                let syncIcon = '';
                if (art.status === 'done') {
                    syncIcon = art.syncStatus === 'pending' ? '<br><small style="color:red;">⏳ Pendiente de envío</small>' : '<br><small style="color:green;">☁️ En MariaDB</small>';
                }

                card.innerHTML = `<h4>${art.title}</h4><small>${art.author}</small>${syncIcon}`;
                card.onclick = () => App.openReview(art);

                // Colocar en la columna correcta
                const colId = `list-${art.status}`;
                const col = document.getElementById(colId);
                if(col) col.appendChild(card);
                
                cursor.continue();
            }
        };
    },

    // Abrir Modo Revisión (Evitando fugas de memoria)
    openReview: (art) => {
        App.currentId = art.id;
        document.getElementById('kanban-section').classList.add('hidden');
        document.getElementById('upload-section').classList.add('hidden');
        document.getElementById('review-section').classList.remove('hidden');

        // Limpiar URL anterior si existe para no saturar la RAM
        if (currentPdfUrl) {
            URL.revokeObjectURL(currentPdfUrl);
        }

        // Mostrar PDF desde el Blob (Offline-First)
        currentPdfUrl = URL.createObjectURL(art.pdfBlob);
        document.getElementById('pdf-viewer').src = currentPdfUrl;
        document.getElementById('inp-comments').value = art.comments || '';

        // Si es nuevo, cambiar estado a 'review'
        if(art.status === 'received') App.updateStatus(art.id, 'review');
    },

    // Cerrar Modo Revisión
    closeReview: () => {
        document.getElementById('review-section').classList.add('hidden');
        document.getElementById('kanban-section').classList.remove('hidden');
        document.getElementById('upload-section').classList.remove('hidden');
        
        // Limpiar iframe y liberar memoria
        document.getElementById('pdf-viewer').src = "";
        if (currentPdfUrl) {
            URL.revokeObjectURL(currentPdfUrl);
            console.log("🧹 Memoria liberada al cerrar revisión.");
            currentPdfUrl = null;
        }

        App.renderKanban();
    },

    saveProgress: () => {
        const comments = document.getElementById('inp-comments').value;
        App.updateData(App.currentId, { comments });
        alert("Progreso guardado localmente 💾");
    },

    // Finalizar Evaluación (Prepara para sincronización)
    finalizeReview: () => {
        const comments = document.getElementById('inp-comments').value;
        
        // Guardamos como 'done' pero con syncStatus 'pending'
        App.updateData(App.currentId, { 
            comments, 
            status: 'done', 
            syncStatus: 'pending' 
        });
        
        alert("Evaluación completada.\nSe sincronizará con MariaDB automáticamente cuando haya conexión.");
        App.closeReview();
        
        // Intentar sincronizar inmediatamente por si hay internet
        if (navigator.onLine) {
            App.syncWithServer();
        }
    },

    // NUEVO: Motor de Sincronización REAL (Versión Asíncrona Segura)
    syncWithServer: () => {
        console.log("🔄 Buscando evaluaciones pendientes de sincronización...");
        
        const transaction = db.transaction([STORE], "readonly");
        const store = transaction.objectStore(STORE);
        const pendientes = []; // Aquí guardaremos temporalmente los que faltan
        
        // 1. Leer la base de datos local súper rápido (Síncrono)
        store.openCursor().onsuccess = (e) => {
            const cursor = e.target.result;
            if (cursor) {
                const art = cursor.value;
                // Buscar completados que falten por enviar
                if (art.syncStatus === 'pending' && art.status === 'done') {
                    pendientes.push(art); // Lo anotamos en la lista
                }
                cursor.continue();
            } else {
                // 2. Ya que cerramos la lectura, iniciamos los envíos a internet
                if(pendientes.length > 0) procesarEnvios(pendientes);
            }
        };

        // Función interna para enviarlos uno por uno sin que IndexedDB se desespere
        const procesarEnvios = async (articulos) => {
            for (let art of articulos) {
                try {
                    console.log(`📡 Enviando ID: ${art.id} a Node.js...`);
                    const response = await fetch('http://localhost:3000/api/sincronizar', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ 
                            id: art.id.toString(), // Convertimos ID a string para MariaDB
                            title: art.title,
                            author: art.author,
                            comments: art.comments,
                            status: art.status
                        })
                    });

                    if (!response.ok) throw new Error("Error en servidor backend");
                    
                    // 3. Abrimos una NUEVA conexión rápida solo para actualizar el estado a la nubecita verde
                    App.updateData(art.id, { syncStatus: 'synced' });
                    console.log(`✅ Artículo ${art.id} guardado en MariaDB.`);
                    
                } catch (error) {
                    console.error(`❌ Falló sincronización del ID ${art.id}.`, error);
                }
            }
        };
    },

    // Helpers de BD
    updateStatus: (id, status) => App.updateData(id, { status }),
    
    updateData: (id, updates) => {
        const store = db.transaction([STORE], "readwrite").objectStore(STORE);
        store.get(id).onsuccess = (e) => {
            const data = e.target.result;
            const newData = { ...data, ...updates };
            store.put(newData);
            
            // Refrescar si el estado general o de sincronización cambió
            if (updates.status || updates.syncStatus) App.renderKanban();
        };
    }
};

// 3. EVENT LISTENERS Y DETECCIÓN DE RED
document.getElementById('upload-form').addEventListener('submit', (e) => {
    e.preventDefault();
    App.addArticle();
});

// Detectar conexión (Eventos Offline-First)
window.addEventListener('offline', () => {
    const stat = document.getElementById('connection-status');
    if(stat) {
        stat.innerText = "🔴 Offline";
        stat.style.color = "red";
    }
    console.warn("Se perdió la conexión a Internet. Trabajando localmente en IndexedDB.");
});

window.addEventListener('online', () => {
    const stat = document.getElementById('connection-status');
    if(stat) {
        stat.innerText = "🟢 Online";
        stat.style.color = "green";
    }
    console.log("Conexión restaurada. Iniciando motor de sincronización...");
    
    // Disparar sincronización automáticamente cuando regrese la red
    App.syncWithServer();
});