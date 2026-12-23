/**
 * 手牌手势交互模块：
 *   - 水平拖动理牌（出牌/单选阶段）
 *   - 上滑快捷出牌（松手自动出牌或选目标）
 *   - 横划批量选牌（弃牌/多选阶段）
 */

import { lib, game, ui, _status } from "noname";
import { isMultiCardSelectEvent, isConfirmReady, triggerConfirmPlay } from "../shousha/shoushaHandFeel.js";

const EXT_NAME = "手杀原版UI";
const DRAG_THRESHOLD = 5;
const PLAY_TRIGGER_DY = 48;
const SORT_TO_PLAY_DY = 56;
const DRAG_MODE = { NONE: null, SORT: "sort", PLAY: "play", SWEEP: "sweep" };

const isMobile = /(iPhone|iPod|Android|ios|iPad|Mobile)/i.test(navigator.userAgent);
const hasPointer = "PointerEvent" in window;
const evts = hasPointer
	? ["pointerdown", "pointermove", "pointerup"]
	: isMobile
		? ["touchstart", "touchmove", "touchend"]
		: ["mousedown", "mousemove", "mouseup"];
const cancelEvt = hasPointer ? "pointercancel" : isMobile ? "touchcancel" : null;

const state = {
	dragMode: DRAG_MODE.NONE,
	sourceNode: null,
	movedNode: null,
	startX: 0,
	startY: 0,
	lastClientX: 0,
	lastClientY: 0,
	initialTransform: { x: 0, y: 0, scale: 1 },
	originalPointerEvents: null,
	savedWaitingForDrag: null,
	playReady: false,
	sweepWantSelect: true,
	sweptCards: null,
};

let playHintEl = null;
let suppressNextClickUntil = 0;
let suppressClickBound = false;

const raf = fn => new Promise(r => requestAnimationFrame(() => r(fn())));
const getPoint = e => (hasPointer ? e : (e.touches?.[0] ?? e.changedTouches?.[0] ?? e));
const getCard = t => t?.closest?.(".card") ?? null;
const getZoom = () => Number(window.game?.documentZoom) || 1;
const isScrollable = () => {
	const container = ui?.handcards1Container;
	if (!container) return false;
	return container.classList.contains("scrollh") || getComputedStyle(container).overflowX === "scroll";
};

const isDragUpPlayEnabled = () => lib.config?.[`extension_${EXT_NAME}_dragUpPlay`] !== false;
const isSlideMultiSelectEnabled = () => lib.config?.[`extension_${EXT_NAME}_slideMultiSelect`] !== false;

function ensureSuppressClickListener() {
	if (suppressClickBound) return;
	suppressClickBound = true;
	document.addEventListener(
		"click",
		ev => {
			if (performance.now() <= suppressNextClickUntil) {
				ev.preventDefault();
				ev.stopPropagation();
				suppressNextClickUntil = 0;
			}
		},
		true
	);
}

function showPlayHint(text, active) {
	if (!ui?.arena) return;
	if (!playHintEl) {
		playHintEl = document.createElement("div");
		playHintEl.id = "shousha-drag-play-hint";
		ui.arena.appendChild(playHintEl);
	}
	playHintEl.textContent = text;
	playHintEl.classList.toggle("is-active", Boolean(active));
	playHintEl.classList.add("is-visible");
}

function hidePlayHint() {
	if (playHintEl) {
		playHintEl.classList.remove("is-visible", "is-active");
	}
}

/**
 * 同步读取元素变换信息（消除按下时的 1 帧 rAF 延迟）
 * @param {HTMLElement} el
 * @returns {{x: number, y: number, scale: number}}
 */
const getTransformSync = el => {
	if (Number.isFinite(el?.tx) && Number.isFinite(el?.ty)) {
		const s = Number.isFinite(el?.scale) ? el.scale : window.decadeUI?.boundsCaches?.hand?.cardScale || 1;
		return { x: el.tx, y: el.ty, scale: s };
	}
	try {
		const m = new DOMMatrixReadOnly(getComputedStyle(el).transform);
		return {
			x: Number.isFinite(m.m41) ? m.m41 : 0,
			y: Number.isFinite(m.m42) ? m.m42 : 0,
			scale: Number.isFinite(m.m11) && m.m11 > 0 ? m.m11 : 1,
		};
	} catch {
		return { x: 0, y: 0, scale: 1 };
	}
};

/**
 * 设置卡牌变换
 * @param {HTMLElement} card
 * @param {number} tx
 * @param {number} ty
 * @param {number} scale
 */
