// shoushaHandFeel.js — 手杀手牌快捷出牌与事件判定共享辅助模块
// 功能：双击快捷出牌、确认按钮统一查找与音效触发、单/多选事件判定
import { lib, game, ui, _status } from 'noname';

const EXT_NAME = '手杀原版UI';
const DOUBLE_CLICK_MS = 360;

/**
 * 查找当前可用且可见的「确定 / 确认 / 发动 / 使用」按钮
 * @returns {HTMLElement|null}
 */
export function findConfirmButton() {
	const confirmWrap = ui?.confirm;
	if (confirmWrap?.firstChild) {
		const btn = confirmWrap.firstChild;
		if (
			btn.style?.display !== 'none' &&
			!btn.classList?.contains('disabled') &&
			!btn.classList?.contains('hidden')
		) {
			const txt = (btn.textContent || '').trim();
			if (btn.link === 'ok' || /确定|确认|ok|发动|使用/i.test(txt)) {
				return btn;
			}
		}
	}

	const container = ui?.control || document.getElementById('dui-controls');
	if (!container) return null;
	const buttons = [...container.querySelectorAll('.control')].filter(btn => {
		if (btn.classList?.contains('disabled')) return false;
		if (btn.classList?.contains('hidden')) return false;
		if (btn.style?.display === 'none') return false;
		return true;
	});
	return buttons.find(btn => /^(确定|确认|发动|使用)$/.test((btn.textContent || '').trim())) || null;
}

/**
 * 当前是否已经满足出牌/响应条件（存在可用确定按钮）
 * @returns {boolean}
 */
export function isConfirmReady() {
	return Boolean(findConfirmButton());
}

/**
 * 点击当前可用确定按钮并按开关播放手杀出牌音效
 * @param {boolean} [playSfx=true]
 * @returns {boolean}
 */
export function triggerConfirmPlay(playSfx = true) {
	const btn = findConfirmButton();
	if (!btn) return false;
	btn.click();
	if (playSfx && lib.config?.[`extension_${EXT_NAME}_bettersound`] !== false) {
		try {
			game.playAudio('..', 'extension', EXT_NAME, 'audio/GameShowCard');
		} catch {
			// 忽略音效播放异常
		}
	}
	return true;
}

/**
 * 读取当前事件的选牌数量范围 [min, max]
 * @returns {[number, number]}
 */
export function getEventSelectCardRange() {
	const sel = _status.event?.selectCard;
	if (sel === undefined) return [1, 1];
	if (typeof sel === 'number') return [sel, sel];
	if (Array.isArray(sel)) {
		const min = Number(sel[0]);
		const max = Number(sel[1]);
		return [Number.isFinite(min) ? min : 1, Number.isFinite(max) ? max : 1];
	}
	if (typeof sel === 'function') {
		try {
			const res = sel();
			if (typeof res === 'number') return [res, res];
			if (Array.isArray(res)) {
				const min = Number(res[0]);
				const max = Number(res[1]);
				return [Number.isFinite(min) ? min : 1, Number.isFinite(max) ? max : 1];
			}
		} catch {
			return [1, 1];
		}
	}
	return [1, 1];
}

/**
 * 是否为弃牌或多选牌阶段（支持横划批量选牌）
 * @returns {boolean}
 */
export function isMultiCardSelectEvent() {
	const ev = _status.event;
	if (!ev || ev.player !== game.me) return false;
	if (ev.name === 'chooseToDiscard') return true;
	const [, max] = getEventSelectCardRange();
	return max > 1 || max === -1;
}

/**
 * 是否为单张快捷出牌/响应事件（支持双击直接确认）
 * @returns {boolean}
 */
export function isSingleCardQuickPlayEvent() {
	const ev = _status.event;
	if (!ev || ev.player !== game.me) return false;
	if (isMultiCardSelectEvent()) return false;
	return (
		ev.name === 'chooseToUse' ||
		ev.name === 'chooseToRespond' ||
		ev.name === 'chooseCard' ||
		ev.name === 'chooseToDiscard'
	);
}

/**
 * 初始化手杀双击快捷出牌监听（幂等）
 */
export function initShoushaHandFeel() {
	if (window.__shoushaHandFeelBound) return;
	window.__shoushaHandFeelBound = true;

	let lastClick = { card: null, time: 0 };

	document.addEventListener(
		'click',
		ev => {
			if (window.inSplash) return;
			if (_status.dragged) {
				lastClick = { card: null, time: 0 };
				return;
			}
			if (lib.config?.[`extension_${EXT_NAME}_doubleClickPlay`] === false) {
				lastClick = { card: null, time: 0 };
				return;
			}

			const card = ev.target?.closest?.('#handcards1 > .card');
			if (!card) {
				lastClick = { card: null, time: 0 };
				return;
			}

			const now = performance.now();
			const isDoubleSame =
				lastClick.card === card && now - lastClick.time <= DOUBLE_CLICK_MS;

			if (
				isDoubleSame &&
				card.classList.contains('selected') &&
				isSingleCardQuickPlayEvent() &&
				isConfirmReady()
			) {
				ev.preventDefault();
				ev.stopPropagation();
				lastClick = { card: null, time: 0 };
				triggerConfirmPlay(true);
				return;
			}

			if (!card.classList.contains('selected') && card.classList.contains('selectable')) {
				lastClick = { card, time: now };
			} else {
				lastClick = { card: null, time: 0 };
			}
		},
		true,
	);
}
