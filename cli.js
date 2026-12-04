#!/usr/bin/env node

/**
 * cli.js - Interface de Linha de Comando (CLI) para o Arcanum
 * 
 * Permite consultar, cadastrar e gerar senhas diretamente pelo terminal Linux
 * de forma 100% segura e instantânea.
 */

const readline = require('node:readline');
const crypto = require('node:crypto');
const db = require('./database.js');

function ask(question, isPassword = false) {
  return new Promise((resolve) => {
    if (!isPassword) {
      const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout
      });
      rl.question(question, (answer) => {
        rl.close();
        resolve(answer.trim());
      });
    } else {
      const stdin = process.stdin;
      const stdout = process.stdout;
      stdout.write(question);
      stdin.resume();
      stdin.setRawMode(true);
      stdin.resume();
      stdin.setEncoding('utf8');

      let password = '';
      const onData = (ch) => {
        ch = ch + '';
        switch (ch) {
          case '\n':
          case '\r':
          case '\u0004':
            stdin.setRawMode(false);
            stdin.pause();
            stdin.removeListener('data', onData);
            stdout.write('\n');
            resolve(password);
            break;
          case '\u0003': // Ctrl+C
            process.exit(0);
            break;
          case '\u007f': // Backspace
          case '\b':
            if (password.length > 0) {
              password = password.slice(0, -1);
              stdout.write('\b \b');
            }
            break;
          default:
            password += ch;
            stdout.write('*');
            break;
        }
      };
      stdin.on('data', onData);
    }
  });
}

function generatePassword(length = 20) {
  const chars = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%^&*()_+-=';
  const bytes = crypto.randomBytes(length);
  let res = '';
  for (let i = 0; i < length; i++) {
    res += chars[bytes[i] % chars.length];
  }
  return res;
}

async function main() {
  const args = process.argv.slice(2);
  const command = args[0] || 'help';

  console.log('\n🔮  ARCANUM CLI - Cofre Seguro de Senhas');
  console.log('--------------------------------------------------');

  if (command === 'help' || command === '--help' || command === '-h') {
    console.log(`
Uso:
  node cli.js init             Inicializa o cofre definindo a Senha Mestra
  node cli.js list             Lista todas as senhas cadastradas
  node cli.js get <nome>       Exibe os detalhes de uma senha específica
  node cli.js add              Cadastra uma nova senha de forma interativa
  node cli.js gen [tamanho]    Gera uma senha forte aleatória
  node cli.js backup           Gera um backup imediato do cofre
  node cli.js status           Verifica o estado do banco e número de senhas
    `);
    process.exit(0);
  }

  if (command === 'gen' || command === 'generate') {
    const len = parseInt(args[1] || '20', 10);
    const pwd = generatePassword(len);
    console.log(`🔑 Senha gerada (${len} caracteres):`);
    console.log(`\n  \x1b[32m${pwd}\x1b[0m\n`);
    process.exit(0);
  }

  if (command === 'status') {
    const init = db.isInitialized();
    console.log(`Estado do Cofre: ${init ? '\x1b[32mConfigurado\x1b[0m' : '\x1b[33mNão inicializado\x1b[0m'}`);
    if (init) {
      console.log(`Total de senhas guardadas: ${db.getEntriesCount()}`);
      console.log(`Backups automáticos salvos: ${db.listBackups().length}`);
    } else {
      console.log('Execute "node cli.js init" ou acesse a interface web para começar.');
    }
    process.exit(0);
  }

  if (command === 'init') {
    if (db.isInitialized()) {
      console.log('⚠️  O cofre já está configurado.');
      process.exit(1);
    }
    const p1 = await ask('Crie sua Senha Mestra: ', true);
    if (p1.length < 6) {
      console.log('❌ A senha deve ter no mínimo 6 caracteres.');
      process.exit(1);
    }
    const p2 = await ask('Confirme a Senha Mestra: ', true);
    if (p1 !== p2) {
      console.log('❌ As senhas não conferem.');
      process.exit(1);
    }

    db.setupVault(p1);
    console.log('\n✅ Cofre Arcanum configurado com sucesso com criptografia AES-256-GCM!');
    process.exit(0);
  }

  // Comandos que necessitam de senha mestra
  if (!db.isInitialized()) {
    console.log('❌ O cofre ainda não foi configurado. Execute: node cli.js init');
    process.exit(1);
  }

  const masterPassword = await ask('Digite a Senha Mestra: ', true);
  let key;
  try {
    key = db.verifyAndDeriveKey(masterPassword);
  } catch (err) {
    console.log('\n❌ Senha mestra incorreta.');
    process.exit(1);
  }

  console.log('\x1b[32m✔ Cofre desbloqueado com sucesso.\x1b[0m\n');

  if (command === 'list') {
    const list = db.getAllEntries(key);
    if (list.length === 0) {
      console.log('Nenhuma credencial cadastrada ainda.');
      process.exit(0);
    }
    console.log(`Total de registros: ${list.length}\n`);
    console.log('ID  | Título               | Categoria        | Usuário');
    console.log('----+----------------------+------------------+--------------------------');
    list.forEach(e => {
      const id = String(e.id).padEnd(3);
      const title = (e.title || '').slice(0, 20).padEnd(20);
      const cat = (e.category || '').slice(0, 16).padEnd(16);
      const user = (e.username || '').slice(0, 24);
      console.log(`${id} | ${title} | ${cat} | ${user}`);
    });
    console.log('\nPara ver a senha de um item, execute: node cli.js get <nome_ou_id>');
  } else if (command === 'get') {
    const query = args[1] ? args[1].toLowerCase() : '';
    if (!query) {
      console.log('Especifique o nome ou ID do serviço: node cli.js get <termo>');
      process.exit(1);
    }
    const list = db.getAllEntries(key);
    const matches = list.filter(e => String(e.id) === query || e.title.toLowerCase().includes(query));

    if (matches.length === 0) {
      console.log(`Nenhuma senha encontrada para "${query}".`);
    } else {
      matches.forEach(item => {
        console.log(`\n📌 [${item.title}] (Categoria: ${item.category})`);
        console.log(`   Usuário: ${item.username || '(não informado)'}`);
        console.log(`   Senha:   \x1b[32m${item.password}\x1b[0m`);
        if (item.url) console.log(`   URL:     ${item.url}`);
        if (item.notes) console.log(`   Notas:   ${item.notes}`);
      });
    }
  } else if (command === 'add') {
    const title = await ask('Serviço/Título (ex: Netflix): ');
    if (!title) {
      console.log('❌ O título é obrigatório.');
      process.exit(1);
    }
    const category = (await ask('Categoria (padrão: Geral): ')) || 'Geral';
    const username = await ask('Usuário/E-mail: ');
    let password = await ask('Senha (ou deixe vazio para gerar automaticamente): ');
    if (!password) {
      password = generatePassword(20);
      console.log(`-> Senha gerada automaticamente: ${password}`);
    }
    const url = await ask('URL/Link (opcional): ');
    const notes = await ask('Notas secretas (opcional): ');

    const entry = db.createEntry({ title, category, username, password, url, notes }, key);
    console.log(`\n✅ Senha de "${entry.title}" cadastrada com sucesso! (ID #${entry.id})`);
  } else if (command === 'backup') {
    db.createRollingBackup();
    const backups = db.listBackups();
    console.log(`✅ Backup gerado com sucesso! Arquivo mais recente: ${backups[0].filename}`);
  }
}

main().catch(err => {
  console.error('\nErro inesperado:', err.message);
  process.exit(1);
});
