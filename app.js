// ====== IMPORTS ======
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import {
  getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  signInWithPopup, GoogleAuthProvider, signOut, onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import {
  getDatabase, ref, push, onValue, query, orderByChild, limitToLast, serverTimestamp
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

// ====== AUTH ======
$("login-btn").onclick = async () => {
  authError.textContent = "";
  try {
    await signInWithEmailAndPassword(auth, $("email").value, $("password").value);
  } catch (e) { authError.textContent = traduzErro(e.code); }
};

$("register-btn").onclick = async () => {
  authError.textContent = "";
  try {
    await createUserWithEmailAndPassword(auth, $("email").value, $("password").value);
  } catch (e) { authError.textContent = traduzErro(e.code); }
};

$("google-btn").onclick = async () => {
  authError.textContent = "";
  try {
    await signInWithPopup(auth, provider);
  } catch (e) { authError.textContent = traduzErro(e.code); }
};

$("logout-btn").onclick = () => signOut(auth);

onAuthStateChanged(auth, user => {
  if (user) {
    currentUser = user;
    authScreen.classList.add("hidden");
    appEl.classList.remove("hidden");
    $("user-name").textContent = user.email.split("@")[0];
    loadMessages();
  } else {
    currentUser = null;
    authScreen.classList.remove("hidden");
    appEl.classList.add("hidden");
    messagesEl.innerHTML = "";
    if (unsubscribe) unsubscribe();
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

// ====== MENSAGENS ======
function loadMessages() {
  if (unsubscribe) unsubscribe();

  const messagesRef = ref(db, `channels/${currentChannel}/messages`);
  const messagesQuery = query(
    messagesRef,
    orderByChild("createdAt"),
    limitToLast(100)
  );

  unsubscribe = onValue(messagesQuery, snapshot => {
    messagesEl.innerHTML = "";
    if (!snapshot.exists()) return;

    const messages = [];
    snapshot.forEach(child => {
      messages.push({ id: child.key, ...child.val() });
    });

    messages.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    messages.forEach(renderMessage);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }, error => {
    console.error("Erro ao carregar mensagens:", error);
  });
}

messageForm.onsubmit = async e => {
  e.preventDefault();
  const text = messageInput.value.trim();
  if (!text || !currentUser) return;
  messageInput.value = "";

  try {
    await push(ref(db, `channels/${currentChannel}/messages`), {
      text,
      author: currentUser.email.split("@")[0],
      authorId: currentUser.uid,
      createdAt: serverTimestamp()
    });
  } catch (e) {
    console.error("Erro ao enviar:", e);
  }
};

function renderMessage(msg) {
  const div = document.createElement("div");
  div.className = "message";

  let time = "agora";
  if (msg.createdAt) {
    time = new Date(msg.createdAt).toLocaleTimeString("pt-BR", {
      hour: "2-digit", minute: "2-digit"
    });
  }

  div.innerHTML = `
    <div class="avatar">${msg.author[0].toUpperCase()}</div>
    <div class="message-body">
      <div class="message-header">
        <span class="message-author">${escapeHtml(msg.author)}</span>
        <span class="message-time">${time}</span>
      </div>
      <div class="message-text">${escapeHtml(msg.text)}</div>
    </div>
  `;
  messagesEl.appendChild(div);
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, c =>
    ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[c]);
}

function traduzErro(code) {
  const erros = {
    "auth/invalid-email": "Email inválido",
    "auth/user-not-found": "Usuário não encontrado",
    "auth/wrong-password": "Senha incorreta",
    "auth/invalid-credential": "Email ou senha incorretos",
    "auth/email-already-in-use": "Email já cadastrado",
    "auth/weak-password": "Senha muito fraca (mín. 6 caracteres)",
    "auth/popup-closed-by-user": "Login cancelado"
  };
  return erros[code] || "Erro ao autenticar: " + code;
}
