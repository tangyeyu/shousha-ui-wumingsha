// shoushaProAI.js — 零本体侵入的宗师级 AI 战术增强运行时挂载层
// 说明：
//   - 通过全局隐藏技 `_shousha_pro_ai` 挂载 mod.aiOrder / mod.aiValue / mod.aiUseful / ai.effect.player
//   - 仅作用于 AI（及开启托管时的己方），零作弊（仅读取公开信息与当前玩家己方手牌）
//   - 带严格重入锁，绝不触发递归死循环；支持 off / advanced / master 三档实时切换
import { lib, game, ui, get, _status } from 'noname';
import {
	getLevelScale,
	computePlayerThreat,
	pickFocusEnemy,
	computeDynamicOrder,
	computeCardValueBonus,
	computeEffectAdjustment,
	computeWuxieScore,
} from './shoushaProAIEngine.js';

const EXT_NAME = '手杀原版UI';
const SKILL_ID = '_shousha_pro_ai';
const POSITIVE_TRICKS = new Set(['wuzhong', 'taoyuan', 'wugu', 'tiesuo']);

let reentryDepth = 0;

function getCurrentScale() {
	const level = lib.config?.[`extension_${EXT_NAME}_proAiLevel`] || 'master';
	return getLevelScale(level);
}

function isAiActingPlayer(player) {
	if (!player) return false;
	if (player !== game.me) return true;
	return Boolean(_status.auto);
}

function getCardNameSafe(card) {
	if (!card) return '';
	if (typeof card === 'string') return card;
	return card.name || '';
}

function getCardNatureSafe(card) {
	if (!card || typeof card === 'string') return '';
	try {
		const n = get.nature(card);
		return typeof n === 'string' ? n : '';
	} catch {
		return card.nature || '';
	}
}

function getCardColorSafe(card) {
	if (!card || typeof card === 'string') return '';
	try {
		return get.color(card) || '';
	} catch {
		return '';
	}
}

function hasEquipName(player, name) {
	if (!player || typeof player.getCards !== 'function') return false;
	return player.getCards('e').some(c => c && c.name === name);
}

function hasSkillTagSafe(player, tag) {
	if (!player || typeof player.hasSkillTag !== 'function') return false;
	try {
		return Boolean(player.hasSkillTag(tag));
	} catch {
		return false;
	}
}

function hasMaixie(player) {
	return (
		hasSkillTagSafe(player, 'maixie') ||
		hasSkillTagSafe(player, 'maixie_hp') ||
		hasSkillTagSafe(player, 'maixie_defend')
	);
}

function getPlayerThreatValue(player) {
	if (!player || typeof player.getSkills !== 'function') return 1;
	let threat = 1;
	try {
		const skills = player.getSkills(null, false, false);
		for (const sk of skills) {
			const info = lib.skill?.[sk];
			const th = info?.ai?.threaten;
			if (typeof th === 'number' && Number.isFinite(th)) {
				threat = Math.max(threat, th);
			}
		}
	} catch {
		// 忽略异常
	}
	return threat;
}

function getJudgeFlags(player) {
	const res = { hasCriticalDelay: false, hasNegativeJudge: false };
	if (!player || typeof player.getCards !== 'function') return res;
	const js = player.getCards('j');
	for (const c of js) {
		if (!c) continue;
		if (c.name === 'lebu' || c.name === 'bingliang') {
			res.hasCriticalDelay = true;
			res.hasNegativeJudge = true;
		} else if (c.name === 'shandian') {
			res.hasNegativeJudge = true;
		}
	}
	return res;
}

