// shoushaGameplayAssist.js — 手杀局内轻量辅助模块
// 功能：
//   1. 选中【杀】目标提示标签（无效 / 破防 / 火杀+1 / 酒杀+1 / 不可响应 / 需两闪）
//   2. 手牌上限实时预警（需弃 X 张）
//   3. 凑点数 / 多选牌算点小助手
// 原则：纯事件驱动 + 单 rAF 节流，零 setInterval，零 Date.now，低配模式友好
import { lib, game, ui, get, _status } from 'noname';

const EXT_NAME = '手杀原版UI';
const SHA_HINTS_KEY = `extension_${EXT_NAME}_shaTargetHints`;
const HAND_ASSIST_KEY = `extension_${EXT_NAME}_handAssist`;

const POINT_SKILL_TARGETS = {
	ziyuan: 13,
	reziyuan: 13,
	minsi: 13,
	xinfu_minsi: 13,
	qianya: 13,
	fangtong: 36,
};

let bound = false;
let rafPending = false;
let overflowEl = null;
let pointSumEl = null;
const activeHintNodes = new Set();

function isShaHintsEnabled() {
	return lib.config?.[SHA_HINTS_KEY] !== false;
}

function isHandAssistEnabled() {
	return lib.config?.[HAND_ASSIST_KEY] !== false;
}

function clearTargetHints() {
	if (activeHintNodes.size === 0) return;
	for (const node of activeHintNodes) {
		if (node?.parentNode) node.remove();
	}
	activeHintNodes.clear();
}

function getTargetArmorNames(target) {
	const names = [];
	try {
		if (typeof target.getEquips === 'function') {
			const eqs = target.getEquips(2);
			if (Array.isArray(eqs)) {
				for (const c of eqs) {
					const n = get.name(c, target);
					if (n) names.push(n);
				}
			}
		} else if (typeof target.getEquip === 'function') {
			const eq = target.getEquip(2);
			if (eq) {
				const n = get.name(eq, target);
				if (n) names.push(n);
			}
		}
	} catch {
		// 忽略读取异常
	}
	return names;
}

function hasAnySkill(player, list) {
	if (!player || typeof player.hasSkill !== 'function') return false;
	for (const s of list) {
		if (player.hasSkill(s)) return true;
	}
	return false;
}

function evaluateShaTargetHints(me, target, card, cardInfo) {
	const tags = [];
	const { color, isFire, hasNature, hasJiu, isDirectCard } = cardInfo;

	let ignoreArmor = false;
	try {
		ignoreArmor = Boolean(
			me.hasSkillTag?.('unequip', false, { name: 'sha', target, card }) ||
			me.getEquip?.('qinggang') ||
			me.hasSkill?.('qinggang_skill'),
		);
	} catch {
		ignoreArmor = false;
	}

	const armors = getTargetArmorNames(target);
	const hasArmor = armors.length > 0;
	const hasRenwang = armors.some(n => n === 'renwang' || n === 'renwangdun');
	const hasTengjia = armors.some(n => n === 'tengjia');

	let negated = false;
	if (!ignoreArmor && hasRenwang && color === 'black') {
		tags.push({ text: '仁王无效', cls: 'is-warn', prio: 100 });
		negated = true;
	} else if (!ignoreArmor && hasTengjia && !hasNature) {
		tags.push({ text: '藤甲无效', cls: 'is-warn', prio: 100 });
		negated = true;
	}

	if (!negated) {
		if (!ignoreArmor && hasTengjia && isFire) {
			tags.push({ text: '火杀+1', cls: 'is-fire', prio: 90 });
		}
		if (hasJiu) {
			tags.push({ text: '酒杀+1', cls: 'is-fire', prio: 85 });
		}
		if (ignoreArmor && hasArmor) {
			tags.push({ text: '破防', cls: 'is-gold', prio: 80 });
		}

		let unrespondable = isDirectCard;
		if (!unrespondable) {
			try {
				unrespondable = Boolean(me.hasSkillTag?.('directHit_ai', true, { target, card }, true));
			} catch {
				unrespondable = false;
			}
		}
		if (!unrespondable) {
			if (hasAnySkill(me, ['tieji', 'retieji', 'sbtieji', 'fuqi', 'wushen'])) {
				unrespondable = true;
			} else if (color === 'red' && me.hasSkill?.('zhaxiang')) {
				unrespondable = true;
			} else if (hasAnySkill(me, ['liegong', 'reliegong', 'sbliegong', 'mou_liegong'])) {
				const tHand = target.countCards?.('h') ?? -1;
				const myHp = typeof me.hp === 'number' ? me.hp : 99;
				const myRange = typeof me.getAttackRange === 'function' ? me.getAttackRange() : 1;
				if (tHand >= 0 && (tHand >= myHp || tHand <= myRange)) {
					unrespondable = true;
				}
			}
		}

		if (unrespondable) {
			tags.push({ text: '不可响应', cls: 'is-gold', prio: 75 });
		} else if (hasAnySkill(me, ['wushuang', 'olwushuang', 'rewushuang'])) {
			tags.push({ text: '需两闪', cls: 'is-gold', prio: 70 });
		}
	}

	tags.sort((a, b) => b.prio - a.prio);
	return tags.slice(0, 2);
}

