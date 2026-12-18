// 只查询身份和判题结果，不请求提交代码。每页都核对账号，避免换号时串数据。
const graphql = "https://leetcode.cn/graphql/";
const pageSize = 20;
const fields =
  "hasNext lastKey submissions { id status statusDisplay isPending }";

async function readJSON(url) {
  const response = await fetch(url, {
    credentials: "include",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (response.status === 401) throw new Error("login");
  if (response.status === 429) throw new Error("busy");
  if (!response.ok) throw new Error("unavailable");
  return response.json();
}

async function graph(selection, expectedUser) {
  const query = `query Practice { userStatus { isSignedIn userSlug } ${selection} }`;
  const { data, errors } = await readJSON(
    graphql + "?query=" + encodeURIComponent(query)
  );
  if (errors?.length || !data?.userStatus) throw new Error("unavailable");
  const { isSignedIn, userSlug } = data.userStatus;
  if (!isSignedIn || !userSlug) throw new Error("login");
  if (expectedUser && expectedUser !== userSlug) throw new Error("changed");
  return data;
}

function normalize(value) {
  return String(value ?? "").trim().toLowerCase();
}

// 判题标记可能是字符串。"false" 和 "0" 都表示已经判完。
function isPending(entry) {
  const flag = normalize(entry.isPending);
  return flag === "true" || flag === "1";
}

async function head(user) {
  const data = await graph(
    `recent:submissionList(offset:0,limit:${pageSize}) { ${fields} }`,
    user
  );
  const recent = data.recent?.submissions;
  if (!Array.isArray(recent)) throw new Error("incomplete");
  // 最近一页只用于判断是否发生变动，不用它估计历史次数。
  const cursor =
    recent.length && recent.every(s => s.id && !isPending(s))
      ? JSON.stringify(recent.map(s => [s.id, s.status, s.statusDisplay]))
      : null;
  return { user: data.userStatus.userSlug, cursor };
}

async function solvedQuestions(questions) {
  const data = await readJSON("https://leetcode.cn/api/problems/all/");
  if (!Array.isArray(data.stat_status_pairs)) throw new Error("incomplete");
  if (!data.user_name && !data.num_solved) throw new Error("login");
  const solved = new Set();
  let total = 0;
  for (const item of data.stat_status_pairs) {
    if (item.status !== "ac") continue;
    total++;
    const id = String(item.stat.frontend_question_id);
    if (!Object.hasOwn(questions, id)) continue;
    if (questions[id] !== item.stat.question__title_slug)
      throw new Error("incomplete");
    solved.add(id);
  }
  if (data.num_solved > 0 && !total) throw new Error("incomplete");
  return [...solved];
}

const passedStatuses = new Set(["accepted", "通过", "已通过", "ac"]);

function accepted(entry) {
  if (isPending(entry)) return false;
  return (
    Number(entry.status) === 10 ||
    passedStatuses.has(normalize(entry.status)) ||
    passedStatuses.has(normalize(entry.statusDisplay))
  );
}

async function countBatch(ids, questions, user) {
  const pending = ids.map(id => ({
    id,
    offset: 0,
    key: null,
    seen: new Set(),
    passed: new Set(),
  }));
  const counts = {};
  while (pending.length) {
    const batch = pending.splice(0, 5);
    const query = batch
      .map(({ id, offset, key }) => {
        const slug = JSON.stringify(questions[id]);
        // 力扣中国站的解析器不接受内联 null，第一页省略 lastKey。
        const cursor =
          key == null ? "" : ",lastKey:" + JSON.stringify(String(key));
        return `q${id}:submissionList(questionSlug:${slug},offset:${offset},limit:${pageSize}${cursor}) { ${fields} }`;
      })
      .join(" ");
    const data = await graph(query, user);
    for (const item of batch) {
      const page = data["q" + item.id];
      if (
        !Array.isArray(page?.submissions) ||
        typeof page.hasNext !== "boolean"
      )
        throw new Error("incomplete");
      const before = item.seen.size;
      for (const entry of page.submissions) {
        if (!entry.id) throw new Error("incomplete");
        const id = String(entry.id);
        item.seen.add(id);
        if (accepted(entry)) item.passed.add(id);
      }
      if (page.hasNext) {
        if (item.seen.size === before) throw new Error("incomplete");
        item.offset += page.submissions.length;
        item.key = page.lastKey ?? null;
        pending.push(item);
      } else {
        // 已通过题目却没有一条可验证的通过记录，不能当作 0 或 1 次。
        if (!item.passed.size) throw new Error("incomplete");
        counts[item.id] = item.passed.size;
      }
    }
    if (pending.length) await new Promise(resolve => setTimeout(resolve, 500));
  }
  return counts;
}

export async function readHistory(questions, cached, force) {
  const { user, cursor } = await head();
  if (
    !force &&
    cursor &&
    cached?.user === user &&
    cached.cursor === cursor &&
    Date.now() - cached.time < 600000
  )
    return cached;
  const ids = await solvedQuestions(questions);
  const counts = await countBatch(ids, questions, user);
  const last = await head(user);
  if (cursor !== last.cursor) throw new Error("changed");
  return { user, cursor, counts, time: Date.now() };
}
