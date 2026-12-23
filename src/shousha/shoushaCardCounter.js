// shoushaCardCounter.js — 手杀原版风「局内记牌器」（Shadow DOM 隔离，零阻塞、纯事件驱动）
// 特点：
//   1. 不暂停对局，悬浮暗金小面板可一边打牌一边随时查看剩余牌分布
//   2. 公平统计：只排除弃牌堆、场上装备/判定区与己方手牌（不偷看对手暗牌）
//   3. 零 setInterval：打开期间通过 MutationObserver + rAF 按需刷新，关闭或结束自动断开
import { lib, game, ui, get } from 'noname';

const HOST_ID = 'shousha-counter-host';

const KEY_CARDS = [
	{ key: 'sha', label: '杀' },
	{ key: 'shan', label: '闪' },
	{ key: 'tao', label: '桃' },
	{ key: 'jiu', label: '酒' },
	{ key: 'wuxie', label: '无懈' },
	{ key: 'shunshou', label: '顺手' },
	{ key: 'guohe', label: '过拆' },
	{ key: 'lebu', label: '乐不思蜀' },
	{ key: 'bingliang', label: '兵粮寸断' },
	{ key: 'juedou', label: '决斗' },
	{ key: 'nanman', label: '南蛮' },
	{ key: 'wanjian', label: '万箭' },
	{ key: 'tiesuo', label: '铁索' },
	{ key: 'wugu', label: '五谷' },
	{ key: 'taoyuan', label: '桃园' },
];

const COUNTER_CSS = `
:host {
	all: initial;
	font-family: "Microsoft YaHei", "PingFang SC", sans-serif;
}
*, *::before, *::after {
	box-sizing: border-box;
}
.sc-panel {
	pointer-events: auto;
	width: 288px;
	max-height: 520px;
	overflow: hidden;
	display: flex;
	flex-direction: column;
	border-radius: 10px;
	border: 1.5px solid rgba(226, 184, 96, 0.78);
	background: linear-gradient(180deg, rgba(40, 27, 17, 0.94), rgba(18, 12, 8, 0.96));
	color: #f3e4c3;
	box-shadow: 0 12px 32px rgba(0, 0, 0, 0.68), inset 0 1px 0 rgba(255, 232, 173, 0.22);
	user-select: none;
}
.sc-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 6px;
	padding: 8px 10px;
	border-bottom: 1px solid rgba(224, 184, 102, 0.28);
	background: linear-gradient(180deg, rgba(72, 46, 24, 0.62), rgba(34, 22, 12, 0.35));
}
.sc-title-wrap {
	display: flex;
	align-items: center;
	gap: 6px;
}
.sc-title {
	font-size: 13px;
	font-weight: 800;
	color: #f8de96;
	letter-spacing: 0.5px;
}
.sc-badge {
	font-size: 10.5px;
	font-weight: 700;
	color: #fff3d2;
	background: rgba(182, 124, 34, 0.62);
	border: 1px solid rgba(248, 214, 132, 0.65);
	padding: 1px 6px;
	border-radius: 999px;
}
.sc-actions {
	display: flex;
	gap: 4px;
}
.sc-btn {
	border: 1px solid rgba(224, 184, 102, 0.42);
	background: rgba(255, 214, 130, 0.08);
	color: #f5dfaa;
	border-radius: 5px;
	padding: 2px 7px;
	font-size: 11px;
	cursor: pointer;
}
.sc-btn:hover {
	background: rgba(255, 214, 130, 0.22);
}
.sc-body {
	padding: 9px 10px 10px;
	overflow-y: auto;
	display: flex;
	flex-direction: column;
	gap: 8px;
}
.sc-cats {
	display: grid;
	grid-template-columns: repeat(3, 1fr);
	gap: 6px;
}
.sc-cat {
	padding: 5px 6px;
	border-radius: 7px;
	background: rgba(12, 8, 5, 0.56);
	border: 1px solid rgba(224, 184, 102, 0.24);
	text-align: center;
}
.sc-cat-val {
	font-size: 14px;
	font-weight: 800;
	color: #f8de96;
}
.sc-cat-lbl {
	font-size: 10px;
	color: rgba(243, 228, 195, 0.72);
	margin-top: 1px;
}
.sc-sha-strip {
	display: grid;
	grid-template-columns: repeat(5, 1fr);
	gap: 4px;
}
.sc-mini {
	padding: 3px 2px;
	border-radius: 5px;
	background: rgba(255, 214, 130, 0.06);
	border: 1px solid rgba(224, 184, 102, 0.2);
	text-align: center;
	font-size: 10px;
}
.sc-mini b {
	display: block;
	font-size: 11.5px;
	color: #ffe298;
}
.sc-mini.is-red b { color: #ff8c78; }
.sc-mini.is-black b { color: #d6dbe2; }
.sc-mini.is-zero { opacity: 0.36; }
.sc-grid {
	display: grid;
	grid-template-columns: repeat(3, 1fr);
	gap: 5px;
}
.sc-cell {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 4px 7px;
	border-radius: 6px;
	background: rgba(255, 255, 255, 0.045);
	border: 1px solid rgba(224, 184, 102, 0.22);
	font-size: 11px;
}
.sc-cell.is-zero {
	opacity: 0.36;
}
.sc-cell-name {
	color: #efe0bd;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}
.sc-cell-num {
	font-weight: 800;
	color: #f8d883;
	margin-left: 4px;
	white-space: nowrap;
}
.sc-cell-total {
	font-weight: 400;
	font-size: 9.5px;
	color: rgba(243, 228, 195, 0.56);
}
.sc-foot {
	display: flex;
	align-items: center;
	justify-content: space-between;
	font-size: 10px;
	color: rgba(243, 228, 195, 0.62);
	padding-top: 4px;
	border-top: 1px solid rgba(224, 184, 102, 0.16);
}
`;