function buildPlayerSnap(player, viewer) {
	if (!player) return null;
	const handCount = typeof player.countCards === 'function' ? player.countCards('h') : 0;
	const equips = typeof player.getCards === 'function' ? player.getCards('e') : [];
	const judge = getJudgeFlags(player);
	const hasPlusHorse = equips.some(c => c && (c.name === 'dilu' || c.name === 'jueying' || c.name === 'zhuahuang' || c.name === 'hualiu'));
	let att = 0;
	if (viewer) {
		try {
			att = Number(get.attitude(viewer, player)) || 0;
		} catch {
			att = player === viewer ? 1 : 0;
		}
	}

	return {
		id: player.playerid || player.dataset?.position || player.name || '',
		name: player.name || '',
		identity: player.identity || '',
		hp: Number(player.hp) || 0,
		maxHp: Number(player.maxHp) || 1,
		handCount,
		threaten: getPlayerThreatValue(player),
		att,
		hasZhuge: hasEquipName(player, 'zhuge'),
		hasBagua: hasEquipName(player, 'bagua'),
		hasRenwang: hasEquipName(player, 'renwang'),
		hasTengjia: hasEquipName(player, 'tengjia'),
		hasPlusHorse,
		hasWeaponEquipped: equips.some(c => {
			try {
				return get.subtype(c) === 'equip1';
			} catch {
				return false;
			}
		}),
		onlyEquipIsBaiyin: equips.length === 1 && equips[0]?.name === 'baiyin' && handCount === 0,
		hasMaixie: hasMaixie(player),
		isLinked: Boolean(player.isLinked?.()),
		hasJiuBuff: Boolean(player.hasSkill?.('jiu')),
		ignoreArmor: hasSkillTagSafe(player, 'unequip'),
		hasImmuneAoe: hasSkillTagSafe(player, 'effect'),
		hasCriticalDelay: judge.hasCriticalDelay,
		hasNegativeJudge: judge.hasNegativeJudge,
	};
}

function computePublicScarcityBoost() {
	// 严格公平：仅统计弃牌堆与可见区域，不偷看暗牌
	try {
		const discardCount = ui?.discardPile?.childNodes?.length || 0;
		const total = Math.max(1, (ui?.cardPile?.childNodes?.length || 0) + discardCount);
		const ratio = discardCount / total;
		return Math.min(1.5, Math.max(0, ratio * 1.8));
	} catch {
		return 0;
	}
}

function buildHandOrderSnapshot(player, card) {
	const hs = typeof player.getCards === 'function' ? player.getCards('h') : [];
	let shaCount = 0;
	let shanCount = 0;
	let hasFireSha = false;
	let hasThunderSha = false;
	let hasHuogong = false;
	let hasTiesuo = false;
	let hasShunshou = false;
	let hasGuohe = false;
	let hasWuzhong = false;
	let hasJiu = false;
	let hasRedSha = false;

	for (const c of hs) {
		if (!c) continue;
		if (c.name === 'sha') {
			shaCount++;
			const n = getCardNatureSafe(c);
			if (n === 'fire') hasFireSha = true;
			if (n === 'thunder') hasThunderSha = true;
			if (getCardColorSafe(c) === 'red') hasRedSha = true;
		} else if (c.name === 'shan') shanCount++;
		else if (c.name === 'huogong') hasHuogong = true;
		else if (c.name === 'tiesuo') hasTiesuo = true;
		else if (c.name === 'shunshou') hasShunshou = true;
		else if (c.name === 'guohe') hasGuohe = true;
		else if (c.name === 'wuzhong') hasWuzhong = true;
		else if (c.name === 'jiu') hasJiu = true;
	}

	const allPlayers = Array.isArray(game.players) ? game.players : [];
	let enemyHasTengjia = false;
	let hasTengjiaOnBoard = false;
	let enemyHasArmorOrKeyEquip = false;
	let allyHasCriticalDelay = false;
	let linkedEnemyCount = 0;
	let hasHittableEnemy = false;
	let hasLowHandEnemyInRange = false;
	let injuredAllyScore = 0;
	let injuredEnemyScore = 0;

	for (const p of allPlayers) {
		if (!p || p.hp <= 0) continue;
		const isTengjia = hasEquipName(p, 'tengjia');
		if (isTengjia) hasTengjiaOnBoard = true;
		if (p === player) {
			if (p.hp < p.maxHp) injuredAllyScore += p.hp <= 1 ? 3 : 1.2;
			continue;
		}
		let att = 0;
		try {
			att = Number(get.attitude(player, p)) || 0;
		} catch {
			att = 0;
		}
		const judge = getJudgeFlags(p);
		if (att > 0) {
			if (judge.hasCriticalDelay) allyHasCriticalDelay = true;
			if (p.hp < p.maxHp) injuredAllyScore += p.hp <= 1 ? 3.2 : 1.2;
		} else if (att < 0) {
			if (isTengjia) enemyHasTengjia = true;
			if (p.isLinked?.()) linkedEnemyCount++;
			if (
				isTengjia ||
				hasEquipName(p, 'bagua') ||
				hasEquipName(p, 'renwang') ||
				hasEquipName(p, 'zhuge')
			) {
				enemyHasArmorOrKeyEquip = true;
			}
			let inRange = false;
			try {
				inRange = Boolean(player.inRange?.(p));
			} catch {
				inRange = false;
			}
			if (inRange) {
				hasHittableEnemy = true;
				if ((p.countCards?.('h') || 0) <= 1 || p.hp <= 1) {
					hasLowHandEnemyInRange = true;
				}
			}
			if (p.hp < p.maxHp) injuredEnemyScore += p.hp <= 1 ? 3.2 : 1.2;
		}
	}

	let isDuplicateEquipType = false;
	if (card && typeof card === 'object') {
		try {
			const sub = get.subtype(card);
			if (sub && sub.startsWith('equip') && player.getEquips?.(sub)?.length > 0) {
				isDuplicateEquipType = true;
			}
		} catch {
			// 忽略装备槽判断异常
		}
	}

	const selfEquips = typeof player.getCards === 'function' ? player.getCards('e') : [];
	const hasWeaponEquipped = selfEquips.some(c => {
		try {
			return get.subtype(c) === 'equip1';
		} catch {
			return false;
		}
	});

	return {
		hp: Number(player.hp) || 1,
		maxHp: Number(player.maxHp) || 1,
		handCount: hs.length,
		maxHand: typeof player.getHandcardLimit === 'function' ? player.getHandcardLimit() : player.hp,
		shaCount,
		shanCount,
		hasSha: shaCount > 0,
		hasFireSha,
		hasThunderSha,
		hasHuogong,
		hasTiesuo,
		hasShunshou,
		hasGuohe,
		hasWuzhong,
		hasJiu,
		hasRedSha,
		hasElementalDamage: hasFireSha || hasThunderSha || hasHuogong,
		hasZhuge: hasEquipName(player, 'zhuge'),
		hasWeaponEquipped,
		isDuplicateEquipType,
		enemyHasTengjia,
		hasTengjiaOnBoard,
		enemyHasArmorOrKeyEquip,
		allyHasCriticalDelay,
		linkedEnemyCount,
		hasHittableEnemy,
		hasLowHandEnemyInRange,
		injuredAllyScore,
		injuredEnemyScore,
		scarcityBoost: computePublicScarcityBoost(),
	};
}

