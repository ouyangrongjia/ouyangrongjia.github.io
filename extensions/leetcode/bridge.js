// Astro 网站可以从其他路由切入清单，只在清单页响应。
const origin = "https://ouyangrongjia.github.io";
const onList = () => /^\/leetcode\/?$/.test(location.pathname);

window.addEventListener("message", async event => {
  const message = event.data;
  if (
    !onList() ||
    event.source !== window ||
    event.origin !== origin ||
    message?.type !== "practice:request" ||
    typeof message.id !== "string"
  )
    return;

  const reply = data => {
    if (onList())
      window.postMessage(
        { type: "practice:result", id: message.id, ...data },
        origin
      );
  };
  if (message.action === "probe") return reply({ status: "ready" });
  if (message.action !== "read") return;
  try {
    const result = await chrome.runtime.sendMessage({
      type: "read",
      force: message.force === true,
    });
    reply(result ?? { status: "unavailable" });
  } catch {
    reply({ status: "unavailable" });
  }
});
