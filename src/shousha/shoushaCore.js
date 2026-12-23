// shoushaCore.js — 零前置纯手杀原版化内嵌总控模块（随「手杀原版UI」单扩展一起加载）
// 职责：
//   1. 首次启动自动写入纯手杀（移动版）默认预设
//   2. 维护「纯手杀将池」白名单 + 自动发现并独立开关第三方扩展武将包（天地归一 / 星落成烬等）
//   3. 挂载右上角「手杀」快捷按钮与 Alt+S 总控面板
//   4. 挂载轻量手杀 MVP 结算横幅（不阻断原生结算）
import { lib, game, ui, get, _status } from 'noname';
import { LOBBY_THEMES, LOBBY_SPLASH_ID, returnToShoushaLobby } from './shoushaLobby.js';
import { initShoushaChooseChar } from './shoushaChooseChar.js';
import { initShoushaControls } from './shoushaControls.js';
import { openShoushaGallery } from './shoushaGallery.js';
import { setupOutcropAvatar } from '../ui/outcropAvatar.js';

const EXT_NAME = '手杀原版UI';
const EXT_VERSION = '1.7.0';

const PRESET_UI_ZOOMS = [
  { val: '100%', label: '100%' },
  { val: '125%', label: '125%' },
  { val: '150%', label: '150% 推荐' },
  { val: '175%', label: '175%' },
];

const PRESET_CARD_SKINS = [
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
  [`extension_${EXT_NAME}_cardPrettify`]: 'gold',
  [`extension_${EXT_NAME}_cardkmh`]: 'kuang1',
  [`extension_${EXT_NAME}_cardbj`]: 'kb4',
  [`extension_${EXT_NAME}_cardScale`]: '0.19',
  [`extension_${EXT_NAME}_discardScale`]: '0.14',
  [`extension_${EXT_NAME}_autoSelect`]: true,
  [`extension_${EXT_NAME}_hideNativeTopbar`]: true,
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
  const initializedKey = `extension_${EXT_NAME}_presetAppliedV8`;
  const isFirstV6 = lib.config?.[initializedKey] !== true;
  if (!force && !isFirstV6) return 0;

  let changed = 0;
  for (const [key, val] of Object.entries(SHOUSHA_STYLE_PRESET)) {
    if (force || lib.config?.[key] !== val) {
      saveCfg(key, val);
      if (lib.config) lib.config[key] = val;
      changed++;
    }
  }
  saveCfg(initializedKey, true);
  if (lib.config) lib.config[initializedKey] = true;

  const poolModeKey = `extension_${EXT_NAME}_poolMode`;
  const poolMode = lib.config?.[poolModeKey] || 'shousha_plus_ext';
  const missingStandard = !Array.isArray(lib.config?.characters) || !lib.config.characters.includes('standard');
  if (force || poolMode !== 'custom' || missingStandard) {
    const healMode = poolMode === 'custom' ? 'shousha_plus_ext' : poolMode;
    if (poolMode === 'custom') {
      saveCfg(poolModeKey, healMode);
      if (lib.config) lib.config[poolModeKey] = healMode;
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
  if (lib.config) lib.config.ui_zoom = normalized;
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
    link.href = `${getExtBase()}src/shousha/shousha-core.css?v=${Date.now()}`;
    document.head.appendChild(link);
  }
  if (!document.getElementById('shousha-gameplay-style')) {
    const gpLink = document.createElement('link');
    gpLink.id = 'shousha-gameplay-style';
    gpLink.rel = 'stylesheet';
    gpLink.href = `${getExtBase()}src/shousha/shousha-gameplay.css?v=${Date.now()}`;
    document.head.appendChild(gpLink);
  }
}

function applyCompactTopbar(enabled) {
  const cfgVal = lib.config?.[`extension_${EXT_NAME}_hideNativeTopbar`];
  const on = enabled === undefined ? cfgVal !== false : !!enabled;
  document.body.classList.toggle('shousha-compact-topbar', on);
}

function applyBackground(bgId) {
  if (!bgId || bgId === 'default') bgId = 'ol_bg';
  saveCfg('image_background', bgId);
  if (lib.config) lib.config.image_background = bgId;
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
    if (mode === 'versus') saveCfg('versus_mode', submode, 'versus');
    if (mode === 'identity') saveCfg('identity_mode', submode, 'identity');
    if (mode === 'guozhan') saveCfg('guozhan_mode', submode, 'guozhan');
    if (mode === 'versus') saveCfg('versus_mode', submode);
    if (mode === 'identity') saveCfg('identity_mode', submode);
    if (mode === 'guozhan') saveCfg('guozhan_mode', submode);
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
    link.href = `${getExtBase()}src/shousha/shousha-core.css?v=${Date.now()}`;
    shadow.appendChild(link);
  }
  return shadow;
}

