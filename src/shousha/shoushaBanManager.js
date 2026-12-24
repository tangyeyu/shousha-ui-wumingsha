// shoushaBanManager.js — 手杀原版UI「禁用武将包 & 禁用武将」全局管理模块
// 特点：
//   1. 持久化存储于扩展独立配置键（bannedPacks / bannedChars），单文件夹跨版本即插即用
//   2. 通过幂等包裹 lib.filter.characterDisabled 实现全模式（身份/排位/斗地主/国战/单挑/AI选将/自由选将）即时生效
//   3. 自动同步 lib.config.banned / lib.config.characters，避免禁用包仍出现在将池中
import { lib, game } from 'noname';

const EXT_NAME = '手杀原版UI';
const BANNED_PACKS_KEY = `extension_${EXT_NAME}_bannedPacks`;
const BANNED_CHARS_KEY = `extension_${EXT_NAME}_bannedChars`;
const BAN_SEX_KEY = `extension_${EXT_NAME}_banSexFilter`;
const BAN_PRESETS_KEY = `extension_${EXT_NAME}_banPresets`;
const MAX_PRESETS = 8;

const VALID_SEX_FILTERS = new Set(['none', 'male', 'female']);

const SHOUSHA_NON_CORE_OFFICIAL_PACKS = [
	'old', 'diy', 'key', 'tw', 'collab', 'offline', 'gujian', 'gwent',
	'hearth', 'mtg', 'ow', 'swd', 'xianjian', 'yxs', 'ddd', 'jiange',
	'xiake', 'zhuogui', 'rank',
];

let charToPackCache = null;
let lastPackFingerprint = '';
const managedBannedChars = new Set();

function saveCfg(key, value) {
	try {
		if (game && typeof game.saveConfig === 'function') {
			game.saveConfig(key, value);
		}
		if (lib?.config) {
			lib.config[key] = value;
		}
	} catch {
		// 忽略配置写入异常
	}
}

function readUniqueList(key) {
	const raw = lib?.config?.[key];
	if (!Array.isArray(raw)) return [];
	const seen = new Set();
	const out = [];
	for (const item of raw) {
		if (typeof item !== 'string') continue;
		const id = item.trim();
		if (!id || seen.has(id)) continue;
		seen.add(id);
		out.push(id);
	}
	return out;
}

export function getBannedPacks() {
	return readUniqueList(BANNED_PACKS_KEY);
}

export function getBannedChars() {
	return readUniqueList(BANNED_CHARS_KEY);
}

export function getSexFilter() {
	const raw = lib?.config?.[BAN_SEX_KEY];
	return VALID_SEX_FILTERS.has(raw) ? raw : 'none';
}

export function setSexFilter(val) {
	const next = VALID_SEX_FILTERS.has(val) ? val : 'none';
	saveCfg(BAN_SEX_KEY, next);
	return next;
}

export function getCharSex(charId) {
	if (!charId) return '';
	const info = lib?.character?.[charId];
	if (!info) return '';
	if (Array.isArray(info)) return typeof info[0] === 'string' ? info[0] : '';
	if (typeof info === 'object' && typeof info.sex === 'string') return info.sex;
	return '';
}

function isBlockedBySexFilter(charId) {
	const filter = getSexFilter();
	if (filter === 'none') return false;
	const sex = getCharSex(charId);
	if (!sex || sex === 'double') return false;
	return sex !== filter;
}

export function getBanCounts() {
	return {
		packCount: getBannedPacks().length,
		charCount: getBannedChars().length,
		sexFilter: getSexFilter(),
	};
}

export function isPackBanned(packId) {
	if (!packId) return false;
	return getBannedPacks().includes(packId);
}

export function isCharBanned(charId) {
	if (!charId) return false;
	return getBannedChars().includes(charId);
}

function buildPackFingerprint() {
	const p1 = lib?.characterPack && typeof lib.characterPack === 'object' ? Object.keys(lib.characterPack).length : 0;
	const p2 = lib?.imported?.character && typeof lib.imported.character === 'object' ? Object.keys(lib.imported.character).length : 0;
	return `${p1}:${p2}`;
}

export function getCharPackId(charId) {
	if (!charId) return '';
	const fp = buildPackFingerprint();
	if (!charToPackCache || fp !== lastPackFingerprint) {
		charToPackCache = new Map();
		lastPackFingerprint = fp;
		const ingest = (dict) => {
			if (!dict || typeof dict !== 'object') return;
			for (const [packId, packObj] of Object.entries(dict)) {
				const chars = packObj?.character;
				if (!chars || typeof chars !== 'object') continue;
				for (const cid of Object.keys(chars)) {
					if (!charToPackCache.has(cid)) {
						charToPackCache.set(cid, packId);
					}
				}
			}
		};
		ingest(lib?.imported?.character);
		ingest(lib?.characterPack);
	}
	return charToPackCache.get(charId) || '';
}

