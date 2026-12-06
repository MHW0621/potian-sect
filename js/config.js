/* 破天宗 · 配置表
 * 全部数值以配置驱动，逻辑层不写死任何数值。
 */

export const VERSION = 1;

/* ---------- V1.4 灰度开关（模块级，可按账号白名单灰度） ----------
 * sceneHome   true = 主页走宗门场景；false = 回退旧的卡片看板
 * pendingMode true = 事件进待处理；false = 回退旧的阻断弹窗
 * whitelist 命中即强制开启；percent 为按账号哈希的灰度比例（0-100）。
 */
export const FLAGS = {
  sceneHome: { def: true, whitelist: [], percent: 100 },
  pendingMode: { def: true, whitelist: [], percent: 100 },
};

export function hashBucket(str) {
  let h = 2166136261;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return Math.abs(h) % 100;
}

export function resolveFlag(spec, account) {
  if (!spec) return true;
  const uid = String((account && (account.username || account.uid || account.id)) || '');
  const wl = spec.whitelist || [];
  if (uid && wl.indexOf(uid) >= 0) return true;
  if (wl.indexOf('*') >= 0) return true;
  const pct = typeof spec.percent === 'number' ? spec.percent : 100;
  if (pct >= 100) return spec.def !== false;
  if (pct <= 0) return false;
  return hashBucket(uid) < pct;
}

/* 时间：1 倍速下每 TICK_MS 毫秒推进 DAYS_PER_TICK 个游戏日
 *
 * 旧值 1.5 表示每秒六个游戏日 —— 一年 360 天只跑六十秒。
 * 掌门一天要被问几十件事，全是秒回秒结，界面数字一直在跳，
 * 看起来就像卡。真实宗门不是这个节奏：文牍要流转，结案有日子。
 * 现在 1 倍速是每秒半个游戏日，一年约十二分钟；嫌慢有 2x / 4x。
 */
export const TICK_MS = 250;
export const DAYS_PER_TICK = 0.125;
export const SPEEDS = [0, 1, 2, 4];
export const OFFLINE_CAP_DAYS = 2400;
/* 一年多少日：UI 用得到，别再各处硬写 360 */
export const DAYS_PER_YEAR = 360;

/* ---------- 日常收支 ----------
 *
 * 旧账：杂役日食 0.5 石粮、人均口粮 0.16 石，八名杂役养四十六口人，
 * 开局第一天就是负现金流，第 450 天粮仓见底 —— 玩家还没看懂界面就先输了。
 * 现在把产粮拉到 0.9、口粮压到 0.12，开局净粮为正；
 * 压力改由山门大开后的人数增长与营建开支承担，而不是一开始就断粮。
 *
 * 灵石固定项从 2 提到 8：这不是「让游戏变简单」，而是让前十秒就能动工。
 * 一级灵田 150 灵石，原先要攒 75 天，等于玩家开局什么都做不了。
 */
export const ECON = {
  yieldServantGrain: 0.9,   // 每名杂役每日产粮
  yieldServantHerb: 0.6,    // 每名杂役每日产灵植
  grainPerHead: 0.12,       // 每名弟子（含杂役）每日口粮
  baseLingshi: 8,           // 灵石固定项（地租、山门香火）
  startGrain: 1200,         // 开局存粮
  /* 持续支出：这三笔让「攒够了钱」不会变成「没地方花」 */
  wage: 0.02,               // 每名正式弟子每日月钱
  wagePerStep: 0.008,       // 每高一 step 再加
  upkeepPerLv: { juling: 0.6, xunshan: 0.25, zangjing: 0.3 }, // 阵法与守备维护
};

/* ---------- 建筑成本 ----------
 * 旧账线性增长（150 × 等级），第 5 年「什么都买完了」。
 * 改成 150 × 1.55^(等级-1)：前期买得起，后期永远差一点。
 */
export const BUILD = {
  costMul: 1.55,      // 灵石每级乘数
  matMul: 1.45,       // 辅材每级乘数
};

/* ---------- 三晋四 · 宗内选拔 ----------
 * 旧的选拔是一堵死墙：界面报备「阁中已排期」，引擎里 _autoBreak 对第三步直接返回，
 * 失败三次的人被永久剔除。玩家看到的是「阁中已办」，实际没人办 —— 这是最伤信任的一处。
 * 现在交给阁中每 90 日自动开一轮，失败三次者转任执事，不再永久失去资格。
 */