function closePanel() {
  const el = getShadowContainer().getElementById('shousha-core-mask');
  if (el) el.remove();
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
  title.textContent = `手杀原版UI 总控 · v${EXT_VERSION}`;
  const closeBtn = document.createElement('button');
  closeBtn.className = 'shousha-close';
  closeBtn.textContent = '关闭';
  closeBtn.onclick = closePanel;
  header.append(title, closeBtn);
  modal.appendChild(header);

  // 1. 快捷模式切换
  const modeSec = document.createElement('div');
  modeSec.className = 'shousha-section';
  const modeTitle = document.createElement('div');
  modeTitle.className = 'shousha-section-title';
  modeTitle.textContent = '核心模式切换（点击后重启进入）';
  const modeGrid = document.createElement('div');
  modeGrid.className = 'shousha-grid';
  const modes = [
    { label: '斗地主', mode: 'doudizhu', sub: null },
    { label: '欢乐成双 2v2', mode: 'versus', sub: 'two' },
    { label: '身份场', mode: 'identity', sub: 'normal' },
    { label: '国战', mode: 'guozhan', sub: 'normal' },
  ];
  for (const m of modes) {
    const b = document.createElement('button');
    b.className = 'shousha-btn';
    if (lib.config?.mode === m.mode && (!m.sub || lib.config?.[`${m.mode}_mode`] === m.sub)) {
      b.classList.add('is-active');
    }
    b.textContent = m.label;
    b.onclick = () => switchGameMode(m.mode, m.sub);
    modeGrid.appendChild(b);
  }
  modeSec.append(modeTitle, modeGrid);
  modal.appendChild(modeSec);

  // 2. 将池模式
  const poolSec = document.createElement('div');
  poolSec.className = 'shousha-section';
  const poolTitle = document.createElement('div');
  poolTitle.className = 'shousha-section-title';
  poolTitle.textContent = '将池纯净度';
  const poolGrid = document.createElement('div');
  poolGrid.className = 'shousha-grid';
  const poolModes = [
    { id: 'shousha_plus_ext', label: '手杀 + 扩展包' },
    { id: 'all_plus_ext', label: '全官方 + 扩展' },
    { id: 'pure_shousha', label: '纯手杀将池' },
    { id: 'custom', label: '自由（原生）' },
  ];
  const poolButtons = [];
  for (const pm of poolModes) {
    const b = document.createElement('button');
    b.className = 'shousha-btn';
    if (draftPoolMode === pm.id) b.classList.add('is-active');
    b.textContent = pm.label;
    b.onclick = () => {
      draftPoolMode = pm.id;
      for (const item of poolButtons) {
        item.btn.classList.toggle('is-active', item.id === draftPoolMode);
      }
    };
    poolButtons.push({ id: pm.id, btn: b });
    poolGrid.appendChild(b);
  }
  const poolHint = document.createElement('div');
  poolHint.className = 'shousha-hint';
  poolHint.textContent = '纯手杀白名单保留：标准/神话/经典神/一将/界限/SP/新一将/移动版/始计篇/谋攻篇/兵势篇；自动屏蔽 OL/海外服/旧版/联动等杂包。';
  poolSec.append(poolTitle, poolGrid, poolHint);
  modal.appendChild(poolSec);

  // 3. 第三方扩展武将包自动发现
  const extSec = document.createElement('div');
  extSec.className = 'shousha-section';
  const extTitle = document.createElement('div');
  extTitle.className = 'shousha-section-title';
  extTitle.textContent = `已识别的第三方武将包（${discovered.length}）`;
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
      const transName = lib.translate?.[`${packId}_character_config`] || lib.translate?.[packId] || packId;
      nameSpan.textContent = transName;
      lbl.append(cb, nameSpan);
      packList.appendChild(lbl);
    }
  }
  extSec.append(extTitle, packList);
  modal.appendChild(extSec);

  // 4. 卡牌皮肤切换（重启生效）
  const cardSec = document.createElement('div');
  cardSec.className = 'shousha-section';
  const cardTitle = document.createElement('div');
  cardTitle.className = 'shousha-section-title';
  cardTitle.textContent = '卡牌皮肤（点击后重启生效）';
  const cardGrid = document.createElement('div');
  cardGrid.className = 'shousha-grid';
  const curCardSkin = lib.config?.[`extension_${EXT_NAME}_cardPrettify`] || 'gold';
  for (const cs of PRESET_CARD_SKINS) {
    const b = document.createElement('button');
    b.className = 'shousha-btn';
    if (curCardSkin === cs.id) b.classList.add('is-active');
    b.textContent = cs.label;
    b.onclick = () => {
      saveCfg(`extension_${EXT_NAME}_cardPrettify`, cs.id);
      if (cs.id === 'gold') {
        saveCfg(`extension_${EXT_NAME}_cardkmh`, 'kuang1');
        saveCfg(`extension_${EXT_NAME}_cardbj`, 'kb4');
      }
      game.reload();
    };
    cardGrid.appendChild(b);
  }
  cardSec.append(cardTitle, cardGrid);
  modal.appendChild(cardSec);

  // 5. 牌桌背景即时切换
  const bgSec = document.createElement('div');
  bgSec.className = 'shousha-section';
  const bgTitle = document.createElement('div');
  bgTitle.className = 'shousha-section-title';
  bgTitle.textContent = '牌桌背景（即时切换，无需重启）';
  const bgGrid = document.createElement('div');
  bgGrid.className = 'shousha-grid';
  const curBg = lib.config?.image_background || 'ol_bg';
  const bgButtons = [];
  for (const bg of PRESET_BACKGROUNDS) {
    const b = document.createElement('button');
    b.className = 'shousha-btn';
    if (curBg === bg.id) b.classList.add('is-active');
    b.textContent = bg.label;
    b.onclick = () => {
      applyBackground(bg.id);
      for (const item of bgButtons) {
        item.btn.classList.toggle('is-active', item.id === bg.id);
      }
    };
    bgButtons.push({ id: bg.id, btn: b });
    bgGrid.appendChild(b);
  }
  const compactLabel = document.createElement('label');
  compactLabel.className = 'shousha-pack-item';
  compactLabel.style.marginTop = '8px';
  const compactCb = document.createElement('input');
  compactCb.type = 'checkbox';
  compactCb.checked = lib.config?.[`extension_${EXT_NAME}_hideNativeTopbar`] !== false;
  compactCb.onchange = () => {
    saveCfg(`extension_${EXT_NAME}_hideNativeTopbar`, compactCb.checked);
    applyCompactTopbar(compactCb.checked);
  };
  const compactText = document.createElement('span');
  compactText.textContent = '精简原生顶部栏（悬停显示）';
  compactLabel.append(compactCb, compactText);
  bgSec.append(bgTitle, bgGrid, compactLabel);
  modal.appendChild(bgSec);

  // 6. 大厅主题切换
  const lobbySec = document.createElement('div');
  lobbySec.className = 'shousha-section';
  const lobbyTitle = document.createElement('div');
  lobbyTitle.className = 'shousha-section-title';
  lobbyTitle.textContent = '手杀主大厅主题（返回大厅时生效）';
  const lobbyGrid = document.createElement('div');
  lobbyGrid.className = 'shousha-grid';
  const lobbyThemeKey = `extension_${EXT_NAME}_lobbyTheme`;
  const curLobbyTheme = lib.config?.[lobbyThemeKey] || LOBBY_THEMES[0];
  const lobbyButtons = [];
  for (const tn of LOBBY_THEMES) {
    const b = document.createElement('button');
    b.className = 'shousha-btn';
    if (curLobbyTheme === tn) b.classList.add('is-active');
    b.textContent = tn;
    b.onclick = () => {
      saveCfg(lobbyThemeKey, tn);
      if (lib.config) lib.config[lobbyThemeKey] = tn;
      for (const item of lobbyButtons) {
        item.btn.classList.toggle('is-active', item.tn === tn);
      }
    };
    lobbyButtons.push({ tn, btn: b });
    lobbyGrid.appendChild(b);
  }
  lobbySec.append(lobbyTitle, lobbyGrid);
  modal.appendChild(lobbySec);

  // 7. 界面缩放（以 150% 为标准）
  const zoomSec = document.createElement('div');
  zoomSec.className = 'shousha-section';
  const zoomTitle = document.createElement('div');
  zoomTitle.className = 'shousha-section-title';
  zoomTitle.textContent = '界面缩放（即时生效，推荐 150%）';
  const zoomGrid = document.createElement('div');
  zoomGrid.className = 'shousha-grid';
  const curZoom = String(lib.config?.ui_zoom || '150%');
  const zoomButtons = [];
  for (const zOpt of PRESET_UI_ZOOMS) {
    const b = document.createElement('button');
    b.className = 'shousha-btn';
    if (curZoom === zOpt.val) b.classList.add('is-active');
    b.textContent = zOpt.label;
    b.onclick = () => {
      applyUiZoom(zOpt.val);
      for (const item of zoomButtons) {
        item.btn.classList.toggle('is-active', item.val === zOpt.val);
      }
    };
    zoomButtons.push({ val: zOpt.val, btn: b });
    zoomGrid.appendChild(b);
  }
  const keyHint = document.createElement('div');
  keyHint.className = 'shousha-hint';
  keyHint.textContent = '快捷键：1-9 选牌 · Space 确定/结束出牌 · 右键/Esc 取消选中 · Alt+S 面板 · Alt+H 回大厅';
  zoomSec.append(zoomTitle, zoomGrid, keyHint);
  modal.appendChild(zoomSec);

  // 8. 底部操作栏
  const footer = document.createElement('div');
  footer.className = 'shousha-footer';

  const backLobbyBtn = document.createElement('button');
  backLobbyBtn.className = 'shousha-btn';
  backLobbyBtn.textContent = '返回手杀大厅';
  backLobbyBtn.onclick = () => {
    closePanel();
    returnToShoushaLobby();
  };

  const restartBtn = document.createElement('button');
  restartBtn.className = 'shousha-btn';
  restartBtn.textContent = '重新开始本局';
  restartBtn.onclick = () => {
    closePanel();
    game.reload();
  };

  const uiCfgBtn = document.createElement('button');
  uiCfgBtn.className = 'shousha-btn';
  uiCfgBtn.textContent = '界面细调 (Ctrl+Shift+C)';
  uiCfgBtn.onclick = () => {
    closePanel();
    if (window.decadeUI && typeof window.decadeUI.showConfigWindow === 'function') {
      window.decadeUI.showConfigWindow();
    }
  };

  const resetUiBtn = document.createElement('button');
  resetUiBtn.className = 'shousha-btn';
  resetUiBtn.textContent = '恢复手杀默认预设';
  resetUiBtn.onclick = () => {
    applyShoushaPreset(true);
    applyBackground('ol_bg');
    game.reload();
  };

  const galleryBtn = document.createElement('button');
  galleryBtn.className = 'shousha-btn';
  galleryBtn.textContent = '武将 / 皮肤图鉴';
  galleryBtn.onclick = () => {
    closePanel();
    openShoushaGallery({ mode: 'characters' });
  };

  const applyBtn = document.createElement('button');
  applyBtn.className = 'shousha-btn is-primary';
  applyBtn.textContent = '应用将池并重启';
  applyBtn.onclick = () => {
    saveCfg(`extension_${EXT_NAME}_poolMode`, draftPoolMode);
    saveCfg(`extension_${EXT_NAME}_enabledThirdParty`, [...draftThirdParty]);
    applyCharacterPool(draftPoolMode, [...draftThirdParty]);
    game.reload();
  };

  footer.append(backLobbyBtn, galleryBtn, restartBtn, uiCfgBtn, resetUiBtn, applyBtn);
  modal.appendChild(footer);

  mask.appendChild(modal);
  shadow.appendChild(mask);
}

