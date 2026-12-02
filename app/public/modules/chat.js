/** Main Chat Interface — multi-chat history, SSE streaming, pipeline trace, place cards */
import { store } from './store.js';
import { el, icon, toast } from './ui.js';
import { errText } from '../api.js';
import { renderMd } from '../md.js';

const messagesEl = document.getElementById('chatMessages');
const welcomeEl = document.getElementById('welcomeState');
const chatTitleEl = document.getElementById('chatTitle');
const chatListEl = document.getElementById('chatList');
const composer = document.getElementById('composer');
const textarea = document.getElementById('composer-textarea');
const sendBtn = document.getElementById('sendBtn');
const pipelineStrip = document.getElementById('pipelineStrip');
const pipelineLabel = document.getElementById('pipelineLabel');
const pipelineDetails = document.getElementById('pipelineDetails');
const pipelineSteps = pipelineStrip.querySelectorAll('.pipeline-step');

let initialized = false;
let activeChatId = null;
let abortController = null;
let isStreaming = false;
let lastTrace = [];

const STAGE_ORDER = ['understand', 'search', 'rerank', 'generate'];
const STAGE_LABELS = {
  understand: 'Understanding your question…',
  search: 'Searching Malaysia places…',
  rerank: 'Ranking best matches…',
  generate: 'Writing recommendations…',
};

function scrollToBottom() {
  const main = document.getElementById('chatMain');
  if (main) main.scrollTop = main.scrollHeight;
}

function showWelcome(show) {
  welcomeEl.hidden = !show;
  messagesEl.hidden = show;
}

export function initChat() {
  if (!initialized) {
    initialized = true;
    composer.addEventListener('submit', handleSubmit);
    textarea.addEventListener('input', () => {
      autoResize();
      updateSendButton();
    });
    textarea.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (textarea.value.trim() && !isStreaming) {
          composer.dispatchEvent(new Event('submit'));
        }
      }
    });
    pipelineStrip.addEventListener('click', togglePipelineDetails);
    document.querySelectorAll('[data-suggestion]').forEach(btn => {
      btn.addEventListener('click', () => {
        textarea.value = btn.dataset.suggestion;
        autoResize();
        updateSendButton();
        composer.dispatchEvent(new Event('submit'));
      });
    });
  }

  const chats = store.chats;
  if (chats.length > 0 && !activeChatId) {
    loadChat(chats[chats.length - 1].id);
  } else if (!activeChatId) {
    startNewChat();
  }
  renderChatList();
  updateSendButton();
}

export function startNewChat() {
  if (isStreaming) abortController?.abort();
  activeChatId = null;
  lastTrace = [];
  messagesEl.innerHTML = '';
  pipelineStrip.hidden = true;
  pipelineDetails.hidden = true;
  if (chatTitleEl) chatTitleEl.textContent = 'New chat';
  showWelcome(true);
  renderChatList();
}

export function loadChat(id) {
  if (isStreaming) abortController?.abort();
  const chat = store.chats.find(c => c.id === id);
  if (!chat) return startNewChat();

  activeChatId = chat.id;
  lastTrace = [];
  messagesEl.innerHTML = '';
  pipelineStrip.hidden = true;
  pipelineDetails.hidden = true;
  if (chatTitleEl) chatTitleEl.textContent = chat.title || 'Chat';

  chat.messages.forEach(m => {
    appendMessage(m.role, m.content, m.cards || []);
    if (Array.isArray(m.trace) && m.trace.length) lastTrace = m.trace;
  });
  showWelcome(chat.messages.length === 0);
  renderChatList();
  scrollToBottom();
}