/* ---------- 随机异动 ----------
 * 旧值每 40 日一次，1 倍速下平均 6.7 秒一个，玩家来不及反应就过去了。
 * 现在 90~120 日一次，且只进待处理队列 —— 不弹窗、不夺走当前操作。
 */
export const EVENT = { gapMin: 90, gapMax: 120, expireDays: 45 };

export const EXAM = {
  interval: 90,       // 每 90 日一轮
  danyaoPerHead: 0.6, // 每人耗丹药
  passRate: 0.4,      // 名次前四成可过
  luck: 0.92,         // 名次内仍要过的一道运气
  maxTries: 3,        // 三次落选即转任执事
};

/* ---------- 二十阶境界 ---------- */
export const REALMS = [
  { i: 1, name: '引气入体', need: 120, life: 20, atk: 6 },
  { i: 2, name: '引气圆满', need: 174, life: 24, atk: 9 },
  { i: 3, name: '炼皮境', need: 252, life: 28, atk: 13 },
  { i: 4, name: '锻骨境', need: 366, life: 34, atk: 19 },
  { i: 5, name: '易筋境', need: 531, life: 40, atk: 26 },
  { i: 6, name: '洗髓境', need: 770, life: 48, atk: 36 },
  { i: 7, name: '凝气境', need: 1116, life: 58, atk: 48 },
  { i: 8, name: '筑基初期', need: 1619, life: 70, atk: 64 },
  { i: 9, name: '筑基圆满', need: 2347, life: 84, atk: 84 },
  { i: 10, name: '凝丹境', need: 3403, life: 120, atk: 112 },
  { i: 11, name: '金丹初期', need: 4935, life: 160, atk: 148 },
  { i: 12, name: '金丹后期', need: 7155, life: 200, atk: 192 },
  { i: 13, name: '元婴境', need: 10375, life: 320, atk: 248 },
  { i: 14, name: '化神境', need: 15044, life: 460, atk: 316 },
  { i: 15, name: '炼虚境', need: 21814, life: 640, atk: 400 },
  { i: 16, name: '合体境', need: 31630, life: 880, atk: 504 },
  { i: 17, name: '大乘境', need: 45864, life: 1200, atk: 632 },
  { i: 18, name: '渡劫境', need: 66503, life: 1600, atk: 792 },
  { i: 19, name: '半仙境', need: 96430, life: 2200, atk: 980 },
  { i: 20, name: '飞升境', need: 139824, life: 3000, atk: 1200 },
];
export const REALM_MAX = REALMS.length;
export const SERVANT_REALM_CAP = 9; // 杂役永不可越过第九境

/* ---------- 正式弟子九步 ---------- */
export const STEPS = [
  { step: 1, title: '记名弟子', realmFrom: 1, realmTo: 2, keep: true },
  { step: 2, title: '记名弟子', realmFrom: 3, realmTo: 4, keep: true },
  { step: 3, title: '记名弟子', realmFrom: 5, realmTo: 6, keep: true },
  { step: 4, title: '外门弟子', realmFrom: 7, realmTo: 8, rate: 0.4, batch: true },
  { step: 5, title: '外门弟子', realmFrom: 9, realmTo: 10, rate: 0.55 },
  { step: 6, title: '外门弟子', realmFrom: 11, realmTo: 12, rate: 0.45 },
  { step: 7, title: '内门弟子', realmFrom: 13, realmTo: 14, rate: 0.32 },
  { step: 8, title: '核心弟子', realmFrom: 15, realmTo: 17, rate: 0.22 },
  { step: 9, title: '亲传弟子', realmFrom: 18, realmTo: 20, manual: true },
];

/* ---------- 灵根 ---------- */
export const SPIRIT_ROOTS = [
  { key: 'fan', name: '凡根', mul: 0.55, w: 26 },
  { key: 'za', name: '杂灵根', mul: 0.8, w: 30 },
  { key: 'san', name: '三灵根', mul: 1.0, w: 24 },
  { key: 'shuang', name: '双灵根', mul: 1.3, w: 13 },
  { key: 'dan', name: '单灵根', mul: 1.7, w: 6 },
  { key: 'bianyi', name: '变异灵根', mul: 2.2, w: 1.6 },
];

