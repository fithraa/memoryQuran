<script setup>
import { ref, onMounted } from 'vue';
import axios from 'axios';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/api';

const token = ref(localStorage.getItem('token') || '');
const user = ref(JSON.parse(localStorage.getItem('user') || 'null'));
const loginForm = ref({ username: '', password: '' });
const errorMsg = ref('');

const items = ref([]);
const newItem = ref({ name: '', description: '' });
const usersList = ref([]);
const lembagaList = ref([]);
const adminTab = ref('users');
const editingUserId = ref(null);
const editUserForm = ref({ username: '', role: 'user', password: '' });
const editingLembagaId = ref(null);
const lembagaForm = ref({ nama: '', jenis: '' });
const adminError = ref('');
const adminSuccess = ref('');

const authHeaders = () => ({
  headers: { Authorization: `Bearer ${token.value}` }
});

const handleLogin = async () => {
  errorMsg.value = '';
  try {
    const res = await axios.post(`${API_URL}/login`, loginForm.value);
    token.value = res.data.token;
    user.value = { id: res.data.id, username: res.data.username, role: res.data.role };
    localStorage.setItem('token', token.value);
    localStorage.setItem('user', JSON.stringify(user.value));
    loginForm.value = { username: '', password: '' };
    await loadData();
  } catch (err) {
    errorMsg.value = err.response?.data?.message || 'Gagal login';
  }
};

const handleLogout = () => {
  token.value = '';
  user.value = null;
  items.value = [];
  usersList.value = [];
  lembagaList.value = [];
  localStorage.clear();
};

const loadData = async () => {
  if (!token.value) return;
  try {
    const resItems = await axios.get(`${API_URL}/items`, authHeaders());
    items.value = resItems.data;

    if (user.value?.role === 'admin') {
      const [resUsers, resLembaga] = await Promise.all([
        axios.get(`${API_URL}/users`, authHeaders()),
        axios.get(`${API_URL}/lembaga`, authHeaders())
      ]);
      usersList.value = resUsers.data;
      lembagaList.value = resLembaga.data;
    }
  } catch (err) {
    if (err.response?.status === 401) handleLogout();
    else if (err.response?.status === 403) {
      adminError.value = err.response.data?.message || 'Akses admin ditolak';
    } else {
      adminError.value = err.response?.data?.message || 'Gagal memuat data';
    }
  }
};

const addItem = async () => {
  if (!newItem.value.name) return;
  await axios.post(`${API_URL}/items`, newItem.value, authHeaders());
  newItem.value = { name: '', description: '' };
  await loadData();
};

const deleteItem = async (id) => {
  await axios.delete(`${API_URL}/items/${id}`, authHeaders());
  await loadData();
};

const startEditUser = (targetUser) => {
  editingUserId.value = targetUser.id;
  editUserForm.value = {
    username: targetUser.username,
    role: targetUser.role,
    password: ''
  };
  adminError.value = '';
  adminSuccess.value = '';
};

const saveUser = async (id) => {
  adminError.value = '';
  adminSuccess.value = '';
  const payload = {
    username: editUserForm.value.username,
    role: editUserForm.value.role
  };
  if (editUserForm.value.password) payload.password = editUserForm.value.password;

  try {
    await axios.put(`${API_URL}/users/${id}`, payload, authHeaders());
    const editedUser = usersList.value.find((entry) => entry.id === id);
    if (user.value.id === id || editedUser?.username === user.value.username) {
      user.value.username = payload.username;
      localStorage.setItem('user', JSON.stringify(user.value));
    }
    editingUserId.value = null;
    editUserForm.value.password = '';
    adminSuccess.value = 'Data user berhasil diperbarui.';
    await loadData();
  } catch (err) {
    adminError.value = err.response?.data?.message || 'Gagal memperbarui user';
  }
};

const resetLembagaForm = () => {
  editingLembagaId.value = null;
  lembagaForm.value = { nama: '', jenis: '' };
};

const startEditLembaga = (lembaga) => {
  editingLembagaId.value = lembaga.id;
  lembagaForm.value = { nama: lembaga.nama, jenis: lembaga.jenis };
  adminError.value = '';
  adminSuccess.value = '';
};

