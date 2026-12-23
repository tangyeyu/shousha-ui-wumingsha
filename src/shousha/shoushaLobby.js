// shoushaLobby.js — 手杀原版UI 原生启动页（手杀主大厅，基于官方 1.11.7 lib.onloadSplashes）
// 特点：
//   1. Shadow DOM 隔离，不受无名杀全局 div { position: absolute } 样式污染
//   2. 轻量 Canvas TexturePacker 图集解包器（支持 rotated:true 与 trimmed 偏移），零外部依赖
//   3. 按 1103×514 原版手杀大厅坐标自适应缩放，支持 4 套大厅主题热切换
//   4. 内置经典场/排位赛/自由场/至尊场/欢乐斗地主二级选择页、将池与扩展武将包开关、主题与音效控制
import { lib, game, ui } from 'noname';
import { openShoushaGallery } from './shoushaGallery.js';
import {
	getAudioState,
	getEffectiveVolume,
	setChannelVolume,
	setGlobalMuted,
	onAudioChange,
	playChannelPreview,
} from './shoushaAudio.js';
import {
	LLM_PROVIDERS,
	getLlmConfig,
	saveLlmConfig,
	fetchLlmModels,
	testLlmConnection,
	getLlmRuntimeStats,
	resetLlmCircuitBreaker,
} from './shoushaLlmAI.js';

const EXT_NAME = '手杀原版UI';
export const LOBBY_SPLASH_ID = 'shousha_lobby';
export const LOBBY_SPLASH_NAME = '手杀主大厅';
export const LOBBY_THEMES = ['经典主题', '至臻黑金', '龙腾万里', '花朝月夕'];

const STAGE_W = 1103;
const STAGE_H = 514;
const THEME_CFG_KEY = `extension_${EXT_NAME}_lobbyTheme`;
const MUSIC_CFG_KEY = `extension_${EXT_NAME}_lobbyMusic`;

// 官方 1.11.7 内置武将包集合（用于自动识别第三方扩展武将包）
const ALL_OFFICIAL_PACKS = new Set([
	'standard', 'shenhua', 'extra', 'yijiang', 'refresh', 'sp', 'sp2',
	'newjiang', 'mobile', 'shiji', 'sb', 'bingshi', 'onlyOL', 'yingbian',
	'clan', 'huicui', 'xianding', 'tw', 'collab', 'old', 'offline', 'jsrg',
	'diy', 'key', 'sixiang', 'sxrm', 'gujian', 'gwent', 'hearth', 'mtg',
	'ow', 'swd', 'xianjian', 'yxs', 'ddd', 'jiange', 'xiake', 'zhuogui', 'rank',
]);

// 4 套预设牌桌背景与卡牌皮肤（与总控面板同步）
const TABLE_BACKGROUNDS = [
	{ id: 'ol_bg', label: '经典牌桌' },
	{ id: 'xinsha_bg', label: '新杀金纹' },
	{ id: 'zhulin_bg', label: '竹林雅韵' },
	{ id: 'zhanhuo_bg', label: '战火赤壁' },
	{ id: 'taoyuan_bg', label: '桃园结义' },
];

const CARD_SKINS = [
	{ id: 'shousha', label: '手杀原版' },
	{ id: 'gold', label: '手杀金卡' },
	{ id: 'caise', label: '全彩卡牌' },
	{ id: 'decade', label: '十周年卡面' },
	{ id: 'online', label: 'OL 卡面' },
];

// 原版 1103×514 精灵坐标（与锚点 0.5 对齐）
const UI_LAYOUT = {
	leftlong: { x: 3, y: 253, scale: 0.8 },
	left1: { x: 71, y: 92, scale: 0.7 },
	left2: { x: 72, y: 178, scale: 0.7 },
	left3: { x: 71, y: 267, scale: 0.7 },
	left4: { x: 70, y: 350, scale: 0.7 },
	guan: { x: 245, y: 58, scale: 1 },
	avatar: { x: 218, y: 43, scale: 0.69 },
	pica: { x: 76, y: 36, scale: 0.7 },
	player_nan: { x: 150, y: 10, scale: 1 },
	lvlup: { x: 324, y: 10, scale: 0.8 },
	dayuanshuai: { x: 154, y: 58, scale: 0.2 },
	vipbg1: { x: 460, y: 21, scale: 0.92 },
	vipbg2: { x: 623, y: 20, scale: 0.9 },
	rightbg0: { x: 834, y: 32, scale: 0.68 },
	yukasaoguang: { x: 833, y: 32, scale: 0.63 },
	right2: { x: 898, y: 34.5, scale: 0.62 },
	right3: { x: 960, y: 34.5, scale: 0.62 },
	right44: { x: 1027, y: 36, scale: 0.63 },
	mode1: { x: 267, y: 256, scale: 0.7 },
	mode2: { x: 535, y: 254, scale: 0.7 },
	mode3: { x: 802, y: 166, scale: 0.61 },
	mode4: { x: 802, y: 340, scale: 0.72 },
	rightacbg: { x: 27, y: 145.5, scale: 0.7 },
	riactive: { x: 27.5, y: 147.5, scale: 0.7 },
	ro2: { x: 27, y: 278, scale: 0.7 },
	czg: { x: 29, y: 345, scale: 0.7 },
	say: { x: 46, y: 0.5, scale: 1.15 },
	actbk: { x: 307, y: 10, scale: 0.68 },
	uactive1: { x: 308.5, y: -3.5, scale: 0.71 },
	actak: { x: 172, y: 10, scale: 0.68 },
	activeea: { x: 173, y: 10, scale: 0.67 },
	under1: { x: 550, y: 14, scale: 0.7 },
	shop: { x: 628, y: 19.5, scale: 0.74 },
	under3: { x: 705, y: 11.5, scale: 0.7 },
	under4: { x: 785, y: 13.5, scale: 0.7 },
	under5: { x: 865, y: 11.5, scale: 0.7 },
	under6: { x: 944, y: 7.5, scale: 0.75 },
	menu1: { x: 1059, y: 0.5, scale: 0.7 },
};

// 24 盏顶部点将灯
const LIGHT_NAMES = [
	'biao', 'fen', 'lin', 'huo', 'shan', 'yin', 'lei', 'shen',
	'phone', 'linju', 'guo', 'yijiang', 'erjiang', 'sanjiang', 'sijiang', 'wujiang',
	'liujiang', 'qijiang', 'sp', 'zhi', 'xin', 'ren', 'yon', 'yan',
];
const LIGHT_SINGLE_FRAME = new Set(['yin', 'lei', 'shen', 'phone', 'linju', 'wujiang', 'liujiang', 'qijiang']);

function getLobbyBase() {
	const extBase = window.decadeUIPath || `${lib.assetURL}extension/${EXT_NAME}/`;
	return `${extBase}assets/lobby/`;
}

function getCurrentTheme() {
	const saved = lib.config?.[THEME_CFG_KEY];
	return LOBBY_THEMES.includes(saved) ? saved : LOBBY_THEMES[0];
}

function saveCfg(key, val, mode) {
	try {
		if (game && typeof game.saveConfig === 'function') {
			if (mode !== undefined) {
				game.saveConfig(key, val, mode);
			} else {
				game.saveConfig(key, val);
			}
		}
		if (mode === undefined && lib.config) {
			lib.config[key] = val;
		}
	} catch {
		// 忽略配置保存异常
	}
}

function discoverThirdPartyPacks() {
	const allChars = Array.isArray(lib.config?.all?.characters) ? lib.config.all.characters : [];
	return allChars.filter(id => !ALL_OFFICIAL_PACKS.has(id));
}

function getEnabledThirdParty(discovered) {
	const key = `extension_${EXT_NAME}_enabledThirdParty`;
	const raw = lib.config?.[key];
	if (!Array.isArray(raw)) return [...discovered];
	return raw.filter(id => discovered.includes(id));
}

// ---------- TexturePacker 图集解包器 ----------
const atlasCache = new Map();

function loadImage(url) {
	return new Promise((resolve, reject) => {
		const img = new Image();
		img.decoding = 'async';
		img.onload = () => resolve(img);
		img.onerror = () => reject(new Error(`图片加载失败: ${url}`));
		img.src = url;
	});
}

async function loadAtlas(key, pngUrl, jsonUrl) {
	if (atlasCache.has(key)) return atlasCache.get(key);
	const promise = (async () => {
		const [img, res] = await Promise.all([loadImage(pngUrl), fetch(jsonUrl)]);
		if (!res.ok) throw new Error(`图集描述加载失败: ${jsonUrl} (${res.status})`);
		const data = await res.json();
		return {
			img,
			frames: data.frames || {},
			urls: new Map(),
		};
	})();
	atlasCache.set(key, promise);
	try {
		return await promise;
	} catch (err) {
		atlasCache.delete(key);
		throw err;
	}
}

// ---------- 排位赛（天梯）段位计算（与原版手杀一致） ----------
const PAIWEI_ROMAN = '○ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩⅪⅫ';
const PAIWEI_DEFAULT_STATE = { xxingnum: 20, count: 60, top: 100 };

function getPaiweiState() {
	const raw = lib.config?.tianti_versus_two;
	if (!raw || typeof raw !== 'object') {
		return { ...PAIWEI_DEFAULT_STATE };
	}
	return {
		xxingnum: Math.max(0, Number(raw.xxingnum) || 0),
		count: Math.max(0, Number(raw.count) || 0),
		top: Math.max(1, Number(raw.top) || 100),
	};
}

function getPaiweiRankInfo(xxingnum) {
	const num = Math.max(0, Number(xxingnum) || 0);
	if (num < 1) return { name: '青铜Ⅲ', star: 0, starLim: 2, level: 1, key: 'qingtong' };
	if (num < 6) return { name: `青铜${PAIWEI_ROMAN[3 - Math.floor(num / 2)] || 'Ⅲ'}`, star: num % 2, starLim: 2, level: 1, key: 'qingtong' };
	if (num < 18) {
		const base = num - 6;
		return { name: `白银${PAIWEI_ROMAN[3 - Math.floor(base / 4)] || 'Ⅲ'}`, star: base % 4, starLim: 4, level: 2, key: 'baiyin' };
	}
	if (num < 43) {
		const base = num - 18;
		return { name: `黄金${PAIWEI_ROMAN[5 - Math.floor(base / 5)] || 'Ⅴ'}`, star: base % 5, starLim: 5, level: 3, key: 'huangjin' };
	}
	if (num < 68) {
		const base = num - 43;
		return { name: `翡翠${PAIWEI_ROMAN[5 - Math.floor(base / 5)] || 'Ⅴ'}`, star: base % 5, starLim: 5, level: 4, key: 'feicui' };
	}
	if (num < 98) {
		const base = num - 68;
		return { name: `大师${PAIWEI_ROMAN[6 - Math.floor(base / 5)] || 'Ⅵ'}`, star: base % 5, starLim: 5, level: 5, key: 'dashi' };
	}
	return { name: '传说', star: num - 97, starLim: 1000, level: 6, key: 'chuanshuo' };
}

// ---------- 缓存式「开战」圆形青铜金章合成器（基于 kaizhan.png，零 PIXI/Spine 依赖） ----------
let kaizhanBtnPromise = null;

function drawSpinePart(ctx, img, part, cx, cy, scale = 1) {
	const { x, y, w, h, rotated } = part;
	ctx.save();
	ctx.translate(cx, cy);
	if (rotated) {
		// Spine .atlas rotate:true 为逆时针 90° 存储，绘制时顺时针转回 90°
		ctx.rotate(Math.PI / 2);
		ctx.drawImage(img, x, y, h, w, -(h * scale) / 2, -(w * scale) / 2, h * scale, w * scale);
	} else {
		ctx.drawImage(img, x, y, w, h, -(w * scale) / 2, -(h * scale) / 2, w * scale, h * scale);
	}
	ctx.restore();
}

function getKaizhanButtonUrl(pngUrl) {
	if (kaizhanBtnPromise) return kaizhanBtnPromise;
	kaizhanBtnPromise = (async () => {
		const img = await loadImage(pngUrl);
		const canvas = document.createElement('canvas');
		canvas.width = 260;
		canvas.height = 260;
		const ctx = canvas.getContext('2d');
		if (!ctx) return '';

		// 内核暗铜圆球
		drawSpinePart(ctx, img, { x: 2, y: 647, w: 190, h: 190, rotated: false }, 130, 130, 0.94);
		// 暖金火光底晕
		ctx.save();
		ctx.globalAlpha = 0.42;
		drawSpinePart(ctx, img, { x: 819, y: 279, w: 96, h: 96, rotated: false }, 130, 130, 1.55);
		ctx.restore();
		// 外环青铜圈
		drawSpinePart(ctx, img, { x: 2, y: 839, w: 200, h: 200, rotated: false }, 130, 130, 1.0);
		// 上/下/左/右四段青铜浮雕弧饰
		drawSpinePart(ctx, img, { x: 2, y: 74, w: 179, h: 89, rotated: true }, 130, 44, 0.86);
		drawSpinePart(ctx, img, { x: 2, y: 255, w: 197, h: 100, rotated: true }, 130, 214, 0.82);
		drawSpinePart(ctx, img, { x: 204, y: 777, w: 82, h: 174, rotated: true }, 44, 130, 0.84);
		drawSpinePart(ctx, img, { x: 104, y: 278, w: 81, h: 174, rotated: false }, 216, 130, 0.84);
		// 书法鎏金「开」「战」二字
		drawSpinePart(ctx, img, { x: 490, y: 611, w: 123, h: 136, rotated: false }, 98, 126, 0.72);
		drawSpinePart(ctx, img, { x: 354, y: 109, w: 123, h: 139, rotated: false }, 162, 134, 0.72);

		return canvas.toDataURL('image/png');
	})();
	kaizhanBtnPromise.catch(() => {
		kaizhanBtnPromise = null;
	});
	return kaizhanBtnPromise;
}

function extractFrame(atlas, frameName) {
	if (!atlas) return null;
	if (atlas.urls.has(frameName)) return atlas.urls.get(frameName);

	const entry = atlas.frames[frameName];
	if (!entry || !entry.frame) return null;

	const { frame, rotated, spriteSourceSize, sourceSize } = entry;
	const outW = sourceSize?.w || frame.w;
	const outH = sourceSize?.h || frame.h;
	const dx = spriteSourceSize?.x || 0;
	const dy = spriteSourceSize?.y || 0;

	const canvas = document.createElement('canvas');
	canvas.width = outW;
	canvas.height = outH;
	const ctx = canvas.getContext('2d');
	if (!ctx) return null;

	if (rotated === true) {
		// TexturePacker 顺时针旋转 90° 存储：图集内实际宽为 frame.h、高为 frame.w
		ctx.save();
		ctx.translate(dx, dy + frame.h);
		ctx.rotate(-Math.PI / 2);
		ctx.drawImage(atlas.img, frame.x, frame.y, frame.h, frame.w, 0, 0, frame.h, frame.w);
		ctx.restore();
	} else {
		ctx.drawImage(atlas.img, frame.x, frame.y, frame.w, frame.h, dx, dy, frame.w, frame.h);
	}

	const result = {
		url: canvas.toDataURL('image/png'),
		w: outW,
		h: outH,
	};
	atlas.urls.set(frameName, result);
	return result;
}

