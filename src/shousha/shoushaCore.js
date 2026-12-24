// shoushaCore.js — 零前置纯手杀原版化内嵌总控模块（v2.7.0，单插件零本体侵入）
// 职责：
//   1. 首次启动自动写入纯手杀（移动版）默认预设与旧皮肤路径自动迁移
//   2. 维护「纯手杀将池」白名单 + 自动发现并独立开关第三方扩展武将包
//   3. 提供 4 标签高自由度控制台（Alt+S 或右上角原生手杀 + 菜单内打开，默认隐藏悬浮胶囊）
//   4. 挂载完整手杀风 MVP 结算卡（带立绘自适应露头、战绩标签与再来一局/回大厅/查看原结算）
//   5. 提供事件驱动 2v2 排位自由选将运行时补丁与极速省电模式
import { lib, game, ui, get, _status } from 'noname';
import { LOBBY_THEMES, LOBBY_SPLASH_ID, returnToShoushaLobby } from './shoushaLobby.js';
import { initShoushaChooseChar } from './shoushaChooseChar.js';
import { initShoushaControls } from './shoushaControls.js';
import { initShoushaHandFeel } from './shoushaHandFeel.js';
import { initShoushaProAI } from './shoushaProAI.js';
import {
  initShoushaLlmAI,
  LLM_PROVIDERS,
  getLlmConfig,
  saveLlmConfig,
  fetchLlmModels,
  testLlmConnection,
  getLlmRuntimeStats,
  resetLlmCircuitBreaker,
} from './shoushaLlmAI.js';
import { openShoushaGallery } from './shoushaGallery.js';
import { getBannedPacks, getBanCounts, installShoushaBanFilter } from './shoushaBanManager.js';
import { openCardCounter, toggleCardCounter } from './shoushaCardCounter.js';
import { initShoushaGameplayAssist, refreshGameplayAssist } from './shoushaGameplayAssist.js';
import { openQuickSearch, closeQuickSearch, toggleQuickSearch, isQuickSearchOpen } from './shoushaQuickSearch.js';
import { initShoushaHighlights } from './shoushaHighlights.js';
import { initShoushaSocial, openSocialPanel, throwShoushaReaction } from './shoushaSocial.js';
import {
  getAudioState,
  setChannelVolume,
  setGlobalMuted,
  installShoushaAudioMixer,
  playChannelPreview,
} from './shoushaAudio.js';
import { setupOutcropAvatar } from '../ui/outcropAvatar.js';

const EXT_NAME = '手杀原版UI';
const EXT_VERSION = '2.7.0';

const PRESET_UI_ZOOMS = [
  { val: '100%', label: '100%' },
  { val: '125%', label: '125%' },
  { val: '150%', label: '150% 推荐' },
  { val: '175%', label: '175%' },
];

const PRESET_STYLE_SCHEMES = [
  { id: 'off', label: '纯手杀（移动版）' },
  { id: 'on', label: '十周年' },
  { id: 'othersOff', label: '一将成名' },
  { id: 'onlineUI', label: 'OL 经典' },
];

const PRESET_CARD_SKINS = [
  { id: 'shousha', label: '手杀原版' },
  { id: 'gold', label: '手杀金卡' },
  { id: 'caise', label: '全彩卡牌' },
  { id: 'decade', label: '十周年卡面' },
  { id: 'online', label: 'OL 卡面' },
];

const PRESET_BACKGROUNDS = [
  { id: 'ol_bg', label: '经典牌桌' },
  { id: 'xinsha_bg', label: '新杀金纹' },
  { id: 'zhulin_bg', label: '竹林雅韵' },
  { id: 'zhanhuo_bg', label: '战火赤壁' },
  { id: 'taoyuan_bg', label: '桃园结义' },
];

const PRESET_OUTCROPS = [
  { id: 'shousha', label: '手杀露头' },
  { id: 'shizhounian', label: '十周年露头' },
  { id: 'off', label: '关闭露头' },
];

const PRESET_BORDERS = [
  { id: 'one', label: '一阶' },
  { id: 'two', label: '二阶' },
  { id: 'three', label: '三阶' },
  { id: 'four', label: '四阶' },
  { id: 'five', label: '五阶' },
  { id: 'random', label: '随机' },
];

const PRESET_FREE_PAGES = [20, 40, 60, 80];

const PRESET_PROGRESS_BARS = [
  { id: '0', label: '关闭' },
  { id: '1', label: '手杀条' },
  { id: '2', label: '十周年PC' },
  { id: '4', label: '一将成名' },
];

const PRESET_PHASE_TIPS = [
  { id: '0', label: '关闭' },
  { id: '1', label: '手杀提示' },
  { id: '2', label: '十周年' },
  { id: '3', label: 'OL 提示' },
];

const PRESET_PRO_AI_LEVELS = [
  { id: 'off', label: '原版标准' },
  { id: 'advanced', label: '进阶高手' },
  { id: 'master', label: '宗师（推荐）' },
];

const PRESET_GTBB = [
  { id: '0', label: '关闭' },
  { id: '1', label: '手杀' },
  { id: '2', label: '十周年' },
];

const MODE_LABELS = {
  identity: '身份场',
  guozhan: '国战',
  versus: '对决/2v2',
  doudizhu: '斗地主',
  single: '单挑',
  brawl: '乱斗',
};

function getExtBase() {
  return window.decadeUIPath || `${lib.assetURL}extension/${EXT_NAME}/`;
}

// 纯手杀（移动版）推荐默认开启的官方武将包
const SHOUSHA_OFFICIAL_PACKS = [
  'standard',
  'shenhua',
  'extra',
  'yijiang',
  'refresh',
  'sp',
  'sp2',
  'newjiang',
  'mobile',
  'shiji',
  'sb',
  'bingshi',
];

// 官方 1.11.7 内置全部武将包集合（用于区分「官方包」与「用户第三方扩展武将包」）
const ALL_OFFICIAL_PACKS = new Set([
  ...SHOUSHA_OFFICIAL_PACKS,
  'onlyOL',
  'yingbian',
  'clan',
  'huicui',
  'xianding',
  'tw',
  'collab',
  'old',
  'offline',
  'jsrg',
  'diy',
  'key',
  'sixiang',
  'sxrm',
  'gujian',
  'gwent',
  'hearth',
  'mtg',
  'ow',
  'swd',
  'xianjian',
  'yxs',
  'ddd',
  'jiange',
  'xiake',
  'zhuogui',
  'rank',
]);

// 纯手杀（移动版）默认样式预设（off = 移动版/手杀）
const SHOUSHA_STYLE_PRESET = {
  [`extension_${EXT_NAME}_newDecadeStyle`]: 'off',
  [`extension_${EXT_NAME}_outcropSkin`]: 'shousha',
  [`extension_${EXT_NAME}_showDistanceDisplay`]: true,
  [`extension_${EXT_NAME}_borderLevel`]: 'five',
  [`extension_${EXT_NAME}_aloneEquip`]: true,
  [`extension_${EXT_NAME}_bettersound`]: true,
  [`extension_${EXT_NAME}_dynamicSkin`]: true,
  [`extension_${EXT_NAME}_dynamicSkinOutcrop`]: true,
  [`extension_${EXT_NAME}_killEffect`]: true,
  [`extension_${EXT_NAME}_cardPrettify`]: 'shousha',
  [`extension_${EXT_NAME}_cardkmh`]: 'off',
  [`extension_${EXT_NAME}_cardbj`]: 'kb4',
  [`extension_${EXT_NAME}_cardScale`]: '0.19',
  [`extension_${EXT_NAME}_discardScale`]: '0.14',
  [`extension_${EXT_NAME}_autoSelect`]: true,
  [`extension_${EXT_NAME}_hideNativeTopbar`]: true,
  [`extension_${EXT_NAME}_showQuickFab`]: false,
  [`extension_${EXT_NAME}_chooseCharEnhance`]: true,
  [`extension_${EXT_NAME}_chooseCharVoice`]: true,
  [`extension_${EXT_NAME}_shaTargetHints`]: true,
  [`extension_${EXT_NAME}_handAssist`]: true,
  [`extension_${EXT_NAME}_highlightBanner`]: true,
  [`extension_${EXT_NAME}_keyboardControls`]: true,
  [`extension_${EXT_NAME}_doubleClickPlay`]: true,
  [`extension_${EXT_NAME}_dragUpPlay`]: true,
  [`extension_${EXT_NAME}_slideMultiSelect`]: true,
  [`extension_${EXT_NAME}_proAiLevel`]: 'master',
  [`extension_${EXT_NAME}_versusFreeChooseFix`]: true,
  [`extension_${EXT_NAME}_lowPerfMode`]: false,
  [`extension_${EXT_NAME}_jindutiaoYangshi`]: '1',
  [`extension_${EXT_NAME}_GTBBYangshi`]: '0',
  [`extension_${EXT_NAME}_loadingStyle`]: 'othersOn',
  [`extension_${EXT_NAME}_lobbyTheme`]: LOBBY_THEMES[0],
  [`extension_${EXT_NAME}_lobbyMusic`]: true,
  layout: 'nova',
  new_tutorial: true,
  image_background: 'ol_bg',
  ui_zoom: '150%',
  right_click: 'off',
  enable_drag: true,
  hover_handcard: true,
  auto_confirm: true,
  show_splash: 'init',
  splash_style: LOBBY_SPLASH_ID,
  showMax_character_number: 40,
};

function saveCfg(key, val) {
  if (game && typeof game.saveConfig === 'function') {
    game.saveConfig(key, val);
  }
  if (lib.config) lib.config[key] = val;
}

function getAllKnownOfficialPacks() {
  const fromChars = Array.isArray(lib.config?.all?.characters) ? lib.config.all.characters : [];
  const fromSgs = Array.isArray(lib.config?.all?.sgscharacters) ? lib.config.all.sgscharacters : [];
  const merged = [...new Set([...fromChars, ...fromSgs])];
  const known = merged.filter((id) => ALL_OFFICIAL_PACKS.has(id));
  return known.length > 0 ? known : [...ALL_OFFICIAL_PACKS];
}

function discoverThirdPartyPacks() {
  const fromChars = Array.isArray(lib.config?.all?.characters) ? lib.config.all.characters : [];
  const fromSgs = Array.isArray(lib.config?.all?.sgscharacters) ? lib.config.all.sgscharacters : [];
  const merged = [...new Set([...fromChars, ...fromSgs])];
  return merged.filter((id) => !ALL_OFFICIAL_PACKS.has(id));
}

