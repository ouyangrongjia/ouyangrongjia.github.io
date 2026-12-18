import { readHistory } from "./history.js";
import { questions } from "./questions.js";

let running;
let retryAfter = 0;

async function sync(force) {
  if (Date.now() < retryAfter) return { status: "busy" };
  try {
    const { history } = await chrome.storage.session.get("history");
    const result = await readHistory(questions, history, force);
    await chrome.storage.session.set({ history: result });
    // 账号标识和提交编号只用于扩展内部校验，清单只收到每题的次数。
    return { status: "ok", counts: result.counts };
  } catch (error) {
    const status = ["login", "changed", "incomplete", "busy"].includes(
      error.message
    )
      ? error.message
      : "unavailable";
    if (status === "busy") retryAfter = Date.now() + 120000;
    if (status === "login" || status === "changed")
      await chrome.storage.session.remove("history");
    return { status };
  }
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (
    sender.id !== chrome.runtime.id ||
    sender.frameId !== 0 ||
    sender.origin !== "https://ouyangrongjia.github.io" ||
    message?.type !== "read"
  )
    return false;
  running ??= sync(message.force === true).finally(() => {
    running = undefined;
  });
  running.then(reply, () => reply({ status: "unavailable" }));
  return true;
});