function createSpriteEl(atlas, frameName, pos, opts = {}) {
	const data = extractFrame(atlas, frameName);
	if (!data) return null;
	const el = document.createElement('img');
	el.src = data.url;
	el.alt = opts.alt || '';
	el.draggable = false;
	const scaleX = opts.scaleX ?? pos.scale ?? 1;
	const scaleY = opts.scaleY ?? pos.scale ?? 1;
	el.style.position = 'absolute';
	el.style.left = `${pos.x}px`;
	el.style.top = `${pos.y}px`;
	el.style.width = `${data.w * scaleX}px`;
	el.style.height = `${data.h * scaleY}px`;
	el.style.transform = 'translate(-50%, -50%)';
	el.style.transformOrigin = 'center center';
	if (opts.className) el.className = opts.className;
	if (opts.title) el.title = opts.title;
	if (opts.clickable) {
		el.classList.add('sl-clickable');
		el.addEventListener('click', ev => {
			ev.stopPropagation();
			opts.onClick?.(ev);
		});
	} else {
		el.style.pointerEvents = 'none';
	}
	return el;
}

// ---------- 二级模式配置 ----------
function getModeCategories() {
	return {
		classic: {
			titleFrame: 'mode1tt',
			fallbackTitle: '经典场',
			artFile: 'modeb/identity.webp',
			artW: 950,
			artH: 555,
			artX: 590,
			artY: 256,
			artScale: 0.67,
			showShilian: true,
			options: [
				{
					id: 'id5',
					frame: '5pjz',
					label: '5人军争',
					desc: '5人经典玩法升级版，解锁新手牌、新武将',
					mode: 'identity',
					submode: 'normal',
					playerNumber: '5',
				},
				{
					id: 'id8',
					frame: '8pjz',
					label: '8人军争',
					desc: '8人经典玩法，更高难度，更大挑战',
					mode: 'identity',
					submode: 'normal',
					playerNumber: '8',
				},
				{
					id: 'guozhan',
					frame: 'guowar',
					label: '国战',
					desc: '解锁国籍双将模式，讲究技巧',
					mode: 'guozhan',
					submode: 'normal',
				},
			],
		},
		doudizhu: {
			titleFrame: 'hhddz',
			titleScale: 0.56,
			fallbackTitle: '欢乐斗地主',
			artFile: 'modeb/doudizhu.webp',
			artW: 1070,
			artH: 660,
			artX: 560,
			artY: 256,
			artScale: 0.58,
			showShilian: false,
			options: [
				{
					id: 'ddz_normal',
					frame: 'ddzxx',
					label: '休闲场',
					desc: '每日畅玩 1V2 经典斗地主，地主强攻，双农配合反击',
					mode: 'doudizhu',
					submode: 'normal',
				},
				{
					id: 'ddz_huanle',
					frame: 'ddzhl',
					label: '欢乐场',
					desc: '抢地主加倍欢乐玩法，节奏更快更刺激',
					mode: 'doudizhu',
					submode: 'huanle',
				},
				{
					id: 'ddz_binglin',
					frame: 'ddzbl',
					label: '兵临城下',
					desc: '特殊兵临城下变体规则，体验不一样的对局',
					mode: 'doudizhu',
					submode: 'binglin',
				},
			],
		},
		free: {
			titleFrame: null,
			fallbackTitle: '自由场',
			artFile: 'modeb/identity.webp',
			artW: 950,
			artH: 555,
			artX: 590,
			artY: 256,
			artScale: 0.67,
			showShilian: false,
			options: [
				{
					id: 'connect',
					frame: null,
					label: '联机大厅',
					desc: '进入原生联机模式，连接房间或好友对战',
					mode: 'connect',
					submode: null,
				},
				{
					id: 'id_free',
					frame: '8pjz',
					label: '自由身份场',
					desc: '使用当前已保存的身份人数与规则配置直接开局',
					mode: 'identity',
					submode: null,
				},
				{
					id: 'chess',
					frame: null,
					label: '战棋模式',
					desc: '棋盘走位战斗玩法，切换策略维度',
					mode: 'chess',
					submode: null,
				},
			],
		},
		supreme: {
			titleFrame: null,
			fallbackTitle: '至尊场',
			artFile: 'modeb/versus.webp',
			artW: 950,
			artH: 555,
			artX: 590,
			artY: 256,
			artScale: 0.67,
			showShilian: false,
			options: [
				{
					id: 'brawl',
					frame: null,
					label: '乱斗模式',
					desc: '多种趣味变体规则合集，轻松体验特殊战局',
					mode: 'brawl',
					submode: null,
				},
				{
					id: 'boss',
					frame: null,
					label: '挑战模式',
					desc: '组队挑战强力 Boss，太虚幻境式闯关体验',
					mode: 'boss',
					submode: null,
				},
				{
					id: 'tafang',
					frame: null,
					label: '塔防演练',
					desc: '防守波次进攻，考验资源分配与阵容搭配',
					mode: 'tafang',
					submode: null,
				},
			],
		},
	};
}

// ---------- Shadow DOM 样式 ----------
const LOBBY_CSS = `
:host {
	all: initial;
	font-family: "Microsoft YaHei", "PingFang SC", "SimHei", sans-serif;
	user-select: none;
}
*, *::before, *::after {
	box-sizing: border-box;
}
.sl-root {
	position: fixed;
	inset: 0;
	width: 100%;
	height: 100%;
	overflow: hidden;
	background: #1a120a;
}
.sl-bg {
	position: absolute;
	inset: 0;
	background-size: cover;
	background-position: center center;
	transition: opacity 0.35s ease;
}
.sl-bg::after {
	content: "";
	position: absolute;
	inset: 0;
	background: radial-gradient(circle at 50% 62%, rgba(255, 200, 100, 0.08), rgba(10, 6, 3, 0.32) 78%);
	pointer-events: none;
}
.sl-embers {
	position: absolute;
	inset: 0;
	pointer-events: none;
	overflow: hidden;
}
.sl-ember {
	position: absolute;
	bottom: -16px;
	width: 6px;
	height: 6px;
	border-radius: 50%;
	background: radial-gradient(circle, #ffe9a8 0%, rgba(255, 178, 66, 0.65) 45%, transparent 75%);
	animation: sl-float linear infinite;
	opacity: 0;
}
@keyframes sl-float {
	0% { transform: translateY(0) translateX(0) scale(0.7); opacity: 0; }
	15% { opacity: 0.85; }
	85% { opacity: 0.55; }
	100% { transform: translateY(-760px) translateX(36px) scale(1.25); opacity: 0; }
}
.sl-stage-wrap {
	position: absolute;
	inset: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	pointer-events: none;
}
.sl-stage {
	position: relative;
	width: ${STAGE_W}px;
	height: ${STAGE_H}px;
	transform-origin: center center;
	pointer-events: auto;
}
.sl-layer {
	position: absolute;
	left: 0;
	top: 0;
	width: ${STAGE_W}px;
	height: ${STAGE_H}px;
	pointer-events: none;
}
.sl-layer-top {
	animation: sl-in-top 0.38s cubic-bezier(0.22, 1, 0.36, 1) both;
}
.sl-layer-left {
	top: 36.24px;
	animation: sl-in-left 0.45s cubic-bezier(0.22, 1, 0.36, 1) both;
}
.sl-layer-right {
	left: 992.7px;
	top: 36.24px;
	animation: sl-in-right 0.45s cubic-bezier(0.22, 1, 0.36, 1) both;
}
.sl-layer-under {
	top: 467.74px;
	animation: sl-in-bottom 0.38s cubic-bezier(0.22, 1, 0.36, 1) both;
}
.sl-layer-center {
	z-index: 2;
}
.sl-layer-top { z-index: 5; }
.sl-layer-left { z-index: 4; }
.sl-layer-right { z-index: 4; }
.sl-layer-under { z-index: 5; }
@keyframes sl-in-top {
	from { transform: translateY(-90px); opacity: 0; }
	to { transform: translateY(0); opacity: 1; }
}
@keyframes sl-in-bottom {
	from { transform: translateY(90px); opacity: 0; }
	to { transform: translateY(0); opacity: 1; }
}
@keyframes sl-in-left {
	from { transform: translateX(-120px); opacity: 0; }
	to { transform: translateX(0); opacity: 1; }
}
@keyframes sl-in-right {
	from { transform: translateX(120px); opacity: 0; }
	to { transform: translateX(0); opacity: 1; }
}
@keyframes sl-fly-mode {
	from { transform: translate(calc(-50% + 260px), -50%) scale(0.95); opacity: 0; }
	to { transform: translate(-50%, -50%) scale(1); opacity: 1; }
}
.sl-mode-card {
	animation: sl-fly-mode 0.48s cubic-bezier(0.22, 1, 0.36, 1) both;
	filter: drop-shadow(0 8px 18px rgba(0, 0, 0, 0.48));
}
.sl-clickable {
	pointer-events: auto !important;
	cursor: pointer;
	transition: filter 0.14s ease, transform 0.14s ease;
}
.sl-clickable:hover {
	filter: brightness(1.14) drop-shadow(0 0 10px rgba(255, 222, 130, 0.45));
}
.sl-clickable:active {
	filter: brightness(0.96);
	transform: translate(-50%, -50%) scale(0.95) !important;
}
.sl-text {
	position: absolute;
	pointer-events: none;
	text-shadow: 0 1px 3px rgba(0, 0, 0, 0.9);
	white-space: nowrap;
}
.sl-badge-tip {
	position: absolute;
	left: 50%;
	bottom: -14px;
	transform: translateX(-50%);
	background: rgba(20, 12, 6, 0.82);
	color: #f4d996;
	font-size: 9px;
	padding: 1px 5px;
	border-radius: 6px;
	border: 1px solid rgba(226, 184, 96, 0.4);
	white-space: nowrap;
	pointer-events: none;
}
.sl-hit-wrap {
	position: absolute;
	transform: translate(-50%, -50%);
	pointer-events: auto;
	cursor: pointer;
	transition: filter 0.15s ease, transform 0.15s ease;
}
.sl-hit-wrap:hover {
	filter: brightness(1.15);
	transform: translate(-50%, -50%) scale(1.06);
}
.sl-hit-wrap:active {
	transform: translate(-50%, -50%) scale(0.95);
}
.sl-toast {
	position: fixed;
	top: 18px;
	left: 50%;
	transform: translateX(-50%);
	z-index: 40;
	padding: 7px 16px;
	border-radius: 999px;
	background: rgba(28, 18, 10, 0.92);
	border: 1px solid rgba(235, 198, 118, 0.68);
	color: #f8e2aa;
	font-size: 13px;
	box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
	pointer-events: none;
	animation: sl-fade-in 0.2s ease;
}
@keyframes sl-fade-in {
	from { opacity: 0; transform: translate(-50%, -6px); }
	to { opacity: 1; transform: translate(-50%, 0); }
}

/* 舞台内原生手杀二级视图（modehome / paiweihome） */
.sl-home-layer {
	position: absolute;
	inset: 0;
	transition: opacity 0.16s ease;
}
.sl-home-layer.is-hidden {
	opacity: 0;
	pointer-events: none;
}
.sl-subview {
	position: absolute;
	inset: 0;
	width: ${STAGE_W}px;
	height: ${STAGE_H}px;
	z-index: 12;
	animation: sl-subview-in 0.18s cubic-bezier(0.22, 1, 0.36, 1) both;
}
@keyframes sl-subview-in {
	from { opacity: 0; transform: scale(0.985); }
	to { opacity: 1; transform: scale(1); }
}
.sl-shousha-title {
	position: absolute;
	transform: translate(-50%, -50%);
	font-family: "shousha", "STXingkai", "KaiTi", "STKaiti", "Microsoft YaHei", serif;
	font-weight: 900;
	color: #f6d37b;
	letter-spacing: 3px;
	text-shadow: 0 2px 0 #3a1d06, 0 -1px 0 #241103, 1px 0 0 #241103, -1px 0 0 #241103, 0 4px 10px rgba(0, 0, 0, 0.85);
	white-space: nowrap;
	pointer-events: none;
}
.sl-mode-desc {
	position: absolute;
	transform: translate(-50%, -50%);
	width: 520px;
	text-align: center;
	font-family: "shousha", "KaiTi", "STKaiti", "Microsoft YaHei", serif;
	font-size: 16px;
	font-weight: 600;
	letter-spacing: 3px;
	color: #dfb99e;
	text-shadow: 0 1px 2px #000, 0 0 4px #000, 0 0 8px rgba(0, 0, 0, 0.9);
	pointer-events: none;
	white-space: nowrap;
}
.sl-kaizhan-btn {
	position: absolute;
	left: 820px;
	top: 260px;
	width: 174px;
	height: 174px;
	transform: translate(-50%, -50%);
	border: none;
	background: transparent;
	padding: 0;
	cursor: pointer;
	z-index: 6;
	transition: transform 0.14s ease, filter 0.14s ease;
	animation: sl-kz-pulse 2.6s ease-in-out infinite;
}
.sl-kaizhan-btn img {
	width: 100%;
	height: 100%;
	display: block;
	pointer-events: none;
}
.sl-kaizhan-btn:hover {
	filter: brightness(1.16) drop-shadow(0 0 18px rgba(255, 206, 92, 0.65));
	transform: translate(-50%, -50%) scale(1.06);
	animation-play-state: paused;
}
.sl-kaizhan-btn:active {
	filter: brightness(0.95);
	transform: translate(-50%, -50%) scale(0.95);
}
@keyframes sl-kz-pulse {
	0%, 100% { filter: drop-shadow(0 6px 14px rgba(0, 0, 0, 0.65)); }
	50% { filter: drop-shadow(0 0 16px rgba(255, 196, 82, 0.45)); }
}
.sl-pw-btn {
	position: absolute;
	transform: translate(-50%, -50%);
	border: none;
	background: transparent;
	padding: 0;
	cursor: pointer;
	transition: transform 0.14s ease, filter 0.14s ease;
}
.sl-pw-btn:hover {
	filter: brightness(1.14) drop-shadow(0 0 14px rgba(255, 214, 112, 0.5));
	transform: translate(-50%, -50%) scale(1.04);
}
.sl-pw-btn:active {
	filter: brightness(0.94);
	transform: translate(-50%, -50%) scale(0.96);
}
/* 右下角 + 原版弹出菜单（bigmenu） */
.sl-bigmenu-mask {
	position: absolute;
	inset: 0;
	z-index: 22;
	background: rgba(0, 0, 0, 0.56);
	animation: sl-overlay-in 0.18s ease;
}
.sl-bigmenu-drawer {
	position: absolute;
	inset: 0;
	animation: sl-bigmenu-up 0.24s cubic-bezier(0.22, 1, 0.36, 1) both;
}
@keyframes sl-bigmenu-up {
	from { transform: translateY(380px); opacity: 0.2; }
	to { transform: translateY(0); opacity: 1; }
}
.sl-morale-wrap {
	position: absolute;
	left: 340px;
	top: 432px;
	width: 224px;
	height: 28px;
	transform: translate(-50%, -50%);
	z-index: 6;
	pointer-events: none;
}
.sl-morale-bg {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	display: block;
}
.sl-morale-fill-clip {
	position: absolute;
	left: 8px;
	top: 5px;
	height: 18px;
	overflow: hidden;
	border-radius: 3px;
}
.sl-morale-fill {
	display: block;
	width: 208px;
	height: 18px;
}
.sl-morale-text {
	position: absolute;
	inset: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	font-family: "shousha", "Microsoft YaHei", sans-serif;
	font-size: 13px;
	font-weight: 700;
	color: #ece6d8;
	text-shadow: 0 1px 2px #000, 0 0 4px #000;
	letter-spacing: 1px;
}
.sl-morale-shield {
	position: absolute;
	right: -12px;
	top: 50%;
	width: 20px;
	height: auto;
	transform: translateY(-50%);
}
.sl-overlay {
	position: fixed;
	inset: 0;
	z-index: 25;
	background: radial-gradient(circle at 50% 42%, rgba(22, 14, 9, 0.72), rgba(6, 4, 2, 0.86));
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 18px;
	animation: sl-overlay-in 0.2s ease;
}
@keyframes sl-overlay-in {
	from { opacity: 0; }
	to { opacity: 1; }
}

/* 大厅设置抽屉 */
.sl-settings {
	width: min(600px, 92%);
	max-height: 86%;
	overflow-y: auto;
	border-radius: 12px;
	border: 1px solid rgba(226, 184, 96, 0.78);
	background: linear-gradient(180deg, rgba(44, 30, 19, 0.97), rgba(22, 14, 10, 0.98));
	color: #f3e4c3;
	padding: 18px 20px;
	box-shadow: 0 20px 56px rgba(0, 0, 0, 0.78);
}
.sl-set-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding-bottom: 10px;
	margin-bottom: 14px;
	border-bottom: 1px solid rgba(224, 184, 102, 0.28);
}
.sl-set-title {
	font-size: 18px;
	font-weight: 800;
	color: #f8de96;
}
.sl-set-sec {
	margin-bottom: 14px;
}
.sl-set-label {
	font-size: 13px;
	font-weight: 700;
	color: #e7c26c;
	margin-bottom: 8px;
}
.sl-set-grid {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
	gap: 8px;
}
.sl-chip {
	padding: 8px 10px;
	border-radius: 8px;
	border: 1px solid rgba(218, 176, 94, 0.42);
	background: rgba(255, 214, 130, 0.08);
	color: #f4e5c3;
	font-size: 13px;
	cursor: pointer;
	text-align: center;
	transition: background 0.14s ease, border-color 0.14s ease;
}
.sl-chip:hover {
	background: rgba(255, 214, 130, 0.2);
}
.sl-chip.is-active {
	background: linear-gradient(180deg, rgba(196, 142, 48, 0.9), rgba(132, 88, 22, 0.94));
	border-color: #ffe39c;
	color: #fff8e2;
	font-weight: 700;
}
.sl-check-list {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
}
.sl-check-item {
	display: inline-flex;
	align-items: center;
	gap: 6px;
	padding: 5px 11px;
	border-radius: 999px;
	background: rgba(255, 255, 255, 0.06);
	border: 1px solid rgba(224, 184, 102, 0.3);
	font-size: 12px;
	cursor: pointer;
}
.sl-check-item input {
	accent-color: #d9a03a;
	margin: 0;
}
.sl-set-foot {
	display: flex;
	justify-content: flex-end;
	gap: 8px;
	padding-top: 10px;
	border-top: 1px solid rgba(224, 184, 102, 0.22);
}
.sl-vol-card {
	border-radius: 9px;
	background: rgba(12, 8, 5, 0.56);
	border: 1px solid rgba(224, 184, 102, 0.28);
	padding: 9px 11px;
	display: flex;
	flex-direction: column;
	gap: 8px;
}
.sl-vol-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
}
.sl-vol-sub {
	font-size: 11.5px;
	color: rgba(243, 228, 195, 0.72);
}
.sl-vol-row {
	display: flex;
	align-items: center;
	gap: 9px;
}
.sl-vol-label {
	width: 96px;
	flex: 0 0 96px;
	font-size: 12px;
	color: #f3e4c3;
	font-weight: 600;
}
.sl-vol-slider {
	flex: 1 1 auto;
	accent-color: #d9a03a;
	cursor: pointer;
	height: 5px;
	margin: 0;
}
.sl-vol-val {
	width: 38px;
	flex: 0 0 38px;
	text-align: right;
	font-size: 11.5px;
	font-weight: 700;
	color: #f7dc96;
}
.sl-vol-mini {
	flex: 0 0 auto;
	min-width: 44px;
	padding: 2px 8px;
	border-radius: 6px;
	border: 1px solid rgba(224, 184, 102, 0.48);
	background: rgba(255, 214, 130, 0.1);
	color: #f7dc96;
	font-size: 11px;
	font-weight: 700;
	cursor: pointer;
}
.sl-vol-mini:hover {
	background: rgba(255, 214, 130, 0.24);
}
.sl-vol-mini.is-muted {
	background: linear-gradient(180deg, rgba(188, 62, 44, 0.94), rgba(126, 34, 22, 0.96));
	border-color: rgba(255, 198, 128, 0.82);
	color: #fff5e0;
}
.sl-vol-spacer {
	flex: 0 0 44px;
}
/* 大厅大模型 API 配置区（零模糊滤镜、零视口单位） */
.sl-llm-card {
	border-radius: 9px;
	background: rgba(12, 8, 5, 0.56);
	border: 1px solid rgba(224, 184, 102, 0.3);
	padding: 9px 11px;
	display: flex;
	flex-direction: column;
	gap: 7px;
}
.sl-llm-sub {
	font-size: 11px;
	color: rgba(243, 228, 195, 0.72);
}
.sl-llm-presets {
	display: flex;
	flex-wrap: wrap;
	gap: 5px;
}
.sl-llm-chip {
	padding: 4px 8px;
	font-size: 11.5px;
	border-radius: 6px;
}
.sl-llm-row {
	display: flex;
	align-items: center;
	gap: 7px;
}
.sl-llm-lbl {
	flex: 0 0 56px;
	font-size: 11.5px;
	color: #e7c26c;
	white-space: nowrap;
}
.sl-llm-input,
.sl-llm-select,
.sl-llm-textarea {
	flex: 1 1 auto;
	min-width: 0;
	padding: 5px 8px;
	border-radius: 6px;
	border: 1px solid rgba(224, 184, 102, 0.36);
	background: rgba(12, 8, 5, 0.88);
	color: #f7ead0;
	font-family: "Microsoft YaHei", "PingFang SC", sans-serif;
	font-size: 12px;
	outline: none;
}
.sl-llm-input:focus,
.sl-llm-select:focus,
.sl-llm-textarea:focus {
	border-color: rgba(255, 226, 153, 0.86);
}
.sl-llm-select option {
	background: #1b120b;
	color: #f5e6c5;
}
.sl-llm-action {
	flex: 0 0 auto;
	padding: 5px 10px;
	font-size: 11.5px;
	white-space: nowrap;
}
.sl-llm-action:disabled {
	opacity: 0.62;
	cursor: wait;
}
.sl-llm-status {
	font-size: 11px;
	line-height: 1.45;
	color: rgba(243, 228, 195, 0.78);
	padding: 5px 8px;
	border-radius: 6px;
	background: rgba(255, 255, 255, 0.04);
	border: 1px solid rgba(224, 184, 102, 0.16);
	word-break: break-word;
}
.sl-llm-status.is-ok {
	color: #b7f2b0;
	border-color: rgba(114, 212, 108, 0.46);
	background: rgba(34, 78, 30, 0.3);
}
.sl-llm-status.is-err {
	color: #ffb8a8;
	border-color: rgba(228, 92, 68, 0.56);
	background: rgba(96, 26, 18, 0.35);
}
.sl-llm-status.is-busy {
	color: #ffe299;
	border-color: rgba(224, 184, 102, 0.5);
	background: rgba(120, 82, 22, 0.28);
}
.sl-llm-tune {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
	gap: 7px;
}
.sl-llm-tune-item {
	display: flex;
	flex-direction: column;
	gap: 3px;
	font-size: 11px;
	color: rgba(243, 228, 195, 0.76);
}
.sl-llm-details {
	border: 1px solid rgba(224, 184, 102, 0.22);
	border-radius: 7px;
	padding: 5px 8px;
	background: rgba(255, 255, 255, 0.025);
}
.sl-llm-details summary {
	cursor: pointer;
	font-size: 11px;
	color: #e7c26c;
	user-select: none;
}
.sl-llm-textarea {
	width: 100%;
	margin-top: 6px;
	resize: vertical;
	line-height: 1.45;
}
.sl-llm-stats {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	font-size: 11px;
	color: rgba(243, 228, 195, 0.74);
	padding-top: 3px;
	border-top: 1px solid rgba(224, 184, 102, 0.16);
}
`;

