// 惨劇RoopeR 模擬器 — 資料（First Steps / Basic Tragedy Χ）
// 角色、行動卡圖片：惨劇コモンズ5th（BakaFire／紺ノ玲, CC BY-SA 2.1 JP）
// 文字依官方サマリーシート（summary_004 / summary_005）與角色卡整理。
'use strict';

var TL = {};

// ---- 版圖 ---------------------------------------------------------------
// 版面：病院(左上) 神社(右上) 都市(左下) 学校(右下)
TL.BOARDS = [
  { id: 'hospital', name: '病院', r: 0, c: 0, img: 'img/board/hospital.jpg' },
  { id: 'shrine',   name: '神社', r: 0, c: 1, img: 'img/board/shrine.jpg' },
  { id: 'city',     name: '都市', r: 1, c: 0, img: 'img/board/city.jpg' },
  { id: 'school',   name: '学校', r: 1, c: 1, img: 'img/board/school.jpg' }
];
TL.BOARD = {}; TL.BOARDS.forEach(function (b) { TL.BOARD[b.id] = b; });

// ---- 角色 ---------------------------------------------------------------
// lim: 不安臨界  area: 初期エリア  forbid: 禁止エリア  tags: 属性
// gw: 友好能力 [{n:必要友好, once:1ループ1回, text, fx:效果代碼, noRefuse:拒否不可}]
TL.CHARS = [
  { id: 'boy', no: 1, name: '男子学生', lim: 2, area: 'school', forbid: [], tags: ['学生', '少年'],
    gw: [{ n: 2, text: '同一エリアの自身以外の学生1人から不安カウンターを1つ取り除く。', fx: 'parMinusStudent' }] },
  { id: 'girl', no: 2, name: '女子学生', lim: 3, area: 'school', forbid: [], tags: ['学生', '少女'],
    gw: [{ n: 2, text: '同一エリアの自身以外の学生1人から不安カウンターを1つ取り除く。', fx: 'parMinusStudent' }] },
  { id: 'rich', no: 3, name: 'お嬢様', lim: 1, area: 'school', forbid: [], tags: ['学生', '少女'],
    gw: [{ n: 3, text: '学校か都市にいないと使えない。同一エリアのキャラクター1人に友好カウンターを1つ置く。', fx: 'richGw' }] },
  { id: 'miko', no: 4, name: '巫女', lim: 2, area: 'shrine', forbid: ['city'], tags: ['学生', '少女'],
    gw: [{ n: 3, text: '神社にいないと使えない。神社から暗躍カウンターを1つ取り除く。', fx: 'mikoIntr' },
         { n: 5, once: 1, text: '同一エリアのキャラクター1人の役職を知る。', fx: 'roleSameArea' }] },
  { id: 'police', no: 5, name: '刑事', lim: 3, area: 'city', forbid: [], tags: ['大人', '男性'],
    gw: [{ n: 4, once: 1, text: 'このループで発生した事件1つの犯人を知る。', fx: 'culpritOccurred' },
         { n: 5, once: 1, text: '同一エリアのキャラクター1人に護衛カウンターを1つ置く。護衛カウンターが置かれたキャラクターが死亡する場合、代わりに護衛カウンターを1つ取り除く。', fx: 'guard' }] },
  { id: 'office', no: 6, name: 'サラリーマン', lim: 2, area: 'city', forbid: ['school'], tags: ['大人', '男性'],
    gw: [{ n: 3, text: 'このキャラクターの役職を知る。', fx: 'roleSelf' }] },
  { id: 'informer', no: 7, name: '情報屋', lim: 3, area: 'city', forbid: [], tags: ['大人', '女性'],
    gw: [{ n: 5, once: 1, text: 'ルールXの名前1つを宣言する。脚本家は脚本に使われているルールXのうち、宣言された名前でないもの1つを公開する。', fx: 'informer' }] },
  { id: 'doctor', no: 8, name: '医者', lim: 2, area: 'hospital', forbid: [], tags: ['大人', '男性'],
    gw: [{ n: 2, text: '同一エリアの自身以外のキャラクターから不安カウンターを1つ取り除く。または不安カウンターを1つ置く。このキャラクターが友好無視を持ち、さらに友好カウンターが2つ以上置かれている場合、脚本家はこの能力を脚本家能力フェイズに使用できる。', fx: 'doctorPar' },
         { n: 3, text: 'このループ中、入院患者は禁止エリアを失い、病院以外に移動できるようになる。', fx: 'freePatient' }] },
  { id: 'patient', no: 9, name: '入院患者', lim: 2, area: 'hospital', forbid: ['shrine', 'city', 'school'], tags: ['少年'], gw: [] },
  { id: 'rep', no: 10, name: '委員長', lim: 2, area: 'school', forbid: [], tags: ['学生', '少女'],
    gw: [{ n: 2, once: 1, text: 'リーダーは自身の行動カードのうち、1ループ1回制限かつ使用済みのものを1つ選び、それを手札に戻す。', fx: 'repCard' }] },
  { id: 'mystery', no: 11, name: 'イレギュラー', lim: 3, area: 'school', forbid: [], tags: ['学生', '少年'],
    trait: '脚本作成時、このキャラクターはルールより追加された役職とすることができない。そしてパーソンとなる代わりに、選ばれたルールにより追加されないいずれかの役職となる。',
    gw: [{ n: 3, text: '第2ループ以降でないと使えない。このキャラクターの役職を知る。この能力は友好無視や絶対友好無視で拒否されない。', fx: 'mysteryRole', noRefuse: 1 }] },
  { id: 'alien', no: 12, name: '異世界人', lim: 2, area: 'shrine', forbid: ['hospital'], tags: ['少女'],
    gw: [{ n: 4, once: 1, text: '同一エリアの自身以外のキャラクター1人を死亡させる。', fx: 'kill' },
         { n: 5, once: 1, text: '同一エリアの死体1つを蘇生させる。', fx: 'revive' }] },
  { id: 'god', no: 13, name: '神格', lim: 3, area: 'shrine', forbid: [], tags: ['男性', '女性'],
    trait: '脚本作成時にループ数を1つ指定しておく。このキャラクターはそのループまでの間、ループの準備においてボードに配置しない。',
    gw: [{ n: 3, once: 1, text: '事件1つの犯人を知る。', fx: 'culpritAny' },
         { n: 5, text: '同一エリアのキャラクター1人か、自身のいるボードから暗躍カウンターを1つ取り除く。', fx: 'intrMinus' }] },
  { id: 'idol', no: 14, name: 'アイドル', lim: 2, area: 'city', forbid: [], tags: ['学生', '少女'],
    gw: [{ n: 3, text: '同一エリアの自身以外のキャラクター1人から不安カウンターを1つ取り除く。', fx: 'parMinus' },
         { n: 4, text: '同一エリアの自身以外のキャラクター1人に友好カウンターを1つ置く。', fx: 'gwPlus' }] },
  { id: 'journalist', no: 15, name: 'マスコミ', lim: 2, area: 'city', forbid: [], tags: ['大人', '男性'],
    gw: [{ n: 2, text: '自身以外のキャラクター1人に不安カウンターを1つ置く。', fx: 'parPlusAny' },
         { n: 2, text: '同一エリアのキャラクター1人か、自身のいるボードに暗躍カウンターを1つ置く。', fx: 'intrPlus' }] },
  { id: 'boss', no: 16, name: '大物', lim: 4, area: 'city', forbid: [], tags: ['大人', '男性'],
    trait: '脚本作成時にボードの名前を一つ指定しておく。ゲームの準備にそのボードに縄張りトークンを置く。以降そのボードは大物のテリトリーとして扱う。脚本家がこのキャラクターの能力を使う場合、テリトリーにいるものとして能力を使用してもよい。',
    gw: [{ n: 5, once: 1, text: 'テリトリーにいる自身以外のキャラクター1人の役職を知る。', fx: 'roleTurf' }] },
  { id: 'nurse', no: 17, name: 'ナース', lim: 3, area: 'hospital', forbid: [], tags: ['大人', '女性'],
    gw: [{ n: 2, text: '同一エリアの自身以外のキャラクターのうち、不安臨界以上の不安カウンターが置かれているもの1人から不安カウンターを1つ取り除く。この能力は友好無視や絶対友好無視で拒否されない。', fx: 'nursePar', noRefuse: 1 }] },
  { id: 'henchman', no: 18, name: '手先', lim: 1, area: '*', forbid: [], tags: ['大人', '男性'],
    trait: 'このキャラクターの初期エリアは、各ループの準備で脚本家が任意に決定する。',
    gw: [{ n: 3, text: 'このループ中、このキャラクターは自身が犯人の事件を発生させなくなる。', fx: 'henchStop' }] },
  { id: 'scientist', no: 19, name: '学者', lim: 2, area: 'hospital', forbid: [], tags: ['大人', '男性'],
    trait: '各ループ開始時に、このキャラクターに友好カウンター、不安カウンター、暗躍カウンターのいずれかを1つ置く。',
    gw: [{ n: 3, text: 'このキャラクターから全てのカウンターを取り除く。その後、Exゲージを使用しているならば、その値を1増加または減少させる。', fx: 'sciClear' }] },
  { id: 'illusion', no: 20, name: '幻想', lim: 3, area: 'shrine', forbid: [], tags: ['虚構', '女性'],
    trait: '行動カードをセットできない。同一エリアのボードにセットされた行動カードの効果は、このキャラクターにも与えられる。',
    gw: [{ n: 3, once: 1, text: '同一エリアのキャラクター1人を任意のボードに移動させる。', fx: 'illMove' },
         { n: 4, text: 'このキャラクターをボードから取り除く。', fx: 'illRemove' }] }
];
TL.CHAR = {};
TL.CHARS.forEach(function (c) {
  TL.CHAR[c.id] = c;
  var n = ('0' + c.no).slice(-2);
  c.img = 'img/chara_cards/character_' + n + '_1.png';
  c.imgDead = 'img/chara_cards/character_' + n + '_0.png';
});

