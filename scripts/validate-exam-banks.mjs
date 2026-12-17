import { readFileSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";

const base = new URL("../public/exams/banks/", import.meta.url);
const read = path => readFileSync(new URL(path, base), "utf8");
const minimum = [180, 160, 160, 180, 180, 220];
const first = [1, 7, 12, 17, 23, 29, 37];
const slugs = [
  "llm-app-01-foundations",
  "llm-app-02-prompt-structured-output",
  "llm-app-03-tool-calling-mcp",
  "llm-app-04-agent-architecture-memory",
  "llm-app-05-rag-pipeline",
  "llm-app-06-eval-optimization-basics",
];
const forbidden =
  /STL|STEP|B[-‑ ]?rep|Creo|Open\s*CASCADE|前发件|step-patch-optimizer|v16-random|CAD|R1|逆向工程|曲面拟合|工业几何/i;
const text = s => typeof s === "string" && s.trim().length > 0;
const normalize = s =>
  s.normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim();
const four = a =>
  Array.isArray(a) &&
  a.length === 4 &&
  a.every(text) &&
  new Set(a.map(normalize)).size === 4;
const check = (ok, detail) => {
  if (!ok) throw new Error(detail);
};
const ids = new Set(),
  titles = new Map(),
  items = [],
  modules = [];
const add = (map, k) => {
  map[k] = (map[k] ?? 0) + 1;
};
const spread = a => Math.max(...a) - Math.min(...a);
for (let m = 0; m < 6; m++) {
  const slug = slugs[m],
    file = "m" + (m + 1) + ".json",
    rows = JSON.parse(read(file));
  const visible = read("../../../src/content/posts/" + slug + "/index.md")
    .replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1\s*$/gm, "")
    .replace(/<!--[\s\S]*?-->/g, "");
  const answers = [0, 0, 0, 0],
    difficulty = [0, 0, 0],
    kinds = { concept: 0, scenario: 0, open: 0 },
    points = {};
  check(Array.isArray(rows) && rows.length >= minimum[m], file + " 题量不足");
  for (const [i, row] of rows.entries()) {
    const where = file + "[" + i + "]";
    check(row && typeof row === "object" && !Array.isArray(row), where);
    const { id, q, title, kind, diff, options, criteria, answer, note } = row;
    check(
      row.m === m && Number.isInteger(q) && q >= first[m] && q < first[m + 1],
      where + " 归属错误"
    );
    const prefix = "m" + (m + 1) + "-q" + String(q).padStart(2, "0") + "-";
    check(
      text(id) &&
        id.startsWith(prefix) &&
        new RegExp(kind === "open" ? "^open-[0-9]{2,}$" : "^[0-9]{3,}$").test(
          id.slice(prefix.length)
        ),
      where + " id 格式错误 " + id
    );
    check(!ids.has(id), "重复 ID " + id);
    ids.add(id);
    check(text(title) && text(note), id + " 题干或解析为空");
    check(
      !forbidden.test(JSON.stringify(row)),
      id + " 含禁用词 " + JSON.stringify(row).match(forbidden)?.[0]
    );
    const key = normalize(title);
    check(!titles.has(key), id + " 与 " + titles.get(key) + " 重复题干");
    titles.set(key, id);
    check(
      typeof kind === "string" &&
        Object.hasOwn(kinds, kind) &&
        [1, 2, 3].includes(diff),
      id + " 类型或难度错误"
    );
    add(kinds, kind);
    add(difficulty, diff - 1);
    points[q] ??= { total: 0, open: 0, concept: 0, scenario: 0 };
    add(points[q], "total");
    add(points[q], kind);
    if (kind === "open") {
      check(
        four(criteria) && options === undefined && answer === undefined,
        id + " 自评标准错误"
      );
    } else {
      check(
        !/(?:第[一二三四1234]个?|最后一个)选项|选项\s*[ABCD](?![A-Za-z])/.test(
          note
        ),
        id + " 解析引用固定选项位置，打乱顺序后可能误导"
      );
      check(
        four(options) &&
          criteria === undefined &&
          Number.isInteger(answer) &&
          answer >= 0 &&
          answer < 4,
        id + " 选项或答案错误"
      );
      add(answers, answer);
    }
    items.push(row);
  }
  for (let q = first[m]; q < first[m + 1]; q++) {
    const p = points[q];
    check(
      p?.total >= 22 && p.open && p.concept && p.scenario,
      "知识点 q" + q + " 数量或类型不足"
    );
    const matches = visible.match(
      new RegExp('<[a-z][^>]*\\bid=["\\x27]q' + q + '["\\x27]', "gi")
    );
    check(matches?.length === 1, "锚点缺失或重复 /posts/" + slug + "/#q" + q);
  }
  check(kinds.open >= (m === 5 ? 20 : 15), file + " 开放题不足");
  check(
    spread(answers) <= Math.ceil((rows.length - kinds.open) * 0.08),
    file + " 答案分布 " + answers
  );
  check(
    spread(difficulty) <= Math.ceil(rows.length * 0.14),
    file + " 难度分布 " + difficulty
  );
  modules.push({
    m,
    file,
    slug,
    total: rows.length,
    kinds,
    difficulty,
    answers,
    points,
  });
  console.log(
    file,
    rows.length,
    "开放",
    kinds.open,
    "难度",
    difficulty.join("/"),
    "答案",
    answers.join("/")
  );
}
check(items.length >= 1080, "总数不足");
// 比较所有题对，去掉排版差异。第二遍折叠数字，识别仅改数值的变体。
function grams(s, mask) {
  const clean = normalize(s).replace(/[^\p{L}\p{N}]/gu, "");
  const chars = Array.from(mask ? clean.replace(/\p{N}+/gu, "0") : clean);
  const pairs = new Set();
  for (let i = 1; i < chars.length; i++) pairs.add(chars[i - 1] + chars[i]);
  if (!pairs.size) pairs.add(chars.join(""));
  return pairs;
}
function dice(a, b) {
  if (a.size > b.size) return dice(b, a);
  let same = 0;
  for (const x of a) if (b.has(x)) same++;
  return (2 * same) / (a.size + b.size);
}
const gramsByTitle = items.map(r => [
  grams(r.title, false),
  grams(r.title, true),
]);
const near = [];
let maximum = 0;
for (let i = 0; i < items.length; i++)
  for (let j = 0; j < i; j++) {
    const [a, am] = gramsByTitle[i],
      [b, bm] = gramsByTitle[j];
    const similarity = Math.max(dice(a, b), dice(am, bm));
    maximum = Math.max(maximum, similarity);
    if (similarity >= 0.85) near.push([items[i].id, items[j].id, similarity]);
  }
console.log(
  "字符二元组 Dice 最大值",
  maximum.toFixed(4),
  "达到 0.85 的题对",
  near.length
);
check(!near.length, JSON.stringify(near.slice(0, 25)));
const manifest = {
  version: "2.0.0",
  total: items.length,
  open: modules.reduce((s, r) => s + r.kinds.open, 0),
  modules,
};
if (process.argv.includes("--write-manifest"))
  writeFileSync(
    new URL("manifest.json", base),
    JSON.stringify(manifest, null, 2) + "\n"
  );
check(
  isDeepStrictEqual(JSON.parse(read("manifest.json")), manifest),
  "清单与题库不符，审核后使用 --write-manifest 同步"
);
console.log(
  "通过",
  items.length,
  "题，36 个知识点，开放",
  manifest.open,
  "题。重复 ID、重复题干、禁词与缺失锚点均为 0。"
);
