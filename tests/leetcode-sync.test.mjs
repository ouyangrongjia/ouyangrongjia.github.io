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