/* ---------- 先天体质 ---------- */
export const PHYSIQUES = [
  { key: 'fan', name: '凡体', mul: 1.0, demon: 1.0, w: 62 },
  { key: 'ling', name: '灵体', mul: 1.18, demon: 0.9, w: 25 },
  { key: 'dao', name: '先天道体', mul: 1.55, demon: 0.65, w: 4 },
  { key: 'sha', name: '天煞孤星', mul: 1.35, demon: 1.6, w: 5 },
  { key: 'qi', name: '气运之子', mul: 1.25, demon: 0.75, w: 4 },
];

/* ---------- 功法（五品） ---------- */
export const TECHNIQUES = [
  { key: 'fan_juqi', name: '引气诀', grade: '凡', cult: 1.0, break_: 0, calm: 0, atk: 0, door: 1 },
  { key: 'ling_qingxin', name: '清心谱', grade: '灵', cult: 1.05, break_: 0.02, calm: 0.3, atk: 0, door: 1 },
  { key: 'ling_pojun', name: '破军刀诀', grade: '灵', cult: 0.95, break_: 0, calm: 0, atk: 0.12, door: 1 },
  { key: 'xuan_zixia', name: '紫霞真经', grade: '玄', cult: 1.3, break_: 0.05, calm: 0.1, atk: 0.05, door: 5 },
  { key: 'xuan_ningdan', name: '凝丹要旨', grade: '玄', cult: 1.2, break_: 0.12, calm: 0, atk: 0, door: 7 },
  { key: 'di_taixu', name: '太虚剑典', grade: '地', cult: 1.55, break_: 0.08, calm: 0.15, atk: 0.2, door: 10 },
  { key: 'di_zhenmo', name: '镇魔真解', grade: '地', cult: 1.4, break_: 0.1, calm: 0.45, atk: 0.08, door: 10 },
  { key: 'tian_daoyin', name: '道印残篇', grade: '天', cult: 1.9, break_: 0.18, calm: 0.25, atk: 0.25, door: 13 },

  /* —— V1.8 补足：每一档都该有"走另一条路"的选择 ——
   * 同一品级里，要么快、要么稳、要么能打。三样俱全的没有。 */
  { key: 'fan_tuna', name: '吐纳诀', grade: '凡', cult: 0.92, break_: 0, calm: 0.22, atk: 0, door: 1 },
  { key: 'ling_yanglei', name: '引雷诀', grade: '灵', cult: 0.92, break_: 0, calm: 0, atk: 0.18, door: 1 },
  { key: 'ling_muling', name: '木灵养元功', grade: '灵', cult: 1.0, break_: 0.01, calm: 0.5, atk: 0, door: 1 },
  { key: 'xuan_xuanshui', name: '玄水诀', grade: '玄', cult: 1.24, break_: 0.04, calm: 0.35, atk: 0, door: 5 },
  { key: 'xuan_fentian', name: '焚天录', grade: '玄', cult: 1.14, break_: 0, calm: 0, atk: 0.22, door: 5 },
  { key: 'xuan_yuqing', name: '玉清心经', grade: '玄', cult: 1.18, break_: 0.06, calm: 0.6, atk: 0, door: 6 },
  { key: 'xuan_jinshen', name: '金身诀', grade: '玄', cult: 1.1, break_: 0.1, calm: 0.1, atk: 0.12, door: 7 },
  { key: 'di_wanjian', name: '万剑归宗', grade: '地', cult: 1.42, break_: 0.02, calm: 0, atk: 0.35, door: 10 },
  { key: 'di_wangqing', name: '太上忘情篇', grade: '地', cult: 1.38, break_: 0.14, calm: 0.75, atk: 0, door: 10 },
  { key: 'di_youming', name: '幽冥引', grade: '地', cult: 1.52, break_: 0.06, calm: -0.25, atk: 0.26, door: 11 },
  { key: 'tian_hundun', name: '混沌道体', grade: '天', cult: 1.78, break_: 0.24, calm: 0.35, atk: 0.1, door: 13 },
  { key: 'tian_jiuxiao', name: '九霄雷法', grade: '天', cult: 1.7, break_: 0.1, calm: 0, atk: 0.5, door: 15 },
];
export const TECH_BY_KEY = Object.fromEntries(TECHNIQUES.map((t) => [t.key, t]));

