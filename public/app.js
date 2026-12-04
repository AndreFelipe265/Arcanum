/**
 * app.js - Lógica Frontend do Arcanum
 * 
 * - Sem bibliotecas externas (Vanilla JS)
 * - Comunicação estrita com API local (127.0.0.1)
 * - Gerador de senhas criptograficamente seguro via Web Crypto API
 * - Sessão protegida em memória/sessionStorage (expira ao fechar navegador)
 */

(() => {
  // Estado Global da Aplicação
  const state = {
    token: sessionStorage.getItem('vault_token') || null,
    entries: [],
    currentCategory: 'all',
    searchQuery: '',
    sortBy: 'recent',
    autoLockTimer: null,
    remainingSeconds: 0,
    activeGeneratedTarget: null
  };

  // Elementos do DOM
  const views = {
    setup: document.getElementById('setup-view'),
    unlock: document.getElementById('unlock-view'),
    main: document.getElementById('main-view')
  };

  const modals = {
    entry: document.getElementById('entry-modal'),
    generator: document.getElementById('generator-modal'),
    backup: document.getElementById('backup-modal'),
    changePwd: document.getElementById('change-pwd-modal')
  };

  // ----------------------------------------------------
  // COMUNICAÇÃO COM API LOCAL
  // ----------------------------------------------------
  async function api(endpoint, options = {}) {
    options.headers = options.headers || {};
    if (state.token) {
      options.headers['Authorization'] = `Bearer ${state.token}`;
    }
    if (options.body && typeof options.body === 'object' && !(options.body instanceof FormData)) {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(options.body);
    }

    try {
      const res = await fetch(endpoint, options);
      if (res.status === 401) {
        // Sessão expirada ou cofre bloqueado
        lockVaultLocal();
        const data = await res.json().catch(() => ({}));
        showToast(data.error || 'Cofre bloqueado por segurança.', 'error');
        throw new Error(data.error || 'Não autorizado');
      }

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || `Erro HTTP ${res.status}`);
      }

      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        return await res.json();
      }
      return res;
    } catch (err) {
      throw err;
    }
  }

  // ----------------------------------------------------
  // GESTÃO DE TELAS E SESSÃO
  // ----------------------------------------------------
  function showView(viewName) {
    Object.values(views).forEach(v => v.classList.add('hidden'));
    if (views[viewName]) {
      views[viewName].classList.remove('hidden');
    }
  }

  async function checkInitialStatus() {
    try {
      const status = await api('/api/status');
      if (!status.initialized) {
        showView('setup');
        return;
      }

      document.getElementById('locked-entry-count').textContent = status.entriesCount || 0;

      if (state.token && status.isUnlocked) {
        showView('main');
        startAutoLockCountdown(Math.floor((status.remainingMs || 900000) / 1000));
        loadEntries();
      } else {
        showView('unlock');
        document.getElementById('unlock-password').value = '';
        setTimeout(() => document.getElementById('unlock-password').focus(), 100);
      }
    } catch (err) {
      console.error('Erro ao verificar status:', err);
      showView('unlock');
    }
  }

  function setSessionToken(token, autoLockMinutes = 15) {
    state.token = token;
    sessionStorage.setItem('vault_token', token);
    startAutoLockCountdown(autoLockMinutes * 60);
    showView('main');
    loadEntries();
  }

  function lockVaultLocal() {
    state.token = null;
    sessionStorage.removeItem('vault_token');
    state.entries = [];
    clearInterval(state.autoLockTimer);
    showView('unlock');
    document.getElementById('unlock-password').value = '';
    setTimeout(() => document.getElementById('unlock-password').focus(), 100);
  }

  async function lockVault() {
    try {
      await api('/api/lock', { method: 'POST' });
    } catch (e) {}
    lockVaultLocal();
    showToast('Cofre bloqueado com sucesso.', 'info');
  }

  // ----------------------------------------------------
  // TEMPORIZADOR DE BLOQUEIO AUTOMÁTICO
  // ----------------------------------------------------
  function startAutoLockCountdown(seconds) {
    clearInterval(state.autoLockTimer);
    state.remainingSeconds = seconds > 0 ? seconds : 900;

    function updateDisplay() {
      const m = Math.floor(state.remainingSeconds / 60);
      const s = state.remainingSeconds % 60;
      const display = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      const elem = document.getElementById('timer-countdown');
      if (elem) elem.textContent = display;

      if (state.remainingSeconds <= 0) {
        clearInterval(state.autoLockTimer);
        lockVault();
      } else {
        state.remainingSeconds--;
      }
    }

    updateDisplay();
    state.autoLockTimer = setInterval(updateDisplay, 1000);
  }

  // Reseta contador a cada interação do usuário (com debounce)
  let activityTimeout = null;
  window.addEventListener('mousemove', resetActivityTimer);
  window.addEventListener('keydown', resetActivityTimer);
  window.addEventListener('click', resetActivityTimer);

  function resetActivityTimer() {
    if (!state.token) return;
    if (activityTimeout) return;
    activityTimeout = setTimeout(async () => {
      activityTimeout = null;
      try {
        const res = await api('/api/status');
        if (res.remainingMs) {
          state.remainingSeconds = Math.floor(res.remainingMs / 1000);
        }
      } catch (e) {}
    }, 15000); // Checa no máximo a cada 15 segundos
  }

  // ----------------------------------------------------
  // CARREGAMENTO E RENDERIZAÇÃO DE SENHAS
  // ----------------------------------------------------
  async function loadEntries() {
    try {
      const data = await api('/api/entries');
      state.entries = data.entries || [];
      updateCategoryCounts();
      renderEntries();
    } catch (err) {
      console.error('Falha ao carregar senhas:', err);
    }
  }

  function updateCategoryCounts() {
    const counts = {
      all: state.entries.length,
      favorites: state.entries.filter(e => e.favorite).length,
      web: 0,
      bancos: 0,
      emails: 0,
      trabalho: 0,
      jogos: 0,
      geral: 0
    };

    state.entries.forEach(e => {
      const cat = (e.category || '').toLowerCase();
      if (cat.includes('web') || cat.includes('rede')) counts.web++;
      else if (cat.includes('banc') || cat.includes('finan')) counts.bancos++;
      else if (cat.includes('mail')) counts.emails++;
      else if (cat.includes('trab')) counts.trabalho++;
      else if (cat.includes('jogo')) counts.jogos++;
      else counts.geral++;
    });

    document.getElementById('count-all').textContent = counts.all;
    document.getElementById('count-favorites').textContent = counts.favorites;
    document.getElementById('count-web').textContent = counts.web;
    document.getElementById('count-bancos').textContent = counts.bancos;
    document.getElementById('count-emails').textContent = counts.emails;
    document.getElementById('count-trabalho').textContent = counts.trabalho;
    document.getElementById('count-jogos').textContent = counts.jogos;
    document.getElementById('count-geral').textContent = counts.geral;
  }

  function getFilteredAndSortedEntries() {
    let list = [...state.entries];

    // Filtro por Categoria
    if (state.currentCategory === 'favorites') {
      list = list.filter(e => e.favorite);
    } else if (state.currentCategory !== 'all') {
      const filterCat = state.currentCategory.toLowerCase();
      list = list.filter(e => (e.category || '').toLowerCase().includes(filterCat.split(' ')[0]));
    }

    // Filtro por Busca
    if (state.searchQuery.trim()) {
      const q = state.searchQuery.toLowerCase().trim();
      list = list.filter(e => {
        return (e.title || '').toLowerCase().includes(q) ||
               (e.username || '').toLowerCase().includes(q) ||
               (e.url || '').toLowerCase().includes(q) ||
               (e.notes || '').toLowerCase().includes(q) ||
               (e.category || '').toLowerCase().includes(q);
      });
    }

    // Ordenação
    if (state.sortBy === 'title-asc') {
      list.sort((a, b) => a.title.localeCompare(b.title));
    } else if (state.sortBy === 'title-desc') {
      list.sort((a, b) => b.title.localeCompare(a.title));
    } else if (state.sortBy === 'category') {
      list.sort((a, b) => (a.category || '').localeCompare(b.category || ''));
    } else {
      // Recent (id desc ou updated_at)
      list.sort((a, b) => (b.id || 0) - (a.id || 0));
    }

    return list;
  }

  function renderEntries() {
    const list = getFilteredAndSortedEntries();
    const grid = document.getElementById('entries-grid');
    const emptyState = document.getElementById('empty-state');
    const visibleCount = document.getElementById('visible-count');

    visibleCount.textContent = list.length;
    grid.innerHTML = '';

    if (list.length === 0) {
      emptyState.classList.remove('hidden');
      return;
    }
    emptyState.classList.add('hidden');

    list.forEach(entry => {
      const card = createEntryCard(entry);
      grid.appendChild(card);
    });
  }

  function createEntryCard(entry) {
    const card = document.createElement('div');
    card.className = 'entry-card';
    card.dataset.id = entry.id;

    // Inicial do título para o avatar
    const initial = (entry.title || '?').charAt(0).toUpperCase();

    // Formata a URL (remove protocolo para exibição curta)
    let displayUrl = '';
    if (entry.url) {
      try {
        const u = new URL(entry.url.startsWith('http') ? entry.url : `https://${entry.url}`);
        displayUrl = u.hostname;
      } catch (e) {
        displayUrl = entry.url;
      }
    }

    card.innerHTML = `
      <div class="entry-card-header">
        <div class="card-title-group">
          <div class="entry-avatar">${escapeHtml(initial)}</div>
          <div class="card-title-text">
            <h4>${escapeHtml(entry.title)}</h4>
            <span class="card-category-tag">${escapeHtml(entry.category || 'Geral')}</span>
          </div>
        </div>
        <div class="card-actions-top">
          <button class="btn-icon btn-star ${entry.favorite ? 'favorited' : ''}" data-id="${entry.id}" title="${entry.favorite ? 'Remover dos favoritos' : 'Favoritar'}">
            ${entry.favorite ? '★' : '☆'}
          </button>
        </div>
      </div>

      <!-- Campo Usuário -->
      ${entry.username ? `
        <div class="field-row">
          <div class="field-info">
            <span class="field-label">Usuário</span>
            <span class="field-value">${escapeHtml(entry.username)}</span>
          </div>
          <button class="field-btn btn-copy-user" data-text="${escapeHtml(entry.username)}" title="Copiar Usuário">
            📋 Copiar
          </button>
        </div>
      ` : ''}

      <!-- Campo Senha -->
      <div class="field-row">
        <div class="field-info">
          <span class="field-label">Senha</span>
          <span class="field-value password-masked" data-password="${escapeHtml(entry.password)}">••••••••••••</span>
        </div>
        <div class="field-buttons">
          <button class="field-btn btn-toggle-pass" title="Ver senha">👁️</button>
          <button class="field-btn btn-copy-pass" data-password="${escapeHtml(entry.password)}" title="Copiar Senha">
            📋 Copiar
          </button>
        </div>
      </div>

      ${entry.notes ? `
        <div class="field-row" style="font-size: 0.8rem; color: var(--text-muted);">
          <div class="field-info">
            <span class="field-label">Notas</span>
            <span style="white-space: pre-wrap; word-break: break-word;">${escapeHtml(entry.notes)}</span>
          </div>
        </div>
      ` : ''}

      <div class="entry-card-footer">
        <div>
          ${entry.url ? `
            <a href="${escapeHtml(entry.url.startsWith('http') ? entry.url : 'https://' + entry.url)}" target="_blank" rel="noopener noreferrer" class="card-link" title="Abrir link do site">
              🔗 ${escapeHtml(displayUrl)}
            </a>
          ` : `<span>ID #${entry.id}</span>`}
        </div>

        <div class="card-buttons-bottom">
          <button class="field-btn btn-edit-entry" data-id="${entry.id}" title="Editar">✏️ Editar</button>
          <button class="field-btn btn-delete-entry" data-id="${entry.id}" data-title="${escapeHtml(entry.title)}" title="Excluir">🗑️</button>
        </div>
      </div>
    `;

    return card;
  }

  // ----------------------------------------------------
  // EVENTOS DE CLIQUES NOS CARDS
  // ----------------------------------------------------
  document.getElementById('entries-grid').addEventListener('click', async (e) => {
    // 1. Copiar Senha
    const copyPassBtn = e.target.closest('.btn-copy-pass');
    if (copyPassBtn) {
      const pass = copyPassBtn.getAttribute('data-password');
      copyToClipboard(pass);
      const originalText = copyPassBtn.innerHTML;
      copyPassBtn.innerHTML = '✓ Copiado!';
      copyPassBtn.classList.add('copied');
      setTimeout(() => {
        copyPassBtn.innerHTML = originalText;
        copyPassBtn.classList.remove('copied');
      }, 2000);
      return;
    }

    // 2. Copiar Usuário
    const copyUserBtn = e.target.closest('.btn-copy-user');
    if (copyUserBtn) {
      const user = copyUserBtn.getAttribute('data-text');
      copyToClipboard(user);
      const originalText = copyUserBtn.innerHTML;
      copyUserBtn.innerHTML = '✓ Copiado!';
      copyUserBtn.classList.add('copied');
      setTimeout(() => {
        copyUserBtn.innerHTML = originalText;
        copyUserBtn.classList.remove('copied');
      }, 2000);
      return;
    }

    // 3. Revelar/Ocultar Senha
    const togglePassBtn = e.target.closest('.btn-toggle-pass');
    if (togglePassBtn) {
      const card = togglePassBtn.closest('.entry-card');
      const passValElem = card.querySelector('.password-masked');
      const realPass = passValElem.getAttribute('data-password');
      if (passValElem.textContent === '••••••••••••') {
        passValElem.textContent = realPass;
        togglePassBtn.textContent = '🙈';
      } else {
        passValElem.textContent = '••••••••••••';
        togglePassBtn.textContent = '👁️';
      }
      return;
    }

    // 4. Favoritar / Desfavoritar
    const starBtn = e.target.closest('.btn-star');
    if (starBtn) {
      const id = parseInt(starBtn.dataset.id, 10);
      const entry = state.entries.find(item => item.id === id);
      if (entry) {
        entry.favorite = !entry.favorite;
        try {
          await api(`/api/entries/${id}`, {
            method: 'PUT',
            body: entry
          });
          updateCategoryCounts();
          renderEntries();
        } catch (err) {
          showToast('Erro ao atualizar favorito.', 'error');
        }
      }
      return;
    }

    // 5. Editar Entrada
    const editBtn = e.target.closest('.btn-edit-entry');
    if (editBtn) {
      const id = parseInt(editBtn.dataset.id, 10);
      const entry = state.entries.find(item => item.id === id);
      if (entry) {
        openEntryModal(entry);
      }
      return;
    }

    // 6. Excluir Entrada
    const deleteBtn = e.target.closest('.btn-delete-entry');
    if (deleteBtn) {
      const id = parseInt(deleteBtn.dataset.id, 10);
      const title = deleteBtn.dataset.title;
      if (confirm(`Tem certeza que deseja excluir a senha de "${title}"?`)) {
        try {
          await api(`/api/entries/${id}`, { method: 'DELETE' });
          state.entries = state.entries.filter(item => item.id !== id);
          updateCategoryCounts();
          renderEntries();
          showToast(`"${title}" excluído com sucesso.`, 'info');
        } catch (err) {
          showToast('Erro ao excluir: ' + err.message, 'error');
        }
      }
      return;
    }
  });

  // ----------------------------------------------------
  // FILTROS, BUSCA E NAVEGAÇÃO
  // ----------------------------------------------------
  document.getElementById('category-list').addEventListener('click', (e) => {
    const li = e.target.closest('li');
    if (!li) return;

    document.querySelectorAll('#category-list li').forEach(el => el.classList.remove('active'));
    li.classList.add('active');

    state.currentCategory = li.dataset.category;
    const catName = li.querySelector('.cat-name').textContent;
    document.getElementById('current-category-title').innerHTML = `${catName} (<span id="visible-count">0</span>)`;
    renderEntries();
  });

  const searchInput = document.getElementById('search-input');
  const clearSearchBtn = document.getElementById('clear-search-btn');

  searchInput.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    if (state.searchQuery) {
      clearSearchBtn.classList.remove('hidden');
    } else {
      clearSearchBtn.classList.add('hidden');
    }
    renderEntries();
  });

  clearSearchBtn.addEventListener('click', () => {
    searchInput.value = '';
    state.searchQuery = '';
    clearSearchBtn.classList.add('hidden');
    searchInput.focus();
    renderEntries();
  });

  document.getElementById('sort-select').addEventListener('change', (e) => {
    state.sortBy = e.target.value;
    renderEntries();
  });

  // Atalho de teclado para busca (Ctrl+K ou /)
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey && e.key === 'k') || (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA')) {
      e.preventDefault();
      searchInput.focus();
      searchInput.select();
    }
    if (e.key === 'Escape') {
      closeAllModals();
    }
  });

  // ----------------------------------------------------
  // MODAIS (ABRIR / FECHAR)
  // ----------------------------------------------------
  function openModal(modalId) {
    if (modals[modalId]) {
      modals[modalId].classList.remove('hidden');
    }
  }

  function closeModal(modalId) {
    if (modals[modalId]) {
      modals[modalId].classList.add('hidden');
    }
  }

  function closeAllModals() {
    Object.values(modals).forEach(m => m.classList.add('hidden'));
  }

  document.querySelectorAll('.close-modal').forEach(btn => {
    btn.addEventListener('click', () => {
      const modalId = btn.getAttribute('data-modal');
      const key = modalId.replace('-modal', '');
      closeModal(key);
    });
  });

  // Fecha clicando no fundo escuro
  Object.values(modals).forEach(modal => {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        modal.classList.add('hidden');
      }
    });
  });

  // ----------------------------------------------------
  // MODAL DE ENTRADA (CRIAR / EDITAR)
  // ----------------------------------------------------
  function openEntryModal(entry = null) {
    const form = document.getElementById('entry-form');
    form.reset();
    document.getElementById('entry-strength-bar').style.width = '0%';
    document.getElementById('entry-strength-label').textContent = '';

    if (entry) {
      document.getElementById('entry-modal-title').textContent = 'Editar Senha';
      document.getElementById('entry-id').value = entry.id;
      document.getElementById('entry-title').value = entry.title || '';
      document.getElementById('entry-category').value = entry.category || 'Geral';
      document.getElementById('entry-username').value = entry.username || '';
      document.getElementById('entry-password').value = entry.password || '';
      document.getElementById('entry-url').value = entry.url || '';
      document.getElementById('entry-notes').value = entry.notes || '';
      document.getElementById('entry-favorite').checked = !!entry.favorite;
      evalStrength(entry.password || '', 'entry-strength-bar', 'entry-strength-label');
    } else {
      document.getElementById('entry-modal-title').textContent = 'Adicionar Nova Senha';
      document.getElementById('entry-id').value = '';
      document.getElementById('entry-category').value = state.currentCategory !== 'all' && state.currentCategory !== 'favorites' ? state.currentCategory : 'Geral';
    }

    openModal('entry');
    setTimeout(() => document.getElementById('entry-title').focus(), 50);
  }

  document.getElementById('btn-new-entry').addEventListener('click', () => openEntryModal());
  document.getElementById('btn-empty-add').addEventListener('click', () => openEntryModal());

  document.getElementById('entry-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('entry-id').value;
    const payload = {
      title: document.getElementById('entry-title').value,
      category: document.getElementById('entry-category').value,
      username: document.getElementById('entry-username').value,
      password: document.getElementById('entry-password').value,
      url: document.getElementById('entry-url').value,
      notes: document.getElementById('entry-notes').value,
      favorite: document.getElementById('entry-favorite').checked
    };

    try {
      if (id) {
        await api(`/api/entries/${id}`, { method: 'PUT', body: payload });
        showToast('Senha atualizada com sucesso!', 'success');
      } else {
        await api('/api/entries', { method: 'POST', body: payload });
        showToast('Senha guardada com segurança!', 'success');
      }
      closeModal('entry');
      loadEntries();
    } catch (err) {
      showToast('Erro ao salvar: ' + err.message, 'error');
    }
  });

  // ----------------------------------------------------
  // GERADOR DE SENHAS CRIPTOGRAFICAMENTE SEGURO
  // ----------------------------------------------------
  function generatePassword(options = {}) {
    const {
      length = 20,
      upper = true,
      lower = true,
      numbers = true,
      symbols = true,
      avoidAmbiguous = true
    } = options;

    let upperChars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    let lowerChars = 'abcdefghijklmnopqrstuvwxyz';
    let numberChars = '0123456789';
    let symbolChars = '!@#$%^&*()_+-=[]{}|;:,.<>?';

    if (avoidAmbiguous) {
      upperChars = upperChars.replace(/[IO]/g, '');
      lowerChars = lowerChars.replace(/[lo]/g, '');
      numberChars = numberChars.replace(/[01]/g, '');
      symbolChars = symbolChars.replace(/[|]/g, '');
    }

    let charPool = '';
    const guaranteed = [];

    if (upper && upperChars) {
      charPool += upperChars;
      guaranteed.push(getRandomChar(upperChars));
    }
    if (lower && lowerChars) {
      charPool += lowerChars;
      guaranteed.push(getRandomChar(lowerChars));
    }
    if (numbers && numberChars) {
      charPool += numberChars;
      guaranteed.push(getRandomChar(numberChars));
    }
    if (symbols && symbolChars) {
      charPool += symbolChars;
      guaranteed.push(getRandomChar(symbolChars));
    }

    if (!charPool) charPool = lowerChars || 'abcdefghjkmnpqrstuvwxyz';

    const result = [...guaranteed];
    const needed = length - guaranteed.length;
    for (let i = 0; i < needed; i++) {
      result.push(getRandomChar(charPool));
    }

    // Embaralha criptograficamente com Fisher-Yates
    for (let i = result.length - 1; i > 0; i--) {
      const j = getCryptoRandomInt(i + 1);
      [result[i], result[j]] = [result[j], result[i]];
    }

    return result.join('');
  }

  function getCryptoRandomInt(max) {
    const array = new Uint32Array(1);
    window.crypto.getRandomValues(array);
    return array[0] % max;
  }

  function getRandomChar(str) {
    return str.charAt(getCryptoRandomInt(str.length));
  }

  function refreshGeneratedPassword() {
    const length = parseInt(document.getElementById('gen-length').value, 10);
    const upper = document.getElementById('gen-upper').checked;
    const lower = document.getElementById('gen-lower').checked;
    const numbers = document.getElementById('gen-numbers').checked;
    const symbols = document.getElementById('gen-symbols').checked;
    const avoidAmbiguous = document.getElementById('gen-avoid-ambiguous').checked;

    const pwd = generatePassword({ length, upper, lower, numbers, symbols, avoidAmbiguous });
    document.getElementById('gen-output').value = pwd;
  }

  document.getElementById('gen-length').addEventListener('input', (e) => {
    document.getElementById('gen-length-val').textContent = e.target.value;
    refreshGeneratedPassword();
  });

  ['gen-upper', 'gen-lower', 'gen-numbers', 'gen-symbols', 'gen-avoid-ambiguous'].forEach(id => {
    document.getElementById(id).addEventListener('change', refreshGeneratedPassword);
  });

  document.getElementById('gen-refresh-btn').addEventListener('click', refreshGeneratedPassword);

  document.getElementById('gen-copy-btn').addEventListener('click', () => {
    const pass = document.getElementById('gen-output').value;
    copyToClipboard(pass);
    showToast('Senha forte copiada!', 'success');
  });

  document.getElementById('btn-generator-modal').addEventListener('click', () => {
    state.activeGeneratedTarget = null;
    refreshGeneratedPassword();
    openModal('generator');
  });

  document.getElementById('btn-quick-generate').addEventListener('click', () => {
    const pass = generatePassword({ length: 20 });
    document.getElementById('entry-password').value = pass;
    evalStrength(pass, 'entry-strength-bar', 'entry-strength-label');
    showToast('Senha forte gerada e aplicada!', 'info');
  });

  document.getElementById('btn-use-generated').addEventListener('click', () => {
    const pass = document.getElementById('gen-output').value;
    if (modals.entry && !modals.entry.classList.contains('hidden')) {
      document.getElementById('entry-password').value = pass;
      evalStrength(pass, 'entry-strength-bar', 'entry-strength-label');
    } else {
      copyToClipboard(pass);
      showToast('Senha copiada para a área de transferência!', 'success');
    }
    closeModal('generator');
  });

  // ----------------------------------------------------
  // MEDIDOR DE FORÇA DE SENHA
  // ----------------------------------------------------
  function evalStrength(pwd, barId, labelId) {
    const bar = document.getElementById(barId);
    const label = document.getElementById(labelId);
    if (!pwd) {
      bar.style.width = '0%';
      label.textContent = '';
      return;
    }

    let score = 0;
    if (pwd.length >= 8) score += 20;
    if (pwd.length >= 14) score += 20;
    if (pwd.length >= 18) score += 15;
    if (/[A-Z]/.test(pwd)) score += 15;
    if (/[0-9]/.test(pwd)) score += 15;
    if (/[^A-Za-z0-9]/.test(pwd)) score += 15;

    score = Math.min(score, 100);

    bar.style.width = `${score}%`;
    if (score < 40) {
      bar.style.backgroundColor = '#ef4444';
      label.textContent = 'Senha Fraca ⚠️';
      label.style.color = '#ef4444';
    } else if (score < 70) {
      bar.style.backgroundColor = '#f59e0b';
      label.textContent = 'Senha Média 🟡';
      label.style.color = '#f59e0b';
    } else if (score < 90) {
      bar.style.backgroundColor = '#10b981';
      label.textContent = 'Senha Forte 🟢';
      label.style.color = '#10b981';
    } else {
      bar.style.backgroundColor = '#9333ea';
      label.textContent = 'Senha Blindada 🔮';
      label.style.color = '#c084fc';
    }
  }

  document.getElementById('setup-password').addEventListener('input', (e) => {
    evalStrength(e.target.value, 'setup-strength-bar', 'setup-strength-label');
  });
  document.getElementById('entry-password').addEventListener('input', (e) => {
    evalStrength(e.target.value, 'entry-strength-bar', 'entry-strength-label');
  });

  // Botões de mostrar/ocultar senha com data-target
  document.querySelectorAll('.toggle-password').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-target');
      const input = document.getElementById(targetId);
      if (input.type === 'password') {
        input.type = 'text';
        btn.textContent = '🙈';
      } else {
        input.type = 'password';
        btn.textContent = '👁️';
      }
    });
  });

  // ----------------------------------------------------
  // PRIMEIRO ACESSO (SETUP) E DESBLOQUEIO (UNLOCK)
  // ----------------------------------------------------
  document.getElementById('setup-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pwd = document.getElementById('setup-password').value;
    const confirm = document.getElementById('setup-confirm').value;

    if (pwd !== confirm) {
      alert('As senhas não coincidem. Digite a mesma senha nos dois campos.');
      return;
    }
    if (pwd.length < 6) {
      alert('A senha mestra deve ter no mínimo 6 caracteres.');
      return;
    }

    try {
      const res = await api('/api/setup', {
        method: 'POST',
        body: { masterPassword: pwd }
      });
      showToast('Cofre criado com sucesso!', 'success');
      setSessionToken(res.token);
    } catch (err) {
      alert('Erro ao configurar cofre: ' + err.message);
    }
  });

  document.getElementById('unlock-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pwdInput = document.getElementById('unlock-password');
    const errorElem = document.getElementById('unlock-error');
    errorElem.classList.add('hidden');

    try {
      const res = await api('/api/unlock', {
        method: 'POST',
        body: { masterPassword: pwdInput.value }
      });
      setSessionToken(res.token);
      showToast('Cofre desbloqueado!', 'success');
    } catch (err) {
      errorElem.textContent = err.message || 'Senha mestra incorreta.';
      errorElem.classList.remove('hidden');
      pwdInput.focus();
      pwdInput.select();
    }
  });

  document.getElementById('btn-lock').addEventListener('click', lockVault);

  // ----------------------------------------------------
  // BACKUPS, RESTAURAÇÃO E SEGURANÇA
  // ----------------------------------------------------
  document.getElementById('btn-backup-modal').addEventListener('click', async () => {
    openModal('backup');
    loadBackupHistory();
  });

  async function loadBackupHistory() {
    const tbody = document.getElementById('backups-table-body');
    tbody.innerHTML = '<tr><td colspan="4" class="text-center">Carregando backups...</td></tr>';

    try {
      const data = await api('/api/backups');
      const backups = data.backups || [];
      if (backups.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" class="text-center">Nenhum backup gerado ainda.</td></tr>';
        return;
      }

      tbody.innerHTML = '';
      backups.forEach(b => {
        const tr = document.createElement('tr');
        const dateStr = new Date(b.createdAt).toLocaleString('pt-BR');
        const sizeKb = (b.sizeBytes / 1024).toFixed(1);

        tr.innerHTML = `
          <td><code>${escapeHtml(b.filename)}</code></td>
          <td>${dateStr}</td>
          <td>${sizeKb} KB</td>
          <td>
            <button class="btn btn-outline btn-restore-backup" data-filename="${escapeHtml(b.filename)}" style="padding: 0.2rem 0.5rem; font-size: 0.75rem;">
              Restaurar
            </button>
          </td>
        `;
        tbody.appendChild(tr);
      });
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="4" class="text-center" style="color: #ef4444;">Erro: ${escapeHtml(err.message)}</td></tr>`;
    }
  }

  // Restaurar Backup da Lista
  document.getElementById('backups-table-body').addEventListener('click', async (e) => {
    const btn = e.target.closest('.btn-restore-backup');
    if (!btn) return;
    const filename = btn.dataset.filename;

    if (confirm(`ATENÇÃO: Restaurar o backup "${filename}" substituirá todos os dados atuais pelo conteúdo salvo naquela data.\n\nDeseja continuar?`)) {
      try {
        const res = await api('/api/backup/restore', {
          method: 'POST',
          body: { filename }
        });
        alert(res.message);
        lockVaultLocal();
      } catch (err) {
        showToast('Erro ao restaurar: ' + err.message, 'error');
      }
    }
  });

  // Download do Banco Criptografado
  document.getElementById('btn-download-vault').addEventListener('click', async () => {
    try {
      const res = await api('/api/backup/download-vault');
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `arcanum_backup_${new Date().toISOString().slice(0, 10)}.vault`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      showToast('Cópia do cofre Arcanum baixada!', 'success');
    } catch (err) {
      showToast('Erro no download: ' + err.message, 'error');
    }
  });

  // Exportar JSON Descriptografado
  document.getElementById('btn-export-json').addEventListener('click', async () => {
    if (confirm('Atenção: O arquivo JSON conterá suas senhas descriptografadas em formato legível. Mantenha-o em local seguro.\n\nDeseja exportar agora?')) {
      try {
        const res = await api('/api/backup/export-json');
        const blob = await res.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `arcanum_senhas_${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(url);
        showToast('Exportação concluída!', 'success');
      } catch (err) {
        showToast('Erro na exportação: ' + err.message, 'error');
      }
    }
  });

  // Importar JSON
  const importFileInput = document.getElementById('import-json-file');
  document.getElementById('btn-trigger-import').addEventListener('click', () => {
    importFileInput.click();
  });

  importFileInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await api('/api/backup/import-json', {
        method: 'POST',
        body: parsed
      });
      alert(res.message);
      closeModal('backup');
      loadEntries();
    } catch (err) {
      alert('Erro ao importar JSON: ' + err.message);
    } finally {
      importFileInput.value = '';
    }
  });

  // Alterar Tempo de Auto-bloqueio
  document.getElementById('setting-autolock').addEventListener('change', async (e) => {
    const minutes = parseInt(e.target.value, 10);
    try {
      await api('/api/settings', {
        method: 'POST',
        body: { autoLockMinutes: minutes }
      });
      startAutoLockCountdown(minutes > 0 ? minutes * 60 : 0);
      showToast('Configuração salva com sucesso!', 'success');
    } catch (err) {
      showToast('Erro ao salvar configuração: ' + err.message, 'error');
    }
  });

  // Modal Alterar Senha Mestra
  document.getElementById('btn-open-change-pwd').addEventListener('click', () => {
    document.getElementById('change-pwd-form').reset();
    openModal('changePwd');
  });

  document.getElementById('change-pwd-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const curr = document.getElementById('curr-pwd').value;
    const newPwd = document.getElementById('new-pwd').value;
    const confirm = document.getElementById('new-pwd-confirm').value;

    if (newPwd !== confirm) {
      alert('A nova senha e a confirmação não coincidem.');
      return;
    }
    if (newPwd.length < 6) {
      alert('A nova senha deve ter no mínimo 6 caracteres.');
      return;
    }

    try {
      await api('/api/change-password', {
        method: 'POST',
        body: { currentPassword: curr, newPassword: newPwd }
      });
      alert('Senha mestra alterada com sucesso! Todas as credenciais foram re-criptografadas com a nova chave.');
      closeModal('changePwd');
    } catch (err) {
      alert('Erro ao alterar senha: ' + err.message);
    }
  });

  // ----------------------------------------------------
  // UTILITÁRIOS (CLIPBOARD, TOAST, ESCAPE)
  // ----------------------------------------------------
  function copyToClipboard(text) {
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
    } else {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.top = '-9999px';
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    try {
      document.execCommand('copy');
    } catch (err) {}
    document.body.removeChild(textArea);
  }

  function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    const icon = type === 'success' ? '✓' : (type === 'error' ? '⚠️' : 'ℹ️');
    toast.innerHTML = `<span>${icon}</span> <span>${escapeHtml(message)}</span>`;
    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(10px)';
      toast.style.transition = 'all 0.3s ease';
      setTimeout(() => toast.remove(), 300);
    }, 3200);
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  // Início da Aplicação
  checkInitialStatus();
})();