// ---------- 主大厅启动页类 ----------
class ShoushaLobbySplash {
	constructor() {
		this.id = LOBBY_SPLASH_ID;
		this.name = LOBBY_SPLASH_NAME;
		this.resolve = null;
		this.host = null;
		this.shadow = null;
		this.root = null;
		this.bgEl = null;
		this.stageEl = null;
		this.bgmAudio = null;
		this.onResize = null;
		this.resizeObserver = null;
		this.onKeyDown = null;
		this.onUnlockAudio = null;
		this.unsubAudio = null;
		this.activeOverlay = null;
		this.homeLayer = null;
		this.subViewLayer = null;
		this.currentView = 'home';
		this.atlases = null;
		this.theme = getCurrentTheme();
		this.exiting = false;
	}

	async init(node, resolve) {
		this.resolve = resolve;
		this.exiting = false;
		this.theme = getCurrentTheme();

		const host = document.createElement('div');
		host.id = 'shousha-lobby-host';
		host.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:9980;';
		const shadow = host.attachShadow({ mode: 'open' });

		const style = document.createElement('style');
		style.textContent = LOBBY_CSS;
		shadow.appendChild(style);

		const root = document.createElement('div');
		root.className = 'sl-root';

		const bgEl = document.createElement('div');
		bgEl.className = 'sl-bg';
		root.appendChild(bgEl);

		// 轻微暖金流光粒子层
		const embers = document.createElement('div');
		embers.className = 'sl-embers';
		for (let i = 0; i < 16; i++) {
			const e = document.createElement('div');
			e.className = 'sl-ember';
			e.style.left = `${(i * 6.5 + 3) % 98}%`;
			e.style.animationDuration = `${7 + (i % 5) * 1.8}s`;
			e.style.animationDelay = `${(i * 0.7) % 6}s`;
			const sz = 4 + (i % 3) * 2;
			e.style.width = `${sz}px`;
			e.style.height = `${sz}px`;
			embers.appendChild(e);
		}
		root.appendChild(embers);

		const stageWrap = document.createElement('div');
		stageWrap.className = 'sl-stage-wrap';
		const stageEl = document.createElement('div');
		stageEl.className = 'sl-stage';
		stageWrap.appendChild(stageEl);
		root.appendChild(stageWrap);

		shadow.appendChild(root);
		node.appendChild(host);

		this.host = host;
		this.shadow = shadow;
		this.root = root;
		this.bgEl = bgEl;
		this.stageEl = stageEl;

		this.updateScale = () => {
			if (!this.stageEl || !this.root) return;
			const zoom = Number(game.documentZoom) || 1;
			const vw = this.root.clientWidth || document.body.clientWidth || (window.innerWidth / zoom);
			const vh = this.root.clientHeight || document.body.clientHeight || (window.innerHeight / zoom);
			const scale = Math.min(vw / STAGE_W, vh / STAGE_H);
			this.stageEl.style.transform = `scale(${scale})`;
		};
		this.updateScale();
		this.onResize = () => this.updateScale();
		window.addEventListener('resize', this.onResize);
		if (typeof ResizeObserver === 'function') {
			this.resizeObserver = new ResizeObserver(() => this.updateScale());
			this.resizeObserver.observe(this.root);
		}

		this.onKeyDown = ev => {
			const origin = typeof ev.composedPath === 'function' ? ev.composedPath()[0] || ev.target : ev.target;
			const tag = (origin?.tagName || '').toUpperCase();
			const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(origin?.isContentEditable);
			if (ev.key === 'Escape') {
				if (this.activeOverlay) {
					ev.preventDefault();
					this.closeOverlay();
				} else if (this.subViewLayer) {
					ev.preventDefault();
					this.playSfx('TinyButton.mp3');
					this.closeSubView();
				}
			} else if (!typing && ev.altKey && (ev.key === 's' || ev.key === 'S')) {
				ev.preventDefault();
				this.openSettingsDrawer();
			}
		};
		window.addEventListener('keydown', this.onKeyDown);

		this.initAudio();
		await this.loadAndRenderTheme(this.theme);
	}

	async loadAndRenderTheme(themeName) {
		const validTheme = LOBBY_THEMES.includes(themeName) ? themeName : LOBBY_THEMES[0];
		this.theme = validTheme;
		const base = getLobbyBase();
		const themeBase = `${base}themes/${encodeURIComponent(validTheme)}/`;
		const spBase = `${base}sprites/`;

		this.bgEl.style.backgroundImage = `url("${themeBase}bg.jpg")`;

		try {
			const [uiAtlas, modeAtlas, vipAtlas, lightAtlas, btnAtlas, menuAtlas] = await Promise.all([
				loadAtlas(`ui:${validTheme}`, `${themeBase}ui.webp`, `${themeBase}ui.json`),
				loadAtlas('mode', `${spBase}mode.webp`, `${spBase}mode.json`),
				loadAtlas('vip', `${spBase}vip.webp`, `${spBase}vip.json`),
				loadAtlas('light', `${spBase}light.webp`, `${spBase}light.json`),
				loadAtlas('btn', `${spBase}btn.webp`, `${spBase}btn.json`),
				loadAtlas('menu', `${spBase}menu.webp`, `${spBase}menu.json`).catch(() => null),
			]);
			this.atlases = { ui: uiAtlas, mode: modeAtlas, vip: vipAtlas, light: lightAtlas, btn: btnAtlas, menu: menuAtlas };
			this.renderStage();
		} catch (err) {
			console.error('[SHOUSHA-LOBBY] 加载大厅图集失败:', err);
			this.renderFallbackStage();
		}
	}

