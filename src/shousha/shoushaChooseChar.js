// shoushaChooseChar.js — 手杀原版选将界面增强模块（纯装饰与技能速览，不覆写任何模式选将逻辑）
import { lib, get, ui } from 'noname';
import { getEffectiveVolume, onAudioChange } from './shoushaAudio.js';
import { normalizeCharacterButton } from '../ui/outcropAvatar.js';

const EXT_NAME = '手杀原版UI';
const EXT_VERSION = '2.7.0';
const CSS_ID = 'shousha-choose-style';

let cachedHoverSfx = null;
let cachedSwapSfx = null;
let previewVoiceAudio = null;
let lastVoiceAt = 0;
let lastVoiceCharId = '';

function stopChooseCharVoice() {
	if (!previewVoiceAudio) return;
	try {
		previewVoiceAudio.pause();
		previewVoiceAudio.src = '';
	} catch {
		// 忽略停止异常
	}
	previewVoiceAudio = null;
}

onAudioChange(() => {
	if (!previewVoiceAudio) return;
	const v = Math.max(0, Math.min(1, getEffectiveVolume('voice')));
	previewVoiceAudio.volume = v;
	previewVoiceAudio.muted = v <= 0.001;
});

function ensureAudioExt(pathStr, ext = 'mp3') {
	if (/\.(mp3|ogg|wav|m4a)(\?|$)/i.test(pathStr)) return pathStr;
	return `${pathStr}.${ext}`;
}

function toSkillAudioUrl(rawFile) {
	if (!rawFile || typeof rawFile !== 'string') return '';
	const s = rawFile.trim();
	if (!s || s === 'false') return '';
	if (/^(https?:|data:|blob:)/.test(s)) return s;
	const base = lib.assetURL || '';
	if (s.startsWith('ext:')) {
		return `${base}extension/${ensureAudioExt(s.slice(4))}`;
	}
	if (s.startsWith('../')) {
		return `${base}${ensureAudioExt(s.replace(/^(\.\.\/)+/, ''))}`;
	}
	if (s.startsWith('audio/')) {
		return `${base}${ensureAudioExt(s)}`;
	}
	if (s.startsWith('skill/')) {
		return `${base}audio/${ensureAudioExt(s)}`;
	}
	return `${base}audio/skill/${ensureAudioExt(s)}`;
}

function resolveFirstSkillVoiceUrl(charId) {
	if (!charId || !lib.character?.[charId]) return null;
	let info;
	try {
		info = get.character(charId);
	} catch {
		info = lib.character[charId];
	}
	const rawSkills = Array.isArray(info?.[3])
		? info[3]
		: (Array.isArray(info?.skills) ? info.skills : []);
	const skills = rawSkills.filter(sid => typeof sid === 'string' && sid && !sid.startsWith('_'));
	if (skills.length === 0) return null;

	const toPair = url => {
		if (!url) return null;
		const fallbackOggUrl = /\.mp3(\?|$)/i.test(url) ? url.replace(/\.mp3(\?|$)/i, '.ogg$1') : '';
		return { primaryUrl: url, fallbackOggUrl };
	};

	for (const sid of skills) {
		if (lib.skill?.[sid] && get?.Audio?.skill) {
			try {
				const res = get.Audio.skill({ skill: sid, player: charId });
				const list = Array.isArray(res?.audioList) ? res.audioList : [];
				const first = list.find(item => item && typeof item.file === 'string' && item.file.trim());
				if (first) {
					const pair = toPair(toSkillAudioUrl(first.file));
					if (pair) return pair;
				}
			} catch {
				// 回退至静态 audio 字段解析
			}
		}

		const skInfo = lib.skill?.[sid];
		const spec = (skInfo?.audioname2 && skInfo.audioname2[charId] !== undefined)
			? skInfo.audioname2[charId]
			: skInfo?.audio;
		if (spec === false) continue;

		if (typeof spec === 'string' && spec.trim()) {
			const str = spec.trim();
			const colonMatch = str.match(/^(?:(.+):)?(true|\d+)(?::([a-z0-9]+))?$/i);
			if (colonMatch) {
				const [, pathPart, numPart, extPart] = colonMatch;
				const ext = extPart || 'mp3';
				const prefix = pathPart ? `${pathPart.replace(/\/$/, '')}/` : '';
				const stem = numPart === 'true' ? sid : `${sid}1`;
				return toPair(toSkillAudioUrl(`${prefix}${stem}.${ext}`));
			}
			if (!str.includes('/') && !str.includes(':') && !/\.(mp3|ogg|wav|m4a)$/i.test(str)) {
				return toPair(toSkillAudioUrl(`${str}1.mp3`));
			}
			return toPair(toSkillAudioUrl(str));
		}

		if (typeof spec === 'number' && spec > 0) {
			return toPair(toSkillAudioUrl(`${sid}1.mp3`));
		}

		if (spec === true) {
			return toPair(toSkillAudioUrl(`${sid}.mp3`));
		}

		if (Array.isArray(spec) && spec.length > 0) {
			const first = spec[0];
			if (typeof first === 'string' && first.trim()) {
				const ref = first.trim();
				if (ref.includes('/') || ref.includes(':') || /\.(mp3|ogg|wav|m4a)$/i.test(ref)) {
					return toPair(toSkillAudioUrl(ref));
				}
				return toPair(toSkillAudioUrl(`${ref}1.mp3`));
			}
		}

		// 未显式声明 audio 字段时兜底尝试 skillId1.mp3
		return toPair(toSkillAudioUrl(`${sid}1.mp3`));
	}
	return null;
}

