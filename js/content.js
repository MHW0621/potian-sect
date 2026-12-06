/* 破天宗 · 内容库
 *
 * 这一层只放"东西"，不放"规则"：
 * 异动文本、志向、关系、成就、年例。引擎只负责按条件取用与结算。
 *
 * 拆出来的理由很直接：内容会长，规则会改。混在一处，
 * 改一句文案要读两千行逻辑，加一个事件要翻十处 if。
 */

/* ---------- 志向 ----------
 * 弟子入门时定一个去处。志向不是职业分配，是他自己想成为什么样的人。
 * 它给弟子一个"往后数十年在做什么"的答案，也给宗门一条可看的产出结构。
 */
export const AMBITIONS = [
  { key: 'jian', name: '剑修', w: 26, gain: 1.06, power: 1.14,
    desc: '一心求战。境界愈高，出手愈重。' },
  { key: 'dan', name: '丹师', w: 15, gain: 0.95, res: 'danyao', prod: 0.07,
    desc: '守着一炉火。宗门吃的丹药，多半出自这几个人手里。' },
  { key: 'qi', name: '器师', w: 12, gain: 0.95, res: 'qicai', prod: 0.07,
    desc: '打铁、淬火、开刃。材料在他们手里才算成器。' },
  { key: 'fu', name: '符师', w: 8, gain: 0.95, res: 'fulu', prod: 0.07,
    desc: '朱砂落纸。山门的第一道防线，是画出来的。' },
  { key: 'zhen', name: '阵师', w: 8, gain: 0.97, res: 'zhenfa', prod: 0.06,
    desc: '布阵引气。聚灵阵能撑多高，看他们的本事。' },
  { key: 'jiao', name: '教习', w: 12, gain: 0.93, others: 0.008,
    desc: '授业、答疑、批课业。自己慢一点，门下的弟子快一点。' },
  { key: 'zhang', name: '掌事', w: 14, gain: 0.91, elder: 0.015,
    desc: '理案牍、督工役。阁中办事顺不顺，看有没有这样的人。' },
];
export const AMB_BY_KEY = Object.fromEntries(AMBITIONS.map((a) => [a.key, a]));

/* ---------- 关系 ----------
 * 弟子之间不是并列的行。同乡、同批、同门、师徒、道侣、仇敌 ——
 * 六种关系各有它的来处与后果。道侣同修更快，仇敌互相养心魔。
 */
export const BOND_KINDS = {
  tongxiang: { name: '同乡', color: 'jade', drift: 0.6, desc: '从一个地方来，说话口音一样' },
  tongpi: { name: '同批', color: 'jade', drift: 0.4, desc: '同一天进的山门，一起挑过水' },
  tongmen: { name: '同门', color: 'jade', drift: 0.8, desc: '修同一部功法，彼此印证' },
  shitu: { name: '师徒', color: 'gold', drift: 1.0, desc: '一个教，一个学' },
  daolv: { name: '道侣', color: 'rose', drift: 1.4, desc: '结契同修，共渡心魔' },
  choudi: { name: '仇敌', color: 'blood', drift: -1.4, desc: '同门生隙，见面不说话' },
};

/* ---------- 异动 ----------
 * 结构与旧版一致：key / name / weight / tone / minStage / text / options。
 * 新增 tags：讲述者据此加权 —— wealth 富则招劫，pop 人多则生疫，
 * fame 名盛则客来，mood 心气低则内乱，war 兵事。
 *
 * option 支持两种写法：effect（对象，走 applyEffect）或 apply（函数，自定义）。
 */