export function getCharBanReason(charId, explicitPackId = null) {
	if (isCharBanned(charId)) return 'char';
	const pid = explicitPackId || getCharPackId(charId);
	if (pid && isPackBanned(pid)) return 'pack';
	if (isBlockedBySexFilter(charId)) return 'sex';
	return false;
}

function syncNativeBannedList(nextCharSet) {
	if (!lib?.config) return;
	if (!Array.isArray(lib.config.banned)) {
		lib.config.banned = [];
	}
	// 先移除此前由本模块同步但现已解禁的武将
	for (const prev of [...managedBannedChars]) {
		if (!nextCharSet.has(prev)) {
			const idx = lib.config.banned.indexOf(prev);
			if (idx !== -1) lib.config.banned.splice(idx, 1);
			managedBannedChars.delete(prev);
		}
	}
	// 再同步新增禁用武将（不覆盖原生手动禁用列表）
	for (const cid of nextCharSet) {
		if (!lib.config.banned.includes(cid)) {
			lib.config.banned.push(cid);
			managedBannedChars.add(cid);
		}
	}
}

export function setPackBan(packId, banned) {
	if (!packId) return { banned: false, blockedLastPack: false };
	const list = getBannedPacks();
	const set = new Set(list);
	if (banned) {
		const activeChars = Array.isArray(lib?.config?.characters) ? lib.config.characters : [];
		if (activeChars.length === 1 && activeChars[0] === packId) {
			return { banned: false, blockedLastPack: true };
		}
		set.add(packId);
		saveCfg(BANNED_PACKS_KEY, [...set]);
		if (Array.isArray(lib?.config?.characters) && lib.config.characters.includes(packId) && lib.config.characters.length > 1) {
			saveCfg('characters', lib.config.characters.filter((id) => id !== packId));
		}
		return { banned: true, blockedLastPack: false };
	}

	set.delete(packId);
	saveCfg(BANNED_PACKS_KEY, [...set]);
	if (Array.isArray(lib?.config?.characters) && !lib.config.characters.includes(packId)) {
		const allKnown = [
			...(Array.isArray(lib?.config?.all?.characters) ? lib.config.all.characters : []),
			...(lib?.characterPack ? Object.keys(lib.characterPack) : []),
			...(lib?.imported?.character ? Object.keys(lib.imported.character) : []),
		];
		if (allKnown.includes(packId)) {
			saveCfg('characters', [...lib.config.characters, packId]);
		}
	}
	return { banned: false, blockedLastPack: false };
}

export function togglePackBan(packId) {
	return setPackBan(packId, !isPackBanned(packId));
}

export function setCharBan(charId, banned) {
	if (!charId) return false;
	const set = new Set(getBannedChars());
	if (banned) set.add(charId);
	else set.delete(charId);
	saveCfg(BANNED_CHARS_KEY, [...set]);
	syncNativeBannedList(set);
	return Boolean(banned);
}

export function toggleCharBan(charId) {
	return setCharBan(charId, !isCharBanned(charId));
}

export function batchSetCharsBan(charIds, banned) {
	if (!Array.isArray(charIds) || charIds.length === 0) return getBannedChars().length;
	const set = new Set(getBannedChars());
	for (const cid of charIds) {
		if (!cid || typeof cid !== 'string') continue;
		if (banned) set.add(cid);
		else set.delete(cid);
	}
	saveCfg(BANNED_CHARS_KEY, [...set]);
	syncNativeBannedList(set);
	return set.size;
}

export function getBanPresets() {
	const raw = lib?.config?.[BAN_PRESETS_KEY];
	if (!Array.isArray(raw)) return [];
	const out = [];
	for (const p of raw) {
		if (!p || typeof p !== 'object') continue;
		const id = typeof p.id === 'string' ? p.id.trim() : '';
		const name = typeof p.name === 'string' ? p.name.trim() : '';
		if (!id || !name) continue;
		out.push({
			id,
			name: name.slice(0, 20),
			bannedPacks: Array.isArray(p.bannedPacks) ? [...new Set(p.bannedPacks.filter(x => typeof x === 'string' && x.trim()))] : [],
			bannedChars: Array.isArray(p.bannedChars) ? [...new Set(p.bannedChars.filter(x => typeof x === 'string' && x.trim()))] : [],
			sexFilter: VALID_SEX_FILTERS.has(p.sexFilter) ? p.sexFilter : 'none',
		});
	}
	return out.slice(0, MAX_PRESETS);
}

export function saveBanPreset(rawName) {
	const presets = getBanPresets();
	const cleanName = typeof rawName === 'string' ? rawName.trim().slice(0, 16) : '';
	const name = cleanName || `方案 ${presets.length + 1}`;
	const snapshot = {
		bannedPacks: getBannedPacks(),
		bannedChars: getBannedChars(),
		sexFilter: getSexFilter(),
	};

	const existIdx = presets.findIndex(p => p.name === name);
	let saved;
	if (existIdx >= 0) {
		saved = { ...presets[existIdx], ...snapshot, name };
		presets[existIdx] = saved;
	} else {
		saved = {
			id: `preset_${Math.random().toString(36).slice(2, 9)}`,
			name,
			...snapshot,
		};
		presets.push(saved);
		if (presets.length > MAX_PRESETS) {
			presets.shift();
		}
	}
	saveCfg(BAN_PRESETS_KEY, presets);
	return saved;
}