function playChooseCharVoice(charId) {
	if (lib.config?.[`extension_${EXT_NAME}_chooseCharVoice`] === false) return;
	if (!charId) return;
	const vol = Math.max(0, Math.min(1, getEffectiveVolume('voice')));
	if (vol <= 0.001) return;

	const now = performance.now();
	if (now - lastVoiceAt < 420) return;
	if (charId === lastVoiceCharId && now - lastVoiceAt < 2000) return;

	const resolved = resolveFirstSkillVoiceUrl(charId);
	if (!resolved || !resolved.primaryUrl) return;

	lastVoiceAt = now;
	lastVoiceCharId = charId;
	stopChooseCharVoice();

	const tryPlay = (url, allowFallback) => {
		try {
			const audio = new Audio(url);
			audio.volume = vol;
			previewVoiceAudio = audio;
			const cleanup = () => {
				if (previewVoiceAudio === audio) previewVoiceAudio = null;
			};
			audio.addEventListener('ended', cleanup, { once: true });
			audio.addEventListener('error', () => {
				if (previewVoiceAudio !== audio) return;
				if (allowFallback && resolved.fallbackOggUrl) {
					tryPlay(resolved.fallbackOggUrl, false);
					return;
				}
				cleanup();
			}, { once: true });
			audio.play().catch(() => {
				if (previewVoiceAudio !== audio) return;
				if (allowFallback && resolved.fallbackOggUrl) {
					tryPlay(resolved.fallbackOggUrl, false);
					return;
				}
				cleanup();
			});
		} catch {
			// 静默忽略预览异常
		}
	};

	tryPlay(resolved.primaryUrl, true);
}

function getExtBase() {
	return window.decadeUIPath || `${lib.assetURL}extension/${EXT_NAME}/`;
}

function loadChooseStylesheet() {
	if (document.getElementById(CSS_ID)) return;
	const link = document.createElement('link');
	link.id = CSS_ID;
	link.rel = 'stylesheet';
	link.href = `${getExtBase()}src/shousha/shousha-choose.css?v=${EXT_VERSION}`;
	document.head.appendChild(link);
}

function playHoverSfx() {
	try {
		const v = Math.max(0, Math.min(1, getEffectiveVolume('sfx') * 0.3));
		if (v <= 0.001) return;
		if (!cachedHoverSfx) {
			cachedHoverSfx = new Audio(`${getExtBase()}assets/lobby/audio/TinyButton.mp3`);
		}
		cachedHoverSfx.volume = v;
		cachedHoverSfx.currentTime = 0;
		cachedHoverSfx.play().catch(() => {});
	} catch {
		// 忽略音效播放异常
	}
}

function playSwapSfx() {
	try {
		const v = Math.max(0, Math.min(1, getEffectiveVolume('sfx') * 0.65));
		if (v <= 0.001) return;
		if (!cachedSwapSfx) {
			cachedSwapSfx = new Audio(`${getExtBase()}assets/lobby/audio/Enter.mp3`);
		}
		cachedSwapSfx.volume = v;
		cachedSwapSfx.currentTime = 0;
		cachedSwapSfx.play().catch(() => {});
	} catch {
		// 忽略音效播放异常
	}
}