	renderStage() {
		if (!this.stageEl || !this.atlases) return;
		const { ui: uiAtlas, vip: vipAtlas, light: lightAtlas, btn: btnAtlas } = this.atlases;
		const base = getLobbyBase();
		this.stageEl.innerHTML = '';
		this.subViewLayer = null;
		this.currentView = 'home';

		const homeLayer = document.createElement('div');
		homeLayer.className = 'sl-home-layer';
		this.homeLayer = homeLayer;

		// ---- 顶部栏 ----
		const top = document.createElement('div');
		top.className = 'sl-layer sl-layer-top';

		const pica = document.createElement('img');
		pica.src = `${base}sprites/avatar.webp`;
		pica.alt = '';
		pica.draggable = false;
		pica.style.cssText = `position:absolute;left:${UI_LAYOUT.pica.x}px;top:${UI_LAYOUT.pica.y}px;width:72px;height:72px;border-radius:10px;object-fit:cover;transform:translate(-50%,-50%);pointer-events:none;`;
		top.appendChild(pica);

		const guan = createSpriteEl(uiAtlas, 'guan', UI_LAYOUT.guan);
		if (guan) top.appendChild(guan);

		const avatarFrame = createSpriteEl(uiAtlas, 'avatar', UI_LAYOUT.avatar, {
			clickable: true,
			title: '大厅与将池设置 (Alt+S)',
			onClick: () => {
				this.playSfx('MidButton.mp3');
				this.openSettingsDrawer();
			},
		});
		if (avatarFrame) top.appendChild(avatarFrame);

		// 昵称与等级
		const nickname = lib.config?.connect_nickname || '无名玩家';
		const nameEl = document.createElement('div');
		nameEl.className = 'sl-text';
		nameEl.textContent = nickname;
		nameEl.style.cssText = 'left:162px;top:2px;font-size:15px;font-weight:700;color:#d6d0c4;';
		top.appendChild(nameEl);

		const lvEl = document.createElement('div');
		lvEl.className = 'sl-text';
		lvEl.textContent = 'Lv220';
		lvEl.style.cssText = 'left:247px;top:3px;font-size:13px;font-weight:700;color:#e5b63b;';
		top.appendChild(lvEl);

		// 24 盏点将灯（16 + 8）
		for (let i = 0; i < LIGHT_NAMES.length; i++) {
			const ln = LIGHT_NAMES[i];
			const lx = i <= 15 ? 224 + 24 * i : 24 * i - 160;
			const ly = i <= 15 ? 50 : 73;
			const frameKey = LIGHT_SINGLE_FRAME.has(ln) ? ln : `${ln}_00`;
			const lEl = createSpriteEl(lightAtlas, frameKey, { x: lx, y: ly, scale: 0.29 });
			if (lEl) {
				if (LIGHT_SINGLE_FRAME.has(ln)) lEl.style.opacity = '0.58';
				top.appendChild(lEl);
			}
		}

		const pNan = createSpriteEl(uiAtlas, 'player_nan', UI_LAYOUT.player_nan);
		if (pNan) top.appendChild(pNan);

		const lvlup = createSpriteEl(uiAtlas, 'lvlup', UI_LAYOUT.lvlup);
		if (lvlup) top.appendChild(lvlup);

		const guanIco = createSpriteEl(uiAtlas, '大元帅', UI_LAYOUT.dayuanshuai, {
			clickable: true,
			title: '将池与扩展武将包',
			onClick: () => {
				this.playSfx('MidButton.mp3');
				this.openSettingsDrawer();
			},
		});
		if (guanIco) top.appendChild(guanIco);

		const vipbg1 = createSpriteEl(uiAtlas, 'vipbg1', UI_LAYOUT.vipbg1);
		if (vipbg1) top.appendChild(vipbg1);

		const vipV7 = createSpriteEl(vipAtlas, 'vip_v7', { x: 416.6, y: 18, scale: 0.47 });
		if (vipV7) top.appendChild(vipV7);

		const vipbg2 = createSpriteEl(uiAtlas, 'vipbg2', UI_LAYOUT.vipbg2);
		if (vipbg2) top.appendChild(vipbg2);

		const yuanbao = document.createElement('div');
		yuanbao.className = 'sl-text';
		yuanbao.textContent = '20000';
		yuanbao.style.cssText = 'left:595px;top:9px;font-size:17px;font-weight:700;color:#dfd7c6;';
		top.appendChild(yuanbao);

		// 右上 4 个圆底功能钮
		for (let i = 0; i <= 3; i++) {
			const rbg = createSpriteEl(uiAtlas, 'rightbg', {
				x: UI_LAYOUT.rightbg0.x + i * 64,
				y: UI_LAYOUT.rightbg0.y,
				scale: UI_LAYOUT.rightbg0.scale,
			});
			if (rbg) top.appendChild(rbg);
		}

		const yuka = createSpriteEl(btnAtlas, 'yukasaoguang_00000', UI_LAYOUT.yukasaoguang, {
			clickable: true,
			title: '快速进入上次模式',
			onClick: () => {
				const lastMode = lib.config?.mode || 'identity';
				this.playSfx('QuickStart.mp3');
				this.enterMode(lastMode, null, null);
			},
		});
		if (yuka) top.appendChild(yuka);

		const right2 = createSpriteEl(uiAtlas, 'right2', UI_LAYOUT.right2, {
			clickable: true,
			title: '切换大厅主题',
			onClick: () => this.cycleTheme(),
		});
		if (right2) top.appendChild(right2);

		const right3 = createSpriteEl(uiAtlas, 'right3', UI_LAYOUT.right3, {
			clickable: true,
			title: '大厅音乐开关',
			onClick: () => this.toggleMusic(),
		});
		if (right3) top.appendChild(right3);

		const topSettingsBtn = this.atlases?.menu
			? createSpriteEl(this.atlases.menu, 'menusi5', { x: 1027, y: 35, scale: 0.72 }, {
				clickable: true,
				alt: '设置',
				title: '手杀设置 · AI/大模型/音量/主题/将池 (Alt+S)',
				onClick: () => {
					this.playSfx('Menu.mp3');
					this.openSettingsDrawer();
				},
			})
			: createSpriteEl(uiAtlas, 'right44', UI_LAYOUT.right44, {
				clickable: true,
				title: '手杀设置 · AI/大模型/音量/主题/将池 (Alt+S)',
				onClick: () => {
					this.playSfx('Menu.mp3');
					this.openSettingsDrawer();
				},
			});
		if (topSettingsBtn) top.appendChild(topSettingsBtn);

		// ---- 左侧竖栏 ----
		const left = document.createElement('div');
		left.className = 'sl-layer sl-layer-left';

		const leftlong = createSpriteEl(uiAtlas, 'leftlong', UI_LAYOUT.leftlong);
		if (leftlong) left.appendChild(leftlong);

		const leftActions = [
			{ frame: 'left1', pos: UI_LAYOUT.left1, title: '切换大厅主题', fn: () => this.cycleTheme() },
			{ frame: 'left2', pos: UI_LAYOUT.left2, title: '将池与扩展武将包', fn: () => this.openSettingsDrawer() },
			{ frame: 'left3', pos: UI_LAYOUT.left3, title: '挑战 / 乱斗模式', fn: () => this.openModeSelect('supreme') },
			{ frame: 'left4', pos: UI_LAYOUT.left4, title: '大厅音乐开关', fn: () => this.toggleMusic() },
		];
		for (const item of leftActions) {
			const el = createSpriteEl(uiAtlas, item.frame, item.pos, {
				clickable: true,
				title: item.title,
				onClick: () => {
					this.playSfx('TinyButton.mp3');
					item.fn();
				},
			});
			if (el) left.appendChild(el);
		}

		// ---- 中间 4 大模式卡 ----
		const center = document.createElement('div');
		center.className = 'sl-layer sl-layer-center';

		const modeCards = [
			{ frame: 'mode1', pos: UI_LAYOUT.mode1, cat: 'classic', delay: 0.04, title: '经典场：身份 / 国战' },
			{ frame: 'mode2', pos: UI_LAYOUT.mode2, cat: 'rank', delay: 0.1, title: '排位赛：2V2 / 3V3 / 单挑' },
			{ frame: 'mode3', pos: UI_LAYOUT.mode3, cat: 'free', delay: 0.15, title: '自由场：联机 / 自由身份 / 战棋' },
			{ frame: 'mode4', pos: UI_LAYOUT.mode4, cat: 'supreme', delay: 0.2, title: '至尊场：乱斗 / 挑战 / 塔防' },
		];
		for (const mc of modeCards) {
			const el = createSpriteEl(uiAtlas, mc.frame, mc.pos, {
				clickable: true,
				className: 'sl-mode-card',
				title: mc.title,
				onClick: () => {
					this.playSfx('PopUp.mp3');
					this.openModeSelect(mc.cat);
				},
			});
			if (el) {
				el.style.animationDelay = `${mc.delay}s`;
				center.appendChild(el);
			}
		}

		// ---- 右侧活动栏 ----
		const right = document.createElement('div');
		right.className = 'sl-layer sl-layer-right';

		const rightacbg = createSpriteEl(uiAtlas, 'rightacbg', UI_LAYOUT.rightacbg, {
			clickable: true,
			title: '太虚 / 挑战模式',
			onClick: () => {
				this.playSfx('PopUp.mp3');
				this.openModeSelect('supreme');
			},
		});
		if (rightacbg) right.appendChild(rightacbg);

		const taixu = document.createElement('img');
		taixu.src = `${base}sprites/taixu.webp`;
		taixu.alt = '太虚幻境';
		taixu.draggable = false;
		taixu.title = '挑战模式（太虚幻境）';
		taixu.className = 'sl-clickable';
		taixu.style.cssText = `position:absolute;left:${UI_LAYOUT.riactive.x}px;top:${UI_LAYOUT.riactive.y}px;width:72px;height:auto;transform:translate(-50%,-50%);`;
		taixu.addEventListener('click', ev => {
			ev.stopPropagation();
			this.playSfx('PopUp.mp3');
			this.openModeSelect('supreme');
		});
		right.appendChild(taixu);

		const ro2 = createSpriteEl(uiAtlas, 'ro2', UI_LAYOUT.ro2, {
			clickable: true,
			title: '切换牌桌与卡牌皮肤',
			onClick: () => {
				this.playSfx('MidButton.mp3');
				this.openSettingsDrawer();
			},
		});
		if (ro2) right.appendChild(ro2);

		const czg = createSpriteEl(btnAtlas, 'czg_00', UI_LAYOUT.czg, {
			clickable: true,
			title: '藏珍阁 · 皮肤典藏',
			onClick: () => {
				this.playSfx('MidButton.mp3');
				openShoushaGallery({ mode: 'skins' });
			},
		});
		if (czg) right.appendChild(czg);

		// ---- 底部栏 ----
		const under = document.createElement('div');
		under.className = 'sl-layer sl-layer-under';

		const say = createSpriteEl(uiAtlas, 'say', UI_LAYOUT.say, {
			clickable: true,
			scaleX: 1.17,
			scaleY: 1.15,
			title: '点击切换大厅主题',
			onClick: () => this.cycleTheme(),
		});
		if (say) under.appendChild(say);

		const actbk = createSpriteEl(uiAtlas, 'actbk', UI_LAYOUT.actbk);
		if (actbk) under.appendChild(actbk);

		const uactive1 = createSpriteEl(uiAtlas, 'uactive1', UI_LAYOUT.uactive1, {
			clickable: true,
			title: '欢乐斗地主',
			onClick: () => {
				this.playSfx('PopUp.mp3');
				this.openModeSelect('doudizhu');
			},
		});
		if (uactive1) under.appendChild(uactive1);

		const actak = createSpriteEl(uiAtlas, 'actak', UI_LAYOUT.actak);
		if (actak) under.appendChild(actak);

		const activeea = createSpriteEl(uiAtlas, 'activeea', UI_LAYOUT.activeea, {
			clickable: true,
			title: '活动场：乱斗 / 挑战',
			onClick: () => {
				this.playSfx('PopUp.mp3');
				this.openModeSelect('supreme');
			},
		});
		if (activeea) under.appendChild(activeea);

		for (let i = 0; i <= 5; i++) {
			const rbg = createSpriteEl(uiAtlas, 'rightbg', {
				x: UI_LAYOUT.rightbg0.x + (i * 78.3 - 284.5),
				y: 7.5,
				scale: 0.65,
			});
			if (rbg) under.appendChild(rbg);
		}

		const underItems = [
			{ atlas: uiAtlas, frame: 'under1', pos: UI_LAYOUT.under1, title: '主题切换', fn: () => this.cycleTheme() },
			{ atlas: btnAtlas, frame: 'shop_0', pos: UI_LAYOUT.shop, title: '卡牌皮肤与牌桌设置', fn: () => this.openSettingsDrawer() },
			{ atlas: uiAtlas, frame: 'under3', pos: UI_LAYOUT.under3, title: '将池与扩展武将包', fn: () => this.openSettingsDrawer() },
			{ atlas: uiAtlas, frame: 'under4', pos: UI_LAYOUT.under4, title: '欢乐斗地主', fn: () => this.openModeSelect('doudizhu') },
			{ atlas: uiAtlas, frame: 'under5', pos: UI_LAYOUT.under5, title: '皮肤典藏 · 查看全部皮肤', fn: () => openShoushaGallery({ mode: 'skins' }) },
			{ atlas: uiAtlas, frame: 'under6', pos: UI_LAYOUT.under6, title: '武将图鉴 · 查看全部武将', fn: () => openShoushaGallery({ mode: 'characters' }) },
		];
		for (const uiItem of underItems) {
			const el = createSpriteEl(uiItem.atlas, uiItem.frame, uiItem.pos, {
				clickable: true,
				title: uiItem.title,
				onClick: () => {
					this.playSfx('TinyButton.mp3');
					uiItem.fn();
				},
			});
			if (el) under.appendChild(el);
		}

		const menu1 = createSpriteEl(uiAtlas, 'menu1', { x: 1052, y: 0.5, scale: 0.7 }, {
			clickable: true,
			scaleX: 0.72,
			scaleY: 0.7,
			title: '大厅快捷菜单 (Alt+S)',
			onClick: () => {
				this.playSfx('Menu.mp3');
				this.openBigMenu();
			},
		});
		if (menu1) under.appendChild(menu1);

		homeLayer.append(center, left, right, top, under);
		this.stageEl.appendChild(homeLayer);
	}

	renderFallbackStage() {
		if (!this.stageEl) return;
		this.stageEl.innerHTML = '';
		const box = document.createElement('div');
		box.style.cssText = 'position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;color:#f7df9d;';
		const h = document.createElement('div');
		h.textContent = '三国杀 · 手杀主大厅';
		h.style.cssText = 'font-size:32px;font-weight:800;letter-spacing:4px;';
		const row = document.createElement('div');
		row.style.cssText = 'display:flex;gap:12px;flex-wrap:wrap;justify-content:center;';
		for (const [label, mode, sub] of [
			['经典场·身份', 'identity', 'normal'],
			['国战', 'guozhan', 'normal'],
			['排位赛·2V2', 'versus', 'two'],
			['欢乐斗地主', 'doudizhu', 'normal'],
		]) {
			const b = document.createElement('button');
			b.className = 'sl-chip is-active';
			b.textContent = label;
			b.style.padding = '12px 22px';
			b.onclick = () => this.enterMode(mode, sub, null);
			row.appendChild(b);
		}
		box.append(h, row);
		this.stageEl.appendChild(box);
	}