function getEnabledThirdPartyPacks(discovered) {
  const key = `extension_${EXT_NAME}_enabledThirdParty`;
  const raw = lib.config?.[key];
  if (!Array.isArray(raw)) {
    if (discovered.length > 0) {
      saveCfg(key, [...discovered]);
    }
    return [...discovered];
  }
  return raw.filter((id) => discovered.includes(id));
}

function applyShoushaPreset(force = false) {
  const initializedKey = `extension_${EXT_NAME}_presetAppliedV9`;
  const isFirst = lib.config?.[initializedKey] !== true;
  if (!force && !isFirst) return 0;

  let changed = 0;
  for (const [key, val] of Object.entries(SHOUSHA_STYLE_PRESET)) {
    if (force || lib.config?.[key] === undefined) {
      saveCfg(key, val);
      changed++;
    }
  }
  // 升级自旧版时，默认隐藏生硬悬浮按钮并切换到手杀进度条
  if (lib.config?.[`extension_${EXT_NAME}_showQuickFab`] === undefined) {
    saveCfg(`extension_${EXT_NAME}_showQuickFab`, false);
  }
  saveCfg(initializedKey, true);

  const poolModeKey = `extension_${EXT_NAME}_poolMode`;
  const poolMode = lib.config?.[poolModeKey] || 'shousha_plus_ext';
  const missingStandard = !Array.isArray(lib.config?.characters) || !lib.config.characters.includes('standard');
  if (force || poolMode !== 'custom' || missingStandard) {
    const healMode = poolMode === 'custom' ? 'shousha_plus_ext' : poolMode;
    if (poolMode === 'custom') {
      saveCfg(poolModeKey, healMode);
    }
    applyCharacterPool(healMode);
    changed++;
  }
  return changed;
}

function applyCharacterPool(overrideMode = null, overrideThirdParty = null) {
  const mode = overrideMode || lib.config?.[`extension_${EXT_NAME}_poolMode`] || 'shousha_plus_ext';
  const missingStandard = !Array.isArray(lib.config?.characters) || !lib.config.characters.includes('standard');
  if (mode === 'custom' && (overrideMode === 'custom' || !missingStandard)) return null;

  const effectiveMode = mode === 'custom' ? 'shousha_plus_ext' : mode;
  const knownOfficial = getAllKnownOfficialPacks();
  const shoushaOfficial = SHOUSHA_OFFICIAL_PACKS.filter((id) => knownOfficial.includes(id));
  const availableOfficial = shoushaOfficial.length > 0 ? shoushaOfficial : [...SHOUSHA_OFFICIAL_PACKS];
  const discovered = discoverThirdPartyPacks();
  const enabledThird = Array.isArray(overrideThirdParty)
    ? overrideThirdParty.filter((id) => discovered.includes(id))
    : getEnabledThirdPartyPacks(discovered);

  let next;
  if (effectiveMode === 'pure_shousha') {
    next = availableOfficial;
  } else if (effectiveMode === 'all_plus_ext') {
    next = [...new Set([...knownOfficial, ...enabledThird])];
  } else {
    next = [...new Set([...availableOfficial, ...enabledThird])];
  }

  const bannedPackSet = new Set(getBannedPacks());
  const filteredNext = next.filter((id) => !bannedPackSet.has(id));
  if (filteredNext.length > 0) {
    next = filteredNext;
  }

  if (next.length > 0) {
    const saved = [...next];
    saveCfg('characters', saved);
    if (lib.config && lib.config.characters !== saved) {
      lib.config.characters = saved;
    }
  }
  return { mode: effectiveMode, count: next.length, thirdParty: enabledThird };
}

function applyUiZoom(zoomText) {
  const target = typeof zoomText === 'string' && zoomText.endsWith('%') ? zoomText : '150%';
  const num = Math.max(50, Math.min(300, Number.parseInt(target, 10) || 150));
  const normalized = `${num}%`;
  saveCfg('ui_zoom', normalized);
  try {
    game.documentZoom = (game.deviceZoom || 1) * (num / 100);
    if (typeof ui?.updatez === 'function') ui.updatez();
    if (Array.isArray(lib.onresize)) {
      lib.onresize.forEach(fn => {
        if (typeof fn === 'function') fn();
      });
    }
    if (window.decadeUI?.layout?.update) {
      window.decadeUI.layout.update();
    }
  } catch {
    // 忽略缩放刷新异常
  }
}

function loadStylesheet() {
  if (!document.getElementById('shousha-core-style')) {
    const link = document.createElement('link');
    link.id = 'shousha-core-style';
    link.rel = 'stylesheet';
    link.href = `${getExtBase()}src/shousha/shousha-core.css?v=${EXT_VERSION}`;
    document.head.appendChild(link);
  }
  if (!document.getElementById('shousha-gameplay-style')) {
    const gpLink = document.createElement('link');
    gpLink.id = 'shousha-gameplay-style';
    gpLink.rel = 'stylesheet';
    gpLink.href = `${getExtBase()}src/shousha/shousha-gameplay.css?v=${EXT_VERSION}`;
    document.head.appendChild(gpLink);
  }
}

function applyCompactTopbar(enabled) {
  const cfgVal = lib.config?.[`extension_${EXT_NAME}_hideNativeTopbar`];
  const on = enabled === undefined ? cfgVal !== false : !!enabled;
  document.body.classList.toggle('shousha-compact-topbar', on);
}

function applyLowPerfMode(enabled) {
  const cfgVal = lib.config?.[`extension_${EXT_NAME}_lowPerfMode`];
  const on = enabled === undefined ? cfgVal === true : !!enabled;
  document.body.classList.toggle('shousha-low-perf', on);
}

function syncQuickFabVisibility(visible) {
  const show = visible === undefined ? lib.config?.[`extension_${EXT_NAME}_showQuickFab`] === true : !!visible;
  const existing = document.getElementById('shousha-core-fab');
  if (show) {
    if (!existing) {
      const fab = document.createElement('button');
      fab.id = 'shousha-core-fab';
      fab.className = 'shousha-fab';
      fab.textContent = '手杀';
      fab.title = '打开手杀原版UI控制台 (Alt+S)';
      fab.onclick = openPanel;
      document.body.appendChild(fab);
    }
  } else if (existing) {
    existing.remove();
  }
}

function applyBackground(bgId) {
  if (!bgId || bgId === 'default') bgId = 'ol_bg';
  saveCfg('image_background', bgId);
  try {
    if (ui?.background?.style) {
      ui.background.style.backgroundImage = `url("${lib.assetURL}image/background/${bgId}.jpg")`;
      ui.background.style.backgroundSize = 'cover';
      ui.background.style.backgroundPosition = 'center';
    } else if (typeof lib.init?.background === 'function') {
      lib.init.background();
    }
  } catch {
    // 忽略背景切换异常
  }
}

function switchGameMode(mode, submode = null) {
  saveCfg('mode', mode);
  if (submode) {
    if (mode === 'versus') game.saveConfig('versus_mode', submode, 'versus');
    if (mode === 'identity') game.saveConfig('identity_mode', submode, 'identity');
    if (mode === 'guozhan') game.saveConfig('guozhan_mode', submode, 'guozhan');
    saveCfg(`${mode}_mode`, submode);
  }
  game.reload();
}

function getShadowContainer() {
  let host = document.getElementById('shousha-shadow-host');
  if (!host) {
    host = document.createElement('div');
    host.id = 'shousha-shadow-host';
    host.style.cssText = 'position:fixed;inset:0;z-index:9995;pointer-events:none;width:100%;height:100%;';
    host.attachShadow({ mode: 'open' });
    document.body.appendChild(host);
  }
  const shadow = host.shadowRoot;
  if (!shadow.getElementById('shousha-shadow-style')) {
    const link = document.createElement('link');
    link.id = 'shousha-shadow-style';
    link.rel = 'stylesheet';
    link.href = `${getExtBase()}src/shousha/shousha-core.css?v=${EXT_VERSION}`;
    shadow.appendChild(link);
  }
  return shadow;
}

function closePanel() {
  const el = getShadowContainer().getElementById('shousha-core-mask');
  if (el) el.remove();
}

function createSection(titleText) {
  const sec = document.createElement('div');
  sec.className = 'shousha-section';
  const t = document.createElement('div');
  t.className = 'shousha-section-title';
  t.textContent = titleText;
  sec.appendChild(t);
  return sec;
}

function createChoiceGrid(options, currentVal, onPick) {
  const grid = document.createElement('div');
  grid.className = 'shousha-grid';
  const btns = [];
  for (const opt of options) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'shousha-btn';
    if (String(currentVal) === String(opt.id)) b.classList.add('is-active');
    b.textContent = opt.label;
    b.onclick = () => {
      onPick(opt.id);
      for (const item of btns) {
        item.btn.classList.toggle('is-active', String(item.id) === String(opt.id));
      }
    };
    btns.push({ id: opt.id, btn: b });
    grid.appendChild(b);
  }
  return grid;
}

function createSwitchRow(labelText, checked, onChange) {
  const row = document.createElement('label');
  row.className = 'shousha-switch-row';
  const span = document.createElement('span');
  span.textContent = labelText;
  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.checked = Boolean(checked);
  cb.onchange = () => onChange(cb.checked);
  row.append(span, cb);
  return { row, cb };
}

