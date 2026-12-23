// shoushaSocial.js — 手杀原版「快捷语音 & 鲜花/鸡蛋互动表情」模块（Shadow DOM 隔离）
// 特点：
//   1. 支持右键（或 Alt+点击）任意场上其他角色头像弹出 4 项轻量投掷菜单（鲜花/鸡蛋/美酒/拖鞋）
//   2. 独立暗金互动面板：一键发快捷语音（联动 voice 音量通道 + 气泡聊天）或向指定角色投掷道具
//   3. 投掷飞行动画纯 CSS GPU 合成，600ms 自动移除 DOM，低配省电模式自动简化
import { lib, game, ui } from 'noname';
import { getEffectiveVolume } from './shoushaAudio.js';

const EXT_NAME = '手杀原版UI';
const HOST_ID = 'shousha-social-host';
const RADIAL_ID = 'shousha-social-radial';

const REACTION_ITEMS = [
	{ type: 'flower', emoji: '🌹', label: '鲜花', burst: '+1 鲜花', color: '#ff8da6', sfx: 'MidButton.mp3' },
	{ type: 'egg', emoji: '🥚', label: '鸡蛋', burst: '砸你一蛋!', color: '#ffe074', sfx: 'TinyButton.mp3' },
	{ type: 'wine', emoji: '🍶', label: '美酒', burst: '敬你一杯!', color: '#f5b864', sfx: 'Enter.mp3' },
	{ type: 'shoe', emoji: '👟', label: '拖鞋', burst: '吃我一鞋!', color: '#c8d6e5', sfx: 'PopUp.mp3' },
];

const DEFAULT_QUICK_VOICES = [
	'能不能快一点啊，兵贵神速啊！',
	'队友别打我，自己人！',
	'漂亮！配合默契！',
	'留桃救我！',
	'无懈可击交给你了！',
	'这波我来收割！',
	'稳住，我们能赢！',
	'哈哈，区区小计！',
	'快拆他的装备！',
	'别急，等我回合！',
	'风吹鸡蛋壳，牌去人安乐。',
	'承让了，阁下好牌技！',
];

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
	background: radial-gradient(circle at 50% 45%, rgba(16, 10, 6, 0.35), rgba(8, 5, 3, 0.62));
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 16px;
}
.ss-panel {
	width: min(440px, 92%);
	max-height: 78%;
	display: flex;
	flex-direction: column;
	overflow: hidden;
	border-radius: 12px;
	border: 1.5px solid rgba(226, 184, 96, 0.78);
	background: linear-gradient(180deg, rgba(44, 30, 19, 0.97), rgba(20, 13, 9, 0.985));
	color: #f3e4c3;
	box-shadow: 0 18px 46px rgba(0, 0, 0, 0.76);
}
.ss-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 10px 14px;
	border-bottom: 1px solid rgba(224, 184, 102, 0.28);
}
.ss-title {
	font-size: 14.5px;
	font-weight: 800;
	color: #f8de96;
}
.ss-close {
	border: 1px solid rgba(224, 184, 102, 0.35);
	background: transparent;
	color: #f3e4c3;
	border-radius: 6px;
	padding: 2px 9px;
	font-size: 11.5px;
	cursor: pointer;
}
.ss-tabs {
	display: grid;
	grid-template-columns: 1fr 1fr;
	gap: 6px;
	margin: 10px 14px 8px;
	padding: 3px;
	border-radius: 8px;
	background: rgba(12, 8, 5, 0.56);
	border: 1px solid rgba(224, 184, 102, 0.22);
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
	grid-template-columns: repeat(4, 1fr);
	gap: 8px;
	margin-top: 4px;
}
.ss-react-btn {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: 3px;
	padding: 10px 6px;
	border-radius: 9px;
	border: 1px solid rgba(224, 184, 102, 0.4);
	background: rgba(255, 214, 130, 0.08);
	color: #f7e1aa;
	font-size: 12px;
	font-weight: 700;
	cursor: pointer;
	transition: transform 0.14s ease, background 0.14s ease;
}
.ss-react-btn:hover {
	background: rgba(255, 214, 130, 0.24);
	transform: translateY(-2px);
}
.ss-react-emoji {
	font-size: 26px;
	line-height: 1.1;
}
.ss-empty {
	font-size: 12px;
	color: rgba(243, 228, 195, 0.65);
	text-align: center;
	padding: 14px 0;
}
`;

let socialHost = null;
let radialEl = null;
let radialTimer = null;
let initialized = false;

function getExtBase() {
	return window.decadeUIPath || `${lib.assetURL}extension/${EXT_NAME}/`;
}

function playSocialSfx(fileName) {
	try {
		const v = Math.max(0, Math.min(1, getEffectiveVolume('sfx') * 0.65));
		if (v <= 0.001) return;
		const a = new Audio(`${getExtBase()}assets/lobby/audio/${fileName}`);
		a.volume = v;
		a.play().catch(() => {});
	} catch {
		// 忽略音效异常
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
	gap: 5px;
	padding: 5px 7px;
	border-radius: 999px;
	border: 1.5px solid rgba(226, 184, 96, 0.85);
	background: linear-gradient(180deg, rgba(44, 30, 19, 0.96), rgba(20, 13, 9, 0.98));
	box-shadow: 0 8px 24px rgba(0, 0, 0, 0.72);
	transform: translate(-50%, -50%);
}
.shousha-social-radial button {
	width: 30px;
	height: 30px;
	border-radius: 50%;
	border: 1px solid rgba(226, 184, 96, 0.38);
	background: rgba(255, 214, 130, 0.1);
	font-size: 16px;
	line-height: 1;
	padding: 0;
	cursor: pointer;
	display: flex;
	align-items: center;
	justify-content: center;
}
.shousha-social-radial button:hover {
	background: rgba(255, 214, 130, 0.3);
	transform: scale(1.12);
}
.shousha-throw-fx {
	position: fixed;
	z-index: 9996;
	font-size: 28px;
	pointer-events: none;
	transform: translate(-50%, -50%);
	transition: transform 0.56s cubic-bezier(0.22, 0.72, 0.32, 1), opacity 0.2s ease;
}
.shousha-burst-fx {
	position: fixed;
	z-index: 9996;
	padding: 3px 9px;
	border-radius: 999px;
	font-family: "Microsoft YaHei", sans-serif;
	font-size: 12px;
	font-weight: 800;
	background: rgba(24, 15, 9, 0.92);
	border: 1px solid rgba(246, 210, 126, 0.75);
	transform: translate(-50%, -50%);
	pointer-events: none;
	animation: shousha-burst-up 0.95s ease-out forwards;
}
@keyframes shousha-burst-up {
	0% { opacity: 0; transform: translate(-50%, -30%) scale(0.75); }
	20% { opacity: 1; transform: translate(-50%, -55%) scale(1.06); }
	100% { opacity: 0; transform: translate(-50%, -125%) scale(0.95); }
}
`;
	document.head.appendChild(style);
}

