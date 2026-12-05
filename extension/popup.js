import { pageTask, selectionTask } from "./save.mjs";

const ext = globalThis.browser ?? globalThis.chrome;

const setup = document.querySelector("#setup");
const actions = document.querySelector("#actions");
const status = document.querySelector("#status");
const originInput = document.querySelector("#origin");
const emailInput = document.querySelector("#email");
const passwordInput = document.querySelector("#password");
const who = document.querySelector("#who");

function note(message, failed = false) {
  status.textContent = message;
  status.classList.toggle("is-error", failed);
}

function originOf(value) {
  const url = new URL(value.trim());
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Адрес должен начинаться с http:// или https://");
  }
  return url.origin;
}

async function allow(origin) {
  const granted = await ext.permissions.request({ origins: [`${origin}/*`] });
  if (!granted) throw new Error("Нет доступа к этому адресу");
}

async function call(origin, path, method, sessionId, body) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (sessionId) headers["X-Extension-Session"] = sessionId;
  const response = await fetch(`${origin}${path}`, {
    method,
    headers,
    credentials: "omit",
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  const payload = text ? JSON.parse(text) : null;
  if (!response.ok) {
    const message = payload && typeof payload.message === "string" ? payload.message : "Не удалось выполнить запрос";
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  return payload;
}

async function pageFacts() {
  const [tab] = await ext.tabs.query({ active: true, currentWindow: true });
  if (!tab || tab.id === undefined) throw new Error("Нет открытой страницы");
  let injected;
  try {
    injected = await ext.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => ({
        title: document.title,
        url: location.href,
        selection: String(getSelection() || ""),
      }),
    });
  } catch {
    throw new Error("Эту страницу сохранить нельзя");
  }
  const facts = injected?.[0]?.result;
  if (!facts || !facts.url) throw new Error("Эту страницу сохранить нельзя");
  return facts;
}

function showAccount(email) {
  setup.hidden = true;
  actions.hidden = false;
  who.textContent = email;
  note("");
}

function showLogin() {
  setup.hidden = false;
  actions.hidden = true;
  who.textContent = "";
}

async function openTask(origin, id) {
  await ext.tabs.create({ url: `${origin}/?open=task&id=${encodeURIComponent(id)}` });
}

setup.addEventListener("submit", (event) => {
  event.preventDefault();
  void (async () => {
    note("Входим");
    try {
      const origin = originOf(originInput.value);
      await allow(origin);
      const signed = await call(origin, "/api/v1/auth/extension/login", "POST", "", {
        email: emailInput.value.trim(),
        password: passwordInput.value,
      });
      await ext.storage.local.set({
        origin,
        email: emailInput.value.trim(),
        sessionId: signed.session_id,
      });
      passwordInput.value = "";
      showAccount(emailInput.value.trim());
    } catch (caught) {
      note(caught instanceof Error ? caught.message : "Не удалось войти", true);
    }
  })();
});

document.querySelector("#page").addEventListener("click", () => {
  void save(false);
});

document.querySelector("#selection").addEventListener("click", () => {
  void save(true);
});

document.querySelector("#logout").addEventListener("click", () => {
  void (async () => {
    const stored = await ext.storage.local.get(["origin", "sessionId"]);
    try {
      if (stored.origin && stored.sessionId) {
        await call(stored.origin, "/api/v1/auth/logout", "POST", stored.sessionId);
      }
    } catch {
      note("Сессия расширения уже закрыта");
    }
    await ext.storage.local.remove("sessionId");
    showLogin();
    note("");
  })();
});

async function save(selected) {
  note("Сохраняем");
  try {
    const stored = await ext.storage.local.get(["origin", "sessionId"]);
    const facts = await pageFacts();
    const body = selected ? selectionTask(facts.selection, facts.url) : pageTask(facts.title, facts.url);
    if (selected && !facts.selection.trim()) {
      note("Нет выделенного текста", true);
      return;
    }
    const created = await call(stored.origin, "/api/v1/tasks", "POST", stored.sessionId, body);
    await openTask(stored.origin, created.id);
    note("Задача сохранена");
  } catch (caught) {
    if (caught && caught.status === 401) {
      await ext.storage.local.remove("sessionId");
      showLogin();
    }
    note(caught instanceof Error ? caught.message : "Не удалось сохранить", true);
  }
}

void (async () => {
  const stored = await ext.storage.local.get(["origin", "email", "sessionId"]);
  if (stored.origin) originInput.value = stored.origin;
  if (stored.email) emailInput.value = stored.email;
  if (!stored.origin || !stored.sessionId) {
    showLogin();
    return;
  }
  try {
    const profile = await call(stored.origin, "/api/v1/auth/me", "GET", stored.sessionId);
    showAccount(profile.email);
  } catch {
    await ext.storage.local.remove("sessionId");
    showLogin();
  }
})();
