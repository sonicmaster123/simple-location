// 全局变量
let map;
let marker;
let currentTheme = 'light';
let currentLocation = null;
let locationIntervalId = null;
let trackPolyline = null;
let trackMarkers = [];
let isTrackVisible = false;
let isPageVisible = true;
let db = null;

// 默认坐标（北京天安门）
const DEFAULT_LATITUDE = 39.9042;
const DEFAULT_LONGITUDE = 116.4074;
const DEFAULT_LOCATION_NAME = '北京天安门';

// 后端 API 配置
const API_BASE_URL = 'http://localhost:3000';
const LOCATION_INTERVAL = 60000;
const BACKGROUND_INTERVAL = 300000;

// 初始化函数
document.addEventListener('DOMContentLoaded', () => {
    console.log('📱 页面加载完成，开始初始化...');
    
    // 初始化 IndexedDB
    initIndexedDB();
    
    // 初始化页面可见性监听
    initPageVisibility();
    
    initMap();
    initTheme();
    
    // 绑定按钮事件
    document.getElementById('refresh-btn').addEventListener('click', () => {
        console.log('🔘 用户点击了刷新定位按钮');
        getCurrentLocation();
    });
    document.getElementById('theme-toggle').addEventListener('click', toggleTheme);
    document.getElementById('track-btn').addEventListener('click', toggleTrack);
    
    // 启动定时发送位置（会立即执行一次获取和发送）
    startLocationInterval();
    
    console.log('✅ 初始化完成');
});

// 初始化 IndexedDB
function initIndexedDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open('SimpleLocationDB', 1);
        
        request.onerror = () => {
            console.error('❌ IndexedDB 打开失败');
            reject(request.error);
        };
        
        request.onsuccess = (event) => {
            db = event.target.result;
            console.log('✅ IndexedDB 初始化成功');
            resolve(db);
        };
        
        request.onupgradeneeded = (event) => {
            const database = event.target.result;
            
            if (!database.objectStoreNames.contains('pendingLocations')) {
                const store = database.createObjectStore('pendingLocations', { 
                    keyPath: 'id', 
                    autoIncrement: true 
                });
                store.createIndex('timestamp', 'timestamp', { unique: false });
                console.log('✅ pendingLocations 表创建成功');
            }
        };
    });
}

// 初始化页面可见性监听
function initPageVisibility() {
    document.addEventListener('visibilitychange', () => {
        isPageVisible = !document.hidden;
        console.log(`👁️ 页面可见性变化: ${isPageVisible ? '可见' : '不可见'}`);
        
        // 页面可见时，立即同步待发送的位置数据
        if (isPageVisible) {
            syncPendingLocations();
        }
        
        // 调整上报间隔
        if (locationIntervalId) {
            console.log('🔄 页面可见性变化，调整上报间隔...');
            runLocationInterval();
        }
    });
}

// 地图配置
const MAP_CONFIG = {
    maxZoom: 18,
    minZoom: 1,
    worldCopyJump: false,
    maxBounds: [
        [-90, -180],
        [90, 180]
    ],
    defaultZoom: 15
};

// 初始化地图
function initMap() {
    // 默认使用北京坐标，直到获取到用户位置
    map = L.map('map', {
        maxZoom: MAP_CONFIG.maxZoom,
        minZoom: MAP_CONFIG.minZoom,
        worldCopyJump: MAP_CONFIG.worldCopyJump,
        maxBounds: MAP_CONFIG.maxBounds
    }).setView([39.9042, 116.4074], 13);
    
    // 添加地图图层
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: MAP_CONFIG.maxZoom,
        minZoom: MAP_CONFIG.minZoom
    }).addTo(map);
    
    // 自定义蓝色标记图标
    const blueIcon = L.divIcon({
        className: 'blue-marker',
        iconSize: [30, 30],
        iconAnchor: [15, 30],
        popupAnchor: [0, -30]
    });
    
    // 初始化标记（使用默认位置）
    marker = L.marker([39.9042, 116.4074], { icon: blueIcon }).addTo(map);
}