function resolveSelectedSha(me) {
	const ev = _status.event;
	if (!ev || ev.player !== me) return null;
	if (ev.name !== 'chooseToUse' && ev.name !== 'chooseToRespond') return null;

	const selCards = Array.isArray(ui?.selected?.cards) ? ui.selected.cards : [];
	if (selCards.length === 1) {
		const c = selCards[0];
		let cname = '';
		try {
			cname = get.name(c, me);
		} catch {
			cname = c?.name || '';
		}
		if (cname === 'sha') return c;
		// 转化技选中 1 张手牌视为【杀】
		if (ev.skill) {
			try {
				const viewAs = get.info(ev.skill)?.viewAs;
				const vName = typeof viewAs === 'function' ? viewAs(selCards, me)?.name : viewAs?.name;
				if (vName === 'sha') return { ...c, name: 'sha', suit: get.suit(c, me), number: get.number(c, me), nature: viewAs?.nature || c?.nature };
			} catch {
				// 忽略转化检查异常
			}
		}
	} else if (selCards.length === 0 && ev.skill) {
		try {
			const viewAs = get.info(ev.skill)?.viewAs;
			const vName = typeof viewAs === 'object' ? viewAs?.name : '';
			if (vName === 'sha') return { name: 'sha', nature: viewAs?.nature || '' };
		} catch {
			// 忽略转化检查异常
		}
	}
	return null;
}

function updateShaTargetHints() {
	clearTargetHints();
	if (!isShaHintsEnabled()) return;
	if (!_status.gameStarted || !game?.me || !Array.isArray(game.players)) return;
	const me = game.me;
	const shaCard = resolveSelectedSha(me);
	if (!shaCard) return;

	let color = '';
	let nature = '';
	try {
		color = get.color(shaCard, me) || '';
	} catch {
		color = '';
	}
	try {
		nature = get.nature(shaCard, me) || shaCard.nature || '';
	} catch {
		nature = shaCard.nature || '';
	}
	const cardInfo = {
		color,
		nature,
		isFire: /fire/i.test(String(nature)),
		hasNature: Boolean(nature && String(nature) !== 'false'),
		hasJiu: Boolean(me.hasSkill?.('jiu')),
		isDirectCard: Boolean(shaCard.directHit),
	};

	for (const target of game.players) {
		if (!target || target === me) continue;
		if (target.isAlive?.() === false) continue;
		if (!target.classList?.contains('selectable')) continue;

		const tags = evaluateShaTargetHints(me, target, shaCard, cardInfo);
		if (tags.length === 0) continue;

		const wrap = document.createElement('div');
		wrap.className = 'shousha-target-hint-wrap';
		for (const t of tags) {
			const pill = document.createElement('span');
			pill.className = `shousha-target-hint ${t.cls}`;
			pill.textContent = t.text;
			wrap.appendChild(pill);
		}
		target.appendChild(wrap);
		activeHintNodes.add(wrap);
	}
}

function ensureAssistNodes() {
	const arenaEl = ui?.arena || document.getElementById('arena');
	if (!arenaEl) return false;
	if (!overflowEl || !overflowEl.parentNode) {
		overflowEl = document.createElement('div');
		overflowEl.id = 'shousha-overflow-warn';
		overflowEl.className = 'is-hidden';
		arenaEl.appendChild(overflowEl);
	}
	if (!pointSumEl || !pointSumEl.parentNode) {
		pointSumEl = document.createElement('div');
		pointSumEl.id = 'shousha-point-sum';
		pointSumEl.className = 'is-hidden';
		arenaEl.appendChild(pointSumEl);
	}
	return true;
}

function hideHandAssist() {
	if (overflowEl) overflowEl.classList.add('is-hidden');
	if (pointSumEl) {
		pointSumEl.classList.add('is-hidden');
		pointSumEl.classList.remove('is-match');
	}
}