function openPanel() {
  const shadow = getShadowContainer();
  if (shadow.getElementById('shousha-core-mask')) {
    closePanel();
    return;
  }

  const discovered = discoverThirdPartyPacks();
  const currentPoolMode = lib.config?.[`extension_${EXT_NAME}_poolMode`] || 'shousha_plus_ext';
  let draftPoolMode = currentPoolMode;
  const draftThirdParty = new Set(getEnabledThirdPartyPacks(discovered));

  const mask = document.createElement('div');
  mask.id = 'shousha-core-mask';
  mask.className = 'shousha-mask';
  mask.addEventListener('click', (ev) => {
    if (ev.target === mask) closePanel();
  });

  const modal = document.createElement('div');
  modal.className = 'shousha-modal';

  const header = document.createElement('div');
  header.className = 'shousha-header';
  const title = document.createElement('div');
  title.className = 'shousha-title';
  title.textContent = `手杀原版UI 控制台 · v${EXT_VERSION}`;
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'shousha-close';
  closeBtn.textContent = '关闭 (Esc)';
  closeBtn.onclick = closePanel;
  header.append(title, closeBtn);
  modal.appendChild(header);

  // 4 标签导航栏
  const tabsDef = [
    { id: 'match', label: '对局与将池' },
    { id: 'visual', label: '外观与排版' },
    { id: 'control', label: '操作与功能' },
    { id: 'perf', label: '性能与特效' },
  ];
  const tabsBar = document.createElement('div');
  tabsBar.className = 'shousha-tabs';
  const body = document.createElement('div');
  body.className = 'shousha-body';
  const tabBtns = [];
  const panes = {};

  const switchTab = (tabId) => {
    for (const item of tabBtns) {
      item.btn.classList.toggle('is-active', item.id === tabId);
    }
    for (const [pid, pane] of Object.entries(panes)) {
      pane.classList.toggle('is-active', pid === tabId);
    }
    body.scrollTop = 0;
  };

  for (const td of tabsDef) {
    const tb = document.createElement('button');
    tb.type = 'button';
    tb.className = 'shousha-tab';
    tb.textContent = td.label;
    tb.onclick = () => switchTab(td.id);
    tabBtns.push({ id: td.id, btn: tb });
    tabsBar.appendChild(tb);

    const pane = document.createElement('div');
    pane.className = 'shousha-tabpane';
    panes[td.id] = pane;
    body.appendChild(pane);
  }
  modal.append(tabsBar, body);

  // ---------------- Tab 1：对局与将池 ----------------
  const modeSec = createSection('核心模式切换（点击后重启进入）');
  const modeGrid = document.createElement('div');
  modeGrid.className = 'shousha-grid';
  const modes = [
    { label: '斗地主', mode: 'doudizhu', sub: null },
    { label: '排位赛 2v2', mode: 'versus', sub: 'two' },
    { label: '身份场', mode: 'identity', sub: 'normal' },
    { label: '国战', mode: 'guozhan', sub: 'normal' },
  ];
  for (const m of modes) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'shousha-btn';
    if (lib.config?.mode === m.mode && (!m.sub || lib.config?.[`${m.mode}_mode`] === m.sub)) {
      b.classList.add('is-active');
    }
    b.textContent = m.label;
    b.onclick = () => switchGameMode(m.mode, m.sub);
    modeGrid.appendChild(b);
  }
  modeSec.appendChild(modeGrid);
  panes.match.appendChild(modeSec);

  const poolSec = createSection('将池纯净度');
  poolSec.appendChild(
    createChoiceGrid(
      [
        { id: 'shousha_plus_ext', label: '手杀 + 扩展包' },
        { id: 'all_plus_ext', label: '全官方 + 扩展' },
        { id: 'pure_shousha', label: '纯手杀将池' },
        { id: 'custom', label: '自由（原生）' },
      ],
      draftPoolMode,
      (val) => { draftPoolMode = val; },
    ),
  );
  const poolHint = document.createElement('div');
  poolHint.className = 'shousha-hint';
  poolHint.textContent = '纯手杀白名单保留：标准/神话/经典神/一将/界限/SP/新一将/移动版/始计篇/谋攻篇/兵势篇；选择后点击右下角「应用将池并重启」生效。';
  poolSec.appendChild(poolHint);
  panes.match.appendChild(poolSec);

  const extSec = createSection(`已识别的第三方武将包（${discovered.length}）`);
  const packList = document.createElement('div');
  packList.className = 'shousha-pack-list';
  if (discovered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'shousha-hint';
    empty.textContent = '暂未检测到第三方武将包（安装并启用扩展后自动出现在这里）。';
    packList.appendChild(empty);
  } else {
    for (const packId of discovered) {
      const lbl = document.createElement('label');
      lbl.className = 'shousha-pack-item';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = draftThirdParty.has(packId);
      cb.onchange = () => {
        if (cb.checked) draftThirdParty.add(packId);
        else draftThirdParty.delete(packId);
      };
      const nameSpan = document.createElement('span');
      nameSpan.textContent = lib.translate?.[`${packId}_character_config`] || lib.translate?.[packId] || packId;
      lbl.append(cb, nameSpan);
      packList.appendChild(lbl);
    }
  }
  extSec.appendChild(packList);
  panes.match.appendChild(extSec);

  const banSec = createSection('禁用武将包与武将（全模式即时生效）');
  const banRow = document.createElement('div');
  banRow.className = 'shousha-vol-head';
  const banCounts = getBanCounts();
  const banInfo = document.createElement('span');
  banInfo.className = 'shousha-hint';
  banInfo.style.marginTop = '0';
  banInfo.textContent = `当前已禁用 ${banCounts.packCount} 个武将包 · ${banCounts.charCount} 名武将`;
  const openBanBtn = document.createElement('button');
  openBanBtn.type = 'button';
  openBanBtn.className = 'shousha-btn is-primary';
  openBanBtn.textContent = '打开图鉴管理禁用';
  openBanBtn.onclick = () => {
    closePanel();
    openShoushaGallery({ mode: 'characters' });
  };
  banRow.append(banInfo, openBanBtn);
  banSec.appendChild(banRow);
  panes.match.appendChild(banSec);

  const splashSec = createSection('启动流程');
  const splashList = document.createElement('div');
  splashList.className = 'shousha-switch-list';
  splashList.appendChild(
    createSwitchRow('启动时进入手杀主大厅', lib.config?.show_splash !== 'off', (checked) => {
      saveCfg('show_splash', checked ? 'init' : 'off');
      saveCfg('splash_style', LOBBY_SPLASH_ID);
    }).row,
  );
  splashSec.appendChild(splashList);
  panes.match.appendChild(splashSec);

  // ---------------- Tab 2：外观与排版 ----------------
  const styleSec = createSection('整体界面风格（点击后重启生效）');
  styleSec.appendChild(
    createChoiceGrid(PRESET_STYLE_SCHEMES, lib.config?.[`extension_${EXT_NAME}_newDecadeStyle`] || 'off', (id) => {
      saveCfg(`extension_${EXT_NAME}_newDecadeStyle`, id);
      game.reload();
    }),
  );
  panes.visual.appendChild(styleSec);

  const zoomSec = createSection('界面缩放（即时生效，推荐 150%）');
  zoomSec.appendChild(
    createChoiceGrid(
      PRESET_UI_ZOOMS.map(z => ({ id: z.val, label: z.label })),
      String(lib.config?.ui_zoom || '150%'),
      (val) => applyUiZoom(val),
    ),
  );
  panes.visual.appendChild(zoomSec);

  const cardSec = createSection('手牌皮肤（点击后重启生效）');
  cardSec.appendChild(
    createChoiceGrid(PRESET_CARD_SKINS, lib.config?.[`extension_${EXT_NAME}_cardPrettify`] || 'shousha', (id) => {
      saveCfg(`extension_${EXT_NAME}_cardPrettify`, id);
      if (id === 'shousha') {
        saveCfg(`extension_${EXT_NAME}_cardkmh`, 'off');
      } else if (id === 'gold') {
        saveCfg(`extension_${EXT_NAME}_cardkmh`, 'kuang1');
        saveCfg(`extension_${EXT_NAME}_cardbj`, 'kb4');
      }
      game.reload();
    }),
  );
  panes.visual.appendChild(cardSec);

  const bgSec = createSection('牌桌背景（即时切换）');
  bgSec.appendChild(
    createChoiceGrid(PRESET_BACKGROUNDS, lib.config?.image_background || 'ol_bg', (id) => applyBackground(id)),
  );
  panes.visual.appendChild(bgSec);

  const outcropSec = createSection('露头样式与等阶边框');
  outcropSec.appendChild(
    createChoiceGrid(PRESET_OUTCROPS, lib.config?.[`extension_${EXT_NAME}_outcropSkin`] || 'shousha', (id) => {
      saveCfg(`extension_${EXT_NAME}_outcropSkin`, id);
      if (ui?.arena?.dataset) ui.arena.dataset.outcropSkin = id;
    }),
  );
  const borderGap = document.createElement('div');
  borderGap.style.marginTop = '7px';
  borderGap.appendChild(
    createChoiceGrid(PRESET_BORDERS, lib.config?.[`extension_${EXT_NAME}_borderLevel`] || 'five', (id) => {
      saveCfg(`extension_${EXT_NAME}_borderLevel`, id);
      if (ui?.arena?.dataset) ui.arena.dataset.borderLevel = id;
    }),
  );
  outcropSec.appendChild(borderGap);
  panes.visual.appendChild(outcropSec);

  const freeSec = createSection('自由选将每页数量（重新打开选将框生效）');
  freeSec.appendChild(
    createChoiceGrid(
      PRESET_FREE_PAGES.map(n => ({ id: n, label: n === 40 ? '40 将（推荐）' : `${n} 将` })),
      Number(lib.config?.showMax_character_number) || 40,
      (val) => saveCfg('showMax_character_number', Number(val)),
    ),
  );
  panes.visual.appendChild(freeSec);

  const layoutSwSec = createSection('界面融合选项');
  const layoutSw = document.createElement('div');
  layoutSw.className = 'shousha-switch-list';
  layoutSw.append(
    createSwitchRow('精简原生顶部栏（悬停显示）', lib.config?.[`extension_${EXT_NAME}_hideNativeTopbar`] !== false, (checked) => {
      saveCfg(`extension_${EXT_NAME}_hideNativeTopbar`, checked);
      applyCompactTopbar(checked);
    }).row,
    createSwitchRow('显示右上角「手杀」快捷浮标', lib.config?.[`extension_${EXT_NAME}_showQuickFab`] === true, (checked) => {
      saveCfg(`extension_${EXT_NAME}_showQuickFab`, checked);
      syncQuickFabVisibility(checked);
    }).row,
  );
  layoutSwSec.appendChild(layoutSw);
  const lobbyThemeKey = `extension_${EXT_NAME}_lobbyTheme`;
  const lobbyGrid = createChoiceGrid(
    LOBBY_THEMES.map(tn => ({ id: tn, label: `大厅·${tn}` })),
    lib.config?.[lobbyThemeKey] || LOBBY_THEMES[0],
    (tn) => saveCfg(lobbyThemeKey, tn),
  );
  lobbyGrid.style.marginTop = '8px';
  layoutSwSec.appendChild(lobbyGrid);
  panes.visual.appendChild(layoutSwSec);

  // ---------------- Tab 3：操作与功能 ----------------
  const volSec = createSection('音量调节（实时生效）');
  const volCard = document.createElement('div');
  volCard.className = 'shousha-vol-card';
  const volState = getAudioState();

  const volHead = document.createElement('div');
  volHead.className = 'shousha-vol-head';
  const volTip = document.createElement('span');
  volTip.className = 'shousha-hint';
  volTip.style.marginTop = '0';
  volTip.textContent = '独立调节背景音乐、角色语音与卡牌/界面音效';

  const muteBtn = document.createElement('button');
  muteBtn.type = 'button';
  muteBtn.className = 'shousha-vol-mini-btn';
  const syncMuteBtn = (isMuted) => {
    muteBtn.textContent = isMuted ? '恢复声音' : '一键静音';
    muteBtn.classList.toggle('is-muted', isMuted);
  };
  syncMuteBtn(volState.muted);

  const sliderRefs = [];
  const syncAllSliders = (st) => {
    syncMuteBtn(st.muted);
    for (const ref of sliderRefs) {
      const val = st[ref.channel];
      ref.input.value = String(val);
      ref.valEl.textContent = st.muted ? '静音' : `${val}%`;
    }
  };

  muteBtn.onclick = () => {
    const next = setGlobalMuted(!getAudioState().muted);
    syncAllSliders(next);
  };
  volHead.append(volTip, muteBtn);
  volCard.appendChild(volHead);

  const channels = [
    { channel: 'bgm', label: '背景音乐', preview: false },
    { channel: 'voice', label: '角色语音', preview: true },
    { channel: 'sfx', label: '卡牌/界面音效', preview: true },
  ];
  for (const ch of channels) {
    const row = document.createElement('div');
    row.className = 'shousha-vol-row';
    const lbl = document.createElement('span');
    lbl.className = 'shousha-vol-label';
    lbl.textContent = ch.label;

    const input = document.createElement('input');
    input.type = 'range';
    input.min = '0';
    input.max = '100';
    input.step = '5';
    input.className = 'shousha-vol-slider';
    input.value = String(volState[ch.channel]);

    const valEl = document.createElement('span');
    valEl.className = 'shousha-vol-val';
    valEl.textContent = volState.muted ? '静音' : `${volState[ch.channel]}%`;

    input.addEventListener('input', () => {
      const next = setChannelVolume(ch.channel, Number(input.value));
      syncAllSliders(next);
    });

    row.append(lbl, input, valEl);
    if (ch.preview) {
      const testBtn = document.createElement('button');
      testBtn.type = 'button';
      testBtn.className = 'shousha-vol-mini-btn';
      testBtn.textContent = '试听';
      testBtn.onclick = () => playChannelPreview(ch.channel);
      row.appendChild(testBtn);
    } else {
      const spacer = document.createElement('span');
      spacer.className = 'shousha-vol-mini-spacer';
      row.appendChild(spacer);
    }

    sliderRefs.push({ channel: ch.channel, input, valEl });
    volCard.appendChild(row);
  }
  volSec.appendChild(volCard);
  panes.control.appendChild(volSec);

  const opSwSec = createSection('核心功能开关（关闭即停用对应监听）');
  const opSw = document.createElement('div');
  opSw.className = 'shousha-switch-list';
  opSw.append(
    createSwitchRow('手杀选将美化与技能速览（重启生效）', lib.config?.[`extension_${EXT_NAME}_chooseCharEnhance`] !== false, (v) => {
      saveCfg(`extension_${EXT_NAME}_chooseCharEnhance`, v);
    }).row,
    createSwitchRow('选将配音预览（点击/切换武将自动试听）', lib.config?.[`extension_${EXT_NAME}_chooseCharVoice`] !== false, (v) => {
      saveCfg(`extension_${EXT_NAME}_chooseCharVoice`, v);
    }).row,
    createSwitchRow('选中【杀】目标提示标签（无效/破防/不可响应/伤害+1）', lib.config?.[`extension_${EXT_NAME}_shaTargetHints`] !== false, (v) => {
      saveCfg(`extension_${EXT_NAME}_shaTargetHints`, v);
      refreshGameplayAssist();
    }).row,
    createSwitchRow('手牌上限实时预警 & 算点小助手', lib.config?.[`extension_${EXT_NAME}_handAssist`] !== false, (v) => {
      saveCfg(`extension_${EXT_NAME}_handAssist`, v);
      refreshGameplayAssist();
    }).row,
    createSwitchRow('连杀与高光播报特效（一破/双连/癫狂屠戮/妙手回春）', lib.config?.[`extension_${EXT_NAME}_highlightBanner`] !== false, (v) => {
      saveCfg(`extension_${EXT_NAME}_highlightBanner`, v);
    }).row,
    createSwitchRow('端游键鼠快捷键（即时生效）', lib.config?.[`extension_${EXT_NAME}_keyboardControls`] !== false, (v) => {
      saveCfg(`extension_${EXT_NAME}_keyboardControls`, v);
      ui?.skillControl?.update?.();
    }).row,
    createSwitchRow('双击手牌快捷出牌（即时生效）', lib.config?.[`extension_${EXT_NAME}_doubleClickPlay`] !== false, (v) => {
      saveCfg(`extension_${EXT_NAME}_doubleClickPlay`, v);
    }).row,
    createSwitchRow('上滑手牌快速出牌（即时生效）', lib.config?.[`extension_${EXT_NAME}_dragUpPlay`] !== false, (v) => {
      saveCfg(`extension_${EXT_NAME}_dragUpPlay`, v);
    }).row,
    createSwitchRow('弃牌/多选横划批量选牌（即时生效）', lib.config?.[`extension_${EXT_NAME}_slideMultiSelect`] !== false, (v) => {
      saveCfg(`extension_${EXT_NAME}_slideMultiSelect`, v);
    }).row,
    createSwitchRow('独立装备栏', lib.config?.[`extension_${EXT_NAME}_aloneEquip`] !== false, (v) => {
      saveCfg(`extension_${EXT_NAME}_aloneEquip`, v);
    }).row,
    createSwitchRow('智能自动选牌', lib.config?.[`extension_${EXT_NAME}_autoSelect`] !== false, (v) => {
      saveCfg(`extension_${EXT_NAME}_autoSelect`, v);
    }).row,
    createSwitchRow('结算手杀 MVP 卡片', lib.config?.[`extension_${EXT_NAME}_mvpBanner`] !== false, (v) => {
      saveCfg(`extension_${EXT_NAME}_mvpBanner`, v);
    }).row,
    createSwitchRow('2v2 排位自由选将补丁', lib.config?.[`extension_${EXT_NAME}_versusFreeChooseFix`] !== false, (v) => {
      saveCfg(`extension_${EXT_NAME}_versusFreeChooseFix`, v);
    }).row,
  );
  opSwSec.appendChild(opSw);
  const searchBtnRow = document.createElement('div');
  searchBtnRow.style.marginTop = '8px';
  const openSearchBtn = document.createElement('button');
  openSearchBtn.type = 'button';
  openSearchBtn.className = 'shousha-btn is-primary';
  openSearchBtn.textContent = '打开局内卡牌 / 技能搜索 (Alt+F)';
  openSearchBtn.onclick = () => {
    closePanel();
    openQuickSearch();
  };
  searchBtnRow.appendChild(openSearchBtn);
  opSwSec.appendChild(searchBtnRow);
  panes.control.appendChild(opSwSec);

  const aiSec = createSection('AI 战术强度（即时生效，严格公平零作弊）');
  aiSec.appendChild(
    createChoiceGrid(PRESET_PRO_AI_LEVELS, lib.config?.[`extension_${EXT_NAME}_proAiLevel`] || 'master', (id) => {
      saveCfg(`extension_${EXT_NAME}_proAiLevel`, id);
    }),
  );
  const aiHint = document.createElement('div');
  aiHint.className = 'shousha-hint';
  aiHint.textContent = '宗师级优化：动态出牌顺序、铁索属性连招、先拆顺后酒杀、残血集火斩杀、防误伤队友、防瞎砍卖血将、防拆白银帮敌回血、无懈克制留牌、弃牌保命与身份/斗地主/2v2战略。';
  aiSec.appendChild(aiHint);
  panes.control.appendChild(aiSec);

  // ---------------- 大模型 API 接管人机（一键拉取模型） ----------------
  const llmSec = createSection('大模型 API 接管人机（一键拉取模型 · 零作弊）');
  const llmCard = document.createElement('div');
  llmCard.className = 'shousha-llm-card';
  const llmCfg = getLlmConfig();

  const llmEnableRow = createSwitchRow(
    '启用大模型 API 战术大脑（超时/异常秒切本地宗师 AI）',
    llmCfg.enabled,
    (v) => {
      saveLlmConfig({ enabled: v });
      refreshLlmStatsUi();
    },
  );
  llmCard.appendChild(llmEnableRow.row);

  const presetLabel = document.createElement('div');
  presetLabel.className = 'shousha-llm-sub';
  presetLabel.textContent = '服务商预设（点击自动填入接口地址）';
  llmCard.appendChild(presetLabel);

  const presetGrid = document.createElement('div');
  presetGrid.className = 'shousha-llm-presets';
  const presetBtns = [];

  const urlInput = document.createElement('input');
  urlInput.type = 'text';
  urlInput.className = 'shousha-llm-input';
  urlInput.placeholder = '例如：https://api.deepseek.com/v1 或 http://localhost:11434/v1';
  urlInput.value = llmCfg.baseUrl;
  urlInput.spellcheck = false;

  const keyInput = document.createElement('input');
  keyInput.type = 'password';
  keyInput.className = 'shousha-llm-input';
  keyInput.placeholder = 'API Key（本地 Ollama/LM Studio 可留空）';
  keyInput.value = llmCfg.apiKey;
  keyInput.autocomplete = 'off';
  keyInput.spellcheck = false;

  const modelSelect = document.createElement('select');
  modelSelect.className = 'shousha-llm-select';

  const modelInput = document.createElement('input');
  modelInput.type = 'text';
  modelInput.className = 'shousha-llm-input';
  modelInput.placeholder = '也可手动输入模型 ID，如 deepseek-chat';
  modelInput.value = llmCfg.model;
  modelInput.spellcheck = false;

  const llmStatus = document.createElement('div');
  llmStatus.className = 'shousha-llm-status';
  const setLlmStatus = (text, kind = '') => {
    llmStatus.textContent = text;
    llmStatus.classList.remove('is-ok', 'is-err', 'is-busy');
    if (kind) llmStatus.classList.add(kind);
  };

  const populateModelSelect = (models, activeModel) => {
    modelSelect.innerHTML = '';
    const merged = [];
    const seen = new Set();
    const addOpt = (id) => {
      const v = typeof id === 'string' ? id.trim() : '';
      if (!v || seen.has(v)) return;
      seen.add(v);
      merged.push(v);
    };
    if (activeModel) addOpt(activeModel);
    if (Array.isArray(models)) models.forEach(addOpt);

    if (merged.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = '（点击右侧「一键拉取模型」）';
      modelSelect.appendChild(opt);
      return;
    }
    for (const id of merged) {
      const opt = document.createElement('option');
      opt.value = id;
      opt.textContent = id;
      if (id === activeModel) opt.selected = true;
      modelSelect.appendChild(opt);
    }
  };
  populateModelSelect(llmCfg.modelsCache, llmCfg.model);

  const syncPresetActive = (providerId) => {
    for (const item of presetBtns) {
      item.btn.classList.toggle('is-active', item.id === providerId);
    }
  };

  for (const p of LLM_PROVIDERS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `shousha-btn shousha-llm-chip${llmCfg.provider === p.id ? ' is-active' : ''}`;
    b.textContent = p.label;
    b.onclick = () => {
      const patch = { provider: p.id };
      if (p.baseUrl) {
        urlInput.value = p.baseUrl;
        patch.baseUrl = p.baseUrl;
      }
      if (p.suggestedModel && !modelInput.value.trim()) {
        modelInput.value = p.suggestedModel;
        patch.model = p.suggestedModel;
        populateModelSelect(getLlmConfig().modelsCache, p.suggestedModel);
      }
      saveLlmConfig(patch);
      syncPresetActive(p.id);
      setLlmStatus(
        p.requiresKey
          ? `已切换 ${p.label}，填写 Key 后点「一键拉取模型」`
          : `已切换 ${p.label}，可直接点「一键拉取模型」`,
        '',
      );
    };
    presetBtns.push({ id: p.id, btn: b });
    presetGrid.appendChild(b);
  }
  llmCard.appendChild(presetGrid);

  const urlRow = document.createElement('div');
  urlRow.className = 'shousha-llm-row';
  const urlLbl = document.createElement('span');
  urlLbl.className = 'shousha-llm-lbl';
  urlLbl.textContent = '接口地址';
  urlInput.addEventListener('change', () => {
    saveLlmConfig({ baseUrl: urlInput.value.trim() });
  });
  urlRow.append(urlLbl, urlInput);
  llmCard.appendChild(urlRow);

  const keyRow = document.createElement('div');
  keyRow.className = 'shousha-llm-row';
  const keyLbl = document.createElement('span');
  keyLbl.className = 'shousha-llm-lbl';
  keyLbl.textContent = 'API Key';
  const keyToggle = document.createElement('button');
  keyToggle.type = 'button';
  keyToggle.className = 'shousha-vol-mini-btn';
  keyToggle.textContent = '显示';
  keyToggle.onclick = () => {
    const show = keyInput.type === 'password';
    keyInput.type = show ? 'text' : 'password';
    keyToggle.textContent = show ? '隐藏' : '显示';
  };
  keyInput.addEventListener('change', () => {
    saveLlmConfig({ apiKey: keyInput.value.trim() });
  });
  keyRow.append(keyLbl, keyInput, keyToggle);
  llmCard.appendChild(keyRow);

  const modelRow = document.createElement('div');
  modelRow.className = 'shousha-llm-row';
  const modelLbl = document.createElement('span');
  modelLbl.className = 'shousha-llm-lbl';
  modelLbl.textContent = '选择模型';
  modelSelect.addEventListener('change', () => {
    const val = modelSelect.value.trim();
    if (val) {
      modelInput.value = val;
      saveLlmConfig({ model: val });
    }
  });
  const fetchBtn = document.createElement('button');
  fetchBtn.type = 'button';
  fetchBtn.className = 'shousha-btn is-primary shousha-llm-action';
  fetchBtn.textContent = '一键拉取模型';
  modelRow.append(modelLbl, modelSelect, fetchBtn);
  llmCard.appendChild(modelRow);

  const manualRow = document.createElement('div');
  manualRow.className = 'shousha-llm-row';
  const manualLbl = document.createElement('span');
  manualLbl.className = 'shousha-llm-lbl';
  manualLbl.textContent = '当前模型';
  modelInput.addEventListener('change', () => {
    const val = modelInput.value.trim();
    saveLlmConfig({ model: val });
    populateModelSelect(getLlmConfig().modelsCache, val);
  });
  const testBtn = document.createElement('button');
  testBtn.type = 'button';
  testBtn.className = 'shousha-btn shousha-llm-action';
  testBtn.textContent = '测试连通';
  manualRow.append(manualLbl, modelInput, testBtn);
  llmCard.appendChild(manualRow);

  fetchBtn.onclick = async () => {
    const curUrl = urlInput.value.trim();
    const curKey = keyInput.value.trim();
    saveLlmConfig({ baseUrl: curUrl, apiKey: curKey });
    fetchBtn.disabled = true;
    fetchBtn.textContent = '拉取中…';
    setLlmStatus('正在连接接口并拉取可用模型…', 'is-busy');
    const res = await fetchLlmModels({ baseUrl: curUrl, apiKey: curKey, timeoutMs: 10000 });
    fetchBtn.disabled = false;
    fetchBtn.textContent = '一键拉取模型';
    if (res.ok) {
      const updated = getLlmConfig();
      if (res.baseUrl) urlInput.value = res.baseUrl;
      modelInput.value = updated.model;
      populateModelSelect(res.models, updated.model);
      setLlmStatus(`${res.message}，当前已选：${updated.model}`, 'is-ok');
    } else {
      setLlmStatus(res.message, 'is-err');
    }
  };

  testBtn.onclick = async () => {
    const curUrl = urlInput.value.trim();
    const curKey = keyInput.value.trim();
    const curModel = modelInput.value.trim() || modelSelect.value.trim();
    saveLlmConfig({ baseUrl: curUrl, apiKey: curKey, model: curModel });
    testBtn.disabled = true;
    testBtn.textContent = '测速中…';
    setLlmStatus('正在发送连通测速请求…', 'is-busy');
    const res = await testLlmConnection({
      baseUrl: curUrl,
      apiKey: curKey,
      model: curModel,
      timeoutMs: 10000,
    });
    testBtn.disabled = false;
    testBtn.textContent = '测试连通';
    setLlmStatus(res.message, res.ok ? 'is-ok' : 'is-err');
    refreshLlmStatsUi();
  };

  llmCard.appendChild(llmStatus);
  setLlmStatus(
    llmCfg.model
      ? `本地仅存配置不上传 · 当前模型：${llmCfg.model}`
      : 'Key 仅保存在本地配置，不会打印日志或上传；先拉取或填写模型',
    '',
  );

  // 介入策略 / 超时 / 回合上限
  const tuneRow = document.createElement('div');
  tuneRow.className = 'shousha-llm-tune';

  const mkSelectWrap = (title, options, curVal, onChange) => {
    const wrap = document.createElement('label');
    wrap.className = 'shousha-llm-tune-item';
    const span = document.createElement('span');
    span.textContent = title;
    const sel = document.createElement('select');
    sel.className = 'shousha-llm-select';
    for (const optDef of options) {
      const o = document.createElement('option');
      o.value = String(optDef.val);
      o.textContent = optDef.label;
      if (String(curVal) === String(optDef.val)) o.selected = true;
      sel.appendChild(o);
    }
    sel.addEventListener('change', () => onChange(sel.value));
    wrap.append(span, sel);
    return wrap;
  };

  tuneRow.append(
    mkSelectWrap(
      '介入策略',
      [
        { val: 'key_only', label: '关键博弈（省流推荐）' },
        { val: 'full', label: '全流程参与' },
      ],
      llmCfg.scope,
      (v) => saveLlmConfig({ scope: v }),
    ),
    mkSelectWrap(
      '超时回退',
      [
        { val: 2500, label: '2.5 秒' },
        { val: 4000, label: '4 秒（推荐）' },
        { val: 6000, label: '6 秒' },
        { val: 10000, label: '10 秒' },
      ],
      llmCfg.timeoutMs,
      (v) => saveLlmConfig({ timeoutMs: Number(v) }),
    ),
    mkSelectWrap(
      '每回合上限',
      [
        { val: 3, label: '3 次' },
        { val: 4, label: '4 次（推荐）' },
        { val: 6, label: '6 次' },
        { val: 8, label: '8 次' },
      ],
      llmCfg.maxCallsPerTurn,
      (v) => saveLlmConfig({ maxCallsPerTurn: Number(v) }),
    ),
  );
  llmCard.appendChild(tuneRow);

  llmCard.appendChild(
    createSwitchRow('顶部轻量显示 AI 战术思路气泡', llmCfg.showThought, (v) => {
      saveLlmConfig({ showThought: v });
    }).row,
  );

  // 可折叠自定义提示词
  const promptDetails = document.createElement('details');
  promptDetails.className = 'shousha-llm-details';
  const promptSummary = document.createElement('summary');
  promptSummary.textContent = '自定义补充提示词（可选 · 例如：优先集火主公 / 稳健留桃闪）';
  const promptArea = document.createElement('textarea');
  promptArea.className = 'shousha-llm-textarea';
  promptArea.rows = 3;
  promptArea.maxLength = 400;
  promptArea.placeholder = '在此补充你希望 AI 遵循的风格偏好（最多 400 字），留空即使用内置宗师提示词';
  promptArea.value = llmCfg.customPrompt;
  promptArea.addEventListener('change', () => {
    saveLlmConfig({ customPrompt: promptArea.value.trim().slice(0, 400) });
  });
  promptDetails.append(promptSummary, promptArea);
  llmCard.appendChild(promptDetails);

  // 实时运行统计与熔断复位
  const statsBar = document.createElement('div');
  statsBar.className = 'shousha-llm-stats';
  const statsText = document.createElement('span');
  const resetCbBtn = document.createElement('button');
  resetCbBtn.type = 'button';
  resetCbBtn.className = 'shousha-vol-mini-btn';
  resetCbBtn.textContent = '重置熔断';
  resetCbBtn.style.display = 'none';
  resetCbBtn.onclick = () => {
    resetLlmCircuitBreaker();
    setLlmStatus('已手动重置熔断状态', 'is-ok');
    refreshLlmStatsUi();
  };
  statsBar.append(statsText, resetCbBtn);
  llmCard.appendChild(statsBar);

  function refreshLlmStatsUi() {
    const st = getLlmRuntimeStats();
    const stateTag = st.circuitOpen ? '熔断冷却中' : (getLlmConfig().enabled ? '待命中' : '未启用');
    statsText.textContent = `状态:${stateTag} · 调用${st.calls}次 / 成功${st.successes} / 降级${st.fallbacks}${st.avgLatencyMs > 0 ? ` · 均耗${st.avgLatencyMs}ms` : ''}${st.lastReason ? ` · 上次:${st.lastReason}` : ''}`;
    resetCbBtn.style.display = st.circuitOpen || st.consecutiveErrors > 0 ? 'inline-block' : 'none';
  }
  refreshLlmStatsUi();

  llmSec.appendChild(llmCard);
  panes.control.appendChild(llmSec);

  const barSec = createSection('局内进度条样式');
  barSec.appendChild(
    createChoiceGrid(PRESET_PROGRESS_BARS, lib.config?.[`extension_${EXT_NAME}_jindutiaoYangshi`] ?? '1', (id) => {
      saveCfg(`extension_${EXT_NAME}_jindutiaoYangshi`, id);
    }),
  );
  panes.control.appendChild(barSec);

  const tipSec = createSection('阶段提示样式');
  tipSec.appendChild(
    createChoiceGrid(PRESET_PHASE_TIPS, lib.config?.[`extension_${EXT_NAME}_JDTSYangshi`] ?? '0', (id) => {
      saveCfg(`extension_${EXT_NAME}_JDTSYangshi`, id);
    }),
  );
  const keyHint = document.createElement('div');
  keyHint.className = 'shousha-hint';
  keyHint.textContent = '常驻快捷键：Alt+S 控制台 · Alt+C 记牌器 · Alt+F 快捷搜索 · Alt+H 回大厅 · Q/W/E/R 技能 · 双击/上滑出牌 · 弃牌横划多选 · 1-9 选牌 · Space 确定/结束';
  tipSec.appendChild(keyHint);
  panes.control.appendChild(tipSec);

  // ---------------- Tab 4：性能与特效 ----------------
  const perfMasterSec = createSection('一键性能方案');
  const perfSw = document.createElement('div');
  perfSw.className = 'shousha-switch-list';
  let dynCbRef = null;
  let killCbRef = null;
  const lowPerfRow = createSwitchRow('极速省电模式（停用重滤镜与呼吸动画）', lib.config?.[`extension_${EXT_NAME}_lowPerfMode`] === true, (checked) => {
    saveCfg(`extension_${EXT_NAME}_lowPerfMode`, checked);
    applyLowPerfMode(checked);
    if (checked) {
      saveCfg(`extension_${EXT_NAME}_dynamicSkin`, false);
      saveCfg(`extension_${EXT_NAME}_killEffect`, false);
      if (dynCbRef) dynCbRef.checked = false;
      if (killCbRef) killCbRef.checked = false;
    } else {
      saveCfg(`extension_${EXT_NAME}_dynamicSkin`, true);
      saveCfg(`extension_${EXT_NAME}_killEffect`, true);
      if (dynCbRef) dynCbRef.checked = true;
      if (killCbRef) killCbRef.checked = true;
    }
  });
  perfSw.appendChild(lowPerfRow.row);

  const dynRow = createSwitchRow('动态皮肤（Spine 动皮）', lib.config?.[`extension_${EXT_NAME}_dynamicSkin`] !== false, (v) => {
    saveCfg(`extension_${EXT_NAME}_dynamicSkin`, v);
  });
  dynCbRef = dynRow.cb;
  perfSw.appendChild(dynRow.row);

  perfSw.appendChild(
    createSwitchRow('动皮露头显示', lib.config?.[`extension_${EXT_NAME}_dynamicSkinOutcrop`] !== false, (v) => {
      saveCfg(`extension_${EXT_NAME}_dynamicSkinOutcrop`, v);
    }).row,
  );

  const killRow = createSwitchRow('击杀 Spine 特效', lib.config?.[`extension_${EXT_NAME}_killEffect`] !== false, (v) => {
    saveCfg(`extension_${EXT_NAME}_killEffect`, v);
  });
  killCbRef = killRow.cb;
  perfSw.appendChild(killRow.row);

  perfSw.appendChild(
    createSwitchRow('增强音效', lib.config?.[`extension_${EXT_NAME}_bettersound`] !== false, (v) => {
      saveCfg(`extension_${EXT_NAME}_bettersound`, v);
    }).row,
  );
  perfMasterSec.appendChild(perfSw);
  panes.perf.appendChild(perfMasterSec);

  const gtbbSec = createSection('顶部滚动播报（关闭可减少常驻定时器）');
  gtbbSec.appendChild(
    createChoiceGrid(PRESET_GTBB, lib.config?.[`extension_${EXT_NAME}_GTBBYangshi`] ?? '0', (id) => {
      saveCfg(`extension_${EXT_NAME}_GTBBYangshi`, id);
    }),
  );
  panes.perf.appendChild(gtbbSec);

  const statusSec = createSection('当前运行状态');
  const stats = document.createElement('div');
  stats.className = 'shousha-stats';
  const curModeLabel = MODE_LABELS[lib.config?.mode] || lib.config?.mode || '未知';
  const loadedPacksCount = Array.isArray(lib.config?.characters) ? lib.config.characters.length : 0;
  const equippedSkinCount = lib.config?.skin && typeof lib.config.skin === 'object' ? Object.keys(lib.config.skin).length : 0;
  const isLowPerf = lib.config?.[`extension_${EXT_NAME}_lowPerfMode`] === true;
  for (const [val, lbl] of [
    [curModeLabel, '当前模式'],
    [`${loadedPacksCount} 包`, '已启将包'],
    [`${equippedSkinCount} 款`, '已穿皮肤'],
    [isLowPerf ? '极速省电' : '标准画质', '性能档位'],
  ]) {
    const card = document.createElement('div');
    card.className = 'shousha-stat-card';
    const vEl = document.createElement('div');
    vEl.className = 'shousha-stat-val';
    vEl.textContent = val;
    const lEl = document.createElement('div');
    lEl.className = 'shousha-stat-lbl';
    lEl.textContent = lbl;
    card.append(vEl, lEl);
    stats.appendChild(card);
  }
  statusSec.appendChild(stats);
  panes.perf.appendChild(statusSec);

  // ---------------- 底部操作栏 ----------------
  const footer = document.createElement('div');
  footer.className = 'shousha-footer';

  const mkFootBtn = (text, cls, fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `shousha-btn${cls ? ` ${cls}` : ''}`;
    b.textContent = text;
    b.onclick = fn;
    return b;
  };

  footer.append(
    mkFootBtn('返回大厅', '', () => {
      closePanel();
      returnToShoushaLobby();
    }),
    mkFootBtn('武将/皮肤图鉴', '', () => {
      closePanel();
      openShoushaGallery({ mode: 'characters' });
    }),
    mkFootBtn('底层细节设置', '', () => {
      closePanel();
      if (window.decadeUI && typeof window.decadeUI.showConfigWindow === 'function') {
        window.decadeUI.showConfigWindow();
      }
    }),
    mkFootBtn('恢复默认', '', () => {
      applyShoushaPreset(true);
      applyBackground('ol_bg');
      game.reload();
    }),
    mkFootBtn('重启生效', '', () => {
      closePanel();
      game.reload();
    }),
    mkFootBtn('应用将池并重启', 'is-primary', () => {
      saveCfg(`extension_${EXT_NAME}_poolMode`, draftPoolMode);
      saveCfg(`extension_${EXT_NAME}_enabledThirdParty`, [...draftThirdParty]);
      applyCharacterPool(draftPoolMode, [...draftThirdParty]);
      game.reload();
    }),
  );
  modal.appendChild(footer);

  mask.appendChild(modal);
  shadow.appendChild(mask);
  switchTab('match');
}