/* ---------- 资源 ---------- */
export const RESOURCES = [
  { key: 'lingshi', name: '灵石', desc: '宗门通行的硬通货，修炼、建设与布阵皆需消耗' },
  { key: 'liangshi', name: '粮食', desc: '弟子口粮，断供则弟子流失、生产停摆' },
  { key: 'lingzhi', name: '灵植', desc: '灵田所出，丹药与灵食的原料' },
  { key: 'lingyao', name: '灵药', desc: '炼制丹药的主材' },
  { key: 'danyao', name: '丹药', desc: '修炼与突破的消耗品，亦可用于疗伤' },
  { key: 'qicai', name: '炼器材料', desc: '法器铸造之基' },
  { key: 'fulu', name: '符箓材料', desc: '朱砂、符纸与兽血' },
  { key: 'zhenfa', name: '阵法材料', desc: '阵盘与阵旗的原料' },
  { key: 'yaoshou', name: '妖兽材料', desc: '皮、骨、内丹，多来自兽潮与探索' },
  { key: 'kuangshi', name: '矿石', desc: '断脉开采所得，重建设所需' },
  { key: 'qizhen', name: '奇珍异宝', desc: '稀世之物，可用于延寿与悟道' },
];
export const RES_BY_KEY = Object.fromEntries(RESOURCES.map((r) => [r.key, r]));

/* ---------- 建筑 ---------- */
/* 成本按等级指数增长：cost(lv) 里 lv 是「要升到的那一级」，从 1 起算 */
const bcost = (base, mat, matKey) => (lv) => ({
  lingshi: Math.round(base * Math.pow(BUILD.costMul, lv - 1)),
  [matKey]: Math.round(mat * Math.pow(BUILD.matMul, lv - 1)),
});
export const FACILITIES = [
  { key: 'lingtian', name: '灵田', desc: '产出灵植与粮食，提升灵气浓度', maxLv: 10, cost: bcost(150, 40, 'kuangshi') },
  { key: 'gongfang', name: '工坊', desc: '炼丹、炼器、制符三线生产', maxLv: 10, cost: bcost(200, 30, 'qicai') },
  { key: 'juling', name: '聚灵阵', desc: '全宗修炼速度增益，每日需灵石维持', maxLv: 10, cost: bcost(260, 40, 'zhenfa') },
  { key: 'xunshan', name: '巡山队', desc: '预警兽潮与入侵，降低损失', maxLv: 5, cost: bcost(160, 30, 'fulu') },
  { key: 'zangjing', name: '藏经阁', desc: '解锁更高品级功法，提升突破成功率', maxLv: 6, cost: bcost(320, 1, 'qizhen') },
];

/* ---------- 机构与席位 ---------- */
export const INSTITUTIONS = [
  { key: 'dizige', name: '弟子阁', seats: ['阁老·甲', '阁老·乙', '阁老·丙'] },
  { key: 'hufatang', name: '护法堂', seats: ['首席护法', '左护法', '右护法'] },
  { key: 'zhanglaohui', name: '长老会', seats: ['大长老', '二长老', '三长老'] },
];

/* ---------- 小世界分层 ---------- */
export const LAYERS = [
  { lv: 1, name: '第一层·庐舍', desc: '草庐与灶房，最初容身之处' },
  { lv: 2, name: '第二层·灵田', desc: '引断脉余气灌溉的薄田' },
  { lv: 3, name: '第三层·工坊', desc: '杂役劳作之所，丹炉与铁砧' },
  { lv: 4, name: '第四层·演武场', desc: '弟子比斗与考核之地' },
  { lv: 5, name: '第五层·藏经阁', desc: '功法与典籍的存放处' },
  { lv: 6, name: '第六层·弟子居', desc: '正式弟子起居与闭关之所' },
  { lv: 7, name: '第七层·护法堂', desc: '守山、刑罚与安防中枢' },
  { lv: 8, name: '第八层·长老会', desc: '议事与教化之所' },
  { lv: 9, name: '第九层·祖师殿', desc: '接引道印、俯瞰全宗' },
  { lv: 10, name: '第十层·问天台', desc: '云层压顶之处，终局的落点' },
];

