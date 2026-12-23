// shoushaAudio.js — 手杀原版UI 统一三通道音量控制模块（背景音乐 / 角色语音 / 卡牌与界面音效）
// 特点：
//   1. 零本体修改，通过幂等包装 game.playAudio / game.playSkillAudio / game.playBackgroundMusic 实现分通道实时控音
//   2. 独立持久化 0–100% 音量，并同步无名杀原生 volumn_background / volumn_audio 配置
//   3. 支持一键全局静音、试听与订阅回调（大厅 BGM / 图鉴试听即时联动）
import { lib, game, ui } from 'noname';

const EXT_NAME = '手杀原版UI';
const KEY_BGM = `extension_${EXT_NAME}_volBgm`;
const KEY_VOICE = `extension_${EXT_NAME}_volVoice`;
const KEY_SFX = `extension_${EXT_NAME}_volSfx`;
const KEY_MUTED = `extension_${EXT_NAME}_volMuted`;

const listeners = new Set();

function clampPercent(val, fallback = 100) {
	const num = Number(val);
	if (!Number.isFinite(num)) return fallback;
	return Math.max(0, Math.min(100, Math.round(num)));
}

function nativeToPercent(val, fallback = 100) {
	const num = Number(val);
	if (!Number.isFinite(num)) return fallback;
	return clampPercent((Math.max(0, Math.min(8, num)) / 8) * 100, fallback);
}

function percentToNative(pct) {
	return Math.max(0, Math.min(8, Math.round((clampPercent(pct, 0) / 100) * 8)));
}

function saveCfg(key, val) {
	try {
		if (game && typeof game.saveConfig === 'function') {
			game.saveConfig(key, val);
		}
		if (lib.config) {
			lib.config[key] = val;
		}
	} catch {
		// 忽略配置写入异常
	}
}

function notifyListeners() {
	const snapshot = getAudioState();
	for (const fn of listeners) {
		try {
			fn(snapshot);
		} catch {
			// 忽略单个监听回调异常
		}
	}
}

function syncNativeBackgroundAudio() {
	try {
		const bgmEl = ui?.backgroundMusic;
		if (!bgmEl) return;
		const eff = getEffectiveVolume('bgm');
		bgmEl.volume = eff;
		bgmEl.muted = eff <= 0.001;
	} catch {
		// 忽略背景音乐元素同步异常
	}
}

export function getAudioState() {
	const cfg = lib.config || {};
	const defaultBgm = nativeToPercent(cfg.volumn_background, 100);
	const defaultAudio = nativeToPercent(cfg.volumn_audio, 100);
	return {
		bgm: cfg[KEY_BGM] !== undefined ? clampPercent(cfg[KEY_BGM], defaultBgm) : defaultBgm,
		voice: cfg[KEY_VOICE] !== undefined ? clampPercent(cfg[KEY_VOICE], defaultAudio) : defaultAudio,
		sfx: cfg[KEY_SFX] !== undefined ? clampPercent(cfg[KEY_SFX], defaultAudio) : defaultAudio,
		muted: cfg[KEY_MUTED] === true,
	};
}

export function getEffectiveVolume(channel) {
	const st = getAudioState();
	if (st.muted) return 0;
	if (channel === 'bgm') return st.bgm / 100;
	if (channel === 'voice') return st.voice / 100;
	return st.sfx / 100;
}

export function setChannelVolume(channel, percent) {
	const val = clampPercent(percent, 100);
	const keyMap = { bgm: KEY_BGM, voice: KEY_VOICE, sfx: KEY_SFX };
	const key = keyMap[channel];
	if (!key) return getAudioState();

	saveCfg(key, val);
	if (val > 0 && lib.config?.[KEY_MUTED] === true) {
		saveCfg(KEY_MUTED, false);
	}

	const next = getAudioState();
	if (channel === 'bgm') {
		saveCfg('volumn_background', percentToNative(next.bgm));
	} else {
		saveCfg('volumn_audio', percentToNative(Math.max(next.voice, next.sfx)));
	}

	syncNativeBackgroundAudio();
	notifyListeners();
	return next;
}

export function setGlobalMuted(muted) {
	saveCfg(KEY_MUTED, Boolean(muted));
	syncNativeBackgroundAudio();
	notifyListeners();
	return getAudioState();
}

export function onAudioChange(fn) {
	if (typeof fn !== 'function') return () => {};
	listeners.add(fn);
	return () => {
		listeners.delete(fn);
	};
}

export function classifyAudioChannel(args) {
	let path = '';
	if (args.length === 1 && args[0] && typeof args[0] === 'object' && typeof args[0].path === 'string') {
		path = args[0].path;
	} else {
		path = args.filter(arg => typeof arg === 'string' || typeof arg === 'number').join('/');
	}
	if (!path) return 'sfx';
	if (/^(skill|die|voice)\//i.test(path) || /\/(audio\/)?(skill|die|voice)\//i.test(path)) {
		return 'voice';
	}
	if (
		(path.startsWith('ext:') || path.includes('extension/'))
		&& !path.includes(EXT_NAME)
		&& !/\/(effect|card|background)\//i.test(path)
	) {
		return 'voice';
	}
	return 'sfx';
}

export function installShoushaAudioMixer() {
	if (window.__shoushaAudioMixerInstalled) {
		syncNativeBackgroundAudio();
		return;
	}
	window.__shoushaAudioMixerInstalled = true;

	if (typeof game.playAudio === 'function') {
		const origPlayAudio = game.playAudio;
		game.playAudio = function (...args) {
			const el = origPlayAudio.apply(this, args);
			if (el && typeof el.volume === 'number') {
				const v = getEffectiveVolume(classifyAudioChannel(args));
				el.volume = v;
				el.muted = v <= 0.001;
			}
			return el;
		};
	}

	if (typeof game.playSkillAudio === 'function') {
		const origPlaySkillAudio = game.playSkillAudio;
		game.playSkillAudio = function (...args) {
			const el = origPlaySkillAudio.apply(this, args);
			if (el && typeof el.volume === 'number') {
				const v = getEffectiveVolume('voice');
				el.volume = v;
				el.muted = v <= 0.001;
			}
			return el;
		};
	}

	if (typeof game.playBackgroundMusic === 'function') {
		const origPlayBgm = game.playBackgroundMusic;
		game.playBackgroundMusic = function (...args) {
			const res = origPlayBgm.apply(this, args);
			syncNativeBackgroundAudio();
			return res;
		};
	}

	syncNativeBackgroundAudio();
}

export function playChannelPreview(channel) {
	const vol = getEffectiveVolume(channel);
	if (vol <= 0.001) return false;
	const extBase = window.decadeUIPath || `${lib.assetURL}extension/${EXT_NAME}/`;
	try {
		if (channel === 'sfx') {
			const a = new Audio(`${extBase}assets/lobby/audio/MidButton.mp3`);
			a.volume = Math.min(1, vol * 0.75);
			a.play().catch(() => {});
			return true;
		}
		if (channel === 'voice') {
			if (typeof game.playAudio === 'function' && ui?.window) {
				const el = game.playAudio('voice', 'male', 0);
				if (el && typeof el.volume === 'number') {
					el.volume = vol;
					el.muted = false;
				}
				return true;
			}
			const a = new Audio(`${extBase}assets/lobby/audio/Enter.mp3`);
			a.volume = Math.min(1, vol * 0.85);
			a.play().catch(() => {});
			return true;
		}
	} catch {
		// 忽略试听异常
	}
	return false;
}