export function deleteBanPreset(id) {
	if (!id) return false;
	const presets = getBanPresets();
	const next = presets.filter(p => p.id !== id);
	if (next.length === presets.length) return false;
	saveCfg(BAN_PRESETS_KEY, next);
	return true;
}

function syncActiveCharactersWithBannedPacks(nextBannedPackSet) {
	if (!Array.isArray(lib?.config?.characters)) return;
	const allKnown = [
		...(Array.isArray(lib?.config?.all?.characters) ? lib.config.all.characters : []),
		...(lib?.characterPack ? Object.keys(lib.characterPack) : []),
		...(lib?.imported?.character ? Object.keys(lib.imported.character) : []),
	];
	const uniqueKnown = [...new Set(allKnown)];
	const nextActive = uniqueKnown.filter(id => !nextBannedPackSet.has(id));
	if (nextActive.length > 0) {
		saveCfg('characters', nextActive);
	}
}

export function applyBanPreset(id) {
	if (!id) return null;
	const target = getBanPresets().find(p => p.id === id);
	if (!target) return null;

	const bannedPackSet = new Set(target.bannedPacks);
	// 防止预设禁用全部可用武将包
	const allKnown = [
		...(Array.isArray(lib?.config?.all?.characters) ? lib.config.all.characters : []),
		...(lib?.characterPack ? Object.keys(lib.characterPack) : []),
		...(lib?.imported?.character ? Object.keys(lib.imported.character) : []),
	];
	const uniqueKnown = [...new Set(allKnown)];
	if (uniqueKnown.length > 0) {
		const remain = uniqueKnown.filter(pid => !bannedPackSet.has(pid));
		if (remain.length === 0) {
			bannedPackSet.delete(uniqueKnown[0]);
		}
	}

	const finalPacks = [...bannedPackSet];
	saveCfg(BANNED_PACKS_KEY, finalPacks);
	saveCfg(BANNED_CHARS_KEY, [...target.bannedChars]);
	saveCfg(BAN_SEX_KEY, target.sexFilter);
	syncNativeBannedList(new Set(target.bannedChars));
	syncActiveCharactersWithBannedPacks(bannedPackSet);
	return { ...target, bannedPacks: finalPacks };
}

export function applyShoushaQualityPreset(availablePackIds = []) {
	const pool = Array.isArray(availablePackIds) && availablePackIds.length > 0
		? availablePackIds
		: [
			...(Array.isArray(lib?.config?.all?.characters) ? lib.config.all.characters : []),
			...(lib?.characterPack ? Object.keys(lib.characterPack) : []),
			...(lib?.imported?.character ? Object.keys(lib.imported.character) : []),
		];
	const uniquePool = [...new Set(pool.filter(x => typeof x === 'string' && x.trim()))];
	const nonCoreSet = new Set(SHOUSHA_NON_CORE_OFFICIAL_PACKS);
	const toBan = uniquePool.filter(pid => nonCoreSet.has(pid));

	// 保障至少保留 1 个启用包（优先保留非 nonCore 包）
	const nextBannedSet = new Set(toBan);
	const remaining = uniquePool.filter(pid => !nextBannedSet.has(pid));
	if (remaining.length === 0 && toBan.length > 0) {
		nextBannedSet.delete(toBan[0]);
	}

	const finalPacks = [...nextBannedSet];
	saveCfg(BANNED_PACKS_KEY, finalPacks);
	saveCfg(BAN_SEX_KEY, 'none');
	syncActiveCharactersWithBannedPacks(nextBannedSet);
	return { bannedPackCount: finalPacks.length };
}

export function clearAllBans() {
	const clearedPacks = getBannedPacks().length;
	const clearedChars = getBannedChars().length;
	saveCfg(BANNED_PACKS_KEY, []);
	saveCfg(BANNED_CHARS_KEY, []);
	saveCfg(BAN_SEX_KEY, 'none');
	syncNativeBannedList(new Set());
	syncActiveCharactersWithBannedPacks(new Set());
	return { clearedPacks, clearedChars };
}

export function installShoushaBanFilter() {
	// 启动时把持久化禁用武将同步至原生 lib.config.banned 内存列表
	syncNativeBannedList(new Set(getBannedChars()));

	if (!lib?.filter || typeof lib.filter.characterDisabled !== 'function') return;
	const orig = lib.filter.characterDisabled;
	if (orig.__shoushaBanWrapped) return;

	const wrapped = function (name, _characters, ...options) {
		if (typeof name === 'string' && name) {
			if (isCharBanned(name)) return true;
			const pid = getCharPackId(name);
			if (pid && isPackBanned(pid)) return true;
			if (isBlockedBySexFilter(name)) return true;
		}
		return orig.call(this, name, _characters, ...options);
	};
	wrapped.__shoushaBanWrapped = true;
	lib.filter.characterDisabled = wrapped;
}
