/* 破天宗 · 引擎层
 * 所有玩法结算集中在此，UI 只负责渲染与调用。
 */
import {
  VERSION, REALMS, REALM_MAX, SERVANT_REALM_CAP, STEPS, SPIRIT_ROOTS, PHYSIQUES,
  TECHNIQUES, TECH_BY_KEY, RESOURCES, RES_BY_KEY, FACILITIES, INSTITUTIONS, LAYERS,
  REGIONS, MISSION_TEMPLATES, RANDOM_EVENTS, ENDINGS, FACTIONS, SURNAMES, GIVEN_1, GIVEN_2,
  NAMED_BACKGROUNDS, OFFLINE_CAP_DAYS, RECRUIT,
} from './config.js';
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
    rel: {},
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
      res: Object.assign(emptyRes(), { lingshi: 800, liangshi: 600, lingzhi: 120, lingyao: 60, danyao: 40, qicai: 40, fulu: 20, zhenfa: 10, yaoshou: 0, kuangshi: 60, qizhen: 1 }),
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
      stats: { recruited: 0, broke: 0, wins: 0, losses: 0, peakStep: 1 },
      settings: { autoBreak: true, autoRecruit: true, sound: false },
      /* V1.4：破天阁施政策略（宽纵 / 均衡 / 严苛）与自决范围 */
      policy: {
        stance: 'balanced',
        areas: { seat: true, recruit: true, heal: true, prod: true },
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
    return g;
  }

  /* ---------- 基础存取 ---------- */
  get s() { return this.save; }

  /* ---------- 开宗铺底 ----------
   * 新宗不能是空山：第一到第四步各铺几个人，第一次选拔、第一次任务都有人可用。
   * 不做成全员天才，也不做成一水杂役 —— 玩家开局要看得出"宗门是有建制的"。
   */
  seedDisciples() {
    const s = this.save;
    if (s.disciples.length) return;
    const plan = [
      { type: 'formal', step: 1, realm: 2, n: 6, ages: [12, 18] },
      { type: 'formal', step: 2, realm: 4, n: 4, ages: [14, 22] },
      { type: 'formal', step: 3, realm: 6, n: 3, ages: [16, 26] },
      { type: 'formal', step: 4, realm: 8, n: 1, ages: [24, 34] },
      { type: 'servant', step: 0, realm: 2, n: 7, ages: [14, 32] },
    ];
    for (const p of plan) {
      for (let i = 0; i < p.n; i++) {
        const d = makeDisciple(p.type === 'servant' ? 'servant' : 'formal', {
          type: p.type,
          realm: p.realm,
          step: p.step,
        });
        d.age = rnd(p.ages[0], p.ages[1]);
        d.life = baseLife(d);
        /* 起步的人忠诚略高，避免开局就有人跑 */
        d.loyalty = ri(60, 86);
        this.pushDisciple(d);
      }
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
   * 任何增删弟子都必须调 _touchDisc()，否则缓存会指到已删的人身上。 */
  _touchDisc() { this._grp = null; this._idx = null; this._maxStep = null; }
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
      areas: Object.assign({ seat: true, recruit: true, heal: true, prod: true }, p.areas, patch.areas || {}),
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
    return d;
  }

  addDisciple(kind = 'servant', opts) {
    return this.pushDisciple(makeDisciple(kind, opts));
  }

  /* 一次开山：按根骨分流，正式弟子受两端比例约束，避免极端批次 */
  recruitBatch({ count = 120, surname = '', generation = '', formal = true, log = true } = {}) {
    const s = this.save;
    const cfg = RECRUIT.batch;
    const n = clamp(Math.round(count), 1, RECRUIT.manual.max);
    const out = { total: 0, formal: 0, servant: 0, cost: {} };

    let formalCount = 0;
    if (formal) {
      const lo = Math.ceil(n * cfg.formalMin);
      const hi = Math.floor(n * cfg.formalMax);
      /* 以根骨达标者的期望比例为中心，加一点随机，再夹在两端之间 */
      const rate = clamp(0.36 + rnd(-0.08, 0.08), cfg.formalMin, cfg.formalMax);
      formalCount = clamp(Math.round(n * rate), lo, Math.max(lo, hi));
    }

    /* 成本：按人计，资源不足则按能支撑的人数开 */
    const costPer = formal ? RECRUIT.manual.costPerHead : RECRUIT.batch.costPerHead;
    const aff = Math.min(
      ...Object.entries(costPer).map(([k, v]) => Math.floor((s.res[k] || 0) / v)),
    );
    const real = Math.max(0, Math.min(n, Number.isFinite(aff) ? aff : n));
    if (real <= 0) return { ok: false, msg: '粮秣不足，开不了山门', ...out };
    const scale = real / n;
    formalCount = Math.round(formalCount * scale);

    for (let i = 0; i < real; i++) {
      const isFormal = i < formalCount;
      /* 正式弟子逐个抽根骨，抽到凡根也照收，避免同批全是天才 */
      const d = makeDisciple(isFormal ? 'formal' : 'servant', {
        type: isFormal ? 'formal' : 'servant',
        surname: surname || undefined,
        generation: generation || undefined,
      });
      s.res.lingshi = Math.max(0, (s.res.lingshi || 0) - (isFormal ? (RECRUIT.batch.formalCostPerHead.lingshi || 0) : 0));
      this.pushDisciple(d);
      if (isFormal) out.formal++;
      else out.servant++;
    }
    for (const [k, v] of Object.entries(costPer)) {
      /* 粮秣按实际人数扣，灵石已在循环里按正式弟子扣过 */
      if (k !== 'lingshi') s.res[k] = Math.max(0, (s.res[k] || 0) - v * real);
      out.cost[k] = +(v * real).toFixed(1);
    }
    out.total = out.formal + out.servant;

    if (log && out.total) {
      this.chronicle('recruit', '山门大开',
        `${out.formal} 正 · ${out.servant} 役`,
        `${surname ? `${surname}氏` : '四方'}来投 ${out.total} 人，验根骨后 ${out.formal} 人入正式、${out.servant} 人入杂役。`);
      this.msg(`山门大开：收 ${out.total} 人（正式 ${out.formal} · 杂役 ${out.servant}）`, 'good');
    }
    return { ok: true, ...out };
  }

  /* 赐名：祖师给任何弟子改名，记入宗门史 */
  renameDisciple(id, name) {
    const d = this.byId(id);
    const v = String(name || '').trim().slice(0, 12);
    if (!d || !v) return { ok: false, msg: '名字不能为空' };
    if (v === d.name) return { ok: false, msg: '名字未变' };
    const old = d.name;
    d.name = v;
    d.renamed = (d.renamed || 0) + 1;
    this.chronicle('rename', '祖师赐名', `${old} → ${v}`, `祖师为${this.stepTitle(d)}${old}赐名「${v}」。`);
    return { ok: true, msg: `${old} 已改名「${v}」`, from: old, to: v };
  }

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
    return base * this.rootOf(d).mul * this.physOf(d).mul * techMul * this.envMul() * dq * slow * sm.gain * lawMul * (0.9 + REALMS[d.realm - 1].i * 0.02);
  }

  /* ---------- 战力 ---------- */
  power(d) {
    const r = this.realmInfo(d);
    const t = this.techOf(d);
    const stepBonus = 1 + (d.step || 0) * 0.05;
    return Math.round(r.atk * this.rootOf(d).mul * this.physOf(d).mul * (t ? 1 + t.atk : 1) * stepBonus * (1 - d.demon / 400) * (d.type === 'staff' ? 1.1 : 1));
  }
  teamPower(ids) {
    const list = ids ? ids.map((i) => this.byId(i)).filter(Boolean) : this.formal();
    return list.reduce((s, d) => s + this.power(d), 0);
  }

  /* ---------- 时间推进 ---------- */
  advance(days, { silent = false } = {}) {
    let remain = Math.max(0, days);
    const total = remain;
    let guard = 0;
    while (remain > 0 && guard < 6000) {
      const step = Math.min(remain, 1);
      remain -= step;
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

    /* 随机事件（每 40 日一次判定） */
    if (day % 40 === 0) this._randomEvent();

    /* 山门大开：每两年一次，按根骨分流入正式与杂役，人数在 100~200 之间 */
    if (s.settings.autoRecruit && day % RECRUIT.batch.interval === 0) {
      this.recruitBatch({ count: ri(RECRUIT.batch.min, RECRUIT.batch.max), formal: true, log: true });
    }

    /* 破天阁自治：日常与重要事务按施政策略自行处置，结果写入宗门史 */
    if (day % 15 === 0) this._autoGovern();

    /* 弟子阁轮值：阁老不终身占席，每 120 日换一席 */
    if (day % 120 === 0) this.rotateElder();

    /* 榜单同步由外部节流调用 */
  }

  /* ---------- 破天阁自治 ----------
   * 判定器输入：事由、候选人、当前策略；输出：处置与消耗。
   * 全部为确定性挑选（分数排序），同一事务只结算一次。
   */
  _autoGovern() {
    const s = this.save;
    const p = this.policy();
    const areas = p.areas || {};
    const sm = this.stanceMul();

    /* 一、补缺：席位空缺时由阁议推举，严苛档更积极、宽纵档更迟缓 */
    if (areas.seat !== false && this.modOpen('org') && s.day % 45 === 0) {
      const vac = [];
      for (const inst of INSTITUTIONS) {
        s.posts[inst.key].forEach((id, i) => { if (!id) vac.push({ inst: inst.key, i, seat: inst.seats[i], name: inst.name }); });
      }
      if (vac.length) {
        const v = vac[0];
        /* 只挑一个最优者，不排序全表：一千人时 sort 比一趟遍历贵得多 */
        const taken = new Set([].concat(s.posts.dizige, s.posts.hufatang, s.posts.zhanglaohui).filter(Boolean));
        let best = null, bestScore = -1;
        for (const d of s.disciples) {
          if (taken.has(d.id) || !this.eligible(v.inst, d)) continue;
          const sc = this.electScore(d).total;
          if (sc > bestScore) { bestScore = sc; best = d; }
        }
        const wantRate = this.stance() === 'strict' ? 0.92 : this.stance() === 'lenient' ? 0.55 : 0.78;
        if (best && Math.random() < wantRate) {
          const r = this.assignSeat(v.inst, v.i, best.id);
          if (r.ok) {
            this.chronicle('auto', '破天阁·补缺', `${v.name}·${v.seat}`,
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
        if (d) this.chronicle('auto', '破天阁·招揽', '杂役', `${d.name} 由阁中自行招入，月给口粮，未惊动祖师。`);
      }
    }

    /* 三、疗养：伤者复归由阁中排期，不再逐条请裁 */
    if (areas.heal !== false && s.day % 30 === 0) {
      const healed = s.disciples.filter((d) => d.state === 'injured' && d.injDays <= 0);
      for (const d of healed) d.state = 'cultivate';
      if (healed.length) {
        this.chronicle('auto', '破天阁·疗养', `${healed.length} 人`,
          `${healed.map((d) => d.name).join('、')} 伤愈归队，已复入日常课业。`);
      }
    }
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

  _economy(days) {
    if (!this.modOpen('prod')) return;
    const s = this.save;
    const sv = this.servants().length;
    const st = this.staff().length;
    const fm = this.formal().length;
    const f = s.fac;
    const slow = s.flags.slowUntil && s.day < s.flags.slowUntil ? 0.5 : 1;
    const gong = 1 + (f.gongfang || 0) * 0.3;
    const tian = 1 + (f.lingtian || 0) * 0.28;

    /* 产出：全部由杂役与转职人员承担，正式弟子不事生产 */
    const gross = {
      lingzhi: sv * 0.6 * tian * slow,
      liangshi: sv * 0.5 * tian * slow,
      lingyao: sv * 0.2 * tian * slow,
      danyao: sv * 0.11 * gong * slow,
      lingshi: 2 + sv * 0.34 * gong * slow + fm * 0.06 + st * 0.12,
      qicai: sv * 0.07 * gong * slow + st * 0.02,
      fulu: sv * 0.05 * gong * slow,
      zhenfa: sv * 0.035 * gong * slow,
      yaoshou: sv * 0.012 * slow,
      kuangshi: sv * 0.2 * slow,
    };

    /* 消耗：维持运转 + 高阶弟子修炼供养 + 宗务用度，整体略低于产出 */
    const realmSum = this.formal().reduce((a, d) => a + d.realm, 0)
      + this.staff().reduce((a, d) => a + (d.prevStep || 4) * 2, 0);
    const renownRate = Math.min(0.12, this.renown / 40000);
    /* V1.4：施政策略与法度影响产出（宽纵略低、严苛略高） */
    const prodMul = this.stanceMul().prod * (this.law('curfew') ? 0.97 : 1) * (this.law('bounty') ? 0.98 : 1);
    for (const k of Object.keys(gross)) gross[k] *= prodMul;
    const use = {
      lingzhi: gross.lingzhi * 0.8,
      liangshi: Math.max(gross.liangshi * 0.86, s.disciples.length * 0.16),
      lingyao: gross.lingyao * 0.75,
      danyao: Math.max(gross.danyao * 0.8, fm * 0.03),
      lingshi: gross.lingshi * (0.8 + renownRate) + realmSum * 0.004,
      qicai: gross.qicai * 0.72,
      fulu: gross.fulu * 0.72,
      zhenfa: gross.zhenfa * 0.72,
      yaoshou: 0,
      kuangshi: gross.kuangshi * 0.82,
    };

    for (const k of Object.keys(gross)) {
      const net = (gross[k] - (use[k] || 0)) * days;
      s.res[k] = Math.max(0, +((s.res[k] || 0) + net).toFixed(2));
    }

    /* 断粮：弟子开始下山 */
    if (s.res.liangshi <= 0.5 && s.disciples.length && s.day % 150 === 0) {
      this.msg('粮仓见底，弟子开始有人下山。', 'bad');
      const leave = this.servants().slice(0, 2).concat(this.formal().slice(0, 1));
      for (const d of leave) {
        s.disciples = s.disciples.filter((x) => x.id !== d.id);
        this._touchDisc();
        this.msg(`${d.name} 不告而别。`, 'bad');
      }
    }

    /* 纳贡 */
    if (s.flags.tribute && s.day % 360 === 0) {
      this.addRes({ lingshi: -Math.min(s.res.lingshi * 0.1, 600) });
    }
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
    const pool = RANDOM_EVENTS.filter((e) => !e.minStage || stage >= e.minStage);
    const tone = s.sect.fortune >= 0 ? 1 : -1;
    const list = pool.map((e) => ({ ...e, w: e.weight * (e.tone === tone ? 1.6 : 0.7) }));
    const ev = weighted(list);
    if (!ev) return;
    s.story.pendingEvt = { key: ev.key };
    this.pendingEvent = ev;
    this.msg(`异动：${ev.name}`, 'story');
    this.hooks.onStory && this.hooks.onStory('__event__');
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
    // 第三步起需祖师安排考核：批次选拔或逐个突破，不自动进行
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
    d.demon = clamp(d.demon + 3 + d.realm * 0.4, 0, 100);
    d.life = Math.max(d.life, baseLife(d) + d.realm * 4);
    s.stats.broke++;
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
    const pool = this.formal().filter((d) => d.step === 3 && d.state === 'bottleneck' && d.tries3 < 3);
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
        d.tries3++;
        d.prog = Math.max(0, d.prog * 0.6);
        d.state = 'cultivate';
        failed.push(d);
      }
    });
    this.msg(`选拔结束：${passed.length} 人升第四步，${failed.length} 人留级。`, passed.length ? 'good' : 'bad');
    return { ok: true, msg: `通过 ${passed.length} 人，落选 ${failed.length} 人。`, passed, failed };
  }
  examScore(d) {
    return this.power(d) * 0.5 + d.gongxian * 2 + (100 - d.demon) * 0.6 + d.loyalty * 0.4 + (d.age - 12) * 0.5;
  }

  /* ---------- 第九步 · 亲传 ----------
   * 第九步不靠自动晋升，只能由祖师亲自册封（第九步无 rate，STEPS 标了 manual）。
   * 门槛三条：修为已至第八步、天赋够（灵根倍率）、心魔未失控。
   * 天赋只是门票，不是保证 —— 够格的人一批批候着，册不册封由祖师定。
   */
  heirMinRoot() { return 1.3; } // 双灵根起
  /* 亲传名额：祖师亲授，精力有限，随山门层数扩张。
     不设名额的话，几百个第八步弟子都能册，亲传就不值钱了。 */
  heirCap() { return 3 + (this.save.layers || 1) * 2; }
  heirCount() {
    let n = 0;
    for (const d of this._groups().formal) if (d.step === 9) n++;
    return n;
  }

  enshrineCheck(d) {
    if (!d) return { ok: false, why: '查无此人' };
    if (d.type === 'servant') return { ok: false, why: '杂役不入亲传' };
    if (d.type === 'staff') return { ok: false, why: '已转职者不在此列' };
    if (d.step >= 9) return { ok: false, why: '已是亲传' };
    if (d.step < 8) return { ok: false, why: `修为未到第八步（现第${d.step}步）` };
    const r = this.rootOf(d);
    if (r.mul < this.heirMinRoot()) return { ok: false, why: `天赋不足（${r.name}），需双灵根以上` };
    if (d.demon >= 70) return { ok: false, why: `心魔 ${Math.round(d.demon)}，先静心` };
    const cap = this.heirCap();
    if (this.heirCount() >= cap) return { ok: false, why: `亲传已满（${cap} 人），须再开山一层` };
    return { ok: true };
  }

  /* 候册名单：够格但尚未册封的人，按天资与功勋排序 */
  heirCandidates() {
    return this.formal()
      .filter((d) => this.enshrineCheck(d).ok)
      .sort((a, b) => (b.root ? this.rootOf(b).mul : 0) - (a.root ? this.rootOf(a).mul : 0)
        || b.gongxian - a.gongxian);
  }

  enshrine(id) {
    const d = this.byId(id);
    const chk = this.enshrineCheck(d);
    if (!chk.ok) return { ok: false, msg: chk.why };
    const si = this.stepInfo(d.step);
    d.step = 9;
    d.enshrinedDay = this.save.day;
    d.enshrinedBy = this.save.sect.founder;
    d.realm = clamp(Math.max(d.realm, STEPS[8].realmFrom), 1, REALM_MAX);
    d.prog = 0;
    d.state = 'cultivate';
    d.life = Math.max(d.life, baseLife(d));
    d.loyalty = clamp(d.loyalty + 12, 0, 100);
    this._touchDisc();
    this.save.stats.peakStep = Math.max(this.save.stats.peakStep || 1, 9);
    this.addRenown(40);
    this.chronicle('enshrine', '祖师册封', `${d.name} · 亲传`,
      `${si.title}${d.name}（${this.rootOf(d).name}）蒙祖师亲册，列第九步亲传，入弟子阁听事。`);
    this.msg(`祖师册封：${d.name} 为亲传弟子。`, 'story');
    return { ok: true, msg: `${d.name} 已列亲传`, disciple: d };
  }

  /* 弟子阁轮值：阁老由第八步以上弟子轮流担任，不终身占席。
   * 每 120 日换一席，卸任者回弟子列，候补中功勋最高者顶上。 */
  rotateElder() {
    const s = this.save;
    if (!this.modOpen('org')) return null;
    const seats = s.posts.dizige || [];
    const holder = seats.map((id, i) => ({ id, i })).filter((x) => x.id);
    if (!holder.length) return null;
    const pickOne = holder[s.day % holder.length];
    const out = this.byId(pickOne.id);
    const candidates = s.disciples.filter((d) => d.id !== pickOne.id
      && this.eligible('dizige', d)
      && !seats.includes(d.id)
      && !s.posts.hufatang.includes(d.id)
      && !s.posts.zhanglaohui.includes(d.id));
    if (!candidates.length) return null;
    candidates.sort((a, b) => this.electScore(b).total - this.electScore(a).total);
    const next = candidates[0];
    s.posts.dizige[pickOne.i] = next.id;
    this.chronicle('elder', '弟子阁轮值', `${out ? out.name : '空席'} → ${next.name}`,
      `弟子阁${INSTITUTIONS.find((x) => x.key === 'dizige').seats[pickOne.i]}一职轮值，${out ? `${out.name}卸任还列，` : ''}${next.name}接任。`);
    return { out, next, seat: pickOne.i };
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

  /* 席位资格：弟子阁只要修为到第八步即可入，阁老由其中轮值（祖师册封第九步另算） */
  eligible(inst, d) {
    if (inst === 'dizige') return d.type === 'formal' && (d.step >= 8 || d.step === 9);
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
    this.save.posts[inst][idx] = id;
    d.state = 'post';
    this.msg(`${d.name} 出任${INSTITUTIONS.find((i) => i.key === inst).name}·${INSTITUTIONS.find((i) => i.key === inst).seats[idx]}。`, 'good');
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
    this.applyEffect(opt.effect || {});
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
    const cost = this.buildCost(key);
    for (const [k, v] of Object.entries(cost)) if ((this.save.res[k] || 0) < v) return { ok: false, msg: `${RES_BY_KEY[k].name} 不足` };
    this.addRes(Object.fromEntries(Object.entries(cost).map(([k, v]) => [k, -v])));
    this.save.fac[key] = lv + 1;
    if (key === 'lingtian' && this.save.fac.lingtian >= 2) this.unlockLayer(2);
    if (key === 'gongfang' && this.save.fac.gongfang >= 1) this.unlockLayer(3);
    this.msg(`${f.name} 升至 ${lv + 1} 级。`, 'good');
    return { ok: true, msg: '建造完成' };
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
  save.policy.areas = Object.assign({ seat: true, recruit: true, heal: true, prod: true }, save.policy.areas || {});
  save.policy.recruit = Object.assign({ minRoot: 'fan' }, save.policy.recruit || {});
  save.policy.laws = Object.assign({ morning: true, curfew: false, bounty: false }, save.policy.laws || {});
  save.matterState = Object.assign({ snooze: {}, seen: {}, seenDay: 0 }, save.matterState || {});
  save.news = Array.isArray(save.news) ? save.news : [];
  save.v = VERSION;
  return save;
}

export { STORY_NODES, STORY_BY_ID, ENDINGS, LAYERS, REGIONS, MISSION_TEMPLATES, INSTITUTIONS, FACILITIES, RESOURCES, RES_BY_KEY, TECHNIQUES, SPIRIT_ROOTS, PHYSIQUES, REALMS, STEPS, RANDOM_EVENTS, OFFLINE_CAP_DAYS };