/* ---------- 探索区域 ---------- */
export const REGIONS = [
  { key: 'luoyan', name: '落雁原外围', lv: 1, days: 6, risk: 0.05, need: 1, res: { lingzhi: [30, 70], kuangshi: [20, 50] }, desc: '荒草与断碑，散修绕行' },
  { key: 'cheng', name: '落雁城', lv: 1, days: 4, risk: 0.02, need: 1, res: { liangshi: [60, 120], lingshi: [40, 90] }, desc: '商队与粮铺，可以用工坊之物换粮' },
  { key: 'duanmai', name: '断脉矿洞', lv: 2, days: 10, risk: 0.1, need: 4, res: { kuangshi: [120, 240], zhenfa: [20, 60] }, desc: '灵脉断裂处，残气仍在流动' },
  { key: 'guzhan', name: '古战场深处', lv: 3, days: 16, risk: 0.18, need: 5, res: { qicai: [60, 140], yaoshou: [30, 80], qizhen: [0, 1] }, desc: '尸骨与断剑埋了厚厚一层' },
  { key: 'guiyuan', name: '无归渊', lv: 5, days: 26, risk: 0.28, need: 8, res: { qicai: [200, 380], qizhen: [1, 3], yaoshou: [120, 260] }, desc: '风从裂口吹出，带着铁锈味' },

  /* —— V1.8：把"去哪"变成一道要权衡的题 ——
   * 近处收益薄而稳，远处厚而险，每一段都要有人够得着。 */
  { key: 'bailu', name: '白露涧', lv: 2, days: 8, risk: 0.08, need: 3, res: { lingyao: [40, 90], lingzhi: [80, 160] }, desc: '涧水终年不冻，两岸长满药草' },
  { key: 'tiebi', name: '铁壁关', lv: 3, days: 12, risk: 0.14, need: 5, res: { kuangshi: [260, 420], qicai: [40, 90] }, desc: '前朝关隘，石墙里还嵌着断箭' },
  { key: 'chenzhong', name: '沉钟谷', lv: 4, days: 14, risk: 0.16, need: 6, res: { fulu: [60, 120], zhenfa: [30, 70] }, desc: '谷底有口倒扣的钟，敲不响' },
  { key: 'yunmeng', name: '云梦泽', lv: 4, days: 15, risk: 0.12, need: 6, res: { lingyao: [120, 220], qizhen: [0, 1] }, desc: '水汽太重，走三步就看不见同伴' },
  { key: 'jiuqu', name: '九曲洞天', lv: 6, days: 22, risk: 0.22, need: 8, res: { qizhen: [1, 2], qicai: [180, 320] }, desc: '九个洞口，只有一个是通的' },
  { key: 'luoxing', name: '落星海', lv: 7, days: 30, risk: 0.3, need: 10, res: { yaoshou: [260, 480], qizhen: [1, 3] }, desc: '沙里埋着烧黑的星屑，踩上去发烫' },
  { key: 'duanmai_yuan', name: '断脉源头', lv: 8, days: 34, risk: 0.34, need: 11, res: { zhenfa: [120, 240], qizhen: [2, 4] }, desc: '灵脉从这里断的。风里全是碎掉的灵气' },
];

