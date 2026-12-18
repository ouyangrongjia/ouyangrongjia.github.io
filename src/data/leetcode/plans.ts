// 按力扣学习计划的专题和题序排列。
export const interview = {
  "数组 / 字符串": [
    88, 27, 26, 80, 169, 189, 121, 122, 55, 45, 274, 380, 238, 134, 135, 42, 13,
    12, 58, 14, 151, 6, 28, 68,
  ],
  双指针: [125, 392, 167, 11, 15],
  滑动窗口: [209, 3, 30, 76],
  矩阵: [36, 54, 48, 73, 289],
  哈希表: [383, 205, 290, 242, 49, 1, 202, 219, 128],
  区间: [228, 56, 57, 452],
  栈: [20, 71, 155, 150, 224],
  链表: [141, 2, 21, 138, 92, 25, 19, 82, 61, 86, 146],
  二叉树: [
    104, 100, 226, 101, 105, 106, 117, 114, 112, 129, 124, 173, 222, 236,
  ],
  二叉树层次遍历: [199, 637, 102, 103],
  二叉搜索树: [530, 230, 98],
  图: [200, 130, 133, 399, 207, 210],
  图的广度优先搜索: [909, 433, 127],
  字典树: [208, 211, 212],
  回溯: [17, 77, 46, 39, 52, 22, 79],
  分治: [108, 148, 427, 23],
  "Kadane 算法": [53, 918],
  二分查找: [35, 74, 162, 33, 34, 153, 4],
  堆: [215, 502, 373, 295],
  位运算: [67, 190, 191, 136, 137, 201],
  数学: [9, 66, 172, 69, 50, 149],
  一维动态规划: [70, 198, 139, 322, 300],
  多维动态规划: [120, 64, 63, 5, 97, 72, 123, 188, 221],
};

export const hot = {
  哈希: [1, 49, 128],
  双指针: [283, 11, 15, 42],
  滑动窗口: [3, 438],
  子串: [560, 239, 76],
  普通数组: [53, 56, 189, 238, 41],
  矩阵: [73, 54, 48, 240],
  链表: [160, 206, 234, 141, 142, 21, 2, 19, 24, 25, 138, 148, 23, 146],
  二叉树: [
    94, 104, 226, 101, 543, 102, 108, 98, 230, 199, 114, 105, 437, 236, 124,
  ],
  图论: [200, 994, 207, 208],
  回溯: [46, 78, 17, 39, 22, 79, 131, 51],
  二分查找: [35, 74, 34, 33, 153, 4],
  栈: [20, 155, 394, 739, 84],
  堆: [215, 347, 295],
  贪心算法: [121, 55, 45, 763],
  动态规划: [70, 118, 198, 279, 322, 139, 300, 152, 416, 32],
  多维动态规划: [62, 64, 5, 1143, 72],
  技巧: [136, 169, 75, 31, 287],
};

// 原帖能对应到具体题目的面经。保留面试环节，方便回看上下文。
type Report = [company: string, round: string, ids: number[], url: string];

// prettier-ignore
const reports: Report[] = [
  ["腾讯","暑期实习一面",[15,26],"https://www.nowcoder.com/feed/main/detail/8e8a8dcbf95f4969b210b9e6f0633675"],
  ["腾讯","广告一面",[23],"https://www.nowcoder.com/discuss/753350636724293632"],
  ["腾讯","QQ 浏览器一面",[53],"https://www.nowcoder.com/discuss/753350636724293632"],
  ["腾讯","魔方工作室一面",[240],"https://www.nowcoder.com/discuss/753350636724293632"],
  ["腾讯","微信支付一面",[146],"https://www.nowcoder.com/discuss/753350636724293632"],
  ["腾讯","后台开发实习",[234],"https://www.nowcoder.com/feed/main/detail/7fd3eb6259034ee1afde79520ae6181b"],
  ["华为","数通一面",[9],"https://www.nowcoder.com/discuss/353159606560038912"],
  ["华为","技术一面",[11],"https://www.nowcoder.com/discuss/686616862246936576"],
  ["华为","技术一面",[206],"https://www.nowcoder.com/discuss/353158561645666304"],
  ["华为","技术二面",[56],"https://www.nowcoder.com/discuss/353158561645666304"],
  ["华为","实习面试",[130],"https://www.nowcoder.com/feed/main/detail/5d907102faec4999bd1425ea8c2d2f31"],
  ["华为","实习技术面",[739],"https://www.nowcoder.com/feed/main/detail/29d48e4378fe4e8f8444ef75f96aa0d1"],
  ["华为","留学生校招",[42],"https://www.nowcoder.com/discuss/353159167068282880"],
  ["华为","连通两座岛",[934],"https://www.nowcoder.com/discuss/661376223859179520"],
  ["小马智行","一面 · 高频元素",[347],"https://www.nowcoder.com/discuss/353158447866781696"],
  ["小马智行","秋招一面",[572,1524],"https://www.nowcoder.com/discuss/353158595665666048"],
  ["小马智行","实习一面",[1438],"https://www.nowcoder.com/discuss/353159408819576832"],
  ["小马智行","秋招二面",[1139],"https://www.nowcoder.com/discuss/353158675068035072"],
];

export const companies: Record<string, number[]> = {};
export const sources = new Map<
  number,
  { company: string; round: string; url: string }
>();
for (const [company, round, ids, url] of reports) {
  (companies[company] ??= []).push(...ids);
  for (const id of ids) sources.set(id, { company, round, url });
}

const first = new Set(Object.values(interview).flat());
const second = new Set(Object.values(hot).flat());
export const combined = {
  两单共有: [...first].filter(id => second.has(id)),
  "仅面试 150": [...first].filter(id => !second.has(id)),
  "仅 Hot 100": [...second].filter(id => !first.has(id)),
};

export const plans = [
  {
    key: "interview",
    label: "面试 150",
    groups: interview,
    url: "https://leetcode.cn/studyplan/top-interview-150/",
  },
  {
    key: "hot",
    label: "Hot 100",
    groups: hot,
    url: "https://leetcode.cn/studyplan/top-100-liked/",
  },
  { key: "combined", label: "两单合并", groups: combined },
  { key: "company", label: "企业面经", groups: companies },
];
