/* 破天宗 · 引擎层
 * 所有玩法结算集中在此，UI 只负责渲染与调用。
 */
import {
  VERSION, REALMS, REALM_MAX, SERVANT_REALM_CAP, STEPS, SPIRIT_ROOTS, PHYSIQUES,
  TECHNIQUES, TECH_BY_KEY, RESOURCES, RES_BY_KEY, FACILITIES, INSTITUTIONS, LAYERS,
  REGIONS, MISSION_TEMPLATES, RANDOM_EVENTS, ENDINGS, FACTIONS, SURNAMES, GIVEN_1, GIVEN_2,
  NAMED_BACKGROUNDS, OFFLINE_CAP_DAYS, RECRUIT, HEIR, ELDER, AREAS, AREA_BY_KEY,
  DAOHAO_HEAD, DAOHAO_BODY, DAOHAO_TAIL, DAOHAO_MIN_STEP, ORDERS,
  ECON, BUILD, EXAM, EVENT,
  AMBITIONS, AMB_BY_KEY, BOND_KINDS, ACHIEVEMENTS, YEARLY } from './config.js';
import { STORY_NODES, STORY_BY_ID } from './story.js';

/* ---------- 小工具 ---------- */
export const rnd = (a, b) => a + Math.random() * (b - a);
export const ri = (a, b) => Math.floor(rnd(a, b + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/* 灵根与体质是定表，每次 find 扫一遍是纯浪费，做成查找表 */
const ROOT_BY_KEY = Object.fromEntries(SPIRIT_ROOTS.map((r) => [r.key, r]));
const PHYS_BY_KEY = Object.fromEntries(PHYSIQUES.map((p) => [p.key, p]));
export function weighted(arr, key = 'w') {
  const total = arr.reduce((s, x) => s + (x[key] ?? 1), 0);
  let r = Math.random() * total;
  for (const x of arr) { r -= (x[key] ?? 1); if (r <= 0) return x; }
  return arr[arr.length - 1];
}
const emptyRes = () => Object.fromEntries(RESOURCES.map((r) => [r.key, 0]));

/* ---------- 姓名 ---------- */
export function genName(surname, generation) {
  const s = surname || pick(SURNAMES);
  /* 字辈：同一批弟子共用一个中间字，读起来像同门 */
  const g = generation || pick(GIVEN_1);
  return Math.random() < 0.62 ? s + g + pick(GIVEN_2) : s + g;
}

/* 道号：内门以上的体面，第七步起才有 */
export function genDaohao() {
  return pick(DAOHAO_HEAD) + pick(DAOHAO_BODY) + pick(DAOHAO_TAIL);
}

/* ---------- 弟子工厂 ---------- */
let uid = Date.now() % 100000;
const nextId = () => ++uid;

function makeDisciple(kind, opts = {}) {
  const isNamed = kind === 'named';
  /* rare：天资拔高，用于天才与亲传候选 */
  const root = opts.rootKey
    ? (SPIRIT_ROOTS.find((r) => r.key === opts.rootKey) || weighted(SPIRIT_ROOTS))
    : opts.rare
      ? weighted(SPIRIT_ROOTS.filter((r) => r.mul >= 1.3))
      : weighted(SPIRIT_ROOTS);
  const phys = weighted(PHYSIQUES);
  let type = kind === 'servant' || kind === 'servant_std' ? 'servant' : 'formal';
  if (kind === 'genius') type = 'formal';
  if (opts.type) type = opts.type;
  const realm = opts.realm || (type === 'servant' ? ri(1, 3) : ri(4, 5));
  const step = opts.step != null ? opts.step : (type === 'servant' ? 0 : (realm <= 4 ? 1 : realm <= 6 ? 2 : 3));
  const bg = isNamed ? pick(NAMED_BACKGROUNDS) : null;
  const d = {
    id: nextId(),
    name: opts.name || genName(opts.surname, opts.generation),
    /* 道号不是名字，是身份：第七步（内门）以上才有，可被祖师另行赐下 */
    daohao: opts.daohao !== undefined ? opts.daohao
      : (type !== 'servant' && step >= DAOHAO_MIN_STEP ? genDaohao() : null),
    type,
    named: isNamed,
    bg: bg ? bg.key : null,
    bgName: bg ? bg.name : null,
    star: type === 'servant' ? 1 : 0,
    step,
    realm,
    root: root.key,
    phys: phys.key,
    tech: type === 'servant' ? null : 'fan_juqi',
    prog: 0,
    demon: ri(0, 8),
    loyalty: ri(55, 82),
    age: type === 'servant' ? ri(14, 30) : ri(12, 22),
    life: 0,
    state: 'cultivate',
    injDays: 0,
    gongxian: 0,
    tries3: 0,
    passed4: false,
    /* V1.8：志向与宗内关系。rel 存 { [id]: { v, k, day } } */
    rel: {},
    ambition: opts.ambition || weighted(AMBITIONS).key,
    loveBonus: 0,
    rivalMal: 0,
    history: [],
    joinedDay: 0,
  };
  d.life = baseLife(d);
  return d;
}

function baseLife(d) {
  const r = REALMS[clamp(d.realm, 1, REALM_MAX) - 1];
  return r.life + 45 + ri(0, 25);
}

/* =========================================================
 * Game
 * ========================================================= */
export class Game {
  constructor(save, hooks = {}) {
    this.save = save;
    this.hooks = hooks; // { onMsg, onStory, onDirty, onLog, modules }
    this._msgQueue = [];
    this._grp = null;
    this._idx = null;
    this._maxStep = null;
    this._heirN = null;
    this._sm = null;
    this._smKey = null;
    this.mod = Object.assign(
      { battle: true, rank: true, prod: true, story: true, world: true, tasks: true, org: true },
      hooks.modules || {}
    );
  }

  /* 全服开关：关闭的模块入口隐藏、相关结算暂停，数据不动 */
  setModules(m) { Object.assign(this.mod, m || {}); }
  modOpen(k) { return this.mod[k] !== false; }
  _log(module, action, detail) {
    this.hooks.onLog && this.hooks.onLog(module, action, detail || {});
  }

  /* ---------- 建宗 ---------- */
  static create({ sectName, founderName, slot }) {
    const save = {
      v: VERSION,
      slot,
      revision: 1,
      day: 0,
      sect: { name: sectName, founder: founderName, renown: 0, fortune: 0, stage: 1, speed: 1 },
      res: Object.assign(emptyRes(), { lingshi: 800, liangshi: ECON.startGrain, lingzhi: 120, lingyao: 60, danyao: 40, qicai: 40, fulu: 20, zhenfa: 10, yaoshou: 0, kuangshi: 60, qizhen: 1 }),
      fac: { lingtian: 1, gongfang: 0, juling: 0, xunshan: 0, zangjing: 0 },
      layers: 1,
      disciples: [],
      posts: { dizige: [null, null, null], hufatang: [null, null, null], zhanglaohui: [null, null, null] },
      missions: [],
      expeditions: [],
      story: { done: [], pending: [], log: [] },
      relations: { tianshu: 0, xuanyin: 0, shangmeng: 0 },
      battle: { atk: [], def: [], reports: [], lastChallenge: -999 },
      flags: {},
      stats: { recruited: 0, broke: 0, wins: 0, losses: 0, peakStep: 1, promoted: 0, beasts: 0 },
      /* V1.8：成就簿；年例刻度（论道大会 / 拍卖会） */
      ach: [],
      yearly: { assemblyLast: 0, auctionLast: 0, auctionDay: 0, bestRank: null },
      settings: { autoBreak: true, autoRecruit: true, sound: false, recruitFee: false, heirStipend: true },
      /* V1.4：破天阁施政策略（宽纵 / 均衡 / 严苛）与自决范围 */
      policy: {
        stance: 'balanced',
        areas: Object.fromEntries(AREAS.map((a) => [a.key, true])),
        recruit: { minRoot: 'fan' },
        laws: { morning: true, curfew: false, bounty: false },
      },
      /* 待处理的已读/暂缓状态（事项本身由状态推导，不落冗余副本） */
      matterState: { snooze: {}, seen: {}, seenDay: 0 },
      news: [],
      createdAt: Date.now(),
      lastTick: Date.now(),
    };
    const g = new Game(save);
    g.seedDisciples();
    g._openingScene();
    return g;
  }

  /* ---------- 开局叙事 ----------
   * 原文案说"开宗立派"，可存档里一上来就是四十六人、两名第八步、两席阁老 ——
   * 玩家点"开宗"，接手的却是一座已经运转多年的宗门，这是文案与系统的互相拆台。
   * 两条路里选一条说得通的：新宗只有三五人（玩家要的"各层级都有一点"就满足不了），
   * 或者承认这是第二代 —— 你继承的是前任祖师的摊子，第八步是前代遗老。
   * 取后者：既保住了开局建制的完整，也给了"第八步顶在天花板上"一个说法。
   */
  _openingScene() {
    const s = this.save;
    s.sect.gen = 2;
    const old = this.formal().filter((d) => d.step >= 7);
    for (const d of old) {
      d.legacy = true;
      d.age = Math.max(d.age, 90);
      d.loyalty = clamp(d.loyalty + 8, 0, 100);
    }
    s.story = s.story || { done: [], pending: [], log: [] };
    s.story.log.unshift({
      kind: 'story', title: '接掌', label: '继任',
      result: '前任祖师坐化于问天台，道印落在你手里。阁中还在按旧例点卯，'
        + `两位第八步的老弟子守在殿外 —— 他们是前代的人，先帝的臣。`,
      day: 0, by: '祖师',
    });
    s.flags.gen2 = true;
  }

  /* ---------- 基础存取 ---------- */
  get s() { return this.save; }

  /* ---------- 开宗铺底 ----------
   * 新宗不能是空山：一到八步每一档都有人，第一次选拔、第一次任务都有人可用。
   * 第九步故意留空 —— 亲传只能祖师亲册，开局就送，册封这个动作就没意义了。
   */
  seedDisciples() {
    const s = this.save;
    if (s.disciples.length) return;
    /* 人数按境界倒着递减，越往上越少，看得出宗门是有建制的 */
    const plan = [
      { step: 1, n: 12 },
      { step: 2, n: 8 },
      { step: 3, n: 6 },
      { step: 4, n: 4 },
      { step: 5, n: 3 },
      { step: 6, n: 2 },
      { step: 7, n: 1 },
      { step: 8, n: 2 },
    ];
    for (const p of plan) {
      const si = STEPS[p.step - 1];
      for (let i = 0; i < p.n; i++) {
        /* 同档里修为有高有低，不要一水儿贴着下界 */
        const realm = clamp(ri(si.realmFrom, si.realmTo), 1, REALM_MAX);
        const d = makeDisciple('formal', { type: 'formal', realm, step: p.step });
        d.age = 14 + (p.step - 1) * 4 + ri(0, 12);
        d.life = baseLife(d);
        /* 起步的人忠诚略高，避免开局就有人跑 */
        d.loyalty = ri(60, 86);
        this.pushDisciple(d);
      }
    }
    /* 杂役：粗活总得有人干，八个够撑起灵田与工坊 */
    for (let i = 0; i < 8; i++) {
      const d = makeDisciple('servant', { type: 'servant' });
      d.age = ri(14, 32);
      d.life = baseLife(d);
      d.loyalty = ri(60, 86);
      this.pushDisciple(d);
    }
    /* 阁老先落两席：两名第八步正好填上，第一天阁中就能议事 */
    const seats = this._ensureSeats();
    let put = 0;
    for (const d of this.formal()) {
      if (put >= seats.length - 1) break;
      if (d.step !== 8) continue;
      seats[put] = d.id;
      d.state = 'post';
      put++;
    }
    this._touchDisc();
  }

  realmInfo(d) { return REALMS[clamp(d.realm, 1, REALM_MAX) - 1]; }
  need(d) { return this.realmInfo(d).need; }
  stepInfo(step) { return STEPS[clamp(step, 1, 9) - 1]; }
  stepTitle(d) { return d.type === 'servant' ? `${d.star}星杂役` : this.stepInfo(d.step).title; }
  rootOf(d) { return ROOT_BY_KEY[d.root] || SPIRIT_ROOTS[0]; }
  physOf(d) { return PHYS_BY_KEY[d.phys] || PHYSIQUES[0]; }
  techOf(d) { return d.tech ? TECH_BY_KEY[d.tech] : null; }

  /* 分组与索引：弟子可达数千，每次 filter/find 都是全表扫，必须缓存。
   * 任何增删弟子都必须调 _touchDisc()，否则缓存会指到已删的人身上。
   * 亲传人数也在每日修炼里被读，同样要缓存，否则 O(n²)。 */
  _touchDisc() { this._grp = null; this._idx = null; this._maxStep = null; this._heirN = null; }
  _groups() {
    if (this._grp) return this._grp;
    const formal = [], servant = [], staff = [];
    for (const d of this.save.disciples) {
      if (d.type === 'formal') formal.push(d);
      else if (d.type === 'servant') servant.push(d);
      else if (d.type === 'staff') staff.push(d);
    }
    this._grp = { formal, servant, staff };
    return this._grp;
  }
  _index() {
    if (this._idx) return this._idx;
    const m = new Map();
    for (const d of this.save.disciples) m.set(d.id, d);
    this._idx = m;
    return m;
  }
  /* 返回内部数组的副本再排序，避免调用方 sort 污染缓存 */
  formal() { return this._groups().formal; }
  servants() { return this._groups().servant; }
  staff() { return this._groups().staff; }
  byId(id) { return this._index().get(id) || null; }
  maxStep() {
    if (this._maxStep == null) {
      let m = 0;
      for (const d of this._groups().formal) if (d.step > m) m = d.step;
      this._maxStep = m;
    }
    return this._maxStep;
  }

  /* ---------- 消息 ---------- */
  msg(text, type = 'info') {
    this._msgQueue.push({ text, type, day: this.save.day });
    if (this._msgQueue.length > 40) this._msgQueue.shift();
    /* 持久化一份，供消息中心跨端查看（不弹窗） */
    this.save.news = this.save.news || [];
    this.save.news.unshift({ text, type, day: this.save.day });
    if (this.save.news.length > 80) this.save.news.pop();
    this.hooks.onMsg && this.hooks.onMsg(text, type);
  }
  drainMsgs() { const q = this._msgQueue.slice(); this._msgQueue.length = 0; return q; }

  /* ---------- 施政策略 ---------- */
  policy() {
    return this.save.policy || { stance: 'balanced', areas: {}, recruit: {}, laws: {} };
  }
  stance() { return this.policy().stance || 'balanced'; }
  law(k) { const l = this.policy().laws || {}; return !!l[k]; }
  /* 三档倾向对修炼、产出、突破、忠诚、心魔的乘数/增量。
   * 每日每弟子都要读它，按档位缓存一份，别在循环里反复建对象。 */
  stanceMul() {
    const st = this.stance();
    if (this._sm && this._smKey === st) return this._sm;
    const table = {
      lenient: { gain: 0.97, prod: 0.94, break_: 0.0, loyalty: 0.02, demon: 0.94, name: '宽纵' },
      balanced: { gain: 1, prod: 1, break_: 0, loyalty: 0, demon: 1, name: '均衡' },
      strict: { gain: 1.05, prod: 1.08, break_: 0.01, loyalty: -0.02, demon: 1.08, name: '严苛' },
    };
    this._smKey = st;
    this._sm = table[st] || table.balanced;
    return this._sm;
  }
  setPolicy(patch) {
    const p = this.policy();
    this.save.policy = {
      stance: patch.stance || p.stance || 'balanced',
      areas: Object.assign(Object.fromEntries(AREAS.map((a) => [a.key, true])), p.areas, patch.areas || {}),
      recruit: Object.assign({ minRoot: 'fan' }, p.recruit, patch.recruit || {}),
      laws: Object.assign({ morning: true, curfew: false, bounty: false }, p.laws, patch.laws || {}),
    };
    this.save.policy.updatedAt = Date.now();
    this.hooks.onDirty && this.hooks.onDirty();
    return this.save.policy;
  }
  /* 宗门史留痕：自决与批复都要可追溯到事由、处置与结果 */
  chronicle(kind, title, label, result, extra) {
    const s = this.save;
    s.story = s.story || { done: [], pending: [], log: [] };
    s.story.log.unshift(Object.assign({
      kind, title, label, result, day: s.day, by: kind === 'auto' ? '破天阁' : '祖师',
    }, extra || {}));
    if (s.story.log.length > 240) s.story.log.length = 240;
  }

  /* ---------- 资源与通用数值 ---------- */
  addRes(delta) {
    for (const [k, v] of Object.entries(delta || {})) {
      if (!(k in this.save.res)) continue;
      this.save.res[k] = Math.max(0, +(this.save.res[k] + v).toFixed(2));
    }
  }
  addRenown(v) { this.save.sect.renown = Math.max(0, (this.save.sect.renown || 0) + v); }
  get renown() { return this.save.sect.renown || 0; }
  addFortune(v) { this.save.sect.fortune = clamp(this.save.sect.fortune + v, -100, 100); }
  addRelation(k, v) { this.save.relations[k] = clamp((this.save.relations[k] || 0) + v, -5, 5); }
  loyaltyAll(v) { for (const d of this.save.disciples) d.loyalty = clamp(d.loyalty + v, 0, 100); }
  hurt(n) {
    const pool = this.formal().filter((d) => d.state !== 'injured');
    for (let i = 0; i < n && pool.length; i++) {
      const d = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
      d.state = 'injured';
      d.injDays = ri(10, 40);
      this.note(d, `负伤，卧榻${d.injDays}日。`);
      d.loyalty = clamp(d.loyalty - 3, 0, 100);
    }
  }
  calmWorst(v) {
    const worst = this.formal().slice().sort((a, b) => b.demon - a.demon)[0];
    if (worst) worst.demon = clamp(worst.demon - v, 0, 100);
  }

  /* ---------- 招收 ----------
   * 门派不设名额上限：来多少人由粮秣与资源自然调节。
   * 招收分三路：两年一次的开山（自动、上百人）、祖师亲收（随时、可指定数量与赐名）、
   * 以及阁中零星补人（自治）。三条路都走 pushDisciple，保证计数与统计一致。
   */
  cap() { return Infinity; }

  pushDisciple(d) {
    d.joinedDay = this.save.day;
    this.save.disciples.push(d);
    this.save.stats.recruited++;
    this._touchDisc();
    /* 进门就有人认得他：同乡、同批、同门，先结下几条 */
    this._seedBonds(d);
    this.note(d, `入山门，为${d.type === 'servant' ? '杂役' : '记名弟子'}。`);
    return d;
  }

  /* 列传：每个人留一句话的余地。
   * 只留最近十条 —— 一千人的履历全存下来，存档会变成一本没人读的族谱。 */
  note(d, text) {
    if (!d) return;
    if (!Array.isArray(d.history)) d.history = [];
    d.history.push({ day: this.save.day, t: text });
    if (d.history.length > 8) d.history.splice(0, d.history.length - 8);
  }

  addDisciple(kind = 'servant', opts) {
    return this.pushDisciple(makeDisciple(kind, opts));
  }

  /* 一次开山：先抽根骨，再按资质分流 —— 资质是主判据，比例只做两端夹逼。
   * 自动开山的人数区间（60~100）由调用方按 RECRUIT.batch.min/max 决定；
   * 祖师亲收则只受 RECRUIT.manual.max 约束 —— 两件事不该共用一套上下限。 */
  recruitBatch({ count = 120, surname = '', generation = '', log = true } = {}) {
    const s = this.save;
    const cfg = RECRUIT.batch;
    const out = { ok: true, total: 0, formal: 0, servant: 0, cost: {}, asked: 0, trimmed: 0 };

    const ask = clamp(Math.round(count), 1, RECRUIT.manual.max);
    out.asked = ask;

    const feeOn = s.settings.recruitFee === true;
    let real = ask;
    if (feeOn) {
      const per = cfg.fee.liangshi || 0;
      const afford = per > 0 ? Math.floor((s.res.liangshi || 0) / per) : ask;
      if (afford <= 0) return { ok: false, msg: '粮秣不足，开不了山门', ...out };
      if (afford < ask) out.trimmed = ask - afford;
      real = Math.min(ask, afford);
    }
    out.real = real;
    const n = real;

    /* 同批弟子一个姓、一个字辈，读起来像同门 */
    const batch = [];
    for (let i = 0; i < n; i++) {
      batch.push(makeDisciple('formal', { surname: surname || undefined, generation: generation || undefined }));
    }

    /* 资质分流：根骨达门槛的入正式，这是主判据 */
    const thr = cfg.formalRootMul;
    let fm = batch.filter((d) => this.rootOf(d).mul >= thr);
    let sv = batch.filter((d) => this.rootOf(d).mul < thr);

    /* 两端夹逼：整批全杂役或整批全天才都不像话，夹住才有"开山收徒"的样子 */
    const lo = Math.ceil(n * cfg.formalMin);
    const hi = Math.floor(n * cfg.formalMax);
    if (fm.length < lo && sv.length) {
      sv.sort((a, b) => this.rootOf(b).mul - this.rootOf(a).mul);
      fm = fm.concat(sv.splice(0, Math.min(lo - fm.length, sv.length)));
    } else if (fm.length > hi) {
      fm.sort((a, b) => this.rootOf(a).mul - this.rootOf(b).mul);
      sv = sv.concat(fm.splice(0, fm.length - hi));
    }

    /* 落档：入杂役的要真的改身份，不只是换个标签 */
    for (const d of sv) {
      d.type = 'servant';
      d.step = 0;
      d.star = 1;
      d.tech = null;
      d.daohao = null;
      d.realm = clamp(d.realm, 1, SERVANT_REALM_CAP);
      d.state = 'cultivate';
    }

    for (const d of batch) this.pushDisciple(d);
    out.formal = fm.length;
    out.servant = sv.length;
    out.total = batch.length;
    out.ratio = batch.length ? +(fm.length / batch.length).toFixed(2) : 0;

    if (feeOn && out.total) {
      const per = cfg.fee.liangshi || 0;
      const fp = cfg.formalFee.lingshi || 0;
      s.res.liangshi = Math.max(0, (s.res.liangshi || 0) - per * out.total);
      s.res.lingshi = Math.max(0, (s.res.lingshi || 0) - fp * out.formal);
      out.cost.liangshi = +(per * out.total).toFixed(1);
      out.cost.lingshi = +(fp * out.formal).toFixed(1);
    }

    if (log && out.total) {
      this.chronicle('recruit', '山门大开', `${out.formal} 正 · ${out.servant} 役`,
        `${surname ? `${surname}氏` : '四方'}来投 ${out.total} 人，验根骨后 ${out.formal} 人入正式、${out.servant} 人入杂役。`);
      this.msg(`山门大开：收 ${out.total} 人（正式 ${out.formal} · 杂役 ${out.servant}）`, 'good');
    }
    return out;
  }

  /* 赐名 / 赐道号：祖师可给任何弟子改名，记入宗门史，并带一点人情数值。
   * input 既接受字符串（旧调用只改名），也接受 { name, daohao }。
   * 道号是内门以上的体面，第七步起才赐；名字谁都可以改。 */
  renameDisciple(id, input) {
    const d = this.byId(id);
    if (!d) return { ok: false, msg: '查无此人' };
    const patch = typeof input === 'string' ? { name: input } : (input || {});
    const name = patch.name != null ? String(patch.name).trim().slice(0, 12) : '';
    const daohao = patch.daohao != null ? String(patch.daohao).trim().slice(0, 12) : '';
    if (!name && !daohao) return { ok: false, msg: '名字与道号不能都空着' };
    const canDaohao = d.step >= DAOHAO_MIN_STEP || d.type === 'staff';
    if (daohao && !canDaohao) return { ok: false, msg: `道号是内门以上的体面，需第 ${DAOHAO_MIN_STEP} 步` };

    const from = { name: d.name, daohao: d.daohao || null };
    const changed = [];
    if (name && name !== d.name) { changed.push(`名「${from.name}」改「${name}」`); d.name = name; }
    if (daohao && daohao !== (d.daohao || '')) { changed.push(`号「${from.daohao || '无'}」改「${daohao}」`); d.daohao = daohao; }
    if (!changed.length) return { ok: false, msg: '名号未变' };

    /* 赐名是恩典：忠诚与声望各加一点，名正而言顺 */
    d.renamed = (d.renamed || 0) + 1;
    d.loyalty = clamp(d.loyalty + 4, 0, 100);
    this.addRenown(2);
    this.chronicle('rename', '祖师赐名', `${d.name}${d.daohao ? ` · ${d.daohao}` : ''}`,
      `祖师亲笔，为${this.stepTitle(d)}${from.name}赐：${changed.join('，')}。`);
    this.msg(`${from.name} 已赐${name ? `名「${name}」` : `道号「${daohao}」`}。`, 'good');
    return { ok: true, msg: `${from.name} → ${d.name}`, from, to: { name: d.name, daohao: d.daohao } };
  }

  /* 抽一个道号给界面用，祖师可以改，也可以直接采纳 */
  rollDaohao() { return genDaohao(); }

  /* ---------- 修炼速率 ---------- */
  envMul() {
    const f = this.save.fac;
    return 1 + this.save.layers * 0.12 + (f.juling || 0) * 0.18 + (f.lingtian || 0) * 0.04 + (this.save.flags.veinOpen ? 0.25 : 0);
  }
  gainPerDay(d) {
    const base = d.type === 'servant' ? 3.2 : 6.0;
    const t = this.techOf(d);
    const techMul = t ? t.cult : 0.85;
    const dq = clamp(1 - d.demon / 220, 0.35, 1);
    const slow = this.save.flags.slowUntil && this.save.day < this.save.flags.slowUntil ? 0.5 : 1;
    const sm = this.stanceMul();
    const lawMul = this.law('morning') ? 1.04 : 1;
    const amb = this.ambOf(d);
    return base * this.rootOf(d).mul * this.physOf(d).mul * techMul * this.envMul() * dq * slow * sm.gain * lawMul
      * (0.9 + REALMS[d.realm - 1].i * 0.02) * this.heirBonus()
      * (amb ? amb.gain : 1)                        // 志向自带的快慢
      * (1 + (d.loveBonus || 0))                    // 道侣同修
      * this._ambStats()._jiaoMul                   // 教习带弟子
      * (1 + (this.save.flags.gainBonus || 0));     // 一次性机缘的永久加成
  }

  /* ---------- 战力 ---------- */
  power(d) {
    const r = this.realmInfo(d);
    const t = this.techOf(d);
    const stepBonus = 1 + (d.step || 0) * 0.05;
    const amb = this.ambOf(d);
    return Math.round(r.atk * this.rootOf(d).mul * this.physOf(d).mul * (t ? 1 + t.atk : 1) * stepBonus
      * (1 - d.demon / 400) * (d.type === 'staff' ? 1.1 : 1) * (d.guard && d.step === 9 ? 1.15 : 1)
      * (amb && amb.power ? amb.power : 1));
  }
  teamPower(ids) {
    const list = ids ? ids.map((i) => this.byId(i)).filter(Boolean) : this.formal();
    return list.reduce((s, d) => s + this.power(d), 0);
  }

  /* ---------- 时间推进 ---------- */
  advance(days, { silent = false } = {}) {
    /* 时间以「日」结算，但步长可以小于一天。
       慢速档一次只推进 0.125 日，必须先攒够整天再落地，
       否则每个 tick 都推 0 天，游戏根本走不动。
       旧的写法用 step=min(remain,1) 取整，advance(1.5) 实际会推两天，
       名义速度与实到速度对不上，这里一并改掉。 */
    const total = Math.max(0, days);
    this._acc = (this._acc || 0) + total;
    let whole = Math.floor(this._acc + 1e-9);
    if (whole <= 0) {
      if (total > 0 && !silent) this.save.lastTick = Date.now();
      return;
    }
    this._acc -= whole;

    let guard = 0;
    while (whole > 0 && guard < 6000) {
      whole--;
      this._day();
      guard++;
      if (this.save.ended) break;
    }
    if (total > 0 && !silent) this.save.lastTick = Date.now();
    this.hooks.onDirty && this.hooks.onDirty();
  }

  _day() {
    const s = this.save;
    s.day++;
    const day = s.day;

    /* 在办结案：交办的事在这一天到期就落地 */
    this.settleOrders();

    /* 阶段推进 */
    this._checkStage();

    /* 声望涓流：宗门的名声随岁月累积 */
    if (day % 360 === 0) this.addRenown(Math.round(Math.sqrt(this.formal().length) * 2 + s.layers));

    /* 弟子结算
     * 门派不设人数上限，后期动辄数千人，逐日全扫必然卡。
     * 超过 200 人时按两片轮转：每天只精算一半，增益按两日给，
     * 数值等价，只是状态跳变最多晚一天。少于 200 人时仍逐日全算。 */
    const all = s.disciples;
    const total = all.length;
    const slices = total > 200 ? 2 : 1;
    const sliceKey = slices === 1 ? -1 : day % slices;
    const span = slices;
    const sm = this.stanceMul();
    const curfewMul = this.law('curfew') ? 0.92 : 1;
    const demonBase = 0.03 * sm.demon * curfewMul;
    const loyalDrift = day % 10 === 0 && sm.loyalty ? sm.loyalty * 10 : 0;

    for (let i = 0; i < total; i++) {
      if (sliceKey >= 0 && i % slices !== sliceKey) continue;
      const d = all[i];
      // 寿元
      d.age += span / 365;
      if (d.age >= d.life) {
        d.dead = true;
        this.note(d, '寿元耗尽，坐化。');
        this.msg(`${d.name} 寿元耗尽，坐化于静室。`, 'bad');
        continue;
      }
      if (d.state === 'injured') {
        d.injDays -= span;
        if (d.injDays <= 0) d.state = 'cultivate';
        continue;
      }
      // 心魔
      const tech = this.techOf(d);
      d.demon = clamp(d.demon + demonBase * span * this.physOf(d).demon * (1 + d.realm * 0.05) * (tech?.calm ? 1 - tech.calm : 1), 0, 100);
      // 法度与施政带来的忠诚漂移（每十日结算一次）
      if (loyalDrift) d.loyalty = clamp(d.loyalty + loyalDrift, 0, 100);
      if (d.demon >= 100 && Math.random() < 0.0005 * span) {
        this.msg(`${d.name} 心魔爆发，修为倒退一境。`, 'bad');
        d.realm = Math.max(1, d.realm - 1);
        d.prog = 0;
        d.demon = 60;
      }
      // 修为
      if (d.state !== 'bottleneck') {
        d.prog += this.gainPerDay(d) * span;
        const need = this.need(d);
        if (d.prog >= need) {
          d.prog = need;
          d.state = 'bottleneck';
        }
      }
      // 外派/任务中的弟子不参与自动突破
      if (d.state === 'bottleneck' && s.settings.autoBreak && d.type !== 'servant') this._autoBreak(d);
      if (d.state === 'bottleneck' && d.type === 'servant') this._servantStar(d);
    }

    /* 去世清理 */
    const dead = s.disciples.filter((d) => d.dead);
    if (dead.length) {
      s.disciples = s.disciples.filter((d) => !d.dead);
      this._touchDisc();
      for (const inst of Object.keys(s.posts)) {
        s.posts[inst] = s.posts[inst].map((id) => (dead.some((x) => x.id === id) ? null : id));
      }
      s.battle.atk = s.battle.atk.filter((id) => !dead.some((x) => x.id === id));
      s.battle.def = s.battle.def.filter((id) => !dead.some((x) => x.id === id));
    }

    /* 生产与消耗：每 2 日结算一次以减轻负担 */
    if (day % 2 === 0) this._economy(2);

    /* 任务与派遣 */
    this._tickJobs();

    /* 剧情 */
    this._checkStory();

    /* 引导判定与异动到期处置 */
    this._tickGuide();
    this._evtExpire();

    /* 随机异动：不按固定周期，改为"到点才抽下一次"，间隔 90~120 日。
       旧写法 day % 40 === 0 是死周期，玩家能掐表等事件。 */
    /* 讲述者：富、人多、名盛则事密；心气低则先给喘息。间隔跟着压力走，不是死周期。 */
    const pressure = this.storyteller().p;
    const gapMul = 1.25 - pressure * 0.6;
    if (!s.flags.nextEvent) s.flags.nextEvent = day + ri(EVENT.gapMin * gapMul, EVENT.gapMax * gapMul);
    if (day >= s.flags.nextEvent) {
      s.flags.nextEvent = day + ri(EVENT.gapMin * gapMul, EVENT.gapMax * gapMul);
      this._randomEvent();
    }

    /* 山门大开：每两年一次。人数先随机，再按声望把分布往区间上端推，
       硬边界仍是 100~200 —— 名声大了来的人多，但不会多到离谱 */
    if (s.settings.autoRecruit && day % RECRUIT.batch.interval === 0) {
      const span = RECRUIT.batch.max - RECRUIT.batch.min;
      const fame = clamp((s.sect.renown || 0) / RECRUIT.batch.renownFull, 0, 1);
      const lo = RECRUIT.batch.min + Math.round(span * 0.45 * fame);
      this.recruitBatch({ count: ri(lo, RECRUIT.batch.max), log: true });
    }

    if (day % 15 === 0) {
      /* 断粮三级：先减供给，再走杂役，最后才轮到正式弟子 */
      this._famine();
      /* 席位随层数开，进层后要把数组补齐 */
      this._ensureSeats();
      /* 破天阁自治：日常与重要事务按施政策略自行处置，结果写入宗门史 */
      this._autoGovern();
    }

    /* 宗内选拔：每季一轮，阁中自办。祖师可在"自决范围"里收回这项 */
    if (day % EXAM.interval === 0 && (s.policy.areas || {}).exam !== false) this.autoExam();

    /* 弟子阁轮值：阁老不终身占席 */
    if (day % ELDER.rotateDays === 0) this.rotateElder();

    /* V1.8 宗内人情：关系十日走一步；成就三十日复核；年例按时开 */
    if (day % 10 === 0) this._tickBonds();
    if (day % 30 === 0) this._tickAchieve();
    this._yearlyTick();

    /* 榜单同步由外部节流调用 */
  }

  /* ---------- 破天阁自治 ----------
   * 判定器输入：事由、候选人、当前策略；输出：处置与消耗。
   * 全部为确定性挑选（分数排序），同一事务只结算一次。
   * 一条硬规矩：阁中无主时不等于不办事 —— 只是办得慢，绝不堆着没人管。
   */
  _autoGovern() {
    const s = this.save;
    const p = this.policy();
    const areas = p.areas || {};
    const sm = this.stanceMul();
    const q = this.elderQuorum();
    /* 无阁老：周期按 idleMul 拉长，事照办 */
    if (!q.ok && Math.floor(s.day / 15) % ELDER.idleMul !== 0) return;
    const eff = this.elderEfficiency() || 0.5;

    /* 一、补缺：席位空缺时由阁议推举，严苛档更积极、宽纵档更迟缓 */
    if (areas.seat !== false && this.modOpen('org') && s.day % 45 === 0) {
      const vac = [];
      for (const inst of INSTITUTIONS) {
        const seats = inst.key === 'dizige' ? this._ensureSeats() : s.posts[inst.key];
        seats.forEach((id, i) => {
          if (!id || !this.byId(id)) vac.push({ inst: inst.key, i, seat: this.seatLabel(inst.key, i), name: inst.name });
        });
      }
      if (vac.length) {
        const v = vac[0];
        /* 只挑一个最优者，不排序全表：一千人时 sort 比一趟遍历贵得多 */
        const taken = new Set([].concat(s.posts.dizige, s.posts.hufatang, s.posts.zhanglaohui).filter(Boolean));
        let best = null, bestScore = -Infinity;
        for (const d of s.disciples) {
          if (taken.has(d.id)) continue;
          /* 弟子阁按阶梯收人；别的机构只看资格 */
          const tier = v.inst === 'dizige' ? this.elderTier(d) : (this.eligible(v.inst, d) ? 1 : 0);
          if (!tier) continue;
          /* 降格任职要扣分：能不降格就不降格 */
          const sc = this.electScore(d).total - (tier - 1) * 180;
          if (sc > bestScore) { bestScore = sc; best = d; }
        }
        const wantRate = (this.stance() === 'strict' ? 0.92 : this.stance() === 'lenient' ? 0.55 : 0.78) * eff;
        if (best && Math.random() < wantRate) {
          const r = this.assignSeat(v.inst, v.i, best.id);
          if (r.ok) {
            this.chronicle('auto', AREA_BY_KEY.seat.log, `${v.name}·${v.seat}`,
              `依${sm.name}之政，阁议推 ${best.name} 补此席（总评 ${Math.round(bestScore)}），未经祖师过目。`);
          }
        }
      }
    }

    /* 二、招揽：阁中零星补人，人数不设限，只受粮秣约束 */
    if (areas.recruit !== false && s.day % 90 === 0 && s.settings.autoRecruit) {
      const want = this.stance() === 'lenient' ? 6 : this.stance() === 'strict' ? 2 : 4;
      if (this.servants().length < want && s.res.liangshi > 240) {
        const d = this.addDisciple('servant');
        if (d) this.chronicle('auto', AREA_BY_KEY.recruit.log, '杂役', `${d.name} 由阁中自行招入，月给口粮，未惊动祖师。`);
      }
    }

    /* 三、疗养：伤者复归由阁中排期，不再逐条请裁 */
    if (areas.heal !== false && s.day % 30 === 0) {
      const healed = s.disciples.filter((d) => d.state === 'injured' && d.injDays <= 0);
      for (const d of healed) d.state = 'cultivate';
      if (healed.length) {
        this.chronicle('auto', AREA_BY_KEY.heal.log, `${healed.length} 人`,
          `${healed.map((d) => d.name).join('、')} 伤愈归队，已复入日常课业。`);
      }
    }

    /* 四、分派：阁中按例派人做任务，不必祖师点名。
       挑的是战力最低的那几个闲人 —— 好苗子留着修炼，跑腿的活轮不到他们。 */
    if (areas.assign !== false && this.modOpen('tasks') && s.day % 90 === 0) {
      if (s.missions.length < 3) {
        const pool = this._idleFormal();
        const tpl = this.missionsAvailable().slice().reverse().find((t) => t.need <= pool.length);
        if (tpl) {
          /* 战力低的先去：按 power 取前 need 个 */
          const pickIds = pool.slice(0, tpl.need).map((d) => d.id);
          const r = this.startMission(tpl.key, pickIds);
          if (r.ok) {
            this.chronicle('auto', AREA_BY_KEY.assign.log, tpl.name,
              `阁中按例派出 ${pickIds.length} 人接【${tpl.name}】，${tpl.days} 日后归来。`);
          }
        }
      }
    }

    /* 五、营建：库房有余才动土，且一次只起一处，免得把家底掏空 */
    if (areas.build !== false && s.day % 180 === 0 && this.stance() !== 'lenient') {
      let best = null, bestLv = 99;
      for (const f of FACILITIES) {
        const lv = s.fac[f.key] || 0;
        if (lv >= f.maxLv) continue;
        const cost = this.buildCost(f.key);
        const afford = Object.entries(cost).every(([k, v]) => (s.res[k] || 0) >= v * 2.4);
        if (afford && lv < bestLv) { bestLv = lv; best = f; }
      }
      if (best) {
        const r = this.build(best.key);
        if (r.ok) {
          this.chronicle('auto', AREA_BY_KEY.build.log, best.name,
            `库房有余，阁中排期营建，${best.name} 升至 ${s.fac[best.key]} 级。`);
        }
      }
    }

    /* 六、转职：晋升无望的老弟子转任执事，腾出修炼位，也给机构添人手 */
    if (areas.turn !== false && s.day % 300 === 0 && this.staff().length < 6) {
      let old = null;
      for (const d of this.formal()) {
        if (d.step < 4 || d.step >= 7) continue;
        if (d.age < 45 || d.gongxian < 30) continue;
        if (!old || d.gongxian > old.gongxian) old = d;
      }
      if (old) {
        const r = this.convert(old.id, 'hufatang');
        if (r.ok) {
          this.chronicle('auto', AREA_BY_KEY.turn.log, old.name,
            `${old.name} 年过四十五、久不进阶，阁中商定转任执事，不再占修炼位。`);
        }
      }
    }

    /* 七、刑赏：门规小过由阁中处置，不用事事请裁。
       手段只到"闭门思过"一级，逐出与处决仍归祖师。 */
    if (areas.punish !== false && s.day % 120 === 0) {
      let worst = null;
      for (const d of this._groups().formal) {
        if (d.demon < 70) continue;
        if (!worst || d.demon > worst.demon) worst = d;
      }
      if (worst) {
        worst.demon = clamp(worst.demon - 12, 0, 100);
        worst.loyalty = clamp(worst.loyalty - 3, 0, 100);
        this.chronicle('auto', AREA_BY_KEY.punish.log, worst.name,
          `${worst.name} 心魔深重，阁中罚其闭门思过，心魔已降，然心中不服。`);
      }
    }
  }

  /* 闲置的正式弟子：战力升序，供阁中按例分派 */
  _idleFormal() {
    const out = [];
    for (const d of this._groups().formal) {
      if (d.state === 'cultivate' && d.step < 9) out.push(d);
    }
    out.sort((a, b) => this.power(a) - this.power(b));
    return out;
  }

  /* 祖师追责：阁中办错了，把这一类政务收回亲裁，阁中声望受损。
   * 撤销的是"以后再这么办"的权力，不是把已经办的事倒回去 —— 事已至此，改不了。 */
  reviewAuto(key) {
    const a = AREA_BY_KEY[key];
    if (!a) return { ok: false, msg: '无此类政务' };
    if (this.policy().areas[key] === false) return { ok: false, msg: `${a.name}已归祖师亲裁` };
    this.setPolicy({ areas: { [key]: false } });
    this.addRenown(-6);
    this.chronicle('review', '祖师追责', a.name,
      `祖师以阁中${a.name}处置失当，收回此权，仍归亲裁。阁中声望受损。`);
    this.msg(`已收回${a.name}之权，改由祖师亲裁。`, 'story');
    return { ok: true, msg: `${a.name}已收回亲裁` };
  }

  _checkStage() {
    const s = this.save;
    const ms = this.maxStep();
    const n = s.disciples.length;
    if (s.sect.stage === 1 && s.layers >= 3 && n >= 10 && s.day >= 900) {
      s.sect.stage = 2;
      this.msg('第一幕终：宗门第一次能自己养活自己。进入【开山】。', 'story');
      this.addRenown(30);
    } else if (s.sect.stage === 2 && s.layers >= 6 && ms >= 5 && s.sect.renown >= 200) {
      s.sect.stage = 3;
      this.msg('第二幕终：开山立制已成。进入【争锋】。', 'story');
      this.addRenown(60);
    } else if (s.sect.stage === 3 && s.layers >= 8 && ms >= 7 && s.sect.renown >= 500) {
      s.sect.stage = 4;
      this.msg('第三幕终：宗门已入大世界的棋盘。进入【问天】。', 'story');
      this.addRenown(100);
    }
  }

  /* ---------- 日常收支账本 ----------
   * 唯一的一份公式：引擎按它结算，界面按它显示。
   * 以前 _economy 与资源面板各写一套，改了一处另一处不动，
   * 界面上的「+5.12/日」能和实际结算对不上 —— 玩家说不清哪里不对,只会觉得数字在骗人。
   */
  econLedger() {
    const s = this.save;
    const servants = this.servants();
    const staff = this.staff();
    const formals = this.formal();
    const sv = servants.length;
    const st = staff.length;
    const fm = formals.length;
    const f = s.fac || {};
    const slow = s.flags.slowUntil && s.day < s.flags.slowUntil ? 0.5 : 1;
    const gong = 1 + (f.gongfang || 0) * 0.3;
    const tian = 1 + (f.lingtian || 0) * 0.28;
    const prodMul = this.stanceMul().prod * (this.law('curfew') ? 0.97 : 1) * (this.law('bounty') ? 0.98 : 1);

    /* 产出：全部由杂役与转职人员承担，正式弟子不事生产 */
    const gross = {
      lingzhi: sv * ECON.yieldServantHerb * tian * slow,
      liangshi: sv * ECON.yieldServantGrain * tian * slow,
      lingyao: sv * 0.2 * tian * slow,
      danyao: sv * 0.11 * gong * slow,
      lingshi: ECON.baseLingshi + sv * 0.34 * gong * slow + fm * 0.13 + st * 0.12,
      qicai: sv * 0.07 * gong * slow + st * 0.02,
      fulu: sv * 0.05 * gong * slow,
      zhenfa: sv * 0.035 * gong * slow,
      yaoshou: sv * 0.012 * slow,
      kuangshi: sv * 0.2 * slow,
    };
    for (const k of Object.keys(gross)) gross[k] *= prodMul;
    /* 志向产出：丹师管丹、器师管料、符师管符、阵师管阵。人越多，这一项越厚。 */
    for (const k of ['danyao', 'qicai', 'fulu', 'zhenfa']) gross[k] *= this.ambitionMul(k);
    /* 商盟股份与接通的灵脉：两笔长期收益，让中期有复利可看 */
    gross.lingshi += (s.flags.shopShare || 0) * 0.25;
    gross.lingzhi *= 1 + (s.flags.veinPlus || 0) * 0.1;

    const realmSum = formals.reduce((a, d) => a + d.realm, 0)
      + staff.reduce((a, d) => a + (d.prevStep || 4) * 2, 0);
    const renownRate = Math.min(0.12, this.renown / 40000);

    /* 持续支出：月钱、阵法维护、亲传俸禄。
       它们的意义不是「扣钱」，是让第 5 年也有必须养的东西。 */
    let wage = 0;
    for (const d of formals) wage += ECON.wage + (d.step || 1) * ECON.wagePerStep;
    let maint = 0;
    for (const [k, v] of Object.entries(ECON.upkeepPerLv)) maint += (f[k] || 0) * v;
    const stipend = this.heirStipendPerDay();

    const use = {
      lingzhi: gross.lingzhi * 0.8,
      liangshi: Math.max(gross.liangshi * 0.86, s.disciples.length * ECON.grainPerHead),
      lingyao: gross.lingyao * 0.75,
      danyao: Math.max(gross.danyao * 0.8, fm * 0.03),
      lingshi: gross.lingshi * (0.66 + renownRate) + realmSum * 0.004 + wage + maint + stipend,
      qicai: gross.qicai * 0.72,
      fulu: gross.fulu * 0.72,
      zhenfa: gross.zhenfa * 0.72,
      yaoshou: 0,
      kuangshi: gross.kuangshi * 0.82,
    };
    const net = {};
    for (const k of Object.keys(gross)) net[k] = gross[k] - (use[k] || 0);

    return {
      gross, use, net, prodMul, sv, st, fm,
      wage, maint, stipend, realmSum,
      /* 断粮倒计时：按当前净粮速率，还要几天见底 */
      grainDays: net.liangshi >= 0 ? Infinity : Math.floor((s.res.liangshi || 0) / -net.liangshi),
    };
  }

  _economy(days) {
    if (!this.modOpen('prod')) return;
    const s = this.save;
    const L = this.econLedger();
    for (const k of Object.keys(L.net)) {
      const delta = L.net[k] * days;
      s.res[k] = Math.max(0, +((s.res[k] || 0) + delta).toFixed(2));
    }

    /* 纳贡 */
    if (s.flags.tribute && s.day % 360 === 0) {
      this.addRes({ lingshi: -Math.min(s.res.lingshi * 0.1, 600) });
    }

    /* 断粮由 _famine() 分三级处置，这里只结算收支 */
  }

  /* ---------- 断粮三级 ----------
   * 一级：供给下调，修炼效率腰斩，还撑得住；
   * 二级：杂役开始下山（他们最先感知粮仓见底）；
   * 三级：正式弟子离开。
   * 为什么分级：一断粮就成批赶人，玩家会觉得是系统在惩罚，而不是自己在经营。
   */
  _famine() {
    const s = this.save;
    if (s.res.liangshi > 0.5) {
      if (s.flags.famine) {
        s.flags.famine = 0;
        delete s.flags.famineDay;
        this.msg('粮仓回满，供给恢复如常。', 'good');
      }
      return;
    }
    s.flags.famineDay = s.flags.famineDay || s.day;
    s.flags.famineHappened = true;
    const held = s.day - s.flags.famineDay;
    let lvl = s.flags.famine || 1;
    /* 一级：先削供给，别急着赶人 */
    s.flags.slowUntil = Math.max(s.flags.slowUntil || 0, s.day + 120);
    if (lvl < 2 && held >= 120) {
      lvl = 2;
      this.msg('粮仓见底逾月，杂役开始有人下山。', 'bad');
    }
    if (lvl < 3 && held >= 240) {
      lvl = 3;
      this.msg('供给断绝太久，正式弟子也留不住了。', 'bad');
    }
    s.flags.famine = lvl;
    /* 一级只削供给，不赶人 —— 刚见底就开始打发弟子，玩家会觉得是系统在撒气 */
    if (lvl < 2) return;
    if (s.day % 60 !== 0 || !s.disciples.length) return;

    const pool = lvl >= 3 ? this.formal() : this.servants();
    if (!pool.length) return;
    const leave = pool.slice(0, lvl >= 3 ? 1 : 2);
    for (const d of leave) {
      s.disciples = s.disciples.filter((x) => x.id !== d.id);
      for (const k of Object.keys(s.posts)) s.posts[k] = s.posts[k].map((x) => (x === d.id ? null : x));
      this.msg(`${d.name} 不告而别。`, 'bad');
      this.chronicle('famine', '断粮', `${d.name} 下山`, `粮秣断绝，${this.stepTitle(d)}${d.name}自行离山。`);
    }
    this._touchDisc();
  }


  _tickJobs() {
    const s = this.save;
    /* 任务 */
    for (const job of s.missions.slice()) {
      if (s.day >= job.endDay) {
        s.missions = s.missions.filter((j) => j.id !== job.id);
        const tpl = MISSION_TEMPLATES.find((t) => t.key === job.tpl);
        const rw = {};
        for (const [k, v] of Object.entries(tpl.reward || {})) {
          if (k === 'gongxian') continue;
          const [a, b] = Array.isArray(v) ? v : [Number(v) || 0, Number(v) || 0];
          rw[k] = ri(a, b);
        }
        this.addRes(rw);
        const gx = tpl.reward.gongxian || 0;
        for (const id of job.dIds) {
          const d = this.byId(id);
          if (d) { d.gongxian += gx; d.state = 'cultivate'; }
        }
        this.msg(`任务【${tpl.name}】完成。`, 'good');
      }
    }
    /* 派遣 */
    for (const job of s.expeditions.slice()) {
      if (s.day >= job.endDay) {
        s.expeditions = s.expeditions.filter((j) => j.id !== job.id);
        const reg = REGIONS.find((r) => r.key === job.region);
        const rw = {};
        for (const [k, v] of Object.entries(reg.res || {})) {
          const [a, b] = Array.isArray(v) ? v : [Number(v) || 0, Number(v) || 0];
          rw[k] = ri(a, b);
        }
        this.addRes(rw);
        this.addRenown(ri(3, 9));
        let lost = 0;
        for (const id of job.dIds) {
          const d = this.byId(id);
          if (!d) continue;
          d.state = 'cultivate';
          if (Math.random() < reg.risk) { d.state = 'injured'; d.injDays = ri(15, 45); lost++; }
        }
        if (reg.key === 'guiyuan' && !s.flags.shard) {
          s.flags.shard = 1;
          this.msg('无归渊深处带回一片道印碎片。', 'story');
          this.addFortune(10);
        }
        this.msg(`派遣【${reg.name}】归来，带回资源${lost ? `，${lost} 人受伤` : ''}。`, lost ? 'bad' : 'good');
      }
    }
  }

  _checkStory() {
    if (!this.modOpen('story')) return;
    const s = this.save;
    for (const node of STORY_NODES) {
      if (s.story.done.includes(node.id) || s.story.pending.includes(node.id)) continue;
      /* 幕次门槛：第 N 幕的节点，不到第 N 幕不触发。
         开局铺满一到八步后 maxStep 一上来就很高，
         没有这道门槛，「小世界封顶」「玄阴蛊·叛徒」这类后期剧情第一天就会蹦出来。 */
      if ((node.act || 1) > (s.sect.stage || 1)) continue;
      if (node.cond(this)) {
        s.story.pending.push(node.id);
        this.msg(`剧情触发：${node.title}`, 'story');
        this.hooks.onStory && this.hooks.onStory(node.id);
        break; // 一次只推一个，避免连续弹出
      }
    }
  }

  _randomEvent() {
    if (!this.modOpen('story')) return;
    const s = this.save;
    const stage = s.sect.stage;
    const T = this.storyteller();
    const pool = RANDOM_EVENTS.filter((e) => !e.minStage || stage >= e.minStage);
    const tone = s.sect.fortune >= 0 ? 1 : -1;
    /* 按标签加权：你富就打劫你，你人多就生疫病，你名盛就有人来投，
       心气低的时候少给内乱 —— 落井下石最伤体验。 */
    const list = pool.map((e) => {
      let w = e.weight * (e.tone === tone ? 1.5 : 0.75);
      for (const tag of e.tags || []) {
        if (tag === 'wealth') w *= 0.7 + T.p * 1.7;
        else if (tag === 'pop') w *= 0.7 + clamp(T.pop / 600, 0, 1) * 1.5;
        else if (tag === 'fame') w *= 0.7 + clamp(T.fame / 2000, 0, 1) * 1.5;
        else if (tag === 'mood') w *= 1.7 - clamp(T.mood / 100, 0, 1) * 0.9;
        else if (tag === 'war') w *= 0.8 + T.p * 1.1;
      }
      return { ...e, w };
    });
    const ev = weighted(list);
    if (!ev) return;
    s.story.pendingEvt = { key: ev.key, day: s.day };
    this.pendingEvent = ev;
    /* 只进待处理，不弹窗：玩家正在做的事不该被一个随机事件打断 */
    this.msg(`异动：${ev.name}`, 'story');
  }

  /* ---------- 三步引导 ----------
   * 不写教程弹窗：三件最要紧的事挂在待处理里，做完一件少一件。
   * 判据是"做到了"，不是"点了某处"。
   */
  guideSteps() {
    const s = this.save;
    s.guide = s.guide || { done: {} };
    if (!s.guide.base) s.guide.base = Object.assign({}, s.fac || {});
    const d = s.guide.done;
    return [
      { key: 'grain', name: '看清粮仓', panel: 'workshop', done: !!d.grain,
        desc: '顶栏「粮」后面那个数是每日净收支：绿的是盈，红的是亏，亏到见底就先削供给、再走人。' },
      { key: 'build', name: '第一次营建', panel: 'workshop', done: !!d.build,
        desc: '灵田与工坊决定产出。材料当场入库，工程按工期走，落成后产线立刻变宽。' },
      { key: 'exam', name: '第一次选拔', panel: 'disciples', done: !!d.exam,
        desc: '第三步弟子每九十日由阁中开考一轮，落选留级再考，三次落选转任执事。' },
    ];
  }

  _tickGuide() {
    const s = this.save;
    this.guideSteps();
    const d = s.guide.done;
    if (!d.grain && s.day >= 45) d.grain = true;
    if (!d.build) {
      for (const k of Object.keys(s.guide.base)) {
        if ((s.fac[k] || 0) > (s.guide.base[k] || 0)) { d.build = true; break; }
      }
    }
  }

  /* 异动久候未决：阁中按旧例处置。
   * 一条事件挂五年不动，玩家学到的不是"这是决策"，而是"红点可以不管"。 */
  _evtExpire() {
    const s = this.save;
    const pe = s.story && s.story.pendingEvt;
    if (!pe) return;
    if (s.day - (pe.day == null ? s.day : pe.day) < EVENT.expireDays) return;
    if (!this.pendingEvent) this.pendingEvent = RANDOM_EVENTS.find((e) => e.key === pe.key) || null;
    if (!this.pendingEvent) { s.story.pendingEvt = null; return; }
    const ev = this.pendingEvent;
    const opt = ev.options[0];
    this.applyEffect(opt.effect || {});
    this.chronicle('auto', '破天阁·旧例', ev.name, `久候未决，阁中按旧例「${opt.label}」处置。`);
    this.msg(`${ev.name}：久候未决，阁中按旧例处置`, 'story');
    this.pendingEvent = null;
    s.story.pendingEvt = null;
  }

  /* ---------- 突破 ---------- */
  breakChance(d) {
    const si = this.stepInfo(d.step);
    let base = si.rate ?? 0.9;
    const t = this.techOf(d);
    base += t ? t.break_ : 0;
    base += (this.save.fac.zangjing || 0) * 0.02;
    base += (d.loyalty - 50) / 1000;
    base -= d.demon / 320;
    base += this.stanceMul().break_ + (this.law('curfew') ? 0.01 : 0);
    if (this.save.flags.humanFactor) base += 0.02;
    return clamp(base, 0.05, 0.95);
  }

  _autoBreak(d) {
    if (d.step >= 9) return;
    if (d.step <= 2) { this._promote(d); return; }
    /* 三晋四只能走宗内选拔：见 autoExam()。逐个放行会让这道门形同虚设 */
    if (d.step === 3) return;
    /* 八晋九只能由祖师册封 */
    if (d.step >= 8) return;
    /* 四至七步：阁中按例安排突破，耗丹药。
       旧版这里什么也不做，于是除第 1~3 步外全宗停在原地 ——
       界面说"阁中已排期"，引擎里没有人办。 */
    if ((this.save.res.danyao || 0) < 1) return;
    this.addRes({ danyao: -1 });
    if (Math.random() < this.breakChance(d)) {
      this._promote(d);
    } else {
      d.prog = Math.max(0, d.prog * 0.7);
      d.demon = clamp(d.demon + 4, 0, 100);
      d.state = 'cultivate';
    }
  }

  /* 三次落选的老弟子不再"永久失去资格"，转任执事。
     人还在宗门里，只是不走弟子这条路 —— 这是处置，不是淘汰。 */
  _retireToStaff(d) {
    d.type = 'staff';
    d.prevStep = d.step;
    d.staffInst = 'dizige';
    d.state = 'idle';
    d.tries3 = 0;
    d.passed4 = false;
    this.note(d, '三试不第，转任弟子阁执事。');
  }

  /* ---------- 宗内选拔 ----------
   * 每 EXAM.interval 日由阁中自动开一轮。
   * 报备只写这一轮的真实结果 —— 界面上的数字必须与结算一致。
   */
  autoExam() {
    const s = this.save;
    const pool = this.formal().filter((d) => d.step === 3 && d.state === 'bottleneck');
    if (!pool.length) return null;
    pool.sort((a, b) => this.examScore(b) - this.examScore(a));
    const afford = Math.min(pool.length, Math.floor((s.res.danyao || 0) / EXAM.danyaoPerHead));
    if (afford <= 0) {
      this.chronicle('auto', AREA_BY_KEY.exam.log, '宗内选拔', `丹药不足（需 ${EXAM.danyaoPerHead} 枚/人），本轮停考。`);
      return { ok: false, msg: '丹药不足，选拔停考' };
    }
    this.addRes({ danyao: -(afford * EXAM.danyaoPerHead) });
    const list = pool.slice(0, afford);
    const passCount = Math.max(1, Math.floor(list.length * EXAM.passRate));
    let pass = 0; let fail = 0; let retire = 0;
    list.forEach((d, i) => {
      if (i < passCount && Math.random() < EXAM.luck) {
        d.passed4 = true;
        this._promote(d);
        pass++;
        return;
      }
      d.tries3 = (d.tries3 || 0) + 1;
      if (d.tries3 >= EXAM.maxTries) {
        this._retireToStaff(d);
        retire++;
      } else {
        d.prog = Math.max(0, d.prog * 0.6);
        d.state = 'cultivate';
        fail++;
      }
    });
    (s.guide = s.guide || { done: {} }).done.exam = true;
    const tail = retire ? `，${retire} 人三次落选转任执事` : '';
    this.chronicle('auto', AREA_BY_KEY.exam.log, '宗内选拔',
      `应考 ${list.length} 人，${pass} 人晋第四步，${fail} 人留级${tail}。`);
    return { ok: true, msg: `晋 ${pass} 人，留级 ${fail} 人${tail}`, pass, fail, retire };
  }

  /* 下一次开考的日期（界面用来给"还有几日"） */
  nextExamDay() {
    const day = this.save.day;
    const gap = EXAM.interval;
    return Math.floor(day / gap) * gap + gap;
  }

  _promote(d, force = false) {
    this._log('disciple', 'promote', { save: this.save.sect.name, name: d.name, to: d.step + 1, day: this.save.day });
    const s = this.save;
    const si = this.stepInfo(d.step);
    d.step = Math.min(9, d.step + 1);
    const next = STEPS[d.step - 1];
    d.realm = clamp(Math.max(d.realm + 1, next.realmFrom), 1, REALM_MAX);
    d.prog = 0;
    d.state = 'cultivate';
    this.note(d, `晋升第${d.step}步·${this.stepInfo(d.step).title}。`);
    d.demon = clamp(d.demon + 3 + d.realm * 0.4, 0, 100);
    d.life = Math.max(d.life, baseLife(d) + d.realm * 4);
    s.stats.broke++;
    s.stats.promoted = (s.stats.promoted || 0) + 1;
    s.stats.peakStep = Math.max(s.stats.peakStep, d.step);
    if (d.step > this.maxStep()) s.flags.peak = d.step;
    this.msg(`${d.name} 晋升至第${d.step}步·${this.stepInfo(d.step).title}。`, 'good');
    if (d.step === 5) this.addRenown(4);
    if (d.step === 7) this.addRenown(10);
    if (d.step === 8) this.addRenown(20);
  }

  tryBreak(id) {
    const d = this.byId(id);
    if (!d || d.type !== 'formal' || d.state !== 'bottleneck') return { ok: false, msg: '该弟子尚未到达瓶颈' };
    if (d.step >= 8) return { ok: false, msg: '第八步晋第九步只能由祖师指定为亲传' };
    if (d.step === 3) return { ok: false, msg: '第三步晋第四步需通过批次选拔' };
    const chance = this.breakChance(d);
    this.addRes({ danyao: -Math.min(8, this.save.res.danyao || 0) });
    if (Math.random() < chance) {
      this._promote(d);
      return { ok: true, msg: `突破成功，晋升第${d.step}步。` };
    }
    d.prog = Math.max(0, d.prog * 0.45);
    d.demon = clamp(d.demon + 8, 0, 100);
    d.state = 'injured';
    d.injDays = ri(20, 50);
    this.msg(`${d.name} 突破失败，修为倒退，闭关休养。`, 'bad');
    return { ok: false, msg: '突破失败。修为受损，心魔上涌。' };
  }

  /* 宗内选拔（三晋四，批次竞争，最多四成通过） */
  batchExam() {
    const pool = this.formal().filter((d) => d.step === 3 && d.state === 'bottleneck');
    if (pool.length === 0) return { ok: false, msg: '当前没有可参加选拔的第三步弟子' };
    pool.sort((a, b) => this.examScore(b) - this.examScore(a));
    const passCount = Math.max(1, Math.floor(pool.length * 0.4));
    const passed = [];
    const failed = [];
    pool.forEach((d, i) => {
      if (i < passCount && Math.random() < 0.92) {
        d.passed4 = true;
        passed.push(d);
        this._promote(d);
      } else {
        d.tries3 = (d.tries3 || 0) + 1;
        if (d.tries3 >= EXAM.maxTries) { this._retireToStaff(d); failed.push(d); }
        else { d.prog = Math.max(0, d.prog * 0.6); d.state = 'cultivate'; failed.push(d); }
      }
    });
    this.msg(`选拔结束：${passed.length} 人升第四步，${failed.length} 人留级。`, passed.length ? 'good' : 'bad');
    return { ok: true, msg: `通过 ${passed.length} 人，落选 ${failed.length} 人。`, passed, failed };
  }
  examScore(d) {
    return this.power(d) * 0.5 + d.gongxian * 2 + (100 - d.demon) * 0.6 + d.loyalty * 0.4 + (d.age - 12) * 0.5;
  }

  /* ---------- 第九步 · 亲传 ----------
   * 第九步不靠自动晋升，只能由祖师亲自册封（STEPS 标了 manual）。
   * 门槛三条：修为已至第八步、天赋够（灵根倍率）、心魔未失控。
   * 名额不设上限 —— 天赋只是门票，册不册封由祖师定；养不养得起是俸禄的事。
   */
  heirMinRoot() { return HEIR.minRoot; }
  heirCap() { return Infinity; }
  heirCount() {
    if (this._heirN == null) {
      let n = 0;
      for (const d of this._groups().formal) if (d.step === 9) n++;
      this._heirN = n;
    }
    return this._heirN;
  }

  /* 在册亲传给全宗的加成：人越多，山门气象越盛 */
  heirBonus() { return 1 + this.heirCount() * HEIR.bonus.gain; }
  /* 亲传俸禄：按年折算到日；政策可关（settings.heirStipend = false） */
  heirStipendPerDay() {
    const n = this.heirCount();
    if (!n || this.save.settings.heirStipend === false) return 0;
    return n * (HEIR.stipend.lingshi || 0) / 360;
  }

  /* ---------- 第九步 · 亲传的四项特权 ----------
   * 传功   —— 把修为渡给后辈，自身降一小境，后辈升一境。亲传的分量在这儿。
   * 代师出征 —— 可单独领队接高难任务，不必凑满人。
   * 镇山   —— 驻守山门时战力 +15%（在 power() 里生效）。
   * 继承   —— 宗主空缺时，由综合分最高的亲传接位。
   */
  canLeadSolo(d) { return !!d && d.step === 9; }

  passOn(fromId, toId) {
    if (!this.modOpen('org')) return { ok: false, msg: '机构模块未开放' };
    const a = this.byId(fromId);
    const b = this.byId(toId);
    if (!a || !b) return { ok: false, msg: '查无此人' };
    if (a.step !== 9) return { ok: false, msg: '只有亲传弟子可以传功' };
    if (a.id === b.id) return { ok: false, msg: '不能传给自己' };
    if (b.type !== 'formal') return { ok: false, msg: '只能传给正式弟子' };
    if (a.realm <= STEPS[8].realmFrom) return { ok: false, msg: '亲传修为已至底线，再传便跌出九步' };
    if (b.realm >= a.realm) return { ok: false, msg: '后辈修为不在其下，无需传功' };
    const before = { a: a.realm, b: b.realm };
    a.realm -= 1;
    a.prog = 0;
    a.life = Math.max(1, a.life - 8);
    a.demon = clamp(a.demon + 5, 0, 100);   // 逆天改命，总要沾点因果
    b.realm = clamp(b.realm + 1, 1, REALM_MAX);
    b.prog = 0;
    b.life = Math.max(b.life, baseLife(b));
    this._touchDisc();
    this.addRenown(5);
    this.chronicle('passon', '亲传传功', `${a.name} → ${b.name}`,
      `${a.name}自降一境（${before.a}→${a.realm}），将修为渡与${b.name}（${before.b}→${b.realm}）。`);
    this.msg(`${a.name} 传功于 ${b.name}：${b.name} 至 ${this.realmInfo(b).name}。`, 'story');
    return { ok: true, msg: `${b.name} 进境至 ${this.realmInfo(b).name}` };
  }

  /* 镇山：亲传驻守山门，战力加成在 power() 里生效 */
  setGuard(id, on) {
    const d = this.byId(id);
    if (!d) return { ok: false, msg: '查无此人' };
    if (d.step !== 9) return { ok: false, msg: '只有亲传可镇山' };
    d.guard = on !== false;
    d.state = d.guard ? 'guard' : 'cultivate';
    this.chronicle('guard', '镇山', d.name, `${d.name}${d.guard ? '受命镇守山门' : '撤去镇山之责'}。`);
    return { ok: true, msg: `${d.name} ${d.guard ? '镇山' : '撤守'}` };
  }

  /* 继承：宗主空缺时，由综合分最高的亲传接位 */
  successor() {
    let best = null, bs = -Infinity;
    for (const d of this._groups().formal) {
      if (d.step !== 9 || d.dead) continue;
      const sc = this.heirScore(d);
      if (sc > bs) { bs = sc; best = d; }
    }
    return best;
  }

  /* 候册排序：门槛看天赋，先后看综合分 */
  heirScore(d) {
    const c = HEIR.score;
    return this.rootOf(d).mul * c.root + this.physOf(d).mul * c.phys
      + Math.min(400, d.gongxian) * c.gongxian + d.loyalty * c.loyalty + (100 - d.demon) * c.mind;
  }

  enshrineCheck(d) {
    if (!d) return { ok: false, why: '查无此人' };
    if (d.type === 'servant') return { ok: false, why: '杂役不入亲传' };
    if (d.type === 'staff') return { ok: false, why: '已转职者不在此列' };
    if (d.step >= 9) return { ok: false, why: '已是亲传' };
    if (d.step < 8) return { ok: false, why: `修为未到第八步（现第${d.step}步）` };
    const r = this.rootOf(d);
    if (r.mul < this.heirMinRoot()) return { ok: false, why: `天赋不足（${r.name}），需双灵根以上` };
    if (d.demon >= HEIR.maxDemon) return { ok: false, why: `心魔 ${Math.round(d.demon)}，先静心` };
    return { ok: true };
  }

  /* 候册名单：所有够格未册者，按综合分排。
   * 名额不设上限，所以没有人是"被名额挡在外面"的，只有没排上的。 */
  heirCandidates() {
    const out = [];
    for (const d of this.formal()) {
      if (this.enshrineCheck(d).ok) out.push({ d, score: this.heirScore(d) });
    }
    out.sort((a, b) => b.score - a.score);
    return out.map((x) => x.d);
  }

  /* ---------- 在办：旨意交办之后，要有人承办、要有日子 ---------- */
  orders() {
    if (!Array.isArray(this.save.orders)) this.save.orders = [];
    return this.save.orders;
  }

  /* 阁中同时能推几件事：底数 + 在任阁老数 */
  orderCapacity() {
    const posts = (this.save.posts && this.save.posts.dizige) || [];
    const on = posts.filter(Boolean).length;
    return Math.min(ORDERS.max, ORDERS.base + on * ORDERS.perElder);
  }

  /* 积压：超出人手的那几件，排在后头 */
  orderBacklog() {
    return Math.max(0, this.orders().length - this.orderCapacity() + 1);
  }

  /* 当值承办人：阁老按日轮值，轮到谁是谁；阁中无人则写"阁中无人" */
  dutyElder() {
    const posts = (this.save.posts && this.save.posts.dizige) || [];
    const ids = posts.filter(Boolean);
    if (!ids.length) return { id: null, name: '阁中无人', eff: 0.5 };
    const d = this.byId(ids[this.save.day % ids.length]);
    if (!d) return { id: null, name: '阁中', eff: 0.5 };
    return { id: d.id, name: d.name, eff: this.elderTierEff ? this.elderTierEff() : 1 };
  }

  /* 交办：不立即生效，进在办，到期结案 */
  orderIssue(kind, payload = {}, title = '') {
    const def = ORDERS.kinds[kind];
    if (!def) return { ok: false, msg: '不明事项，无从交办' };
    const list = this.orders();
    const cap = this.orderCapacity();
    const ahead = Math.max(0, list.length - cap + 1);
    /* 阁中无人时整体拖慢，但不停办 */
    const duty = this.dutyElder();
    const slow = duty.id ? 1 : ELDER.idleMul;
    const days = Math.max(1, Math.round((def.days + ahead * ORDERS.backlogDelay) * slow));
    const o = {
      id: (this.save.orderSeq = (this.save.orderSeq || 0) + 1),
      kind,
      title: title || def.title,
      area: def.area || 'seat',
      madeDay: this.save.day,
      dueDay: this.save.day + days,
      days,
      actor: duty.name,
      actorId: duty.id,
      queued: ahead > 0,
      payload,
    };
    list.push(o);
    return {
      ok: true,
      order: o,
      days,
      msg: ahead > 0
        ? `已交办：${o.title}。阁中文牍积压，约 ${days} 日后结案`
        : `已交办：${o.title}，${o.actor} 承办，约 ${days} 日后结案`,
    };
  }

  orderOf(kind, id) {
    return this.orders().find((o) => o.kind === kind && o.payload
      && (o.payload.id === id || o.payload.key === id)) || null;
  }

  /* 逐日检查在办，到期结案 */
  settleOrders() {
    const list = this.orders();
    if (!list.length) return;
    const day = this.save.day;
    const due = [];
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].dueDay <= day) { due.push(list[i]); list.splice(i, 1); }
    }
    if (!due.length) return;
    due.reverse();
    for (const o of due) {
      try { this._settleOrder(o); } catch (e) { /* 单件失败不该拖垮整日结算 */ }
      this.save.stats = this.save.stats || {};
      this.save.stats.ordersDone = (this.save.stats.ordersDone || 0) + 1;
    }
  }

  _settleOrder(o) {
    const g = this;
    if (o.kind === 'enshrine') {
      const d = this.byId(o.payload.id);
      if (!d) return;
      this._doEnshrine(d, o);
      return;
    }
    if (o.kind === 'build') {
      const key = o.payload.key;
      if (!key) return;
      const f = this.facilityInfo(key);
      const lv = this.save.fac[key] || 0;
      this.save.fac[key] = lv + 1;
      if (key === 'lingtian' && this.save.fac.lingtian >= 2) this.unlockLayer(2);
      if (key === 'gongfang' && this.save.fac.gongfang >= 1) this.unlockLayer(3);
      this.chronicle('build', '营建落成', `${f.name} 第 ${lv + 1} 级`,
        `${f.name} 第 ${lv + 1} 级告成，由 ${o.actor} 督办，历 ${o.days} 日。`);
      this.msg(`${f.name} 第 ${lv + 1} 级落成。`, 'good');
      return;
    }
    if (o.kind === 'convert') {
      const d = this.byId(o.payload.id);
      if (!d) return;
      const inst = o.payload.inst;
      d.type = 'staff';
      d.staffInst = inst;
      d.state = 'idle';
      this._touchDisc();
      this.chronicle('turn', '转职', `${d.name} 入 ${this.instName ? this.instName(inst) : inst}`,
        `${d.name} 转为执事，由 ${o.actor} 经办。`);
      this.msg(`${d.name} 已转职。`, 'good');
      return;
    }
  }

  /* 册封不再当场生效：择吉日、下旨意，十日后行册封礼。
     这是"组织像真机构"最直白的一条 —— 祖师说的是"准"，不是"变"。 */
  enshrine(id) {
    const d = this.byId(id);
    const chk = this.enshrineCheck(d);
    if (!chk.ok) return { ok: false, msg: chk.why };
    const already = this.orderOf('enshrine', d.id);
    if (already) return { ok: false, msg: `${d.name} 的册封礼已在办，${Math.max(0, already.dueDay - this.save.day)} 日后行` };
    const r = this.orderIssue('enshrine', { id: d.id }, `册封礼·${d.name}`);
    if (!r.ok) return r;
    this.chronicle('order', '祖师下旨', `册封礼·${d.name}`,
      `祖师择吉日册封 ${d.name}，旨意下至破天阁，着 ${r.order.actor} 承办，约 ${r.days} 日。`);
    return { ok: true, msg: r.msg, order: r.order, days: r.days };
  }

  /* 册封礼当日才真正落定 */
  _doEnshrine(d, o) {
    const si = this.stepInfo(d.step);
    d.step = 9;
    d.enshrinedDay = this.save.day;
    d.enshrinedBy = this.save.sect.founder;
    d.realm = clamp(Math.max(d.realm, STEPS[8].realmFrom), 1, REALM_MAX);
    d.prog = 0;
    d.state = 'cultivate';
    d.life = Math.max(d.life, baseLife(d));
    d.loyalty = clamp(d.loyalty + 12, 0, 100);
    if (!d.daohao) d.daohao = genDaohao();
    this.note(d, `蒙祖师亲册，列第九步亲传，道号「${d.daohao}」。`);
    this._touchDisc();
    this.save.stats.peakStep = Math.max(this.save.stats.peakStep || 1, 9);
    this.addRenown(40);
    this.chronicle('enshrine', '册封礼成', `${d.name} · 亲传`,
      `${si.title}${d.name}（${this.rootOf(d).name}）蒙祖师亲册，列第九步亲传，道号「${d.daohao}」，入弟子阁听事。礼成于第 ${this.save.day} 日，${o ? o.actor + ' 承办' : ''}。`);
    this.msg(`册封礼成：${d.name} 列亲传弟子。`, 'story');
    return { ok: true, msg: `${d.name} 已列亲传`, disciple: d };
  }

  /* ---------- 弟子阁 · 阁老 ----------
   * 席位随层数开。人不够就按阶梯降格任职（内门也可以坐阁老席），
   * 连降格的人都凑不出，由祖师一指派人顶上 —— 无论如何不让阁中停摆。
   */
  seatCount(inst) {
    const base = INSTITUTIONS.find((x) => x.key === inst);
    if (inst !== 'dizige') return (base && base.seats ? base.seats.length : 0);
    const layers = this.save.layers || 1;
    return clamp(ELDER.base + Math.floor((layers - 1) / ELDER.perLayers), ELDER.base, ELDER.max);
  }

  seatLabel(inst, i) {
    const base = INSTITUTIONS.find((x) => x.key === inst);
    if (base && base.seats && base.seats[i]) return base.seats[i];
    const cn = '甲乙丙丁戊己庚辛壬癸';
    return `阁老·${cn[i] || i + 1}`;
  }

  _ensureSeats() {
    const s = this.save;
    s.posts.dizige = s.posts.dizige || [];
    const want = this.seatCount('dizige');
    while (s.posts.dizige.length < want) s.posts.dizige.push(null);
    return s.posts.dizige;
  }

  /* 递补阶梯：亲传 > 核心 > 内门（降格） */
  elderTier(d) {
    if (!d || d.type !== 'formal') return 0;
    if (d.step >= 9) return 1;
    if (d.step === 8) return 2;
    if (d.step === 7) return 3;
    return 0;
  }
  elderTierEff(tier) {
    const t = ELDER.tiers[Math.max(0, Math.min(ELDER.tiers.length - 1, tier - 1))];
    return t ? t.eff : 0;
  }

  /* 阁中有主否：至少一名阁老在任 */
  elderQuorum() {
    const seats = this._ensureSeats();
    let filled = 0;
    for (const id of seats) { if (id && this.byId(id)) filled++; }
    return { filled, seats: seats.length, need: ELDER.quorum, ok: filled >= ELDER.quorum };
  }

  /* 阁中办事效率：取在任阁老里最高的那一档。
   * 0 表示阁中无主，此时不是不办事，而是把周期按 ELDER.idleMul 拉长。 */
  elderEfficiency() {
    const seats = this._ensureSeats();
    let best = 0;
    for (const id of seats) {
      const d = id && this.byId(id);
      if (!d) continue;
      best = Math.max(best, this.elderTierEff(this.elderTier(d)));
    }
    /* 掌事多，案牍就顺 */
    return Math.min(1.4, best * this._ambStats()._zhangMul);
  }

  /* 弟子阁轮值：阁老不终身占席。每 120 日换一席；
   * 无人可换时留任 —— 换届换出个空席，是给自己找麻烦。 */
  rotateElder() {
    const s = this.save;
    if (!this.modOpen('org')) return null;
    const seats = this._ensureSeats();
    const holder = seats.map((id, i) => ({ id, i })).filter((x) => x.id && this.byId(x.id));
    if (!holder.length) return null;
    const pickOne = holder[s.day % holder.length];
    const out = this.byId(pickOne.id);
    const taken = new Set([].concat(s.posts.dizige, s.posts.hufatang, s.posts.zhanglaohui).filter(Boolean));
    let next = null, nextScore = -Infinity;
    for (const d of s.disciples) {
      if (taken.has(d.id)) continue;
      const tier = this.elderTier(d);
      if (!tier) continue;
      /* 降格任职要扣分，免得内门把亲传的席挤走 */
      const sc = this.electScore(d).total - (tier - 1) * 180;
      if (sc > nextScore) { nextScore = sc; next = d; }
    }
    if (!next) return null;
    seats[pickOne.i] = next.id;
    if (out && out.state === 'post') out.state = 'cultivate';
    next.state = 'post';
    this.chronicle('elder', '弟子阁轮值', `${out ? out.name : '空席'} → ${next.name}`,
      `弟子阁${this.seatLabel('dizige', pickOne.i)}一职轮值，${out ? `${out.name}卸任还列，` : ''}${next.name}（${ELDER.tiers[this.elderTier(next) - 1].name}）接任。`);
    return { out, next, seat: pickOne.i };
  }

  /* 保底指派：连降格的人都凑不出时，由祖师点一下，系统挑最合适的顶上。
   * 阁中可以寒酸，但不能没有。 */
  forceQuorum() {
    const seats = this._ensureSeats();
    if (this.elderQuorum().ok) return { ok: false, msg: '阁中已有人在任' };
    const taken = new Set(seats.filter(Boolean));
    let best = null, bestScore = -Infinity;
    for (const d of this.formal()) {
      if (taken.has(d.id)) continue;
      const sc = this.electScore(d).total;
      if (sc > bestScore) { bestScore = sc; best = d; }
    }
    if (!best && this.servants().length) best = this.servants()[0];
    if (!best) return { ok: false, msg: '山中无人可用' };
    let idx = seats.findIndex((x) => !x);
    if (idx < 0) idx = 0;
    seats[idx] = best.id;
    best.state = 'post';
    this.chronicle('force', '祖师指派', `${best.name} · ${this.seatLabel('dizige', idx)}`,
      `阁中久无人主事，祖师亲指${best.name}入阁，权理日常。`);
    this.msg(`祖师指派：${best.name} 入阁主事。`, 'story');
    return { ok: true, msg: `${best.name} 入阁主事` };
  }


  /* 杂役升星 */
  _servantStar(d) {
    if (d.star >= 9) return;
    const next = d.star + 1;
    const needDay = [0, 40, 100, 180, 320, 520, 780, 1100, 1500][next - 1] || 999;
    const needGx = [0, 0, 0, 20, 60, 120, 220, 380, 600][next - 1] || 0;
    if (this.save.day - d.joinedDay < needDay) return;
    if (d.gongxian < needGx) return;
    if (next >= 6 && d.demon > 60) return;
    d.star = next;
    d.gongxian = Math.max(0, d.gongxian - needGx);
    d.realm = clamp(Math.min(d.realm + 1, SERVANT_REALM_CAP), 1, SERVANT_REALM_CAP);
    d.prog = 0;
    d.state = 'cultivate';
    this.msg(`${d.name} 升为 ${d.star} 星杂役。`, 'good');
  }

  /* ---------- 机构 ---------- */
  electScore(d) {
    const power = this.power(d);
    const relAvg = Object.values(d.rel).reduce((a, b) => a + b, 0) / Math.max(1, Object.keys(d.rel).length);
    return {
      power, contribution: d.gongxian, mind: 100 - d.demon, loyalty: d.loyalty,
      exp: Math.min(100, (d.age - 12) * 3), record: Math.min(100, d.gongxian * 0.4),
      social: clamp(50 + relAvg * 4, 0, 100), demonPenalty: d.demon,
      total: power * 0.35 + d.gongxian * 1.2 + (100 - d.demon) * 0.5 + d.loyalty * 0.5
        + Math.min(100, (d.age - 12) * 3) * 0.3 + clamp(50 + relAvg * 4, 0, 100) * 0.3,
    };
  }

  /* 席位资格：弟子阁按阶梯收人 —— 亲传、核心先来，凑不满才轮到内门降格任职 */
  eligible(inst, d) {
    if (inst === 'dizige') return this.elderTier(d) > 0;
    const step = d.type === 'staff' ? d.prevStep : d.step;
    return step >= 6 && d.type !== 'servant';
  }

  assignSeat(inst, idx, id) {
    if (!this.modOpen('org')) return { ok: false, msg: '机构模块未开放' };
    const d = this.byId(id);
    if (!d) return { ok: false, msg: '弟子不存在' };
    if (!this.eligible(inst, d)) return { ok: false, msg: '该弟子不满足任职资格' };
    if (inst !== 'dizige' && d.type === 'formal') {
      d.type = 'staff';
      d.prevStep = d.step;
      d.staffInst = inst;
      d.name; // keep
    }
    for (const key of Object.keys(this.save.posts)) {
      this.save.posts[key] = this.save.posts[key].map((x) => (x === id ? null : x));
    }
    /* 席位可能随层数增加过，落座前先补齐数组 */
    const seats = inst === 'dizige' ? this._ensureSeats() : this.save.posts[inst];
    seats[idx] = id;
    d.state = 'post';
    this.msg(`${d.name} 出任${INSTITUTIONS.find((i) => i.key === inst).name}·${this.seatLabel(inst, idx)}。`, 'good');
    return { ok: true, msg: '任命完成' };
  }

  autoElect(inst, idx) {
    const cands = this.save.disciples
      .filter((d) => this.eligible(inst, d) && !this.save.posts.dizige.includes(d.id) && !this.save.posts.hufatang.includes(d.id) && !this.save.posts.zhanglaohui.includes(d.id))
      .map((d) => ({ d, s: this.electScore(d) }))
      .sort((a, b) => b.s.total - a.s.total);
    if (!cands.length) return { ok: false, msg: '暂无满足条件的候选人' };
    const best = cands[0].d;
    const r = this.assignSeat(inst, idx, best.id);
    return { ...r, ranking: cands.slice(0, 5).map((c) => ({ name: c.d.name, total: Math.round(c.s.total), detail: c.s })) };
  }

  vacate(inst, idx) {
    this.save.posts[inst][idx] = null;
  }

  /* 转职 */
  convert(id, inst) {
    const d = this.byId(id);
    if (!d || d.type !== 'formal') return { ok: false, msg: '仅正式弟子可转职' };
    if (d.step < 4) return { ok: false, msg: '第四步以上才可转职' };
    d.type = 'staff';
    d.prevStep = d.step;
    d.staffInst = inst;
    d.state = 'idle';
    this.msg(`${d.name} 脱离弟子身份，转入${INSTITUTIONS.find((i) => i.key === inst).name}。`, 'info');
    return { ok: true, msg: '转职完成' };
  }

  dismiss(id) {
    const d = this.byId(id);
    if (!d) return { ok: false, msg: '弟子不存在' };
    this.save.disciples = this.save.disciples.filter((x) => x.id !== id);
    this._touchDisc();
    for (const k of Object.keys(this.save.posts)) this.save.posts[k] = this.save.posts[k].map((x) => (x === id ? null : x));
    this.save.battle.atk = this.save.battle.atk.filter((x) => x !== id);
    this.save.battle.def = this.save.battle.def.filter((x) => x !== id);
    return { ok: true, msg: `${d.name} 已遣散` };
  }

  setTech(id, key) {
    const d = this.byId(id);
    const t = TECH_BY_KEY[key];
    if (!d || !t) return { ok: false, msg: '无效的功法' };
    if (d.realm < t.door) return { ok: false, msg: `需第 ${t.door} 境方可装配` };
    d.tech = key;
    return { ok: true, msg: `已装配 ${t.name}` };
  }

  /* ---------- 剧情结算 ---------- */
  pendingNode() {
    const id = this.save.story.pending[0];
    return id ? STORY_BY_ID[id] : null;
  }

  resolveStory(nodeId, idx) {
    const node = STORY_BY_ID[nodeId];
    if (!node) return;
    const opt = node.options[idx];
    this.save.story.pending = this.save.story.pending.filter((x) => x !== nodeId);
    this.save.story.done.push(nodeId);
    this.save.story.log.unshift({ id: nodeId, kind: 'story', title: node.title, label: opt.label, result: opt.result, day: this.save.day, by: '祖师' });
    opt.apply(this);
    this._log('story', 'node', { save: this.save.sect.name, node: nodeId, opt: opt.label, day: this.save.day });
    this.msg(`${node.title}：${opt.label}`, 'story');
    this.hooks.onDirty && this.hooks.onDirty();
  }

  resolveEvent(idx) {
    const ev = this.pendingEvent;
    if (!ev) return;
    const opt = ev.options[idx];
    /* 二选一，不是叠加：effect 写不清的处置才用 apply（改某人修为、落标记）。
       两者同时写会把同一笔账结两次 —— 这类错不该靠人记得来避免。 */
    if (typeof opt.apply === 'function') opt.apply(this);
    else this.applyEffect(opt.effect || {});
    /* 击退类事件记一笔：成就与番外都要用 */
    if (['raid', 'beast_king', 'demon_tide', 'bandit', 'rival_school'].includes(ev.key) && idx === 0) {
      this.save.stats.beasts = (this.save.stats.beasts || 0) + 1;
    }
    this.save.story.log.unshift({ id: ev.key, kind: 'event', title: ev.name, label: opt.label, result: opt.result, day: this.save.day, by: '祖师' });
    this._log('story', 'event', { save: this.save.sect.name, event: ev.key, opt: opt.label, day: this.save.day });
    this.msg(`${ev.name}：${opt.label}`, 'story');
    this.pendingEvent = null;
    this.save.story.pendingEvt = null;
    this.hooks.onDirty && this.hooks.onDirty();
  }

  applyEffect(e) {
    if (!e) return;
    if (e.res) this.addRes(e.res);
    if (e.fortune) this.addFortune(e.fortune);
    if (e.renown) this.addRenown(e.renown);
    if (e.hurt) this.hurt(e.hurt);
    if (e.loyaltyAll) this.loyaltyAll(e.loyaltyAll);
    if (e.addDisciple) this.addDisciple(e.addDisciple);
    if (e.relation) for (const [k, v] of Object.entries(e.relation)) this.addRelation(k, v);
    if (e.demonAll) for (const d of this.save.disciples) d.demon = clamp(d.demon + e.demonAll, 0, 100);
    if (e.flag) Object.assign(this.save.flags, e.flag);
  }

  /* 供剧情调用的动作 */
  unlockLayer(n) {
    this.save.layers = Math.max(this.save.layers, n);
    if (n >= 3) this.save.flags.veinOpen = true;
    this.msg(`小世界开放至第 ${this.save.layers} 层。`, 'good');
  }
  nextLayerCost() {
    const lv = this.save.layers + 1;
    return { lingshi: 420 * (lv - 1), kuangshi: 80 * (lv - 1), zhenfa: 26 * (lv - 1) };
  }
  openNextLayer() {
    const lv = this.save.layers + 1;
    if (lv > 10) return { ok: false, msg: '已至第十层，其上再无路' };
    const needStep = Math.min(9, lv - 2);
    if ((this.maxStep() || 1) < needStep) return { ok: false, msg: `需第 ${needStep} 步弟子方可承载新层` };
    const cost = this.nextLayerCost();
    for (const [k, v] of Object.entries(cost)) if ((this.save.res[k] || 0) < v) return { ok: false, msg: `${RES_BY_KEY[k].name} 不足` };
    this.addRes(Object.fromEntries(Object.entries(cost).map(([k, v]) => [k, -v])));
    this.unlockLayer(lv);
    return { ok: true, msg: `第 ${lv} 层显形` };
  }
  designateHeir(id) {
    const d = this.byId(id);
    if (!d || d.type !== 'formal') return { ok: false, msg: '仅正式弟子可受此位' };
    if (d.step !== 8) return { ok: false, msg: '需第八步核心弟子方可指定' };
    d.step = 9;
    d.realm = Math.max(d.realm, 18);
    d.prog = 0;
    d.state = 'cultivate';
    this.save.flags.heir = d.name;
    this.msg(`祖师指定 ${d.name} 为亲传弟子，直入第九步。此为全篇唯一的破格晋升。`, 'story');
    return { ok: true, msg: '已指定亲传弟子' };
  }
  clearFailedBatch() {
    const list = this.formal().filter((d) => d.step === 3 && d.tries3 >= 3);
    for (const d of list) this.save.disciples = this.save.disciples.filter((x) => x.id !== d.id);
    this._touchDisc();
  }
  convertFailedBatch() {
    const list = this.formal().filter((d) => d.step === 3 && d.tries3 >= 3);
    for (const d of list) { d.type = 'staff'; d.prevStep = 3; d.staffInst = 'waizong'; }
  }
  grantExtraChance() {
    for (const d of this.formal()) if (d.step === 3) d.tries3 = Math.max(0, d.tries3 - 1);
  }
  punishTraitor(mode) {
    const target = this.formal().filter((d) => d.step >= 6).sort((a, b) => a.loyalty - b.loyalty)[0];
    if (!target) return;
    if (mode === 'arrest') { target.loyalty = 5; target.demon = clamp(target.demon + 20, 0, 100); }
    if (mode === 'exile') { this.save.disciples = this.save.disciples.filter((x) => x.id !== target.id); this._touchDisc(); }
    if (mode === 'interrogate') { target.loyalty = clamp(target.loyalty + 20, 0, 100); }
  }
  promoteToHeir(mode) {
    const pool = this.formal().filter((d) => d.step === 8);
    if (!pool.length) return;
    let chosen;
    if (mode === 'senior') chosen = pool.sort((a, b) => b.age - a.age)[0];
    else if (mode === 'power') chosen = pool.sort((a, b) => this.power(b) - this.power(a))[0];
    else chosen = pool.sort((a, b) => a.demon - b.demon)[0];
    chosen.step = 9;
    chosen.realm = Math.max(chosen.realm, 18);
    chosen.prog = 0;
    chosen.state = 'cultivate';
    this.save.flags.heir = chosen.name;
    this.msg(`祖师指定 ${chosen.name} 为亲传弟子，直入第九步。`, 'story');
  }
  endGame(key) {
    this.save.ended = key;
    this.save.endedDay = this.save.day;
    this.msg(`终局：${ENDINGS[key].name}`, 'story');
  }

  /* ---------- 外交 ---------- */
  dipCooldown(key) {
    const d = (this.save.flags.dip || {})[key] || -9999;
    return Math.max(0, 180 - (this.save.day - d));
  }
  diplomacy(key, mode) {
    const cd = this.dipCooldown(key);
    if (cd > 0) return { ok: false, msg: `该势力使节未归，还需 ${cd} 日` };
    this.save.flags.dip = this.save.flags.dip || {};
    if (mode === 'gift') {
      if ((this.save.res.lingshi || 0) < 300) return { ok: false, msg: '灵石不足 300' };
      if ((this.save.res.qizhen || 0) < 1) return { ok: false, msg: '需一件奇珍异宝作礼' };
      this.addRes({ lingshi: -300, qizhen: -1 });
      this.addRelation(key, 1);
      this.msg(`遣使送礼，${FACTIONS.find((f) => f.key === key).name} 态度转好。`, 'good');
    } else {
      this.addRelation(key, -1);
      this.addRenown(12);
      this.msg(`公开表态，与 ${FACTIONS.find((f) => f.key === key).name} 划清界限。`, 'info');
    }
    this.save.flags.dip[key] = this.save.day;
    return { ok: true, msg: '已遣使' };
  }

  /* ---------- 建筑 ---------- */
  facilityInfo(key) { return FACILITIES.find((f) => f.key === key); }
  buildCost(key) {
    const f = this.facilityInfo(key);
    const lv = (this.save.fac[key] || 0) + 1;
    return f.cost(lv);
  }
  build(key) {
    const f = this.facilityInfo(key);
    const lv = this.save.fac[key] || 0;
    if (lv >= f.maxLv) return { ok: false, msg: '已达最高等级' };
    if (this.orderOf('build', key)) return { ok: false, msg: `${f.name} 正在营建，等落成再议` };
    const cost = this.buildCost(key);
    for (const [k, v] of Object.entries(cost)) if ((this.save.res[k] || 0) < v) return { ok: false, msg: `${RES_BY_KEY[k].name} 不足` };
    this.addRes(Object.fromEntries(Object.entries(cost).map(([k, v]) => [k, -v])));
    /* 材料当场入库，工程按工期走：兴土木不是一句话的事 */
    const r = this.orderIssue('build', { key }, `${f.name} 第 ${lv + 1} 级`);
    if (!r.ok) { this.addRes(cost); return r; }
    this.msg(r.msg, 'info');
    return { ok: true, msg: r.msg, order: r.order };
  }

  /* ---------- 任务与派遣 ---------- */
  missionsAvailable() {
    const lv = this.save.sect.stage;
    return MISSION_TEMPLATES.filter((m) => m.lv <= lv + 1);
  }
  startMission(tplKey, dIds) {
    if (!this.modOpen('tasks')) return { ok: false, msg: '任务模块未开放' };
    const tpl = MISSION_TEMPLATES.find((t) => t.key === tplKey);
    if (!tpl || !dIds.length) return { ok: false, msg: '请选择弟子' };
    if (this.save.missions.length >= 3) return { ok: false, msg: '同时最多进行三件任务' };
    for (const id of dIds) { const d = this.byId(id); if (d) { d.state = 'mission'; d.gongxian += 0; } }
    this.save.missions.push({ id: nextId(), tpl: tplKey, dIds, endDay: this.save.day + tpl.days });
    return { ok: true, msg: `已派出【${tpl.name}】，${tpl.days} 日后归来` };
  }
  startExpedition(regionKey, dIds, items = 0) {
    if (!this.modOpen('world')) return { ok: false, msg: '大世界模块未开放' };
    const reg = REGIONS.find((r) => r.key === regionKey);
    if (!reg || !dIds.length) return { ok: false, msg: '请选择弟子' };
    if (this.save.expeditions.length >= 2) return { ok: false, msg: '同时最多两支派遣队' };
    const need = dIds.map((i) => this.byId(i)).filter((d) => d && (d.step || 0) >= reg.need);
    if (need.length !== dIds.length) return { ok: false, msg: `该区域要求第 ${reg.need} 步以上弟子` };
    for (const id of dIds) { const d = this.byId(id); if (d) d.state = 'expedition'; }
    this.save.expeditions.push({ id: nextId(), region: regionKey, dIds, endDay: this.save.day + reg.days });
    return { ok: true, msg: `已派遣至【${reg.name}】，${reg.days} 日后归来` };
  }

  /* ---------- 对战 ---------- */
  setTeam(kind, ids) {
    const list = ids.filter((id) => { const d = this.byId(id); return d && d.type !== 'servant'; });
    this.save.battle[kind] = list.slice(0, 5);
    return { ok: true, msg: '编队已保存' };
  }
  canChallenge() { return this.modOpen('battle') && this.save.day - this.save.battle.lastChallenge >= 3; }
  challenge(opp) {
    if (!this.modOpen('battle')) return { win: false, closed: true };
    const myPower = this.teamPower(this.save.battle.atk.length ? this.save.battle.atk : null);
    const oppPower = Math.max(30, opp.renown * 1.6 + opp.max_step * 60 + ri(-40, 60));
    this.save.battle.lastChallenge = this.save.day;
    const win = myPower * rnd(0.85, 1.15) > oppPower;
    const report = { day: this.save.day, opp: opp.name, myPower: Math.round(myPower), oppPower: Math.round(oppPower), win };
    if (win) {
      const gain = Math.round(clamp(opp.renown * 0.08, 5, 120));
      this.addRenown(gain);
      this.addRes({ lingshi: ri(80, 260), danyao: ri(5, 20) });
      this.save.stats.wins++;
      report.reward = gain;
      this.msg(`对战【${opp.name}】获胜，声望 +${gain}。`, 'good');
    } else {
      this.addRenown(-Math.round(this.renown * 0.04));
      const loss = Math.round(this.save.res.lingshi * 0.04);
      this.addRes({ lingshi: -loss });
      this.hurt(2);
      this.save.stats.losses++;
      this.msg(`对战【${opp.name}】失利，损失灵石 ${loss}。`, 'bad');
    }
    this._log('battle', win ? 'win' : 'lose', { save: this.save.sect.name, opp: opp.name, my: report.myPower, theirs: report.oppPower, day: this.save.day });
    this.save.battle.reports.unshift(report);
    if (this.save.battle.reports.length > 30) this.save.battle.reports.pop();
    return report;
  }

  /* ---------- 状态摘要 ---------- */
  summary() {
    return {
      sect: this.save.sect.name,
      stage: this.save.sect.stage,
      day: this.save.day,
      year: Math.floor(this.save.day / 360) + 1,
      renown: this.renown,
      fortune: this.save.sect.fortune,
      disciples: this.save.disciples.length,
      formal: this.formal().length,
      servants: this.servants().length,
      maxStep: this.maxStep(),
      layers: this.save.layers,
    };
  }

  pendingCount() {
    return this.save.story.pending.length + (this.pendingEvent ? 1 : 0) + this.save.missions.length * 0;
  }

  /* =========================================================
   * V1.8 宗内人情
   * =========================================================
   * 弟子不是并列的行。同乡、同批、同门、师徒、道侣、仇敌 ——
   * 六种关系各有来处，也各有后果：道侣同修更快，仇敌互相养心魔。
   *
   * 一千人时边上万条，逐条算会卡。所以每人最多留四条，
   * 每十日扫一遍 —— 关系的意义是"多年后还在"，不是"每帧都跳"。
   */
  ambOf(d) { return AMB_BY_KEY[d.ambition] || AMB_BY_KEY.jian; }

  _ambStats() {
    const s = this.save;
    if (this._ambDay === s.day && this._ambN && this._ambVer === s.disciples.length) return this._ambN;
    const n = {};
    let jiao = 0, zhang = 0;
    for (const d of s.disciples) {
      if (d.type === 'servant') continue;
      const a = AMB_BY_KEY[d.ambition];
      if (!a) continue;
      n[a.key] = (n[a.key] || 0) + 1;
      if (a.key === 'jiao') jiao++;
      if (a.key === 'zhang') zhang++;
      if (a.res) n['_' + a.res] = (n['_' + a.res] || 0) + a.prod;
    }
    n._jiaoMul = 1 + Math.min(0.15, jiao * 0.008);
    n._zhangMul = 1 + Math.min(0.30, zhang * 0.015);
    this._ambDay = s.day;
    this._ambVer = s.disciples.length;
    this._ambN = n;
    return n;
  }

  ambitionMul(resKey) {
    const n = this._ambStats();
    return 1 + Math.min(0.8, n['_' + resKey] || 0);
  }

  ambitionMasters() {
    const ok = {};
    for (const d of this.save.disciples) {
      if (d.type === 'servant') continue;
      if ((d.step || 0) >= 7 && AMB_BY_KEY[d.ambition]) ok[d.ambition] = true;
    }
    return Object.keys(ok).length;
  }

  _seedBonds(d) {
    const s = this.save;
    const all = s.disciples;
    if (!d || all.length < 2) return;
    const n = Math.min(4, 1 + ri(0, 2));
    for (let i = 0; i < n; i++) {
      if (all.length < 2) return;
      const o = all[ri(0, all.length - 1)];
      if (!o || o.id === d.id || d.rel[o.id]) continue;
      /* 关系来处：同姓是老乡，同功法是同门，其余算同期 */
      let k = 'tongpi';
      if (o.name && d.name && o.name[0] === d.name[0]) k = 'tongxiang';
      else if (o.tech && o.tech === d.tech && d.type !== 'servant') k = 'tongmen';
      const v = Math.round(rnd(18, 52) * (k === 'tongxiang' ? 1.25 : 1));
      this._bondSet(d, o, k, v);
    }
  }

  _bondSet(a, b, k, v) {
    if (!a.rel) a.rel = {};
    if (!b.rel) b.rel = {};
    a.rel[b.id] = { v, k, day: this.save.day };
    b.rel[a.id] = { v, k, day: this.save.day };
  }

  bondCount(kind) {
    let n = 0;
    for (const d of this.save.disciples) {
      for (const id of Object.keys(d.rel || {})) {
        if (+id < d.id) continue;            // 双向边只数一次
        if (!kind || d.rel[id].k === kind) n++;
      }
    }
    return n;
  }

  bondsOf(d, kind) {
    const out = [];
    for (const id of Object.keys(d.rel || {})) {
      const b = d.rel[id];
      if (kind && b.k !== kind) continue;
      const o = this.byId(+id);
      if (o) out.push({ d: o, v: b.v, k: b.k });
    }
    return out.sort((a, b) => b.v - a.v);
  }

  _tickBonds() {
    const s = this.save;
    const all = s.disciples;
    if (all.length < 2) return;
    for (const d of all) { d.loveBonus = 0; d.rivalMal = 0; }
    /* 结契上限：全宗 2%。多了就不叫结契了，叫配对 */
    const loverCap = Math.floor(all.length * 0.02);
    let loverN = this.bondCount('daolv');
    let newLover = 0, newRival = 0;
    const changed = [];
    for (const d of all) {
      for (const id of Object.keys(d.rel || {})) {
        if (+id < d.id) continue;
        const o = this.byId(+id);
        if (!o) { delete d.rel[id]; continue; }
        const b = d.rel[id];
        const kd = BOND_KINDS[b.k] || BOND_KINDS.tongpi;
        /* 关系向各自基线回归：同乡本就亲，同批本就淡，仇敌本就远。
           没有这一步，所有边都会一路涨到 100，最后人人都成道侣。 */
        const base = b.k === 'choudi' ? -72 : b.k === 'daolv' ? 88
          : b.k === 'tongxiang' ? 58 : b.k === 'tongmen' ? 52 : 44;
        let v = b.v + (base - b.v) * 0.012 + rnd(-1.4, 1.4);
        /* 偶发的大事：一起扛过一次兽潮，或为一炉丹药翻了脸。
           靠漂移永远走不到结契，关系需要"事件"才变得起来。 */
        if (Math.random() < 0.0012) {
          const up = Math.random() < 0.62;
          v += (up ? rnd(25, 45) : -rnd(25, 45));
          /* 反目不是慢慢冷下来的，是一件事之后突然翻脸 */
          if (!up && b.k !== 'choudi' && Math.random() < 0.03) v = -72;
        }
        /* 差距太大的两个人，处着处着就淡了 */
        v -= Math.abs((d.step || 0) - (o.step || 0)) * 0.10;
        v = clamp(v, -100, 100);
        const k0 = b.k;
        let k = k0;
        if (v >= 80 && loverN < loverCap && d.type !== 'servant' && o.type !== 'servant'
          && (k === 'tongmen' || k === 'tongxiang' || k === 'tongpi')) { k = 'daolv'; loverN++; }
        if (v <= -55 && k !== 'choudi') k = 'choudi';
        if (k === 'daolv' && v < 62) k = 'tongmen';
        if (k === 'choudi' && v > -36) k = 'tongpi';
        b.v = v; b.k = k; b.day = s.day;
        o.rel[d.id] = { v, k, day: s.day };
        if (k === 'daolv') {
          d.loveBonus = Math.min(0.18, (d.loveBonus || 0) + 0.06);
          o.loveBonus = Math.min(0.18, (o.loveBonus || 0) + 0.06);
        }
        if (k === 'choudi') {
          d.rivalMal = Math.min(0.5, (d.rivalMal || 0) + 0.2);
          o.rivalMal = Math.min(0.5, (o.rivalMal || 0) + 0.2);
        }
        if (k !== k0) {
          if (k === 'daolv') newLover++;
          else if (k === 'choudi') newRival++;
          else changed.push(`${d.name}与${o.name}`);
        }
      }
      /* 仇敌养心魔：这比数字更早被人看见 */
      if (d.rivalMal) d.demon = clamp(d.demon + d.rivalMal, 0, 100);
    }
    if (newLover) {
      this.chronicle('auto', '宗内·人情', `结契 ${newLover} 对`,
        `${newLover} 对弟子结为道侣。祖师殿外的红挂了三天。`);
      this.msg(`${newLover} 对弟子结为道侣`, 'good');
    }
    if (newRival) {
      this.chronicle('auto', '宗内·人情', `生隙 ${newRival} 对`,
        `${newRival} 对弟子反目。阁中已把他们分开编队。`);
    }
    if (changed.length) {
      this.chronicle('auto', '宗内·人情', '疏远',
        `${changed.slice(0, 3).join('、')}${changed.length > 3 ? ' 等' : ''}往来自此淡了。`);
    }
  }

  /* =========================================================
   * V1.8 成就
   * =========================================================
   * 隐藏轨道：不挂在任务里，不催，达成即入簿。
   * 三十日复核一次；条件用 try 包住 —— 一条写错的 cond 不该拖垮整局。
   */
  maxRealm() {
    let m = 0;
    for (const d of this.save.disciples) m = Math.max(m, d.realm || 1);
    return m;
  }

  allSeatsFilled() {
    for (const inst of INSTITUTIONS) {
      const seats = inst.key === 'dizige' ? this._ensureSeats() : this.save.posts[inst.key];
      if (!seats || !seats.length || seats.some((x) => !x)) return false;
    }
    return true;
  }

  hasAch(key) { return (this.save.ach || []).includes(key); }

  _tickAchieve() {
    const s = this.save;
    s.ach = s.ach || [];
    const got = new Set(s.ach);
    for (const a of ACHIEVEMENTS) {
      if (got.has(a.key)) continue;
      let ok = false;
      try { ok = !!a.cond(this); } catch (e) { ok = false; }
      if (!ok) continue;
      s.ach.push(a.key);
      got.add(a.key);
      this.addRenown(5);
      this.chronicle('ach', '宗门·成就', a.name, a.desc);
      this.msg(`成就：${a.name}`, 'good');
    }
  }

  /* =========================================================
   * V1.8 年例：论道大会 / 拍卖会
   * =========================================================
   * 它们的用处不是给资源，是给时间一个刻度 ——
   * 一年里得有个能等的东西，否则日子只是数字在涨。
   */
  _yearlyTick() {
    const s = this.save;
    if (!s.yearly) s.yearly = { assemblyLast: 0, auctionLast: 0, auctionDay: 0, bestRank: null };
    if (s.day > 0 && s.day % YEARLY.assembly.interval === 0) this.holdAssembly();
    if (s.day > 0 && s.day % YEARLY.auction.interval === 0) {
      s.yearly.auctionDay = s.day;
      s.yearly.auctionLast = s.day;
      this.msg('商盟在落雁城开槌，帖子已送到案上。', 'story');
    }
  }

  holdAssembly() {
    const s = this.save;
    const formals = this.formal().filter((d) => d.state !== 'injured' && d.step >= 3);
    if (!formals.length) return;
    formals.sort((a, b) => (b.step - a.step) || (this.power(b) - this.power(a)));
    const team = formals.slice(0, 5);
    const p = team.reduce((x, d) => x + this.power(d), 0);
    /* 对手只看年代，不看你的声望 —— 把声望算进来，
       等于名声越大对手越强，永远打平，大会就成了一道公式。
       现在是一道尺：弱时列末座，强时争首座。 */
    /* 对手是一条饱和曲线：早年天枢高高在上，往后慢慢被你追上。
       线性增长会变成"你也长、它也长"，永远打平，永远首座。 */
    const bar = 3000 + 1200 * Math.log(1 + s.day / 360);
    const ratio = clamp(p / bar, 0, 1);
    const rank = YEARLY.assembly.rank;
    const tier = rank.find((r) => ratio >= r.min) || rank[rank.length - 1];
    this.addRenown(tier.renown);
    this.addFortune(tier.fortune);
    s.yearly.assemblyLast = s.day;
    s.yearly.bestRank = tier.name;
    s.yearly.lastRatio = +ratio.toFixed(2);
    const names = team.slice(0, 3).map((d) => d.name).join('、');
    this.chronicle('auto', '宗门·论道', tier.name,
      `第 ${Math.floor(s.day / YEARLY.assembly.interval) + 1} 届论道大会，${names} 等 ${team.length} 人赴会，列${tier.name}。`
      + `声望 ${tier.renown >= 0 ? '+' : ''}${tier.renown}。`);
    this.msg(`论道大会：列${tier.name}（声望 ${tier.renown >= 0 ? '+' : ''}${tier.renown}）`, tier.renown >= 70 ? 'good' : 'info');
  }

  auctionLots() {
    const base = YEARLY.auction.lots;
    const px = 1 + (this.save.sect.renown || 0) / 6000;
    return base.map((l) => ({ ...l, price: Math.round(l.price * px) }));
  }

  /* 讲述者：把"玩家现在有多强"换算成一个 0~1 的压力值。
   * 它不是难度旋钮，是节奏旋钮 —— 富了就有人来抢，人多了就有人生病。 */
  storyteller() {
    const s = this.save;
    const all = s.disciples;
    let mood = 60;
    if (all.length) {
      let t = 0;
      for (const d of all) t += (d.loyalty || 60);
      mood = t / all.length;
    }
    const wealth = (s.res.lingshi || 0) + (s.res.qizhen || 0) * 400;
    const pop = all.length;
    const fame = s.sect.renown || 0;
    let p = clamp(wealth / 12000, 0, 1) * 0.4
      + clamp(pop / 800, 0, 1) * 0.35
      + clamp(fame / 2500, 0, 1) * 0.25;
    p *= clamp(1.15 - mood / 260, 0.55, 1.15);
    return { p: clamp(p, 0, 1), wealth, pop, mood, fame };
  }
}