/* ---------- 任务模板 ---------- */
export const MISSION_TEMPLATES = [
  { key: 'm1', name: '巡山', lv: 1, days: 3, need: 1, reward: { lingshi: [30, 60], gongxian: 4 }, desc: '沿山门走一圈，看看有没有兽迹' },
  { key: 'm2', name: '灵田翻土', lv: 1, days: 4, need: 1, reward: { lingzhi: [40, 80], gongxian: 3 }, desc: '杂役的日常，也是灵植的来源' },
  { key: 'm3', name: '护送货队', lv: 2, days: 6, need: 2, reward: { lingshi: [80, 150], liangshi: [60, 110], gongxian: 8 }, desc: '替落雁城的掌柜跑一趟邻镇' },
  { key: 'm4', name: '清剿妖兽', lv: 3, days: 8, need: 3, reward: { yaoshou: [60, 120], gongxian: 14 }, desc: '山脚有开了灵智的畜生伤人' },
  { key: 'm5', name: '镇守要道', lv: 4, days: 12, need: 4, reward: { lingshi: [200, 340], gongxian: 22 }, desc: '外门弟子才接得下的活' },
  { key: 'm6', name: '秘境引路', lv: 6, days: 18, need: 6, reward: { qizhen: [1, 2], qicai: [80, 160], gongxian: 36 }, desc: '替商盟带路，抽成不薄' },

  /* —— V1.8：山门接的活也该有高低远近，不该六年只跑那六趟 —— */
  { key: 'm7', name: '采药', lv: 1, days: 2, need: 1, reward: { lingyao: [30, 60], gongxian: 3 }, desc: '照着图谱上山，认得的才采' },
  { key: 'm8', name: '修渠', lv: 1, days: 5, need: 2, reward: { liangshi: [90, 160], gongxian: 5 }, desc: '把灵田的引水渠重新砌一遍' },
  { key: 'm9', name: '守夜', lv: 2, days: 3, need: 1, reward: { lingshi: [40, 80], gongxian: 4 }, desc: '山门外的火把要有人看着' },
  { key: 'm10', name: '送信', lv: 2, days: 4, need: 1, reward: { lingshi: [70, 120], gongxian: 6 }, desc: '一封要亲手交到落雁城的信' },
  { key: 'm11', name: '押镖', lv: 3, days: 9, need: 3, reward: { lingshi: [220, 380], gongxian: 16 }, desc: '商盟的货，走的是最险的那条路' },
  { key: 'm12', name: '驱邪', lv: 3, days: 7, need: 3, reward: { fulu: [40, 80], gongxian: 14, renown: 4 }, desc: '村里说夜里有人敲门，开门没人' },
  { key: 'm13', name: '布阵', lv: 4, days: 10, need: 4, reward: { zhenfa: [60, 110], gongxian: 20 }, desc: '替别家宗门外围补一道阵' },
  { key: 'm14', name: '论道', lv: 5, days: 8, need: 2, reward: { lingshi: [180, 320], gongxian: 24, renown: 8 }, desc: '替宗门去赴一场小会，说话要有分寸' },
  { key: 'm15', name: '斩妖', lv: 5, days: 13, need: 4, reward: { yaoshou: [180, 320], gongxian: 28 }, desc: '一头开了灵智的畜生，占了一条道' },
  { key: 'm16', name: '寻脉', lv: 6, days: 20, need: 5, reward: { kuangshi: [300, 520], zhenfa: [40, 90], gongxian: 34 }, desc: '顺着断脉往北摸，看能不能接上一段' },
  { key: 'm17', name: '镇守', lv: 7, days: 24, need: 6, reward: { lingshi: [600, 1000], gongxian: 46, renown: 10 }, desc: '替商盟守一处货栈，一守三个月' },
  { key: 'm18', name: '访旧', lv: 7, days: 21, need: 3, reward: { qizhen: [1, 2], gongxian: 42 }, desc: '去某处废墟找一个故人的下落' },
];

/* ---------- 外部势力 ---------- */
export const FACTIONS = [
  { key: 'tianshu', name: '天枢剑宗', tone: '规矩、敬语，暗含倨傲', desc: '正道之首，需要一个“秩序”的代言人' },
  { key: 'xuanyin', name: '玄阴教', tone: '绵软、爱用反问', desc: '魔道大宗，需要一个“诱惑”的来源' },
  { key: 'shangmeng', name: '万宝商盟', tone: '开口先谈价钱', desc: '商盟需要一个“价格”的裁判' },
];

/* ---------- 结局 ---------- */
export const ENDINGS = {
  yirendedao: { name: '一人得道', text: '道印补全，你踏云而去。身后宗门的灯火一夜暗了三成——弟子们的境界齐齐跌落一层，却无人怨你。' },
  wanggu: { name: '万古仙宗', text: '你把道印留在问天台上。飞升之门自此关闭，可宗门还在，灯还亮着，来投的孩子一年比一年多。' },
  qinzhuan: { name: '亲传承道', text: '你把选择交给了亲传弟子。他沉默了很久，然后接过了道印。此后的路，由他走。' },
};

/* ---------- 随机事件池 ----------
 * V1.8 起迁至 content.js：内容会长，规则会改，混在一处改文案要读两千行逻辑。
 * 这里保留同名导出，老引用不必改。
 */
export { RANDOM_EVENTS, ACHIEVEMENTS, AMBITIONS, AMB_BY_KEY, BOND_KINDS, YEARLY } from './content.js';

/* ---------- 功法残页与典籍（藏经阁抽取） ---------- */
export const TECH_POOL_BY_GRADE = TECHNIQUES.reduce((acc, t) => {
  (acc[t.grade] = acc[t.grade] || []).push(t.key);
  return acc;
}, {});

