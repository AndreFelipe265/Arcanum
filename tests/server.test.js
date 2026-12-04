/**
 * tests/server.test.js — Testes de integração HTTP e verificações derivadas de segurança
 *
 * Sobe uma instância isolada do servidor em porta de teste e diretório temporário
 * para validar autenticação, autorização, CRUD via API REST e garantias estáticas.
 */

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

function waitForServer(url, timeoutMs = 5000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    async function attempt() {
      try {
        const res = await fetch(url);
        if (res.ok) return resolve();
      } catch (_) {
        // Aguarda inicialização do processo
      }
      if (Date.now() - started > timeoutMs) {
        return reject(new Error('Tempo limite excedido aguardando o servidor de teste.'));
      }
      setTimeout(attempt, 100);
    }
    attempt();
  });
}

describe('API HTTP e Garantias de Segurança (server.js)', () => {
  let tmpRoot;
  let serverProc;
  let baseUrl;
  let masterPass;

  before(async () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'arcanum-http-test-'));
    const port = await getFreePort();
    baseUrl = `http://127.0.0.1:${port}`;
    masterPass = `m-${crypto.randomBytes(12).toString('hex')}`;

    serverProc = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
      env: {
        ...process.env,
        PORT: String(port),
        ARCANUM_DATA_DIR: path.join(tmpRoot, 'data'),
        ARCANUM_BACKUP_DIR: path.join(tmpRoot, 'backups')
      },
      stdio: 'pipe'
    });

    await waitForServer(`${baseUrl}/api/status`);
  });

  after(async () => {
    if (serverProc && !serverProc.killed) {
      serverProc.kill('SIGTERM');
      await new Promise((resolve) => {
        serverProc.once('exit', resolve);
        setTimeout(resolve, 1500);
      });
    }
    if (tmpRoot && fs.existsSync(tmpRoot)) {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('RNF03: bloqueia rotas protegidas com 401 quando não há token válido', async () => {
    const protectedEndpoints = [
      { method: 'GET', path: '/api/entries' },
      { method: 'POST', path: '/api/entries' },
      { method: 'GET', path: '/api/backups' },
      { method: 'GET', path: '/api/backup/export-json' },
      { method: 'POST', path: '/api/settings' }
    ];

    for (const ep of protectedEndpoints) {
      const res = await fetch(`${baseUrl}${ep.path}`, {
        method: ep.method,
        headers: { 'Content-Type': 'application/json' },
        body: ep.method === 'POST' ? '{}' : undefined
      });
      assert.equal(res.status, 401, `${ep.method} ${ep.path} deve exigir autenticação`);
    }
  });

  it('RF01/RF02/RNF03: fluxo completo de setup, CRUD autenticado e bloqueio de sessão', async () => {
    // 1. Status inicial
    let res = await fetch(`${baseUrl}/api/status`);
    let data = await res.json();
    assert.equal(data.initialized, false);
    assert.equal(data.isUnlocked, false);

    // 2. Setup cria cofre e devolve token de sessão
    res = await fetch(`${baseUrl}/api/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ masterPassword: masterPass })
    });
    assert.equal(res.status, 200);
    data = await res.json();
    assert.ok(data.token && data.token.length === 64);
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${data.token}`
    };

    // 3. Cria entrada via API
    const credPass = `p-${crypto.randomBytes(10).toString('hex')}`;
    res = await fetch(`${baseUrl}/api/entries`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        title: 'Painel Sintético',
        username: 'dev@example.test',
        password: credPass,
        category: 'Trabalho'
      })
    });
    assert.equal(res.status, 201);
    const created = (await res.json()).entry;
    assert.equal(created.title, 'Painel Sintético');

    // 4. Lista entradas
    res = await fetch(`${baseUrl}/api/entries`, { headers: authHeaders });
    assert.equal(res.status, 200);
    const list = (await res.json()).entries;
    assert.equal(list.length, 1);
    assert.equal(list[0].password, credPass);

    // 5. Bloqueia cofre e garante que o mesmo token é imediatamente revogado
    res = await fetch(`${baseUrl}/api/lock`, { method: 'POST', headers: authHeaders });
    assert.equal(res.status, 200);

    res = await fetch(`${baseUrl}/api/entries`, { headers: authHeaders });
    assert.equal(res.status, 401, 'Token revogado não pode continuar acessando o cofre');
  });

  it('RNF04: impede directory traversal nos arquivos estáticos', async () => {
    const res = await fetch(`${baseUrl}/..%2Fpackage.json`);
    assert.ok(res.status === 403 || res.status === 404);
  });

  it('Teste derivado (segurança estática): servidor vincula apenas a 127.0.0.1 e SQL usa parâmetros', () => {
    const serverSrc = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
    assert.match(serverSrc, /const HOST = ['"]127\.0\.0\.1['"]/, 'Servidor deve escutar exclusivamente em loopback');
    assert.equal(/['"]0\.0\.0\.0['"]/.test(serverSrc), false, 'Servidor não pode vincular em 0.0.0.0');

    const dbSrc = fs.readFileSync(path.join(__dirname, '..', 'database.js'), 'utf8');
    // Garante que não há interpolação de variáveis JavaScript dentro de comandos prepare(...)
    assert.equal(/\.prepare\s*\(\s*`[^`]*\$\{/.test(dbSrc), false, 'Consultas SQL devem usar placeholders (?) e nunca interpolação');
  });
});