function isPanelOpen() {
  return Boolean(getShadowContainer().getElementById('shousha-core-mask'));
}

function mountQuickButton() {
  if (document.getElementById('shousha-core-fab')) return;
  const fab = document.createElement('button');
  fab.id = 'shousha-core-fab';
  fab.className = 'shousha-fab';
  fab.textContent = '手杀';
  fab.title = '打开手杀原版UI总控面板 (Alt+S)';
  fab.onclick = openPanel;
  document.body.appendChild(fab);
}

function pickMvpPlayer(isWin) {
  const allPlayers = [];
  if (Array.isArray(game.players)) allPlayers.push(...game.players);
  if (Array.isArray(game.dead)) allPlayers.push(...game.dead);
  if (allPlayers.length === 0) return game.me || null;

  if (isWin && game.me && typeof game.me.isAlive === 'function') {
    const allies = allPlayers.filter((p) => {
      try {
        return get.attitude(game.me, p) > 0;
      } catch {
        return p === game.me;
      }
    });
    if (allies.length > 0) {
      allies.sort((a, b) => (b.isAlive() ? 1 : 0) - (a.isAlive() ? 1 : 0));
      return allies[0];
    }
  }
  return game.me || allPlayers[0];
}

function showMvpBanner(result) {
  if (lib.config?.[`extension_${EXT_NAME}_mvpBanner`] === false) return;
  const shadow = getShadowContainer();
  const old = shadow.getElementById('shousha-mvp-banner');
  if (old) old.remove();

  const isWin = result === true;
  const isLose = result === false;
  const bgName = isWin ? 'victoryBg.png' : (isLose ? 'failBg.png' : 'victoryBg.png');
  const titleName = isWin ? 'victory.png' : (isLose ? 'fail.png' : 'tie.png');

  const mvp = pickMvpPlayer(isWin);
  const charId = mvp?.name || '';
  const charName = (charId && lib.translate?.[charId]) || '无名武将';
  const mvpBase = `${getExtBase()}assets/mvp/image/`;

  const banner = document.createElement('div');
  banner.id = 'shousha-mvp-banner';
  banner.className = 'shousha-mvp-banner';
  banner.style.backgroundImage = `url("${mvpBase}${bgName}")`;

  const titleImg = document.createElement('img');
  titleImg.className = 'shousha-mvp-title-img';
  titleImg.src = `${mvpBase}${titleName}`;
  titleImg.alt = isWin ? '胜利' : (isLose ? '失败' : '平局');

  const row = document.createElement('div');
  row.className = 'shousha-mvp-row';
  const mvpIcon = document.createElement('img');
  mvpIcon.className = 'shousha-mvp-badge';
  mvpIcon.src = `${mvpBase}mvp.png`;
  mvpIcon.alt = 'MVP';
  const text = document.createElement('span');
  text.textContent = isWin || isLose ? `本场焦点：${charName}` : '势均力敌 · 平局';
  row.append(mvpIcon, text);

  const tip = document.createElement('div');
  tip.className = 'shousha-mvp-tip';
  tip.textContent = '点击任意处收起';

  banner.append(titleImg, row, tip);
  banner.onclick = () => banner.remove();
  shadow.appendChild(banner);
}