/* ---------- 姓名库 ---------- */
export const SURNAMES = '赵钱孙李周吴郑王冯陈褚卫蒋沈韩杨朱秦尤许何吕施张孔曹严华金魏陶姜谢邹喻柏水窦章云苏潘葛奚范彭郎鲁韦昌马苗凤花方俞任袁柳'.split('');
export const GIVEN_1 = '清风明玄元始无相虚怀若谷怀瑾握瑜知白守黑凌霄承影照野听雪拾光望舒'.split('');
export const GIVEN_2 = '子墨尘生然之远山行舟阑夜歌书剑川岳岚溪桥松月'.split('');

/* ---------- 命名弟子背景 ---------- */
export const NAMED_BACKGROUNDS = [
  { key: 'yaotong', name: '药童', tag: '出身', desc: '自小在药炉边长大，认得每一种草的脾气' },
  { key: 'liehu', name: '猎户之子', tag: '出身', desc: '进山比进院子熟，箭法比剑法好' },
  { key: 'zuichen', name: '罪臣之后', tag: '出身', desc: '姓是真的，来历是假的' },
  { key: 'yaozu', name: '妖族混血', tag: '出身', desc: '耳朵比常人尖一点，从不让人碰后颈' },
  { key: 'jueyuan', name: '天生绝脉', tag: '缺陷', desc: '经脉断了两处，修炼比旁人慢一倍' },
  { key: 'queshan', name: '缺一魂', tag: '缺陷', desc: '记不住昨天的事，却记得住每一句口诀' },
  { key: 'buyan', name: '不能言语', tag: '缺陷', desc: '从未开口，写的字却极好' },
  { key: 'shengzhi', name: '生而知之', tag: '天赋', desc: '三岁能背经文，五岁问倒了教习' },
  { key: 'mengqian', name: '梦见前身', tag: '天赋', desc: '常说自己死过一次，说得出细节' },
  { key: 'chuming', name: '旧宗除名', tag: '际遇', desc: '被逐出过一次山门，不愿提为什么' },
  { key: 'mimi', name: '带着秘密来投', tag: '际遇', desc: '包袱里有个从不打开的木匣' },
];

/* ---------- 招收 ---------- */
/* 门派不设人数上限：人来人往靠粮秣与资源自然调节，不靠一道名额门槛。 */
/* 每两年（720 日）山门大开一次，按资质分流；祖师亦可随时亲自开山收徒。 */
export const RECRUIT = {
  servant: { name: '杂役', cost: { liangshi: 60 }, desc: '做粗活、跑腿、守山门；不占修炼位，也不出战' },
  formal: { name: '正式弟子', cost: { lingshi: 260, liangshi: 80 }, desc: '查验根骨后入门，可修炼、可出战、可转职' },
  /* 批量开山：入门费默认不收（政策里可开），只靠每日口粮形成供养压力。
     为什么默认不收：一百人一批，若按人收入门费，两批就能把粮仓抽干，
     扩张反而被自己的收费卡死。供养压力放在每日口粮上更自然。 */
  batch: {
    /* 山门大开：每 900 日（两年半）一次，60~100 人。
       旧值 720 日 100~200 人，会让宗门在被玩家记住之前就变成一张表格。 */
    interval: 900,
    min: 60,
    max: 100,             // 硬边界，声望只影响落在区间里的位置
    /* 主判据：根骨 mul ≥ 此值入正式，其余入杂役（三灵根 1.0 及以上） */
    formalRootMul: 1.0,
    /* 两端夹逼：同批总会出现"一个达标的都没有"或"过半达标"的极端，
       夹在区间内保证每一批都有正式也有杂役，读起来才像开山收徒。
       上界放到 0.55：三灵根以上约占四成半，夹得太紧就变成比例说了算、资质说了不算了。 */
    formalMin: 0.22,
    formalMax: 0.55,
    /* 入门费（默认不启用，由政策 settings.recruitFee 打开） */
    fee: { liangshi: 2.4 },
    formalFee: { lingshi: 6 },
    /* 声望加权：声望到 2400 时来人的下界抬到区间中段，上界不动 */
    renownFull: 2400,
  },
  /* 祖师亲收：不受两年之限，随叫随收 */
  manual: {
    max: 200,             // 单次上限，防止一次收入上万
    costPerHead: { liangshi: 3 },
    formalCostPerHead: { lingshi: 8 },
  },
};

/* ---------- 亲传（第九步） ----------
 * 名额不设上限：够格就册，册不册由祖师定。
 * 养不养得起是经济问题（俸禄），不是名额问题。
 */
