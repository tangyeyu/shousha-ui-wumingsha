// shoushaProAIEngine.js — 纯战术 AI 决策大脑（零外部依赖，支持 Node 直接单测）
// 原则：严格公平（仅使用公开信息与己方已知手牌）、零作弊、零副作用、可按 3 档强度调节。

export const AI_LEVEL_MULTIPLIER = {
	off: 0,
	advanced: 0.65,
	master: 1.0,
};

/**
 * 解析强度系数
 * @param {'off'|'advanced'|'master'|string} level
 * @returns {number}
 */
export function getLevelScale(level) {
	if (level === 'off') return 0;
	if (level === 'advanced') return AI_LEVEL_MULTIPLIER.advanced;
	return AI_LEVEL_MULTIPLIER.master;
}

/**
 * 计算单名角色的实时战术威胁度（公开信息）
 * @param {object} target
 * @param {string} mode
 * @returns {number}
 */
export function computePlayerThreat(target, mode = 'identity') {
	if (!target) return 0;
	const hp = Math.max(0, Number(target.hp) || 0);
	const maxHp = Math.max(1, Number(target.maxHp) || hp || 1);
	const handCount = Math.max(0, Number(target.handCount) || 0);
	const baseThreat = Math.max(0.5, Number(target.threaten) || 1);

	let score = baseThreat * 2.2;
	// 残血高收割优先级
	if (hp === 1) score += 4.2;
	else if (hp === 2) score += 2.4;
	else if (hp >= 4) score -= 0.4;

	// 低手牌易击杀、高爆发高威胁
	if (handCount === 0) score += 2.6;
	else if (handCount === 1) score += 1.4;
	else if (handCount >= 4) score += Math.min(2.2, (handCount - 3) * 0.55);

	// 装备威胁评估
	if (target.hasZhuge) score += 2.4;
	if (target.hasBagua) score += 0.9;
	if (target.hasRenwang) score += 0.8;
	if (target.hasTengjia) score += 0.6;
	if (target.hasPlusHorse) score += 0.7;

	// 模式关键角色加权
	if (mode === 'identity' && target.identity === 'zhu') {
		score += hp <= 2 ? 3.5 : 1.0;
	} else if (mode === 'doudizhu' && target.identity === 'zhu') {
		score += 2.8;
	} else if (mode === 'versus') {
		// 2v2 集火压血性价比最高
		score += (maxHp - hp) * 0.45;
	}

	return Math.round(score * 100) / 100;
}

/**
 * 在敌方列表中挑选 #1 集火目标
 * @param {object} playerSnap
 * @param {object[]} enemies
 * @param {string} mode
 * @returns {object|null}
 */
export function pickFocusEnemy(playerSnap, enemies, mode = 'identity') {
	if (!Array.isArray(enemies) || enemies.length === 0) return null;
	let best = null;
	let bestScore = -Infinity;

	for (const e of enemies) {
		if (!e || e.hp <= 0) continue;
		let s = computePlayerThreat(e, mode);

		// 残血收割加权
		if (e.hp === 1) s += 5.0;
		else if (e.hp === 2) s += 2.5;

		// 身份场反贼击杀有 3 牌摸牌奖励
		if (mode === 'identity' && e.identity === 'fan') {
			s += e.hp <= 2 ? 2.6 : 0.9;
		}
		// 卖血将非残血略降集火优先级，避免白给牌
		if (e.hasMaixie && e.hp >= 2) {
			s -= 2.2;
		}
		// 护甲减分（藤甲在无火攻/属性杀时更硬）
		if (e.hasBagua) s -= 0.7;
		if (e.hasTengjia && !playerSnap?.hasElementalDamage) s -= 0.8;
		if (e.hasRenwang && !playerSnap?.hasRedSha) s -= 0.4;

		if (s > bestScore) {
			bestScore = s;
			best = e;
		}
	}
	return best;
}

/**
 * 动态出牌顺序优化（mod.aiOrder）
 * @param {string} cardName
 * @param {string} cardNature
 * @param {number} baseOrder
 * @param {object} snap
 * @param {number} [scale=1]
 * @returns {number}
 */