const saveLembaga = async () => {
  adminError.value = '';
  adminSuccess.value = '';
  try {
    if (editingLembagaId.value) {
      await axios.put(
        `${API_URL}/lembaga/${editingLembagaId.value}`,
        lembagaForm.value,
        authHeaders()
      );
      adminSuccess.value = 'Data lembaga berhasil diperbarui.';
    } else {
      await axios.post(`${API_URL}/lembaga`, lembagaForm.value, authHeaders());
      adminSuccess.value = 'Lembaga berhasil ditambahkan.';
    }
    resetLembagaForm();
    await loadData();
  } catch (err) {
    adminError.value = err.response?.data?.message || 'Gagal menyimpan lembaga';
  }
};

const deleteLembaga = async (id) => {
  adminError.value = '';
  adminSuccess.value = '';
  try {
    await axios.delete(`${API_URL}/lembaga/${id}`, authHeaders());
    adminSuccess.value = 'Lembaga berhasil dihapus.';
    await loadData();
  } catch (err) {
    adminError.value = err.response?.data?.message || 'Gagal menghapus lembaga';
  }
};

onMounted(() => {
  if (token.value) loadData();
});
</script>

<template>
  <div class="container">
    <div v-if="!token" class="card login-box">
      <h2>Login</h2>
      <p class="hint">
        Admin: <b>admin / admin123</b><br />
        User: <b>budi / user123</b>
      </p>
      <form @submit.prevent="handleLogin">
        <input v-model="loginForm.username" placeholder="Username" required />
        <input v-model="loginForm.password" type="password" placeholder="Password" required />
        <button type="submit">Masuk</button>
      </form>
      <p v-if="errorMsg" class="error">{{ errorMsg }}</p>
    </div>

    <div v-else>
      <header class="topbar">
        <div>
          Halo, <strong>{{ user.username }}</strong>
          <span :class="['badge', user.role]">{{ user.role.toUpperCase() }}</span>
        </div>
        <button @click="handleLogout" class="btn-danger">Logout</button>
      </header>

      <div class="card">
        <h3>Data Inventaris</h3>
        <form v-if="user.role === 'admin'" @submit.prevent="addItem" class="inline-form">
          <input v-model="newItem.name" placeholder="Nama Barang" required />
          <input v-model="newItem.description" placeholder="Keterangan" />
          <button type="submit">Tambah</button>
        </form>

        <table>
          <thead>
            <tr>
              <th>Nama</th>
              <th>Keterangan</th>
              <th v-if="user.role === 'admin'">Aksi</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in items" :key="item.id">
              <td>{{ item.name }}</td>
              <td>{{ item.description }}</td>
              <td v-if="user.role === 'admin'">
                <button @click="deleteItem(item.id)" class="btn-danger btn-sm">Hapus</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <section v-if="user.role === 'admin'" class="card">
        <h3>Halaman Admin</h3>
        <nav class="admin-tabs" aria-label="Menu admin">
          <button
            :class="{ active: adminTab === 'users' }"
            @click="adminTab = 'users'"
          >
            Kelola User
          </button>
          <button
            :class="{ active: adminTab === 'lembaga' }"
            @click="adminTab = 'lembaga'"
          >
            Kelola Lembaga
          </button>
        </nav>

        <p v-if="adminError" class="error" role="alert">{{ adminError }}</p>
        <p v-if="adminSuccess" class="success" role="status">{{ adminSuccess }}</p>

        <div v-if="adminTab === 'users'">
          <h4>Manajemen User</h4>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Username</th>
                  <th>Role</th>
                  <th>Password baru</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="u in usersList" :key="u.id">
                  <template v-if="editingUserId === u.id">
                    <td><input v-model="editUserForm.username" aria-label="Username" required /></td>
                    <td>
                      <select
                        v-model="editUserForm.role"
                        aria-label="Role"
                        :disabled="u.id === user.id || (!user.id && u.username === user.username)"
                      >
                        <option value="user">User</option>
                        <option value="admin">Admin</option>
                      </select>
                    </td>
                    <td>
                      <input
                        v-model="editUserForm.password"
                        type="password"
                        placeholder="Kosongkan jika tetap"
                        aria-label="Password baru"
                      />
                    </td>
                    <td class="actions">
                      <button @click="saveUser(u.id)" class="btn-sm">Simpan</button>
                      <button @click="editingUserId = null" class="btn-secondary btn-sm">
                        Batal
                      </button>
                    </td>
                  </template>
                  <template v-else>
                    <td>{{ u.username }}</td>
                    <td>{{ u.role }}</td>
                    <td>-</td>
                    <td>
                      <button @click="startEditUser(u)" class="btn-sm">Edit</button>
                    </td>
                  </template>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div v-else>
          <h4>Manajemen Lembaga</h4>
          <form @submit.prevent="saveLembaga" class="inline-form">
            <input v-model="lembagaForm.nama" placeholder="Nama lembaga" required />
            <input v-model="lembagaForm.jenis" placeholder="Jenis lembaga" required />
            <button type="submit">{{ editingLembagaId ? 'Simpan Perubahan' : 'Tambah Lembaga' }}</button>
            <button
              v-if="editingLembagaId"
              type="button"
              class="btn-secondary"
              @click="resetLembagaForm"
            >
              Batal
            </button>
          </form>

          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Nama</th>
                  <th>Jenis</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="lembaga in lembagaList" :key="lembaga.id">
                  <td>{{ lembaga.id }}</td>
                  <td>{{ lembaga.nama }}</td>
                  <td>{{ lembaga.jenis }}</td>
                  <td class="actions">
                    <button @click="startEditLembaga(lembaga)" class="btn-sm">Edit</button>
                    <button
                      @click="deleteLembaga(lembaga.id)"
                      class="btn-danger btn-sm"
                    >
                      Hapus
                    </button>
                  </td>
                </tr>
                <tr v-if="lembagaList.length === 0">
                  <td colspan="4" class="empty">Belum ada data lembaga.</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.container { max-width: 900px; margin: 30px auto; font-family: sans-serif; padding: 15px; }