const setTransform = async (card, tx, ty, scale = card?.scale ?? 1) => {
	if (!card || !Number.isFinite(tx) || !Number.isFinite(ty)) return;
	await raf(() => {
		card.tx = tx;
		card.ty = ty;
		card.style.transform = card._transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
	});
};

/**
 * 清理拖拽状态
 * @param {boolean} skipLayout
 */
const cleanup = (skipLayout = false) => {
	hidePlayHint();
	const card = state.sourceNode;
	if (!card) return;

	if (state.dragMode === DRAG_MODE.SORT && !state.movedNode) {
		card.style.transform = `translate(${state.initialTransform.x}px, ${state.initialTransform.y}px) scale(${state.initialTransform.scale})`;
	} else if (state.dragMode === DRAG_MODE.PLAY && !state.playReady) {
		card.style.transform = card._transform || `translate(${state.initialTransform.x}px, ${state.initialTransform.y}px) scale(${state.initialTransform.scale})`;
	}

	card.classList.remove("shousha-dragging", "shousha-drag-play", "shousha-drag-play-ready");
	Object.assign(card.style, {
		transition: "",
		pointerEvents: state.originalPointerEvents ?? "",
		opacity: "",
		zIndex: "",
	});

	document.removeEventListener(evts[1], onMove);
	document.removeEventListener(evts[2], onEnd);
	if (cancelEvt) document.removeEventListener(cancelEvt, onEnd);
	window.removeEventListener("blur", onEnd);

	Object.assign(state, {
		sourceNode: null,
		movedNode: null,
		dragMode: DRAG_MODE.NONE,
		savedWaitingForDrag: null,
		playReady: false,
		sweptCards: null,
	});

	if (!skipLayout) requestAnimationFrame(() => window.decadeUI?.layout?.updateHand?.());
	_status.dragged = null;
};

/**
 * 切换单个手牌到划选目标状态
 * @param {HTMLElement} card
 */
function applySweepToCard(card) {
	if (!card || card.parentNode !== ui.handcards1) return;
	if (!state.sweptCards || state.sweptCards.has(card)) return;
	state.sweptCards.add(card);

	const isSelected = card.classList.contains("selected");
	if (state.sweepWantSelect) {
		if (!isSelected && card.classList.contains("selectable")) {
			card.click();
		}
	} else if (isSelected) {
		card.click();
	}
}

/**
 * 进入上滑出牌模式
 * @param {HTMLElement} card
 * @param {Event} e
 */
function enterPlayMode(card, e) {
	state.dragMode = DRAG_MODE.PLAY;
	state.playReady = false;
	e.preventDefault();
	e.stopPropagation();
	_status.mousedragging = _status.mousedragorigin = null;
	delete card._waitingfordrag;
	card.classList.remove("shousha-dragging");
	card.classList.add("shousha-drag-play");
	Object.assign(card.style, {
		pointerEvents: "none",
		transition: "none",
		opacity: "0.96",
		zIndex: "110",
	});
}

/**
 * 拖拽开始处理（同步读取transform，零启动延迟）
 * @param {Event} e
 */
const onStart = e => {
	if (!lib.config.enable_drag) return;
	if (e.button === 2) return;
	if (isScrollable()) return;
	if (state.sourceNode) cleanup(true);

	const card = getCard(e.target);
	if (!card || card.parentNode !== ui.handcards1) return;

	const { clientX, clientY } = getPoint(e);
	const t = getTransformSync(card);

	Object.assign(state, {
		sourceNode: card,
		startX: clientX,
		startY: clientY,
		lastClientX: clientX,
		lastClientY: clientY,
		initialTransform: { x: t.x, y: t.y, scale: t.scale },
		dragMode: DRAG_MODE.NONE,
		originalPointerEvents: getComputedStyle(card).pointerEvents,
		savedWaitingForDrag: card._waitingfordrag || { clientX, clientY },
		playReady: false,
		sweptCards: null,
	});

	card.scale = t.scale;
	delete card._waitingfordrag;

	document.addEventListener(evts[1], onMove, { passive: false });
	document.addEventListener(evts[2], onEnd, { passive: false });
	if (cancelEvt) document.addEventListener(cancelEvt, onEnd, { passive: false });
	window.addEventListener("blur", onEnd, { once: true });
};

/**
 * 拖拽移动处理
 * @param {Event} e
 */