export function computeDynamicOrder(cardName, cardNature, baseOrder, snap, scale = 1) {
	if (!cardName || scale <= 0) return baseOrder;
	let delta = 0;

	const hasElemental = Boolean(snap.hasFireSha || snap.hasThunderSha || snap.hasHuogong);
	const hasTiesuo = Boolean(snap.hasTiesuo);
	const hasSha = Boolean(snap.hasSha);
	const shaCount = Number(snap.shaCount) || 0;
	const hasStrip = Boolean(snap.hasShunshou || snap.hasGuohe);
	const hasJiu = Boolean(snap.hasJiu);
	const hasEnemyTengjia = Boolean(snap.enemyHasTengjia);
	const hasLinkedEnemies = (Number(snap.linkedEnemyCount) || 0) >= 2;
	const hasLowHandEnemy = Boolean(snap.hasLowHandEnemyInRange);

	// 1. 过牌与拆顺控场永远优先于普通进攻
	if (cardName === 'wuzhong') {
		delta += 3.2;
	} else if (cardName === 'shunshou' || cardName === 'guohe') {
		if (snap.enemyHasArmorOrKeyEquip || snap.allyHasCriticalDelay) delta += 2.6;
		else delta += 1.4;
	} else if (cardName === 'lebu' || cardName === 'bingliang') {
		delta += 1.9;
	}

	// 2. 铁索连环 + 属性杀/火攻 连招顺序（先铁索后属性伤害）
	if (cardName === 'tiesuo') {
		if (hasElemental && (hasEnemyTengjia || !hasLinkedEnemies)) {
			delta += 4.2;
		}
	} else if ((cardName === 'sha' && (cardNature === 'fire' || cardNature === 'thunder')) || cardName === 'huogong') {
		if (hasTiesuo && !hasLinkedEnemies) {
			delta -= 2.4;
		} else if (hasEnemyTengjia) {
			delta += 0.9;
		}
	}

	// 3. 酒杀纪律：先拆顺破防再喝酒，没目标不空喝
	if (cardName === 'jiu') {
		if (!hasSha || !snap.hasHittableEnemy) {
			delta -= 6.5;
		} else if (hasStrip && !hasLowHandEnemy) {
			// 让顺/拆排在酒之前
			delta -= 2.2;
		} else if (hasLowHandEnemy || hasEnemyTengjia) {
			delta += 1.4;
		}
		if (hasTiesuo && hasElemental && !hasLinkedEnemies) {
			delta -= 1.5;
		}
	}

	// 4. 诸葛连弩爆发节奏
	if (cardName === 'zhuge') {
		if (shaCount >= 2 && snap.hasHittableEnemy) {
			delta += 2.6;
		} else if (shaCount <= 1 && snap.hasWeaponEquipped) {
			delta -= 3.2;
		}
	}

	// 5. AOE 与桃园节奏
	if (cardName === 'nanman' || cardName === 'wanjian') {
		if (snap.hasWuzhong || hasStrip) delta -= 1.2;
	} else if (cardName === 'taoyuan') {
		if ((snap.injuredAllyScore || 0) > (snap.injuredEnemyScore || 0) * 1.15) {
			delta += 1.8;
		} else {
			delta -= 3.5;
		}
	}

	return baseOrder + delta * scale;
}

/**
 * 动态留牌与弃牌价值修正（mod.aiValue / mod.aiUseful）
 * @param {string} cardName
 * @param {number} baseValue
 * @param {object} snap
 * @param {number} [scale=1]
 * @returns {number}
 */
export function computeCardValueBonus(cardName, baseValue, snap, scale = 1) {
	if (!cardName || scale <= 0) return baseValue;
	let delta = 0;

	const hp = Number(snap.hp) || 1;
	const handCount = Number(snap.handCount) || 0;
	const maxHand = Number(snap.maxHand) || hp;
	const overflowing = handCount > maxHand;
	const shanCount = Number(snap.shanCount) || 0;
	const shaCount = Number(snap.shaCount) || 0;
	const scarcity = Number(snap.scarcityBoost) || 0;

	// 1. 残血生存阶梯（桃 > 救命酒 > 无懈 > 闪）
	if (cardName === 'tao') {
		delta += hp <= 1 ? 5.2 : hp === 2 ? 3.6 : 1.6;
		delta += scarcity * 0.8;
	} else if (cardName === 'jiu') {
		if (hp === 1) delta += 4.4;
		else if (hp === 2) delta += 1.8;
		else if (overflowing && shaCount === 0) delta -= 0.8;
	} else if (cardName === 'wuxie') {
		delta += hp <= 2 ? 2.4 : 1.4;
	} else if (cardName === 'shan') {
		if (hp <= 2 && shanCount <= 1) delta += 2.2;
		else if (shanCount <= 1) delta += 0.9;
		delta += scarcity * 0.5;
	}

	// 2. 弃牌阶段去冗余（避免乱扔保命牌）
	if (overflowing) {
		if (snap.isDuplicateEquipType) delta -= 3.8;
		if (cardName === 'sha' && shaCount >= 2 && !snap.hasZhuge) {
			delta -= 1.4;
		}
		if (cardName === 'tiesuo' && !snap.hasElementalDamage && !snap.hasTengjiaOnBoard) {
			delta -= 0.8;
		}
	}

	return baseValue + delta * scale;
}