export const RANDOM_EVENTS = [
  /* ===== 旧版六件，保留 ===== */
  {
    key: 'talent', name: '天才投奔', weight: 5, tone: 1, tags: ['fame'],
    text: '一个十二三岁的孩子独自走到山门外，说家里没人了，问这里收不收。你探他灵根，澄澈得不像是这个年月该有的东西。',
    options: [
      { label: '收入内门，倾力培养', effect: { addDisciple: 'genius', renown: 10 }, result: '孩子跪下磕了三个头。此后的许多年，他会记得这一天。' },
      { label: '先入杂役，看心性', effect: { addDisciple: 'servant', fortune: 3 }, result: '他没有多问，挑起了水桶。' },
    ],
  },
  {
    key: 'raid', name: '妖兽围山', weight: 5, tone: -1, minStage: 1, tags: ['wealth', 'war'],
    text: '夜里山门外有影子在动。巡山队报：约莫三十余头，没有开灵智的领头的，只是饿。',
    options: [
      { label: '出山驱赶', effect: { res: { yaoshou: 40 }, hurt: 2 }, result: '弟子伤了两个，兽群散了，留下一地皮毛。' },
      { label: '闭门不出，任其自去', effect: { res: { lingzhi: -60 }, fortune: -2 }, result: '灵田被啃去大半，但没人受伤。' },
    ],
  },
  {
    key: 'price', name: '灵材涨价', weight: 4, tone: 0, tags: ['wealth'],
    text: '商盟的人带来口信：北边打起来了，炼器材料要涨三成，问宗门要不要先囤一批。',
    options: [
      { label: '囤一批', effect: { res: { lingshi: -300, qicai: 200 } }, result: '库房堆满了矿石，账上空了一块。' },
      { label: '不囤', effect: {}, result: '你算了算，还是省着点用。' },
    ],
  },
  {
    key: 'betray', name: '弟子叛逃', weight: 3, tone: -1, minStage: 2, tags: ['mood'],
    text: '一个外门弟子不见了，带走了一炉丹药和两个杂役。留下的话只有一句：这里太慢了。',
    options: [
      { label: '追回', effect: { res: { danyao: -20 }, loyaltyAll: 5 }, result: '人追回来了，丹药没了。宗内议论了半个月。' },
      { label: '不追，立规', effect: { fortune: -3, renown: 5 }, result: '你把门规刻在石上。走的人不可惜。' },
    ],
  },
  {
    key: 'relic', name: '废墟现世', weight: 3, tone: 1, minStage: 2, tags: [],
    text: '落雁原西边塌了一片地，露出半截石阶。有人说是前代剑修的洞府。',
    options: [
      { label: '立刻派人下去', effect: { res: { qizhen: 1, qicai: 120 }, hurt: 1 }, result: '带回一块残玉，也带回一个伤者。' },
      { label: '封起来，慢慢探', effect: { res: { kuangshi: 100 } }, result: '稳妥，但错过了最好的东西。' },
    ],
  },
  {
    key: 'plague', name: '疫病入城', weight: 3, tone: -1, minStage: 2, tags: ['pop', 'mood'],
    text: '落雁城开始往外烧尸体，风向朝着山门。城主没派人来——他知道宗门也缺药。',
    options: [
      { label: '送药过去', effect: { res: { danyao: -120 }, fortune: 8, renown: 12 }, result: '城里为你立了长生牌位。宗门的丹药见了底。' },
      { label: '闭山门', effect: { fortune: -6 }, result: '山门关了两个月，没人染病，也没人上门。' },
    ],
  },

  /* ===== 天时 ===== */
  {
    key: 'drought', name: '百日无雨', weight: 4, tone: -1, minStage: 1, tags: ['pop'],
    text: '灵田的土裂成龟背。杂役说夜里能听见地底下有声音，像是根在往深处钻。井水降了三尺，再降下去就要改种。',
    options: [
      { label: '引山泉灌田', effect: { res: { lingshi: -220 }, result: '水到了田里，粮保住了' }, result: '泉眼在灵田东头。水流了一夜，土色慢慢回来。花了些灵石雇人开渠，值。' },
      { label: '改种耐旱的灵植', effect: { res: { lingzhi: 80, liangshi: -300 } }, result: '这一季粮少了两成，灵植却多收了一仓。' },
      { label: '不动，听天由命', effect: { res: { liangshi: -520 }, loyaltyAll: -4 }, result: '粮仓薄了一层。有人在私下说，山上的水比山下的还紧。' },
    ],
  },
  {
    key: 'coldwave', name: '寒潮压山', weight: 3, tone: -1, tags: ['pop'],
    text: '雪连着下了十二天。庐舍的炭不够，杂役挤在灶房里睡。有两名弟子冻伤了手，握不住剑。',
    options: [
      { label: '开库发炭', effect: { res: { lingshi: -160 }, loyaltyAll: 8 }, result: '炭发下去那晚，灶房的火没灭。第二天有人扫了整条山道。' },
      { label: '只保正式弟子', effect: { res: { lingshi: -60 }, loyaltyAll: -5 }, result: '弟子们暖了。杂役没说什么，只是那几天柴堆得比往常高。' },
    ],
  },
  {
    key: 'meteor', name: '星陨落雁原', weight: 2, tone: 1, tags: ['fame'],
    text: '半夜一道白光斜着落进原上，砸出一个坑，气浪把山门的灯笼都掀了。天没亮就有散修往那边赶。',
    options: [
      { label: '抢先派人去', effect: { res: { qizhen: 1, qicai: 90 }, hurt: 1 }, result: '抢回一块黑得不反光的石头。有个弟子被余火燎了半边眉毛。' },
      { label: '让给散修，只远远看着', effect: { renown: 6, fortune: 4 }, result: '落雁原上的人记住了：破天宗没跟他们抢。' },
    ],
  },

  /* ===== 人事（宗内） ===== */
  {
    key: 'marriage', name: '同门结契', weight: 4, tone: 1, minStage: 2, tags: ['mood'],
    text: '两个内门弟子在祖师殿外站了一夜，天亮时一起进来，说要结为道侣。按门规，结契须祖师点头。',
    options: [
      { label: '准了，赐一份礼', effect: { res: { lingshi: -260 }, loyaltyAll: 10 }, result: '礼是两柄一样的剑。他们在第七层挂了红，全宗都去喝了酒。' },
      { label: '准，但不赐礼', effect: { loyaltyAll: 4 }, result: '你点了头。他们说谢祖师，声音很轻。' },
      { label: '不许，修行先于私情', effect: { loyaltyAll: -8, renown: 4 }, result: '两人磕头退下。此后三年，他们再没一起出现在人前。' },
    ],
  },
  {
    key: 'feud', name: '同门生隙', weight: 5, tone: -1, minStage: 1, tags: ['mood', 'pop'],
    text: '演武场上两个人打出了真火，一个断了三根肋骨。问起来，都说是对方先动的手。旁边围了三十几个人，没人上前拉。',
    options: [
      { label: '各罚一半月钱，分开编队', effect: { hurt: 1, loyaltyAll: -3 }, result: '罚完，两人再没同过队。伤的那个躺了一个月。' },
      { label: '当众问清缘由', effect: { loyaltyAll: 5, renown: 3 }, result: '问到第三句，其中一个哭了。事情比打架复杂，但至少摆到了台面上。' },
      { label: '逐出挑事者', effect: { renown: 6, loyaltyAll: -4 }, result: '走的那个人在山门外站了很久。留下的人，往后都收着点。' },
    ],
  },
  {
    key: 'burnout', name: '弟子懈怠', weight: 4, tone: -1, minStage: 1, tags: ['mood'],
    text: '连着半个月，晨课到场的人少了三成。执事去查，说不是病，是"修不动了"。有个弟子在课上睡着了，醒了说梦见自己在田里。',
    options: [
      { label: '减课三日，放他们下山', effect: { res: { liangshi: -120 }, loyaltyAll: 9 }, result: '三天后回来的弟子，眼睛比走的时候亮。' },
      { label: '加课，越闲越散', effect: { loyaltyAll: -6, renown: 3 }, result: '人到齐了。课上没人说话，也没人抬头。' },
      { label: '查是谁在带这个风气', effect: { loyaltyAll: -2 }, result: '查出一个人。剩下的都老实了，但也都不说话了。' },
    ],
  },
  {
    key: 'steal', name: '库房失窃', weight: 3, tone: -1, tags: ['wealth'],
    text: '库房少了两匣丹药，锁是好的。守库的杂役跪在门口，说他三天没合眼，真的没看见人。',
    options: [
      { label: '彻查，宁可错抓', effect: { res: { danyao: -30 }, loyaltyAll: -7, renown: 4 }, result: '查出两个杂役，一个确实偷了，另一个是被牵连的。' },
      { label: '不查，补上规矩', effect: { res: { danyao: -60 }, loyaltyAll: 3 }, result: '换了三道锁，加了一本账。东西没找回来。' },
      { label: '当做没发生', effect: { loyaltyAll: -2 }, result: '你把账翻过去。守库的杂役磕了个头，从此再没失过东西。' },
    ],
  },
  {
    key: 'oldservant', name: '老杂役请辞', weight: 3, tone: 0, tags: ['mood'],
    text: '一个在山上待了三十年的老杂役来辞行。他说腿不行了，挑不动水了。他没有要盘缠。',
    options: [
      { label: '留在山上养老', effect: { res: { liangshi: -80 }, loyaltyAll: 8 }, result: '他被安排去看后山的门。每天还是起得比谁都早。' },
      { label: '给足盘缠送下山', effect: { res: { lingshi: -120 }, loyaltyAll: 3 }, result: '他走的时候回头看了三次。山门关上的声音很轻。' },
    ],
  },
  {
    key: 'gossip', name: '流言四起', weight: 3, tone: -1, minStage: 2, tags: ['mood', 'fame'],
    text: '外面在传：破天宗的山门是捡来的，祖师的道印是抢来的。传得有鼻子有眼，连阁中都有人在议论。',
    options: [
      { label: '查源头', effect: { res: { lingshi: -180 }, renown: 8 }, result: '源头在落雁城的一家茶楼。查到了，也就散了。' },
      { label: '公开讲清来历', effect: { renown: 12, loyaltyAll: 4 }, result: '你在山门前站了一个时辰，把事情从头讲了一遍。' },
      { label: '不理', effect: { renown: -8, loyaltyAll: -3 }, result: '流言传了半年，自己淡了。但那半年，来投的人少了一半。' },
    ],
  },
  {
    key: 'promote', name: '执事请功', weight: 4, tone: 1, minStage: 2, tags: ['mood'],
    text: '一个在阁中当差多年的执事递了呈文，列了自己这些年办过的事，末尾一句：不敢求赏，只求祖师知道。',
    options: [
      { label: '升一级，加俸', effect: { res: { lingshi: -200 }, loyaltyAll: 6 }, result: '他捧着新的腰牌，手有点抖。' },
      { label: '只在阁中记名', effect: { loyaltyAll: 2 }, result: '名字记进了簿子。他看完，把呈文收进袖子里。' },
      { label: '压下去，规矩不能破', effect: { loyaltyAll: -4 }, result: '呈文没有回音。他照旧当差，只是话更少了。' },
    ],
  },
  {
    key: 'theft_tech', name: '私授功法', weight: 3, tone: -1, minStage: 2, tags: ['mood'],
    text: '有人把藏经阁的中品功法抄了出去，抄本在落雁城的黑市上卖。抄本的字迹，宗里有人认得。',
    options: [
      { label: '追回抄本，废其修为', effect: { res: { lingshi: -150 }, renown: 8, loyaltyAll: -6 }, result: '抄本追回了大半。被废的那个人，被抬下山的时候没睁眼。' },
      { label: '只追抄本，不追人', effect: { renown: 3, loyaltyAll: 2 }, result: '抄本回来了。那个人还在宗里，只是再没进过藏经阁。' },
      { label: '干脆开放低阶功法', effect: { renown: 10, res: { lingshi: 200 } }, result: '低阶功法开始对外传。黑市卖不动了，来投的人也多了。' },
    ],
  },
  {
    key: 'rival_school', name: '邻宗挑衅', weight: 4, tone: -1, minStage: 2, tags: ['war', 'fame'],
    text: '山脚来了十几个人，自称是三十里外一个小宗的门人，说落雁原这片地方本该是他们的，让破天宗"识相些"。',
    options: [
      { label: '派人打回去', effect: { hurt: 3, renown: 14, res: { yaoshou: 60 } }, result: '打了半个时辰。他们跑得比来时快。' },
      { label: '请他们上山喝茶', effect: { res: { lingshi: -140 }, renown: 5, relation: { shangmeng: 1 } }, result: '茶喝到一半，对方先软了。走的时候还带走两包灵茶。' },
      { label: '闭门不理', effect: { renown: -6, loyaltyAll: -3 }, result: '他们在山下骂了半天，走了。宗里的年轻人有点不服。' },
    ],
  },

  /* ===== 外患 ===== */
  {
    key: 'bandit', name: '流寇过境', weight: 4, tone: -1, minStage: 1, tags: ['wealth', 'war'],
    text: '一伙流寇从北边过来，沿途洗了三个村子，正朝落雁城去。城主派人来问：宗门管不管。',
    options: [
      { label: '出兵拦截', effect: { hurt: 4, renown: 18, res: { lingshi: 300 } }, result: '拦在城外十里。流寇散了，弟子伤了四个，城里送来的谢礼是一车粮。' },
      { label: '只守山门', effect: { renown: -8, fortune: -4 }, result: '流寇没敢上山。山下的事，你们没看见。' },
      { label: '出钱请别家出手', effect: { res: { lingshi: -500 }, renown: 4 }, result: '钱花出去了。事办成了，但没人记得是谁办的。' },
    ],
  },
  {
    key: 'tax', name: '官府加征', weight: 3, tone: -1, minStage: 2, tags: ['wealth'],
    text: '州府来了文书，说山中田产要按新例加征。文书末尾盖着印，客气得很，但意思是：不给不行。',
    options: [
      { label: '照数缴纳', effect: { res: { lingshi: -600 } }, result: '银车下山那天，管钱粮的执事算了一夜账。' },
      { label: '托商盟去说', effect: { res: { lingshi: -260 }, relation: { shangmeng: 2 } }, result: '商盟的人去了趟州府，回来只说了一句：以后这种事，找我们。' },
      { label: '拒缴', effect: { renown: 10, loyaltyAll: -3, fortune: -3 }, result: '文书被退了回去。州府暂时没动，但山下的路开始不好走了。' },
    ],
  },
  {
    key: 'war_refugee', name: '难民叩山', weight: 4, tone: 0, minStage: 2, tags: ['pop'],
    text: '北边的战事烧到了邻郡，山门外聚了二百多口人。老人、孩子、抱着锅的妇人。他们不吵，只是坐着。',
    options: [
      { label: '全收，编入杂役', effect: { res: { liangshi: -700 }, loyaltyAll: 8, renown: 16 }, result: '二百多口人进了山。粮仓空了一半，工坊一夜之间挤满了人。' },
      { label: '只收青壮', effect: { res: { liangshi: -300 }, renown: 6 }, result: '收了六十个能干活的人。剩下的，在天黑前散了。' },
      { label: '施粥三日，不收入', effect: { res: { liangshi: -200 }, renown: 10 }, result: '粥棚搭了三天。第四天早上，山门外一个人都没有了。' },
    ],
  },
  {
    key: 'demon_tide', name: '魔气南侵', weight: 3, tone: -1, minStage: 3, tags: ['war'],
    text: '落雁原东南的林子开始起雾，雾里有东西在走。巡山队回来两个人，其中一个回来后一句话不说，只是发抖。',
    options: [
      { label: '封林，加派巡山', effect: { res: { fulu: -40, lingshi: -200 }, loyaltyAll: 5 }, result: '符箓烧了四十张，雾退了三里。发抖的那个弟子，第七天才开口。' },
      { label: '派人进雾里查', effect: { hurt: 5, res: { qizhen: 1, yaoshou: 120 }, renown: 12 }, result: '查到了源头，一处裂开的旧阵。伤了五个人，带回一件东西。' },
      { label: '不管，先保山门', effect: { fortune: -5 }, result: '雾一直在。山门里的人开始睡不好。' },
    ],
  },
  {
    key: 'poach', name: '他宗挖人', weight: 3, tone: -1, minStage: 2, tags: ['fame', 'mood'],
    text: '天枢剑宗的人私下见了你几个内门弟子，许了席位和丹药。有两个已经收拾了行李，只等你一句话。',
    options: [
      { label: '加俸留人', effect: { res: { lingshi: -420 }, loyaltyAll: 7 }, result: '俸加了。行李又打开了。但你知道，这种事会再来。' },
      { label: '放他们走', effect: { loyaltyAll: -4, renown: 6 }, result: '你亲自送到山门。他们走得很快，没回头。' },
      { label: '把天枢的人赶下山', effect: { relation: { tianshu: -2 }, renown: 8, loyaltyAll: 3 }, result: '人被赶走了。弟子留下了，但其中一个人夜里在哭。' },
    ],
  },
  {
    key: 'beast_king', name: '开智兽王', weight: 2, tone: -1, minStage: 3, tags: ['war'],
    text: '深山里出了一头开了灵智的老猿，占了半座山，收拢了几百头畜生。它派人来传话：山南那片灵田，归它。',
    options: [
      { label: '集结全宗迎战', effect: { hurt: 8, res: { yaoshou: 420, qizhen: 1 }, renown: 24 }, result: '打了三天。老猿退进深山，山南的灵田还在。' },
      { label: '割让那片田', effect: { res: { lingzhi: -300 }, renown: -10, loyaltyAll: -5 }, result: '田让出去了。此后每年少收一季灵植。' },
      { label: '与它谈', effect: { res: { yaoshou: 150 }, renown: 8, fortune: 5 }, result: '谈成了。它守山南，宗门每年给它送一次丹药。' },
    ],
  },
  {
    key: 'plague_in', name: '宗门染疫', weight: 3, tone: -1, minStage: 2, tags: ['pop', 'mood'],
    text: '先是三个杂役发热，两天后是十七个。阁中已经把人隔在第三层，但药不够，人也快不够用了。',
    options: [
      { label: '倾库中丹药救治', effect: { res: { danyao: -260 }, loyaltyAll: 10 }, result: '药下去了，人保住了。库房空得能听见回声。' },
      { label: '只救正式弟子', effect: { res: { danyao: -80 }, loyaltyAll: -10 }, result: '正式弟子都好了。杂役那边，少了十一个人。' },
      { label: '封层，任其自愈', effect: { res: { liangshi: -150 }, loyaltyAll: -6, renown: -4 }, result: '第三层封了二十天。开门的时候，里面很安静。' },
    ],
  },

  /* ===== 机缘 ===== */
  {
    key: 'old_man', name: '山中老者', weight: 3, tone: 1, tags: [],
    text: '一个背着破葫芦的老头在山道上拦住了你，说讨碗水喝。喝完他看了看山门，说：这地方的气，底下是堵着的。',
    options: [
      { label: '请他上山细说', effect: { res: { qizhen: 1 }, fortune: 6 }, result: '他在祖师殿坐了一夜，留下一张图，天亮前走了。图上画的是一处断脉。' },
      { label: '给些盘缠送走', effect: { lingshi: -50, fortune: 2 }, result: '他接了钱，笑了笑，说：你还年轻。' },
      { label: '当他是骗子', effect: { fortune: -3 }, result: '他走了。三个月后，西边的山塌了一块，露出一道裂缝。' },
    ],
  },
  {
    key: 'lost_book', name: '残卷现世', weight: 3, tone: 1, minStage: 2, tags: ['wealth'],
    text: '落雁城的旧书摊上，有一卷被虫蛀过的功法残页。摊主不识货，只当废纸卖。但你能看出那纸是三百年前的东西。',
    options: [
      { label: '买下', effect: { res: { lingshi: -180, qizhen: 1 }, renown: 4 }, result: '残页只有半部。剩下半部，也许在别处。' },
      { label: '不买，记下摊主', effect: {}, result: '你走了。半年后再去，书摊没了。' },
    ],
  },
  {
    key: 'spirit_vein', name: '灵脉微动', weight: 2, tone: 1, minStage: 1, tags: [],
    text: '夜里灵田的水面泛起细纹，像是有东西在底下呼吸。阵师说：断脉在动，也许能接上一段。',
    options: [
      { label: '全力开掘', apply: (g) => { g.save.flags.veinPlus = (g.save.flags.veinPlus || 0) + 1; g.addFortune(8); g.addRes({ kuangshi: -200, lingshi: -300 }); }, result: '接上了一小段。灵田的产，往后每年多一成。' },
      { label: '先观察一季', effect: { fortune: 3 }, result: '你看了一季。它没有停，也没有更旺。' },
    ],
  },
  {
    key: 'wanderer', name: '散修求宿', weight: 4, tone: 1, tags: ['fame'],
    text: '一个独行的散修在山门外求宿一晚。他背上有伤，境界不低，话很少。',
    options: [
      { label: '留他，替他疗伤', effect: { res: { danyao: -60 }, renown: 6, fortune: 4 }, result: '他住了七天。走的时候留下一个名字，说日后可去某处找他。' },
      { label: '只给一晚', effect: {}, result: '他睡在柴房。第二天天亮，人已经走了。' },
      { label: '不收外人', effect: { fortune: -2 }, result: '他走了。山门外的脚印，到林子边就没了。' },
    ],
  },
  {
    key: 'auction_tip', name: '拍卖风声', weight: 3, tone: 1, minStage: 2, tags: ['wealth'],
    text: '商盟送来一张帖子：下月有一场拍卖，压轴是半枚内丹。帖子后面附了一句：若有意，可先看货。',
    options: [
      { label: '去看货，出价', effect: { res: { lingshi: -900, qizhen: 2 } }, result: '半枚内丹入了库。账上少了一大块，但值得。' },
      { label: '只派人看，不出价', effect: { renown: 3 }, result: '人回来了，说了三天那半枚内丹的样子。' },
      { label: '不去', effect: {}, result: '帖子压在案上。一个月后，你听说它被玄阴教买走了。' },
    ],
  },
  {
    key: 'disciple_dream', name: '弟子悟道', weight: 3, tone: 1, minStage: 2, tags: ['mood'],
    text: '一个内门弟子在闭关时突然睁眼，说自己看见了一道门。他把门的样子画了下来，画得极细。',
    options: [
      { label: '让他继续参', apply: (g) => { const d = g.formal().filter((x) => x.step >= 6)[0]; if (d) { d.demon = Math.max(0, d.demon - 40); d.prog = Math.min(g.need(d), d.prog + g.need(d) * 0.3); } g.addRenown(8); }, result: '他参了三个月，出关时境界稳了一层。' },
      { label: '把画收进藏经阁', effect: { res: { qizhen: 1 }, renown: 6 }, result: '画挂在藏经阁最里面。后来有人照着它，悟出了别的东西。' },
    ],
  },
  {
    key: 'fish_jade', name: '溪中得玉', weight: 3, tone: 1, tags: [],
    text: '一个杂役在溪里摸到一块温热的玉，拿回来的时候手还在抖。他说这玉在动，像是有心跳。',
    options: [
      { label: '收进库房', effect: { res: { qizhen: 1 } }, result: '玉入库那天，库房的灯亮了一夜。' },
      { label: '赏给那个杂役', effect: { loyaltyAll: 8 }, result: '杂役把玉挂在脖子上，干活更卖力了。' },
    ],
  },
  {
    key: 'ancient_battle', name: '古战场余响', weight: 2, tone: 1, minStage: 3, tags: ['war'],
    text: '古战场那边传来金铁交鸣的声音，一连三夜。派去的人说，雾里有影子在列阵，看不清脸。',
    options: [
      { label: '带人进去', effect: { hurt: 4, res: { qicai: 300, qizhen: 2 }, renown: 16 }, result: '影子散了。地上留下很多断剑，还有一枚不属于这个年代的印。' },
      { label: '在外围设阵', effect: { res: { zhenfa: -60 }, fortune: 4 }, result: '阵布好，声音就停了。像是有人不想被打扰。' },
    ],
  },

  /* ===== 商贾 ===== */
  {
    key: 'caravan', name: '商队求护', weight: 4, tone: 1, minStage: 1, tags: ['wealth'],
    text: '一支商队在落雁城停了三天，等一个敢护送他们过原的队伍。领队开价不低，但路不好走。',
    options: [
      { label: '接这趟', effect: { hurt: 2, res: { lingshi: 420, liangshi: 200 }, relation: { shangmeng: 1 } }, result: '路上遇了一次劫，打退了。商队到地方后，多给了一成。' },
      { label: '不接', effect: {}, result: '商队第四天走了。听说在路上折了两辆车。' },
    ],
  },
  {
    key: 'shortage', name: '灵药断供', weight: 3, tone: -1, minStage: 2, tags: ['wealth'],
    text: '灵药的价格一夜之间涨了七成，商盟说是南边的药园遭了灾。工坊的丹炉已经停了两座。',
    options: [
      { label: '高价买入', effect: { res: { lingshi: -600, lingyao: 300 } }, result: '药进来了。丹炉重新点起来，账上很不好看。' },
      { label: '改炼低阶丹', effect: { res: { danyao: 60, lingyao: -80 } }, result: '丹药出来了，成色差一些。弟子没说什么。' },
      { label: '停产等跌', effect: { res: { danyao: -100 }, loyaltyAll: -3 }, result: '丹炉冷了两个月。' },
    ],
  },
  {
    key: 'smuggle', name: '私货上门', weight: 3, tone: 0, minStage: 2, tags: ['wealth'],
    text: '有人在夜里摸上山，说手里有一批"来路不明"的炼器材料，价钱只有市面的一半。',
    options: [
      { label: '收', effect: { res: { qicai: 260, lingshi: -220 }, renown: -4 }, result: '材料是好材料。但你知道，这种事会留下把柄。' },
      { label: '报官', effect: { renown: 8, relation: { shangmeng: -1 } }, result: '人被带走了。第二天，商盟的人看你的眼神变了。' },
      { label: '赶走', effect: {}, result: '他走得很急。' },
    ],
  },
  {
    key: 'invest', name: '商盟邀股', weight: 2, tone: 0, minStage: 3, tags: ['wealth'],
    text: '商盟来人，说要在落雁城开一间丹药铺，问破天宗要不要入股。三成股，出灵石，不管事，每年分红。',
    options: [
      { label: '入股', apply: (g) => { g.addRes({ lingshi: -1000 }); g.addRelation('shangmeng', 2); g.save.flags.shopShare = (g.save.flags.shopShare || 0) + 1; }, result: '铺子开起来了。第一年的分红，比预想的少一点，但年年都有。' },
      { label: '不入', effect: {}, result: '铺子还是开了，只是跟破天宗没什么关系。' },
    ],
  },

  /* ===== 宗内政治 ===== */
  {
    key: 'elder_fight', name: '阁老相争', weight: 3, tone: -1, minStage: 2, tags: ['mood'],
    text: '两位阁老在议事时吵了起来，一个拍了案，一个拂袖走了。第二天的阁议，只来了一个人。',
    options: [
      { label: '把两人叫来当面说清', effect: { loyaltyAll: 4, renown: 3 }, result: '说清了。一人认了错，另一人没说话，但第二天来了。' },
      { label: '各打五十，重排次序', effect: { loyaltyAll: -3 }, result: '次序重排了。阁议照开，只是效率慢了一半。' },
      { label: '撤掉一个', effect: { renown: 6, loyaltyAll: -5 }, result: '撤掉的那个，走的时候把案上的卷宗摞得整整齐齐。' },
    ],
  },
  {
    key: 'petition', name: '弟子联名', weight: 3, tone: 0, minStage: 2, tags: ['mood', 'pop'],
    text: '三十几个弟子联名递了一份呈文，请求改选拔之制。呈文写得很客气，但落款按了三十几个手印。',
    options: [
      { label: '召几人来问', effect: { loyaltyAll: 7 }, result: '来了三个人，说了两个时辰。你改了一条。' },
      { label: '驳回', effect: { loyaltyAll: -6, renown: 3 }, result: '呈文退回去了。手印还在上面。' },
      { label: '全准', effect: { loyaltyAll: 10, renown: -4 }, result: '制度改了。老弟子说，这样下去，规矩就没了。' },
    ],
  },
  {
    key: 'favorite', name: '偏私之议', weight: 3, tone: -1, minStage: 2, tags: ['mood'],
    text: '有人在传：祖师偏爱某几个弟子，丹药给得比旁人勤。传的人没有指名，但听的人都知道是谁。',
    options: [
      { label: '公开份例，一律照章', effect: { loyaltyAll: 8, res: { danyao: -60 } }, result: '份例贴在了第三层的墙上。那几个人，往后拿的一样多。' },
      { label: '不理会', effect: { loyaltyAll: -4 }, result: '议论持续了半年。被议论的那几个人，开始躲着人走。' },
      { label: '索性把那几人收为亲传', effect: { renown: 5, loyaltyAll: -6 }, result: '话摆到明面上了。有人服，有人更不服。' },
    ],
  },
  {
    key: 'old_guard', name: '前代遗老', weight: 3, tone: 0, minStage: 1, tags: ['mood'],
    text: '前代留下的那位老弟子在殿外站了很久，最后进来说：祖师，有些旧例，我该跟您说说。',
    options: [
      { label: '坐下听', effect: { renown: 4, loyaltyAll: 5 }, result: '他说了两个时辰，从开山说到上代祖师坐化。有些事，你确实不知道。' },
      { label: '改日再谈', effect: { loyaltyAll: -2 }, result: '他应了一声，退下了。那个"改日"，一直没来。' },
    ],
  },
  {
    key: 'succession', name: '立储之议', weight: 2, tone: 0, minStage: 3, tags: ['mood', 'fame'],
    text: '阁中递了话：祖师年岁渐长，是否该早定亲传，以安人心。话说得很委婉，意思很直。',
    options: [
      { label: '择日册封', effect: { loyaltyAll: 6, renown: 6 }, result: '话传下去，宗里的气氛松了一截。' },
      { label: '此事不急', effect: { loyaltyAll: -4 }, result: '没人再提。但阁中的呈文，从此多了一句"请祖师早定"。' },
    ],
  },
];