function isPanelOpen() {
  return Boolean(getShadowContainer().getElementById('shousha-core-mask'));
}

function pickMvpPlayer(isWin) {
  const allPlayers = [];
  if (Array.isArray(game.players)) allPlayers.push(...game.players);
  if (Array.isArray(game.dead)) allPlayers.push(...game.dead);
  if (allPlayers.length === 0) return game.me || null;

  const scorePlayer = (p) =>
    getPlayerStatSum(p, 'damage') * 2 +
    getPlayerStatSum(p, 'kill') * 3 +
    (p?.isAlive?.() ? 1 : 0);

  if (isWin && game.me && typeof game.me.isAlive === 'function') {
    const allies = allPlayers.filter((p) => {
      try {
        return get.attitude(game.me, p) > 0;
      } catch {
        return p === game.me;
      }
    });
    if (allies.length > 0) {
      allies.sort((a, b) => scorePlayer(b) - scorePlayer(a));
      return allies[0];
    }
  }
  return game.me || allPlayers[0];
}

function resolveMvpPortraitCandidates(charId, player) {
  const assetBase = lib.assetURL || '';
  const info = charId ? lib.character?.[charId] : null;
  const isObj = info && typeof info === 'object' && !Array.isArray(info);
  const sex = isObj ? info.sex : (Array.isArray(info) ? info[0] : 'male');
  const silhouette = `${assetBase}image/character/default_silhouette_${sex === 'female' ? 'female' : 'male'}.jpg`;

  const candidates = [];
  const pushUrl = (u) => {
    if (typeof u !== 'string') return;
    const trimmed = u.trim();
    if (!trimmed || candidates.includes(trimmed)) return;
    candidates.push(trimmed);
  };

  // 1. 已穿戴皮肤
  if (charId) {
    const skinRec = lib.config?.skin?.[charId];
    if (Array.isArray(skinRec) && typeof skinRec[1] === 'string' && skinRec[1]) {
      pushUrl(`${assetBase}${skinRec[1].replace(/^\//, '')}`);
    }
  }

  // 2. 牌桌实时渲染头像（可直接兼容扩展武将、自定义皮肤、露头原画）
  const avatarEl = player?.node?.avatar;
  if (avatarEl) {
    let rawBg = avatarEl.style?.backgroundImage || '';
    if (!rawBg && typeof window.getComputedStyle === 'function') {
      try {
        rawBg = window.getComputedStyle(avatarEl).backgroundImage || '';
      } catch {
        rawBg = '';
      }
    }
    const urlMatch = rawBg.match(/url\(\s*["']?([^"')]+)["']?\s*\)/i);
    if (urlMatch && urlMatch[1] && !/default_silhouette/i.test(urlMatch[1])) {
      pushUrl(urlMatch[1]);
    }
  }

  // 3. 武将元数据（支持 img 与 trashBin/tag 中的 ext: / img: / character:）
  if (info) {
    const imgField = isObj ? info.img : '';
    if (typeof imgField === 'string' && imgField) {
      if (imgField.startsWith('ext:')) pushUrl(`${assetBase}extension/${imgField.slice(4)}`);
      else if (/^(https?:|data:|blob:)/i.test(imgField)) pushUrl(imgField);
      else pushUrl(`${assetBase}${imgField.replace(/^\//, '')}`);
    }
    const tags = isObj
      ? (Array.isArray(info.trashBin) ? info.trashBin : [])
      : (Array.isArray(info) && Array.isArray(info[4]) ? info[4] : []);
    for (const tag of tags) {
      if (typeof tag !== 'string') continue;
      if (tag.startsWith('ext:')) {
        pushUrl(`${assetBase}extension/${tag.slice(4)}`);
      } else if (tag.startsWith('img:')) {
        const val = tag.slice(4);
        if (val.startsWith('ext:')) pushUrl(`${assetBase}extension/${val.slice(4)}`);
        else if (/^(https?:|data:|blob:)/i.test(val)) pushUrl(val);
        else pushUrl(`${assetBase}${val.replace(/^\//, '')}`);
      } else if (tag.startsWith('character:')) {
        pushUrl(`${assetBase}image/character/${tag.slice(10)}.jpg`);
      }
    }
  }

  // 4. 官方默认路径与性别剪影兜底
  if (charId) {
    pushUrl(`${assetBase}image/character/${charId}.jpg`);
  }
  pushUrl(silhouette);
  return candidates;
}