function getZoomDivisor() {
	return Number(game.documentZoom) || 1;
}

function getCenterInBodyCoords(el) {
	const zoom = getZoomDivisor();
	const r = el.getBoundingClientRect();
	return {
		x: (r.left + r.width / 2) / zoom,
		y: (r.top + r.height / 2) / zoom,
	};
}

export function throwShoushaReaction(targetPlayer, type) {
	const meta = REACTION_ITEMS.find(i => i.type === type) || REACTION_ITEMS[0];
	if (!targetPlayer) return;

	if (game.online && game.me && typeof game.me.throwEmotion === 'function') {
		try {
			game.me.throwEmotion(targetPlayer, meta.type);
		} catch {
			// 忽略联机互动异常
		}
	}

	ensureAnimStyle();
	playSocialSfx(meta.sfx);

	const targetNode = targetPlayer.node?.avatar || targetPlayer;
	if (!targetNode?.getBoundingClientRect) return;
	const end = getCenterInBodyCoords(targetNode);
	const lowPerf = document.body.classList.contains('shousha-low-perf');

	const showBurst = () => {
		const b = document.createElement('div');
		b.className = 'shousha-burst-fx';
		b.style.left = `${end.x}px`;
		b.style.top = `${end.y - 12}px`;
		b.style.color = meta.color;
		b.textContent = `${meta.emoji} ${meta.burst}`;
		document.body.appendChild(b);
		setTimeout(() => b.remove(), 980);
	};

	if (lowPerf || !game.me?.getBoundingClientRect) {
		showBurst();
		return;
	}

	const start = getCenterInBodyCoords(game.me);
	const proj = document.createElement('div');
	proj.className = 'shousha-throw-fx';
	proj.textContent = meta.emoji;
	proj.style.left = `${start.x}px`;
	proj.style.top = `${start.y}px`;
	document.body.appendChild(proj);

	const dx = end.x - start.x;
	const dy = end.y - start.y;
	requestAnimationFrame(() => {
		proj.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(${meta.type === 'shoe' ? 360 : 180}deg) scale(1.22)`;
	});
	setTimeout(() => {
		proj.remove();
		showBurst();
	}, 580);
}

function sendQuickVoice(text, idx) {
	const me = game.me;
	try {
		if (typeof game.playAudio === 'function' && Array.isArray(lib.quickVoice) && lib.quickVoice.includes(text)) {
			game.playAudio('voice', me?.sex === 'female' ? 'female' : 'male', lib.quickVoice.indexOf(text));
		} else if (typeof game.playAudio === 'function') {
			game.playAudio('voice', me?.sex === 'female' ? 'female' : 'male', idx % 6);
		}
	} catch {
		// 忽略语音播放异常
	}
	if (me && typeof me.chat === 'function') {
		try {
			if (game.online) game.send('chat', game.onlineID, text);
			else me.chat(text);
		} catch {
			// 忽略气泡异常
		}
	}
}

function closeRadialMenu() {
	if (radialTimer) {
		clearTimeout(radialTimer);
		radialTimer = null;
	}
	if (radialEl) {
		radialEl.remove();
		radialEl = null;
	}
}

function openRadialMenu(playerObj, clientX, clientY) {
	closeRadialMenu();
	ensureAnimStyle();
	const zoom = getZoomDivisor();
	const el = document.createElement('div');
	el.id = RADIAL_ID;
	el.className = 'shousha-social-radial';
	el.style.left = `${clientX / zoom}px`;
	el.style.top = `${clientY / zoom}px`;
	el.addEventListener('click', ev => ev.stopPropagation());
	for (const item of REACTION_ITEMS) {
		const b = document.createElement('button');
		b.type = 'button';
		b.title = `投掷${item.label}`;
		b.textContent = item.emoji;
		b.onclick = () => {
			closeRadialMenu();
			throwShoushaReaction(playerObj, item.type);
		};
		el.appendChild(b);
	}
	document.body.appendChild(el);
	radialEl = el;
	radialTimer = setTimeout(closeRadialMenu, 4000);
}

export function closeSocialPanel() {
	if (socialHost) {
		socialHost.remove();
		socialHost = null;
	}
}

export function openSocialPanel(preselectedTarget = null) {
	closeRadialMenu();
	closeSocialPanel();

	const host = document.createElement('div');
	host.id = HOST_ID;
	host.style.cssText = 'position:fixed;inset:0;z-index:9994;pointer-events:none;';
	const shadow = host.attachShadow({ mode: 'open' });

	const style = document.createElement('style');
	style.textContent = SOCIAL_CSS;
	shadow.appendChild(style);

	const mask = document.createElement('div');
	mask.className = 'ss-mask';
	mask.addEventListener('click', ev => {
		if (ev.target === mask) closeSocialPanel();
	});

	const panel = document.createElement('div');
	panel.className = 'ss-panel';

	const head = document.createElement('div');
	head.className = 'ss-head';
	const title = document.createElement('div');
	title.className = 'ss-title';
	title.textContent = '手杀快捷语音 & 互动表情';
	const closeBtn = document.createElement('button');
	closeBtn.type = 'button';
	closeBtn.className = 'ss-close';
	closeBtn.textContent = '关闭';
	closeBtn.onclick = closeSocialPanel;
	head.append(title, closeBtn);

	const tabs = document.createElement('div');
	tabs.className = 'ss-tabs';
	const tabVoice = document.createElement('button');
	tabVoice.type = 'button';
	tabVoice.className = 'ss-tab is-active';
	tabVoice.textContent = '快捷语音';
	const tabReact = document.createElement('button');
	tabReact.type = 'button';
	tabReact.className = 'ss-tab';
	tabReact.textContent = '鲜花鸡蛋互动';
	tabs.append(tabVoice, tabReact);

	const body = document.createElement('div');
	body.className = 'ss-body';

	const others = (Array.isArray(game.players) ? game.players : []).filter(p => p && p !== game.me);
	let selectedTarget = preselectedTarget && others.includes(preselectedTarget) ? preselectedTarget : (others[0] || null);

	const renderVoiceTab = () => {
		tabVoice.classList.add('is-active');
		tabReact.classList.remove('is-active');
		body.innerHTML = '';
		const list = Array.isArray(lib.quickVoice) && lib.quickVoice.length > 0 ? lib.quickVoice : DEFAULT_QUICK_VOICES;
		const wrap = document.createElement('div');
		wrap.className = 'ss-voice-list';
		list.forEach((line, idx) => {
			const b = document.createElement('button');
			b.type = 'button';
			b.className = 'ss-voice-btn';
			b.textContent = String(line);
			b.onclick = () => {
				sendQuickVoice(String(line), idx);
				closeSocialPanel();
			};
			wrap.appendChild(b);
		});
		body.appendChild(wrap);
	};

	const renderReactTab = () => {
		tabReact.classList.add('is-active');
		tabVoice.classList.remove('is-active');
		body.innerHTML = '';
		if (others.length === 0) {
			const emp = document.createElement('div');
			emp.className = 'ss-empty';
			emp.textContent = '当前场上没有其他可互动的角色（提示：对局中右键角色头像也可快捷互动）。';
			body.appendChild(emp);
			return;
		}
		const lbl = document.createElement('div');
		lbl.className = 'ss-label';
		lbl.textContent = '选择目标角色（对局中右键头像也可直接投掷）';
		const tRow = document.createElement('div');
		tRow.className = 'ss-targets';
		const refs = [];
		for (const p of others) {
			const tb = document.createElement('button');
			tb.type = 'button';
			tb.className = `ss-target-btn${p === selectedTarget ? ' is-active' : ''}`;
			const cname = lib.translate?.[p.name] || p.name || '角色';
			tb.textContent = `${cname}`;
			tb.onclick = () => {
				selectedTarget = p;
				for (const r of refs) r.el.classList.toggle('is-active', r.p === selectedTarget);
			};
			refs.push({ p, el: tb });
			tRow.appendChild(tb);
		}
		const grid = document.createElement('div');
		grid.className = 'ss-react-grid';
		for (const item of REACTION_ITEMS) {
			const rb = document.createElement('button');
			rb.type = 'button';
			rb.className = 'ss-react-btn';
			rb.innerHTML = `<span class="ss-react-emoji">${item.emoji}</span><span>${item.label}</span>`;
			rb.onclick = () => {
				if (selectedTarget) {
					closeSocialPanel();
					throwShoushaReaction(selectedTarget, item.type);
				}
			};
			grid.appendChild(rb);
		}
		body.append(lbl, tRow, grid);
	};

	tabVoice.onclick = renderVoiceTab;
	tabReact.onclick = renderReactTab;

	panel.append(head, tabs, body);
	mask.appendChild(panel);
	shadow.appendChild(mask);
	document.body.appendChild(host);
	socialHost = host;

	if (preselectedTarget) renderReactTab();
	else renderVoiceTab();
}

export function initShoushaSocial() {
	if (initialized) return;
	initialized = true;

	const findPlayerFromEvent = ev => {
		const node = ev.target?.closest?.('.player');
		if (!node || !ui?.arena?.contains?.(node)) return null;
		const p = (Array.isArray(game.players) ? game.players : []).find(pl => pl === node || pl.node === node);
		if (!p || p === game.me) return null;
		return p;
	};

	const onContext = ev => {
		if (!game.me || !Array.isArray(game.players)) return;
		const target = findPlayerFromEvent(ev);
		if (!target) return;
		ev.preventDefault();
		openRadialMenu(target, ev.clientX, ev.clientY);
	};

	const onAltClick = ev => {
		if (!ev.altKey || !game.me) return;
		const target = findPlayerFromEvent(ev);
		if (!target) return;
		ev.preventDefault();
		ev.stopPropagation();
		openRadialMenu(target, ev.clientX, ev.clientY);
	};

	const onDocClick = () => closeRadialMenu();

	document.addEventListener('contextmenu', onContext);
	document.addEventListener('click', onAltClick, true);
	document.addEventListener('click', onDocClick);

	if (Array.isArray(lib.onover)) {
		lib.onover.push(() => {
			closeRadialMenu();
			closeSocialPanel();
		});
	}
}
