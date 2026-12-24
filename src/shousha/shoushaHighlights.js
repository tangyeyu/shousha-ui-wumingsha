// shoushaHighlights.js — 手杀原版连杀与高光播报特效模块
// 铁律：ESM 内注册的非无名杀核心技能必须使用 async content(event, trigger, player)
import { lib, game, _status } from 'noname';
import { getEffectiveVolume, onAudioChange } from './shoushaAudio.js';

const EXT_NAME = '手杀原版UI';
const ENABLE_KEY = `extension_${EXT_NAME}_highlightBanner`;
const MAX_QUEUE = 3;
const SHOW_DURATION_MS = 2100;
const RESCUE_COOLDOWN_MS = 6000;

const KILL_STREAKS = [
	null,
	{ title: '一破 · 卧龙出山', audio: 'a_yipo.mp3', theme: 'kill', prio: 10 },
	{ title: '双连 · 一战成名', audio: 'a_shuanglian.mp3', theme: 'kill', prio: 20 },
	{ title: '三连 · 举世皆惊', audio: 'a_sanlian.mp3', theme: 'kill-epic', prio: 30 },
	{ title: '四连 · 天下无敌', audio: 'a_silian.mp3', theme: 'kill-epic', prio: 40 },
	{ title: '五连 · 诛天灭地', audio: 'a_wulian.mp3', theme: 'kill-legend', prio: 50 },
	{ title: '六连 · 诛天灭地', audio: 'a_liulian.mp3', theme: 'kill-legend', prio: 55 },
	{ title: '七连 · 诛天灭地', audio: 'a_qilian.mp3', theme: 'kill-legend', prio: 60 },
];

let bannerEl = null;
let titleEl = null;
let lineEl = null;
let subEl = null;
let currentAudio = null;
let hideTimer = null;
let nextTimer = null;
let isShowing = false;
let initialized = false;

const queue = [];
const killCountsByTurn = new Map();
let lastTurnKey = '';
const lastRescueAt = new Map();

function getExtBase() {
	return window.decadeUIPath || `${lib.assetURL}extension/${EXT_NAME}/`;
}

function getHeroName(player) {
	if (!player) return '无名武将';
	const id = player.name || player.name1 || '';
	return lib.translate?.[id] || id || '武将';
}

function stopCurrentAudio() {
	if (!currentAudio) return;
	try {
		currentAudio.pause();
		currentAudio.src = '';
	} catch {
		// 忽略停止异常
	}
	currentAudio = null;
}

onAudioChange(() => {
	if (!currentAudio) return;
	const vol = Math.max(0, Math.min(1, getEffectiveVolume('sfx') * 0.9));
	currentAudio.volume = vol;
	currentAudio.muted = vol <= 0.001;
});

function playHighlightAudio(fileName) {
	if (!fileName) return;
	const vol = Math.max(0, Math.min(1, getEffectiveVolume('sfx') * 0.9));
	if (vol <= 0.001) return;
	stopCurrentAudio();
	try {
		const audio = new Audio(`${getExtBase()}assets/highlights/audio/${fileName}`);
		audio.volume = vol;
		currentAudio = audio;
		const cleanup = () => {
			if (currentAudio === audio) currentAudio = null;
		};
		audio.addEventListener('ended', cleanup, { once: true });
		audio.addEventListener('error', cleanup, { once: true });
		audio.play().catch(cleanup);
	} catch {
		// 静默忽略播放异常
	}
}

function ensureBannerEl() {
	if (bannerEl && bannerEl.parentNode) return bannerEl;
	bannerEl = document.createElement('div');
	bannerEl.id = 'shousha-highlight-banner';
	titleEl = document.createElement('div');
	titleEl.className = 'shousha-hb-title';
	lineEl = document.createElement('div');
	lineEl.className = 'shousha-hb-line';
	subEl = document.createElement('div');
	subEl.className = 'shousha-hb-sub';
	bannerEl.append(titleEl, lineEl, subEl);
	document.body.appendChild(bannerEl);
	return bannerEl;
}

function clearHighlightQueue() {
	queue.length = 0;
	if (hideTimer) {
		clearTimeout(hideTimer);
		hideTimer = null;
	}
	if (nextTimer) {
		clearTimeout(nextTimer);
		nextTimer = null;
	}
	isShowing = false;
	stopCurrentAudio();
	if (bannerEl) {
		bannerEl.classList.remove('is-show');
	}
}

