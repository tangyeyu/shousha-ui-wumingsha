// shoushaControls.js — 手杀端游级键鼠操作体验模块
// 快捷键：
//   1-9         快速选中/取消第 1-9 张手牌
//   Q/W/E/R     快捷发动/切换第 1-4 个可用主动技能
//   Space/Enter 触发当前「确定/确认」；出牌阶段无选中时 Space 触发「结束出牌/取消」
//   Esc         优先关闭总控面板；否则一键清空已选牌/目标/技能或点「取消」
//   右键        在牌桌/手牌区流畅取消选中（不突然暂停整局）
//   Alt+S       打开/关闭手杀总控面板
//   Alt+C       打开/关闭手杀记牌器
//   Alt+F       打开/关闭局内快捷卡牌/技能搜索
//   Alt+H       一键返回手杀主大厅
import { lib, game, ui, _status } from 'noname';
import { findConfirmButton } from './shoushaHandFeel.js';

const SKILL_KEY_INDEX = { q: 0, w: 1, e: 2, r: 3 };

function isTypingTarget(evOrEl) {
	const el =
		evOrEl && typeof evOrEl.composedPath === 'function'
			? evOrEl.composedPath()[0] || evOrEl.target
			: evOrEl;
	if (!el) return false;
	const tag = (el.tagName || '').toUpperCase();
	if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
	if (el.isContentEditable) return true;
	return false;
}

function getVisibleHandCards() {
	const hand = ui?.handcards1 || document.getElementById('handcards1');
	if (!hand) return [];
	return [...hand.children].filter(node => {
		if (!node.classList?.contains('card')) return false;
		if (node.classList.contains('removing')) return false;
		return node.style.display !== 'none';
	});
}

function findEnabledControl(matcher) {
	const container = ui?.control || document.getElementById('dui-controls');
	if (!container) return null;
	const buttons = [...container.querySelectorAll('.control')].filter(btn => {
		if (btn.classList.contains('disabled')) return false;
		if (btn.classList.contains('hidden')) return false;
		if (btn.style.display === 'none') return false;
		return true;
	});
	return buttons.find(btn => matcher((btn.textContent || '').trim())) || null;
}

function getVisibleEnableSkillButtons() {
	const wrap = document.querySelector('#arena .skill-control > .enable, #arena .skill-controlzuoshou > .enable');
	if (!wrap) return [];
	return [...wrap.children]
		.filter(el => el.dataset?.id && el.style.display !== 'none')
		.reverse();
}

function clickConfirmOrEnd(isSpace) {
	const okBtn = findConfirmButton();
	if (okBtn) {
		okBtn.click();
		return true;
	}

	if (isSpace) {
		const hasSelected = (ui?.selected?.cards?.length || 0) > 0 || (ui?.selected?.targets?.length || 0) > 0;
		if (!hasSelected && _status.event?.name === 'chooseToUse') {
			const endBtn = findEnabledControl(t => /^(结束出牌|取消|跳过|放弃|不出)$/.test(t));
			if (endBtn) {
				endBtn.click();
				return true;
			}
		}
	}
	return false;
}

function cancelSelectionOrClickCancel() {
	const sel = ui?.selected;
	const activeSkill = _status.event?.skill;
	const hasSelection =
		Boolean(sel?.cards?.length) ||
		Boolean(sel?.targets?.length) ||
		Boolean(sel?.buttons?.length) ||
		Boolean(activeSkill);

	if (hasSelection) {
		const cancelBtn = findEnabledControl(t => /^(取消|重选|撤销)$/.test(t));
		if (cancelBtn) {
			cancelBtn.click();
			return true;
		}
		if (activeSkill && !sel?.cards?.length && !sel?.targets?.length) {
			const activeSkillBtn = getVisibleEnableSkillButtons().find(btn => btn.classList.contains('select'));
			if (activeSkillBtn) {
				activeSkillBtn.click();
				return true;
			}
			if (typeof ui.click?.cancel === 'function') {
				ui.click.cancel();
				return true;
			}
		}
		try {
			if (typeof game.uncheck === 'function') {
				if (sel?.cards) [...sel.cards].forEach(c => c.classList?.remove('selected'));
				if (sel?.targets) [...sel.targets].forEach(t => t.classList?.remove('selected'));
				if (sel?.buttons) [...sel.buttons].forEach(b => b.classList?.remove('selected'));
				if (sel) {
					sel.cards.length = 0;
					sel.targets.length = 0;
					sel.buttons.length = 0;
				}
				if (typeof game.check === 'function') game.check();
				return true;
			}
		} catch {
			// 忽略清空选中时的异常
		}
	}

	const cancelBtn = findEnabledControl(t => /^(取消|不出|跳过|放弃)$/.test(t));
	if (cancelBtn) {
		cancelBtn.click();
		return true;
	}
	return false;
}