/**
 * 综合目标效果修正（ai.effect.player -> [1, delta, 1, 0]）
 * 注意：返回正数表示“更鼓励当前玩家这么做”，负数表示“抑制/避免”。
 * @param {object} ctx
 * @param {number} [scale=1]
 * @returns {number}
 */
export function computeEffectAdjustment(ctx, scale = 1) {
	if (!ctx || scale <= 0) return 0;
	const {
		cardName = '',
		cardNature = '',
		cardColor = '',
		isDamage = false,
		isNatureDamage = false,
		playerSnap = {},
		targetSnap = null,
		battleSnap = {},
	} = ctx;

	let delta = 0;
	const mode = battleSnap.mode || 'identity';
	const att = Number(targetSnap?.att ?? 0);
	const isEnemy = att < 0;
	const isAlly = att > 0;
	const dmg = Math.max(1, Number(ctx.expectedDamage) || (playerSnap.hasJiuBuff && cardName === 'sha' ? 2 : 1) + (targetSnap?.hasTengjia && isNatureDamage ? 1 : 0));

	// 1. 伤害牌核心战术判定
	if (isDamage && targetSnap) {
		// 1a. 绝对防误伤濒死队友
		if (isAlly && targetSnap !== playerSnap) {
			if (targetSnap.hp <= 1) delta -= 12.0;
			else if (targetSnap.hp <= 2 && !targetSnap.hasMaixie) delta -= 5.0;
			else if (!targetSnap.hasMaixie && dmg >= 2) delta -= 4.5;
		}

		// 1b. 身份场内奸保护主公（反贼未死前别急着收主）
		if (
			mode === 'identity' &&
			playerSnap.identity === 'nei' &&
			targetSnap.identity === 'zhu' &&
			(battleSnap.aliveRebels || 0) > 0 &&
			targetSnap.hp - dmg <= 0
		) {
			delta -= 14.0;
		}

		// 1c. 敌方伤害：斩杀、集火、空手牌、防卖血、护甲克制
		if (isEnemy) {
			const isLethal = targetSnap.hp - dmg <= 0;
			if (isLethal) {
				delta += 4.6;
				if (mode === 'identity' && targetSnap.identity === 'fan') delta += 2.2;
				if (mode === 'identity' && playerSnap.identity === 'fan' && targetSnap.identity === 'zhu') delta += 4.0;
				if (mode === 'doudizhu' && targetSnap.identity === 'zhu') delta += 4.5;
			} else if (targetSnap.hp === 2) {
				delta += 1.5;
			}

			// 2v2 / 斗地主集火奖励
			if (battleSnap.focusTargetId && battleSnap.focusTargetId === targetSnap.id) {
				delta += mode === 'versus' ? 2.4 : 1.6;
			}

			// 空手牌无防具必中加分
			if (targetSnap.handCount === 0 && !targetSnap.hasBagua) {
				delta += 1.8;
			}

			// 不瞎砍卖血将（非斩杀狠扣分，斩杀反加分）
			if (targetSnap.hasMaixie) {
				if (isLethal) delta += 2.0;
				else if (dmg === 1 && targetSnap.hp >= 2) delta -= 3.6;
			}

			// 护甲克制：仁王盾防黑杀、藤甲防普杀/弱点吃属性
			if (cardName === 'sha') {
				if (cardColor === 'black' && targetSnap.hasRenwang && !playerSnap.ignoreArmor) {
					delta -= 6.0;
				}
				if (!cardNature && targetSnap.hasTengjia && !playerSnap.ignoreArmor) {
					delta -= 6.5;
				}
				if (isNatureDamage && targetSnap.hasTengjia) {
					delta += 3.2;
				}
			}
			// 传导属性伤害加分
			if (isNatureDamage && targetSnap.isLinked && (battleSnap.linkedEnemyCount || 0) >= 2) {
				delta += 2.5;
			}
		}
	}

	// 2. AOE（南蛮 / 万箭）队友安全阈值
	if (cardName === 'nanman' || cardName === 'wanjian') {
		const allies = Array.isArray(battleSnap.allies) ? battleSnap.allies : [];
		const enemies = Array.isArray(battleSnap.enemies) ? battleSnap.enemies : [];
		const canInstantWin = enemies.some(
			e =>
				((mode === 'identity' && playerSnap.identity === 'fan' && e.identity === 'zhu') ||
					(mode === 'doudizhu' && playerSnap.identity !== 'zhu' && e.identity === 'zhu')) &&
				e.hp === 1 &&
				e.handCount <= 1,
		);
		if (!canInstantWin) {
			for (const ally of allies) {
				if (ally.hp <= 1 && ally.handCount <= 1 && !ally.hasImmuneAoe) {
					delta -= 8.5;
				}
			}
		}
	}

	// 3. 桃园结义价值比
	if (cardName === 'taoyuan') {
		const aScore = Number(battleSnap.injuredAllyScore) || 0;
		const eScore = Number(battleSnap.injuredEnemyScore) || 0;
		if (eScore > aScore * 1.15) delta -= 5.0;
		else if (aScore > eScore * 1.25) delta += 2.6;
	}

	// 4. 顺手牵羊 / 过河拆桥 精细目标评估
	if ((cardName === 'shunshou' || cardName === 'guohe') && targetSnap) {
		if (isAlly) {
			// 优先帮关键队友拆乐不思蜀/兵粮寸断
			if (targetSnap.hasCriticalDelay) {
				delta += targetSnap.identity === 'zhu' && mode === 'identity' ? 5.2 : 4.0;
			} else if (targetSnap.hasNegativeJudge) {
				delta += 2.0;
			} else {
				delta -= 3.2;
			}
		} else if (isEnemy) {
			// 防止手贱拆受伤敌方白银狮子帮他回血
			if (targetSnap.onlyEquipIsBaiyin && targetSnap.hp < targetSnap.maxHp) {
				delta -= 5.0;
			}
			// 拆残血敌人最后 1-2 张手牌极具价值
			if (targetSnap.hp <= 2 && targetSnap.handCount > 0 && targetSnap.handCount <= 2) {
				delta += 2.2;
			}
			// 拆敌方关键防具/连弩/+1马
			if (targetSnap.hasZhuge || targetSnap.hasBagua || targetSnap.hasRenwang || targetSnap.hasTengjia || targetSnap.hasPlusHorse) {
				delta += 1.6;
			}
		}
	}

	// 5. 延时锦囊（乐不思蜀 / 兵粮寸断）优先贴敌方核心/高威胁
	if ((cardName === 'lebu' || cardName === 'bingliang') && targetSnap && isEnemy) {
		if (targetSnap.threaten >= 1.5 || targetSnap.handCount >= 3 || targetSnap.hasZhuge) {
			delta += 2.4;
		}
		if (battleSnap.focusTargetId && battleSnap.focusTargetId === targetSnap.id) {
			delta += 1.2;
		}
	}

	// 6. 身份场护主加权（忠臣优先保主）
	if (mode === 'identity' && playerSnap.identity === 'zhong' && targetSnap?.identity === 'zhu' && cardName === 'tao') {
		delta += targetSnap.hp <= 1 ? 6.0 : 2.5;
	}

	return Math.round(delta * scale * 100) / 100;
}