function pumpQueue() {
	if (isShowing || queue.length === 0) return;
	const item = queue.shift();
	if (!item) return;

	isShowing = true;
	const el = ensureBannerEl();
	el.className = `is-theme-${item.theme || 'kill'}`;
	titleEl.textContent = item.title;
	subEl.textContent = item.sub || '';
	playHighlightAudio(item.audio);

	requestAnimationFrame(() => {
		el.classList.add('is-show');
	});

	hideTimer = setTimeout(() => {
		hideTimer = null;
		el.classList.remove('is-show');
		nextTimer = setTimeout(() => {
			nextTimer = null;
			isShowing = false;
			pumpQueue();
		}, 220);
	}, SHOW_DURATION_MS);
}

function enqueueHighlight(item) {
	if (!item || lib.config?.[ENABLE_KEY] === false) return;
	if (queue.length >= MAX_QUEUE) {
		let minIdx = 0;
		for (let i = 1; i < queue.length; i++) {
			if ((queue[i].prio || 0) < (queue[minIdx].prio || 0)) {
				minIdx = i;
			}
		}
		if ((item.prio || 0) <= (queue[minIdx].prio || 0)) return;
		queue.splice(minIdx, 1);
	}
	queue.push(item);
	pumpQueue();
}

function getTurnKey() {
	const phasePlayer = _status.currentPhase?.playerid || _status.currentPhase?.name || '';
	return `${game.roundNumber || 0}:${phasePlayer}`;
}

export function initShoushaHighlights() {
	if (initialized) return;
	initialized = true;

	if (!lib.skill._shousha_highlight_banner) {
		lib.skill._shousha_highlight_banner = {
			trigger: { global: ['dieAfter', 'damageEnd', 'recoverEnd'] },
			forced: true,
			popup: false,
			silent: true,
			firstDo: true,
			priority: -50,
			filter(_event, player) {
				if (lib.config?.[ENABLE_KEY] === false) return false;
				return player === game.players?.[0];
			},
			async content(_event, trigger) {
				if (!trigger) return;
				const evName = trigger.name;

				if (evName === 'dieAfter') {
					const killer = trigger.source;
					if (!killer || killer === trigger.player) return;
					const tKey = getTurnKey();
					if (tKey !== lastTurnKey) {
						killCountsByTurn.clear();
						lastTurnKey = tKey;
					}
					const killerKey = String(killer.playerid || killer.name || 'unknown');
					const streak = (killCountsByTurn.get(killerKey) || 0) + 1;
					killCountsByTurn.set(killerKey, streak);

					const info = KILL_STREAKS[Math.min(streak, KILL_STREAKS.length - 1)];
					if (info) {
						enqueueHighlight({
							title: info.title,
							sub: `${getHeroName(killer)} 击破敌将`,
							audio: info.audio,
							theme: info.theme,
							prio: info.prio,
						});
					}
					return;
				}

				if (evName === 'damageEnd') {
					const num = Number(trigger.num) || 0;
					if (num < 3 || !trigger.source) return;
					const actorName = getHeroName(trigger.source);
					if (num >= 4) {
						enqueueHighlight({
							title: '万军取首',
							sub: `${actorName} 单次造成 ${num} 点巨额伤害`,
							audio: 'wanjunqushou.mp3',
							theme: 'burst',
							prio: 45,
						});
					} else {
						enqueueHighlight({
							title: '癫狂屠戮',
							sub: `${actorName} 单次造成 3 点伤害`,
							audio: 'diankuangtulu.mp3',
							theme: 'burst',
							prio: 35,
						});
					}
					return;
				}

				if (evName === 'recoverEnd') {
					const num = Number(trigger.num) || 0;
					const target = trigger.player;
					const source = trigger.source || target;
					if (num >= 3) {
						enqueueHighlight({
							title: '医术高超',
							sub: `${getHeroName(source)} 一次回复 ${num} 点体力`,
							audio: 'yishugaochao.mp3',
							theme: 'heal',
							prio: 28,
						});
						return;
					}
					const dyingParent = typeof trigger.getParent === 'function' ? trigger.getParent('dying') : null;
					if (dyingParent && source && target && source !== target) {
						const rKey = `${source.playerid || source.name}:${target.playerid || target.name}`;
						const now = performance.now();
						const prev = lastRescueAt.get(rKey) || 0;
						if (now - prev >= RESCUE_COOLDOWN_MS) {
							lastRescueAt.set(rKey, now);
							enqueueHighlight({
								title: '妙手回春',
								sub: `${getHeroName(source)} 妙手救回 ${getHeroName(target)}`,
								audio: 'miaoshouhuichun.mp3',
								theme: 'heal',
								prio: 22,
							});
						}
					}
				}
			},
		};
	}

	if (Array.isArray(lib.onover)) {
		lib.onover.push(() => {
			killCountsByTurn.clear();
			lastTurnKey = '';
			lastRescueAt.clear();
			clearHighlightQueue();
		});
	}
}