function resolveMvpIdentity(player) {
  const modeId = lib.config?.mode || '';
  const raw = player?.identity || '';
  if (modeId === 'doudizhu') {
    if (raw === 'zhu') return { badgeKey: 'dizhu', label: '地主' };
    if (raw === 'fan') return { badgeKey: 'nongmin', label: '农民' };
  }
  const label = (raw && (lib.translate?.[`${raw}2`] || lib.translate?.[raw])) || raw || '-';
  return { badgeKey: raw, label };
}

function getPlayerStatSum(player, key) {
  let sum = 0;
  const stats = Array.isArray(player?.stat) ? player.stat : [];
  for (const s of stats) {
    if (s && Number.isFinite(Number(s[key]))) sum += Number(s[key]);
  }
  return sum;
}

function showMvpBanner(result) {
  if (lib.config?.[`extension_${EXT_NAME}_mvpBanner`] === false) return;
  const shadow = getShadowContainer();
  const old = shadow.getElementById('shousha-mvp-mask');
  if (old) old.remove();

  const isWin = result === true;
  const isLose = result === false;
  const titleName = isWin ? 'shenglizijinse02_1.webp' : (isLose ? 'shibaizihuick_1.webp' : 'tie.webp');

  const mvp = pickMvpPlayer(isWin);
  const charId = mvp?.name || '';
  const charName = (charId && lib.translate?.[charId]) || '无名武将';
  const mvpGroup = mvp?.group || 'qun';
  const mvpIdInfo = resolveMvpIdentity(mvp);
  const roundNum = Math.max(1, Number(game.roundNumber) || 1);
  const mvpDamage = getPlayerStatSum(mvp, 'damage');
  const mvpKill = getPlayerStatSum(mvp, 'kill');
  const curModeLabel = MODE_LABELS[lib.config?.mode] || lib.config?.mode || '经典场';

  const mvpImgBase = `${getExtBase()}assets/mvp/image/`;
  const mvpImagesBase = `${getExtBase()}assets/mvp/images/`;

  const mask = document.createElement('div');
  mask.id = 'shousha-mvp-mask';
  mask.className = 'shousha-mvp-mask';
  mask.addEventListener('click', (ev) => {
    if (ev.target === mask) mask.remove();
  });

  const dialog = document.createElement('div');
  dialog.className = 'shousha-mvp-dialog';
  dialog.style.backgroundImage = `url("${mvpImgBase}dialog.webp")`;

  const titleBar = document.createElement('div');
  titleBar.className = 'shousha-mvp-title-bar';
  const titleImg = document.createElement('img');
  titleImg.className = 'shousha-mvp-title-img';
  titleImg.src = `${mvpImgBase}${titleName}`;
  titleImg.alt = isWin ? '胜利' : (isLose ? '失败' : '平局');
  titleBar.appendChild(titleImg);

  const body = document.createElement('div');
  body.className = 'shousha-mvp-body';

  const banner = document.createElement('div');
  banner.className = 'shousha-mvp-hongqi';
  banner.style.backgroundImage = `url("${mvpImgBase}hongqi.webp")`;
  const bTitle = document.createElement('div');
  bTitle.className = 'shousha-mvp-hq-title';
  bTitle.textContent = isWin ? '胜 利' : (isLose ? '失 败' : '平 局');
  banner.appendChild(bTitle);
  for (const [k, v] of [
    ['模式', curModeLabel],
    ['轮数', `第 ${roundNum} 轮`],
    ['伤害', `${mvpDamage}`],
    ['击杀', `${mvpKill}`],
    ['状态', mvp?.isAlive?.() ? '存活' : '阵亡'],
  ]) {
    const r = document.createElement('div');
    r.className = 'shousha-mvp-hq-row';
    const lk = document.createElement('span');
    lk.textContent = k;
    const rv = document.createElement('strong');
    rv.textContent = v;
    r.append(lk, rv);
    banner.appendChild(r);
  }

  const center = document.createElement('div');
  center.className = 'shousha-mvp-center';

  const ribbon = document.createElement('div');
  ribbon.className = 'shousha-mvp-ribbon';
  const rLeft = document.createElement('img');
  rLeft.src = `${mvpImagesBase}piaodai_zuo.webp`;
  rLeft.alt = '';
  const rMid = document.createElement('img');
  rMid.className = 'shousha-mvp-ribbon-mid';
  rMid.src = `${mvpImagesBase}quanchangzuijia.webp`;
  rMid.alt = '全场最佳';
  const rRight = document.createElement('img');
  rRight.src = `${mvpImagesBase}piaodai_you.webp`;
  rRight.alt = '';
  ribbon.append(rLeft, rMid, rRight);

  const frameWrap = document.createElement('div');
  frameWrap.className = 'shousha-mvp-frame-wrap';
  const pImg = document.createElement('img');
  pImg.className = 'shousha-mvp-portrait';
  const portraitCandidates = resolveMvpPortraitCandidates(charId, mvp);
  let candIdx = 0;
  pImg.src = portraitCandidates[0];
  pImg.alt = charName;
  pImg.addEventListener('load', () => {
    if (pImg.naturalWidth > 0 && pImg.naturalHeight / pImg.naturalWidth >= 1.62) {
      pImg.style.objectPosition = 'center bottom';
    } else {
      pImg.style.objectPosition = 'center top';
    }
  });
  pImg.addEventListener('error', () => {
    candIdx += 1;
    if (candIdx < portraitCandidates.length) {
      pImg.src = portraitCandidates[candIdx];
    }
  });

  const borderImg = document.createElement('img');
  borderImg.className = 'shousha-mvp-border';
  borderImg.src = `${mvpImagesBase}border_${mvpGroup}.webp`;
  borderImg.alt = '';
  borderImg.addEventListener('error', () => {
    borderImg.src = `${mvpImagesBase}border_qun.webp`;
  });

  frameWrap.append(pImg, borderImg);

  if (mvpIdInfo.badgeKey) {
    const idImg = document.createElement('img');
    idImg.className = 'shousha-mvp-id';
    idImg.src = `${mvpImgBase}identity/identity_${mvpIdInfo.badgeKey}.webp`;
    idImg.alt = mvpIdInfo.label;
    idImg.addEventListener('error', () => idImg.remove());
    frameWrap.appendChild(idImg);
  }

  if (mvp === game.me) {
    const meTag = document.createElement('img');
    meTag.className = 'shousha-mvp-me-tag';
    meTag.src = `${mvpImagesBase}mvp_me_tag.webp`;
    meTag.alt = '本人';
    meTag.addEventListener('error', () => meTag.remove());
    frameWrap.appendChild(meTag);
  }

  const stars = document.createElement('div');
  stars.className = 'shousha-mvp-stars';
  for (let i = 0; i < 5; i++) {
    const st = document.createElement('img');
    st.src = `${mvpImagesBase}chr_star_on.webp`;
    st.alt = '';
    stars.appendChild(st);
  }

  const rankRow = document.createElement('div');
  rankRow.className = 'shousha-mvp-rank-row';
  const rankBadge = document.createElement('img');
  rankBadge.src = `${mvpImagesBase}dayuanshuai.webp`;
  rankBadge.alt = '';
  rankBadge.addEventListener('error', () => rankBadge.remove());
  const nameTxt = document.createElement('span');
  nameTxt.textContent = isWin || isLose ? charName : '势均力敌 · 平局';
  rankRow.append(rankBadge, nameTxt);

  center.append(ribbon, frameWrap, stars, rankRow);

  const board = document.createElement('div');
  board.className = 'shousha-mvp-board';
  const tbl = document.createElement('table');
  const thead = document.createElement('tr');
  for (const h of ['武将', '身份', '伤害', '杀敌', '状态']) {
    const th = document.createElement('th');
    th.textContent = h;
    thead.appendChild(th);
  }
  tbl.appendChild(thead);

  const allList = [];
  if (Array.isArray(game.players)) allList.push(...game.players);
  if (Array.isArray(game.dead)) allList.push(...game.dead);
  allList.slice(0, 8).forEach(p => {
    const tr = document.createElement('tr');
    if (p === mvp) tr.className = 'is-mvp';
    const cells = [
      (p.name && lib.translate?.[p.name]) || p.name || '-',
      resolveMvpIdentity(p).label,
      String(getPlayerStatSum(p, 'damage')),
      String(getPlayerStatSum(p, 'kill')),
      p.isAlive?.() ? '存活' : '阵亡',
    ];
    cells.forEach(val => {
      const td = document.createElement('td');
      td.textContent = val;
      tr.appendChild(td);
    });
    tbl.appendChild(tr);
  });
  board.appendChild(tbl);

  body.append(banner, center, board);

  const actions = document.createElement('div');
  actions.className = 'shousha-mvp-actions';
  const mkAct = (text, cls, fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `shousha-btn${cls ? ` ${cls}` : ''}`;
    b.textContent = text;
    b.onclick = fn;
    return b;
  };
  actions.append(
    mkAct('再来一局', 'is-primary', () => {
      mask.remove();
      game.reload();
    }),
    mkAct('返回大厅', '', () => {
      mask.remove();
      returnToShoushaLobby();
    }),
    mkAct('查看原结算', '', () => mask.remove()),
  );

  dialog.append(titleBar, body, actions);
  mask.appendChild(dialog);
  shadow.appendChild(mask);
}