let counterHost = null;
let counterShadow = null;
let counterObserver = null;
let rafPending = false;
let overBound = false;

function getSafeCards(player, pos) {
	if (!player || typeof player.getCards !== 'function') return [];
	try {
		return Array.from(player.getCards(pos) || []);
	} catch {
		return [];
	}
}

function getCardTypeBucket(card) {
	try {
		const t = get.type(card);
		if (t === 'basic') return 'basic';
		if (t === 'equip') return 'equip';
		return 'trick';
	} catch {
		return 'trick';
	}
}

function computeCardStats() {
	const allSet = new Set();
	const knownSet = new Set();

	const addAll = list => {
		for (const c of list) {
			if (c && typeof c === 'object' && c.name) allSet.add(c);
		}
	};
	const addKnown = list => {
		for (const c of list) {
			if (c && typeof c === 'object' && c.name) {
				allSet.add(c);
				knownSet.add(c);
			}
		}
	};

	const pileNodes = ui?.cardPile?.childNodes ? Array.from(ui.cardPile.childNodes) : [];
	const discardNodes = ui?.discardPile?.childNodes ? Array.from(ui.discardPile.childNodes) : [];
	addAll(pileNodes);
	addKnown(discardNodes);

	const players = [
		...(Array.isArray(game.players) ? game.players : []),
		...(Array.isArray(game.dead) ? game.dead : []),
	];
	for (const p of players) {
		addKnown(getSafeCards(p, 'e'));
		addKnown(getSafeCards(p, 'j'));
		const hCards = getSafeCards(p, 'h');
		if (p === game.me) {
			addKnown(hCards);
		} else {
			for (const c of hCards) {
				if (!c || !c.name) continue;
				allSet.add(c);
				if (c.hasGaintag?.('visible')) {
					knownSet.add(c);
				}
			}
		}
	}

	const cats = {
		basic: { rem: 0, total: 0 },
		trick: { rem: 0, total: 0 },
		equip: { rem: 0, total: 0 },
	};
	const counts = {};
	for (const item of KEY_CARDS) {
		counts[item.key] = { rem: 0, total: 0 };
	}
	const sub = {
		redSha: 0,
		blackSha: 0,
		fireSha: 0,
		thunderSha: 0,
		spade29: 0,
	};

	for (const card of allSet) {
		const isUnknown = !knownSet.has(card);
		const bucket = getCardTypeBucket(card);
		cats[bucket].total += 1;
		if (isUnknown) cats[bucket].rem += 1;

		if (counts[card.name]) {
			counts[card.name].total += 1;
			if (isUnknown) counts[card.name].rem += 1;
		}
		if (isUnknown) {
			if (card.name === 'sha') {
				const color = get.color ? get.color(card) : '';
				if (color === 'red') sub.redSha += 1;
				else if (color === 'black') sub.blackSha += 1;
				const nature = String(card.nature || '');
				if (nature.includes('fire')) sub.fireSha += 1;
				if (nature.includes('thunder')) sub.thunderSha += 1;
			}
			if (card.suit === 'spade' && card.number >= 2 && card.number <= 9) {
				sub.spade29 += 1;
			}
		}
	}

	return {
		drawCount: pileNodes.length,
		discardCount: discardNodes.length,
		unknownCount: Math.max(0, allSet.size - knownSet.size),
		cats,
		counts,
		sub,
	};
}

