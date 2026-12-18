import { setupLeetCodeSync } from "./leetcode-sync";

const storageKey = "leetcode.practice.v1";

type Progress = { counts: Record<string, number>; review: number[] };
type Groups = Record<string, number[]>;

function decodeProgress(text: string): Progress {
  const data = JSON.parse(text);
  if (Array.isArray(data?.stat_status_pairs)) {
    if (data.user_name === "" && !data.num_solved)
      throw new Error("没有读到登录记录，请登录力扣后重新打开做题记录。");
    const counts: Record<string, number> = {};
    for (const item of data.stat_status_pairs) {
      if (item?.status === "ac") {
        const id = Number(item.stat?.frontend_question_id);
        if (Number.isSafeInteger(id)) counts[id] = 1;
      }
    }
    return { counts, review: [] };
  }
  if (
    data?.version === 1 &&
    data.counts &&
    typeof data.counts === "object" &&
    !Array.isArray(data.counts) &&
    Object.values(data.counts).every(
      n => typeof n === "number" && Number.isInteger(n) && n > 0 && n <= 9999
    ) &&
    Array.isArray(data.review) &&
    data.review.every(Number.isSafeInteger)
  )
    return data;
  throw new Error("请选择本页导出的备份或完整的力扣做题记录。");
}

export function setupPractice(root: HTMLElement) {
  const get = <T extends HTMLElement = HTMLElement>(selector: string) =>
    root.querySelector<T>(selector)!;
  const list = get("#questions");
  const groupTemplate = get<HTMLTemplateElement>("#group-template");
  const search = get<HTMLInputElement>("#query");
  const group = get<HTMLSelectElement>("#group");
  const difficulty = get<HTMLSelectElement>("#difficulty");
  const status = get<HTMLSelectElement>("#status");
  const reset = get("#reset");
  const toggleAll = get("#toggle-all");
  const empty = get("#empty");
  const official = get<HTMLAnchorElement>("#official");
  const warning = get("#storage-warning");
  const plans = Array.from(
    root.querySelectorAll<HTMLButtonElement>(".plan"),
    button => {
      const groups: Groups = JSON.parse(button.dataset.groups!);
      return { button, groups, ids: Object.values(groups).flat() };
    }
  );
  const rows = new Map(
    Array.from(list.querySelectorAll<HTMLElement>("[data-id]"), el => {
      const id = Number(el.dataset.id);
      const text = [
        el.querySelector(".title")?.textContent,
        el.querySelector(".topic")?.textContent,
        el.dataset.keywords,
        el.querySelector(".report")?.textContent,
      ]
        .join(" ")
        .toLowerCase();
      return [
        id,
        {
          el,
          text,
          times: el.querySelector("select")!,
          star: el.querySelector<HTMLButtonElement>(".star")!,
          toggle: el.querySelector<HTMLButtonElement>(".note-toggle")!,
          note: el.querySelector<HTMLElement>(".note")!,
        },
      ] as const;
    })
  );
  // 只存正次数。题单进度统计题号，重复练习只更新次数。
  const counts = new Map<number, number>();
  let accountCounts: Map<number, number> | null = null;
  const review = new Set<number>();
  let groups: { title: string; heading: HTMLElement; ids: number[] }[] = [];

  function merge(data: Progress) {
    for (const [key, n] of Object.entries(data.counts)) {
      const id = Number(key);
      if (rows.has(id)) counts.set(id, Math.max(counts.get(id) ?? 0, n));
    }
    for (const id of data.review) if (rows.has(id)) review.add(id);
  }

  function read() {
    try {
      const text = localStorage.getItem(storageKey);
      const data = text ? decodeProgress(text) : { counts: {}, review: [] };
      counts.clear();
      review.clear();
      merge(data);
    } catch {
      warning.hidden = false;
    }
  }

  function snapshot() {
    return JSON.stringify({
      version: 1,
      counts: Object.fromEntries(counts),
      review: [...review],
    });
  }

  function save() {
    try {
      localStorage.setItem(storageKey, snapshot());
      warning.hidden = true;
    } catch {
      warning.hidden = false;
    }
    render();
  }

  function render() {
    const visibleCounts = accountCounts ?? counts;
    for (const { button, ids } of plans) {
      const count = ids.filter(id => visibleCounts.has(id)).length;
      button.querySelector("b")!.textContent = String(count);
      button.querySelector<HTMLElement>(".track span")!.style.width =
        (count / ids.length) * 100 + "%";
    }

    const term = search.value.trim().toLowerCase();
    const number = term.match(/^(?:lc\s*|#)?(\d+)\.?$/);
    let visible = 0;
    for (const { title, heading, ids } of groups) {
      let shown = 0;
      for (const id of ids) {
        const { el, text, times, star } = rows.get(id)!;
        const n = visibleCounts.get(id) ?? 0;
        times.disabled = accountCounts !== null;
        times.title = accountCounts
          ? "来自力扣。可在管理进度中切回本机手填"
          : "选择刷题次数";
        if (times.value !== String(n)) {
          times.querySelector("[data-custom]")?.remove();
          if (n > 10) {
            const option = new Option(n + " 次", String(n));
            option.dataset.custom = "";
            times.add(option, times.options.length - 1);
          }
          times.value = String(n);
        }
        times.classList.toggle("practiced", n > 0);
        times.classList.toggle("large-count", n >= 100);
        star.setAttribute("aria-pressed", String(review.has(id)));
        star.title = review.has(id) ? "移出待复习" : "标为待复习";
        el.hidden = Boolean(
          (group.value && group.value !== title) ||
          (difficulty.value && difficulty.value !== el.dataset.level) ||
          (status.value === "todo" && n > 0) ||
          (status.value === "done" && !n) ||
          (status.value === "once" && n !== 1) ||
          (status.value === "repeat" && n < 2) ||
          (status.value === "review" && !review.has(id)) ||
          (number
            ? id !== Number(number[1])
            : !text.includes(term) && !title.toLowerCase().includes(term))
        );
        if (!el.hidden) shown++;
      }
      heading.hidden = shown === 0;
      heading.querySelector("span")!.textContent =
        ids.filter(id => visibleCounts.has(id)).length + " / " + ids.length;
      visible += shown;
    }
    get("#matches").textContent = "共 " + visible + " 题";
    reset.hidden = !(term || group.value || difficulty.value || status.value);
    empty.hidden = visible > 0;
    empty.textContent =
      status.value === "review"
        ? "当前范围没有待复习的题。点题目旁的星标即可加入。"
        : "没有符合条件的题目。";
  }

  function selectPlan(plan: (typeof plans)[number]) {
    const { button } = plan;
    const key = button.dataset.plan!;
    for (const item of plans)
      item.button.setAttribute("aria-pressed", String(item === plan));
    root.dataset.plan = key;
    official.hidden = !button.dataset.url;
    if (button.dataset.url) official.href = button.dataset.url;
    get("#overlap").hidden = key !== "combined";
    get("#company-info").hidden = key !== "company";
    const label =
      key === "company"
        ? "全部企业"
        : key === "combined"
          ? "全部来源"
          : "全部专题";
    group.replaceChildren(new Option(label, ""));
    const fragment = document.createDocumentFragment();
    groups = Object.entries(plan.groups).map(([title, ids]) => {
      group.add(new Option(title, title));
      const heading = groupTemplate.content.firstElementChild!.cloneNode(
        true
      ) as HTMLElement;
      heading.querySelector("h2")!.textContent = title;
      fragment.append(heading, ...ids.map(id => rows.get(id)!.el));
      return { title, ids, heading };
    });
    list.replaceChildren(fragment);
    render();
  }

  for (const plan of plans) {
    plan.button.onclick = () => {
      selectPlan(plan);
      const url = new URL(location.href);
      url.searchParams.set("plan", plan.button.dataset.plan!);
      history.replaceState(history.state, "", url);
    };
  }

  search.oninput = render;
  group.onchange = difficulty.onchange = status.onchange = render;
  reset.onclick = () => {
    search.value = group.value = difficulty.value = status.value = "";
    render();
  };

  function showNote(id: number, open: boolean) {
    const { note, toggle } = rows.get(id)!;
    note.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
  }

  const editor = get<HTMLDialogElement>("#count-editor");
  const custom = get<HTMLInputElement>("#count-editor input");
  function setCount(id: number, n: number) {
    if (n > 0) counts.set(id, n);
    else counts.delete(id);
    save();
  }
  for (const [id, { times, star, toggle, note }] of rows) {
    times.onchange = () => {
      if (times.value !== "custom") {
        const value = Number(times.value);
        if (value <= 10) times.querySelector("[data-custom]")?.remove();
        return setCount(id, value);
      }
      times.value = String(counts.get(id) ?? 0);
      get("#editing-title").textContent = times
        .getAttribute("aria-label")!
        .replace(" 刷题次数", "");
      custom.value = times.value;
      editor.returnValue = "";
      editor.onclose = () => {
        if (editor.returnValue === "save") setCount(id, custom.valueAsNumber);
      };
      editor.showModal();
      custom.select();
    };
    star.onclick = () => {
      if (review.has(id)) review.delete(id);
      else review.add(id);
      save();
    };
    toggle.onclick = () => showNote(id, Boolean(note.hidden));
  }
  toggleAll.onclick = () => {
    const open = toggleAll.getAttribute("aria-pressed") !== "true";
    for (const id of rows.keys()) showNote(id, open);
    toggleAll.setAttribute("aria-pressed", String(open));
    toggleAll.textContent = open ? "收起笔记" : "展开笔记";
  };

  const dialog = get<HTMLDialogElement>("#progress");
  const paste = get<HTMLTextAreaElement>("#paste");
  const upload = get<HTMLInputElement>("#upload");
  const message = get("#message");
  get("#manage").onclick = () => dialog.showModal();
  get("#close").onclick = () => dialog.close();
  dialog.onclose = () => {
    paste.value = message.textContent = "";
  };
  async function importProgress(input: File | string) {
    try {
      const text = typeof input === "string" ? input : await input.text();
      const data = decodeProgress(text.trim());
      const updated = Object.entries(data.counts).filter(
        ([id, n]) => rows.has(Number(id)) && n > (counts.get(Number(id)) ?? 0)
      ).length;
      const prevReview = review.size;
      merge(data);
      save();
      paste.value = "";
      message.textContent =
        `更新 ${updated} 题的次数，新增待复习 ${review.size - prevReview} 题。` +
        (warning.hidden ? "" : "当前浏览器无法保存，请导出备份。");
    } catch (error) {
      message.textContent =
        error instanceof Error && !(error instanceof SyntaxError)
          ? error.message
          : "无法读取，请粘贴完整的 JSON 数据。";
    }
  }
  get("#import").onclick = () => importProgress(paste.value);
  get("#choose").onclick = () => upload.click();
  upload.onchange = () => {
    if (upload.files?.[0]) importProgress(upload.files[0]);
    upload.value = "";
  };
  get("#export").onclick = () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([snapshot()], { type: "application/json" })
    );
    link.download = "leetcode-progress.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };

  function sync(event: StorageEvent) {
    if (event.key === storageKey || event.key === null) {
      read();
      render();
    }
  }
  window.addEventListener("storage", sync);
  document.addEventListener(
    "astro:before-swap",
    () => window.removeEventListener("storage", sync),
    { once: true }
  );
  read();
  const plan = new URLSearchParams(location.search).get("plan");
  selectPlan(plans.find(item => item.button.dataset.plan === plan) ?? plans[0]);
  setupLeetCodeSync(root, next => {
    accountCounts = next;
    render();
  });
}