export function initShoushaControls({
	onTogglePanel,
	onClosePanel,
	isPanelOpen,
	onReturnLobby,
	onToggleCounter,
	onToggleSearch,
	onCloseSearch,
	isSearchOpen,
}) {
	if (window.__shoushaControlsBound) return;
	window.__shoushaControlsBound = true;

	window.addEventListener('keydown', ev => {
		if (window.inSplash) return;
		if (isTypingTarget(ev)) return;

		// Alt+S：开关手杀总控面板
		if (ev.altKey && (ev.key === 's' || ev.key === 'S')) {
			ev.preventDefault();
			onTogglePanel?.();
			return;
		}

		// Alt+C：开关手杀记牌器
		if (ev.altKey && (ev.key === 'c' || ev.key === 'C')) {
			ev.preventDefault();
			onToggleCounter?.();
			return;
		}

		// Alt+F：开关局内快捷卡牌/技能搜索
		if (ev.altKey && (ev.key === 'f' || ev.key === 'F')) {
			ev.preventDefault();
			onToggleSearch?.();
			return;
		}

		// Alt+H：返回手杀主大厅
		if (ev.altKey && (ev.key === 'h' || ev.key === 'H')) {
			ev.preventDefault();
			onReturnLobby?.();
			return;
		}

		// Esc：优先关闭快捷搜索，其次关闭总控面板，再其次取消选中
		if (ev.key === 'Escape') {
			if (isSearchOpen?.()) {
				ev.preventDefault();
				onCloseSearch?.();
				return;
			}
			if (isPanelOpen?.()) {
				ev.preventDefault();
				onClosePanel?.();
				return;
			}
			if (cancelSelectionOrClickCancel()) {
				ev.preventDefault();
			}
			return;
		}

		// 总控面板或快捷搜索打开时不拦截对局操作键；若用户关闭了端游键鼠快捷键则直接放行
		if (isPanelOpen?.() || isSearchOpen?.()) return;
		if (lib.config?.extension_手杀原版UI_keyboardControls === false) return;

		// 数字键 1-9：快速选牌 / 取消选牌
		if (!ev.ctrlKey && !ev.altKey && !ev.metaKey && /^[1-9]$/.test(ev.key)) {
			const idx = Number.parseInt(ev.key, 10) - 1;
			const cards = getVisibleHandCards();
			const card = cards[idx];
			if (card && (card.classList.contains('selectable') || card.classList.contains('selected'))) {
				ev.preventDefault();
				card.click();
			}
			return;
		}

		// Q/W/E/R：快捷切换第 1-4 个可用主动技能
		if (!ev.ctrlKey && !ev.altKey && !ev.metaKey) {
			const keyLower = (ev.key || '').toLowerCase();
			if (Object.prototype.hasOwnProperty.call(SKILL_KEY_INDEX, keyLower)) {
				const skillBtns = getVisibleEnableSkillButtons();
				const btn = skillBtns[SKILL_KEY_INDEX[keyLower]];
				if (btn && (btn.classList.contains('usable') || btn.classList.contains('select'))) {
					ev.preventDefault();
					btn.click();
					return;
				}
			}
		}

		// Space / Enter：确定 / 出牌阶段结束出牌
		if (!ev.ctrlKey && !ev.altKey && !ev.metaKey && (ev.code === 'Space' || ev.key === 'Enter')) {
			if (clickConfirmOrEnd(ev.code === 'Space')) {
				ev.preventDefault();
			}
		}
	});

	// 右键流畅取消选中（不弹出原生菜单或突然暂停整局）
	window.addEventListener('contextmenu', ev => {
		if (window.inSplash) return;
		if (isTypingTarget(ev)) return;
		if (isSearchOpen?.()) {
			ev.preventDefault();
			onCloseSearch?.();
			return;
		}
		if (isPanelOpen?.()) {
			ev.preventDefault();
			onClosePanel?.();
			return;
		}
		if (lib.config?.extension_手杀原版UI_keyboardControls === false) return;
		const target = ev.target;
		// 右键其他角色头像交由快捷互动菜单（鲜花/鸡蛋）处理
		const playerNode = target?.closest?.('.player');
		if (playerNode && playerNode !== game.me && playerNode.node !== game.me?.node) {
			return;
		}
		const onArena = target?.closest?.('#arena') || target === document.body;
		if (!onArena) return;
		if (cancelSelectionOrClickCancel()) {
			ev.preventDefault();
			ev.stopPropagation();
		} else if (lib.config?.right_click === 'off') {
			ev.preventDefault();
		}
	});
}