export function renderChatList() {
  if (!chatListEl) return;
  const chats = store.chats;
  chatListEl.innerHTML = '';
  if (!chats.length) {
    chatListEl.appendChild(el('li', { class: 'chat-list__empty' }, 'No chats yet. Ask a question to begin.'));
    return;
  }
  [...chats].reverse().forEach(chat => {
    const li = el('li', { class: `chat-item${chat.id === activeChatId ? ' active' : ''}` },
      el('button', {
        type: 'button',
        class: 'chat-item__open',
        onclick: () => {
          loadChat(chat.id);
          document.dispatchEvent(new CustomEvent('sidebar:close'));
        },
      }, chat.title || 'Untitled chat'),
      el('button', {
        type: 'button',
        class: 'chat-item__del',
        'aria-label': `Delete ${chat.title || 'chat'}`,
        onclick: e => {
          e.stopPropagation();
          deleteChat(chat.id);
        },
      }, icon('close', 14))
    );
    chatListEl.appendChild(li);
  });
}

function deleteChat(id) {
  const next = store.chats.filter(c => c.id !== id);
  store.chats = next;
  if (activeChatId === id) {
    if (next.length) loadChat(next[next.length - 1].id);
    else startNewChat();
  } else {
    renderChatList();
  }
}

function autoResize() {
  textarea.style.height = 'auto';
  textarea.style.height = Math.min(textarea.scrollHeight, 150) + 'px';
}

function updateSendButton() {
  sendBtn.disabled = !textarea.value.trim() && !isStreaming;
  sendBtn.setAttribute('aria-label', isStreaming ? 'Stop generation' : 'Send message');
}

async function handleSubmit(e) {
  e.preventDefault();
  if (isStreaming) {
    abortController?.abort();
    return;
  }

  const text = textarea.value.trim();
  if (!text) return;

  appendMessage('user', text);
  textarea.value = '';
  autoResize();
  showWelcome(false);
  if (chatTitleEl && (!activeChatId || chatTitleEl.textContent === 'New chat')) {
    chatTitleEl.textContent = text.slice(0, 48);
  }

  isStreaming = true;
  updateSendButton();
  pipelineStrip.hidden = false;
  pipelineDetails.hidden = true;
  pipelineStrip.setAttribute('aria-expanded', 'false');
  resetPipelineUI();
  setPipelineStage('understand');

  abortController = new AbortController();

  try {
    const prefs = store.preferences;
    const prof = store.profile;
    const body = {
      message: text,
      history: getRecentHistory(),
      profile: {
        halal: prefs.dietary?.includes('halal') || false,
        vegetarian: prefs.dietary?.includes('vegetarian') || false,
        allergens: prefs.allergens || [],
        lang: prefs.language || 'en',
      },
      trip_id: store.activeTrip?.id || null,
    };
    if (prof.coords?.lat && prof.coords?.lng) {
      body.location = { lat: prof.coords.lat, lng: prof.coords.lng };
    }

    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-requested-with': 'cuti2u',
      },
      body: JSON.stringify(body),
      signal: abortController.signal,
      credentials: 'same-origin',
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(errText(data.code, data.detail, response.status));
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let currentEvent = 'message';
    const state = { currentMessage: '', botMsgEl: null, cards: [], trace: [] };

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const rawLine of lines) {
        const line = rawLine.replace(/\r$/, '');
        if (!line) { currentEvent = 'message'; continue; }
        if (line.startsWith('event:')) { currentEvent = line.slice(6).trim(); continue; }
        if (!line.startsWith('data:')) continue;
        const payload = JSON.parse(line.slice(5).trim() || '{}');
        handleSSEEvent(payload.type || currentEvent, payload, state);
      }
    }

    lastTrace = state.trace;
    if (state.currentMessage) {
      saveChat(text, state.currentMessage, state.cards, state.trace);
    }
  } catch (err) {
    if (err.name !== 'AbortError') {
      console.error('Chat error:', err);
      appendError(err.message || 'Something went wrong. Please try again.');
      toast('Could not reach planner');
    }
  } finally {
    isStreaming = false;
    updateSendButton();
    pipelineStrip.hidden = lastTrace.length === 0;
    if (lastTrace.length) pipelineLabel.textContent = 'How this answer was made';
  }
}

function normalizeCards(cards) {
  if (Array.isArray(cards)) return cards;
  if (Array.isArray(cards?.items)) return cards.items;
  if (Array.isArray(cards?.days)) return cards.days.flatMap(d => d.stops || []);
  return [];
}