// 初始化主题
function initTheme() {
    // 从本地存储读取主题设置，默认使用浅色主题
    const savedTheme = localStorage.getItem('theme');
    if (savedTheme) {
        currentTheme = savedTheme;
    }
    
    applyTheme(currentTheme);
}

// 切换主题
function toggleTheme() {
    currentTheme = currentTheme === 'light' ? 'dark' : 'light';
    applyTheme(currentTheme);
    localStorage.setItem('theme', currentTheme);
}

// 应用主题
function applyTheme(theme) {
    const body = document.body;
    const themeToggleBtn = document.getElementById('theme-toggle');
    
    if (theme === 'dark') {
        body.classList.add('dark-theme');
        themeToggleBtn.textContent = '切换到浅色主题';
    } else {
        body.classList.remove('dark-theme');
        themeToggleBtn.textContent = '切换到深色主题';
    }
    
    // 强制地图刷新以应用主题样式
    if (map) {
        map.invalidateSize();
    }
}

// 设置默认位置
function setDefaultLocation() {
    const addressElement = document.getElementById('address');
    const coordinatesElement = document.getElementById('coordinates');
    
    // 更新坐标显示为默认位置
    coordinatesElement.textContent = `纬度: ${DEFAULT_LATITUDE.toFixed(6)}, 经度: ${DEFAULT_LONGITUDE.toFixed(6)}`;
    
    // 更新地图到默认位置
    updateMap(DEFAULT_LATITUDE, DEFAULT_LONGITUDE);
    
    // 显示默认位置地址
    addressElement.textContent = `${DEFAULT_LOCATION_NAME}（默认位置）`;
}

// 获取当前位置并发送到服务器
function getCurrentLocation() {
    const addressElement = document.getElementById('address');
    const coordinatesElement = document.getElementById('coordinates');
    const refreshBtn = document.getElementById('refresh-btn');
    
    console.log('开始获取当前位置...');
    
    // 更新按钮状态
    refreshBtn.textContent = '正在获取位置...';
    refreshBtn.disabled = true;
    
    // 检查浏览器是否支持地理定位
    if (!navigator.geolocation) {
        const errorMsg = '您的浏览器不支持地理定位';
        console.error(errorMsg);
        addressElement.textContent = errorMsg + '，已切换到默认位置';
        coordinatesElement.textContent = `纬度: ${DEFAULT_LATITUDE.toFixed(6)}, 经度: ${DEFAULT_LONGITUDE.toFixed(6)}`;
        setDefaultLocation();
        refreshBtn.textContent = '刷新定位';
        refreshBtn.disabled = false;
        return;
    }
    
    // 请求位置权限并获取位置
    navigator.geolocation.getCurrentPosition(
        async (position) => {
            const latitude = position.coords.latitude;
            const longitude = position.coords.longitude;
            
            console.log(`成功获取位置: 纬度 ${latitude}, 经度 ${longitude}`);
            
            // 保存当前位置到全局变量
            currentLocation = {
                latitude: latitude,
                longitude: longitude,
                address: null
            };
            
            // 更新坐标显示
            coordinatesElement.textContent = `纬度: ${latitude.toFixed(6)}, 经度: ${longitude.toFixed(6)}`;
            
            // 更新地图
            updateMap(latitude, longitude);
            
            // 逆地理编码获取地址
            try {
                const address = await reverseGeocode(latitude, longitude);
                currentLocation.address = address;
                console.log(`获取地址成功: ${address}`);
                
                // 发送位置到服务器
                await sendCurrentLocationToServer();
            } catch (error) {
                console.error('获取地址或发送位置失败:', error);
                // 即使获取地址失败，也尝试发送经纬度
                try {
                    await sendCurrentLocationToServer();
                } catch (sendError) {
                    console.error('发送位置失败:', sendError);
                }
            }
            
            // 恢复按钮状态
            refreshBtn.textContent = '刷新定位';
            refreshBtn.disabled = false;
        },
        (error) => {
            let errorMessage = '自动定位失败，已切换到默认位置';
            
            switch (error.code) {
                case error.PERMISSION_DENIED:
                    errorMessage = '您拒绝了位置权限请求，已切换到默认位置';
                    console.error('位置权限被拒绝');
                    break;
                case error.POSITION_UNAVAILABLE:
                    errorMessage = '位置信息不可用，已切换到默认位置';
                    console.error('位置信息不可用');
                    break;
                case error.TIMEOUT:
                    errorMessage = '定位超时，请检查网络或手动点击重试，已切换到默认位置';
                    console.error('定位超时');
                    break;
            }
            
            // 显示友好的错误提示
            addressElement.textContent = errorMessage;
            
            // 使用默认位置，确保页面不阻塞
            setDefaultLocation();
            
            // 恢复按钮状态，允许用户重试
            refreshBtn.textContent = '刷新定位';
            refreshBtn.disabled = false;
            
            console.error('Geolocation error:', error);
        },
        {
            enableHighAccuracy: true,
            timeout: 10000,
            maximumAge: 0
        }
    );
}