/* ---------- 存档迁移 ---------- */

export function migrate(raw) {
  const save = raw;
  if (!save.v) save.v = 1;
  if (typeof save.day !== 'number') save.day = 0;
  save.sect = save.sect || { name: '破天宗', founder: '祖师', renown: 0, fortune: 0, stage: 1, speed: 1 };
  if (typeof save.sect.speed !== 'number') save.sect.speed = 1;
  if (typeof save.sect.stage !== 'number') save.sect.stage = 1;
  if (typeof save.sect.fortune !== 'number') save.sect.fortune = 0;
  if (typeof save.sect.renown !== 'number') save.sect.renown = 0;
  save.disciples = save.disciples || [];
  save.res = Object.assign(emptyRes(), save.res || {});
  save.flags = save.flags || {};
  save.stats = save.stats || { recruited: 0, broke: 0, wins: 0, losses: 0, peakStep: 1 };
  save.battle = save.battle || { atk: [], def: [], reports: [], lastChallenge: -999 };
  save.settings = save.settings || { autoBreak: true, autoRecruit: true, sound: false };
  save.posts = save.posts || { dizige: [null, null, null], hufatang: [null, null, null], zhanglaohui: [null, null, null] };
  save.story = save.story || { done: [], pending: [], log: [] };
  if (!Array.isArray(save.story.log)) save.story.log = [];
  save.relations = save.relations || { tianshu: 0, xuanyin: 0, shangmeng: 0 };
  save.layers = save.layers || 1;
  /* V1.4 增量：旧档不迁移字段，读取时按缺省值补齐 */
  save.policy = save.policy || {};
  save.policy.stance = ['lenient', 'balanced', 'strict'].includes(save.policy.stance) ? save.policy.stance : 'balanced';
  save.policy.areas = Object.assign(Object.fromEntries(AREAS.map((a) => [a.key, true])), save.policy.areas || {});
  save.policy.recruit = Object.assign({ minRoot: 'fan' }, save.policy.recruit || {});
  save.policy.laws = Object.assign({ morning: true, curfew: false, bounty: false }, save.policy.laws || {});
  save.matterState = Object.assign({ snooze: {}, seen: {}, seenDay: 0 }, save.matterState || {});
  save.news = Array.isArray(save.news) ? save.news : [];
  save.orders = Array.isArray(save.orders) ? save.orders : [];
  if (typeof save.orderSeq !== 'number') save.orderSeq = 0;
  /* V1.8 增量：成就簿、年例刻度、志向与关系。旧档按缺省补齐，不动既有数据。 */
  save.ach = Array.isArray(save.ach) ? save.ach : [];
  save.yearly = Object.assign({ assemblyLast: 0, auctionLast: 0, auctionDay: 0, bestRank: null }, save.yearly || {});
  save.stats.promoted = save.stats.promoted || 0;
  save.stats.beasts = save.stats.beasts || 0;
  for (const d of save.disciples) {
    if (!d.rel || typeof d.rel !== 'object') d.rel = {};
    if (!d.ambition) d.ambition = weighted(AMBITIONS).key;
  }
  save.v = VERSION;
  return save;
}

export { STORY_NODES, STORY_BY_ID, ENDINGS, LAYERS, REGIONS, MISSION_TEMPLATES, INSTITUTIONS, FACILITIES, RESOURCES, RES_BY_KEY, TECHNIQUES, SPIRIT_ROOTS, PHYSIQUES, REALMS, STEPS, RANDOM_EVENTS, OFFLINE_CAP_DAYS, ACHIEVEMENTS, AMBITIONS, BOND_KINDS, YEARLY };