/* ---------- 成就 ----------
 * 隐藏轨道。不挂在任务里，不催，达成即入簿。
 * 条件每 30 日复核一次，只增不减。
 */
export const ACHIEVEMENTS = [
  { key: 'first_disciple', name: '开山第一徒', desc: '山门里有了第一个人', cond: (g) => g.save.disciples.length >= 1 },
  { key: 'hundred', name: '百人之宗', desc: '门下满百', cond: (g) => g.save.disciples.length >= 100 },
  { key: 'five_hundred', name: '五百众', desc: '门下满五百', cond: (g) => g.save.disciples.length >= 500 },
  { key: 'thousand', name: '千人之宗', desc: '门下满千，山门已是一座城', cond: (g) => g.save.disciples.length >= 1000 },
  { key: 'first_heir', name: '第一位亲传', desc: '册下第一个亲传弟子', cond: (g) => g.heirCount() >= 1 },
  { key: 'three_heir', name: '三传并列', desc: '同时有三位亲传在册', cond: (g) => g.heirCount() >= 3 },
  { key: 'jindan', name: '金丹在望', desc: '门下有人结丹', cond: (g) => g.maxRealm() >= 10 },
  { key: 'yuanying', name: '元婴', desc: '门下有人成婴', cond: (g) => g.maxRealm() >= 13 },
  { key: 'huashen', name: '化神', desc: '门下有人化神', cond: (g) => g.maxRealm() >= 14 },
  { key: 'feisheng_ready', name: '飞升在即', desc: '门下有人至飞升境', cond: (g) => g.maxRealm() >= 20 },
  { key: 'layer5', name: '五层洞天', desc: '小世界开至第五层', cond: (g) => g.save.layers >= 5 },
  { key: 'layer10', name: '十层问天', desc: '小世界开至第十层', cond: (g) => g.save.layers >= 10 },
  { key: 'zangjing_max', name: '藏经满阁', desc: '藏经阁至顶', cond: (g) => (g.save.fac.zangjing || 0) >= 6 },
  { key: 'juling_max', name: '聚灵大成', desc: '聚灵阵至顶', cond: (g) => (g.save.fac.juling || 0) >= 10 },
  { key: 'renown_1000', name: '名动一方', desc: '声望逾千', cond: (g) => g.save.sect.renown >= 1000 },
  { key: 'renown_3000', name: '正道之望', desc: '声望逾三千', cond: (g) => g.save.sect.renown >= 3000 },
  { key: 'fortune_80', name: '气运加身', desc: '气运至八十', cond: (g) => g.save.sect.fortune >= 80 },
  { key: 'rich', name: '库有余财', desc: '灵石存至一万', cond: (g) => (g.save.res.lingshi || 0) >= 10000 },
  { key: 'granary', name: '仓廪实', desc: '存粮至八千', cond: (g) => (g.save.res.liangshi || 0) >= 8000 },
  { key: 'first_lover', name: '结契', desc: '门下有了第一对道侣', cond: (g) => g.bondCount('daolv') >= 1 },
  { key: 'first_rival', name: '生隙', desc: '门下有了第一对仇敌', cond: (g) => g.bondCount('choudi') >= 1 },
  { key: 'bond_100', name: '人情如网', desc: '宗内关系逾百条', cond: (g) => g.bondCount() >= 100 },
  { key: 'seats_full', name: '三堂满席', desc: '弟子阁、护法堂、长老会俱满', cond: (g) => g.allSeatsFilled() },
  { key: 'exam_master', name: '选拔有序', desc: '累计选拔通过百人', cond: (g) => (g.save.stats.promoted || 0) >= 100 },
  { key: 'no_famine', name: '十年无饥', desc: '开宗满十年且从未断粮', cond: (g) => g.save.day >= 3600 && !g.save.flags.famineHappened },
  { key: 'beast_slayer', name: '镇兽', desc: '击退兽潮十次', cond: (g) => (g.save.stats.beasts || 0) >= 10 },
  { key: 'scholar', name: '著书立说', desc: '宗门史满五百条', cond: (g) => (g.save.story.log || []).length >= 500 },
  { key: 'ambition_master', name: '各得其所', desc: '七种志向各有弟子达到第七步', cond: (g) => g.ambitionMasters() >= 7 },
  { key: 'old_sect', name: '百年宗门', desc: '开宗满百年', cond: (g) => g.save.day >= 36000 },
  { key: 'ending', name: '问天', desc: '走完一条结局', cond: (g) => !!g.save.ended },
];

