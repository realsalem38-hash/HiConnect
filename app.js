// ====== IMPORTS ======
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  GoogleAuthProvider,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import {
  getDatabase,
  ref,
  push,
  onValue,
  query,
  orderByChild,
  limitToLast,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";

// ====== CONFIGURAÇÃO FIREBASE ======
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
const provider = new GoogleAuthProvider();

// ====== ESTADO ======
let currentUser = null;
let currentChannel = "geral";
let unsubscribe = null;

// ====== ELEMENTOS ======
const $ = id => document.getElementById(id);
const authScreen = $("auth-screen");
const appEl = $("app");
const messagesEl = $("messages");
const messageForm = $("message-form");
const messageInput = $("message-input");
const channelTitle = $("channel-title");
const authError = $("auth-error");

// Detecta mobile para usar redirect no login Google
const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

// ====== AUTENTICAÇÃO ======
$("login-btn").onclick = async () => {
  authError.textContent = "";
  const email = $("email").value.trim();
  const password = $("password").value;

  if (!email || !password) {
    authError.textContent = "Preencha email e senha";
    return;
  }

  try {
    await signInWithEmailAndPassword(auth, email, password);
  } catch (e) {
    authError.textContent = traduzErro(e.code);
  }
};

$("register-btn").onclick = async () => {
  authError.textContent = "";
  const email = $("email").value.trim();
  const password = $("password").value;

  if (!email || !password) {
    authError.textContent = "Preencha email e senha";
    return;
  }

  try {
    await createUserWithEmailAndPassword(auth, email, password);
  } catch (e) {
    authError.textContent = traduzErro(e.code);
  }
};

$("google-btn").onclick = async () => {
  authError.textContent = "";
  try {
    if (isMobile) {
      await signInWithRedirect(auth, provider);
    } else {
      await signInWithPopup(auth, provider);
    }
  } catch (e) {
    authError.textContent = traduzErro(e.code);
  }
};

// Captura resultado do redirect (mobile)
getRedirectResult(auth).catch(e => {
  authError.textContent = traduzErro(e.code);
});

$("logout-btn").onclick = () => signOut(auth);

onAuthStateChanged(auth, user => {
  if (user) {
    currentUser = user;
    authScreen.classList.add("hidden");
    appEl.classList.remove("hidden");
    $("user-name").textContent = user.email ? user.email.split("@")[0] : "Usuário";
    loadMessages();
  } else {
    currentUser = null;
    authScreen.classList.remove("hidden");
    appEl.classList.add("hidden");
    messagesEl.innerHTML = "";
    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
  }
});

// ====== CANAIS ======
document.querySelectorAll(".channel").forEach(ch => {
  ch.onclick = () => {
    document.querySelectorAll(".channel").forEach(c => c.classList.remove("active"));
    ch.classList.add("active");
    currentChannel = ch.dataset.channel;
    channelTitle.textContent = `# ${currentChannel}`;
    messageInput.placeholder = `Mensagem em #${currentChannel}`;
    loadMessages();
  };
});

// ====== MENSAGENS (REALTIME DATABASE) ======
function loadMessages() {
  if (unsubscribe) {
    unsubscribe();
    unsubscribe = null;
  }

  const messagesRef = ref(db, `channels/${currentChannel}/messages`);
  const messagesQuery = query(
    messagesRef,
    orderByChild("createdAt"),
    limitToLast(100)
  );

  unsubscribe = onValue(
    messagesQuery,
    snapshot => {
      messagesEl.innerHTML = "";
      if (!snapshot.exists()) return;

      const messages = [];
      snapshot.forEach(child => {
        messages.push({ id: child.key, ...child.val() });
      });

      messages.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
      messages.forEach(renderMessage);
      messagesEl.scrollTop = messagesEl.scrollHeight;
    },
    error => {
      console.error("Erro ao carregar mensagens:", error);
    }
  );
}

messageForm.onsubmit = async e => {
  e.preventDefault();
  const text = messageInput.value.trim();
  if (!text || !currentUser) return;

  messageInput.value = "";

  try {
    await push(ref(db, `channels/${currentChannel}/messages`), {
      text,
      author: currentUser.email ? currentUser.email.split("@")[0] : "Anônimo",
      authorId: currentUser.uid,
      createdAt: serverTimestamp()
    });
  } catch (e) {
    console.error("Erro ao enviar:", e);
  }
};

// ====== RENDER ======
function renderMessage(msg) {
  const div = document.createElement("div");
  div.className = "message";

  let time = "agora";
  if (msg.createdAt) {
    time = new Date(msg.createdAt).toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit"
    });
  }

  const author = msg.author || "Anônimo";
  const text = msg.text || "";

  div.innerHTML = `
    <div class="avatar">${author[0].toUpperCase()}</div>
    <div class="message-body">
      <div class="message-header">
        <span class="message-author">${escapeHtml(author)}</span>
        <span class="message-time">${time}</span>
      </div>
      <div class="message-text">${escapeHtml(text)}</div>
    </div>
  `;
  messagesEl.appendChild(div);
}

// ====== UTILS ======
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );
}

function traduzErro(code) {
  const erros = {
    "auth/invalid-email": "Email inválido",
    "auth/user-not-found": "Usuário não encontrado",
    "auth/wrong-password": "Senha incorreta",
    "auth/invalid-credential": "Email ou senha incorretos",
    "auth/email-already-in-use": "Email já cadastrado",
    "auth/weak-password": "Senha muito fraca (mín. 6 caracteres)",
    "auth/popup-closed-by-user": "Login cancelado",
    "auth/unauthorized-domain": "Domínio não autorizado no Firebase",
    "auth/operation-not-allowed": "Método de login desativado no Firebase",
    "auth/network-request-failed": "Erro de conexão. Verifique sua internet"
  };
  return erros[code] || "Erro ao autenticar: " + code;
}
