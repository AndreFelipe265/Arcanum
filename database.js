/**
 * database.js - Gerenciador de Banco de Dados Local SQLite e Criptografia AES-256-GCM
 * 
 * - 100% nativo (sem dependências externas)
 * - Criptografia autenticada AES-256-GCM
 * - Derivação de chave com PBKDF2 (SHA-512, 100.000 iterações)
 * - Backups automáticos rotativos na pasta /backups
 * - SQLite em modo WAL (Write-Ahead Logging) para integridade atômica
 */

const { DatabaseSync } = require('node:sqlite');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DB_DIR = process.env.ARCANUM_DATA_DIR
  ? path.resolve(process.env.ARCANUM_DATA_DIR)
  : path.join(__dirname, 'data');
const BACKUP_DIR = process.env.ARCANUM_BACKUP_DIR
  ? path.resolve(process.env.ARCANUM_BACKUP_DIR)
  : path.join(__dirname, 'backups');
const DB_PATH = path.join(DB_DIR, 'vault.db');
const MAX_BACKUPS = Math.max(1, parseInt(process.env.ARCANUM_MAX_BACKUPS || '15', 10) || 15);

// Garante que os diretórios existam
if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}
if (!fs.existsSync(BACKUP_DIR)) {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

let dbInstance = null;

function getDb() {
  if (!dbInstance) {
    dbInstance = new DatabaseSync(DB_PATH);
    dbInstance.exec('PRAGMA journal_mode = WAL;');
    dbInstance.exec('PRAGMA synchronous = NORMAL;');

    // Tabela de metadados do cofre (salva apenas salt e token de verificação criptografado)
    dbInstance.exec(`
      CREATE TABLE IF NOT EXISTS vault_meta (
        id INTEGER PRIMARY KEY,
        salt TEXT NOT NULL,
        verify_iv TEXT NOT NULL,
        verify_tag TEXT NOT NULL,
        verify_ciphertext TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);

    // Tabela de entradas (todas as credenciais são 100% criptografadas com AES-256-GCM)
    dbInstance.exec(`
      CREATE TABLE IF NOT EXISTS vault_entries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        iv TEXT NOT NULL,
        tag TEXT NOT NULL,
        data TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);

    // Tabela de configurações locais (ex: tempo de bloqueio automático)
    dbInstance.exec(`
      CREATE TABLE IF NOT EXISTS vault_config (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
  }
  return dbInstance;
}

/**
 * Deriva uma chave de 256 bits a partir da senha mestra e do salt
 */
function deriveKey(masterPassword, salt) {
  const saltBuf = Buffer.isBuffer(salt) ? salt : Buffer.from(salt, 'hex');
  return crypto.pbkdf2Sync(masterPassword, saltBuf, 100000, 32, 'sha512');
}

/**
 * Criptografa um objeto Javascript com AES-256-GCM
 */
function encryptData(obj, key) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const jsonStr = JSON.stringify(obj);
  let ciphertext = cipher.update(jsonStr, 'utf8', 'hex');
  ciphertext += cipher.final('hex');
  const tag = cipher.getAuthTag();

  return {
    iv: iv.toString('hex'),
    tag: tag.toString('hex'),
    data: ciphertext
  };
}

/**
 * Descriptografa uma entrada AES-256-GCM para objeto Javascript
 */
function decryptData({ iv, tag, data }, key) {
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'hex'));
  decipher.setAuthTag(Buffer.from(tag, 'hex'));
  let plaintext = decipher.update(data, 'hex', 'utf8');
  plaintext += decipher.final('utf8');
  return JSON.parse(plaintext);
}

/**
 * Verifica se o cofre já foi inicializado com uma senha mestra
 */
function isInitialized() {
  const db = getDb();
  const row = db.prepare('SELECT count(*) as count FROM vault_meta').get();
  return row && row.count > 0;
}

/**
 * Inicializa o cofre pela primeira vez criando a senha mestra
 */
function setupVault(masterPassword) {
  if (isInitialized()) {
    throw new Error('O cofre já foi configurado anteriormente.');
  }
  if (!masterPassword || masterPassword.length < 6) {
    throw new Error('A senha mestra deve ter no mínimo 6 caracteres.');
  }

  const salt = crypto.randomBytes(32);
  const key = deriveKey(masterPassword, salt);

  // Payload de teste para verificação futura da senha
  const testPayload = { magic: 'ARCANUM_VALID', created: new Date().toISOString() };
  const encryptedVerify = encryptData(testPayload, key);

  const now = new Date().toISOString();
  const db = getDb();
  const insert = db.prepare(`
    INSERT INTO vault_meta (id, salt, verify_iv, verify_tag, verify_ciphertext, created_at, updated_at)
    VALUES (1, ?, ?, ?, ?, ?, ?)
  `);

  insert.run(
    salt.toString('hex'),
    encryptedVerify.iv,
    encryptedVerify.tag,
    encryptedVerify.data,
    now,
    now
  );

  // Configuração padrão de auto-bloqueio (15 minutos)
  setConfig('autoLockMinutes', '15');

  createRollingBackup();
  return key;
}

/**
 * Valida a senha mestra e retorna a chave derivada se estiver correta
 */
function verifyAndDeriveKey(masterPassword) {
  const db = getDb();
  const meta = db.prepare('SELECT * FROM vault_meta WHERE id = 1').get();
  if (!meta) {
    throw new Error('O cofre ainda não foi configurado.');
  }

  const key = deriveKey(masterPassword, meta.salt);

  try {
    const verified = decryptData({
      iv: meta.verify_iv,
      tag: meta.verify_tag,
      data: meta.verify_ciphertext
    }, key);

    if (verified && (verified.magic === 'ARCANUM_VALID' || verified.magic === 'COFRELOCAL_VALID')) {
      return key;
    }
  } catch (err) {
    // Falha na tag de autenticação ou chave incorreta
  }

  throw new Error('Senha mestra incorreta.');
}

/**
 * Altera a senha mestra re-criptografando todas as entradas com a nova chave
 */
function changeMasterPassword(currentPassword, newPassword) {
  if (!newPassword || newPassword.length < 6) {
    throw new Error('A nova senha mestra deve ter no mínimo 6 caracteres.');
  }

  const currentKey = verifyAndDeriveKey(currentPassword);
  const db = getDb();

  // 1. Descriptografa todas as entradas com a chave atual
  const rawEntries = db.prepare('SELECT * FROM vault_entries').all();
  const decryptedEntries = [];
  for (const row of rawEntries) {
    const dec = decryptData({ iv: row.iv, tag: row.tag, data: row.data }, currentKey);
    decryptedEntries.push({ id: row.id, data: dec, created_at: row.created_at, updated_at: row.updated_at });
  }

  // 2. Gera novo salt e nova chave
  const newSalt = crypto.randomBytes(32);
  const newKey = deriveKey(newPassword, newSalt);

  const testPayload = { magic: 'ARCANUM_VALID', updated: new Date().toISOString() };
  const newVerify = encryptData(testPayload, newKey);
  const now = new Date().toISOString();

  // 3. Atualiza meta e re-criptografa todas as entradas
  db.exec('BEGIN TRANSACTION;');
  try {
    db.prepare(`
      UPDATE vault_meta
      SET salt = ?, verify_iv = ?, verify_tag = ?, verify_ciphertext = ?, updated_at = ?
      WHERE id = 1
    `).run(
      newSalt.toString('hex'),
      newVerify.iv,
      newVerify.tag,
      newVerify.data,
      now
    );

    const updateStmt = db.prepare(`
      UPDATE vault_entries
      SET iv = ?, tag = ?, data = ?, updated_at = ?
      WHERE id = ?
    `);

    for (const item of decryptedEntries) {
      const enc = encryptData(item.data, newKey);
      updateStmt.run(enc.iv, enc.tag, enc.data, now, item.id);
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  createRollingBackup();
  return newKey;
}

/**
 * Obtém todas as entradas do cofre, descriptografadas
 */
function getAllEntries(key) {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM vault_entries ORDER BY id DESC').all();
  const list = [];

  for (const row of rows) {
    try {
      const dec = decryptData({ iv: row.iv, tag: row.tag, data: row.data }, key);
      list.push({
        id: row.id,
        title: dec.title || 'Sem título',
        username: dec.username || '',
        password: dec.password || '',
        url: dec.url || '',
        category: dec.category || 'Geral',
        notes: dec.notes || '',
        favorite: !!dec.favorite,
        created_at: row.created_at,
        updated_at: row.updated_at
      });
    } catch (err) {
      console.error(`Erro ao descriptografar entrada ID ${row.id}:`, err.message);
    }
  }

  return list;
}

/**
 * Cria uma nova entrada no cofre
 */
function createEntry(entryData, key) {
  const db = getDb();
  const now = new Date().toISOString();

  const payload = {
    title: (entryData.title || '').trim(),
    username: (entryData.username || '').trim(),
    password: entryData.password || '',
    url: (entryData.url || '').trim(),
    category: (entryData.category || 'Geral').trim(),
    notes: (entryData.notes || '').trim(),
    favorite: !!entryData.favorite
  };

  if (!payload.title) {
    throw new Error('O título/serviço é obrigatório.');
  }

  const enc = encryptData(payload, key);
  const stmt = db.prepare(`
    INSERT INTO vault_entries (iv, tag, data, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?)
  `);

  const res = stmt.run(enc.iv, enc.tag, enc.data, now, now);
  createRollingBackup();

  return {
    id: res.lastInsertRowid,
    ...payload,
    created_at: now,
    updated_at: now
  };
}

/**
 * Atualiza uma entrada existente
 */
function updateEntry(id, entryData, key) {
  const db = getDb();
  const existing = db.prepare('SELECT id FROM vault_entries WHERE id = ?').get(id);
  if (!existing) {
    throw new Error('Entrada não encontrada.');
  }

  const now = new Date().toISOString();
  const payload = {
    title: (entryData.title || '').trim(),
    username: (entryData.username || '').trim(),
    password: entryData.password || '',
    url: (entryData.url || '').trim(),
    category: (entryData.category || 'Geral').trim(),
    notes: (entryData.notes || '').trim(),
    favorite: !!entryData.favorite
  };

  if (!payload.title) {
    throw new Error('O título/serviço é obrigatório.');
  }

  const enc = encryptData(payload, key);
  const stmt = db.prepare(`
    UPDATE vault_entries
    SET iv = ?, tag = ?, data = ?, updated_at = ?
    WHERE id = ?
  `);

  stmt.run(enc.iv, enc.tag, enc.data, now, id);
  createRollingBackup();

  return {
    id,
    ...payload,
    updated_at: now
  };
}

/**
 * Remove uma entrada
 */
function deleteEntry(id) {
  const db = getDb();
  const stmt = db.prepare('DELETE FROM vault_entries WHERE id = ?');
  const res = stmt.run(id);
  if (res.changes > 0) {
    createRollingBackup();
    return true;
  }
  return false;
}

/**
 * Conta o total de senhas cadastradas (mesmo com cofre bloqueado)
 */
function getEntriesCount() {
  const db = getDb();
  const row = db.prepare('SELECT count(*) as count FROM vault_entries').get();
  return row ? row.count : 0;
}

/**
 * Cria um backup automático rotativo do arquivo do cofre
 */
function createRollingBackup() {
  try {
    const db = getDb();
    // Força a gravação de todos os dados do WAL no arquivo principal antes da cópia
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');

    const now = new Date();
    const pad = (n, len = 2) => String(n).padStart(len, '0');
    const timestamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}-${pad(now.getMilliseconds(), 3)}`;
    let backupFileName = `arcanum_backup_${timestamp}.db`;
    let backupFilePath = path.join(BACKUP_DIR, backupFileName);
    if (fs.existsSync(backupFilePath)) {
      backupFileName = `arcanum_backup_${timestamp}_${crypto.randomBytes(2).toString('hex')}.db`;
      backupFilePath = path.join(BACKUP_DIR, backupFileName);
    }

    if (fs.existsSync(DB_PATH)) {
      fs.copyFileSync(DB_PATH, backupFilePath);
    }

    // Mantém apenas os últimos MAX_BACKUPS backups
    cleanOldBackups();
  } catch (err) {
    console.error('Aviso ao gerar backup automático:', err.message);
  }
}

/**
 * Limpa backups antigos mantendo os MAX_BACKUPS mais recentes
 */
function cleanOldBackups() {
  try {
    const files = fs.readdirSync(BACKUP_DIR)
      .filter(f => (f.startsWith('arcanum_backup_') || f.startsWith('vault_backup_')) && f.endsWith('.db'))
      .map(f => {
        const fullPath = path.join(BACKUP_DIR, f);
        return { name: f, path: fullPath, time: fs.statSync(fullPath).mtimeMs };
      })
      .sort((a, b) => b.time - a.time);

    if (files.length > MAX_BACKUPS) {
      const toDelete = files.slice(MAX_BACKUPS);
      for (const item of toDelete) {
        fs.unlinkSync(item.path);
      }
    }
  } catch (err) {
    console.error('Aviso ao limpar backups antigos:', err.message);
  }
}

/**
 * Lista os backups disponíveis
 */
function listBackups() {
  try {
    if (!fs.existsSync(BACKUP_DIR)) return [];
    return fs.readdirSync(BACKUP_DIR)
      .filter(f => (f.startsWith('arcanum_backup_') || f.startsWith('vault_backup_')) && f.endsWith('.db'))
      .map(f => {
        const fullPath = path.join(BACKUP_DIR, f);
        const stat = fs.statSync(fullPath);
        return {
          filename: f,
          sizeBytes: stat.size,
          createdAt: stat.mtime.toISOString()
        };
      })
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  } catch (err) {
    return [];
  }
}

/**
 * Restaura o cofre a partir de um arquivo de backup
 */
function restoreFromBackupFile(sourceFilePath) {
  if (!fs.existsSync(sourceFilePath)) {
    throw new Error('Arquivo de backup não encontrado.');
  }

  // Fecha o banco atual antes de substituir
  if (dbInstance) {
    try {
      dbInstance.exec('PRAGMA wal_checkpoint(TRUNCATE);');
      dbInstance.close();
    } catch (e) {}
    dbInstance = null;
  }

  // Remove arquivos WAL residuais
  try { fs.unlinkSync(`${DB_PATH}-wal`); } catch (e) {}
  try { fs.unlinkSync(`${DB_PATH}-shm`); } catch (e) {}

  fs.copyFileSync(sourceFilePath, DB_PATH);
  getDb(); // Reabre o banco
  return true;
}

/**
 * Configurações chave-valor
 */
function getConfig(key, defaultValue = null) {
  const db = getDb();
  const row = db.prepare('SELECT value FROM vault_config WHERE key = ?').get(key);
  return row ? row.value : defaultValue;
}

function setConfig(key, value) {
  const db = getDb();
  db.prepare(`
    INSERT INTO vault_config (key, value)
    VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(key, String(value));
}

function closeDb() {
  if (dbInstance) {
    try {
      dbInstance.exec('PRAGMA wal_checkpoint(TRUNCATE);');
      dbInstance.close();
    } catch (err) {
      // Ignora erro se já estiver fechado
    }
    dbInstance = null;
  }
}

module.exports = {
  getDb,
  closeDb,
  isInitialized,
  setupVault,
  verifyAndDeriveKey,
  changeMasterPassword,
  getAllEntries,
  createEntry,
  updateEntry,
  deleteEntry,
  getEntriesCount,
  createRollingBackup,
  listBackups,
  restoreFromBackupFile,
  getConfig,
  setConfig,
  DB_PATH,
  BACKUP_DIR
};