function buildBattleContext(player, target) {
	const mode = lib.config?.mode || 'identity';
	const allPlayers = Array.isArray(game.players) ? game.players : [];
	const allies = [];
	const enemies = [];
	let aliveRebels = 0;
	let linkedEnemyCount = 0;
	let injuredAllyScore = 0;
	let injuredEnemyScore = 0;

	const playerSnap = buildPlayerSnap(player, player);
	const targetSnap = target ? buildPlayerSnap(target, player) : null;

	for (const p of allPlayers) {
		if (!p || p.hp <= 0) continue;
		const snap = buildPlayerSnap(p, player);
		if (!snap) continue;
		if (p.identity === 'fan') aliveRebels++;
		if (p === player || snap.att > 0) {
			if (p !== player) allies.push(snap);
			if (snap.hp < snap.maxHp) injuredAllyScore += snap.hp <= 1 ? 3.2 : 1.2;
		} else if (snap.att < 0) {
			enemies.push(snap);
			if (snap.isLinked) linkedEnemyCount++;
			if (snap.hp < snap.maxHp) injuredEnemyScore += snap.hp <= 1 ? 3.2 : 1.2;
		}
	}

	const focus = pickFocusEnemy(playerSnap, enemies, mode);

	return {
		playerSnap,
		targetSnap,
		battleSnap: {
			mode,
			allies,
			enemies,
			aliveRebels,
			linkedEnemyCount,
			injuredAllyScore,
			injuredEnemyScore,
			focusTargetId: focus?.id || '',
		},
	};
}

function isDamageCard(card) {
	if (!card) return false;
	try {
		return Boolean(get.tag(card, 'damage'));
	} catch {
		return false;
	}
}

function isNatureDamageCard(card) {
	if (!card) return false;
	try {
		return Boolean(get.tag(card, 'natureDamage'));
	} catch {
		return false;
	}
}

