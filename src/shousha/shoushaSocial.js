// shoushaSocial.js — 100% 原版手杀「砸蛋/鲜花/拖鞋/酒杯/彩灯/礼炮 + 16男女快捷语音 + 50小杀表情」模块
// 特点：
//   1. 零 Unicode 占位 emoji：全部使用从手杀/史诗卡牌/手杀ui提取的原版贴图、序列帧、Spine 骨骼动画与音效
//   2. 幂等接管 lib.element.player.$throwEmotion：无论右键头像、角色弹窗、聊天面板还是 AI/联机投掷，统一播原版动画
//   3. 150% 缩放（game.documentZoom）精确坐标校准；低配省电模式或无 WebGL 自动回退为轻量原版贴图动画
//   4. 32 条原版男女快捷语音（联动 voice 通道）+ 50 款原版小杀表情（Shadow DOM 隔离）
import { lib, game, ui } from 'noname';
import { getEffectiveVolume } from './shoushaAudio.js';

const EXT_NAME = '手杀原版UI';
const HOST_ID = 'shousha-social-host';
const RADIAL_ID = 'shousha-social-radial';

// 100% 原版 6 款互动道具配置（无任何 Unicode emoji）
const SHOUSHA_PROPS = [
	{
		type: 'egg',
		label: '鸡蛋',
		icon: '620256.png',
		level: 'level_1.png',
		descIcon: null,
		flyImg: 'egg_fly.png',
		frames: ['egg0.png', 'egg1.png', 'egg2.png'],
		hitSfx: ['Egg01.mp3', 'Egg02.mp3'],
		spine: null,
	},
	{
		type: 'flower',
		label: '小红花',
		icon: '620253.png',
		level: 'level_1.png',
		descIcon: null,
		flyImg: 'flower_fly_small.png',
		frames: ['flower0.png', 'flower1.png', 'flower2.png'],
		hitSfx: ['Flowers01.mp3', 'Flowers02.mp3'],
		spine: null,
	},
	{
		type: 'shoe',
		label: '鸡蛋拖鞋',
		icon: '620255.png',
		level: 'level_2.png',
		descIcon: null,
		flyImg: 'emoji_tuoxie.png',
		frames: ['egg0.png', 'egg1.png', 'egg2.png'],
		hitSfx: ['Egg01.mp3', 'Egg02.mp3'],
		spine: [
			'emoji/tuoxie/Ss_BiaoQing_huiqi',
			'emoji/tuoxie/Ss_BiaoQing_TuoXie',
			'emoji/tuoxie/Ss_BiaoQing_TuoXie1',
		],
	},
	{
		type: 'wine',
		label: '鲜花酒杯',
		icon: '620252.png',
		level: 'level_3.png',
		descIcon: null,
		flyImg: 'flower_fly.png',
		frames: ['flower0.png', 'flower1.png', 'flower2.png'],
		hitSfx: ['ganbeiqingzhu.mp3'],
		spine: [
			'emoji/jiubei/Ss_BiaoQing_PengBei_meigui',
			'emoji/jiubei/Ss_BiaoQing_PengBei',
		],
	},
	{
		type: 'caideng',
		label: '彩灯',
		icon: '620310.png',
		level: 'level_1.png',
		descIcon: '609021.png',
		flyImg: '620310.png',
		frames: ['620310.png'],
		hitSfx: ['effect_emoji_denglong.mp3'],
		spine: ['emoji/caideng/SS_LiaoTian_Denglong'],
	},
	{
		type: 'lipao',
		label: '礼炮',
		icon: '620309.png',
		level: 'level_2.png',
		descIcon: '609021.png',
		flyImg: '620309.png',
		frames: ['620309.png'],
		hitSfx: ['effect_emoji_lipao.mp3'],
		spine: ['emoji/lipao/SS_LiaoTian_Lipao'],
	},
];

const PROP_MAP = Object.fromEntries(SHOUSHA_PROPS.map(p => [p.type, p]));

// 100% 原版手杀 16 条男女快捷语音文案（对应 assets/chat/audio/{0..15}_{male|female}.mp3）
const SHOUSHA_QUICK_VOICES = [
	'能不能快点呀，兵贵神速啊',
	'主公，别开枪，自己人',
	'小内再不跳，后面还怎么玩啊',
	'你们怎么忍心就这么让我酱油了',
	'我，我惹你们了吗',
	'姑娘，你真是条汉子',
	'三十六计，走为上，容我去去便回',
	'人心散了，队伍不好带啊',
	'昏君，昏君啊',
	'风吹鸡蛋壳，牌去人安乐',
	'小内啊，您老悠着点儿',
	'不好意思，刚才卡了',
	'你可以打得再烂一点吗',
	'哥们儿，给力点行吗',
	'哥，交个朋友吧',
	'妹子，交个朋友吧',
];

const STICKER_COUNT = 50;