	closeOverlay() {
		if (this.activeOverlay) {
			this.activeOverlay.remove();
			this.activeOverlay = null;
		}
	}

	showToast(msg) {
		if (!this.shadow) return;
		const old = this.shadow.querySelector('.sl-toast');
		if (old) old.remove();
		const el = document.createElement('div');
		el.className = 'sl-toast';
		el.textContent = msg;
		this.shadow.appendChild(el);
		setTimeout(() => {
			if (el.isConnected) el.remove();
		}, 1800);
	}

	async cycleTheme() {
		this.playSfx('MidButton.mp3');
		const idx = LOBBY_THEMES.indexOf(this.theme);
		const next = LOBBY_THEMES[(idx + 1) % LOBBY_THEMES.length];
		saveCfg(THEME_CFG_KEY, next);
		await this.loadAndRenderTheme(next);
		this.showToast(`已切换大厅主题：${next}`);
	}

	closeSubView() {
		if (this.subViewLayer) {
			this.subViewLayer.remove();
			this.subViewLayer = null;
		}
		if (this.homeLayer) {
			this.homeLayer.classList.remove('is-hidden');
		}
		this.currentView = 'home';
	}

	mountSubView(viewName, layerEl) {
		this.closeOverlay();
		if (this.subViewLayer) {
			this.subViewLayer.remove();
		}
		this.subViewLayer = layerEl;
		this.currentView = viewName;
		if (this.homeLayer) {
			this.homeLayer.classList.add('is-hidden');
		}
		this.stageEl?.appendChild(layerEl);
	}

	openModeSelect(categoryKey) {
		if (categoryKey === 'rank') {
			this.openPaiweiHome();
			return;
		}
		this.openModeHome(categoryKey);
	}

	async openModeHome(categoryKey) {
		const cat = getModeCategories()[categoryKey];
		if (!cat || !this.stageEl || !this.atlases) return;

		const base = getLobbyBase();
		const modeAtlas = this.atlases.mode;
		const uiAtlas = this.atlases.ui;
		let selected = cat.options[0];

		const layer = document.createElement('div');
		layer.className = 'sl-subview';

		// 1. modesecbg 原版手杀雕花暗底框 (1400×700 * 0.63 = 882×441)
		const secBg = createSpriteEl(modeAtlas, 'modesecbg', { x: 550, y: 250, scale: 0.63 });
		if (secBg) {
			secBg.style.zIndex = '1';
			layer.appendChild(secBg);
		}

		// 2. mode1bbg 原版羽化场景大图
		const art = document.createElement('img');
		art.src = `${base}${cat.artFile}`;
		art.alt = '';
		art.draggable = false;
		const aw = cat.artW * cat.artScale;
		const ah = cat.artH * cat.artScale;
		art.style.cssText = `position:absolute;left:${cat.artX}px;top:${cat.artY}px;width:${aw}px;height:${ah}px;transform:translate(-50%,-50%);pointer-events:none;z-index:2;`;
		layer.appendChild(art);

		// 3. modettb 顶部水墨横幅
		const inkBar = createSpriteEl(modeAtlas, 'modettb', { x: 422, y: 102, scale: 0.69 });
		if (inkBar) {
			inkBar.style.zIndex = '3';
			layer.appendChild(inkBar);
		}

		// 4. 大标题（经典场 / 欢乐斗地主 / 自由场 / 至尊场）
		const titleEl = cat.titleFrame
			? createSpriteEl(modeAtlas, cat.titleFrame, { x: 221, y: 102, scale: cat.titleScale ?? 0.69 }, { alt: cat.fallbackTitle })
			: null;
		if (titleEl) {
			titleEl.style.zIndex = '4';
			layer.appendChild(titleEl);
		} else {
			const tDiv = document.createElement('div');
			tDiv.className = 'sl-shousha-title';
			tDiv.textContent = cat.fallbackTitle;
			tDiv.style.cssText = 'left:221px;top:102px;font-size:32px;z-index:4;';
			layer.appendChild(tDiv);
		}

		// 5. secmodeinfo 当前激活的子模式标题（位于水墨横幅上）
		const subTitleHost = document.createElement('div');
		subTitleHost.style.cssText = 'position:absolute;left:395px;top:102px;transform:translate(-50%,-50%);z-index:4;pointer-events:none;display:flex;align-items:center;justify-content:center;';
		layer.appendChild(subTitleHost);

		const renderSubTitle = opt => {
			subTitleHost.innerHTML = '';
			const fd = opt.frame ? extractFrame(modeAtlas, opt.frame) : null;
			if (fd) {
				const img = document.createElement('img');
				img.src = fd.url;
				img.alt = opt.label;
				img.draggable = false;
				img.style.cssText = `width:${fd.w * 0.92}px;height:${fd.h * 0.92}px;display:block;`;
				subTitleHost.appendChild(img);
			} else {
				const span = document.createElement('span');
				span.textContent = opt.label;
				span.style.cssText = 'font-family:"shousha","KaiTi",serif;font-size:22px;font-weight:800;color:#f5d88e;text-shadow:0 1px 3px #000;letter-spacing:2px;white-space:nowrap;';
				subTitleHost.appendChild(span);
			}
		};

		// 6. whelp 规则问号图标
		const whelp = createSpriteEl(modeAtlas, 'whelp', { x: 488, y: 103, scale: 0.65 }, {
			clickable: true,
			title: '查看当前玩法说明',
			onClick: () => {
				this.playSfx('TinyButton.mp3');
				this.showToast(`${selected.label}：${selected.desc}`);
			},
		});
		if (whelp) {
			whelp.style.zIndex = '5';
			layer.appendChild(whelp);
		}

		// 7. 底部原版文字描述条（无通用框线）
		const descEl = document.createElement('div');
		descEl.className = 'sl-mode-desc';
		descEl.style.cssText = 'left:590px;top:416px;z-index:4;';
		descEl.textContent = selected.desc;
		layer.appendChild(descEl);

		// 8. 左侧 3 个子模式页签（原版 modesecon / modesecoff）
		const tabYs = [158, 218, 278];
		const labelYs = [159, 219, 280];
		const onFrame = extractFrame(modeAtlas, 'modesecon');
		const offFrame = extractFrame(modeAtlas, 'modesecoff');
		const tabRefs = [];

		const syncTabs = () => {
			for (const ref of tabRefs) {
				const active = ref.opt.id === selected.id;
				if (ref.bgEl && onFrame && offFrame) {
					const f = active ? onFrame : offFrame;
					ref.bgEl.src = f.url;
					ref.bgEl.style.width = `${f.w * 0.7}px`;
					ref.bgEl.style.height = `${f.h * 0.7}px`;
				}
				if (ref.fgEl) {
					ref.fgEl.style.filter = active ? 'brightness(1.12)' : 'brightness(0.82)';
				}
			}
			renderSubTitle(selected);
			descEl.textContent = selected.desc;
		};

		cat.options.slice(0, 3).forEach((opt, idx) => {
			const ty = tabYs[idx];
			const ly = labelYs[idx];

			const bgEl = onFrame && offFrame ? createSpriteEl(modeAtlas, opt.id === selected.id ? 'modesecon' : 'modesecoff', { x: 225, y: ty, scale: 0.7 }, {
				clickable: true,
				title: opt.label,
				onClick: () => {
					this.playSfx('TinyButton.mp3');
					selected = opt;
					syncTabs();
				},
			}) : null;
			if (bgEl) {
				bgEl.style.zIndex = '5';
				layer.appendChild(bgEl);
			}

			let fgEl = null;
			if (opt.frame) {
				fgEl = createSpriteEl(modeAtlas, opt.frame, { x: 225, y: ly, scale: 0.78 }, { alt: opt.label });
			}
			if (fgEl) {
				fgEl.style.zIndex = '6';
				layer.appendChild(fgEl);
			} else {
				const lbl = document.createElement('div');
				lbl.className = 'sl-shousha-title';
				lbl.textContent = opt.label;
				lbl.style.cssText = `left:225px;top:${ly}px;font-size:20px;letter-spacing:2px;z-index:6;`;
				fgEl = lbl;
				layer.appendChild(lbl);
			}
			tabRefs.push({ opt, bgEl, fgEl });
		});
		syncTabs();

		// 9. herosec 将池按钮（打开全屏武将图鉴 & 皮肤典藏）
		const herosec = createSpriteEl(modeAtlas, 'herosec', { x: 225, y: 342, scale: 0.88 }, {
			clickable: true,
			title: '将池 · 武将图鉴与皮肤典藏',
			onClick: () => {
				this.playSfx('MidButton.mp3');
				openShoushaGallery({ mode: 'characters' });
			},
		});
		if (herosec) {
			herosec.style.zIndex = '5';
			layer.appendChild(herosec);
		}

		// 10. 经典场专属「武将试炼」入口（原版 shilian.png）
		if (cat.showShilian) {
			const shilian = document.createElement('img');
			shilian.src = `${base}modeb/shilian.webp`;
			shilian.alt = '武将试炼';
			shilian.draggable = false;
			shilian.title = '武将试炼（挑战模式）';
			shilian.className = 'sl-clickable';
			shilian.style.cssText = 'position:absolute;left:225px;top:406px;width:166px;height:auto;transform:translate(-50%,-50%);z-index:5;';
			shilian.addEventListener('click', ev => {
				ev.stopPropagation();
				this.playSfx('Enter.mp3');
				this.enterMode('boss', null, null);
			});
			layer.appendChild(shilian);
		}

		// 11. 原版「开战」圆形青铜金章按钮
		const kzBtn = document.createElement('button');
		kzBtn.type = 'button';
		kzBtn.className = 'sl-kaizhan-btn';
		kzBtn.title = '开战';
		kzBtn.addEventListener('click', ev => {
			ev.stopPropagation();
			this.playSfx('QuickStart.mp3');
			window.__shoushaRankedMode = false;
			this.enterMode(selected.mode, selected.submode, selected.playerNumber || null);
		});
		layer.appendChild(kzBtn);

		// 12. rzclose 右上角返回大厅按钮
		const closeBtn = createSpriteEl(uiAtlas, 'rzclose', { x: 1055.5, y: 41, scale: 0.57 }, {
			clickable: true,
			alt: '返回',
			title: '返回主大厅 (Esc)',
			onClick: () => {
				this.playSfx('TinyButton.mp3');
				this.closeSubView();
			},
		});
		if (closeBtn) {
			closeBtn.style.zIndex = '7';
			layer.appendChild(closeBtn);
		}

		this.mountSubView('modehome', layer);

		// 异步合成缓存版「开战」青铜金章
		try {
			const kzUrl = await getKaizhanButtonUrl(`${base}sprites/kaizhan.webp`);
			if (kzUrl && kzBtn.isConnected) {
				const kzImg = document.createElement('img');
				kzImg.src = kzUrl;
				kzImg.alt = '开战';
				kzImg.draggable = false;
				kzBtn.appendChild(kzImg);
			}
		} catch {
			if (kzBtn.isConnected && !kzBtn.hasChildNodes()) {
				kzBtn.textContent = '开战';
				kzBtn.style.cssText += 'color:#f7d57b;font-size:32px;font-weight:900;font-family:"shousha","KaiTi",serif;';
			}
		}
	}