function handleSSEEvent(type, event, state) {
  const stage = event.step || event.stage;
  switch (type) {
    case 'trace':
      state.trace.push(event);
      updatePipelineStage(stage, event.status);
      if (event.status === 'done') {
        const idx = STAGE_ORDER.indexOf(stage);
        if (idx >= 0 && idx < STAGE_ORDER.length - 1) setPipelineStage(STAGE_ORDER[idx + 1]);
      }
      if (stage === 'search' && event.cards) {
        state.cards = normalizeCards(event.cards);
        renderCards(state.cards);
      }
      break;
    case 'meta':
      if (event.cards) {
        state.cards = normalizeCards(event.cards);
        renderCards(state.cards);
      }
      break;
    case 'delta':
      if (!state.botMsgEl) state.botMsgEl = appendMessage('bot', '');
      state.currentMessage += event.text || '';
      updateLastBotMessage(state.currentMessage);
      scrollToBottom();
      break;
    case 'notice':
      if (event.detail || event.text) appendNotice(event.detail || event.text);
      break;
    case 'error':
      appendError(event.detail || 'An error occurred');
      break;
    case 'done':
      finalizeMessage();
      break;
  }
}

function updatePipelineStage(stage, status = 'running') {
  const stepEl = pipelineStrip.querySelector(`[data-stage="${stage}"]`);
  if (!stepEl) return;
  stepEl.classList.remove('active', 'done', 'failed');
  if (status === 'start' || status === 'running') stepEl.classList.add('active');
  else if (status === 'done' || status === 'skipped') stepEl.classList.add('done');
  else stepEl.classList.add('failed');
  pipelineLabel.textContent = STAGE_LABELS[stage] || 'Processing…';
}

function setPipelineStage(stage) {
  STAGE_ORDER.forEach(s => {
    const stepEl = pipelineStrip.querySelector(`[data-stage="${s}"]`);
    if (!stepEl) return;
    stepEl.classList.remove('active', 'done');
    if (STAGE_ORDER.indexOf(s) < STAGE_ORDER.indexOf(stage)) stepEl.classList.add('done');
    else if (s === stage) stepEl.classList.add('active');
  });
  pipelineLabel.textContent = STAGE_LABELS[stage] || 'Processing…';
}

function resetPipelineUI() {
  pipelineSteps.forEach(s => s.classList.remove('active', 'done', 'failed'));
  pipelineDetails.innerHTML = '';
  pipelineDetails.hidden = true;
}

function togglePipelineDetails() {
  const expanded = pipelineStrip.getAttribute('aria-expanded') === 'true';
  pipelineStrip.setAttribute('aria-expanded', String(!expanded));
  pipelineDetails.hidden = expanded;
  if (!expanded) renderPipelineDetails();
}

function renderPipelineDetails() {
  pipelineDetails.innerHTML = '';
  if (!lastTrace.length) {
    pipelineDetails.appendChild(el('p', { class: 'pipeline-empty' }, 'Step timings appear after your first answer.'));
    return;
  }
  lastTrace.forEach(t => {
    const label = `${t.step || t.stage || 'step'} (${t.status || 'done'})`;
    const meta = t.ms ? `${t.ms} ms` : (t.note || '');
    pipelineDetails.appendChild(
      el('div', { class: 'pipeline-trace-row' },
        el('strong', {}, label),
        el('span', {}, meta)
      )
    );
  });
}

function appendMessage(role, content, cards = []) {
  const textEl = el('div', { class: 'message__text' });
  if (role === 'bot') {
    textEl.innerHTML = renderMd(content);
  } else {
    textEl.textContent = content;
  }
  const msg = el('div', { class: `message ${role}` },
    el('div', { class: 'message__avatar', 'aria-hidden': 'true' }, icon(role === 'bot' ? 'chat' : 'user', 18)),
    el('div', { class: 'message__bubble' },
      textEl,
      el('div', { class: 'message__meta' })
    )
  );
  messagesEl.appendChild(msg);
  if (cards.length) renderCards(cards);
  scrollToBottom();
  return msg;
}

function updateLastBotMessage(content) {
  const bots = messagesEl.querySelectorAll('.message.bot .message__text');
  const lastBot = bots[bots.length - 1];
  if (lastBot) lastBot.innerHTML = renderMd(content);
}

