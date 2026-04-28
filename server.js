require('dotenv').config();
const express = require('express');
const mysql = require('mysql2/promise');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

let db;

async function initDatabase() {
  try {
    const connection = await mysql.createConnection({
      host: process.env.DB_HOST,
      port: process.env.DB_PORT,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD
    });

    await connection.query(`CREATE DATABASE IF NOT EXISTS ${process.env.DB_NAME}`);
    await connection.query(`USE ${process.env.DB_NAME}`);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS locations (
        id INT AUTO_INCREMENT PRIMARY KEY,
        latitude DECIMAL(10, 8) NOT NULL,
        longitude DECIMAL(11, 8) NOT NULL,
        address TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await connection.end();

    db = mysql.createPool({
      host: process.env.DB_HOST,
      port: process.env.DB_PORT,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0
    });

    console.log('数据库连接成功，表已创建');
  } catch (error) {
    console.error('数据库初始化失败:', error);
    process.exit(1);
  }
}

app.post('/api/locations', async (req, res) => {
  try {
    const { latitude, longitude, address } = req.body;

    if (latitude === undefined || longitude === undefined) {
      return res.status(400).json({
        success: false,
        message: '经纬度参数不能为空'
      });
    }

    const [result] = await db.execute(
      'INSERT INTO locations (latitude, longitude, address) VALUES (?, ?, ?)',
      [latitude, longitude, address || null]
    );

    res.json({
      success: true,
      message: '位置信息已保存',
      id: result.insertId
    });
  } catch (error) {
    console.error('保存位置信息失败:', error);
    res.status(500).json({
      success: false,
      message: '保存位置信息失败',
      error: error.message
    });
  }
});

app.get('/api/locations', async (req, res) => {
  try {
    const [rows] = await db.execute('SELECT * FROM locations ORDER BY created_at DESC');
    res.json({
      success: true,
      data: rows
    });
  } catch (error) {
    console.error('获取位置信息失败:', error);
    res.status(500).json({
      success: false,
      message: '获取位置信息失败',
      error: error.message
    });
  }
});

app.get('/api/locations/latest', async (req, res) => {
  try {
    const [rows] = await db.execute(
      'SELECT * FROM locations ORDER BY created_at DESC LIMIT 1'
    );

    if (rows.length === 0) {
      return res.json({
        success: true,
        data: null,
        message: '暂无位置信息'
      });
    }

    res.json({
      success: true,
      data: rows[0]
    });
  } catch (error) {
    console.error('获取最新位置信息失败:', error);
    res.status(500).json({
      success: false,
      message: '获取最新位置信息失败',
      error: error.message
    });
  }
});

app.get('/api/locations/today', async (req, res) => {
  try {
    const [rows] = await db.execute(
      `SELECT * FROM locations 
       WHERE DATE(created_at) = CURDATE() 
       ORDER BY created_at ASC`
    );

    const uniqueTrack = [];
    for (const row of rows) {
      const lastPoint = uniqueTrack[uniqueTrack.length - 1];
      
      if (!lastPoint || 
          parseFloat(row.latitude) !== parseFloat(lastPoint.latitude) || 
          parseFloat(row.longitude) !== parseFloat(lastPoint.longitude)) {
        uniqueTrack.push(row);
      }
    }

    res.json({
      success: true,
      data: uniqueTrack,
      totalRecords: rows.length,
      uniquePoints: uniqueTrack.length
    });
  } catch (error) {
    console.error('获取今天轨迹失败:', error);
    res.status(500).json({
      success: false,
      message: '获取今天轨迹失败',
      error: error.message
    });
  }
});

app.get('/', (req, res) => {
  res.json({
    message: 'Simple Location API',
    endpoints: {
      'POST /api/locations': '保存位置信息',
      'GET /api/locations': '获取所有位置信息',
      'GET /api/locations/latest': '获取最新位置信息'
    }
  });
});

initDatabase().then(() => {
  app.listen(PORT, () => {
    console.log(`服务器运行在 http://localhost:${PORT}`);
  });
});