function wrapGameOver() {
  if (window.__shoushaCoreGameOverWrapped || typeof game.over !== 'function') return;
  window.__shoushaCoreGameOverWrapped = true;
  const origOver = game.over.bind(game);
  game.over = function (result, ...rest) {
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
    name: '打开手杀总控面板 (Alt+S)',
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
    name: '结算时显示手杀 MVP 横幅',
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
};

function migrateLegacySkinPaths() {
  const skinCfg = lib.config?.skin;
  if (!skinCfg || typeof skinCfg !== 'object') return;
  const oldPrefix = 'image/skin/';
  const newPrefix = `extension/${EXT_NAME}/assets/skins/`;
  let migrated = 0;
  for (const key of Object.keys(skinCfg)) {
    const rec = skinCfg[key];
    if (Array.isArray(rec) && typeof rec[1] === 'string' && rec[1].startsWith(oldPrefix)) {
      rec[1] = `${newPrefix}${rec[1].slice(oldPrefix.length)}`;
      migrated++;
    }
  }
  if (migrated > 0) {
    saveCfg('skin', skinCfg);
    console.log(`[SHOUSHA-UI] migrated ${migrated} legacy skin path(s) to plugin assets/skins/`);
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

    const observer = new MutationObserver(() => {
      if (arenaEl.classList.contains('choose-character')) {
        patchCheat2();
      }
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
    const timer = setInterval(() => {
      if (!arenaEl.classList.contains('choose-character')) {
        if (ui?.cheat2 === undefined && document.querySelectorAll('.player').length > 0 && _status.gameStarted) {
          clearInterval(timer);
        }
        return;
      }
      patchCheat2();
    }, 350);
    patchCheat2();
  };

  attach();
}

export function initShoushaPrecontent() {
  if (!lib.config?.new_tutorial) {
    saveCfg('new_tutorial', true);
    if (lib.config) lib.config.new_tutorial = true;
  }
  if (!lib.config?.image_background || lib.config.image_background === 'default') {
    saveCfg('image_background', 'ol_bg');
    if (lib.config) lib.config.image_background = 'ol_bg';
  }
  if (!lib.config?.showMax_character_number || Number(lib.config.showMax_character_number) <= 10) {
    saveCfg('showMax_character_number', 40);
    if (lib.config) lib.config.showMax_character_number = 40;
  }
  applyShoushaPreset(false);
  migrateLegacySkinPaths();
  backfillModeConfig();
  if (Array.isArray(lib.onload2)) {
    lib.onload2.push(() => backfillModeConfig());
  }
  setupOutcropAvatar();
  const preResult = applyCharacterPool();
  console.log(
    `[SHOUSHA-UI] 零前置手杀原版UI precontent v${EXT_VERSION}`,
    preResult ? `pool=${preResult.mode}(${preResult.count})` : 'pool=custom',
  );
}

export function initShoushaContent() {
  backfillModeConfig();
  setupOutcropAvatar();
  loadStylesheet();
  applyCompactTopbar();
  applyBackground(lib.config?.image_background);
  applyUiZoom(lib.config?.ui_zoom || '150%');
  if (ui?.arena?.dataset) {
    ui.arena.dataset.loadingStyle = lib.config?.[`extension_${EXT_NAME}_loadingStyle`] || 'othersOn';
  }
  initShoushaChooseChar();
  installVersusFreeChoosePatch();
  mountQuickButton();
  initShoushaControls({
    onTogglePanel: openPanel,
    onClosePanel: closePanel,
    isPanelOpen,
    onReturnLobby: returnToShoushaLobby,
  });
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