function updateRankedSettlement(result) {
  if (!window.__shoushaRankedMode) return;
  window.__shoushaRankedMode = false;
  const raw = lib.config?.tianti_versus_two;
  const state = raw && typeof raw === 'object'
    ? {
      xxingnum: Math.max(0, Number(raw.xxingnum) || 0),
      count: Math.max(0, Number(raw.count) || 0),
      top: Math.max(1, Number(raw.top) || 100),
    }
    : { xxingnum: 20, count: 60, top: 100 };

  if (result === true) {
    state.xxingnum += 1;
    state.count += 25;
    if (state.count >= state.top) {
      state.count -= state.top;
      state.xxingnum += 1;
    }
  } else if (result === false) {
    if (state.count >= state.top) {
      state.count = Math.max(0, state.count - state.top);
    } else if (state.xxingnum > 0) {
      state.xxingnum -= 1;
      state.count = Math.max(0, state.count - 10);
    }
  }
  saveCfg('tianti_versus_two', state);
}

function wrapGameOver() {
  if (window.__shoushaCoreGameOverWrapped || typeof game.over !== 'function') return;
  window.__shoushaCoreGameOverWrapped = true;
  const origOver = game.over.bind(game);
  game.over = function (result, ...rest) {
    try {
      updateRankedSettlement(result);
    } catch {
      // 不阻断原生结算
    }
    try {
      showMvpBanner(result);
    } catch {
      // 不阻断原生结算
    }
    return origOver(result, ...rest);
  };
}

