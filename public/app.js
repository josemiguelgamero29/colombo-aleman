(() => {
  const chatArea = document.getElementById('chatArea');
  const messages = document.getElementById('messages');
  const quickReplies = document.getElementById('quickReplies');
  const form = document.getElementById('chatForm');
  const input = document.getElementById('chatInput');
  const resetButton = document.getElementById('resetButton');

  let locations = [];

  const normalize = (text) => text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ñ ]/g, ' ')
    .replace(/\b(a|al|el|de|del|la|las|los|un|una|para|quiero|necesito|donde|donde esta|como llego)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const levenshtein = (a, b) => {
    const row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let prev = row[0];
      row[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const temp = row[j];
        row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = temp;
      }
    }
    return row[b.length];
  };

  const escapeHtml = (value) => value.replace(/[&<>'"]/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#39;', '"':'&quot;' }[char]));

  function scrollBottom() {
    requestAnimationFrame(() => { chatArea.scrollTop = chatArea.scrollHeight; });
  }

  function nowLabel() {
    return new Intl.DateTimeFormat('es-CO', { hour: '2-digit', minute: '2-digit' }).format(new Date());
  }

  function addUserMessage(text) {
    const row = document.createElement('div');
    row.className = 'message-row user';
    row.innerHTML = `<div class="message"><div class="bubble">${escapeHtml(text)}<span class="message-time">${nowLabel()}</span></div></div>`;
    messages.appendChild(row);
    quickReplies.classList.add('hidden');
    scrollBottom();
  }

  function addBotMessage(html, options = {}) {
    const row = document.createElement('div');
    row.className = 'message-row bot';
    row.innerHTML = `<div class="message"><div class="bubble">${html}<span class="message-time">${nowLabel()}</span></div></div>`;
    if (options.card) row.querySelector('.bubble').appendChild(options.card);
    messages.appendChild(row);
    scrollBottom();
  }

  function showTyping(onComplete) {
    const row = document.createElement('div');
    row.className = 'message-row bot typing-row';
    row.innerHTML = '<div class="message"><div class="bubble typing-bubble"><span></span><span></span><span></span></div></div>';
    messages.appendChild(row);
    scrollBottom();
    window.setTimeout(() => {
      row.remove();
      onComplete();
    }, 400);
  }

  function createDestinationCard(location) {
    const card = document.createElement('div');
    card.className = 'destination-card';

    let mediaHtml;
    if (location.videoAvailable) {
      mediaHtml = `<video controls playsinline preload="metadata" poster="" aria-label="Recorrido a ${escapeHtml(location.name)}"><source src="${location.videoUrl}" type="video/mp4">Tu navegador no puede reproducir este video.</video>`;
    } else {
      mediaHtml = `<div class="video-unavailable"><div><i data-lucide="video-off"></i><strong>Video del recorrido en actualización</strong><span>Pronto podrás ver la ruta hacia este lugar.</span></div></div>`;
    }

    card.innerHTML = `
      <header>
        <div class="card-icon"><i data-lucide="${escapeHtml(location.icon)}"></i></div>
        <div><h3>${escapeHtml(location.name)}</h3><p>${escapeHtml(location.description)}</p></div>
      </header>
      <div class="video-wrap">${mediaHtml}</div>
      <button class="other-places" type="button">Ver otros lugares</button>`;

    card.querySelector('.other-places').addEventListener('click', showQuickReplies);
    return card;
  }

  function showQuickReplies() {
    if (!locations.length) return;
    quickReplies.innerHTML = locations.map(location => `
      <button class="quick-chip" type="button" data-location="${location.id}">
        <span class="quick-chip-icon"><i data-lucide="${escapeHtml(location.icon)}"></i></span>
        <span>${escapeHtml(location.name)}</span>
      </button>`).join('');
    quickReplies.classList.remove('hidden');
    quickReplies.querySelectorAll('.quick-chip').forEach(button => {
      button.addEventListener('click', () => {
        const location = locations.find(item => item.id === button.dataset.location);
        if (location) sendLocation(location);
      });
    });
    if (window.lucide) window.lucide.createIcons();
    scrollBottom();
  }

  function sendLocation(location) {
    addUserMessage(location.name);
    showTyping(() => {
      const card = createDestinationCard(location);
      addBotMessage(location.videoAvailable
        ? `Perfecto. Aquí tienes la ruta desde la entrada principal hasta <strong>${escapeHtml(location.name)}</strong>.`
        : `Tengo el destino <strong>${escapeHtml(location.name)}</strong>, aunque el recorrido todavía no está disponible.`,
      { card });
      if (window.lucide) window.lucide.createIcons();
    });
  }

  function findLocation(query) {
    const normalizedQuery = normalize(query);
    if (!normalizedQuery) return null;
    const queryTokens = normalizedQuery.split(' ').filter(token => token.length > 2);
    let best = null;
    let bestScore = 0;

    locations.forEach(location => {
      let score = 0;
      const candidates = [location.name, location.id, ...(location.keywords || [])];

      candidates.forEach(candidate => {
        const normalizedCandidate = normalize(candidate);
        if (!normalizedCandidate) return;
        if (normalizedQuery === normalizedCandidate) score = Math.max(score, 140);
        if (normalizedCandidate.length >= 4 && normalizedQuery.includes(normalizedCandidate)) score = Math.max(score, 130);
        if (normalizedCandidate.includes(normalizedQuery) && normalizedQuery.length >= 4) score = Math.max(score, 125);

        normalizedCandidate.split(' ').forEach(word => {
          if (word.length < 4) return;
          if (queryTokens.includes(word)) score = Math.max(score, 100);
          queryTokens.forEach(queryWord => {
            if (queryWord.length < 4) return;
            const distance = levenshtein(queryWord, word);
            const tolerance = queryWord.length >= 8 ? 2 : 1;
            if (distance <= tolerance) score = Math.max(score, 88 - distance * 10);
          });
        });

        location.keywords.forEach(keyword => {
          const normalizedKeyword = normalize(keyword);
          if (normalizedKeyword.length >= 5 && normalizedQuery.includes(normalizedKeyword)) score = Math.max(score, 115);
        });
      });

      if (score > bestScore) {
        bestScore = score;
        best = location;
      }
    });

    return bestScore >= 88 ? best : null;
  }

  function handleText(text) {
    addUserMessage(text);
    showTyping(() => {
      const location = findLocation(text);
      if (location) {
        const card = createDestinationCard(location);
        addBotMessage(`Entendido. Te llevo a <strong>${escapeHtml(location.name)}</strong>.`, { card });
        if (window.lucide) window.lucide.createIcons();
      } else {
        addBotMessage('No estoy seguro de haber entendido el lugar. ¿Podrías escribirlo de otra forma? También puedes elegir una opción rápida aquí abajo.');
        showQuickReplies();
      }
    });
  }

  function resetConversation() {
    messages.innerHTML = '';
    quickReplies.classList.remove('hidden');
    addBotMessage('¡Hola! Bienvenido al SENA Colombo Alemán 👋 Estoy aquí para guiarte desde la entrada principal. ¿A dónde te diriges hoy?');
    showQuickReplies();
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    handleText(text);
  });

  resetButton.addEventListener('click', resetConversation);

  const creditsButton = document.getElementById('creditsButton');
  const creditsModal = document.getElementById('creditsModal');
  const creditsClose = document.getElementById('creditsClose');
  let previousModalFocus = null;

  function openCredits() {
    previousModalFocus = document.activeElement;
    creditsModal.classList.add('open');
    creditsModal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    creditsClose.focus();
  }

  function closeCredits() {
    creditsModal.classList.remove('open');
    creditsModal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    if (previousModalFocus) previousModalFocus.focus();
  }

  creditsButton.addEventListener('click', openCredits);
  creditsClose.addEventListener('click', closeCredits);
  creditsModal.addEventListener('click', event => {
    if (event.target === creditsModal) closeCredits();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && creditsModal.classList.contains('open')) closeCredits();
  });

  async function init() {
    try {
      const response = await fetch('/api/locations');
      const data = await response.json();
      if (!data.success) throw new Error(data.error);
      locations = data.locations;
      resetConversation();
      if (window.lucide) window.lucide.createIcons();
    } catch (error) {
      messages.innerHTML = '';
      addBotMessage('No pude cargar los destinos en este momento. Recarga la página e inténtalo nuevamente.');
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }
})();