function installGlobalProAiSkill() {
	if (!lib.skill) return;
	lib.skill[SKILL_ID] = {
		charlotte: true,
		superCharlotte: true,
		silent: true,
		forced: true,
		mod: {
			aiOrder(player, card, num) {
				if (reentryDepth > 0 || typeof num !== 'number') return num;
				const scale = getCurrentScale();
				if (scale <= 0 || !isAiActingPlayer(player)) return num;
				reentryDepth++;
				try {
					const snap = buildHandOrderSnapshot(player, card);
					return computeDynamicOrder(getCardNameSafe(card), getCardNatureSafe(card), num, snap, scale);
				} catch {
					return num;
				} finally {
					reentryDepth--;
				}
			},
			aiValue(player, card, num) {
				if (reentryDepth > 0 || typeof num !== 'number') return num;
				const scale = getCurrentScale();
				if (scale <= 0 || !isAiActingPlayer(player)) return num;
				reentryDepth++;
				try {
					const snap = buildHandOrderSnapshot(player, card);
					return computeCardValueBonus(getCardNameSafe(card), num, snap, scale);
				} catch {
					return num;
				} finally {
					reentryDepth--;
				}
			},
			aiUseful(player, card, num) {
				if (reentryDepth > 0 || typeof num !== 'number') return num;
				const scale = getCurrentScale();
				if (scale <= 0 || !isAiActingPlayer(player)) return num;
				reentryDepth++;
				try {
					const snap = buildHandOrderSnapshot(player, card);
					return computeCardValueBonus(getCardNameSafe(card), num, snap, scale);
				} catch {
					return num;
				} finally {
					reentryDepth--;
				}
			},
		},
		ai: {
			effect: {
				player(card, player, target) {
					if (reentryDepth > 0 || !card || !player) return;
					const scale = getCurrentScale();
					if (scale <= 0 || !isAiActingPlayer(player)) return;
					reentryDepth++;
					try {
						const name = getCardNameSafe(card);
						const { playerSnap, targetSnap, battleSnap } = buildBattleContext(player, target);

						// 无懈可击克制决策
						if (name === 'wuxie') {
							const ev = _status.event;
							const parentCard = ev?.getParent?.()?.card;
							const trickName = getCardNameSafe(parentCard);
							const parentTarget = ev?.getParent?.()?.target || target;
							const parentCaster = ev?.getParent?.()?.player;
							const wuxieCount = player.countCards?.('h', 'wuxie') || 1;
							const tSnap = parentTarget ? buildPlayerSnap(parentTarget, player) : targetSnap;
							const cSnap = parentCaster ? buildPlayerSnap(parentCaster, player) : null;
							const score = computeWuxieScore(
								{
									trickName,
									targetAtt: tSnap?.att ?? 0,
									casterAtt: cSnap?.att ?? 0,
									wuxieCount,
									targetHp: tSnap?.hp ?? 3,
									targetHand: tSnap?.handCount ?? 2,
									targetThreat: tSnap ? computePlayerThreat(tSnap, battleSnap.mode) : 1,
									isPositiveTrick: POSITIVE_TRICKS.has(trickName),
								},
								scale,
							);
							if (score === 0) return;
							return [1, score, 1, 0];
						}

						const delta = computeEffectAdjustment(
							{
								cardName: name,
								cardNature: getCardNatureSafe(card),
								cardColor: getCardColorSafe(card),
								isDamage: isDamageCard(card),
								isNatureDamage: isNatureDamageCard(card),
								playerSnap,
								targetSnap,
								battleSnap,
							},
							scale,
						);
						if (!delta) return;
						// 统一施加在 result1 上（get.effect 最终乘 att(viewer, player)），避免正负号反转
						return [1, delta, 1, 0];
					} catch {
						return;
					} finally {
						reentryDepth--;
					}
				},
			},
		},
	};

	if (Array.isArray(lib.skill.global) && !lib.skill.global.includes(SKILL_ID)) {
		lib.skill.global.push(SKILL_ID);
	}
}

export function initShoushaProAI() {
	if (window.__shoushaProAIBound) return;
	window.__shoushaProAIBound = true;
	installGlobalProAiSkill();
	const level = lib.config?.[`extension_${EXT_NAME}_proAiLevel`] || 'master';
	console.log(`[SHOUSHA-UI] Pro AI initialized (level=${level})`);
}