// ---- 役職 ---------------------------------------------------------------
// refuse: 0 / 'gw'(友好無視) / 'abs'(絶対友好無視)
TL.ROLES = {
  'パーソン':     { refuse: 0, text: '（能力なし）' },
  'キーパーソン': { refuse: 0, text: '【強制：このキャラクターの死亡時】主人公は敗北し、直ちにループを終了する。' },
  'キラー':       { refuse: 'gw', text: '【任意能力：ターン終了フェイズ】同一エリアのキーパーソンに[暗躍C]が2つ以上→キーパーソンを死亡させる。\n【任意能力：ターン終了フェイズ】このキャラクターに[暗躍C]が4つ以上→主人公を死亡させる。' },
  'クロマク':     { refuse: 'gw', text: '【任意能力：脚本家能力フェイズ】同一エリアのキャラクター1人、またはこのキャラクターのいるボードに[暗躍C]を1つ置く。' },
  'カルティスト': { refuse: 'abs', text: '【任意能力：行動解決フェイズ】同一エリアのキャラクター、またはこのキャラクターのいるボードへの暗躍禁止を無視してもよい。' },
  'ミスリーダー': { refuse: 0, max: 1, text: '【任意能力：脚本家能力フェイズ】同一エリアのキャラクター1人に[不安C]を1つ置く。' },
  'シリアルキラー': { refuse: 0, text: '【強制：ターン終了フェイズ】このキャラクターと同一エリアにいるキャラクターが1人だけ→そのキャラクターを死亡させる。' },
  'マイナス':     { refuse: 'gw', text: '（友好無視のみ）' },
  'フレンド':     { refuse: 0, max: 2, text: '【敗北条件：ループ終了時】このカードが死亡している。その場合、このカードの役職を公開する。\n【強制：ループ開始時】このキャラクターの役職が公開されたことがある→このキャラクターに[友好C]を1つ置く。' },
  'タイムトラベラー': { refuse: 0, text: '【強制：常時】このキャラクターは死亡しない。\n【強制：行動解決フェイズ】このキャラクターへの友好禁止を無視する。\n【任意能力：最終日のターン終了フェイズ】このキャラクターに[友好C]が2つ以下→主人公は敗北し、直ちにループを終了する。' },
  'ウィッチ':     { refuse: 'abs', text: '（絶対友好無視のみ）' },
  'ラバーズ':     { refuse: 0, text: '【強制：メインラバーズの死亡時】このキャラクターに[不安C]を6つ置く。' },
  'メインラバーズ': { refuse: 0, text: '【強制：ラバーズの死亡時】このキャラクターに[不安C]を6つ置く。\n【任意能力：ターン終了フェイズ】このキャラクターに[暗躍C]が1つ以上かつ[不安C]が3つ以上→主人公を死亡させる。' },
  'ファクター':   { refuse: 'gw', text: '【強制：常時】学校に[暗躍C]が2つ以上→このキャラクターはミスリーダーの能力を得る。（役職自体は変化しない。）\n【強制：常時】都市に[暗躍C]が2つ以上→このキャラクターはキーパーソンの能力を得る。（役職自体は変化しない。）' }
};

