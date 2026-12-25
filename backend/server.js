require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const mysql = require('mysql2');

const app = express();
const PORT = process.env.PORT || 3000;
const SECRET_KEY = process.env.JWT_SECRET || 'rahasia_sementara';

app.use(cors());
app.use(express.json());

// Koneksi ke 1 Database MySQL Bersama (bisa dipakai dari Codespaces maupun Lokal)
const db = mysql.createConnection({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME
  // Jika provider MySQL cloud mewajibkan SSL, tambahkan:
  // ssl: { rejectUnauthorized: false }
});

db.connect((err) => {
  if (err) {
    console.error('Gagal konek ke MySQL:', err.message);
    process.exit(1);
  }
  console.log('Terhubung ke MySQL bersama.');
  initTables();
});

function initTables() {
  db.query(`
    CREATE TABLE IF NOT EXISTS users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      username VARCHAR(100) UNIQUE NOT NULL,
      password VARCHAR(255) NOT NULL,
      role VARCHAR(50) NOT NULL DEFAULT 'user'
    )
  `);

  db.query(`
    CREATE TABLE IF NOT EXISTS items (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(255) NOT NULL,
      description TEXT
    )
  `);

  db.query(`
    CREATE TABLE IF NOT EXISTS lembaga (
      id INT AUTO_INCREMENT PRIMARY KEY,
      nama VARCHAR(255) NOT NULL,
      jenis VARCHAR(100) NOT NULL
    )
  `);

  db.query('SELECT COUNT(*) AS count FROM users', (err, results) => {
    if (!err && results[0].count === 0) {
      const adminPass = bcrypt.hashSync('admin123', 8);
      const userPass = bcrypt.hashSync('user123', 8);

      db.query(
        'INSERT INTO users (username, password, role) VALUES (?, ?, ?), (?, ?, ?)',
        ['admin', adminPass, 'admin', 'budi', userPass, 'user']
      );
      console.log('Akun awal dibuat: admin/admin123 (admin) & budi/user123 (user)');
    }
  });
}

// Middleware JWT
const verifyToken = (req, res, next) => {
  const token = req.headers['authorization']?.split(' ')[1];
  if (!token) return res.status(403).json({ message: 'Token tidak ditemukan!' });

  jwt.verify(token, SECRET_KEY, (err, decoded) => {
    if (err) return res.status(401).json({ message: 'Token tidak valid!' });
    req.user = decoded;
    next();
  });
};

// Middleware Hak Akses Admin
const isAdmin = (req, res, next) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Akses ditolak! Khusus admin.' });
  }
  next();
};

// Login
app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  db.query('SELECT * FROM users WHERE username = ?', [username], (err, results) => {
    if (err || results.length === 0) {
      return res.status(404).json({ message: 'User tidak ditemukan' });
    }

    const user = results[0];
    if (!bcrypt.compareSync(password, user.password)) {
      return res.status(401).json({ message: 'Password salah!' });
    }

    const token = jwt.sign(
      { id: user.id, username: user.username, role: user.role },
      SECRET_KEY,
      { expiresIn: '2h' }
    );

    res.json({
      id: user.id,
      username: user.username,
      role: user.role,
      token
    });
  });
});

// CRUD Barang (Baca: semua user terautentikasi | Tambah & Hapus: admin)
app.get('/api/items', verifyToken, (req, res) => {
  db.query('SELECT * FROM items ORDER BY id DESC', (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(results);
  });
});

app.post('/api/items', verifyToken, isAdmin, (req, res) => {
  const { name, description } = req.body;
  db.query(
    'INSERT INTO items (name, description) VALUES (?, ?)',
    [name, description],
    (err, results) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ id: results.insertId, name, description });
    }
  );
});

app.delete('/api/items/:id', verifyToken, isAdmin, (req, res) => {
  db.query('DELETE FROM items WHERE id = ?', [req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ message: 'Data berhasil dihapus' });
  });
});

// Setting Hak Akses User (Khusus Admin)
app.get('/api/users', verifyToken, isAdmin, (req, res) => {
  db.query('SELECT id, username, role FROM users ORDER BY id ASC', (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(results);
  });
});

