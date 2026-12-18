import type { APIRoute } from "astro";
import { strToU8, zipSync } from "fflate";
import { questions } from "@/data/leetcode/questions";
import manifest from "../../extensions/leetcode/manifest.json?raw";
import bridge from "../../extensions/leetcode/bridge.js?raw";
import background from "../../extensions/leetcode/background.js?raw";
import history from "../../extensions/leetcode/history.js?raw";
import guide from "../../extensions/leetcode/安装说明.txt?raw";

// 固定可查询的题目。网页不能指定扩展访问的地址、查询语句或其他账号。
export const GET: APIRoute = () => {
  const slugs = Object.fromEntries(
    Object.entries(questions).map(([id, [, slug]]) => [id, slug])
  );
  const zip = zipSync({
    "manifest.json": strToU8(manifest),
    "bridge.js": strToU8(bridge),
    "background.js": strToU8(background),
    "history.js": strToU8(history),
    "questions.js": strToU8(
      `export const questions = ${JSON.stringify(slugs)};\n`
    ),
    "安装说明.txt": strToU8(guide),
  });
  return new Response(new Uint8Array(zip), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": 'attachment; filename="leetcode-sync.zip"',
    },
  });
};