function stripHtmlTags(raw) {
	if (!raw || typeof raw !== 'string') return '';
	const tmp = document.createElement('div');
	tmp.innerHTML = raw;
	return (tmp.textContent || tmp.innerText || '').replace(/\s+/g, ' ').trim();
}

function getCharacterSummary(charId) {
	if (!charId || !lib.character?.[charId]) return null;
	let info;
	try {
		info = get.character(charId);
	} catch {
		info = lib.character[charId];
	}
	if (!info) return null;
	const name = lib.translate?.[charId] || charId;
	const group = lib.translate?.[info[1]] || info[1] || '';
	const hpVal = info[2];
	const hpText = hpVal !== undefined && hpVal !== null ? `${hpVal} 血` : '';
	const rawSkills = Array.isArray(info[3]) ? info[3] : [];
	const skills = rawSkills.map(sid => ({
		name: lib.translate?.[sid] || sid,
		desc: stripHtmlTags(lib.translate?.[`${sid}_info`] || ''),
	}));
	return { charId, name, group, hpText, skills };
}

function renderSkillBar(barEl, charId) {
	if (!barEl) return;
	barEl.textContent = '';

	const summary = getCharacterSummary(charId);
	if (!summary) {
		const empty = document.createElement('div');
		empty.className = 'shousha-choose-skillbar-empty';
		empty.textContent = '鼠标悬停或点击候选武将，查看技能详情';
		barEl.appendChild(empty);
		return;
	}

	const head = document.createElement('span');
	head.className = 'shousha-choose-skillbar-head';
	const meta = [summary.group, summary.hpText].filter(Boolean).join(' · ');
	head.textContent = meta ? `${summary.name}（${meta}）` : summary.name;
	barEl.appendChild(head);

	if (summary.skills.length === 0) {
		const noSk = document.createElement('span');
		noSk.className = 'shousha-choose-skill-desc';
		noSk.textContent = '白板武将（无技能）';
		barEl.appendChild(noSk);
		return;
	}

	for (const sk of summary.skills) {
		const item = document.createElement('span');
		item.className = 'shousha-choose-skill-item';

		const skName = document.createElement('span');
		skName.className = 'shousha-choose-skill-name';
		skName.textContent = `【${sk.name}】`;

		const skDesc = document.createElement('span');
		skDesc.className = 'shousha-choose-skill-desc';
		skDesc.textContent = sk.desc || '暂无技能描述';

		item.append(skName, skDesc);
		barEl.appendChild(item);
	}
}

function isFreeChooseDialog(dialogEl) {
	if (!dialogEl || !dialogEl.classList?.contains('dialog')) return false;
	return Boolean(
		dialogEl.classList.contains('scroll3') ||
		dialogEl.querySelector('.pointerspan, .extension-OL-system, .searcher'),
	);
}

function isChooseCharDialog(dialogEl, arenaEl) {
	if (!dialogEl || !dialogEl.classList?.contains('dialog')) return false;
	if (isFreeChooseDialog(dialogEl)) return true;
	const buttons = dialogEl.querySelectorAll('.button.character');
	if (buttons.length < 2) return false;
	if (arenaEl.classList.contains('choose-character')) return true;
	const caption = dialogEl.querySelector('.caption');
	const txt = (caption?.textContent || '').trim();
	return /选择(角色|武将|主公|副将|将领)/.test(txt);
}