	async openPaiweiHome() {
		if (!this.stageEl || !this.atlases) return;
		const base = getLobbyBase();
		const spBase = `${base}sprites/`;

		let jjAtlas = this.atlases.jj;
		if (!jjAtlas) {
			try {
				jjAtlas = await loadAtlas('jj', `${spBase}jj.webp`, `${spBase}jj.json`);
				this.atlases.jj = jjAtlas;
			} catch (err) {
				console.error('[SHOUSHA-LOBBY] 加载排位赛图集失败:', err);
				this.showToast('排位赛资源加载失败，请检查扩展完整性');
				return;
			}
		}

		const modeAtlas = this.atlases.mode;
		const state = getPaiweiState();
		const rank = getPaiweiRankInfo(state.xxingnum);
		const seasonId = `s${(new Date().getMonth() % 12) + 1}`;

		const layer = document.createElement('div');
		layer.className = 'sl-subview';

		// ---- 顶部标题与赛季徽章 ----
		const titleBg = createSpriteEl(jjAtlas, 'publicui_title_bg', { x: 140, y: 30, scale: 0.8 });
		if (titleBg) {
			titleBg.style.zIndex = '4';
			layer.appendChild(titleBg);
		}
		const jjTitle = createSpriteEl(jjAtlas, 'jj_tittle', { x: 96, y: 24, scale: 0.7 }, { alt: '排位赛' });
		if (jjTitle) {
			jjTitle.style.zIndex = '5';
			layer.appendChild(jjTitle);
		}
		const seasonBadge = createSpriteEl(jjAtlas, seasonId, { x: 184, y: 24, scale: 0.7 }, { alt: seasonId.toUpperCase() });
		if (seasonBadge) {
			seasonBadge.style.zIndex = '5';
			layer.appendChild(seasonBadge);
		}

		// ---- 右上角原版返回按钮 ----
		const backBtn = createSpriteEl(jjAtlas, 'back', { x: 1044, y: 46, scale: 0.65 }, {
			clickable: true,
			alt: '返回',
			title: '返回主大厅 (Esc)',
			onClick: () => {
				this.playSfx('TinyButton.mp3');
				this.closeSubView();
			},
		});
		if (backBtn) {
			backBtn.style.zIndex = '7';
			layer.appendChild(backBtn);
		}

		// ---- 左侧天梯段位徽章展示 ----
		const leftCx = 340;
		const bg1 = createSpriteEl(jjAtlas, 'ttrankbg1', { x: leftCx, y: 267, scale: 0.8 });
		if (bg1) {
			bg1.style.zIndex = '2';
			layer.appendChild(bg1);
		}
		const bg3 = createSpriteEl(jjAtlas, 'ttrankbg3', { x: leftCx, y: 387, scale: 0.8 });
		if (bg3) {
			bg3.style.zIndex = '3';
			layer.appendChild(bg3);
		}
		const bg2 = createSpriteEl(jjAtlas, 'ttrankbg2', { x: leftCx, y: 249, scale: 0.8 });
		if (bg2) {
			bg2.style.zIndex = '4';
			layer.appendChild(bg2);
		}

		const gradeFrame = rank.level >= 6 ? 'jj_grade_chuanshuo' : `jj_grade_${rank.key}`;
		const gradeEl = createSpriteEl(jjAtlas, gradeFrame, { x: leftCx, y: 207, scale: 0.92 }, {
			clickable: true,
			alt: rank.name,
			title: `${rank.name}（总星 ${state.xxingnum} · 士气 ${state.count}/${state.top}）`,
			onClick: () => {
				this.playSfx('TinyButton.mp3');
				this.showToast(`当前段位：${rank.name} · 士气 ${state.count}/${state.top}`);
			},
		});
		if (gradeEl) {
			gradeEl.style.zIndex = '5';
			layer.appendChild(gradeEl);
		}

		// 星级行
		if (rank.starLim <= 5) {
			const spacing = 42;
			const startX = leftCx - ((rank.starLim - 1) * spacing) / 2;
			for (let i = 0; i < rank.starLim; i++) {
				const st = createSpriteEl(jjAtlas, i < rank.star ? 'jj_star_on' : 'jj_star_off', {
					x: startX + i * spacing,
					y: 325,
					scale: 0.62,
				});
				if (st) {
					st.style.zIndex = '6';
					layer.appendChild(st);
				}
			}
		} else {
			const st = createSpriteEl(jjAtlas, 'jj_star_on', { x: leftCx - 30, y: 325, scale: 0.64 });
			if (st) {
				st.style.zIndex = '6';
				layer.appendChild(st);
			}
			const cnt = document.createElement('div');
			cnt.className = 'sl-shousha-title';
			cnt.textContent = `× ${rank.star}`;
			cnt.style.cssText = `left:${leftCx + 28}px;top:325px;font-size:28px;z-index:6;`;
			layer.appendChild(cnt);
		}

		// 段位名称铭牌文字
		const rankNameEl = document.createElement('div');
		rankNameEl.className = 'sl-shousha-title';
		rankNameEl.textContent = rank.name;
		rankNameEl.style.cssText = `left:${leftCx}px;top:373px;font-size:26px;letter-spacing:2px;z-index:6;`;
		layer.appendChild(rankNameEl);

		// 士气进度条与护星盾
		const moraleWrap = document.createElement('div');
		moraleWrap.className = 'sl-morale-wrap';
		const pbBg = extractFrame(jjAtlas, 'load_progressbar');
		if (pbBg) {
			const bgImg = document.createElement('img');
			bgImg.className = 'sl-morale-bg';
			bgImg.src = pbBg.url;
			bgImg.alt = '';
			moraleWrap.appendChild(bgImg);
		}
		const ratio = Math.max(0, Math.min(1, state.count / state.top));
		const moraleFrame = extractFrame(jjAtlas, 'jj_morale');
		if (moraleFrame) {
			const clip = document.createElement('div');
			clip.className = 'sl-morale-fill-clip';
			clip.style.width = `${Math.round(ratio * 208)}px`;
			const fill = document.createElement('img');
			fill.className = 'sl-morale-fill';
			fill.src = moraleFrame.url;
			fill.alt = '';
			clip.appendChild(fill);
			moraleWrap.appendChild(clip);
		}
		const moraleText = document.createElement('div');
		moraleText.className = 'sl-morale-text';
		moraleText.textContent = `士气 ${state.count}/${state.top}`;
		moraleWrap.appendChild(moraleText);

		if (state.count >= state.top || state.top !== 100) {
			const shieldFrame = extractFrame(jjAtlas, 'jj_protect_mark');
			if (shieldFrame) {
				const sh = document.createElement('img');
				sh.className = 'sl-morale-shield';
				sh.src = shieldFrame.url;
				sh.alt = '护星';
				moraleWrap.appendChild(sh);
			}
		}
		layer.appendChild(moraleWrap);

		// ---- 右侧排位模式入口面板 ----
		const rightCx = 762;
		const tiantibg = createSpriteEl(jjAtlas, 'tiantibg', { x: rightCx, y: 270, scale: 1.02 });
		if (tiantibg) {
			tiantibg.style.zIndex = '2';
			layer.appendChild(tiantibg);
		}
		const dianfeng = createSpriteEl(jjAtlas, 'jj_dianfeng', { x: rightCx, y: 98, scale: 1.05 }, { alt: '巅峰赛' });
		if (dianfeng) {
			dianfeng.style.zIndex = '4';
			layer.appendChild(dianfeng);
		}

		// 单人匹配（1V1 单挑）
		const soloFrame = extractFrame(jjAtlas, 'solobtn');
		if (soloFrame) {
			const soloBtn = document.createElement('button');
			soloBtn.type = 'button';
			soloBtn.className = 'sl-pw-btn';
			soloBtn.title = '单人匹配 · 1V1 单挑排位';
			soloBtn.style.cssText = `left:${rightCx}px;top:196px;width:${soloFrame.w * 0.68}px;height:${soloFrame.h * 0.68}px;z-index:5;`;
			const sImg = document.createElement('img');
			sImg.src = soloFrame.url;
			sImg.alt = '单人匹配';
			sImg.draggable = false;
			sImg.style.cssText = 'width:100%;height:100%;display:block;pointer-events:none;';
			soloBtn.appendChild(sImg);
			soloBtn.addEventListener('click', ev => {
				ev.stopPropagation();
				this.playSfx('QuickStart.mp3');
				window.__shoushaRankedMode = true;
				this.enterMode('single', 'normal', null);
			});
			layer.appendChild(soloBtn);
		}

		// 组队匹配（2V2 排位）
		const twoFrame = extractFrame(jjAtlas, 'versustwobtn');
		if (twoFrame) {
			const twoBtn = document.createElement('button');
			twoBtn.type = 'button';
			twoBtn.className = 'sl-pw-btn';
			twoBtn.title = '组队匹配 · 2V2 排位（支持自由选将）';
			twoBtn.style.cssText = `left:${rightCx}px;top:312px;width:${twoFrame.w * 0.68}px;height:${twoFrame.h * 0.68}px;z-index:5;`;
			const tImg = document.createElement('img');
			tImg.src = twoFrame.url;
			tImg.alt = '组队匹配';
			tImg.draggable = false;
			tImg.style.cssText = 'width:100%;height:100%;display:block;pointer-events:none;';
			twoBtn.appendChild(tImg);
			twoBtn.addEventListener('click', ev => {
				ev.stopPropagation();
				this.playSfx('QuickStart.mp3');
				window.__shoushaRankedMode = true;
				this.enterMode('versus', 'two', null);
			});
			layer.appendChild(twoBtn);
		}

		// 3V3 排位入口（原版 ttrankbg4 铭牌 + thvth 文字）
		const bg4Frame = extractFrame(jjAtlas, 'ttrankbg4');
		if (bg4Frame) {
			const threeBtn = document.createElement('button');
			threeBtn.type = 'button';
			threeBtn.className = 'sl-pw-btn';
			threeBtn.title = '3V3 对决';
			threeBtn.style.cssText = `left:${rightCx}px;top:416px;width:${bg4Frame.w * 0.52}px;height:${bg4Frame.h * 0.52}px;z-index:5;`;
			const bImg = document.createElement('img');
			bImg.src = bg4Frame.url;
			bImg.alt = '3V3';
			bImg.draggable = false;
			bImg.style.cssText = 'width:100%;height:100%;display:block;pointer-events:none;';
			threeBtn.appendChild(bImg);
			const tvtFrame = extractFrame(modeAtlas, 'thvth');
			if (tvtFrame) {
				const lImg = document.createElement('img');
				lImg.src = tvtFrame.url;
				lImg.alt = '3V3';
				lImg.draggable = false;
				lImg.style.cssText = `position:absolute;left:50%;top:50%;width:${tvtFrame.w * 1.15}px;height:${tvtFrame.h * 1.15}px;transform:translate(-50%,-50%);pointer-events:none;`;
				threeBtn.appendChild(lImg);
			}
			threeBtn.addEventListener('click', ev => {
				ev.stopPropagation();
				this.playSfx('QuickStart.mp3');
				window.__shoushaRankedMode = true;
				this.enterMode('versus', 'three', null);
			});
			layer.appendChild(threeBtn);
		}

		this.mountSubView('paiweihome', layer);
	}

	async openBigMenu() {
		if (!this.stageEl) return;
		this.closeOverlay();
		const spBase = `${getLobbyBase()}sprites/`;
		let menuAtlas = this.atlases?.menu;
		if (!menuAtlas) {
			try {
				menuAtlas = await loadAtlas('menu', `${spBase}menu.webp`, `${spBase}menu.json`);
				if (this.atlases) this.atlases.menu = menuAtlas;
			} catch (err) {
				console.error('[SHOUSHA-LOBBY] 加载菜单图集失败:', err);
				this.openSettingsDrawer();
				return;
			}
		}

		const mask = document.createElement('div');
		mask.className = 'sl-bigmenu-mask';
		mask.addEventListener('click', ev => {
			if (ev.target === mask) {
				this.playSfx('TinyButton.mp3');
				this.closeOverlay();
			}
		});

		const drawer = document.createElement('div');
		drawer.className = 'sl-bigmenu-drawer';

		// 原版 bigmenu 底座（1103×397，底部贴齐 514 舞台底边）
		const bgEl = createSpriteEl(menuAtlas, 'bigmenu', { x: 551.5, y: 315.5, scale: 1 });
		if (bgEl) drawer.appendChild(bgEl);

		const closeMenuAndRun = fn => {
			this.closeOverlay();
			fn();
		};

		// 与 bigmenu 圆槽逐像素对齐的按钮表
		const items = [
			// Row 0 (我的) y=155
			{ frame: 'menuyi1', x: 238, y: 155 },
			{ frame: 'menuyi2', x: 354, y: 155, title: '扩展将包与大厅设置', fn: () => this.openSettingsDrawer() },
			{ frame: 'menuyi3', x: 470, y: 155, title: '切换大厅主题', fn: () => this.cycleTheme() },
			{ frame: 'menuyi4', x: 586, y: 155, title: '经典场 · 身份/国战', fn: () => this.openModeHome('classic') },
			{ frame: 'menuyi5', x: 703, y: 155, title: '排位赛 · 天梯段位', fn: () => this.openPaiweiHome() },
			{ frame: 'menuyi6', x: 818, y: 155, title: '皮肤典藏 · 728 款内置皮肤', fn: () => openShoushaGallery({ mode: 'skins' }) },
			// Row 1 y=233
			{ frame: 'menuer1', x: 238, y: 233 },
			// Row 2 (奖励) y=315
			{ frame: 'menusan1', x: 238, y: 315 },
			{ frame: 'menusan2', x: 354, y: 315 },
			{ frame: 'menusan3', x: 470, y: 315 },
			{ frame: 'menusan4', x: 586, y: 315, title: '武将图鉴 · 全部武将与配音试听', fn: () => openShoushaGallery({ mode: 'characters' }) },
			// Row 3 (系统) y=394
			{ frame: 'menusi1', x: 238, y: 394 },
			{ frame: 'menusi2', x: 354, y: 394 },
			{ frame: 'menusi3', x: 470, y: 394, title: '快捷键一览', fn: () => this.showToast('Alt+S 总控/音量 · Alt+C 记牌器 · Alt+H 回大厅 · 右键头像互动') },
			{ frame: 'menusi4', x: 586, y: 394 },
			{ frame: 'menusi5', x: 703, y: 394, title: '设置 · AI/大模型/音量/主题/将池', fn: () => this.openSettingsDrawer() },
			{ frame: 'menusi6', x: 818, y: 394, title: '大厅音乐开关', fn: () => this.toggleMusic() },
			// Row 4 y=474
			{ frame: 'menuwu1', x: 238, y: 474 },
			{ frame: 'menuwu2', x: 354, y: 474 },
			{ frame: 'menuwu3', x: 470, y: 474, title: '快速进入上次模式', fn: () => {
				this.playSfx('QuickStart.mp3');
				this.enterMode(lib.config?.mode || 'identity', null, null);
			} },
		];

		for (const item of items) {
			const el = createSpriteEl(menuAtlas, item.frame, { x: item.x, y: item.y, scale: 0.72 }, {
				clickable: Boolean(item.fn),
				title: item.title || '',
				onClick: item.fn ? () => {
					this.playSfx('TinyButton.mp3');
					closeMenuAndRun(item.fn);
				} : undefined,
			});
			if (el && !item.fn) {
				el.style.opacity = '0.32';
			}
			if (el) drawer.appendChild(el);
		}

		const closeBtn = createSpriteEl(menuAtlas, 'pubbtn_close', { x: 1052, y: 468, scale: 0.72 }, {
			clickable: true,
			alt: '关闭',
			title: '关闭菜单 (Esc)',
			onClick: () => {
				this.playSfx('TinyButton.mp3');
				this.closeOverlay();
			},
		});
		if (closeBtn) drawer.appendChild(closeBtn);

		mask.appendChild(drawer);
		this.stageEl.appendChild(mask);
		this.activeOverlay = mask;
	}

