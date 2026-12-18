import assert from "node:assert/strict";
import test from "node:test";
import { readHistory } from "../extensions/leetcode/history.js";

test("力扣首屏省略空游标，跨页按通过提交编号去重", async t => {
  const accepted = id => ({ id, status: 10, isPending: false });
  const userStatus = { isSignedIn: true, userSlug: "fixture" };
  const queries = [];
  t.mock.method(globalThis, "fetch", async url => {
    if (url === "https://leetcode.cn/api/problems/all/") {
      return Response.json({
        num_solved: 1,
        stat_status_pairs: [
          {
            status: "ac",
            stat: {
              frontend_question_id: "1",
              question__title_slug: "two-sum",
            },
          },
        ],
      });
    }
    const query = new URL(url).searchParams.get("query");
    if (query.includes("recent:")) {
      return Response.json({
        data: { userStatus, recent: { submissions: [accepted(4)] } },
      });
    }
    queries.push(query);
    const q1 =
      queries.length === 1
        ? {
            hasNext: true,
            lastKey: "next",
            submissions: [
              accepted(4),
              { id: 3, status: 11, statusDisplay: "Wrong Answer" },
              { ...accepted(2), isPending: true },
            ],
          }
        : {
            hasNext: false,
            submissions: [accepted(4), { id: 1, statusDisplay: "通过" }],
          };
    return Response.json({ data: { userStatus, q1 } });
  });

  const result = await readHistory({ 1: "two-sum" });
  assert.equal(queries.length, 2);
  assert.doesNotMatch(queries[0], /lastKey\s*:/);
  assert.match(queries[1], /offset:3,limit:20,lastKey:"next"/);
  assert.deepEqual(result.counts, { 1: 2 });
});

test("兼容字符串判题标记和 AC 状态，已完成提交可命中缓存", async t => {
  const userStatus = { isSignedIn: true, userSlug: "fixture" };
  const submissions = [
    { id: 6, status: "AC", isPending: "false" },
    { id: 5, status: "10", isPending: "0" },
    { id: 4, status: "ac", isPending: false },
    { id: 3, status: "WA", isPending: "false" },
    { id: 2, status: "AC", isPending: "true" },
    { id: 1, status: 10, isPending: "1" },
  ];
  let historyReads = 0;
  t.mock.method(globalThis, "fetch", async url => {
    if (url === "https://leetcode.cn/api/problems/all/") {
      return Response.json({
        num_solved: 1,
        stat_status_pairs: [
          {
            status: "ac",
            stat: { frontend_question_id: "1", question__title_slug: "two-sum" },
          },
        ],
      });
    }
    if (new URL(url).searchParams.get("query").includes("recent:")) {
      return Response.json({
        data: { userStatus, recent: { submissions: submissions.slice(0, 1) } },
      });
    }
    historyReads++;
    return Response.json({
      data: { userStatus, q1: { hasNext: false, submissions } },
    });
  });
  const questions = { 1: "two-sum" };
  const result = await readHistory(questions);
  assert.deepEqual(result.counts, { 1: 3 });
  assert.equal(await readHistory(questions, result), result);
  assert.equal(historyReads, 1);
});