export const HEIR = {
  minRoot: 1.3,          // 双灵根起。天赋是门票，不是保证
  maxDemon: 70,          // 心魔失控者先静心
  stipend: { lingshi: 96 },   // 每位亲传每年俸禄，政策里可关
  bonus: { gain: 0.01, renown: 3 }, // 每位在册亲传给全宗的修炼/声望加成
  /* 候册排序权重：门槛看天赋，先后看综合分 */
  score: { root: 40, phys: 12, gongxian: 1.2, loyalty: 0.2, mind: 0.3 },
};

/* ---------- 弟子阁 ----------
 * 阁老席位随山门层数开；人不够时按阶梯降格任职，绝不空转。
 */
/* ---------- 文牍与在办 ----------
 *
 * 真实宗门的掌门不是"点一下立刻生效"的许愿机：
 * 旨意要交到当值阁老手上，承办有工期，办完才有回话。
 * 阁中同时能推的事有人手上限，超出的只能排在后面 —— 这就是积压。
 *
 * 积压不是惩罚，是提示：该提拔执事了，或者该少管些闲事。
 */
export const ORDERS = {
  kinds: {
    enshrine: { days: 10, title: '册封礼', area: 'seat', need: 1 },
    build:    { days: 24, title: '营建',   area: 'build', need: 2 },
    convert:  { days: 6,  title: '转职',   area: 'turn', need: 1 },
    recruit:  { days: 15, title: '开山收徒', area: 'recruit', need: 2 },
  },
  /* 阁中并行办几件：底数 + 每名阁老 */
  base: 2,
  perElder: 1,
  max: 14,
  /* 每积压一件，工期顺延几日 */
  backlogDelay: 2,
  /* 积压到几件开始提醒 */
  warn: 3,
};

export const ELDER = {
  base: 3,
  perLayers: 2,          // 每开 2 层加 1 席
  max: 12,
  rotateDays: 120,       // 轮值周期
  tiers: [               // 递补阶梯：第 1 档起，效力递减
    { step: 9, name: '亲传', eff: 1 },
    { step: 8, name: '核心', eff: 1 },
    { step: 7, name: '内门（降格）', eff: 0.8 },
  ],
  quorum: 1,             // 法定人数：至少一名阁老在任才叫"阁中有主"
  idleMul: 3,            // 无阁老时办事周期拉长倍数（变慢，但不停办）
};

/* ---------- 破天阁自决范围 ----------
 * 祖师只留五件：亲传册封、开山收徒、政策、重大异动、处决流放。
 * 其余全部交阁中按策自办，只在待处理里报备一行。
 * log 是宗门史里的题头，报备从这里归拢，不另存副本。
 */
export const AREAS = [
  { key: 'seat', name: '补缺', log: '破天阁·补缺', desc: '席位空缺时由阁议推举' },
  { key: 'recruit', name: '招揽', log: '破天阁·招揽', desc: '杂役不足时自行招收' },
  { key: 'exam', name: '选拔', log: '破天阁·选拔', desc: '第三步弟子每季开考一次，落选者留级再考' },
  { key: 'heal', name: '疗养', log: '破天阁·疗养', desc: '伤者康复后归队' },
  { key: 'assign', name: '分派', log: '破天阁·分派', desc: '闲置弟子按例接任务' },
  { key: 'build', name: '营建', log: '破天阁·营建', desc: '库房有余时排期营建' },
  { key: 'turn', name: '转职', log: '破天阁·转职', desc: '晋升无望的老弟子转任执事' },
  { key: 'punish', name: '刑赏', log: '破天阁·刑赏', desc: '门规小过由阁中处置' },
  { key: 'prod', name: '排产', log: '破天阁·排产', desc: '灵田与工坊按例开工' },
];
export const AREA_BY_KEY = Object.fromEntries(AREAS.map((a) => [a.key, a]));

/* ---------- 道号 ---------- */
export const DAOHAO_HEAD = ['玄', '清', '虚', '云', '无', '太', '守', '明', '静', '长'];
export const DAOHAO_BODY = ['真', '微', '一', '元', '素', '和', '寂', '照', '朴', '冲'];
export const DAOHAO_TAIL = ['子', '道人', '真人', '上人', '散人'];
/* 道号是内门以上的体面，第七步起才赐 */
export const DAOHAO_MIN_STEP = 7;