/* ---------- 年例 ----------
 * 每三年一届论道大会，每两年一场拍卖会。
 * 它们的作用不是给资源，是给时间以刻度 —— 一年里有个能等的东西。
 */
export const YEARLY = {
  assembly: {
    key: 'assembly', name: '论道大会', interval: 1080,
    desc: '三宗五门齐聚，以弟子修为与战力定座次',
    /* 名次对应的声望 */
    rank: [
      { min: 0.8, name: '首座', renown: 120, fortune: 10 },
      { min: 0.55, name: '前列', renown: 70, fortune: 5 },
      { min: 0.3, name: '入席', renown: 30, fortune: 2 },
      { min: 0, name: '末座', renown: 10, fortune: -2 },
    ],
  },
  auction: {
    key: 'auction', name: '拍卖会', interval: 720,
    desc: '商盟在落雁城开槌，奇珍与残卷都在台上',
    lots: [
      { key: 'qizhen', name: '奇珍一枚', price: 800, res: { qizhen: 1 }, desc: '不知来路，摸着有温' },
      { key: 'tech', name: '功法残卷', price: 1200, res: { qizhen: 1 }, flag: 'techScroll', desc: '缺了后半部，前半部也能参' },
      { key: 'herb', name: '百年灵药', price: 500, res: { lingyao: 260 }, desc: '药香压得住整间屋子' },
    ],
  },
};