app.put('/api/users/:id', verifyToken, isAdmin, (req, res) => {
  const { username, role, password } = req.body;
  const id = Number.parseInt(req.params.id, 10);

  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ message: 'ID user tidak valid' });
  }
  if (typeof username !== 'string' || !username.trim() || username.trim().length > 100) {
    return res.status(400).json({ message: 'Username wajib diisi (maksimal 100 karakter)' });
  }
  if (!['admin', 'user'].includes(role)) {
    return res.status(400).json({ message: 'Role tidak valid' });
  }
  if (id === req.user.id && role !== 'admin') {
    return res.status(400).json({ message: 'Role akun admin yang sedang digunakan tidak dapat diubah' });
  }
  if (password !== undefined && (typeof password !== 'string' || !password)) {
    return res.status(400).json({ message: 'Password baru tidak valid' });
  }

  const values = [username.trim(), role];
  let query = 'UPDATE users SET username = ?, role = ?';
  if (password !== undefined) {
    query += ', password = ?';
    values.push(bcrypt.hashSync(password, 8));
  }
  query += ' WHERE id = ?';
  values.push(id);

  db.query(query, values, (err, result) => {
    if (err) {
      if (err.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ message: 'Username sudah digunakan' });
      }
      return res.status(500).json({ error: err.message });
    }
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'User tidak ditemukan' });
    }
    res.json({ message: 'Data user berhasil diperbarui' });
  });
});

app.put('/api/users/:id/role', verifyToken, isAdmin, (req, res) => {
  const { role } = req.body;
  if (!['admin', 'user'].includes(role)) {
    return res.status(400).json({ message: 'Role tidak valid' });
  }
  if (Number.parseInt(req.params.id, 10) === req.user.id && role !== 'admin') {
    return res.status(400).json({ message: 'Role akun admin yang sedang digunakan tidak dapat diubah' });
  }

  db.query('UPDATE users SET role = ? WHERE id = ?', [role, req.params.id], (err) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ message: 'Hak akses diperbarui' });
  });
});

app.get('/api/lembaga', verifyToken, isAdmin, (req, res) => {
  db.query('SELECT id, nama, jenis FROM lembaga ORDER BY id ASC', (err, results) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(results);
  });
});

app.post('/api/lembaga', verifyToken, isAdmin, (req, res) => {
  const { nama, jenis } = req.body;
  if (
    typeof nama !== 'string' || !nama.trim() || nama.trim().length > 255 ||
    typeof jenis !== 'string' || !jenis.trim() || jenis.trim().length > 100
  ) {
    return res.status(400).json({
      message: 'Nama wajib diisi (maksimal 255 karakter) dan jenis wajib diisi (maksimal 100 karakter)'
    });
  }

  db.query(
    'INSERT INTO lembaga (nama, jenis) VALUES (?, ?)',
    [nama.trim(), jenis.trim()],
    (err, result) => {
      if (err) return res.status(500).json({ error: err.message });
      res.status(201).json({ id: result.insertId, nama: nama.trim(), jenis: jenis.trim() });
    }
  );
});

app.put('/api/lembaga/:id', verifyToken, isAdmin, (req, res) => {
  const { nama, jenis } = req.body;
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ message: 'ID lembaga tidak valid' });
  }
  if (
    typeof nama !== 'string' || !nama.trim() || nama.trim().length > 255 ||
    typeof jenis !== 'string' || !jenis.trim() || jenis.trim().length > 100
  ) {
    return res.status(400).json({
      message: 'Nama wajib diisi (maksimal 255 karakter) dan jenis wajib diisi (maksimal 100 karakter)'
    });
  }

  db.query(
    'UPDATE lembaga SET nama = ?, jenis = ? WHERE id = ?',
    [nama.trim(), jenis.trim(), id],
    (err, result) => {
      if (err) return res.status(500).json({ error: err.message });
      if (result.affectedRows === 0) {
        return res.status(404).json({ message: 'Lembaga tidak ditemukan' });
      }
      res.json({ message: 'Data lembaga berhasil diperbarui' });
    }
  );
});

app.delete('/api/lembaga/:id', verifyToken, isAdmin, (req, res) => {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ message: 'ID lembaga tidak valid' });
  }

  db.query('DELETE FROM lembaga WHERE id = ?', [id], (err, result) => {
    if (err) return res.status(500).json({ error: err.message });
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Lembaga tidak ditemukan' });
    }
    res.json({ message: 'Lembaga berhasil dihapus' });
  });
});

app.listen(PORT, () => {
  console.log(`Backend berjalan di http://localhost:${PORT}`);
});