const onMove = async e => {
	const card = state.sourceNode;
	if (!card) return;
	if (isScrollable()) return cleanup();

	const { clientX, clientY } = getPoint(e);
	state.lastClientX = clientX;
	state.lastClientY = clientY;
	const dx = clientX - state.startX;
	const dy = clientY - state.startY;
	const absDx = Math.abs(dx);
	const absDy = Math.abs(dy);
	const zoom = getZoom();
	const upDist = -dy / zoom;

	if (!state.dragMode) {
		if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;

		const isSelectableOrSelected = card.classList.contains("selectable") || card.classList.contains("selected");

		// 1. 上滑出牌（优先级最高，手感对标手杀）
		if (isDragUpPlayEnabled() && isSelectableOrSelected && dy < -8 && absDy > absDx * 1.15) {
			_status.dragged = true;
			enterPlayMode(card, e);
		}
		// 2. 弃牌/多选横划批量选牌
		else if (isSlideMultiSelectEnabled() && isSelectableOrSelected && isMultiCardSelectEvent() && absDx >= absDy) {
			_status.dragged = true;
			state.dragMode = DRAG_MODE.SWEEP;
			state.sweepWantSelect = !card.classList.contains("selected");
			state.sweptCards = new Set();
			e.preventDefault();
			e.stopPropagation();
			_status.mousedragging = _status.mousedragorigin = null;
			delete card._waitingfordrag;
			applySweepToCard(card);
		}
		// 3. 纵向向下或其他方向：放行给本体
		else if (absDy > absDx) {
			if (state.savedWaitingForDrag) card._waitingfordrag = state.savedWaitingForDrag;
			return cleanup(true);
		}
		// 4. 水平拖拽理牌
		else {
			if (game.me?.hasSkillTag("noSortCard")) {
				if (state.savedWaitingForDrag) card._waitingfordrag = state.savedWaitingForDrag;
				return cleanup(true);
			}
			_status.dragged = true;
			state.dragMode = DRAG_MODE.SORT;
			e.preventDefault();
			e.stopPropagation();
			_status.mousedragging = _status.mousedragorigin = null;
			delete card._waitingfordrag;
			card.classList.add("shousha-dragging");
			Object.assign(card.style, {
				pointerEvents: "none",
				transition: "none",
				opacity: "0.94",
				zIndex: "99",
			});
		}
	}

	if (state.dragMode === DRAG_MODE.PLAY) {
		e.preventDefault();
		e.stopPropagation();
		const tx = state.initialTransform.x + (dx * 0.35) / zoom;
		const ty = state.initialTransform.y + Math.min(8, dy / zoom);
		card.style.transform = `translate(${tx}px, ${ty}px) scale(${card.scale * 1.04})`;

		const ready = upDist >= PLAY_TRIGGER_DY;
		state.playReady = ready;
		card.classList.toggle("shousha-drag-play-ready", ready);
		if (ready) {
			const canDirect = card.classList.contains("selected") && isConfirmReady();
			showPlayHint(canDirect ? "↑ 松手出牌" : "↑ 松手出牌 / 选目标", true);
		} else {
			hidePlayHint();
		}
		return;
	}

	if (state.dragMode === DRAG_MODE.SWEEP) {
		e.preventDefault();
		e.stopPropagation();
		const hit = getCard(document.elementFromPoint(clientX, clientY));
		if (hit && hit.parentNode === ui.handcards1) {
			applySweepToCard(hit);
		}
		return;
	}

	if (state.dragMode === DRAG_MODE.SORT) {
		const isSelectableOrSelected = card.classList.contains("selectable") || card.classList.contains("selected");
		// 理牌中途明显上滑时平滑转入上滑出牌
		if (upDist > SORT_TO_PLAY_DY && isDragUpPlayEnabled() && isSelectableOrSelected) {
			enterPlayMode(card, e);
			const tx = state.initialTransform.x + (dx * 0.35) / zoom;
			const ty = state.initialTransform.y + dy / zoom;
			card.style.transform = `translate(${tx}px, ${ty}px) scale(${card.scale * 1.04})`;
			state.playReady = true;
			card.classList.add("shousha-drag-play-ready");
			showPlayHint("↑ 松手出牌 / 选目标", true);
			return;
		}

		e.preventDefault();
		e.stopPropagation();

		card.style.transform = `translate(${state.initialTransform.x + dx / zoom}px, ${state.initialTransform.y - 8}px) scale(${card.scale * 1.03})`;

		const target = getCard(document.elementFromPoint(clientX, clientY));
		if (target && target !== card && target.parentNode === ui.handcards1 && state.movedNode !== target) {
			state.movedNode = target;
			await swapCards(card, target);
		}
	}
};