/**
 * 无懈可击克制决策评分（返回 > 0 才建议打出无懈）
 * @param {object} ctx
 * @param {number} [scale=1]
 * @returns {number}
 */
export function computeWuxieScore(ctx, scale = 1) {
	if (!ctx || scale <= 0) return 0;
	const {
		trickName = '',
		targetAtt = 0,
		casterAtt = 0,
		wuxieCount = 1,
		targetHp = 3,
		targetHand = 2,
		targetThreat = 1,
		isPositiveTrick = false,
	} = ctx;

	let score = 0;

	if (isPositiveTrick) {
		// 敌方用增益锦囊（如无中生有/五谷/桃园）
		if (targetAtt < 0) {
			if (trickName === 'wuzhong') score = 2.8 + targetThreat * 0.9;
			else if (trickName === 'taoyuan' && targetHp <= 2) score = 3.2;
			else score = 0.8;
		} else {
			return -5;
		}
	} else {
		// 友方吃负面锦囊
		if (targetAtt > 0) {
			if (trickName === 'lebu') {
				score = 3.8 + targetThreat * 1.1 + (targetHand >= 2 ? 1.2 : 0);
			} else if (trickName === 'bingliang') {
				score = 2.8 + targetThreat * 0.8;
			} else if (['nanman', 'wanjian', 'juedou', 'huogong', 'shandian'].includes(trickName)) {
				score = targetHp <= 1 ? 7.5 : targetHp === 2 ? 3.2 : 0.4;
			} else if (trickName === 'shunshou' || trickName === 'guohe') {
				score = targetHp <= 1 && targetHand <= 2 ? 3.4 : -0.6;
			} else {
				score = 0.2;
			}
		} else if (casterAtt > 0 && targetAtt < 0) {
			// 不要用自己的无懈帮敌人解负面
			return -6;
		} else {
			return -4;
		}
	}

	// 只剩唯一 1 张无懈时更加克制，避免浪费在无关痛痒的顺拆或满血 AOE 上
	if (wuxieCount <= 1 && score < 2.2) {
		score -= 2.4;
	}

	return Math.round(score * scale * 100) / 100;
}