function updateHandAssist() {
	if (!isHandAssistEnabled() || !_status.gameStarted || !game?.me || game.me.isAlive?.() === false) {
		hideHandAssist();
		return;
	}
	if (!ensureAssistNodes()) return;

	const me = game.me;
	const ev = _status.event;

	// 1. 手牌上限实时预警
	const inOwnTurn = _status.currentPhase === me;
	const inDiscard = ev?.name === 'chooseToDiscard' && ev?.player === me;
	let showOverflow = false;
	if (inOwnTurn || inDiscard) {
		let handCount = 0;
		let limit = 0;
		try {
			handCount = me.countCards?.('h') ?? 0;
			limit = me.getHandcardLimit?.() ?? 0;
		} catch {
			handCount = 0;
			limit = 0;
		}
		const extra = handCount - limit;
		if (limit >= 0 && extra > 0) {
			overflowEl.textContent = `手牌超上限 · 需弃 ${extra} 张`;
			overflowEl.classList.remove('is-hidden');
			showOverflow = true;
		}
	}
	if (!showOverflow) overflowEl.classList.add('is-hidden');

	// 2. 凑点数 / 多选算点小助手
	const selCards = Array.isArray(ui?.selected?.cards) ? ui.selected.cards : [];
	if (selCards.length === 0) {
		pointSumEl.classList.add('is-hidden');
		pointSumEl.classList.remove('is-match');
		return;
	}

	const activeSkill = typeof ev?.skill === 'string' ? ev.skill : '';
	const parentSkill = typeof ev?.getParent?.()?.name === 'string' ? ev.getParent().name : '';
	const targetNum = POINT_SKILL_TARGETS[activeSkill] ?? POINT_SKILL_TARGETS[parentSkill] ?? null;
	const promptMentionsPoint = typeof ev?.prompt === 'string' && ev.prompt.includes('点数');

	if (targetNum === null && !promptMentionsPoint && selCards.length < 2) {
		pointSumEl.classList.add('is-hidden');
		pointSumEl.classList.remove('is-match');
		return;
	}

	let total = 0;
	for (const c of selCards) {
		try {
			total += Number(get.number(c, me)) || 0;
		} catch {
			total += Number(c?.number) || 0;
		}
	}

	pointSumEl.classList.remove('is-hidden', 'is-match');
	if (targetNum !== null) {
		if (total === targetNum) {
			pointSumEl.textContent = `已选 ${selCards.length} 张 · 点数 ${total} / ${targetNum} ✓`;
			pointSumEl.classList.add('is-match');
		} else if (total > targetNum) {
			pointSumEl.textContent = `已选 ${selCards.length} 张 · 点数 ${total} / ${targetNum}（超出 ${total - targetNum}）`;
		} else {
			pointSumEl.textContent = `已选 ${selCards.length} 张 · 点数 ${total} / ${targetNum}（差 ${targetNum - total}）`;
		}
	} else {
		pointSumEl.textContent = `已选 ${selCards.length} 张 · 总点数 ${total}`;
	}
}

export function refreshGameplayAssist() {
	updateShaTargetHints();
	updateHandAssist();
}

function scheduleRefresh() {
	if (rafPending) return;
	rafPending = true;
	requestAnimationFrame(() => {
		rafPending = false;
		refreshGameplayAssist();
	});
}

export function initShoushaGameplayAssist() {
	if (bound) return;

	const attach = () => {
		const arenaEl = ui?.arena || document.getElementById('arena');
		if (!arenaEl) {
			setTimeout(attach, 250);
			return;
		}
		if (bound) return;
		bound = true;

		ensureAssistNodes();

		// 监听点击/松手/按键（纯事件驱动，覆盖选牌、选技能、点确定/取消）
		arenaEl.addEventListener('click', scheduleRefresh, { passive: true });
		arenaEl.addEventListener('pointerup', scheduleRefresh, { passive: true });
		window.addEventListener('keyup', scheduleRefresh, { passive: true });

		// 轻量观察手牌容器子节点与可选态变化（不监听全树，零卡顿）
		const handObserver = new MutationObserver(scheduleRefresh);
		const observeHand = () => {
			const h1 = ui?.handcards1 || document.getElementById('handcards1');
			if (h1) {
				handObserver.observe(h1, {
					childList: true,
					subtree: false,
					attributes: true,
					attributeFilter: ['class'],
				});
			}
			const controls = ui?.control || document.getElementById('dui-controls');
			if (controls) {
				handObserver.observe(controls, {
					childList: true,
					subtree: false,
				});
			}
		};
		observeHand();
		setTimeout(observeHand, 600);

		// 监听手牌子节点 class 变更（单张牌选中/取消）与阶段切换
		const arenaObserver = new MutationObserver(scheduleRefresh);
		arenaObserver.observe(arenaEl, {
			childList: false,
			subtree: false,
			attributes: true,
			attributeFilter: ['class'],
		});

		// 对局结束时清理提示节点
		if (Array.isArray(lib.onover)) {
			lib.onover.push(() => {
				clearTargetHints();
				hideHandAssist();
			});
		}

		scheduleRefresh();
	};

	attach();
}