/**
 * 交换两张卡牌位置
 * @param {HTMLElement} src
 * @param {HTMLElement} tgt
 */
const swapCards = async (src, tgt) => {
	const container = ui.handcards1;
	const children = Array.from(container.childNodes);
	const srcIdx = children.indexOf(src);
	const tgtIdx = children.indexOf(tgt);
	if (srcIdx === -1 || tgtIdx === -1) return;

	const scale = window.decadeUI?.boundsCaches?.hand?.cardScale ?? 1;
	const moveLeft = srcIdx > tgtIdx;

	container.insertBefore(src, moveLeft ? tgt : tgt.nextSibling);

	const srcTx = Number.isFinite(src.tx) ? src.tx : state.initialTransform.x;
	await setTransform(src, tgt.tx, state.initialTransform.y, scale);
	await setTransform(tgt, srcTx, tgt.ty, scale);

	const [start, end] = moveLeft ? [tgtIdx + 1, srcIdx] : [srcIdx, tgtIdx - 1];
	const updated = Array.from(container.childNodes);

	await Promise.all(
		updated.slice(start, end + 1).map(async c => {
			if (!c || c === src || c.tx === undefined) return;
			const neighbor = children[children.indexOf(c) + (moveLeft ? -1 : 1)];
			if (neighbor) await setTransform(c, neighbor.tx, c.ty, scale);
		})
	);

	requestAnimationFrame(() => window.decadeUI?.layout?.updateHand?.());
};

/**
 * 拖拽结束处理
 * @param {Event} e
 */
const onEnd = e => {
	const mode = state.dragMode;
	const card = state.sourceNode;

	if (mode === DRAG_MODE.PLAY) {
		e?.preventDefault?.();
		e?.stopPropagation?.();
		e?.stopImmediatePropagation?.();
		const shouldPlay = state.playReady && card;
		_status.mousedragging = _status.mousedragorigin = null;
		_status.mouseleft = false;
		_status.clicked = true;
		suppressNextClickUntil = performance.now() + 180;
		cleanup(false);

		if (shouldPlay) {
			if (!card.classList.contains("selected") && card.classList.contains("selectable")) {
				// 临时放行程序化点击
				suppressNextClickUntil = 0;
				card.click();
				suppressNextClickUntil = performance.now() + 120;
			}
			requestAnimationFrame(() => {
				if (isConfirmReady()) {
					triggerConfirmPlay(true);
				}
			});
		}
		return;
	}

	if (mode === DRAG_MODE.SWEEP) {
		e?.preventDefault?.();
		e?.stopPropagation?.();
		e?.stopImmediatePropagation?.();
		_status.mousedragging = _status.mousedragorigin = null;
		_status.mouseleft = false;
		_status.clicked = true;
		suppressNextClickUntil = performance.now() + 180;
		cleanup(false);
		return;
	}

	if (mode === DRAG_MODE.SORT) {
		e?.preventDefault?.();
		e?.stopPropagation?.();
		e?.stopImmediatePropagation?.();
		_status.mousedragging = _status.mousedragorigin = null;
		_status.mouseleft = false;
		_status.clicked = true;
		if (card) {
			delete card._waitingfordrag;
			if (card.classList.contains("selected")) {
				card.classList.remove("selected");
				const idx = ui.selected.cards.indexOf(card);
				if (idx > -1) ui.selected.cards.splice(idx, 1);
				game.uncheck();
				game.check();
			}
		}
	}

	cleanup();
};

/**
 * 初始化拖拽与手势交互
 */
const init = async () => {
	if (!ui?.handcards1) return setTimeout(init, 1000);
	ensureSuppressClickListener();
	ui.handcards1.removeEventListener(evts[0], onStart);
	ui.handcards1.addEventListener(evts[0], onStart, { passive: false });
};

/**
 * 销毁拖拽与手势交互
 */
const destroy = () => {
	cleanup(true);
	ui?.handcards1?.removeEventListener(evts[0], onStart);
};

/**
 * 设置手牌拖拽排序与快捷手势功能
 */
export function setupCardDragSort() {
	const _decadeUI = window.decadeUI || {};
	window.decadeUI = _decadeUI;

	Object.assign(_decadeUI, { initCardDragSwap: init, destroyCardDragSwap: destroy });

	document.readyState === "complete" ? setTimeout(init, 1000) : window.addEventListener("load", () => setTimeout(init, 1000), { once: true });
}
