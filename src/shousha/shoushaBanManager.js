// shoushaBanManager.js — 手杀原版UI「禁用武将包 & 禁用武将」全局管理模块
// 特点：
//   1. 持久化存储于扩展独立配置键（bannedPacks / bannedChars），单文件夹跨版本即插即用
//   2. 通过幂等包裹 lib.filter.characterDisabled 实现全模式（身份/排位/斗地主/国战/单挑/AI选将/自由选将）即时生效
//   3. 自动同步 lib.config.banned / lib.config.characters，避免禁用包仍出现在将池中
import { lib, game } from 'noname';

const EXT_NAME = '手杀原版UI';
const BANNED_PACKS_KEY = `extension_${EXT_NAME}_bannedPacks`;
const BANNED_CHARS_KEY = `extension_${EXT_NAME}_bannedChars`;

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

export function getBanCounts() {
	return {
		packCount: getBannedPacks().length,
		charCount: getBannedChars().length,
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

export function clearAllBans() {
	const clearedPacks = getBannedPacks().length;
	const clearedChars = getBannedChars().length;
	saveCfg(BANNED_PACKS_KEY, []);
	saveCfg(BANNED_CHARS_KEY, []);
	syncNativeBannedList(new Set());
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
		}
		return orig.call(this, name, _characters, ...options);
	};
	wrapped.__shoushaBanWrapped = true;
	lib.filter.characterDisabled = wrapped;
}