export const shoushaConfig = {
  openShoushaPanel: {
    name: '打开手杀控制台 (Alt+S)',
    clear: true,
    onclick: openPanel,
  },
  poolMode: {
    name: '将池模式',
    intro: '切换纯手杀将池、手杀+第三方扩展包，或交还原生自由配置。',
    init: 'shousha_plus_ext',
    item: {
      shousha_plus_ext: '手杀 + 第三方扩展包',
      all_plus_ext: '全官方 + 第三方扩展包',
      pure_shousha: '纯手杀将池',
      custom: '自由（原生）',
    },
    onclick(val) {
      saveCfg(`extension_${EXT_NAME}_poolMode`, val);
      applyCharacterPool(val);
      game.reload();
    },
  },
  mvpBanner: {
    name: '结算时显示手杀 MVP 卡片',
    init: true,
  },
  hideNativeTopbar: {
    name: '精简原生顶部栏（悬停显示）',
    init: true,
    onclick(val) {
      saveCfg(`extension_${EXT_NAME}_hideNativeTopbar`, val);
      applyCompactTopbar(val);
    },
  },
  showQuickFab: {
    name: '显示右上角「手杀」悬浮浮标',
    init: false,
    onclick(val) {
      saveCfg(`extension_${EXT_NAME}_showQuickFab`, val);
      syncQuickFabVisibility(val);
    },
  },
  lowPerfMode: {
    name: '极速省电模式',
    init: false,
    onclick(val) {
      saveCfg(`extension_${EXT_NAME}_lowPerfMode`, val);
      applyLowPerfMode(val);
    },
  },
};