	openSettingsDrawer() {
		this.closeOverlay();

		const overlay = document.createElement('div');
		overlay.className = 'sl-overlay';
		overlay.addEventListener('click', ev => {
			if (ev.target === overlay) this.closeOverlay();
		});

		const box = document.createElement('div');
		box.className = 'sl-settings';

		const head = document.createElement('div');
		head.className = 'sl-set-head';
		const title = document.createElement('div');
		title.className = 'sl-set-title';
		title.textContent = '手杀大厅设置 · AI 与大模型 / 主题 / 将池';
		const close = document.createElement('button');
		close.className = 'sl-chip';
		close.textContent = '关闭';
		close.onclick = () => this.closeOverlay();
		head.append(title, close);
		box.appendChild(head);

		// 1. 大厅主题
		const themeSec = document.createElement('div');
		themeSec.className = 'sl-set-sec';
		const tLabel = document.createElement('div');
		tLabel.className = 'sl-set-label';
		tLabel.textContent = '大厅主题（即时切换）';
		const tGrid = document.createElement('div');
		tGrid.className = 'sl-set-grid';
		const themeBtns = [];
		for (const tn of LOBBY_THEMES) {
			const b = document.createElement('button');
			b.className = 'sl-chip';
			if (tn === this.theme) b.classList.add('is-active');
			b.textContent = tn;
			b.onclick = async () => {
				this.playSfx('TinyButton.mp3');
				saveCfg(THEME_CFG_KEY, tn);
				await this.loadAndRenderTheme(tn);
				for (const item of themeBtns) item.b.classList.toggle('is-active', item.tn === tn);
			};
			themeBtns.push({ tn, b });
			tGrid.appendChild(b);
		}
		themeSec.append(tLabel, tGrid);
		box.appendChild(themeSec);

		// 1.5 界面缩放快捷切换（默认 150% 标准）
		const zoomSec = document.createElement('div');
		zoomSec.className = 'sl-set-sec';
		const zLabel = document.createElement('div');
		zLabel.className = 'sl-set-label';
		zLabel.textContent = '界面缩放（即时生效）';
		const zGrid = document.createElement('div');
		zGrid.className = 'sl-set-grid';
		const curZoom = String(lib.config?.ui_zoom || '150%');
		const zoomBtns = [];
		for (const zOpt of [
			{ val: '100%', label: '100%' },
			{ val: '125%', label: '125%' },
			{ val: '150%', label: '150% 推荐' },
			{ val: '175%', label: '175%' },
		]) {
			const b = document.createElement('button');
			b.className = 'sl-chip';
			if (curZoom === zOpt.val) b.classList.add('is-active');
			b.textContent = zOpt.label;
			b.onclick = () => {
				saveCfg('ui_zoom', zOpt.val);
				const num = Number.parseInt(zOpt.val, 10) || 150;
				game.documentZoom = (game.deviceZoom || 1) * (num / 100);
				if (typeof ui?.updatez === 'function') ui.updatez();
				if (Array.isArray(lib.onresize)) {
					lib.onresize.forEach(fn => {
						if (typeof fn === 'function') fn();
					});
				}
				this.updateScale();
				for (const item of zoomBtns) item.b.classList.toggle('is-active', item.val === zOpt.val);
				this.showToast(`已切换界面缩放：${zOpt.val}`);
			};
			zoomBtns.push({ val: zOpt.val, b });
			zGrid.appendChild(b);
		}
		zoomSec.append(zLabel, zGrid);
		box.appendChild(zoomSec);

		// 2. 牌桌背景
		const bgSec = document.createElement('div');
		bgSec.className = 'sl-set-sec';
		const bgLabel = document.createElement('div');
		bgLabel.className = 'sl-set-label';
		bgLabel.textContent = '对局牌桌背景';
		const bgGrid = document.createElement('div');
		bgGrid.className = 'sl-set-grid';
		const curBg = lib.config?.image_background || 'ol_bg';
		const bgBtns = [];
		for (const bg of TABLE_BACKGROUNDS) {
			const b = document.createElement('button');
			b.className = 'sl-chip';
			if (curBg === bg.id) b.classList.add('is-active');
			b.textContent = bg.label;
			b.onclick = () => {
				saveCfg('image_background', bg.id);
				for (const item of bgBtns) item.b.classList.toggle('is-active', item.id === bg.id);
				this.showToast(`已设置牌桌背景：${bg.label}`);
			};
			bgBtns.push({ id: bg.id, b });
			bgGrid.appendChild(b);
		}
		bgSec.append(bgLabel, bgGrid);
		box.appendChild(bgSec);

		// 3. 卡牌皮肤
		const cardSec = document.createElement('div');
		cardSec.className = 'sl-set-sec';
		const cLabel = document.createElement('div');
		cLabel.className = 'sl-set-label';
		cLabel.textContent = '手牌皮肤风格';
		const cGrid = document.createElement('div');
		cGrid.className = 'sl-set-grid';
		const skinKey = `extension_${EXT_NAME}_cardPrettify`;
		const curSkin = lib.config?.[skinKey] || 'shousha';
		const cBtns = [];
		for (const cs of CARD_SKINS) {
			const b = document.createElement('button');
			b.className = 'sl-chip';
			if (curSkin === cs.id) b.classList.add('is-active');
			b.textContent = cs.label;
			b.onclick = () => {
				saveCfg(skinKey, cs.id);
				if (cs.id === 'shousha') {
					saveCfg(`extension_${EXT_NAME}_cardkmh`, 'off');
				} else if (cs.id === 'gold') {
					saveCfg(`extension_${EXT_NAME}_cardkmh`, 'kuang1');
					saveCfg(`extension_${EXT_NAME}_cardbj`, 'kb4');
				}
				for (const item of cBtns) item.b.classList.toggle('is-active', item.id === cs.id);
				this.showToast(`已选择手牌皮肤：${cs.label}`);
			};
			cBtns.push({ id: cs.id, b });
			cGrid.appendChild(b);
		}
		cardSec.append(cLabel, cGrid);
		box.appendChild(cardSec);

		// 4. 第三方扩展武将包开关
		const discovered = discoverThirdPartyPacks();
		const enabledSet = new Set(getEnabledThirdParty(discovered));
		const extSec = document.createElement('div');
		extSec.className = 'sl-set-sec';
		const eLabel = document.createElement('div');
		eLabel.className = 'sl-set-label';
		eLabel.textContent = `第三方扩展武将包（已识别 ${discovered.length} 个，勾选后进局生效）`;
		const eWrap = document.createElement('div');
		eWrap.className = 'sl-check-list';
		if (discovered.length === 0) {
			const empty = document.createElement('span');
			empty.style.cssText = 'font-size:12px;opacity:0.75;';
			empty.textContent = '暂未检测到第三方武将包。';
			eWrap.appendChild(empty);
		} else {
			for (const packId of discovered) {
				const lbl = document.createElement('label');
				lbl.className = 'sl-check-item';
				const cb = document.createElement('input');
				cb.type = 'checkbox';
				cb.checked = enabledSet.has(packId);
				cb.onchange = () => {
					if (cb.checked) enabledSet.add(packId);
					else enabledSet.delete(packId);
					saveCfg(`extension_${EXT_NAME}_enabledThirdParty`, [...enabledSet]);
				};
				const txt = document.createElement('span');
				txt.textContent = lib.translate?.[`${packId}_character_config`] || lib.translate?.[packId] || packId;
				lbl.append(cb, txt);
				eWrap.appendChild(lbl);
			}
		}
		extSec.append(eLabel, eWrap);
		box.appendChild(extSec);

		// 4.5 AI 战术强度（实时生效，零作弊）
		const aiSec = document.createElement('div');
		aiSec.className = 'sl-set-sec';
		const aiLabel = document.createElement('div');
		aiLabel.className = 'sl-set-label';
		aiLabel.textContent = 'AI 战术强度（实时生效，严格公平零作弊）';
		const aiGrid = document.createElement('div');
		aiGrid.className = 'sl-set-grid';
		const aiKey = `extension_${EXT_NAME}_proAiLevel`;
		const curAiLevel = lib.config?.[aiKey] || 'master';
		const aiBtns = [];
		for (const lv of [
			{ id: 'off', label: '原版标准' },
			{ id: 'advanced', label: '进阶高手' },
			{ id: 'master', label: '宗师（推荐）' },
		]) {
			const b = document.createElement('button');
			b.type = 'button';
			b.className = 'sl-chip';
			if (curAiLevel === lv.id) b.classList.add('is-active');
			b.textContent = lv.label;
			b.onclick = () => {
				saveCfg(aiKey, lv.id);
				for (const item of aiBtns) item.b.classList.toggle('is-active', item.id === lv.id);
				this.showToast(`已切换 AI 强度：${lv.label}`);
			};
			aiBtns.push({ id: lv.id, b });
			aiGrid.appendChild(b);
		}
		aiSec.append(aiLabel, aiGrid);
		box.appendChild(aiSec);

		// 4.6 大模型 API 接管人机（一键拉取模型）
		const llmSec = document.createElement('div');
		llmSec.className = 'sl-set-sec';
		const llmLabel = document.createElement('div');
		llmLabel.className = 'sl-set-label';
		llmLabel.textContent = '大模型 API 接管人机（一键拉取模型 · 零作弊）';
		const llmCard = document.createElement('div');
		llmCard.className = 'sl-llm-card';
		const llmCfg = getLlmConfig();

		const mkLlmCheck = (labelText, checked, onChange) => {
			const lbl = document.createElement('label');
			lbl.className = 'sl-check-item';
			const cb = document.createElement('input');
			cb.type = 'checkbox';
			cb.checked = checked;
			cb.onchange = () => onChange(cb.checked);
			const sp = document.createElement('span');
			sp.textContent = labelText;
			lbl.append(cb, sp);
			return lbl;
		};

		const statsText = document.createElement('span');
		const resetCbBtn = document.createElement('button');
		resetCbBtn.type = 'button';
		resetCbBtn.className = 'sl-vol-mini';
		resetCbBtn.textContent = '重置熔断';
		resetCbBtn.style.display = 'none';

		const refreshLlmStatsUi = () => {
			const st = getLlmRuntimeStats();
			const stateTag = st.circuitOpen ? '熔断冷却中' : (getLlmConfig().enabled ? '待命中' : '未启用');
			statsText.textContent = `状态:${stateTag} · 调用${st.calls}次 / 成功${st.successes} / 降级${st.fallbacks}${st.avgLatencyMs > 0 ? ` · 均耗${st.avgLatencyMs}ms` : ''}`;
			resetCbBtn.style.display = st.circuitOpen || st.consecutiveErrors > 0 ? 'inline-block' : 'none';
		};

		llmCard.appendChild(
			mkLlmCheck('启用大模型 API 战术大脑（超时/异常秒切本地宗师 AI）', llmCfg.enabled, v => {
				saveLlmConfig({ enabled: v });
				refreshLlmStatsUi();
			}),
		);

		const presetSub = document.createElement('div');
		presetSub.className = 'sl-llm-sub';
		presetSub.textContent = '服务商预设（点击自动填入接口地址）';
		llmCard.appendChild(presetSub);

		const presetGrid = document.createElement('div');
		presetGrid.className = 'sl-llm-presets';
		const presetBtns = [];

		const urlInput = document.createElement('input');
		urlInput.type = 'text';
		urlInput.className = 'sl-llm-input';
		urlInput.placeholder = '例如：https://api.deepseek.com/v1 或 http://localhost:11434/v1';
		urlInput.value = llmCfg.baseUrl;
		urlInput.spellcheck = false;

		const keyInput = document.createElement('input');
		keyInput.type = 'password';
		keyInput.className = 'sl-llm-input';
		keyInput.placeholder = 'API Key（本地 Ollama/LM Studio 可留空）';
		keyInput.value = llmCfg.apiKey;
		keyInput.autocomplete = 'off';
		keyInput.spellcheck = false;

		const modelSelect = document.createElement('select');
		modelSelect.className = 'sl-llm-select';

		const modelInput = document.createElement('input');
		modelInput.type = 'text';
		modelInput.className = 'sl-llm-input';
		modelInput.placeholder = '也可手动输入模型 ID，如 deepseek-chat';
		modelInput.value = llmCfg.model;
		modelInput.spellcheck = false;

		const llmStatus = document.createElement('div');
		llmStatus.className = 'sl-llm-status';
		const setLlmStatus = (text, kind = '') => {
			llmStatus.textContent = text;
			llmStatus.classList.remove('is-ok', 'is-err', 'is-busy');
			if (kind) llmStatus.classList.add(kind);
		};

		const populateModels = (models, activeModel) => {
			modelSelect.innerHTML = '';
			const seen = new Set();
			const merged = [];
			const addOpt = id => {
				const v = typeof id === 'string' ? id.trim() : '';
				if (!v || seen.has(v)) return;
				seen.add(v);
				merged.push(v);
			};
			if (activeModel) addOpt(activeModel);
			if (Array.isArray(models)) models.forEach(addOpt);
			if (merged.length === 0) {
				const o = document.createElement('option');
				o.value = '';
				o.textContent = '（点击右侧「一键拉取模型」）';
				modelSelect.appendChild(o);
				return;
			}
			for (const id of merged) {
				const o = document.createElement('option');
				o.value = id;
				o.textContent = id;
				if (id === activeModel) o.selected = true;
				modelSelect.appendChild(o);
			}
		};
		populateModels(llmCfg.modelsCache, llmCfg.model);

		for (const p of LLM_PROVIDERS) {
			const b = document.createElement('button');
			b.type = 'button';
			b.className = `sl-chip sl-llm-chip${llmCfg.provider === p.id ? ' is-active' : ''}`;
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
					populateModels(getLlmConfig().modelsCache, p.suggestedModel);
				}
				saveLlmConfig(patch);
				for (const item of presetBtns) item.b.classList.toggle('is-active', item.id === p.id);
				setLlmStatus(
					p.requiresKey
						? `已切换 ${p.label}，填写 Key 后点「一键拉取模型」`
						: `已切换 ${p.label}，可直接点「一键拉取模型」`,
					'',
				);
			};
			presetBtns.push({ id: p.id, b });
			presetGrid.appendChild(b);
		}
		llmCard.appendChild(presetGrid);

		const urlRow = document.createElement('div');
		urlRow.className = 'sl-llm-row';
		const urlLbl = document.createElement('span');
		urlLbl.className = 'sl-llm-lbl';
		urlLbl.textContent = '接口地址';
		urlInput.addEventListener('change', () => saveLlmConfig({ baseUrl: urlInput.value.trim() }));
		urlRow.append(urlLbl, urlInput);
		llmCard.appendChild(urlRow);

		const keyRow = document.createElement('div');
		keyRow.className = 'sl-llm-row';
		const keyLbl = document.createElement('span');
		keyLbl.className = 'sl-llm-lbl';
		keyLbl.textContent = 'API Key';
		const keyToggle = document.createElement('button');
		keyToggle.type = 'button';
		keyToggle.className = 'sl-vol-mini';
		keyToggle.textContent = '显示';
		keyToggle.onclick = () => {
			const show = keyInput.type === 'password';
			keyInput.type = show ? 'text' : 'password';
			keyToggle.textContent = show ? '隐藏' : '显示';
		};
		keyInput.addEventListener('change', () => saveLlmConfig({ apiKey: keyInput.value.trim() }));
		keyRow.append(keyLbl, keyInput, keyToggle);
		llmCard.appendChild(keyRow);

		const modelRow = document.createElement('div');
		modelRow.className = 'sl-llm-row';
		const modelLbl = document.createElement('span');
		modelLbl.className = 'sl-llm-lbl';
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
		fetchBtn.className = 'sl-chip is-active sl-llm-action';
		fetchBtn.textContent = '一键拉取模型';
		modelRow.append(modelLbl, modelSelect, fetchBtn);
		llmCard.appendChild(modelRow);

		const manualRow = document.createElement('div');
		manualRow.className = 'sl-llm-row';
		const manualLbl = document.createElement('span');
		manualLbl.className = 'sl-llm-lbl';
		manualLbl.textContent = '当前模型';
		modelInput.addEventListener('change', () => {
			const val = modelInput.value.trim();
			saveLlmConfig({ model: val });
			populateModels(getLlmConfig().modelsCache, val);
		});
		const testBtn = document.createElement('button');
		testBtn.type = 'button';
		testBtn.className = 'sl-chip sl-llm-action';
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
				populateModels(res.models, updated.model);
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
				? `Key 仅本地保存 · 当前模型：${llmCfg.model}`
				: 'Key 仅保存在本地配置，不会打印日志或上传；先拉取或填写模型',
			'',
		);

		const tuneRow = document.createElement('div');
		tuneRow.className = 'sl-llm-tune';
		const mkTuneSelect = (labelText, opts, curVal, onChange) => {
			const wrap = document.createElement('label');
			wrap.className = 'sl-llm-tune-item';
			const sp = document.createElement('span');
			sp.textContent = labelText;
			const sel = document.createElement('select');
			sel.className = 'sl-llm-select';
			for (const oDef of opts) {
				const o = document.createElement('option');
				o.value = String(oDef.val);
				o.textContent = oDef.label;
				if (String(curVal) === String(oDef.val)) o.selected = true;
				sel.appendChild(o);
			}
			sel.addEventListener('change', () => onChange(sel.value));
			wrap.append(sp, sel);
			return wrap;
		};
		tuneRow.append(
			mkTuneSelect(
				'介入策略',
				[
					{ val: 'key_only', label: '关键博弈（省流推荐）' },
					{ val: 'full', label: '全流程参与' },
				],
				llmCfg.scope,
				v => saveLlmConfig({ scope: v }),
			),
			mkTuneSelect(
				'超时回退',
				[
					{ val: 2500, label: '2.5 秒' },
					{ val: 4000, label: '4 秒（推荐）' },
					{ val: 6000, label: '6 秒' },
					{ val: 10000, label: '10 秒' },
				],
				llmCfg.timeoutMs,
				v => saveLlmConfig({ timeoutMs: Number(v) }),
			),
			mkTuneSelect(
				'每回合上限',
				[
					{ val: 3, label: '3 次' },
					{ val: 4, label: '4 次（推荐）' },
					{ val: 6, label: '6 次' },
					{ val: 8, label: '8 次' },
				],
				llmCfg.maxCallsPerTurn,
				v => saveLlmConfig({ maxCallsPerTurn: Number(v) }),
			),
		);
		llmCard.appendChild(tuneRow);

		llmCard.appendChild(
			mkLlmCheck('顶部轻量显示 AI 战术思路气泡', llmCfg.showThought, v => {
				saveLlmConfig({ showThought: v });
			}),
		);

		const promptDetails = document.createElement('details');
		promptDetails.className = 'sl-llm-details';
		const promptSummary = document.createElement('summary');
		promptSummary.textContent = '自定义补充提示词（可选 · 例如：优先集火主公 / 稳健留桃闪）';
		const promptArea = document.createElement('textarea');
		promptArea.className = 'sl-llm-textarea';
		promptArea.rows = 3;
		promptArea.maxLength = 400;
		promptArea.placeholder = '在此补充你希望 AI 遵循的风格偏好（最多 400 字），留空即使用内置宗师提示词';
		promptArea.value = llmCfg.customPrompt;
		promptArea.addEventListener('change', () => {
			saveLlmConfig({ customPrompt: promptArea.value.trim().slice(0, 400) });
		});
		promptDetails.append(promptSummary, promptArea);
		llmCard.appendChild(promptDetails);

		const statsBar = document.createElement('div');
		statsBar.className = 'sl-llm-stats';
		resetCbBtn.onclick = () => {
			resetLlmCircuitBreaker();
			setLlmStatus('已手动重置熔断状态', 'is-ok');
			refreshLlmStatsUi();
		};
		statsBar.append(statsText, resetCbBtn);
		llmCard.appendChild(statsBar);
		refreshLlmStatsUi();

		llmSec.append(llmLabel, llmCard);
		box.appendChild(llmSec);

		// 5. 音量调节（实时生效）
		const volSec = document.createElement('div');
		volSec.className = 'sl-set-sec';
		const vLabel = document.createElement('div');
		vLabel.className = 'sl-set-label';
		vLabel.textContent = '音量调节（实时生效）';
		const volCard = document.createElement('div');
		volCard.className = 'sl-vol-card';
		const volState = getAudioState();

		const vHead = document.createElement('div');
		vHead.className = 'sl-vol-head';
		const vSub = document.createElement('span');
		vSub.className = 'sl-vol-sub';
		vSub.textContent = '独立控制背景音乐、角色语音与卡牌/界面音效';
		const muteBtn = document.createElement('button');
		muteBtn.type = 'button';
		muteBtn.className = 'sl-vol-mini';

		const sliderRefs = [];
		const syncSliders = st => {
			muteBtn.textContent = st.muted ? '恢复声音' : '一键静音';
			muteBtn.classList.toggle('is-muted', st.muted);
			for (const ref of sliderRefs) {
				ref.input.value = String(st[ref.channel]);
				ref.valEl.textContent = st.muted ? '静音' : `${st[ref.channel]}%`;
			}
		};
		muteBtn.onclick = () => {
			syncSliders(setGlobalMuted(!getAudioState().muted));
		};
		vHead.append(vSub, muteBtn);
		volCard.appendChild(vHead);

		for (const ch of [
			{ channel: 'bgm', label: '背景音乐', preview: false },
			{ channel: 'voice', label: '角色语音', preview: true },
			{ channel: 'sfx', label: '卡牌/界面音效', preview: true },
		]) {
			const row = document.createElement('div');
			row.className = 'sl-vol-row';
			const lbl = document.createElement('span');
			lbl.className = 'sl-vol-label';
			lbl.textContent = ch.label;
			const input = document.createElement('input');
			input.type = 'range';
			input.min = '0';
			input.max = '100';
			input.step = '5';
			input.className = 'sl-vol-slider';
			input.value = String(volState[ch.channel]);
			const valEl = document.createElement('span');
			valEl.className = 'sl-vol-val';
			input.addEventListener('input', () => {
				syncSliders(setChannelVolume(ch.channel, Number(input.value)));
			});
			row.append(lbl, input, valEl);
			if (ch.preview) {
				const testBtn = document.createElement('button');
				testBtn.type = 'button';
				testBtn.className = 'sl-vol-mini';
				testBtn.textContent = '试听';
				testBtn.onclick = () => playChannelPreview(ch.channel);
				row.appendChild(testBtn);
			} else {
				const sp = document.createElement('span');
				sp.className = 'sl-vol-spacer';
				row.appendChild(sp);
			}
			sliderRefs.push({ channel: ch.channel, input, valEl });
			volCard.appendChild(row);
		}
		syncSliders(volState);
		volSec.append(vLabel, volCard);
		box.appendChild(volSec);

		// 6. 大厅音乐与启动选项
		const optSec = document.createElement('div');
		optSec.className = 'sl-set-sec';
		const oLabel = document.createElement('div');
		oLabel.className = 'sl-set-label';
		oLabel.textContent = '音乐与启动偏好';
		const oWrap = document.createElement('div');
		oWrap.className = 'sl-check-list';

		const bgmLbl = document.createElement('label');
		bgmLbl.className = 'sl-check-item';
		const bgmCb = document.createElement('input');
		bgmCb.type = 'checkbox';
		bgmCb.checked = lib.config?.[MUSIC_CFG_KEY] !== false;
		bgmCb.onchange = () => {
			saveCfg(MUSIC_CFG_KEY, bgmCb.checked);
			this.applyMusicState(bgmCb.checked);
		};
		const bgmTxt = document.createElement('span');
		bgmTxt.textContent = '播放大厅背景音乐';
		bgmLbl.append(bgmCb, bgmTxt);

		const splashLbl = document.createElement('label');
		splashLbl.className = 'sl-check-item';
		const splashCb = document.createElement('input');
		splashCb.type = 'checkbox';
		splashCb.checked = lib.config?.show_splash !== 'off';
		splashCb.onchange = () => {
			saveCfg('show_splash', splashCb.checked ? 'init' : 'off');
			this.showToast(splashCb.checked ? '下次启动将显示手杀主大厅' : '已关闭启动时显示大厅（仍可在局内返回）');
		};
		const splashTxt = document.createElement('span');
		splashTxt.textContent = '每次启动显示手杀主大厅';
		splashLbl.append(splashCb, splashTxt);

		oWrap.append(bgmLbl, splashLbl);
		optSec.append(oLabel, oWrap);
		box.appendChild(optSec);

		const foot = document.createElement('div');
		foot.className = 'sl-set-foot';
		const openGalBtn = document.createElement('button');
		openGalBtn.type = 'button';
		openGalBtn.className = 'sl-chip';
		openGalBtn.textContent = '武将/皮肤图鉴';
		openGalBtn.onclick = () => {
			this.playSfx('TinyButton.mp3');
			this.closeOverlay();
			openShoushaGallery({ mode: 'characters' });
		};
		const enterNow = document.createElement('button');
		enterNow.className = 'sl-chip is-active';
		enterNow.textContent = '进入上次模式';
		enterNow.onclick = () => {
			this.playSfx('QuickStart.mp3');
			this.enterMode(lib.config?.mode || 'identity', null, null);
		};
		foot.append(openGalBtn, enterNow);
		box.appendChild(foot);

		overlay.appendChild(box);
		this.shadow.appendChild(overlay);
		this.activeOverlay = overlay;
	}

	// ---------- 音频控制 ----------
	initAudio() {
		const enabled = lib.config?.[MUSIC_CFG_KEY] !== false;
		const base = getLobbyBase();
		const audio = new Audio(`${base}audio/outgame.mp3`);
		audio.loop = true;
		const initVol = Math.max(0, Math.min(1, getEffectiveVolume('bgm') * 0.65));
		audio.volume = initVol;
		audio.muted = initVol <= 0.001;
		this.bgmAudio = audio;

		const tryPlay = () => {
			if (!this.bgmAudio || lib.config?.[MUSIC_CFG_KEY] === false || this.exiting) return;
			const v = Math.max(0, Math.min(1, getEffectiveVolume('bgm') * 0.65));
			this.bgmAudio.volume = v;
			this.bgmAudio.muted = v <= 0.001;
			if (v <= 0.001) return;
			this.bgmAudio.play().catch(() => {
				// 浏览器自动播放策略阻止时等待首次点击恢复
			});
		};

		this.unsubAudio = onAudioChange(() => {
			if (!this.bgmAudio || this.exiting) return;
			const v = Math.max(0, Math.min(1, getEffectiveVolume('bgm') * 0.65));
			this.bgmAudio.volume = v;
			this.bgmAudio.muted = v <= 0.001;
			if (v <= 0.001 || lib.config?.[MUSIC_CFG_KEY] === false) {
				this.bgmAudio.pause();
			} else if (this.bgmAudio.paused) {
				this.bgmAudio.play().catch(() => {});
			}
		});

		this.onUnlockAudio = () => {
			if (this.bgmAudio && this.bgmAudio.paused && lib.config?.[MUSIC_CFG_KEY] !== false && !this.exiting) {
				tryPlay();
			}
		};
		window.addEventListener('pointerdown', this.onUnlockAudio, { passive: true });
		if (enabled) tryPlay();
	}

	applyMusicState(enabled) {
		if (!this.bgmAudio) return;
		const v = Math.max(0, Math.min(1, getEffectiveVolume('bgm') * 0.65));
		this.bgmAudio.volume = v;
		this.bgmAudio.muted = v <= 0.001;
		if (enabled && v > 0.001) {
			this.bgmAudio.play().catch(() => {});
		} else {
			this.bgmAudio.pause();
		}
	}

	toggleMusic() {
		const next = lib.config?.[MUSIC_CFG_KEY] === false;
		saveCfg(MUSIC_CFG_KEY, next);
		if (next && getEffectiveVolume('bgm') <= 0.001) {
			setChannelVolume('bgm', 70);
		}
		this.applyMusicState(next);
		this.showToast(next ? '已开启大厅音乐' : '已静音大厅音乐');
	}

	playSfx(fileName) {
		try {
			const v = Math.max(0, Math.min(1, getEffectiveVolume('sfx') * 0.75));
			if (v <= 0.001) return;
			const sfx = new Audio(`${getLobbyBase()}audio/${fileName}`);
			sfx.volume = v;
			sfx.play().catch(() => {});
		} catch {
			// 忽略音效播放异常
		}
	}

	fadeOutAudio() {
		const audio = this.bgmAudio;
		if (!audio) return;
		this.bgmAudio = null;
		const startVol = audio.volume;
		let step = 0;
		const total = 8;
		const timer = setInterval(() => {
			step++;
			audio.volume = Math.max(0, startVol * (1 - step / total));
			if (step >= total) {
				clearInterval(timer);
				audio.pause();
				audio.src = '';
			}
		}, 35);
	}

	// ---------- 进入对局 ----------
	enterMode(mode, submode, playerNumber) {
		if (this.exiting) return;
		this.exiting = true;

		if (submode) {
			saveCfg(`${mode}_mode`, submode, mode);
			saveCfg(`${mode}_mode`, submode);
		}
		if (lib.config?.mode_config) {
			const modeCfg = (lib.config.mode_config[mode] ??= {});
			const globalCfg = lib.config.mode_config.global;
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
		if (playerNumber) {
			saveCfg('player_number', String(playerNumber), mode);
			saveCfg('player_number', String(playerNumber));
		}

		// 与官方 DefaultSplash.click 保持一致的布局切换逻辑
		try {
			if (game.layout !== 'mobile' && Array.isArray(lib.layoutfixed) && lib.layoutfixed.includes(mode)) {
				game.layout = 'mobile';
				if (ui?.css?.layout) {
					ui.css.layout.href = `${lib.assetURL}layout/${game.layout}/layout.css`;
				}
			} else if (
				game.layout === 'mobile' &&
				lib.config?.layout !== 'mobile' &&
				Array.isArray(lib.layoutfixed) &&
				!lib.layoutfixed.includes(mode)
			) {
				game.layout = lib.config.layout;
				if (ui?.css?.layout) {
					ui.css.layout.href = game.layout === 'default' ? '' : `${lib.assetURL}layout/${game.layout}/layout.css`;
				}
			}
		} catch {
			// 忽略布局同步异常
		}

		this.fadeOutAudio();
		if (typeof this.resolve === 'function') {
			this.resolve(mode);
		}
	}

	async dispose(node) {
		this.closeOverlay();
		if (this.onResize) window.removeEventListener('resize', this.onResize);
		if (this.resizeObserver) {
			this.resizeObserver.disconnect();
			this.resizeObserver = null;
		}
		if (this.onKeyDown) window.removeEventListener('keydown', this.onKeyDown);
		if (this.onUnlockAudio) window.removeEventListener('pointerdown', this.onUnlockAudio);
		if (this.unsubAudio) {
			this.unsubAudio();
			this.unsubAudio = null;
		}
		this.fadeOutAudio();

		if (this.host) {
			this.host.style.transition = 'opacity 0.28s ease';
			this.host.style.opacity = '0';
			await new Promise(resolve => setTimeout(resolve, 290));
			this.host.remove();
			this.host = null;
		}
		if (node && typeof node.remove === 'function') {
			node.remove();
		}
		return true;
	}

	preview(node) {
		const theme = encodeURIComponent(getCurrentTheme());
		node.className = 'button character';
		node.style.width = '200px';
		node.style.height = `${(node.offsetWidth * 1080) / 2400}px`;
		node.style.display = 'flex';
		node.style.flexDirection = 'column';
		node.style.alignItems = 'center';
		node.style.backgroundSize = 'cover';
		node.style.backgroundPosition = 'center';
		node.style.backgroundImage = `url("${getLobbyBase()}themes/${theme}/bg.jpg")`;
	}
}

export function registerShoushaLobbySplash() {
	if (!Array.isArray(lib.onloadSplashes)) {
		lib.onloadSplashes = [];
	}
	const existingIdx = lib.onloadSplashes.findIndex(item => item && item.id === LOBBY_SPLASH_ID);
	const splash = new ShoushaLobbySplash();
	if (existingIdx >= 0) {
		lib.onloadSplashes.splice(existingIdx, 1);
	}
	// 放到首位，确保未显式指定 splash_style 时默认采用手杀主大厅
	lib.onloadSplashes.unshift(splash);
}

export function returnToShoushaLobby() {
	try {
		if (lib.config?.show_splash === 'off') {
			saveCfg('show_splash', 'init');
		}
		saveCfg('splash_style', LOBBY_SPLASH_ID);
		localStorage.removeItem('show_splash_off');
		localStorage.removeItem(`${lib.configprefix || ''}directstart`);
	} catch {
		// 忽略 localStorage 异常
	}
	if (game && typeof game.reload === 'function') {
		game.reload();
	}
}