// 更新地图
function updateMap(latitude, longitude) {
    // 创建新的坐标点
    const newPosition = [latitude, longitude];
    
    // 使用配置的默认缩放级别，并确保在范围内
    const zoom = Math.min(Math.max(MAP_CONFIG.defaultZoom, MAP_CONFIG.minZoom), MAP_CONFIG.maxZoom);
    
    // 设置地图中心
    map.setView(newPosition, zoom);
    
    // 更新标记位置
    marker.setLatLng(newPosition);
    
    // 可选：添加弹出窗口显示坐标
    marker.bindPopup(`当前位置<br>纬度: ${latitude.toFixed(6)}<br>经度: ${longitude.toFixed(6)}`);
}

// 逆地理编码（经纬度转地址）- 返回 Promise
function reverseGeocode(latitude, longitude) {
    const addressElement = document.getElementById('address');
    
    // 使用 OpenStreetMap 的 Nominatim 服务进行逆地理编码
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1`;
    
    return new Promise((resolve, reject) => {
        fetch(url, {
            headers: {
                'User-Agent': 'SimpleLocationApp/1.0'
            }
        })
        .then(response => {
            if (!response.ok) {
                throw new Error('Network response was not ok');
            }
            return response.json();
        })
        .then(data => {
            if (data.display_name) {
                addressElement.textContent = data.display_name;
                resolve(data.display_name);
            } else {
                const errorMsg = '无法获取地址信息';
                addressElement.textContent = errorMsg;
                reject(new Error(errorMsg));
            }
        })
        .catch(error => {
            console.error('逆地理编码错误:', error);
            addressElement.textContent = '获取地址时出错，请稍后重试';
            reject(error);
        });
    });
}

// 保存待同步的位置数据到 IndexedDB
async function savePendingLocation(latitude, longitude, address) {
    return new Promise((resolve, reject) => {
        if (!db) {
            console.error('❌ IndexedDB 未初始化');
            reject(new Error('IndexedDB 未初始化'));
            return;
        }
        
        const transaction = db.transaction(['pendingLocations'], 'readwrite');
        const store = transaction.objectStore('pendingLocations');
        
        const location = {
            latitude: latitude,
            longitude: longitude,
            address: address,
            timestamp: new Date().toISOString()
        };
        
        const request = store.add(location);
        
        request.onsuccess = () => {
            console.log('💾 位置数据已保存到本地待同步队列');
            resolve(request.result);
        };
        
        request.onerror = () => {
            console.error('❌ 保存位置数据失败:', request.error);
            reject(request.error);
        };
    });
}

// 从 IndexedDB 获取所有待同步的位置数据
async function getPendingLocations() {
    return new Promise((resolve, reject) => {
        if (!db) {
            resolve([]);
            return;
        }
        
        const transaction = db.transaction(['pendingLocations'], 'readonly');
        const store = transaction.objectStore('pendingLocations');
        const request = store.getAll();
        
        request.onsuccess = () => {
            resolve(request.result);
        };
        
        request.onerror = () => {
            console.error('❌ 获取待同步位置数据失败:', request.error);
            reject(request.error);
        };
    });
}

// 从 IndexedDB 删除已同步的位置数据
async function removePendingLocation(id) {
    return new Promise((resolve, reject) => {
        if (!db) {
            resolve();
            return;
        }
        
        const transaction = db.transaction(['pendingLocations'], 'readwrite');
        const store = transaction.objectStore('pendingLocations');
        const request = store.delete(id);
        
        request.onsuccess = () => {
            console.log(`🗑️ 已删除已同步的位置数据: ${id}`);
            resolve();
        };
        
        request.onerror = () => {
            console.error('❌ 删除位置数据失败:', request.error);
            reject(request.error);
        };
    });
}

// 同步所有待发送的位置数据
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
                await sendLocationToServerDirect(
                    location.latitude,
                    location.longitude,
                    location.address
                );
                await removePendingLocation(location.id);
                console.log('✅ 位置数据同步成功:', location.id);
            } catch (error) {
                console.error('❌ 位置数据同步失败，保留在待同步队列:', error);
            }
        }
    } catch (error) {
        console.error('❌ 同步待发送位置数据失败:', error);
    }
}

// 直接发送位置到服务器（不经过本地存储）
async function sendLocationToServerDirect(latitude, longitude, address) {
    console.log(`准备发送位置到服务器: 纬度 ${latitude}, 经度 ${longitude}`);
    
    const response = await fetch(`${API_BASE_URL}/api/locations`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            latitude: latitude,
            longitude: longitude,
            address: address
        })
    });

    if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
    }

    const result = await response.json();
    console.log('✅ 位置信息已成功发送到服务器:', result);
    return result;
}

// 发送位置信息到后端服务器（支持离线存储）
async function sendLocationToServer(latitude, longitude, address) {
    try {
        // 先尝试直接发送
        return await sendLocationToServerDirect(latitude, longitude, address);
    } catch (error) {
        console.error('❌ 直接发送失败，尝试保存到本地待同步队列:', error);
        
        // 发送失败时，保存到本地待同步队列
        try {
            await savePendingLocation(latitude, longitude, address);
            
            // 注册后台同步
            if ('serviceWorker' in navigator && 'SyncManager' in window) {
                const registration = await navigator.serviceWorker.ready;
                await registration.sync.register('sync-location');
                console.log('🔄 已注册后台同步');
            }
            
            return {
                success: true,
                message: '位置数据已保存到本地，将在网络恢复后同步',
                offline: true
            };
        } catch (saveError) {
            console.error('❌ 保存到本地待同步队列失败:', saveError);
            throw saveError;
        }
    }
}

// 发送当前位置（从全局变量）到服务器
async function sendCurrentLocationToServer() {
    if (!currentLocation) {
        console.warn('没有当前位置信息，无法发送');
        return null;
    }
    
    console.log(`发送当前位置: 纬度 ${currentLocation.latitude}, 经度 ${currentLocation.longitude}`);
    
    return sendLocationToServer(
        currentLocation.latitude,
        currentLocation.longitude,
        currentLocation.address
    );
}

// 启动定时发送位置功能
function startLocationInterval() {
    console.log(`🚀 启动定时发送位置功能，默认间隔: ${LOCATION_INTERVAL / 1000} 秒`);
    
    // 立即执行一次获取并发送位置
    console.log('⏰ 立即执行第一次位置获取和发送...');
    getCurrentLocation();
    
    // 如果已经有定时任务，先清除
    if (locationIntervalId) {
        clearInterval(locationIntervalId);
    }
    
    // 启动定时器
    runLocationInterval();
    
    console.log(`✅ 定时任务已启动`);
}

// 运行位置上报定时器
function runLocationInterval() {
    // 计算当前应该使用的间隔
    const interval = isPageVisible ? LOCATION_INTERVAL : BACKGROUND_INTERVAL;
    
    console.log(`⏱️ 设置下一次位置获取，间隔: ${interval / 1000} 秒，页面可见性: ${isPageVisible ? '可见' : '不可见'}`);
    
    // 清除现有的定时器
    if (locationIntervalId) {
        clearTimeout(locationIntervalId);
    }
    
    // 设置新的定时器
    locationIntervalId = setTimeout(() => {
        console.log(`⏰ 定时器触发 (${new Date().toLocaleString()})：准备获取并发送位置`);
        
        // 获取并发送位置
        getCurrentLocation();
        
        // 继续下一次循环
        runLocationInterval();
    }, interval);
}

// 获取今天的轨迹数据
async function getTodayTrack() {
    try {
        const response = await fetch(`${API_BASE_URL}/api/locations/today`);
        
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const result = await response.json();
        
        if (result.success) {
            console.log(`📊 获取今天轨迹成功: 共 ${result.totalRecords} 条记录，去重后 ${result.uniquePoints} 个点`);
            return result.data;
        } else {
            throw new Error(result.message);
        }
    } catch (error) {
        console.error('❌ 获取今天轨迹失败:', error);
        throw error;
    }
}

// 在地图上绘制轨迹
function drawTrack(trackData) {
    clearTrack();
    
    if (!trackData || trackData.length === 0) {
        console.log('⚠️ 没有轨迹数据可绘制');
        return;
    }
    
    const latlngs = trackData.map(point => [
        parseFloat(point.latitude),
        parseFloat(point.longitude)
    ]);
    
    trackPolyline = L.polyline(latlngs, {
        color: '#2196F3',
        weight: 4,
        opacity: 0.8,
        smoothFactor: 1
    }).addTo(map);
    
    const startIcon = L.divIcon({
        className: 'start-marker',
        iconSize: [20, 20],
        iconAnchor: [10, 10]
    });
    
    const endIcon = L.divIcon({
        className: 'end-marker',
        iconSize: [20, 20],
        iconAnchor: [10, 10]
    });
    
    const waypointIcon = L.divIcon({
        className: 'waypoint-marker',
        iconSize: [14, 14],
        iconAnchor: [7, 7]
    });
    
    trackData.forEach((point, index) => {
        const lat = parseFloat(point.latitude);
        const lng = parseFloat(point.longitude);
        
        let marker, icon, label;
        
        if (index === 0) {
            icon = startIcon;
            label = '起点';
        } else if (index === trackData.length - 1) {
            icon = endIcon;
            label = '终点';
        } else {
            icon = waypointIcon;
            label = `途经点 ${index}`;
        }
        
        marker = L.marker([lat, lng], { icon: icon }).addTo(map);
        marker.bindPopup(`<strong>${label}</strong><br>时间: ${formatTime(point.created_at)}<br>${point.address || '未知地址'}`);
        trackMarkers.push(marker);
    });
    
    map.fitBounds(trackPolyline.getBounds(), {
        padding: [50, 50]
    });
    
    isTrackVisible = true;
    console.log(`✅ 轨迹绘制完成，共 ${trackData.length} 个标记点`);
}

// 清除轨迹
function clearTrack() {
    if (trackPolyline) {
        map.removeLayer(trackPolyline);
        trackPolyline = null;
    }
    
    trackMarkers.forEach(marker => {
        map.removeLayer(marker);
    });
    trackMarkers = [];
    
    isTrackVisible = false;
    console.log('✅ 轨迹已清除');
}

// 切换轨迹显示
async function toggleTrack() {
    const trackBtn = document.getElementById('track-btn');
    
    if (isTrackVisible) {
        clearTrack();
        trackBtn.textContent = '显示今天轨迹';
    } else {
        try {
            trackBtn.textContent = '正在加载轨迹...';
            trackBtn.disabled = true;
            
            const trackData = await getTodayTrack();
            
            if (trackData.length === 0) {
                alert('今天还没有轨迹数据');
                trackBtn.textContent = '显示今天轨迹';
                trackBtn.disabled = false;
                return;
            }
            
            drawTrack(trackData);
            trackBtn.textContent = '隐藏轨迹';
            trackBtn.disabled = false;
        } catch (error) {
            console.error('切换轨迹显示失败:', error);
            alert('加载轨迹失败，请稍后重试');
            trackBtn.textContent = '显示今天轨迹';
            trackBtn.disabled = false;
        }
    }
}

// 格式化时间
function formatTime(timestamp) {
    const date = new Date(timestamp);
    return date.toLocaleString('zh-CN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
    });
}