function migrateLegacySkinPaths() {
  const skinCfg = lib.config?.skin;
  if (!skinCfg || typeof skinCfg !== 'object') return;
  const oldPrefix = 'image/skin/';
  const newPrefix = `extension/${EXT_NAME}/assets/skins/`;
  let migrated = 0;
  for (const key of Object.keys(skinCfg)) {
    const rec = skinCfg[key];
    if (!Array.isArray(rec) || typeof rec[1] !== 'string') continue;
    let nextPath = rec[1];
    if (nextPath.startsWith(oldPrefix)) {
      nextPath = `${newPrefix}${nextPath.slice(oldPrefix.length)}`;
    }
    if (nextPath.startsWith(newPrefix) && /\.(jpg|jpeg|png)$/i.test(nextPath)) {
      nextPath = nextPath.replace(/\.(jpg|jpeg|png)$/i, '.webp');
    }
    if (nextPath !== rec[1]) {
      rec[1] = nextPath;
      migrated++;
    }
  }
  if (migrated > 0) {
    saveCfg('skin', skinCfg);
    console.log(`[SHOUSHA-UI] migrated ${migrated} skin path(s) to assets/skins/*.webp`);
  }
}

function backfillModeConfig(targetMode) {
  const mode = targetMode || lib.config?.mode;
  if (!mode || !lib.config?.mode_config) return;
  const modeConfigMap = lib.config.mode_config;
  modeConfigMap[mode] ??= {};
  const modeCfg = modeConfigMap[mode];
  const globalCfg = modeConfigMap.global;
  if (globalCfg && typeof globalCfg === 'object') {
    for (const key of Object.keys(globalCfg)) {
      modeCfg[key] ??= globalCfg[key];
    }
  }
  const modeDefaults = lib.mode?.[mode]?.config;
  if (modeDefaults && typeof modeDefaults === 'object') {
    for (const [key, item] of Object.entries(modeDefaults)) {
      if (key === 'update' || !item || typeof item !== 'object' || !('init' in item)) continue;
      modeCfg[key] ??= item.init;
    }
  }
  if (mode === 'versus') {
    modeCfg.free_choose ??= true;
    modeCfg.change_choice ??= true;
  }
}

function installVersusFreeChoosePatch() {
  if (lib.config?.mode !== 'versus') return;
  if (lib.config?.[`extension_${EXT_NAME}_versusFreeChooseFix`] === false) return;

  const patchCheat2 = () => {
    const cheat2 = ui?.cheat2;
    if (!cheat2) return;
    if (!lib.onfree && cheat2.classList?.contains('disabled')) {
      cheat2.classList.remove('disabled');
    }
    if (!cheat2.__shoushaDialogFallbackWrapped && typeof cheat2.custom === 'function') {
      const origCustom = cheat2.custom;
      cheat2.__shoushaDialogFallbackWrapped = true;
      cheat2.custom = function (...args) {
        if (this.dialog !== _status.event?.dialog && _status.event?.parent && !_status.event.parent.dialogxx) {
          _status.event.parent.dialogxx = ui.create.characterDialog('heightset');
        }
        return origCustom.apply(this, args);
      };
    }
  };

  const attach = () => {
    const arenaEl = ui?.arena || document.getElementById('arena');
    const controlsEl = ui?.control || document.getElementById('dui-controls');
    if (!arenaEl) {
      setTimeout(attach, 200);
      return;
    }
    if (arenaEl.dataset.shoushaVersusPatched === '1') return;
    arenaEl.dataset.shoushaVersusPatched = '1';

    let rafPending = false;
    const observer = new MutationObserver(() => {
      if (rafPending) return;
      rafPending = true;
      requestAnimationFrame(() => {
        rafPending = false;
        if (_status.gameStarted && !arenaEl.classList.contains('choose-character') && !ui?.cheat2) {
          observer.disconnect();
          return;
        }
        if (arenaEl.classList.contains('choose-character')) {
          patchCheat2();
        }
      });
    });
    observer.observe(arenaEl, {
      childList: true,
      subtree: false,
      attributes: true,
      attributeFilter: ['class'],
    });
    if (controlsEl) {
      observer.observe(controlsEl, {
        childList: true,
        subtree: false,
        attributes: true,
        attributeFilter: ['class'],
      });
    }
    if (Array.isArray(lib.onover)) {
      lib.onover.push(() => observer.disconnect());
    }
    patchCheat2();
  };

  attach();
}

export function initShoushaPrecontent() {
  if (!lib.config?.new_tutorial) {
    saveCfg('new_tutorial', true);
  }
  if (!lib.config?.image_background || lib.config.image_background === 'default') {
    saveCfg('image_background', 'ol_bg');
  }
  if (!lib.config?.showMax_character_number || Number(lib.config.showMax_character_number) <= 10) {
    saveCfg('showMax_character_number', 40);
  }
  applyShoushaPreset(false);
  migrateLegacySkinPaths();
  if (lib.config?.[`extension_${EXT_NAME}_shoushaCardMigratedV1`] !== true) {
    saveCfg(`extension_${EXT_NAME}_cardPrettify`, 'shousha');
    saveCfg(`extension_${EXT_NAME}_cardkmh`, 'off');
    saveCfg(`extension_${EXT_NAME}_shoushaCardMigratedV1`, true);
  }
  backfillModeConfig();
  if (Array.isArray(lib.onload2)) {
    lib.onload2.push(() => backfillModeConfig());
  }
  setupOutcropAvatar();
  installShoushaBanFilter();
  const preResult = applyCharacterPool();
  console.log(
    `[SHOUSHA-UI] 零前置手杀原版UI precontent v${EXT_VERSION}`,
    preResult ? `pool=${preResult.mode}(${preResult.count})` : 'pool=custom',
  );
}

export function initShoushaContent() {
  backfillModeConfig();
  installShoushaBanFilter();
  setupOutcropAvatar();
  loadStylesheet();
  applyCompactTopbar();
  applyLowPerfMode();
  applyBackground(lib.config?.image_background);
  applyUiZoom(lib.config?.ui_zoom || '150%');
  if (ui?.arena?.dataset) {
    ui.arena.dataset.loadingStyle = lib.config?.[`extension_${EXT_NAME}_loadingStyle`] || 'othersOn';
  }
  window.__shoushaBridge = {
    openPanel,
    openGallery: openShoushaGallery,
    returnLobby: returnToShoushaLobby,
    openCardCounter,
    toggleCardCounter,
    openQuickSearch,
    toggleQuickSearch,
    openSocial: openSocialPanel,
    throwReaction: throwShoushaReaction,
  };
  initShoushaChooseChar();
  initShoushaHandFeel();
  initShoushaGameplayAssist();
  initShoushaHighlights();
  initShoushaProAI();
  initShoushaLlmAI();
  initShoushaSocial();
  installVersusFreeChoosePatch();
  syncQuickFabVisibility();
  initShoushaControls({
    onTogglePanel: openPanel,
    onClosePanel: closePanel,
    isPanelOpen,
    onReturnLobby: returnToShoushaLobby,
    onToggleCounter: toggleCardCounter,
    onToggleSearch: toggleQuickSearch,
    onCloseSearch: closeQuickSearch,
    isSearchOpen: isQuickSearchOpen,
  });
  installShoushaAudioMixer();
  wrapGameOver();

  setTimeout(() => {
    applyBackground(lib.config?.image_background);
    const result = applyCharacterPool();
    const discovered = discoverThirdPartyPacks();
    console.log(
      '[SHOUSHA-UI] pool applied:',
      result ? `${result.mode} (${result.count} packs, 3rd=[${result.thirdParty.join(',')}])` : 'custom',
      `discovered=[${discovered.join(',')}]`,
    );
  }, 300);
}