// ---- 事件 ---------------------------------------------------------------
TL.INCIDENTS = {
  '殺人事件':   '犯人と同一エリアにいる犯人以外のキャラクター1人を死亡させる。',
  '不安拡大':   '任意のキャラクター1人に[不安C]を2つ置き、別のキャラクター1人に[暗躍C]を1つ置く。',
  '邪気の汚染': '神社に[暗躍C]を2つ置く。',
  '自殺':       '犯人は死亡する。',
  '病院の事件': '病院に[暗躍C]が1つ以上→病院にいるすべてのキャラクターを死亡させる。\n病院に[暗躍C]が2つ以上→主人公を死亡させる。',
  '遠隔殺人':   '[暗躍C]が2つ以上置かれたキャラクター1人を死亡させる。',
  '行方不明':   '犯人を任意のボードに移動させる。その後、犯人のいるボードに[暗躍C]を1つ置く。',
  '流布':       '任意のキャラクター1人から[友好C]を2つ取り除き、別のキャラクター1人に[友好C]を2つ置く。',
  '蝶の羽ばたき': '犯人と同一エリアにいるキャラクター1人にいずれかのカウンターを1つ置く。'
};

// ---- 惨劇セット ---------------------------------------------------------
// roles: {役職: 人数}  minus: マイナス 0~2 人可変
TL.SETS = {
  FS: {
    name: 'First Steps', nX: 1,
    roleOrder: ['キーパーソン', 'キラー', 'クロマク', 'カルティスト', 'ミスリーダー', 'シリアルキラー', 'マイナス', 'フレンド'],
    incidents: ['殺人事件', '不安拡大', '自殺', '病院の事件', '遠隔殺人', '行方不明', '流布'],
    Y: [
      { name: '殺人計画', roles: { 'キーパーソン': 1, 'キラー': 1, 'クロマク': 1 }, text: '' },
      { name: '復讐者の灯火', roles: { 'クロマク': 1 }, text: '【敗北条件：ループ終了時】クロマクの初期エリアに[暗躍C]が2つ以上ある。', lose: 'brainArea2' },
      { name: '守るべき場所', roles: { 'キーパーソン': 1, 'カルティスト': 1 }, text: '【敗北条件：ループ終了時】学校に[暗躍C]が2つ以上ある。', lose: 'school2' }
    ],
    X: [
      { name: '切り裂き魔の影', roles: { 'ミスリーダー': 1, 'シリアルキラー': 1 }, text: '' },
      { name: '不穏な噂', roles: { 'ミスリーダー': 1 }, text: '【任意能力：脚本家能力フェイズ】任意のボード1つに[暗躍C]を1つ置く。（1ループ1回制限）', rumor: 1 },
      { name: '最低の脚本', roles: { 'ミスリーダー': 1, 'マイナス': 2, 'フレンド': 1 }, minus: 1, text: '【任意：脚本作成時】脚本の作成時、マイナスを2人でなく1人や0人追加しても良い。' }
    ]
  },
  BTX: {
    name: 'Basic Tragedy Χ', nX: 2,
    roleOrder: ['キーパーソン', 'キラー', 'クロマク', 'カルティスト', 'タイムトラベラー', 'ウィッチ', 'フレンド', 'ミスリーダー', 'ラバーズ', 'メインラバーズ', 'シリアルキラー', 'ファクター'],
    incidents: ['殺人事件', '不安拡大', '邪気の汚染', '自殺', '病院の事件', '遠隔殺人', '行方不明', '流布', '蝶の羽ばたき'],
    Y: [
      { name: '殺人計画', roles: { 'キーパーソン': 1, 'キラー': 1, 'クロマク': 1 }, text: '' },
      { name: '封印されしモノ', roles: { 'クロマク': 1, 'カルティスト': 1 }, text: '【敗北条件：ループ終了時】神社に[暗躍C]が2つ以上ある。', lose: 'shrine2' },
      { name: '僕と契約しようよ！', roles: { 'キーパーソン': 1 }, text: '【強制：脚本作成時】必ず少女がキーパーソンとなる。\n【敗北条件：ループ終了時】キーパーソンに[暗躍C]が2つ以上ある。', lose: 'kp2', kpGirl: 1 },
      { name: '未来改変プラン', roles: { 'カルティスト': 1, 'タイムトラベラー': 1 }, text: '【敗北条件：ループ終了時】このループ中に蝶の羽ばたきが発生している。', lose: 'butterfly' },
      { name: '巨大時限爆弾Χの存在', roles: { 'ウィッチ': 1 }, text: '【敗北条件：ループ終了時】ウィッチの初期エリアに[暗躍C]が2つ以上ある。', lose: 'witchArea2' }
    ],
    X: [
      { name: '友情サークル', roles: { 'フレンド': 2, 'ミスリーダー': 1 }, text: '' },
      { name: '恋愛風景', roles: { 'ラバーズ': 1, 'メインラバーズ': 1 }, text: '' },
      { name: '潜む殺人鬼', roles: { 'フレンド': 1, 'シリアルキラー': 1 }, text: '' },
      { name: '不穏な噂', roles: { 'ミスリーダー': 1 }, text: '【任意能力：脚本家能力フェイズ】任意のボード1つに[暗躍C]を1つ置く。（1ループ1回制限）', rumor: 1 },
      { name: '妄想拡大ウイルス', roles: { 'ミスリーダー': 1 }, text: '【強制：常時】パーソンは[不安C]が3つ以上置かれている限り、役職がシリアルキラーに変更される。', virus: 1 },
      { name: '因果の糸', roles: { 'ミスリーダー': 1 }, text: '【強制：ループ開始時】ひとつ前のループ終了時に[友好C]の置かれていた全キャラクターに[不安C]を2つ置く。', thread: 1 },
      { name: '不定因子χ', roles: { 'ファクター': 1 }, text: '' }
    ]
  }
};

