// ====== IMPORTS ======
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import {
  getDatabase,
  ref,
  set,
  get,
  push,
  update,
  onValue,
  query,
  orderByChild,
  limitToLast,
  serverTimestamp,
  off
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";

// ====== CONFIG ======
const firebaseConfig = {
  apiKey: "AIzaSyB0rEVHb8P22FghJpre7z6AxPD-98JUe8g",
  authDomain: "connect-bdb34.firebaseapp.com",
  databaseURL: "https://connect-bdb34-default-rtdb.firebaseio.com",
  projectId: "connect-bdb34",
  storageBucket: "connect-bdb34.firebasestorage.app",
  messagingSenderId: "89352030027",
  appId: "1:89352030027:web:f96da387bfeffef9974ace"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

// ====== ESTADO ======
let currentUser = null;        // { uid, username, email }
let currentChatUid = null;      // uid do amigo aberto
let currentChatUser = null;     // dados do amigo
let conversationsUnsub = null;
let chatUnsub = null;

// ====== ELEMENTOS ======
const $ = id => document.getElementById(id);
const screens = {
  auth: $("auth-screen"),
  home: $("home-screen"),
  chat: $("chat-screen")
};

// ====== HELPERS ======
function showScreen(name) {
  Object.values(screens).forEach(s => s.classList.remove("active"));
  screens[name].classList.add("active");
}

// Username → email fake (Firebase Auth exige email)
function usernameToEmail(username) {
  return `${username.toLowerCase()}@zapzap.app`;
}

// Gera ID de conversa único (ordem alfabética dos UIDs)
function getChatId(uid1, uid2) {
  return [uid1, uid2].sort().join("_");
}

// ====== AUTH ======
$("login-btn").onclick = async () => {
  $("auth-error").textContent = "";
  const username = $("username").value.trim().toLowerCase();
  const password = $("password").value;

  if (username.length < 3) {
    $("auth-error").textContent = "Usuário muito curto (mín. 3)";
    return;
  }
  if (password.length < 6) {
    $("auth-error").textContent = "Senha muito curta (mín. 6)";
    return;
  }

  try {
    await signInWithEmailAndPassword(auth, usernameToEmail(username), password);
  } catch (e) {
    $("auth-error").textContent = traduzErro(e.code);
  }
};

$("register-btn").onclick = async () => {
  $("auth-error").textContent = "";
  const username = $("username").value.trim().toLowerCase();
  const password = $("password").value;

  if (!/^[a-z0-9_]{3,20}$/.test(username)) {
    $("auth-error").textContent = "Usuário: 3-20 letras/números/_";
    return;
  }
  if (password.length < 6) {
    $("auth-error").textContent = "Senha muito curta (mín. 6)";
    return;
  }

  // Verifica se username já existe
  try {
    const userSnap = await get(ref(db, `usernames/${username}`));
    if (userSnap.exists()) {
      $("auth-error").textContent = "Usuário já existe";
      return;
    }
  } catch (e) {
    console.error(e);
  }

  try {
    const cred = await createUserWithEmailAndPassword(auth, usernameToEmail(username), password);
    const uid = cred.user.uid;

    // Salva perfil do usuário
    await set(ref(db, `users/${uid}`), {
      username,
      uid,
      createdAt: serverTimestamp()
    });

    // Reserva o username
    await set(ref(db, `usernames/${username}`), uid);
  } catch (e) {
    $("auth-error").textContent = traduzErro(e.code);
  }
};

$("logout-btn").onclick = () => signOut(auth);

onAuthStateChanged(auth, async user => {
  if (user) {
    // Carrega dados do usuário
    try {
      const snap = await get(ref(db, `users/${user.uid}`));
      if (snap.exists()) {
        currentUser = snap.val();
        $("my-username").textContent = currentUser.username;
        $("my-avatar").textContent = currentUser.username[0].toUpperCase();
        showScreen("home");
        loadConversations();
        return;
      }
    } catch (e) {
      console.error(e);
    }
    // Usuário sem perfil (não deveria acontecer)
    signOut(auth);
  } else {
    currentUser = null;
    currentChatUid = null;
    currentChatUser = null;
    if (conversationsUnsub) { conversationsUnsub(); conversationsUnsub = null; }
    if (chatUnsub) { chatUnsub(); chatUnsub = null; }
    $("username").value = "";
    $("password").value = "";
    showScreen("auth");
  }
});

// ====== BUSCA DE USUÁRIOS ======
$("search-toggle").onclick = () => {
  const panel = $("search-panel");
  panel.classList.toggle("hidden");
  if (!panel.classList.contains("hidden")) {
    $("search-input").focus();
  } else {
    $("search-input").value = "";
    $("search-results").innerHTML = "";
  }
};

$("search-input").oninput = async e => {
  const term = e.target.value.trim().toLowerCase();
  const resultsEl = $("search-results");
  resultsEl.innerHTML = "";

  if (term.length < 2) return;

  try {
    // Busca todos os usuários (limite 50) e filtra no cliente
    const snap = await get(ref(db, "users"));
    if (!snap.exists()) return;

    const users = [];
    snap.forEach(child => {
      const u = child.val();
      if (u.uid !== currentUser.uid && u.username.toLowerCase().includes(term)) {
        users.push(u);
      }
    });

    if (users.length === 0) {
      resultsEl.innerHTML = `<div style="padding:10px;color:#8696a0;font-size:13px">Nenhum usuário encontrado</div>`;
      return;
    }

    // Verifica quais já estão nas conversas
    const convSnap = await get(ref(db, `userConversations/${currentUser.uid}`));
    const existing = convSnap.exists() ? Object.keys(convSnap.val()) : [];

    users.forEach(u => {
      const alreadyAdded = existing.includes(u.uid);
      const div = document.createElement("div");
      div.className = "search-result";
      div.innerHTML = `
        <div class="avatar small">${u.username[0].toUpperCase()}</div>
        <div class="search-result-info">
          <div class="search-result-name">@${u.username}</div>
        </div>
        <button class="search-result-action ${alreadyAdded ? "added" : ""}">
          ${alreadyAdded ? "Adicionado" : "Conversar"}
        </button>
      `;
      div.querySelector("button").onclick = () => {
        if (alreadyAdded) return;
        openChatWithUser(u);
      };
      resultsEl.appendChild(div);
    });
  } catch (e) {
    console.error(e);
    resultsEl.innerHTML = `<div style="padding:10px;color:#f15c6d;font-size:13px">Erro ao buscar</div>`;
  }
};

// ====== CONVERSAS ======
function loadConversations() {
  if (conversationsUnsub) conversationsUnsub();

  const convRef = ref(db, `userConversations/${currentUser.uid}`);
  conversationsUnsub = onValue(convRef, async snap => {
    const listEl = $("conversations");
    const emptyEl = $("no-conversations");
    listEl.innerHTML = "";

    if (!snap.exists()) {
      emptyEl.classList.remove("hidden");
      listEl.classList.add("hidden");
      return;
    }

    emptyEl.classList.add("hidden");
    listEl.classList.remove("hidden");

    const convIds = Object.keys(snap.val());
    const conversations = [];

    for (const chatId of convIds) {
      const otherUid = snap.val()[chatId].otherUid;
      try {
        const userSnap = await get(ref(db, `users/${otherUid}`));
        if (!userSnap.exists()) continue;
        const other = userSnap.val();

        // Pega última mensagem
        const lastMsgSnap = await get(
          query(ref(db, `chats/${chatId}/messages`), orderByChild("createdAt"), limitToLast(1))
        );
        let lastMsg = null;
        if (lastMsgSnap.exists()) {
          lastMsgSnap.forEach(c => { lastMsg = c.val(); });
        }

        conversations.push({
          chatId,
          otherUid,
          other,
          lastMsg,
          lastTime: lastMsg?.createdAt || 0
        });
      } catch (e) {
        console.error(e);
      }
    }

    // Ordena por última mensagem
    conversations.sort((a, b) => b.lastTime - a.lastTime);

    conversations.forEach(conv => {
      const div = document.createElement("div");
      div.className = "conversation";
      div.innerHTML = `
        <div class="avatar">${conv.other.username[0].toUpperCase()}</div>
        <div class="conversation-info">
          <div class="conversation-name">${escapeHtml(conv.other.username)}</div>
          <div class="conversation-preview">${conv.lastMsg ? escapeHtml(conv.lastMsg.text) : "Sem mensagens"}</div>
        </div>
      `;
      div.onclick = () => openChatWithUser(conv.other);
      listEl.appendChild(div);
    });
  });
}

// ====== ABRIR CHAT ======
async function openChatWithUser(other) {
  currentChatUser = other;
  currentChatUid = other.uid;

  $("chat-username").textContent = other.username;
  $("chat-avatar").textContent = other.username[0].toUpperCase();

  showScreen("chat");
  loadMessages();
  $("search-panel").classList.add("hidden");
  $("search-input").value = "";
  $("search-results").innerHTML = "";

  // Registra conversa pros dois lados (não sobrescreve)
  const chatId = getChatId(currentUser.uid, other.uid);
  await update(ref(db, `userConversations/${currentUser.uid}/${chatId}`), {
    otherUid: other.uid,
    chatId
  });
  await update(ref(db, `userConversations/${other.uid}/${chatId}`), {
    otherUid: currentUser.uid,
    chatId
  });
}

// ====== MENSAGENS ======
function loadMessages() {
  if (chatUnsub) chatUnsub();

  const chatId = getChatId(currentUser.uid, currentChatUid);
  const msgRef = ref(db, `chats/${chatId}/messages`);
  const msgQuery = query(msgRef, orderByChild("createdAt"), limitToLast(100));

  chatUnsub = onValue(msgQuery, snapshot => {
    const messagesEl = $("messages");
    messagesEl.innerHTML = "";

    if (!snapshot.exists()) return;

    const messages = [];
    snapshot.forEach(child => {
      messages.push({ id: child.key, ...child.val() });
    });
    messages.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));

    messages.forEach(msg => {
      const div = document.createElement("div");
      div.className = `message ${msg.fromUid === currentUser.uid ? "sent" : "received"}`;
      const time = msg.createdAt
        ? new Date(msg.createdAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
        : "";
      div.innerHTML = `
        ${escapeHtml(msg.text)}
        <span class="message-time">${time}</span>
      `;
      messagesEl.appendChild(div);
    });

    messagesEl.scrollTop = messagesEl.scrollHeight;
  });
}

$("message-form").onsubmit = async e => {
  e.preventDefault();
  const text = $("message-input").value.trim();
  if (!text || !currentChatUid) return;
  $("message-input").value = "";

  const chatId = getChatId(currentUser.uid, currentChatUid);
  try {
    await push(ref(db, `chats/${chatId}/messages`), {
      text,
      fromUid: currentUser.uid,
      toUid: currentChatUid,
      createdAt: serverTimestamp()
    });
  } catch (e) {
    console.error(e);
  }
};

// ====== VOLTAR ======
$("back-btn").onclick = () => {
  if (chatUnsub) { chatUnsub(); chatUnsub = null; }
  currentChatUid = null;
  currentChatUser = null;
  showScreen("home");
  loadConversations();
};

// ====== UTILS ======
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );
}

function traduzErro(code) {
  const erros = {
    "auth/invalid-email": "Usuário inválido",
    "auth/user-not-found": "Usuário não existe",
    "auth/wrong-password": "Senha incorreta",
    "auth/invalid-credential": "Usuário ou senha incorretos",
    "auth/email-already-in-use": "Usuário já existe",
    "auth/weak-password": "Senha muito fraca (mín. 6)",
    "auth/network-request-failed": "Sem conexão"
  };
  return erros[code] || "Erro: " + code;
}