function finalizeMessage() {
  const bots = messagesEl.querySelectorAll('.message.bot');
  const lastBot = bots[bots.length - 1];
  if (lastBot) {
    const meta = lastBot.querySelector('.message__meta');
    if (meta && !meta.childElementCount) {
      meta.appendChild(el('span', {}, new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })));
    }
  }
}

function renderCards(cards) {
  if (!cards.length) return;
  const results = el('div', { class: 'results', role: 'list' });
  cards.forEach(card => results.appendChild(createResultCard(card)));
  messagesEl.appendChild(results);
  scrollToBottom();
}

function createResultCard(card) {
  const tags = [];
  const hs = card.halal_status;
  if (card.halal === true || hs === 'halal_certified' || hs === 'muslim_owned') {
    tags.push({ cls: 'tag tag-halal', text: hs === 'muslim_owned' ? 'Muslim-owned' : 'Halal' });
  } else if (hs === 'pork_free') {
    tags.push({ cls: 'tag tag-halal-unverified', text: 'Pork-free (unverified)' });
  } else if (card.halal === 'unverified' || hs === 'unverified') {
    tags.push({ cls: 'tag tag-halal-unverified', text: 'Halal unverified' });
  } else if (card.halal === false || hs === 'non_halal') {
    tags.push({ cls: 'tag tag-non-halal', text: 'Non-halal' });
  }

  const allergens = card.allergens_present || card.allergens || [];
  allergens.forEach(a => tags.push({ cls: 'tag tag-allergen', text: a }));

  const mapQuery = encodeURIComponent([card.name, card.city, card.region || card.state, 'Malaysia'].filter(Boolean).join(' '));
  const mapUrl = `https://www.google.com/maps/search/?api=1&query=${mapQuery}`;

  return el('article', { class: 'result-card', role: 'listitem' },
    el('div', { class: 'result-card__header' },
      el('div', { class: 'result-card__icon' }, icon(card.type === 'restaurant' ? 'food' : 'mapPin', 18)),
      el('div', { class: 'result-card__info' },
        el('h4', { class: 'result-card__name' }, card.name || 'Place'),
        el('div', { class: 'result-card__meta' },
          (card.region || card.state) && el('span', {}, icon('mapPin', 12), card.region || card.state),
          card.city && el('span', {}, card.city)
        ),
        tags.length ? el('div', { class: 'result-card__tags' }, ...tags.map(t => el('span', { class: t.cls }, t.text))) : null
      )
    ),
    el('div', { class: 'result-card__actions' },
      el('a', { class: 'btn btn-secondary btn-sm result-card__btn', href: mapUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Maps'),
      el('button', { type: 'button', class: 'btn btn-primary btn-sm result-card__btn', onclick: () => toast(`Saved "${card.name}"`) }, 'Save')
    )
  );
}

function appendNotice(text) {
  messagesEl.appendChild(el('div', { class: 'notice' }, text));
  scrollToBottom();
}

function appendError(text) {
  messagesEl.appendChild(el('div', { class: 'error-state' }, icon('error', 18), el('span', {}, text)));
  scrollToBottom();
}

function getRecentHistory() {
  const chat = store.chats.find(c => c.id === activeChatId);
  if (!chat) return [];
  return chat.messages.slice(-8).map(m => ({ role: m.role === 'bot' ? 'assistant' : 'user', content: m.content }));
}

function saveChat(userMsg, botMsg, cards, trace) {
  const chats = [...store.chats];
  let chat = chats.find(c => c.id === activeChatId);
  if (!chat) {
    activeChatId = Date.now().toString();
    chat = { id: activeChatId, title: userMsg.slice(0, 48), messages: [], createdAt: Date.now() };
    chats.push(chat);
  }
  chat.messages.push(
    { role: 'user', content: userMsg, timestamp: Date.now() },
    { role: 'bot', content: botMsg, cards, trace, timestamp: Date.now() }
  );
  chat.updatedAt = Date.now();
  store.chats = chats;
  renderChatList();
}