.card { background: #fff; border: 1px solid #ddd; padding: 20px; border-radius: 6px; margin-bottom: 20px; }
.login-box { max-width: 320px; margin: 50px auto; }
input, select { width: 100%; padding: 8px; margin: 6px 0; box-sizing: border-box; border: 1px solid #ccc; border-radius: 4px; }
button { padding: 8px 12px; background: #27ae60; color: #fff; border: none; border-radius: 4px; cursor: pointer; }
button:disabled { opacity: 0.6; cursor: not-allowed; }
.btn-danger { background: #c0392b; }
.btn-secondary { background: #7f8c8d; }
.btn-sm { padding: 4px 8px; font-size: 12px; white-space: nowrap; }
.inline-form { display: flex; gap: 8px; margin-bottom: 10px; align-items: center; }
.inline-form input { min-width: 0; }
.inline-form button { flex-shrink: 0; }
.admin-tabs { display: flex; gap: 8px; border-bottom: 1px solid #ddd; padding-bottom: 10px; margin-bottom: 15px; }
.admin-tabs button { background: #7f8c8d; }
.admin-tabs button.active { background: #27ae60; }
.table-wrap { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; margin-top: 10px; }
th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
th { background: #f9f9f9; }
.actions { display: flex; gap: 6px; }
.empty { text-align: center; color: #777; }
.badge { padding: 2px 6px; border-radius: 10px; font-size: 11px; color: #fff; margin-left: 6px; }
.badge.admin { background: #2c3e50; }
.badge.user { background: #7f8c8d; }
.error { color: #c0392b; font-size: 13px; }
.success { color: #218c54; font-size: 13px; }
.hint { background: #ecf0f1; padding: 8px; font-size: 12px; border-radius: 4px; }
.topbar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; background: #fdfdfd; padding: 10px; border: 1px solid #ddd; border-radius: 6px; }
@media (max-width: 650px) {
  .inline-form { align-items: stretch; flex-direction: column; }
  .inline-form button { width: 100%; }
}
</style>
