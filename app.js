// 全局变量
let map;
let marker;
let currentTheme = 'light';

// 默认坐标（北京天安门）
const DEFAULT_LATITUDE = 39.9042;
const DEFAULT_LONGITUDE = 116.4074;
const DEFAULT_LOCATION_NAME = '北京天安门';

// 后端 API 配置
const API_BASE_URL = 'http://localhost:3000';
const LOCATION_INTERVAL = 60000;

// 初始化函数
document.addEventListener('DOMContentLoaded', () => {
    initMap();
    initTheme();
    getCurrentLocation();
    
    // 绑定按钮事件
    document.getElementById('refresh-btn').addEventListener('click', getCurrentLocation);
    document.getElementById('theme-toggle').addEventListener('click', toggleTheme);
    
    // 启动定时发送位置
    startLocationInterval();
});

// 初始化地图
function initMap() {
    // 默认使用北京坐标，直到获取到用户位置
    map = L.map('map').setView([39.9042, 116.4074], 13);
    
    // 添加地图图层
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19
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

// 获取当前位置
function getCurrentLocation() {
    const addressElement = document.getElementById('address');
    const coordinatesElement = document.getElementById('coordinates');
    const refreshBtn = document.getElementById('refresh-btn');
    
    // 更新按钮状态
    refreshBtn.textContent = '正在获取位置...';
    refreshBtn.disabled = true;
    
    // 检查浏览器是否支持地理定位
    if (!navigator.geolocation) {
        addressElement.textContent = '您的浏览器不支持地理定位，已切换到默认位置';
        coordinatesElement.textContent = `纬度: ${DEFAULT_LATITUDE.toFixed(6)}, 经度: ${DEFAULT_LONGITUDE.toFixed(6)}`;
        setDefaultLocation();
        refreshBtn.textContent = '刷新定位';
        refreshBtn.disabled = false;
        return;
    }
    
    // 请求位置权限并获取位置
    navigator.geolocation.getCurrentPosition(
        (position) => {
            const latitude = position.coords.latitude;
            const longitude = position.coords.longitude;
            
            // 更新坐标显示
            coordinatesElement.textContent = `纬度: ${latitude.toFixed(6)}, 经度: ${longitude.toFixed(6)}`;
            
            // 更新地图
            updateMap(latitude, longitude);
            
            // 逆地理编码获取地址
            reverseGeocode(latitude, longitude);
            
            // 恢复按钮状态
            refreshBtn.textContent = '刷新定位';
            refreshBtn.disabled = false;
        },
        (error) => {
            let errorMessage = '自动定位失败，已切换到默认位置';
            
            switch (error.code) {
                case error.PERMISSION_DENIED:
                    errorMessage = '您拒绝了位置权限请求，已切换到默认位置';
                    break;
                case error.POSITION_UNAVAILABLE:
                    errorMessage = '位置信息不可用，已切换到默认位置';
                    break;
                case error.TIMEOUT:
                    errorMessage = '定位超时，请检查网络或手动点击重试，已切换到默认位置';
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
    
    // 设置地图中心
    map.setView(newPosition, 15);
    
    // 更新标记位置
    marker.setLatLng(newPosition);
    
    // 可选：添加弹出窗口显示坐标
    marker.bindPopup(`当前位置<br>纬度: ${latitude.toFixed(6)}<br>经度: ${longitude.toFixed(6)}`);
}

// 逆地理编码（经纬度转地址）
function reverseGeocode(latitude, longitude) {
    const addressElement = document.getElementById('address');
    
    // 使用 OpenStreetMap 的 Nominatim 服务进行逆地理编码
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1`;
    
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
        } else {
            addressElement.textContent = '无法获取地址信息';
        }
    })
    .catch(error => {
        console.error('逆地理编码错误:', error);
        addressElement.textContent = '获取地址时出错，请稍后重试';
    });
}

// 发送位置信息到后端服务器
async function sendLocationToServer(latitude, longitude, address) {
    try {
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
        console.log('位置信息已发送到服务器:', result);
        return result;
    } catch (error) {
        console.error('发送位置信息到服务器失败:', error);
        throw error;
    }
}

// 启动定时发送位置功能
function startLocationInterval() {
    console.log(`启动定时发送位置功能，间隔: ${LOCATION_INTERVAL / 1000} 秒`);
    
    // 立即发送一次（如果已经获取了位置）
    const coordinatesElement = document.getElementById('coordinates');
    if (coordinatesElement.textContent !== '正在获取坐标...' && 
        !coordinatesElement.textContent.includes(DEFAULT_LATITUDE.toFixed(6))) {
        // 这里可以添加逻辑来发送已有的位置
    }
    
    // 设置定时任务
    setInterval(() => {
        console.log('定时任务：准备获取并发送位置');
        getCurrentLocationAndSend();
    }, LOCATION_INTERVAL);
}

// 获取当前位置并发送到服务器
function getCurrentLocationAndSend() {
    // 检查浏览器是否支持地理定位
    if (!navigator.geolocation) {
        console.error('浏览器不支持地理定位');
        return;
    }
    
    // 请求位置权限并获取位置
    navigator.geolocation.getCurrentPosition(
        async (position) => {
            const latitude = position.coords.latitude;
            const longitude = position.coords.longitude;
            
            console.log(`定时获取位置成功: 纬度 ${latitude}, 经度 ${longitude}`);
            
            try {
                // 先获取地址
                const address = await getAddressFromCoordinates(latitude, longitude);
                
                // 发送位置到服务器
                await sendLocationToServer(latitude, longitude, address);
                console.log('定时任务：位置信息已成功发送');
            } catch (error) {
                console.error('定时任务：发送位置失败:', error);
            }
        },
        (error) => {
            console.error('定时任务：获取位置失败:', error);
        },
        {
            enableHighAccuracy: true,
            timeout: 10000,
            maximumAge: 0
        }
    );
}

// 根据坐标获取地址（用于定时任务）
async function getAddressFromCoordinates(latitude, longitude) {
    try {
        const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1`;
        
        const response = await fetch(url, {
            headers: {
                'User-Agent': 'SimpleLocationApp/1.0'
            }
        });
        
        if (!response.ok) {
            throw new Error('Network response was not ok');
        }
        
        const data = await response.json();
        return data.display_name || null;
    } catch (error) {
        console.error('获取地址时出错:', error);
        return null;
    }
}