function enhanceDialog(dialogEl, arenaEl) {
	if (!isChooseCharDialog(dialogEl, arenaEl)) return;

	const isFree = isFreeChooseDialog(dialogEl);
	const buttons = dialogEl.querySelectorAll('.button.character');
	// 对当前可见选将按钮立即执行立绘规范化，防止第三方扩展 1:1.83 原画被底层剪影遮挡
	for (const btn of buttons) {
		if (!btn.classList.contains('nodisplay') && btn.offsetParent !== null) {
			normalizeCharacterButton(btn);
		}
	}
	if (isFree) {
		dialogEl.classList.remove('shousha-choose-dialog', 'is-compact');
		dialogEl.classList.add('shousha-freechoose-dialog');
		const oldTimer = dialogEl.querySelector(':scope > .shousha-choose-timer');
		if (oldTimer) oldTimer.remove();
	} else {
		dialogEl.classList.remove('shousha-freechoose-dialog');
		dialogEl.classList.add('shousha-choose-dialog');
		dialogEl.classList.toggle('is-compact', buttons.length >= 7);
	}

	if (dialogEl.dataset.shoushaChooseEnhanced === '1') {
		return;
	}
	dialogEl.dataset.shoushaChooseEnhanced = '1';

	// 1. 装饰性倒计时进度条（仅普通选将显示，自由选将不显示）
	if (!isFree) {
		const timer = document.createElement('div');
		timer.className = 'shousha-choose-timer';
		const fill = document.createElement('div');
		fill.className = 'shousha-choose-timer-fill';
		timer.appendChild(fill);
		dialogEl.appendChild(timer);
	}

	// 2. 实时技能速览栏
	const skillBar = document.createElement('div');
	skillBar.className = 'shousha-choose-skillbar';
	dialogEl.appendChild(skillBar);

	const firstCharId = buttons[0]?.dataset?.charId || buttons[0]?.link || '';
	renderSkillBar(skillBar, firstCharId);

	// 3. 事件委托：悬停 / 点击 / 点击「切换」后同步更新技能速览
	const resolveCharFromEvent = ev => {
		const btn = ev.target?.closest?.('.button.character');
		if (!btn || !dialogEl.contains(btn)) return null;
		return btn.dataset?.charId || btn.link || null;
	};

	dialogEl.addEventListener('mouseover', ev => {
		const cid = resolveCharFromEvent(ev);
		if (cid) renderSkillBar(skillBar, cid);
	});

	dialogEl.addEventListener('click', ev => {
		const target = ev.target;
		if (target?.classList?.contains?.('replaceButton')) {
			playHoverSfx();
			setTimeout(() => {
				const btn = target.closest?.('.button.character');
				const cid = btn?.dataset?.charId || btn?.link || null;
				if (cid) {
					renderSkillBar(skillBar, cid);
					playChooseCharVoice(cid);
				}
			}, 20);
			return;
		}
		const cid = resolveCharFromEvent(ev);
		if (cid) {
			playHoverSfx();
			renderSkillBar(skillBar, cid);
			playChooseCharVoice(cid);
		}
	});
}

function scanArena() {
	const arenaEl = ui?.arena || document.getElementById('arena');
	if (!arenaEl) return;
	const dialogs = arenaEl.querySelectorAll(':scope > .dialog');
	for (const d of dialogs) {
		enhanceDialog(d, arenaEl);
	}
	if (
		!arenaEl.classList.contains('choose-character') &&
		!arenaEl.querySelector(':scope > .dialog.shousha-choose-dialog, :scope > .dialog.shousha-freechoose-dialog')
	) {
		stopChooseCharVoice();
	}
}

export function initShoushaChooseChar() {
	if (lib.config?.[`extension_${EXT_NAME}_chooseCharEnhance`] === false) return;
	loadChooseStylesheet();

	const tryAttach = () => {
		const arenaEl = ui?.arena || document.getElementById('arena');
		if (!arenaEl) {
			setTimeout(tryAttach, 200);
			return;
		}
		if (arenaEl.dataset.shoushaChooseObserver === '1') return;
		arenaEl.dataset.shoushaChooseObserver = '1';

		let rafPending = false;
		const observer = new MutationObserver(() => {
			if (rafPending) return;
			rafPending = true;
			requestAnimationFrame(() => {
				rafPending = false;
				scanArena();
			});
		});
		observer.observe(arenaEl, {
			childList: true,
			subtree: false,
			attributes: true,
			attributeFilter: ['class'],
		});
		scanArena();

		// 选将阶段点击「换将 / 自由选将」控制按钮时播放手杀清脆提示音
		if (!arenaEl.dataset.shoushaSwapSfxBound) {
			arenaEl.dataset.shoushaSwapSfxBound = '1';
			arenaEl.addEventListener('click', ev => {
				if (!arenaEl.classList.contains('choose-character')) return;
				const ctrl = ev.target?.closest?.('#dui-controls .control');
				if (!ctrl) return;
				const txt = (ctrl.textContent || '').trim();
				if (/换将|自由选将/.test(txt)) {
					playSwapSfx();
				}
			}, { passive: true });
		}
	};

	tryAttach();
}