const SOCIAL_CSS = `
:host {
	all: initial;
	font-family: "Microsoft YaHei", "PingFang SC", sans-serif;
}
*, *::before, *::after {
	box-sizing: border-box;
}
.ss-mask {
	position: fixed;
	inset: 0;
	pointer-events: auto;
	background: radial-gradient(circle at 50% 45%, rgba(16, 10, 6, 0.36), rgba(8, 5, 3, 0.64));
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 16px;
}
.ss-panel {
	width: min(490px, 94%);
	max-height: 82%;
	display: flex;
	flex-direction: column;
	overflow: hidden;
	border-radius: 12px;
	border: 1.5px solid rgba(226, 184, 96, 0.82);
	background: linear-gradient(180deg, rgba(44, 30, 19, 0.96), rgba(18, 12, 8, 0.985));
	color: #f3e4c3;
	box-shadow: 0 18px 46px rgba(0, 0, 0, 0.78), inset 0 1px 0 rgba(255, 232, 173, 0.24);
}
.ss-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 10px 14px;
	border-bottom: 1px solid rgba(224, 184, 102, 0.3);
	background: linear-gradient(180deg, rgba(78, 50, 26, 0.56), rgba(34, 22, 12, 0.28));
}
.ss-title {
	font-size: 14.5px;
	font-weight: 800;
	color: #f8de96;
	letter-spacing: 0.5px;
}
.ss-close {
	border: 1px solid rgba(224, 184, 102, 0.42);
	background: rgba(255, 214, 130, 0.08);
	color: #f3e4c3;
	border-radius: 6px;
	padding: 2px 9px;
	font-size: 11.5px;
	cursor: pointer;
}
.ss-close:hover {
	background: rgba(255, 214, 130, 0.22);
}
.ss-tabs {
	display: grid;
	grid-template-columns: repeat(3, 1fr);
	gap: 6px;
	margin: 10px 14px 8px;
	padding: 3px;
	border-radius: 8px;
	background: rgba(12, 8, 5, 0.56);
	border: 1px solid rgba(224, 184, 102, 0.24);
}
.ss-tab {
	border: 1px solid transparent;
	background: transparent;
	color: rgba(243, 228, 195, 0.72);
	padding: 5px 6px;
	border-radius: 6px;
	font-size: 12px;
	font-weight: 700;
	cursor: pointer;
}
.ss-tab.is-active {
	background: linear-gradient(180deg, rgba(196, 142, 48, 0.88), rgba(124, 80, 20, 0.94));
	border-color: rgba(255, 226, 153, 0.78);
	color: #fff8e2;
}
.ss-body {
	padding: 4px 14px 14px;
	overflow-y: auto;
	display: flex;
	flex-direction: column;
	gap: 8px;
}
.ss-voice-list {
	display: flex;
	flex-direction: column;
	gap: 6px;
}
.ss-voice-btn {
	display: flex;
	align-items: center;
	gap: 8px;
	text-align: left;
	padding: 7px 11px;
	border-radius: 7px;
	border: 1px solid rgba(224, 184, 102, 0.28);
	background: rgba(255, 214, 130, 0.06);
	color: #f4e5c3;
	font-size: 12px;
	cursor: pointer;
	transition: background 0.14s ease, border-color 0.14s ease;
}
.ss-voice-btn:hover {
	background: rgba(255, 214, 130, 0.2);
	border-color: rgba(248, 216, 140, 0.75);
}
.ss-voice-idx {
	flex: 0 0 20px;
	height: 20px;
	line-height: 18px;
	text-align: center;
	border-radius: 50%;
	font-size: 10.5px;
	font-weight: 700;
	color: #ffe399;
	border: 1px solid rgba(224, 184, 102, 0.52);
	background: rgba(16, 10, 6, 0.58);
}
.ss-label {
	font-size: 11.5px;
	color: #e6c26c;
	font-weight: 700;
}
.ss-targets {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
}
.ss-target-btn {
	padding: 4px 10px;
	border-radius: 999px;
	border: 1px solid rgba(224, 184, 102, 0.34);
	background: rgba(255, 255, 255, 0.05);
	color: #f3e4c3;
	font-size: 11.5px;
	cursor: pointer;
}
.ss-target-btn.is-active {
	background: linear-gradient(180deg, rgba(196, 142, 48, 0.88), rgba(124, 80, 20, 0.94));
	border-color: #ffe299;
	color: #fff8e2;
	font-weight: 700;
}
.ss-react-grid {
	display: grid;
	grid-template-columns: repeat(3, 1fr);
	gap: 9px;
	margin-top: 4px;
}
.ss-react-btn {
	position: relative;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: 4px;
	padding: 12px 6px 8px;
	border-radius: 9px;
	border: 1px solid rgba(224, 184, 102, 0.44);
	background-color: rgba(26, 18, 12, 0.82);
	background-size: 100% 100%;
	background-repeat: no-repeat;
	color: #ffe8ad;
	font-size: 12px;
	font-weight: 700;
	text-shadow: 0 1px 3px rgba(0, 0, 0, 0.95);
	cursor: pointer;
	transition: transform 0.14s ease, filter 0.14s ease;
}
.ss-react-btn:hover {
	filter: brightness(1.16);
	transform: translateY(-2px);
}
.ss-react-icon {
	width: 44px;
	height: 44px;
	object-fit: contain;
	display: block;
}
.ss-react-level {
	position: absolute;
	top: 3px;
	right: 3px;
	width: 20px;
	height: 20px;
	object-fit: contain;
	pointer-events: none;
}
.ss-react-desc {
	position: absolute;
	top: 3px;
	left: 3px;
	width: 22px;
	height: 22px;
	object-fit: contain;
	pointer-events: none;
}
.ss-sticker-grid {
	display: grid;
	grid-template-columns: repeat(6, 1fr);
	gap: 6px;
}
.ss-sticker-btn {
	border: 1px solid rgba(224, 184, 102, 0.25);
	background: rgba(16, 11, 7, 0.65);
	border-radius: 8px;
	padding: 4px;
	cursor: pointer;
	display: flex;
	align-items: center;
	justify-content: center;
	transition: transform 0.12s ease, border-color 0.12s ease;
}
.ss-sticker-btn:hover {
	transform: scale(1.08);
	border-color: rgba(255, 224, 134, 0.85);
}
.ss-sticker-btn img {
	width: 48px;
	height: 48px;
	object-fit: contain;
	display: block;
}
.ss-empty {
	font-size: 12px;
	color: rgba(243, 228, 195, 0.65);
	text-align: center;
	padding: 16px 0;
}
`;

