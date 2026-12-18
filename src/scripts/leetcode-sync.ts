const preference = "leetcode.useLocal";
const messages: Record<string, string> = {
  login: "请在此浏览器登录力扣中国站",
  changed: "账号或提交记录已变化，稍后自动重试",
  incomplete: "历史记录不完整，暂未更新",
  unavailable: "暂时无法读取力扣，请稍后重试",
  busy: "力扣请求频繁，请稍后重试",
};

export function setupLeetCodeSync(
  root: HTMLElement,
  show: (counts: Map<number, number> | null) => void
) {
  const get = <T extends HTMLElement = HTMLElement>(id: string) =>
    root.querySelector<T>("#" + id)!;
  const state = get("sync-state");
  const syncNow = get<HTMLButtonElement>("sync-now");
  const switchMode = get<HTMLButtonElement>("switch-mode");
  const details = get("sync-details");
  const manual = get("manual-tools");
  const controller = new AbortController();
  const { signal } = controller;

  let local = false;
  try {
    local = localStorage.getItem(preference) === "1";
  } catch {
    /* 当前页仍可使用。 */
  }
  let available = false;
  let pending = "";
  let lastCheck = 0;
  let timeout: number;

  function present(text: string, counts: Map<number, number> | null) {
    state.textContent = details.textContent = text;
    manual.hidden = counts !== null;
    show(counts);
  }

  function finish() {
    window.clearTimeout(timeout);
    pending = "";
    syncNow.disabled = false;
  }

  function failed(code: string) {
    finish();
    get("login-link").hidden = code !== "login";
    present(
      (messages[code] ?? messages.unavailable) + "，当前显示本机记录",
      null
    );
  }

  function request(action: "probe" | "read", force = false) {
    if (pending) return;
    pending = crypto.randomUUID();
    if (action === "read") {
      lastCheck = Date.now();
      syncNow.disabled = true;
      state.textContent = details.textContent = manual.hidden
        ? "正在更新力扣记录…"
        : "正在读取力扣，暂显示本机记录…";
    }
    window.postMessage(
      { type: "practice:request", id: pending, action, force },
      location.origin
    );
    timeout = window.setTimeout(
      () => {
        if (action === "read") failed("unavailable");
        else finish();
      },
      action === "read" ? 120000 : 2500
    );
  }

  function setMode() {
    finish();
    switchMode.textContent = local ? "使用力扣记录" : "切回本机记录";
    get("login-link").hidden = true;
    get("sync-bar").hidden = local;
    if (local) present("当前使用本机记录", null);
    else request("read");
  }

  window.addEventListener(
    "message",
    event => {
      const result = event.data;
      if (
        !pending ||
        event.source !== window ||
        event.origin !== location.origin ||
        result?.type !== "practice:result" ||
        result.id !== pending
      )
        return;
      finish();
      if (result.status === "ready") {
        available = true;
        get("sync-connected").hidden = false;
        get("sync-install").hidden = true;
        setMode();
        return;
      }
      if (result.status !== "ok" || !result.counts)
        return failed(result.status);
      const counts = new Map<number, number>();
      for (const [id, n] of Object.entries(result.counts)) {
        if (
          !Number.isSafeInteger(Number(id)) ||
          typeof n !== "number" ||
          !Number.isSafeInteger(n) ||
          n < 1
        )
          return failed("incomplete");
        counts.set(Number(id), n);
      }
      get("login-link").hidden = true;
      const time = new Date().toLocaleTimeString("zh-CN", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
      present(`力扣通过次数 · ${time} 已同步`, counts);
    },
    { signal }
  );

  switchMode.onclick = () => {
    local = !local;
    try {
      localStorage.setItem(preference, local ? "1" : "0");
    } catch {
      /* 仅本页切换。 */
    }
    setMode();
  };
  syncNow.onclick = () => request("read", true);
  function refresh() {
    if (
      available &&
      !local &&
      !document.hidden &&
      Date.now() - lastCheck > 2500
    )
      request("read");
  }
  const interval = window.setInterval(refresh, 60000);
  document.addEventListener("visibilitychange", refresh, { signal });
  window.addEventListener("focus", refresh, { signal });
  document.addEventListener(
    "astro:before-swap",
    () => {
      controller.abort();
      window.clearInterval(interval);
      finish();
    },
    { once: true }
  );
  request("probe");
}