// ---- 行動カード ---------------------------------------------------------
// k: 種類  v: 數值  once: 1ループ1回  mv: 移動方向 'v'(縦) 'h'(横) 'd'(斜)
TL.MM_CARDS = [
  { id: 'm1', k: 'par', v: 1, name: '不安+1', img: 'mastermind_cards_01' },
  { id: 'm2', k: 'par', v: 1, name: '不安+1', img: 'mastermind_cards_02' },
  { id: 'm3', k: 'par', v: -1, name: '不安-1', img: 'mastermind_cards_03' },
  { id: 'm4', k: 'noPar', name: '不安禁止', img: 'mastermind_cards_04' },
  { id: 'm5', k: 'noGw', name: '友好禁止', img: 'mastermind_cards_05' },
  { id: 'm6', k: 'intr', v: 1, name: '暗躍+1', img: 'mastermind_cards_06' },
  { id: 'm7', k: 'intr', v: 2, once: 1, name: '暗躍+2', img: 'mastermind_cards_07' },
  { id: 'm8', k: 'mv', mv: 'v', name: '移動↕', img: 'mastermind_cards_08' },
  { id: 'm9', k: 'mv', mv: 'h', name: '移動↔', img: 'mastermind_cards_09' },
  { id: 'm10', k: 'mv', mv: 'd', once: 1, name: '移動✕', img: 'mastermind_cards_10' }
];
TL.P_CARDS = [
  { id: 'p1', k: 'par', v: 1, name: '不安+1', img: '01' },
  { id: 'p2', k: 'par', v: -1, once: 1, name: '不安-1', img: '02' },
  { id: 'p3', k: 'gw', v: 1, name: '友好+1', img: '03' },
  { id: 'p4', k: 'gw', v: 2, once: 1, name: '友好+2', img: '04' },
  { id: 'p5', k: 'noIntr', name: '暗躍禁止', img: '05' },
  { id: 'p6', k: 'mv', mv: 'v', name: '移動↕', img: '06' },
  { id: 'p7', k: 'mv', mv: 'h', name: '移動↔', img: '07' },
  { id: 'p8', k: 'noMv', once: 1, name: '移動禁止', img: '08' }
];
TL.PROT = ['A', 'B', 'C'];
TL.cardImg = function (owner, cid) {
  if (owner === 'M') {
    if (!cid) return 'img/action_cards/mastermind_cards_0b.png';
    var c = TL.MM_CARDS.filter(function (x) { return x.id === cid; })[0];
    return 'img/action_cards/' + c.img + '.png';
  }
  var L = TL.PROT[owner];
  if (!cid) return 'img/action_cards/protagonist' + L + '_cards_0b.png';
  var p = TL.P_CARDS.filter(function (x) { return x.id === cid; })[0];
  return 'img/action_cards/protagonist' + L + '_cards_' + p.img + '.png';
};
TL.card = function (owner, cid) {
  var arr = owner === 'M' ? TL.MM_CARDS : TL.P_CARDS;
  return arr.filter(function (x) { return x.id === cid; })[0];
};
// 移動合成
TL.MOVE_SUM = function (a, b) {
  if (!a) return b; if (!b) return a;
  if (a === b) return a;
  var s = [a, b].sort().join('');
  return { hv: 'd', dv: 'h', dh: 'v' }[s];
};
TL.moveDest = function (from, mv) {
  var b = TL.BOARD[from], r = b.r, c = b.c;
  if (mv === 'v') r = 1 - r; else if (mv === 'h') c = 1 - c; else if (mv === 'd') { r = 1 - r; c = 1 - c; }
  return TL.BOARDS.filter(function (x) { return x.r === r && x.c === c; })[0].id;
};
