/**
 * tests/vault.test.js — Testes unitários e de segurança do núcleo criptográfico (database.js)
 *
 * Todos os testes executam contra diretórios temporários isolados em os.tmpdir(),
 * garantindo que o cofre real em ./data/ nunca seja lido ou alterado.
 * Credenciais de teste são geradas dinamicamente via CSPRNG a cada execução.
 */

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function randomPassphrase(prefix = 't') {
  return `${prefix}-${crypto.randomBytes(12).toString('hex')}`;
}

describe('Núcleo do Cofre (database.js)', () => {
  let tmpRoot;
  let dataDir;
  let backupDir;
  let db;
  let masterKey;
  let initialMaster;

  before(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'arcanum-vault-test-'));
    dataDir = path.join(tmpRoot, 'data');
    backupDir = path.join(tmpRoot, 'backups');

    process.env.ARCANUM_DATA_DIR = dataDir;
    process.env.ARCANUM_BACKUP_DIR = backupDir;
    process.env.ARCANUM_MAX_BACKUPS = '3';

    delete require.cache[require.resolve('../database.js')];
    db = require('../database.js');
    initialMaster = randomPassphrase('master');
  });

  after(() => {
    if (db) {
      db.closeDb();
    }
    delete process.env.ARCANUM_DATA_DIR;
    delete process.env.ARCANUM_BACKUP_DIR;
    delete process.env.ARCANUM_MAX_BACKUPS;
    if (tmpRoot && fs.existsSync(tmpRoot)) {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('RF01/RN01: recusa senha mestra com menos de 6 caracteres e inicializa com senha válida', () => {
    assert.equal(db.isInitialized(), false);
    assert.throws(() => db.setupVault('12345'), /mínimo 6 caracteres/i);
    assert.equal(db.isInitialized(), false);

    masterKey = db.setupVault(initialMaster);
    assert.equal(Buffer.isBuffer(masterKey), true);
    assert.equal(masterKey.length, 32);
    assert.equal(db.isInitialized(), true);

    assert.throws(() => db.setupVault(initialMaster), /já foi configurado/i);
  });

  it('RF01/RNF01: valida senha mestra correta e rejeita senha incorreta', () => {
    const derived = db.verifyAndDeriveKey(initialMaster);
    assert.deepEqual(derived, masterKey);

    assert.throws(
      () => db.verifyAndDeriveKey(randomPassphrase('wrong')),
      /incorreta/i
    );
  });

  it('RF02/RNF01: cria, lê, atualiza e exclui entradas mantendo dados cifrados no disco', () => {
    const secretVal = randomPassphrase('cred');
    const created = db.createEntry({
      title: 'Serviço Fictício Alpha',
      username: 'usuario.sintetico@example.test',
      password: secretVal,
      url: 'https://alpha.example.test',
      category: 'Trabalho',
      notes: 'Nota de teste sintética',
      favorite: true
    }, masterKey);

    assert.equal(created.title, 'Serviço Fictício Alpha');
    assert.equal(db.getEntriesCount(), 1);

    // Garante que o texto claro NÃO aparece gravado no banco SQLite
    const rawRow = db.getDb()
      .prepare('SELECT iv, tag, data FROM vault_entries WHERE id = ?')
      .get(created.id);
    assert.ok(rawRow);
    assert.equal(rawRow.data.includes(secretVal), false);
    assert.equal(rawRow.data.includes('Serviço Fictício Alpha'), false);

    // Leitura descriptografada
    const entries = db.getAllEntries(masterKey);
    assert.equal(entries.length, 1);
    assert.equal(entries[0].password, secretVal);
    assert.equal(entries[0].favorite, true);

    // Atualização
    const updatedSecret = randomPassphrase('cred-v2');
    db.updateEntry(created.id, {
      title: 'Serviço Fictício Beta',
      username: 'usuario.sintetico@example.test',
      password: updatedSecret,
      category: 'Geral',
      favorite: false
    }, masterKey);

    const afterUpdate = db.getAllEntries(masterKey);
    assert.equal(afterUpdate[0].title, 'Serviço Fictício Beta');
    assert.equal(afterUpdate[0].password, updatedSecret);
    assert.equal(afterUpdate[0].favorite, false);

    // Validação de entrada obrigatória (RN02)
    assert.throws(() => db.createEntry({ title: '   ', password: 'abc' }, masterKey), /obrigatório/i);

    // Exclusão
    assert.equal(db.deleteEntry(created.id), true);
    assert.equal(db.deleteEntry(99999), false);
    assert.equal(db.getEntriesCount(), 0);
  });

  it('RNF01: detecta adulteração de ciphertext via Auth Tag do AES-256-GCM', () => {
    const entry = db.createEntry({
      title: 'Integridade GCM',
      username: 'audit@example.test',
      password: randomPassphrase('gcm')
    }, masterKey);

    const rawRow = db.getDb()
      .prepare('SELECT data FROM vault_entries WHERE id = ?')
      .get(entry.id);

    // Inverte o primeiro byte do ciphertext diretamente no banco
    const tamperedFirstByte = (parseInt(rawRow.data.slice(0, 2), 16) ^ 0xff)
      .toString(16)
      .padStart(2, '0');
    const tamperedData = tamperedFirstByte + rawRow.data.slice(2);

    db.getDb()
      .prepare('UPDATE vault_entries SET data = ? WHERE id = ?')
      .run(tamperedData, entry.id);

    // Silencia o log esperado do erro de autenticação durante este teste
    const originalError = console.error;
    console.error = () => {};
    try {
      const entries = db.getAllEntries(masterKey);
      const found = entries.find((item) => item.id === entry.id);
      assert.equal(found, undefined, 'Registro adulterado não pode ser aceito na descriptografia');
    } finally {
      console.error = originalError;
    }

    db.deleteEntry(entry.id);
  });

  it('RF03: altera a senha mestra re-criptografando todas as entradas atomicamente', () => {
    const secretA = randomPassphrase('rekey');
    const created = db.createEntry({
      title: 'Registro Re-Key',
      username: 'rekey@example.test',
      password: secretA,
      category: 'E-mails'
    }, masterKey);

    const nextMaster = randomPassphrase('master-v2');
    const newKey = db.changeMasterPassword(initialMaster, nextMaster);

    // A senha antiga deixa de funcionar
    assert.throws(() => db.verifyAndDeriveKey(initialMaster), /incorreta/i);

    // A nova chave abre e preserva as credenciais intactas
    const entries = db.getAllEntries(newKey);
    const matched = entries.find((item) => item.id === created.id);
    assert.ok(matched);
    assert.equal(matched.password, secretA);

    initialMaster = nextMaster;
    masterKey = newKey;
  });

  it('RF04/RNF02: gera backups rotativos e restaura estado anterior com fidelidade', () => {
    const backups = db.listBackups();
    assert.ok(backups.length >= 1);
    assert.ok(backups.length <= 3, 'Deve respeitar ARCANUM_MAX_BACKUPS=3');
    assert.ok(backups[0].filename.startsWith('arcanum_backup_'));

    const snapshotPath = path.join(backupDir, backups[0].filename);
    const countBefore = db.getEntriesCount();

    // Cria entrada extra após o snapshot e restaura o snapshot
    db.createEntry({
      title: 'Temporário Pós-Backup',
      password: randomPassphrase('temp')
    }, masterKey);
    assert.equal(db.getEntriesCount(), countBefore + 1);

    db.restoreFromBackupFile(snapshotPath);
    assert.equal(db.getEntriesCount(), countBefore);
  });
});