function renderPanel() {
	if (!counterShadow) return;
	const panel = counterShadow.querySelector('.sc-panel');
	if (!panel) return;
	const stats = computeCardStats();

	const badge = panel.querySelector('.sc-badge');
	if (badge) badge.textContent = `牌堆 ${stats.drawCount}`;

	const body = panel.querySelector('.sc-body');
	if (!body) return;
	body.innerHTML = '';

	// 1. 基本 / 锦囊 / 装备
	const catsEl = document.createElement('div');
	catsEl.className = 'sc-cats';
	for (const [k, label] of [['basic', '基本'], ['trick', '锦囊'], ['equip', '装备']]) {
		const item = document.createElement('div');
		item.className = 'sc-cat';
		item.innerHTML = `<div class="sc-cat-val">${stats.cats[k].rem}<span class="sc-cell-total">/${stats.cats[k].total}</span></div><div class="sc-cat-lbl">${label}</div>`;
		catsEl.appendChild(item);
	}
	body.appendChild(catsEl);

	// 2. 杀细分 + 黑桃 2~9 判定参考
	const strip = document.createElement('div');
	strip.className = 'sc-sha-strip';
	for (const [label, num, cls] of [
		['红杀', stats.sub.redSha, 'is-red'],
		['黑杀', stats.sub.blackSha, 'is-black'],
		['火杀', stats.sub.fireSha, 'is-red'],
		['雷杀', stats.sub.thunderSha, 'is-black'],
		['♠2-9', stats.sub.spade29, 'is-black'],
	]) {
		const d = document.createElement('div');
		d.className = `sc-mini ${cls}${num === 0 ? ' is-zero' : ''}`;
		d.innerHTML = `<b>${num}</b>${label}`;
		strip.appendChild(d);
	}
	body.appendChild(strip);

	// 3. 关键牌网格
	const grid = document.createElement('div');
	grid.className = 'sc-grid';
	for (const item of KEY_CARDS) {
		const c = stats.counts[item.key] || { rem: 0, total: 0 };
		const cell = document.createElement('div');
		cell.className = `sc-cell${c.rem === 0 ? ' is-zero' : ''}`;
		cell.innerHTML = `<span class="sc-cell-name">${item.label}</span><span class="sc-cell-num">${c.rem}<span class="sc-cell-total">/${c.total}</span></span>`;
		grid.appendChild(cell);
	}
	body.appendChild(grid);

	// 4. 底部说明
	const foot = document.createElement('div');
	foot.className = 'sc-foot';
	foot.textContent = `未明牌 ${stats.unknownCount} · 弃牌堆 ${stats.discardCount}（不含偷看）`;
	body.appendChild(foot);
}

function disconnectObservers() {
	if (counterObserver) {
		try {
			counterObserver.disconnect();
		} catch {
			// 忽略断开异常
		}
		counterObserver = null;
	}
	rafPending = false;
}

function bindObservers() {
	disconnectObservers();
	const targets = [
		ui?.cardPile,
		ui?.discardPile,
		game.me?.node?.handcards1,
	].filter(Boolean);
	if (targets.length === 0) return;

	counterObserver = new MutationObserver(() => {
		if (rafPending || document.hidden) return;
		rafPending = true;
		requestAnimationFrame(() => {
			rafPending = false;
			if (counterHost) renderPanel();
		});
	});
	for (const t of targets) {
		counterObserver.observe(t, { childList: true, subtree: false });
	}
}

export function isCardCounterOpen() {
	return Boolean(counterHost && counterHost.isConnected);
}

export function closeCardCounter() {
	disconnectObservers();
	if (counterHost) {
		counterHost.remove();
		counterHost = null;
		counterShadow = null;
	}
}

export function openCardCounter() {
	if (isCardCounterOpen()) {
		renderPanel();
		return;
	}

	const host = document.createElement('div');
	host.id = HOST_ID;
	host.style.cssText = 'position:fixed;top:56px;right:12px;z-index:9985;pointer-events:none;';
	const shadow = host.attachShadow({ mode: 'open' });

	const style = document.createElement('style');
	style.textContent = COUNTER_CSS;
	shadow.appendChild(style);

	const panel = document.createElement('div');
	panel.className = 'sc-panel';

	const head = document.createElement('div');
	head.className = 'sc-head';
	const titleWrap = document.createElement('div');
	titleWrap.className = 'sc-title-wrap';
	const title = document.createElement('span');
	title.className = 'sc-title';
	title.textContent = '手杀记牌器';
	const badge = document.createElement('span');
	badge.className = 'sc-badge';
	badge.textContent = '牌堆 0';
	titleWrap.append(title, badge);

	const actions = document.createElement('div');
	actions.className = 'sc-actions';
	const refreshBtn = document.createElement('button');
	refreshBtn.type = 'button';
	refreshBtn.className = 'sc-btn';
	refreshBtn.textContent = '刷新';
	refreshBtn.onclick = () => renderPanel();
	const closeBtn = document.createElement('button');
	closeBtn.type = 'button';
	closeBtn.className = 'sc-btn';
	closeBtn.textContent = '收起';
	closeBtn.onclick = closeCardCounter;
	actions.append(refreshBtn, closeBtn);

	head.append(titleWrap, actions);

	const body = document.createElement('div');
	body.className = 'sc-body';

	panel.append(head, body);
	shadow.appendChild(panel);
	document.body.appendChild(host);

	counterHost = host;
	counterShadow = shadow;

	if (!overBound && Array.isArray(lib.onover)) {
		overBound = true;
		lib.onover.push(closeCardCounter);
	}

	renderPanel();
	bindObservers();
}

export function toggleCardCounter() {
	if (isCardCounterOpen()) closeCardCounter();
	else openCardCounter();
}