let socialHost = null;
let radialEl = null;
let radialTimer = null;
let initialized = false;
let throwHooked = false;
let origThrowEmotion = null;
const spineLoadCache = new Map();

function getExtBase() {
	return window.decadeUIPath || `${lib.assetURL}extension/${EXT_NAME}/`;
}

function getEmojiImgBase() {
	return `${getExtBase()}assets/emoji/img/`;
}

function getEmojiAudioBase() {
	return `${getExtBase()}assets/emoji/audio/`;
}

function getChatAudioBase() {
	return `${getExtBase()}assets/chat/audio/`;
}

function getChatEmojiBase() {
	return `${getExtBase()}assets/chat/emoji/`;
}

function getZoomDivisor() {
	return Number(game.documentZoom) || 1;
}

function randInt(min, max) {
	return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pickOne(arr) {
	return arr[Math.floor(Math.random() * arr.length)];
}

function isLowPerf() {
	return lib.config?.[`extension_${EXT_NAME}_lowPerfMode`] === true;
}

function playEmojiSfx(fileName, gain = 0.72) {
	try {
		const v = Math.max(0, Math.min(1, getEffectiveVolume('sfx') * gain));
		if (v <= 0.001) return;
		const a = new Audio(`${getEmojiAudioBase()}${fileName}`);
		a.volume = v;
		a.play().catch(() => {});
	} catch {
		// 忽略音效异常
	}
}

function playQuickVoiceAudio(idx) {
	try {
		const v = Math.max(0, Math.min(1, getEffectiveVolume('voice') * 0.92));
		if (v <= 0.001) return;
		const sex = game.me?.sex === 'female' ? 'female' : 'male';
		const a = new Audio(`${getChatAudioBase()}${idx}_${sex}.mp3`);
		a.volume = v;
		a.play().catch(() => {});
	} catch {
		// 忽略语音异常
	}
}

function ensureAnimStyle() {
	if (document.getElementById('shousha-social-anim-style')) return;
	const style = document.createElement('style');
	style.id = 'shousha-social-anim-style';
	style.textContent = `
.shousha-social-radial {
	position: fixed;
	z-index: 9992;
	display: flex;
	align-items: center;
	gap: 5px;
	padding: 6px 9px;
	border-radius: 12px;
	border: 1.5px solid rgba(226, 184, 96, 0.85);
	background-color: rgba(34, 22, 14, 0.94);
	background-size: 100% 100%;
	box-shadow: 0 10px 26px rgba(0, 0, 0, 0.78);
	transform: translate(-50%, -50%);
}
.shousha-social-radial button {
	position: relative;
	width: 38px;
	height: 38px;
	border-radius: 7px;
	border: 1px solid rgba(226, 184, 96, 0.45);
	background-color: rgba(24, 15, 9, 0.85);
	background-size: 100% 100%;
	padding: 3px;
	cursor: pointer;
	display: flex;
	align-items: center;
	justify-content: center;
	transition: transform 0.12s ease, filter 0.12s ease;
}
.shousha-social-radial button:hover {
	transform: scale(1.14);
	filter: brightness(1.16);
}
.shousha-social-radial button img.ss-rad-icon {
	width: 100%;
	height: 100%;
	object-fit: contain;
	pointer-events: none;
}
.shousha-social-radial button img.ss-rad-lvl {
	position: absolute;
	top: -3px;
	right: -3px;
	width: 14px;
	height: 14px;
	object-fit: contain;
	pointer-events: none;
}
.shousha-prop-sprite {
	position: fixed;
	z-index: 9996;
	pointer-events: none;
	user-select: none;
	transform-origin: center center;
	will-change: transform, opacity;
}
`;
	document.head.appendChild(style);
}

function getElementCenterBody(el) {
	if (!el || typeof el.getBoundingClientRect !== 'function') {
		const zoom = getZoomDivisor();
		return {
			x: window.innerWidth / zoom / 2,
			y: window.innerHeight / zoom * 0.72,
		};
	}
	const zoom = getZoomDivisor();
	const r = el.getBoundingClientRect();
	return {
		x: (r.left + r.width / 2) / zoom,
		y: (r.top + r.height / 2) / zoom,
	};
}

function bodyToSpineY(bodyY) {
	const zoom = getZoomDivisor();
	return window.innerHeight / zoom - bodyY;
}

function ensureSpineLoaded(names) {
	const anim = window.dcdAnim;
	if (!anim || typeof anim.loadSpine !== 'function' || !anim.gl) {
		return Promise.resolve(false);
	}
	const tasks = names.map(name => {
		const cached = spineLoadCache.get(name);
		if (cached === 'ready') return Promise.resolve(true);
		if (cached === 'failed') return Promise.resolve(false);
		if (cached && typeof cached.then === 'function') return cached;

		const p = new Promise(resolve => {
			try {
				anim.loadSpine(
					name,
					'skel',
					() => {
						try {
							anim.prepSpine?.(name);
						} catch {
							// 忽略预热异常
						}
						spineLoadCache.set(name, 'ready');
						resolve(true);
					},
					() => {
						spineLoadCache.set(name, 'failed');
						resolve(false);
					},
				);
			} catch {
				spineLoadCache.set(name, 'failed');
				resolve(false);
			}
		});
		spineLoadCache.set(name, p);
		return p;
	});
	return Promise.all(tasks).then(list => list.every(Boolean));
}

function spawnFlyingImage({ src, start, end, width = 56, duration = 420, spinDeg = 0, startScale = 0.9, endScale = 1.0, opacity = 1, onArrive }) {
	const img = document.createElement('img');
	img.className = 'shousha-prop-sprite';
	img.src = src;
	img.style.width = `${width}px`;
	img.style.height = 'auto';
	img.style.left = '0px';
	img.style.top = '0px';
	img.style.opacity = String(opacity);
	img.style.transform = `translate(${start.x - width / 2}px, ${start.y - width / 2}px) scale(${startScale}) rotate(0deg)`;
	img.style.transition = `transform ${duration}ms cubic-bezier(0.22, 0.78, 0.34, 1), opacity 220ms ease`;
	document.body.appendChild(img);

	requestAnimationFrame(() => {
		requestAnimationFrame(() => {
			img.style.transform = `translate(${end.x - width / 2}px, ${end.y - width / 2}px) scale(${endScale}) rotate(${spinDeg}deg)`;
		});
	});

	setTimeout(() => {
		if (typeof onArrive === 'function') {
			try {
				onArrive(img);
			} catch {
				// 忽略回调异常
			}
		}
		img.remove();
	}, duration + 30);
}

function playFrameBurst({ frames, center, width = 98, fps = 24, holdMs = 380, slideDown = 0 }) {
	const imgBase = getEmojiImgBase();
	const frameDelay = Math.max(30, Math.round(1000 / fps));
	const img = document.createElement('img');
	img.className = 'shousha-prop-sprite';
	img.src = `${imgBase}${frames[0]}`;
	img.style.width = `${width}px`;
	img.style.height = 'auto';
	img.style.left = `${center.x - width / 2}px`;
	img.style.top = `${center.y - width / 2}px`;
	img.style.opacity = '1';
	document.body.appendChild(img);

	frames.forEach((f, idx) => {
		if (idx === 0) return;
		setTimeout(() => {
			img.src = `${imgBase}${f}`;
		}, frameDelay * idx);
	});

	const endFramesAt = frameDelay * frames.length;
	setTimeout(() => {
		img.style.transition = 'opacity 320ms ease, transform 320ms ease';
		img.style.opacity = '0';
		img.style.transform = slideDown ? `translateY(${slideDown}px)` : 'scale(1.06)';
		setTimeout(() => img.remove(), 350);
	}, endFramesAt + holdMs);
}

function playEggAnim(start, end) {
	const imgBase = getEmojiImgBase();
	playEmojiSfx(pickOne(['Flying01.mp3', 'Flying02.mp3']), 0.65);
	spawnFlyingImage({
		src: `${imgBase}egg_fly.png`,
		start,
		end,
		width: 52,
		duration: 460,
		spinDeg: 1080,
		onArrive: () => {
			playEmojiSfx(pickOne(['Egg01.mp3', 'Egg02.mp3']), 0.78);
			playFrameBurst({
				frames: ['egg0.png', 'egg1.png', 'egg2.png'],
				center: end,
				width: 104,
				fps: 20,
				holdMs: 520,
				slideDown: 12,
			});
		},
	});
}

function playFlowerAnim(start, end) {
	const imgBase = getEmojiImgBase();
	playEmojiSfx(pickOne(['Flying01.mp3', 'Flying02.mp3']), 0.65);
	spawnFlyingImage({
		src: `${imgBase}flower_fly_small.png`,
		start,
		end,
		width: 58,
		duration: 460,
		startScale: 1,
		endScale: 0.72,
		spinDeg: 320,
		onArrive: () => {
			playEmojiSfx(pickOne(['Flowers01.mp3', 'Flowers02.mp3']), 0.78);
			playFrameBurst({
				frames: ['flower0.png', 'flower1.png', 'flower2.png'],
				center: end,
				width: 82,
				fps: 18,
				holdMs: 420,
			});
		},
	});
}

function playShoeFallback(start, end) {
	const imgBase = getEmojiImgBase();
	for (let i = 0; i < 6; i++) {
		setTimeout(() => {
			const dest = { x: end.x + randInt(-28, 28), y: end.y + randInt(-36, 36) };
			spawnFlyingImage({
				src: `${imgBase}egg.png`,
				start,
				end: dest,
				width: 44,
				duration: 280,
				spinDeg: 540,
				onArrive: () => {
					playEmojiSfx(pickOne(['Egg01.mp3', 'Egg02.mp3']), 0.55);
					playFrameBurst({ frames: ['egg0.png', 'egg1.png', 'egg2.png'], center: dest, width: 78, fps: 22, holdMs: 260, slideDown: 8 });
				},
			});
		}, 110 * i);
	}
	setTimeout(() => {
		for (let j = 0; j < 3; j++) {
			setTimeout(() => {
				spawnFlyingImage({
					src: `${imgBase}${j === 0 ? 'emoji_tuoxie.png' : 'emoji_tuoxie2.png'}`,
					start,
					end,
					width: j === 0 ? 78 : 56,
					duration: 380,
					startScale: 0.25,
					endScale: j === 0 ? 1 : 0.72,
					spinDeg: 360,
					opacity: j === 2 ? 0.45 : 1,
					onArrive: () => {
						if (j === 0) {
							playEmojiSfx('Tuoxie1.mp3', 0.8);
							playFrameBurst({ frames: ['emoji_tuoxie.png'], center: end, width: 84, fps: 12, holdMs: 460 });
							setTimeout(() => playEmojiSfx('Tuoxie2.mp3', 0.72), 380);
						}
					},
				});
			}, 75 * j);
		}
	}, 620);
}

function playShoeAnim(start, end, targetPlayer) {
	const prop = PROP_MAP.shoe;
	if (isLowPerf() || !window.dcdAnim?.gl) {
		playShoeFallback(start, end);
		return;
	}
	ensureSpineLoaded(prop.spine).then(ok => {
		if (!ok || !window.dcdAnim) {
			playShoeFallback(start, end);
			return;
		}
		const imgBase = getEmojiImgBase();
		const anim = window.dcdAnim;
		const srcY = bodyToSpineY(start.y);
		for (let i = 0; i < 8; i++) {
			setTimeout(() => {
				const rx = end.x + randInt(-28, 28);
				const ry = end.y + randInt(-40, 40);
				let sp = null;
				try {
					sp = anim.playSpine({
						name: prop.spine[0],
						action: 'play3',
						angle: 120,
						scale: 0.56,
						x: start.x,
						y: srcY,
						loop: true,
					});
					sp?.moveTo?.(rx, bodyToSpineY(ry), 280);
				} catch {
					// 忽略单个骨骼异常
				}
				setTimeout(() => {
					playEmojiSfx(pickOne(['Egg01.mp3', 'Egg02.mp3']), 0.58);
					if (sp?.skeleton?.state) {
						sp.angle = 0;
						sp.loop = false;
						sp.skeleton.state.setAnimation(0, 'play2', false);
					}
					if (i === 7) {
						for (let j = 0; j < 3; j++) {
							setTimeout(() => {
								spawnFlyingImage({
									src: `${imgBase}${j === 0 ? 'emoji_tuoxie.png' : 'emoji_tuoxie2.png'}`,
									start,
									end,
									width: j === 0 ? 82 : 58,
									duration: 360,
									startScale: 0.25,
									endScale: j === 0 ? 0.96 : 0.68,
									spinDeg: 360,
									opacity: j === 2 ? 0.42 : 1,
									onArrive: () => {
										if (j === 0) {
											playEmojiSfx('Tuoxie1.mp3', 0.85);
											setTimeout(() => {
												playEmojiSfx('Tuoxie2.mp3', 0.8);
												try {
													anim.playSpine({
														name: prop.spine[1],
														scale: 0.72,
														referNode: targetPlayer || undefined,
														x: targetPlayer ? undefined : end.x,
														y: targetPlayer ? undefined : bodyToSpineY(end.y),
													});
												} catch {
													// 忽略收尾骨骼异常
												}
											}, 220);
										}
									},
								});
							}, 85 * j);
						}
					}
				}, 240);
			}, 115 * i);
		}
	});
}

function playWineFallback(start, end) {
	const imgBase = getEmojiImgBase();
	playEmojiSfx('renghuahuanhu.mp3', 0.7);
	for (let i = 0; i < 6; i++) {
		setTimeout(() => {
			const dest = { x: end.x + randInt(-26, 26), y: end.y + randInt(-26, 36) };
			spawnFlyingImage({
				src: `${imgBase}flower_fly.png`,
				start,
				end: dest,
				width: 52,
				duration: 400,
				spinDeg: 260,
				onArrive: () => {
					playFrameBurst({ frames: ['flower0.png', 'flower1.png', 'flower2.png'], center: dest, width: 72, fps: 18, holdMs: 280 });
				},
			});
		}, 145 * i);
	}
	setTimeout(() => {
		spawnFlyingImage({
			src: `${imgBase}jiuhu.png`,
			start,
			end: { x: end.x, y: end.y - 16 },
			width: 58,
			duration: 420,
			startScale: 0.25,
			endScale: 1.05,
			onArrive: () => {
				playEmojiSfx('ganbeiqingzhu.mp3', 0.82);
				playFrameBurst({ frames: ['jiuhu.png'], center: end, width: 68, fps: 12, holdMs: 420 });
			},
		});
	}, 780);
}

function playWineAnim(start, end, targetPlayer) {
	const prop = PROP_MAP.wine;
	if (isLowPerf() || !window.dcdAnim?.gl) {
		playWineFallback(start, end);
		return;
	}
	ensureSpineLoaded(prop.spine).then(ok => {
		if (!ok || !window.dcdAnim) {
			playWineFallback(start, end);
			return;
		}
		const imgBase = getEmojiImgBase();
		const anim = window.dcdAnim;
		playEmojiSfx('renghuahuanhu.mp3', 0.72);
		for (let i = 0; i < 10; i++) {
			setTimeout(() => {
				const dest = { x: end.x + randInt(-28, 22), y: end.y + randInt(-26, 38) };
				spawnFlyingImage({
					src: `${imgBase}flower_fly.png`,
					start,
					end: dest,
					width: 54,
					duration: 440,
					spinDeg: 280,
					onArrive: () => {
						try {
							anim.playSpine({
								name: prop.spine[0],
								scale: 0.45,
								x: dest.x,
								y: bodyToSpineY(dest.y),
							});
						} catch {
							// 忽略玫瑰骨骼异常
						}
						if (i === 9) {
							spawnFlyingImage({
								src: `${imgBase}jiuhu.png`,
								start,
								end: { x: end.x, y: end.y - 18 },
								width: 56,
								duration: 380,
								startScale: 0.2,
								endScale: 1,
								onArrive: () => {
									try {
										const sp = anim.playSpine({
											name: prop.spine[1],
											scale: 0.62,
											referNode: targetPlayer || undefined,
											x: targetPlayer ? undefined : end.x,
											y: targetPlayer ? undefined : bodyToSpineY(end.y),
											loop: true,
										});
										setTimeout(() => {
											playEmojiSfx('ganbeiqingzhu.mp3', 0.85);
											if (sp?.skeleton?.state) {
												sp.loop = false;
												sp.skeleton.state.setAnimation(0, 'play2', false);
											}
										}, 360);
									} catch {
										playEmojiSfx('ganbeiqingzhu.mp3', 0.85);
									}
								},
							});
						}
					},
				});
			}, 175 * i);
		}
	});
}

function playSingleSpineProp(type, start, end) {
	const prop = PROP_MAP[type];
	const imgBase = getEmojiImgBase();
	const runFallback = () => {
		spawnFlyingImage({
			src: `${imgBase}${prop.flyImg}`,
			start,
			end,
			width: 58,
			duration: 460,
			spinDeg: type === 'lipao' ? 180 : 0,
			onArrive: () => {
				playEmojiSfx(prop.hitSfx[0], 0.78);
				playFrameBurst({ frames: prop.frames, center: end, width: 88, fps: 16, holdMs: 420 });
			},
		});
	};
	if (isLowPerf() || !window.dcdAnim?.gl || !prop.spine?.length) {
		runFallback();
		return;
	}
	ensureSpineLoaded(prop.spine).then(ok => {
		if (!ok || !window.dcdAnim) {
			runFallback();
			return;
		}
		try {
			const sp = window.dcdAnim.playSpine({
				name: prop.spine[0],
				action: type === 'caideng' ? 'play1' : 'play',
				scale: type === 'caideng' ? 0.56 : 0.62,
				x: start.x,
				y: bodyToSpineY(start.y),
				loop: true,
			});
			sp?.moveTo?.(end.x, bodyToSpineY(end.y), 460);
			setTimeout(() => {
				playEmojiSfx(prop.hitSfx[0], 0.8);
				if (sp?.skeleton?.state) {
					sp.loop = false;
					const burstAction = type === 'caideng' ? 'play2' : `play${randInt(1, 5)}`;
					sp.skeleton.state.setAnimation(0, burstAction, false);
				}
			}, 440);
		} catch {
			runFallback();
		}
	});
}

function playAuthenticProp(sourcePlayer, targetPlayer, rawType) {
	const type = PROP_MAP[rawType] ? rawType : 'flower';
	if (!targetPlayer) return;
	ensureAnimStyle();

	const srcEl = sourcePlayer && sourcePlayer !== game.me ? sourcePlayer : (game.me || ui.handcards1Container);
	const start = getElementCenterBody(srcEl);
	const end = getElementCenterBody(targetPlayer);

	if (type === 'egg') {
		playEggAnim(start, end);
	} else if (type === 'flower') {
		playFlowerAnim(start, end);
	} else if (type === 'shoe') {
		playShoeAnim(start, end, targetPlayer);
	} else if (type === 'wine') {
		playWineAnim(start, end, targetPlayer);
	} else {
		playSingleSpineProp(type, start, end);
	}
}

export function throwShoushaReaction(targetPlayer, type) {
	const prop = PROP_MAP[type] || PROP_MAP.egg;
	if (!targetPlayer) return;

	if (game.online && game.me && typeof game.me.throwEmotion === 'function') {
		try {
			game.me.throwEmotion(targetPlayer, prop.type);
			return;
		} catch {
			// 回退本地播放
		}
	}
	playAuthenticProp(game.me, targetPlayer, prop.type);
}

function hookNativeThrowEmotion() {
	if (throwHooked || !lib.element?.player || typeof lib.element.player.$throwEmotion !== 'function') return;
	throwHooked = true;
	origThrowEmotion = lib.element.player.$throwEmotion;
	lib.element.player.$throwEmotion = function (target, name, rotate) {
		if (PROP_MAP[name]) {
			playAuthenticProp(this, target, name);
			return;
		}
		return origThrowEmotion.call(this, target, name, rotate);
	};
}

function sendQuickVoice(idx) {
	const text = SHOUSHA_QUICK_VOICES[idx];
	if (!text) return;
	playQuickVoiceAudio(idx);
	try {
		if (game.online && typeof game.send === 'function') {
			game.send('chat', game.onlineID, text);
		} else if (game.me && typeof game.me.chat === 'function') {
			game.me.chat(text);
		}
	} catch {
		// 忽略气泡发送异常
	}
}

function sendSticker(idx) {
	const url = `${getChatEmojiBase()}${idx}.png`;
	const html = `<img src="${url}" width="52" height="52" alt="表情">`;
	try {
		if (game.online && typeof game.send === 'function') {
			game.send('chat', game.onlineID, html);
		} else if (game.me && typeof game.me.chat === 'function') {
			game.me.chat(html);
		}
	} catch {
		// 忽略表情发送异常
	}
}

function hideRadial() {
	if (radialTimer) {
		clearTimeout(radialTimer);
		radialTimer = null;
	}
	if (radialEl) {
		radialEl.remove();
		radialEl = null;
	}
}

function showRadialOnPlayer(playerNode, clientX, clientY) {
	hideRadial();
	ensureAnimStyle();
	const zoom = getZoomDivisor();
	const imgBase = getEmojiImgBase();

	const el = document.createElement('div');
	el.id = RADIAL_ID;
	el.className = 'shousha-social-radial';
	el.style.backgroundImage = `url("${imgBase}emojibox.png")`;
	el.style.left = `${Math.max(128, Math.min(window.innerWidth / zoom - 128, clientX / zoom))}px`;
	el.style.top = `${Math.max(36, Math.min(window.innerHeight / zoom - 36, clientY / zoom))}px`;

	for (const prop of SHOUSHA_PROPS) {
		const btn = document.createElement('button');
		btn.type = 'button';
		btn.title = prop.label;
		btn.style.backgroundImage = `url("${imgBase}emoji_bg.png")`;

		const icon = document.createElement('img');
		icon.className = 'ss-rad-icon';
		icon.src = `${imgBase}${prop.icon}`;
		icon.alt = prop.label;
		btn.appendChild(icon);

		if (prop.level) {
			const lvl = document.createElement('img');
			lvl.className = 'ss-rad-lvl';
			lvl.src = `${imgBase}${prop.level}`;
			lvl.alt = '';
			btn.appendChild(lvl);
		}

		btn.addEventListener('click', ev => {
			ev.stopPropagation();
			throwShoushaReaction(playerNode, prop.type);
			hideRadial();
		});
		el.appendChild(btn);
	}

	document.body.appendChild(el);
	radialEl = el;
	radialTimer = setTimeout(hideRadial, 4200);
}

function getSocialShadow() {
	if (socialHost?.shadowRoot) return socialHost.shadowRoot;
	socialHost = document.createElement('div');
	socialHost.id = HOST_ID;
	socialHost.style.cssText = 'position:fixed;inset:0;z-index:9994;pointer-events:none;';
	const shadow = socialHost.attachShadow({ mode: 'open' });
	const style = document.createElement('style');
	style.textContent = SOCIAL_CSS;
	shadow.appendChild(style);
	document.documentElement.appendChild(socialHost);
	return shadow;
}

export function closeSocialPanel() {
	const existing = socialHost?.shadowRoot?.getElementById('ss-social-mask');
	if (existing) existing.remove();
}

export function openSocialPanel(preselectedTarget = null, defaultTab = 'voice') {
	hideRadial();
	const shadow = getSocialShadow();
	const old = shadow.getElementById('ss-social-mask');
	if (old) {
		old.remove();
		return;
	}

	const imgBase = getEmojiImgBase();
	const mask = document.createElement('div');
	mask.id = 'ss-social-mask';
	mask.className = 'ss-mask';
	mask.addEventListener('click', ev => {
		if (ev.target === mask) mask.remove();
	});

	const panel = document.createElement('div');
	panel.className = 'ss-panel';

	const head = document.createElement('div');
	head.className = 'ss-head';
	const title = document.createElement('span');
	title.className = 'ss-title';
	title.textContent = '手杀互动 · 快捷语音 / 道具 / 表情';
	const closeBtn = document.createElement('button');
	closeBtn.type = 'button';
	closeBtn.className = 'ss-close';
	closeBtn.textContent = '关闭';
	closeBtn.onclick = () => mask.remove();
	head.append(title, closeBtn);

	const tabs = document.createElement('div');
	tabs.className = 'ss-tabs';
	const tVoice = document.createElement('button');
	tVoice.type = 'button';
	tVoice.className = 'ss-tab';
	tVoice.textContent = '快捷语音';
	const tReact = document.createElement('button');
	tReact.type = 'button';
	tReact.className = 'ss-tab';
	tReact.textContent = '互动道具';
	const tSticker = document.createElement('button');
	tSticker.type = 'button';
	tSticker.className = 'ss-tab';
	tSticker.textContent = '表情包';
	tabs.append(tVoice, tReact, tSticker);

	const body = document.createElement('div');
	body.className = 'ss-body';

	const renderVoiceTab = () => {
		tVoice.classList.add('is-active');
		tReact.classList.remove('is-active');
		tSticker.classList.remove('is-active');
		body.innerHTML = '';

		const list = document.createElement('div');
		list.className = 'ss-voice-list';
		SHOUSHA_QUICK_VOICES.forEach((line, idx) => {
			const b = document.createElement('button');
			b.type = 'button';
			b.className = 'ss-voice-btn';
			const num = document.createElement('span');
			num.className = 'ss-voice-idx';
			num.textContent = String(idx + 1);
			const txt = document.createElement('span');
			txt.textContent = line;
			b.append(num, txt);
			b.onclick = () => {
				sendQuickVoice(idx);
				mask.remove();
			};
			list.appendChild(b);
		});
		body.appendChild(list);
	};

	const renderReactTab = () => {
		tReact.classList.add('is-active');
		tVoice.classList.remove('is-active');
		tSticker.classList.remove('is-active');
		body.innerHTML = '';

		const others = (Array.isArray(game.players) ? game.players : []).filter(p => p && p !== game.me);
		if (others.length === 0) {
			const empty = document.createElement('div');
			empty.className = 'ss-empty';
			empty.textContent = '请先进入对局后再向其他角色投掷鲜花或鸡蛋。';
			body.appendChild(empty);
			return;
		}

		let selected = preselectedTarget && others.includes(preselectedTarget) ? preselectedTarget : others[0];
		const lbl = document.createElement('div');
		lbl.className = 'ss-label';
		lbl.textContent = '选择目标角色（也支持右键/Alt+点击角色头像直掷）';
		const tRow = document.createElement('div');
		tRow.className = 'ss-targets';
		const targetBtns = [];
		for (const p of others) {
			const tb = document.createElement('button');
			tb.type = 'button';
			tb.className = `ss-target-btn${p === selected ? ' is-active' : ''}`;
			const name = lib.translate?.[p.name] || p.name || '角色';
			tb.textContent = name;
			tb.onclick = () => {
				selected = p;
				targetBtns.forEach(x => x.classList.remove('is-active'));
				tb.classList.add('is-active');
			};
			targetBtns.push(tb);
			tRow.appendChild(tb);
		}

		const grid = document.createElement('div');
		grid.className = 'ss-react-grid';
		for (const prop of SHOUSHA_PROPS) {
			const rb = document.createElement('button');
			rb.type = 'button';
			rb.className = 'ss-react-btn';
			rb.style.backgroundImage = `url("${imgBase}emoji_bg.png")`;

			if (prop.descIcon) {
				const d = document.createElement('img');
				d.className = 'ss-react-desc';
				d.src = `${imgBase}${prop.descIcon}`;
				d.alt = '';
				rb.appendChild(d);
			}

			const icon = document.createElement('img');
			icon.className = 'ss-react-icon';
			icon.src = `${imgBase}${prop.icon}`;
			icon.alt = prop.label;

			const nm = document.createElement('span');
			nm.textContent = prop.label;

			rb.append(icon, nm);

			if (prop.level) {
				const lvl = document.createElement('img');
				lvl.className = 'ss-react-level';
				lvl.src = `${imgBase}${prop.level}`;
				lvl.alt = '';
				rb.appendChild(lvl);
			}

			rb.onclick = () => {
				mask.remove();
				throwShoushaReaction(selected, prop.type);
			};
			grid.appendChild(rb);
		}

		body.append(lbl, tRow, grid);
	};

	const renderStickerTab = () => {
		tSticker.classList.add('is-active');
		tVoice.classList.remove('is-active');
		tReact.classList.remove('is-active');
		body.innerHTML = '';

		const grid = document.createElement('div');
		grid.className = 'ss-sticker-grid';
		const emoBase = getChatEmojiBase();
		for (let i = 0; i < STICKER_COUNT; i++) {
			const sb = document.createElement('button');
			sb.type = 'button';
			sb.className = 'ss-sticker-btn';
			const img = document.createElement('img');
			img.src = `${emoBase}${i}.png`;
			img.alt = `表情${i + 1}`;
			img.loading = 'lazy';
			img.decoding = 'async';
			sb.appendChild(img);
			sb.onclick = () => {
				sendSticker(i);
				mask.remove();
			};
			grid.appendChild(sb);
		}
		body.appendChild(grid);
	};

	tVoice.onclick = renderVoiceTab;
	tReact.onclick = renderReactTab;
	tSticker.onclick = renderStickerTab;

	panel.append(head, tabs, body);
	mask.appendChild(panel);
	shadow.appendChild(mask);

	if (defaultTab === 'react' || preselectedTarget) renderReactTab();
	else if (defaultTab === 'sticker') renderStickerTab();
	else renderVoiceTab();
}

export function initShoushaSocial() {
	hookNativeThrowEmotion();
	if (initialized) return;
	initialized = true;
	ensureAnimStyle();

	// 兼容延迟初始化的 lib.element.player
	if (!throwHooked) {
		setTimeout(hookNativeThrowEmotion, 600);
	}

	// 右键场上其他角色头像弹出原版 6 道具互动菜单
	window.addEventListener('contextmenu', ev => {
		if (window.inSplash) return;
		const pNode = ev.target?.closest?.('#arena > .player');
		if (!pNode || pNode === game.me) return;
		ev.preventDefault();
		ev.stopPropagation();
		showRadialOnPlayer(pNode, ev.clientX, ev.clientY);
	});

	// Alt+点击其他角色头像同样弹出
	window.addEventListener('click', ev => {
		if (radialEl && !ev.target?.closest?.(`#${RADIAL_ID}`)) {
			hideRadial();
		}
		if (window.inSplash || !ev.altKey) return;
		const pNode = ev.target?.closest?.('#arena > .player');
		if (!pNode || pNode === game.me) return;
		ev.preventDefault();
		ev.stopPropagation();
		showRadialOnPlayer(pNode, ev.clientX, ev.clientY);
	});
}
