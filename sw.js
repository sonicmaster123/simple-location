const CACHE_NAME = 'simple-location-v1';
const API_BASE_URL = 'http://localhost:3000';

self.addEventListener('install', (event) => {
    console.log('🔧 Service Worker 安装中...');
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    console.log('🚀 Service Worker 已激活');
    event.waitUntil(
        caches.keys().then((cacheNames) => {
            return Promise.all(
                cacheNames.map((cacheName) => {
                    if (cacheName !== CACHE_NAME) {
                        console.log('🗑️ 清除旧缓存:', cacheName);
                        return caches.delete(cacheName);
                    }
                })
            );
        })
    );
    return self.clients.claim();
});

self.addEventListener('sync', (event) => {
    console.log('🔄 后台同步触发:', event.tag);
    
    if (event.tag === 'sync-location') {
        event.waitUntil(syncPendingLocations());
    }
});

async function syncPendingLocations() {
    try {
        const pendingLocations = await getPendingLocations();
        
        if (pendingLocations.length === 0) {
            console.log('📭 没有待同步的位置数据');
            return;
        }
        
        console.log(`📤 正在同步 ${pendingLocations.length} 个待同步的位置数据`);
        
        for (const location of pendingLocations) {
            try {
                await sendLocationToServer(location);
                await removePendingLocation(location.id);
                console.log('✅ 位置数据同步成功:', location.id);
            } catch (error) {
                console.error('❌ 位置数据同步失败:', error);
            }
        }
    } catch (error) {
        console.error('❌ 后台同步失败:', error);
    }
}

async function getPendingLocations() {
    return new Promise((resolve) => {
        const request = indexedDB.open('SimpleLocationDB', 1);
        
        request.onsuccess = (event) => {
            const db = event.target.result;
            const transaction = db.transaction(['pendingLocations'], 'readonly');
            const store = transaction.objectStore('pendingLocations');
            const getAllRequest = store.getAll();
            
            getAllRequest.onsuccess = () => {
                resolve(getAllRequest.result);
                db.close();
            };
            
            getAllRequest.onerror = () => {
                resolve([]);
                db.close();
            };
        };
        
        request.onerror = () => {
            resolve([]);
        };
    });
}

async function removePendingLocation(id) {
    return new Promise((resolve) => {
        const request = indexedDB.open('SimpleLocationDB', 1);
        
        request.onsuccess = (event) => {
            const db = event.target.result;
            const transaction = db.transaction(['pendingLocations'], 'readwrite');
            const store = transaction.objectStore('pendingLocations');
            const deleteRequest = store.delete(id);
            
            deleteRequest.onsuccess = () => {
                resolve();
                db.close();
            };
            
            deleteRequest.onerror = () => {
                resolve();
                db.close();
            };
        };
        
        request.onerror = () => {
            resolve();
        };
    });
}

async function sendLocationToServer(location) {
    const response = await fetch(`${API_BASE_URL}/api/locations`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            latitude: location.latitude,
            longitude: location.longitude,
            address: location.address
        })
    });

    if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
    }

    return response.json();
}

self.addEventListener('message', (event) => {
    console.log('📨 收到消息:', event.data);
    
    if (event.data.type === 'PING') {
        event.source.postMessage({ type: 'PONG' });
    }
});
