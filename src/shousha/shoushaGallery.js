// shoushaGallery.js — 手杀原版UI「武将图鉴 & 皮肤典藏」全屏模块
// 支持在大厅启动页与对局中查看全部 26 官方包 + 扩展包武将、内置于 assets/skins/ 的 728 张皮肤、技能详情与一键换肤
import { lib, game, get } from 'noname';
import { getEffectiveVolume, onAudioChange } from './shoushaAudio.js';
import {
	getBannedPacks,
	getBanCounts,
	isPackBanned,
	isCharBanned,
	getCharBanReason,
	togglePackBan,
	toggleCharBan,
	batchSetCharsBan,
	clearAllBans,
	getSexFilter,
	setSexFilter,
	getBanPresets,
	saveBanPreset,
	applyBanPreset,
	deleteBanPreset,
	applyShoushaQualityPreset,
	installShoushaBanFilter,
} from './shoushaBanManager.js';

const EXT_NAME = '手杀原版UI';
const HOST_ID = 'shousha-gallery-host';
const CHARS_PER_PAGE = 48;
const SKINS_PER_PAGE = 40;

function buildSkinRelPath(charId, file) {
	return `extension/${EXT_NAME}/assets/skins/${charId}/${file}`;
}

const SHOUSHA_CORE_PACKS = new Set([
	'standard', 'shenhua', 'extra', 'yijiang', 'refresh', 'sp',
	'sp2', 'newjiang', 'mobile', 'shiji', 'sb', 'bingshi',
]);

const ALL_OFFICIAL_PACKS = new Set([
	...SHOUSHA_CORE_PACKS,
	'onlyOL', 'yingbian', 'clan', 'huicui', 'xianding', 'tw',
	'collab', 'old', 'offline', 'jsrg', 'diy', 'key', 'sixiang',
	'sxrm', 'gujian', 'gwent', 'hearth', 'mtg', 'ow', 'swd',
	'xianjian', 'yxs', 'ddd', 'jiange', 'xiake', 'zhuogui', 'rank',
]);

const PACK_FALLBACK_NAMES = {
	standard: '标准',
	shenhua: '神话再临',
	extra: '经典神将',
	yijiang: '一将成名',
	refresh: '界限突破',
	sp: '璀璨星河',
	sp2: '系列专属',
	newjiang: '新一将成名',
	onlyOL: 'OL专属',
	yingbian: '文德武备',
	clan: '门阀士族',
	huicui: '群英荟萃',
	xianding: '限定专属',
	mobile: '移动版',
	shiji: '始计篇',
	sb: '谋攻篇',
	bingshi: '兵势篇',
	tw: '外服武将',
	collab: '联动卡',
	old: '怀旧',
	offline: '线下武将',
	jsrg: '江山如故',
	sxrm: '蚀心入魔',
	sixiang: '四象封印',
	diy: 'DIY',
	key: 'Key',
	tiandiguiyi: '天地归一',
	xingluochengjin: '星落成烬',
};

const GROUP_FILTERS = [
	{ id: 'all', label: '全部' },
	{ id: 'wei', label: '魏' },
	{ id: 'shu', label: '蜀' },
	{ id: 'wu', label: '吴' },
	{ id: 'qun', label: '群' },
	{ id: 'shen', label: '神' },
	{ id: 'jin', label: '晋' },
	{ id: 'other', label: '其他' },
];

const GROUP_COLORS = {
	wei: { label: '魏', bg: 'linear-gradient(180deg,#2c6aa0,#163858)', border: '#6db2ec' },
	shu: { label: '蜀', bg: 'linear-gradient(180deg,#a6302a,#5a1714)', border: '#f08274' },
	wu: { label: '吴', bg: 'linear-gradient(180deg,#2a7e3a,#164520)', border: '#7be088' },
	qun: { label: '群', bg: 'linear-gradient(180deg,#8d8258,#4b442d)', border: '#ded095' },
	shen: { label: '神', bg: 'linear-gradient(180deg,#9c7b20,#4e3c0e)', border: '#ffe07a' },
	jin: { label: '晋', bg: 'linear-gradient(180deg,#703d8f,#3a1d4c)', border: '#cf9cf0' },
	ye: { label: '野', bg: 'linear-gradient(180deg,#644c7a,#332541)', border: '#bda2d8' },
	key: { label: 'Key', bg: 'linear-gradient(180deg,#6e659d,#383254)', border: '#c1b8ec' },
};

const SEX_LABELS = {
	male: '男',
	female: '女',
	double: '双性',
	none: '无',
};

let skinsIndexPromise = null;
let keydownBound = null;
let galleryInstance = null;
let activeVoiceAudio = null;
let activeVoiceBtn = null;

function stopVoicePreview() {
	if (activeVoiceAudio) {
		try {
			activeVoiceAudio.pause();
			activeVoiceAudio.src = '';
		} catch {
			// 忽略停止异常
		}
		activeVoiceAudio = null;
	}
	if (activeVoiceBtn) {
		activeVoiceBtn.classList.remove('is-playing');
		activeVoiceBtn = null;
	}
}

function getPreviewVolume() {
	return getEffectiveVolume('voice');
}

onAudioChange(() => {
	if (!activeVoiceAudio) return;
	const v = getEffectiveVolume('voice');
	activeVoiceAudio.volume = v;
	activeVoiceAudio.muted = v <= 0.001;
});

function playVoicePreview(voice, btnEl, shadow) {
	if (!voice || !voice.url) {
		showToast(shadow, '该语音文件暂缺或该技能无配音');
		return;
	}
	const isSameBtnPlaying = activeVoiceBtn === btnEl && activeVoiceAudio && !activeVoiceAudio.paused;
	stopVoicePreview();
	if (isSameBtnPlaying) return;

	if (getPreviewVolume() <= 0.001) {
		showToast(shadow, '当前角色语音已静音，可在控制台调高音量');
		return;
	}

	const tryPlayUrl = (url, allowOggFallback) => {
		const audio = new Audio(url);
		audio.volume = getPreviewVolume();
		activeVoiceAudio = audio;
		if (btnEl) {
			activeVoiceBtn = btnEl;
			btnEl.classList.add('is-playing');
		}
		const resetIfCurrent = () => {
			if (activeVoiceAudio === audio) {
				activeVoiceAudio = null;
				if (activeVoiceBtn) {
					activeVoiceBtn.classList.remove('is-playing');
					activeVoiceBtn = null;
				}
			}
		};
		audio.addEventListener('ended', resetIfCurrent, { once: true });
		audio.addEventListener('error', () => {
			if (activeVoiceAudio !== audio) return;
			if (allowOggFallback && /\.mp3(\?|$)/i.test(url)) {
				const oggUrl = url.replace(/\.mp3(\?|$)/i, '.ogg$1');
				tryPlayUrl(oggUrl, false);
				return;
			}
			resetIfCurrent();
			showToast(shadow, '该语音文件暂缺或该技能无配音');
		}, { once: true });
		audio.play().catch(() => {
			if (activeVoiceAudio !== audio) return;
			if (allowOggFallback && /\.mp3(\?|$)/i.test(url)) {
				const oggUrl = url.replace(/\.mp3(\?|$)/i, '.ogg$1');
				tryPlayUrl(oggUrl, false);
				return;
			}
			resetIfCurrent();
			showToast(shadow, '该语音文件暂缺或该技能无配音');
		});
	};

	tryPlayUrl(voice.url, true);
}

function ensureAudioExt(pathStr, ext = 'mp3') {
	if (/\.(mp3|ogg|wav|m4a)(\?|$)/i.test(pathStr)) return pathStr;
	return `${pathStr}.${ext}`;
}

function toAudioUrl(rawFile, defaultDir, assetBase) {
	if (!rawFile || typeof rawFile !== 'string') return '';
	let s = rawFile.trim();
	if (!s || s === 'false') return '';
	if (/^(https?:|data:|blob:)/.test(s)) return s;
	if (s.startsWith('ext:')) {
		return `${assetBase}extension/${ensureAudioExt(s.slice(4))}`;
	}
	if (s.startsWith('../')) {
		return `${assetBase}${ensureAudioExt(s.replace(/^(\.\.\/)+/, ''))}`;
	}
	if (s.startsWith('audio/')) {
		return `${assetBase}${ensureAudioExt(s)}`;
	}
	if (s.startsWith('skill/') || s.startsWith('die/')) {
		return `${assetBase}audio/${ensureAudioExt(s)}`;
	}
	return `${assetBase}audio/${defaultDir}/${ensureAudioExt(s)}`;
}

function extractAudioStem(rawPath) {
	if (!rawPath || typeof rawPath !== 'string') return '';
	const clean = rawPath.split('?')[0];
	const base = clean.slice(clean.lastIndexOf('/') + 1);
	return base.replace(/\.(mp3|ogg|wav|m4a)$/i, '');
}

function lookupSubtitle(stem, translateMap, isDie = false) {
	if (!stem) return '';
	const keys = isDie
		? [`#${stem}:die`, `~${stem}:die`, `#die/${stem}`]
		: [`#${stem}`, `#skill/${stem}`];
	for (const k of keys) {
		const val = translateMap?.[k] ?? lib.translate?.[k];
		if (typeof val === 'string' && val.trim()) {
			return stripHtml(val);
		}
	}
	return '';
}

function dedupeVoices(voices) {
	const seen = new Set();
	const out = [];
	for (const v of voices) {
		if (!v || !v.url || seen.has(v.url)) continue;
		seen.add(v.url);
		out.push(v);
	}
	return out;
}

function parseManualAudioSpec(skillId, spec, skillMap, translateMap, assetBase, visited, isDie = false) {
	const defaultDir = isDie ? 'die' : 'skill';
	if (spec === false || spec === null || spec === undefined) return [];

	if (typeof spec === 'number') {
		const count = Math.max(0, Math.min(8, Math.floor(spec)));
		const out = [];
		for (let i = 1; i <= count; i++) {
			const stem = isDie ? `${skillId}${i === 1 ? '' : i}` : `${skillId}${i}`;
			out.push({
				url: toAudioUrl(`${stem}.mp3`, defaultDir, assetBase),
				text: lookupSubtitle(stem, translateMap, isDie),
				label: `配音 ${i}`,
			});
		}
		return out;
	}

	if (spec === true) {
		const stem = skillId;
		return [{
			url: toAudioUrl(`${stem}.mp3`, defaultDir, assetBase),
			text: lookupSubtitle(stem, translateMap, isDie),
			label: isDie ? '阵亡台词' : '配音 1',
		}];
	}

	if (Array.isArray(spec)) {
		if (!isDie && spec.length === 2 && typeof spec[0] === 'string' && typeof spec[1] === 'number') {
			const [refName, countRaw] = spec;
			const count = Math.max(0, Math.min(8, Math.floor(countRaw)));
			if (skillMap?.[refName] && !visited.has(refName)) {
				return resolveSkillVoicesFromMap(refName, '', skillMap, translateMap, assetBase, visited).slice(0, count);
			}
			const out = [];
			for (let i = 1; i <= count; i++) {
				const stem = `${refName}${i}`;
				out.push({
					url: toAudioUrl(`${stem}.mp3`, 'skill', assetBase),
					text: lookupSubtitle(stem, translateMap, false),
					label: `配音 ${i}`,
				});
			}
			return out;
		}
		const merged = [];
		spec.forEach((item, idx) => {
			const items = parseManualAudioSpec(skillId, item, skillMap, translateMap, assetBase, visited, isDie);
			items.forEach(v => merged.push({ ...v, label: v.label || `配音 ${idx + 1}` }));
		});
		return merged;
	}

	if (typeof spec !== 'string') return [];
	const str = spec.trim();
	if (!str || str === 'false') return [];
	if (/^(https?:|data:|blob:)/.test(str)) {
		return [{ url: str, text: '', label: isDie ? '阵亡台词' : '配音 1' }];
	}

	// 支持 "ext:包名:2" / "ext:包名/sub:2:ogg" / "path:true" / "2"
	const colonMatch = str.match(/^(?:(.+):)?(true|\d+)(?::([a-z0-9]+))?$/i);
	if (colonMatch) {
		const [, pathPart, numPart, extPart] = colonMatch;
		const ext = extPart || 'mp3';
		const prefix = pathPart ? `${pathPart.replace(/\/$/, '')}/` : '';
		if (numPart === 'true') {
			const stem = skillId;
			return [{
				url: toAudioUrl(`${prefix}${stem}.${ext}`, defaultDir, assetBase),
				text: lookupSubtitle(stem, translateMap, isDie),
				label: isDie ? '阵亡台词' : '配音 1',
			}];
		}
		const count = Math.max(0, Math.min(8, parseInt(numPart, 10)));
		const out = [];
		for (let i = 1; i <= count; i++) {
			const stem = isDie ? `${skillId}${i === 1 ? '' : i}` : `${skillId}${i}`;
			out.push({
				url: toAudioUrl(`${prefix}${stem}.${ext}`, defaultDir, assetBase),
				text: lookupSubtitle(stem, translateMap, isDie),
				label: `配音 ${i}`,
			});
		}
		return out;
	}

	// 纯技能引用名（不含斜杠与后缀）
	if (!isDie && !str.includes('/') && !str.includes(':')) {
		if (/\.(mp3|ogg|wav|m4a)$/i.test(str)) {
			const stem = extractAudioStem(str);
			return [{
				url: toAudioUrl(str, 'skill', assetBase),
				text: lookupSubtitle(stem, translateMap, false),
				label: '配音 1',
			}];
		}
		if (skillMap?.[str] && !visited.has(str)) {
			return resolveSkillVoicesFromMap(str, '', skillMap, translateMap, assetBase, visited);
		}
		return [1, 2].map(i => {
			const stem = `${str}${i}`;
			return {
				url: toAudioUrl(`${stem}.mp3`, 'skill', assetBase),
				text: lookupSubtitle(stem, translateMap, false),
				label: `配音 ${i}`,
			};
		});
	}

	const stem = extractAudioStem(str);
	return [{
		url: toAudioUrl(str, defaultDir, assetBase),
		text: lookupSubtitle(stem, translateMap, isDie),
		label: isDie ? '阵亡台词' : '配音 1',
	}];
}

function resolveSkillVoicesFromMap(skillId, charId, skillMap, translateMap, assetBase, visited) {
	if (!skillId || visited.has(skillId)) return [];
	visited.add(skillId);
	const info = skillMap?.[skillId] || lib.skill?.[skillId];
	if (info && typeof info === 'object') {
		const spec = (charId && info.audioname2 && info.audioname2[charId] !== undefined)
			? info.audioname2[charId]
			: info.audio;
		if (spec === false) return [];
		if (spec !== undefined) {
			return dedupeVoices(parseManualAudioSpec(skillId, spec, skillMap, translateMap, assetBase, visited, false));
		}
	}
	// audio 未显式定义时，检查翻译表 #skillId1 / #skillId2 并兜底 1..2
	const fallback = [];
	for (let i = 1; i <= 4; i++) {
		const stem = `${skillId}${i}`;
		const sub = lookupSubtitle(stem, translateMap, false);
		if (sub || i <= 2) {
			fallback.push({
				url: toAudioUrl(`${stem}.mp3`, 'skill', assetBase),
				text: sub,
				label: `配音 ${i}`,
			});
		}
	}
	return dedupeVoices(fallback);
}

function resolveSkillVoices(skillId, charId, skillMap, translateMap, assetBase) {
	if (lib.skill?.[skillId] && lib.character?.[charId] && get?.Audio?.skill) {
		try {
			const res = get.Audio.skill({ skill: skillId, player: charId });
			const list = Array.isArray(res?.audioList) ? res.audioList : [];
			const mapped = list
				.filter(item => item && typeof item.file === 'string' && item.file.trim())
				.map((item, idx) => {
					const stem = extractAudioStem(item.file);
					return {
						url: toAudioUrl(item.file, 'skill', assetBase),
						text: (typeof item.text === 'string' && item.text.trim())
							? stripHtml(item.text)
							: lookupSubtitle(stem, translateMap, false),
						label: `配音 ${idx + 1}`,
					};
				});
			const deduped = dedupeVoices(mapped);
			if (deduped.length > 0) return deduped;
		} catch {
			// 回退至静态表解析
		}
	}
	return resolveSkillVoicesFromMap(skillId, charId, skillMap, translateMap, assetBase, new Set());
}

function resolveDieVoices(entry, translateMap, assetBase) {
	if (!entry) return [];
	if (lib.character?.[entry.id] && get?.Audio?.die) {
		try {
			const res = get.Audio.die({ player: entry.id });
			const list = Array.isArray(res?.audioList) ? res.audioList : [];
			const mapped = list
				.filter(item => item && typeof item.file === 'string' && item.file.trim())
				.map((item, idx) => {
					const stem = extractAudioStem(item.file);
					return {
						url: toAudioUrl(item.file, 'die', assetBase),
						text: (typeof item.text === 'string' && item.text.trim())
							? stripHtml(item.text)
							: lookupSubtitle(stem, translateMap, true),
						label: list.length > 1 ? `阵亡 ${idx + 1}` : '阵亡台词',
					};
				});
			const deduped = dedupeVoices(mapped);
			if (deduped.length > 0) return deduped;
		} catch {
			// 回退至静态表解析
		}
	}

	const collected = [];
	const dieSpec = entry.dieAudios;
	if (dieSpec !== undefined && dieSpec !== null) {
		const list = Array.isArray(dieSpec) ? dieSpec : [dieSpec];
		for (const item of list) {
			collected.push(...parseManualAudioSpec(entry.id, item, {}, translateMap, assetBase, new Set(), true));
		}
	}

	const tags = Array.isArray(entry.trashBin) ? entry.trashBin : [];
	for (const tag of tags) {
		if (typeof tag !== 'string' || !tag.startsWith('die:')) continue;
		const val = tag.slice(4).trim();
		if (!val || val === 'false') continue;
		collected.push(...parseManualAudioSpec(entry.id, val, {}, translateMap, assetBase, new Set(), true));
	}

	if (collected.length === 0) {
		collected.push({
			url: toAudioUrl(`${entry.id}.mp3`, 'die', assetBase),
			text: lookupSubtitle(entry.id, translateMap, true),
			label: '阵亡台词',
		});
	}

	return dedupeVoices(collected).map((v, idx, arr) => ({
		...v,
		label: arr.length > 1 ? `阵亡 ${idx + 1}` : '阵亡台词',
	}));
}

function getExtBase() {
	return window.decadeUIPath || `${lib.assetURL}extension/${EXT_NAME}/`;
}

function getAssetBase() {
	return lib.assetURL || '';
}

function loadSkinsIndex() {
	if (!skinsIndexPromise) {
		skinsIndexPromise = fetch(`${getExtBase()}assets/skins-index.json`)
			.then(res => (res.ok ? res.json() : {}))
			.catch(() => ({}));
	}
	return skinsIndexPromise;
}

function stripHtml(raw) {
	if (!raw || typeof raw !== 'string') return '';
	const div = document.createElement('div');
	div.innerHTML = raw;
	return (div.textContent || div.innerText || '').replace(/\s+/g, ' ').trim();
}

function parseHpText(rawInfo) {
	if (!rawInfo) return '';
	if (typeof rawInfo === 'object' && !Array.isArray(rawInfo)) {
		const hp = rawInfo.hp;
		const maxHp = rawInfo.maxHp ?? hp;
		const hujia = rawInfo.hujia || 0;
		if (hp === undefined || hp === null) return '';
		let text = hp === maxHp ? `${hp}` : `${hp}/${maxHp}`;
		if (hujia > 0) text += `(+${hujia})`;
		return text;
	}
	if (Array.isArray(rawInfo) && rawInfo[2] !== undefined && rawInfo[2] !== null) {
		return String(rawInfo[2]);
	}
	return '';
}

function resolveDefaultPortrait(charId, info, assetBase) {
	const tags = Array.isArray(info?.trashBin)
		? info.trashBin
		: (Array.isArray(info) && Array.isArray(info[4]) ? info[4] : []);

	if (typeof info?.img === 'string' && info.img) {
		if (info.img.startsWith('ext:')) {
			return `${assetBase}extension/${info.img.slice(4)}`;
		}
		if (/^(https?:|data:|blob:)/.test(info.img)) return info.img;
		return `${assetBase}${info.img.replace(/^\//, '')}`;
	}

	for (const tag of tags) {
		if (typeof tag !== 'string') continue;
		if (tag.startsWith('ext:')) {
			return `${assetBase}extension/${tag.slice(4)}`;
		}
		if (tag.startsWith('img:')) {
			const val = tag.slice(4);
			if (val.startsWith('ext:')) return `${assetBase}extension/${val.slice(4)}`;
			return `${assetBase}${val.replace(/^\//, '')}`;
		}
		if (tag.startsWith('character:')) {
			return `${assetBase}image/character/${tag.slice(10)}.jpg`;
		}
	}

	return `${assetBase}image/character/${charId}.jpg`;
}

function parseCharacterEntry(charId, raw, packId, translateMap, introMap, titleMap, skinFiles, assetBase) {
	const isObj = raw && typeof raw === 'object' && !Array.isArray(raw);
	const isArr = Array.isArray(raw);
	const tags = isObj ? (Array.isArray(raw.trashBin) ? raw.trashBin : []) : (isArr && Array.isArray(raw[4]) ? raw[4] : []);

	const isUnseen = Boolean((isObj && raw.isUnseen) || tags.includes('unseen'));
	const isMinskin = Boolean((isObj && raw.isMinskin) || tags.includes('minskin'));
	if (isUnseen || isMinskin) return null;

	const sex = isObj ? (raw.sex || 'male') : (isArr ? (raw[0] || 'male') : 'male');
	const group = isObj ? (raw.group || 'qun') : (isArr ? (raw[1] || 'qun') : 'qun');
	const skillsRaw = isObj ? (Array.isArray(raw.skills) ? raw.skills : []) : (isArr && Array.isArray(raw[3]) ? raw[3] : []);
	const name = translateMap[charId] || lib.translate?.[charId] || charId;
	const hpText = parseHpText(raw);
	const defaultImg = resolveDefaultPortrait(charId, raw, assetBase);
	const fallbackImg = `${assetBase}image/character/default_silhouette_${sex === 'female' ? 'female' : 'male'}.jpg`;

	const skills = skillsRaw.map(sid => ({
		id: sid,
		name: translateMap[sid] || lib.translate?.[sid] || sid,
		desc: stripHtml(translateMap[`${sid}_info`] || lib.translate?.[`${sid}_info`] || ''),
	}));

	const intro = stripHtml(introMap[charId] || lib.characterIntro?.[charId] || '');
	const title = stripHtml(titleMap[charId] || lib.characterTitle?.[charId] || '').replace(/^#\s*/, '');

	const skins = (skinFiles || []).map(file => {
		const skinName = file.replace(/\.(jpg|jpeg|png|webp)$/i, '');
		const relPath = buildSkinRelPath(charId, file);
		return {
			name: skinName,
			file,
			relPath,
			url: `${assetBase}${relPath}`,
		};
	});

	const dieAudios = isObj ? raw.dieAudios : undefined;

	return {
		id: charId,
		name,
		title,
		sex,
		group,
		hpText,
		packId,
		skills,
		intro,
		dieAudios,
		trashBin: tags,
		defaultImg,
		fallbackImg,
		skins,
		searchText: `${charId} ${name} ${skills.map(s => `${s.id} ${s.name}`).join(' ')} ${skins.map(s => s.name).join(' ')}`.toLowerCase(),
	};
}

function getPackDisplayName(packId, translateMap) {
	return (
		translateMap[`${packId}_character_config`] ||
		translateMap[packId] ||
		lib.translate?.[`${packId}_character_config`] ||
		lib.translate?.[packId] ||
		PACK_FALLBACK_NAMES[packId] ||
		packId
	);
}

function getPackSortWeight(packId) {
	if (SHOUSHA_CORE_PACKS.has(packId)) return 0;
	if (!ALL_OFFICIAL_PACKS.has(packId)) return 1;
	return 2;
}

function collectCatalog(skinsIndex) {
	const assetBase = getAssetBase();
	const translateMap = { ...(lib.translate || {}) };
	const skillMap = { ...(lib.skill || {}) };
	const introMap = { ...(lib.characterIntro || {}) };
	const titleMap = { ...(lib.characterTitle || {}) };
	const packCharsMap = new Map();
	const packNamesMap = new Map();

	const ingestPack = (packId, packObj) => {
		if (!packId || !packObj || typeof packObj !== 'object') return;
		if (packObj.translate && typeof packObj.translate === 'object') {
			for (const [k, v] of Object.entries(packObj.translate)) {
				if (translateMap[k] === undefined) translateMap[k] = v;
			}
		}
		if (packObj.skill && typeof packObj.skill === 'object') {
			for (const [k, v] of Object.entries(packObj.skill)) {
				if (skillMap[k] === undefined) skillMap[k] = v;
			}
		}
		if (packObj.characterIntro && typeof packObj.characterIntro === 'object') {
			for (const [k, v] of Object.entries(packObj.characterIntro)) {
				if (introMap[k] === undefined) introMap[k] = v;
			}
		}
		if (packObj.characterTitle && typeof packObj.characterTitle === 'object') {
			for (const [k, v] of Object.entries(packObj.characterTitle)) {
				if (titleMap[k] === undefined) titleMap[k] = v;
			}
		}
		const charDict = packObj.character;
		if (!charDict || typeof charDict !== 'object') return;
		if (!packCharsMap.has(packId)) packCharsMap.set(packId, new Map());
		const bucket = packCharsMap.get(packId);
		for (const [cid, cdata] of Object.entries(charDict)) {
			if (!bucket.has(cid)) bucket.set(cid, cdata);
		}
		packNamesMap.set(packId, getPackDisplayName(packId, translateMap));
	};

	// 1. 大厅启动页阶段：lib.imported.character 已含全部官方包
	if (lib.imported?.character && typeof lib.imported.character === 'object') {
		for (const [packId, packObj] of Object.entries(lib.imported.character)) {
			ingestPack(packId, packObj);
		}
	}

	// 2. 进局后运行时武将包（含扩展包）
	if (lib.characterPack && typeof lib.characterPack === 'object') {
		for (const [packId, charDict] of Object.entries(lib.characterPack)) {
			ingestPack(packId, { character: charDict });
		}
	}

	const charById = new Map();
	const packs = [];

	const sortedPackIds = [...packCharsMap.keys()].sort((a, b) => {
		const wa = getPackSortWeight(a);
		const wb = getPackSortWeight(b);
		if (wa !== wb) return wa - wb;
		return (packNamesMap.get(a) || a).localeCompare(packNamesMap.get(b) || b, 'zh-CN');
	});

	for (const packId of sortedPackIds) {
		const bucket = packCharsMap.get(packId);
		const ids = [];
		for (const [cid, raw] of bucket.entries()) {
			if (charById.has(cid)) {
				ids.push(cid);
				continue;
			}
			const entry = parseCharacterEntry(
				cid,
				raw,
				packId,
				translateMap,
				introMap,
				titleMap,
				skinsIndex[cid] || [],
				assetBase,
			);
			if (!entry) continue;
			charById.set(cid, entry);
			ids.push(cid);
		}
		if (ids.length > 0) {
			packs.push({
				id: packId,
				name: packNamesMap.get(packId) || getPackDisplayName(packId, translateMap),
				count: ids.length,
				isThirdParty: !ALL_OFFICIAL_PACKS.has(packId),
			});
		}
	}

	// 3. 兜底收录 lib.character 中未被上述包归类的武将（如扩展直接写入）
	if (lib.character && typeof lib.character === 'object') {
		const extraIds = [];
		for (const [cid, raw] of Object.entries(lib.character)) {
			if (charById.has(cid)) continue;
			const entry = parseCharacterEntry(
				cid,
				raw,
				'extra_ext',
				translateMap,
				introMap,
				titleMap,
				skinsIndex[cid] || [],
				assetBase,
			);
			if (!entry) continue;
			charById.set(cid, entry);
			extraIds.push(cid);
		}
		if (extraIds.length > 0) {
			packs.push({
				id: 'extra_ext',
				name: '其他扩展',
				count: extraIds.length,
				isThirdParty: true,
			});
		}
	}

	const characters = [...charById.values()];
	const allSkins = [];

	// 4. 收集全部皮肤（包括包未开启但本地已迁移的皮肤图）
	for (const [cid, files] of Object.entries(skinsIndex || {})) {
		const owner = charById.get(cid);
		const charName = owner?.name || translateMap[cid] || cid;
		const group = owner?.group || 'unknown';
		const packId = owner?.packId || 'unpacked_skin';
		for (const file of files) {
			const skinName = file.replace(/\.(jpg|jpeg|png|webp)$/i, '');
			const relPath = buildSkinRelPath(cid, file);
			allSkins.push({
				charId: cid,
				charName,
				group,
				packId,
				skinName,
				file,
				relPath,
				url: `${assetBase}${relPath}`,
				searchText: `${cid} ${charName} ${skinName}`.toLowerCase(),
			});
		}
	}

	return { characters, charById, packs, allSkins, skillMap, translateMap };
}

function getEquippedSkin(charId) {
	const rec = lib.config?.skin?.[charId];
	if (Array.isArray(rec) && rec[1]) {
		return { name: rec[0] || '', relPath: rec[1] };
	}
	return null;
}

function isFavourite(charId) {
	return Array.isArray(lib.config?.favouriteCharacter) && lib.config.favouriteCharacter.includes(charId);
}

function saveEquippedSkin(charId, skinObj) {
	if (!lib.config) return;
	if (!lib.config.skin || typeof lib.config.skin !== 'object') {
		lib.config.skin = {};
	}
	if (skinObj) {
		lib.config.skin[charId] = [skinObj.name, skinObj.relPath];
	} else {
		delete lib.config.skin[charId];
	}
	if (game && typeof game.saveConfig === 'function') {
		game.saveConfig('skin', lib.config.skin);
	}
}

function toggleFavourite(charId) {
	if (!lib.config) return false;
	if (!Array.isArray(lib.config.favouriteCharacter)) {
		lib.config.favouriteCharacter = [];
	}
	const list = lib.config.favouriteCharacter;
	const idx = list.indexOf(charId);
	let nextFav;
	if (idx >= 0) {
		list.splice(idx, 1);
		nextFav = false;
	} else {
		list.push(charId);
		nextFav = true;
	}
	if (game && typeof game.saveConfig === 'function') {
		game.saveConfig('favouriteCharacter', list);
	}
	return nextFav;
}

function matchGroup(groupVal, filterId) {
	if (filterId === 'all') return true;
	if (filterId === 'other') {
		return !['wei', 'shu', 'wu', 'qun', 'shen', 'jin'].includes(groupVal);
	}
	return groupVal === filterId;
}

function bindAdaptiveImgPosition(imgEl) {
	const applyPos = () => {
		if (imgEl.naturalWidth > 0 && imgEl.naturalHeight > 0) {
			const ratio = imgEl.naturalHeight / imgEl.naturalWidth;
			imgEl.style.objectPosition = ratio >= 1.62 ? 'center bottom' : 'center top';
		}
	};
	if (imgEl.complete) applyPos();
	else imgEl.addEventListener('load', applyPos, { once: true });
}

function buildStyles() {
	return `
:host {
	all: initial;
	font-family: "Microsoft YaHei", "PingFang SC", sans-serif;
	color: #f3e4c3;
}
*, *::before, *::after { box-sizing: border-box; }
.sg-backdrop {
	position: fixed;
	inset: 0;
	display: flex;
	flex-direction: column;
	background:
		radial-gradient(ellipse at 50% 0%, rgba(92, 62, 26, 0.38), rgba(16, 11, 8, 0.96) 62%),
		linear-gradient(180deg, #1b130d 0%, #100b08 100%);
	color: #f3e4c3;
	overflow: hidden;
	user-select: none;
}
.sg-topbar {
	flex: 0 0 auto;
	display: flex;
	align-items: center;
	gap: 10px;
	flex-wrap: wrap;
	padding: 10px 16px;
	background: linear-gradient(180deg, rgba(44, 30, 18, 0.96), rgba(26, 18, 12, 0.94));
	border-bottom: 1.5px solid rgba(226, 184, 96, 0.55);
	box-shadow: 0 6px 22px rgba(0, 0, 0, 0.55);
	z-index: 2;
}
.sg-tabs {
	display: flex;
	gap: 6px;
}
.sg-tab {
	padding: 6px 14px;
	border-radius: 8px;
	border: 1px solid rgba(226, 184, 96, 0.42);
	background: rgba(255, 214, 130, 0.08);
	color: #e8d4ab;
	font-size: 13px;
	font-weight: 700;
	cursor: pointer;
	transition: background 0.14s ease, border-color 0.14s ease;
	white-space: nowrap;
}
.sg-tab:hover { background: rgba(255, 214, 130, 0.2); }
.sg-tab.is-active {
	background: linear-gradient(180deg, #c98f32, #835416);
	border-color: #ffe399;
	color: #fff8e2;
	box-shadow: 0 0 12px rgba(242, 186, 72, 0.35);
}
.sg-groups {
	display: flex;
	gap: 4px;
	flex-wrap: wrap;
}
.sg-chip {
	padding: 4px 9px;
	border-radius: 6px;
	border: 1px solid rgba(218, 178, 96, 0.34);
	background: rgba(255, 255, 255, 0.05);
	color: #e9d7b1;
	font-size: 12px;
	cursor: pointer;
	white-space: nowrap;
}
.sg-chip:hover { background: rgba(255, 214, 130, 0.16); }
.sg-chip.is-active {
	background: rgba(206, 148, 48, 0.85);
	border-color: #ffe49c;
	color: #fff7e0;
	font-weight: 700;
}
.sg-search {
	flex: 1 1 140px;
	min-width: 120px;
	max-width: 240px;
	padding: 5px 10px;
	border-radius: 6px;
	border: 1px solid rgba(226, 184, 96, 0.5);
	background: rgba(14, 10, 7, 0.9);
	color: #fff2d1;
	font-size: 12.5px;
	outline: none;
}
.sg-search:focus { border-color: #ffe299; }
.sg-toggles {
	display: flex;
	align-items: center;
	gap: 10px;
	font-size: 12px;
	color: #e6d1a4;
}
.sg-toggle {
	display: inline-flex;
	align-items: center;
	gap: 4px;
	cursor: pointer;
	white-space: nowrap;
}
.sg-toggle input { accent-color: #d9a03a; margin: 0; cursor: pointer; }
.sg-close-btn {
	margin-left: auto;
	padding: 6px 14px;
	border-radius: 8px;
	border: 1px solid rgba(242, 198, 112, 0.68);
	background: linear-gradient(180deg, rgba(146, 48, 34, 0.9), rgba(92, 26, 18, 0.95));
	color: #fff4da;
	font-size: 12.5px;
	font-weight: 700;
	cursor: pointer;
	white-space: nowrap;
}
.sg-close-btn:hover { filter: brightness(1.14); }
.sg-body {
	flex: 1 1 auto;
	min-height: 0;
	display: flex;
	overflow: hidden;
}
.sg-sidebar {
	flex: 0 0 166px;
	overflow-y: auto;
	padding: 10px 8px;
	background: rgba(18, 12, 8, 0.86);
	border-right: 1px solid rgba(226, 184, 96, 0.28);
	display: flex;
	flex-direction: column;
	gap: 4px;
}
.sg-sidebar.is-hidden { display: none; }
.sg-pack-btn {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 5px;
	width: 100%;
	padding: 5px 7px;
	border-radius: 6px;
	border: 1px solid transparent;
	background: transparent;
	color: #e6d4ad;
	font-size: 12px;
	text-align: left;
	cursor: pointer;
}
.sg-pack-btn:hover { background: rgba(255, 214, 130, 0.1); }
.sg-pack-btn.is-active {
	background: linear-gradient(90deg, rgba(198, 142, 46, 0.35), rgba(198, 142, 46, 0.1));
	border-color: rgba(242, 202, 112, 0.72);
	color: #fff3d1;
	font-weight: 700;
}
.sg-pack-btn.is-banned {
	opacity: 0.62;
	border-left: 3px solid #e05848;
	background: rgba(120, 28, 20, 0.22);
}
.sg-pack-btn.is-banned .sg-pack-name {
	text-decoration: line-through;
	color: #f3aaa0;
}
.sg-pack-btn.is-third .sg-pack-name { color: #ffd479; }
.sg-pack-name {
	flex: 1 1 auto;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
.sg-pack-count {
	flex: 0 0 auto;
	font-size: 11px;
	color: rgba(243, 228, 195, 0.65);
}
.sg-pack-ban-btn {
	flex: 0 0 auto;
	padding: 1px 5px;
	border-radius: 4px;
	border: 1px solid rgba(226, 184, 96, 0.38);
	background: rgba(255, 214, 130, 0.08);
	color: #e6d1a4;
	font-size: 10px;
	font-weight: 700;
	cursor: pointer;
	line-height: 1.35;
}
.sg-pack-ban-btn:hover {
	border-color: #ff9c8a;
	color: #ffccc2;
	background: rgba(186, 48, 34, 0.42);
}
.sg-pack-ban-btn.is-banned {
	border-color: #ff8e7a;
	background: rgba(186, 48, 34, 0.85);
	color: #fff3f0;
}
.sg-ban-bar {
	flex: 0 0 auto;
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	flex-wrap: wrap;
	padding: 6px 14px;
	background: rgba(26, 17, 11, 0.92);
	border-bottom: 1px solid rgba(226, 184, 96, 0.24);
	font-size: 11.5px;
	color: #e7d1a4;
}
.sg-ban-bar.is-hidden { display: none; }
.sg-ban-bar-actions {
	display: flex;
	align-items: center;
	gap: 6px;
	flex-wrap: wrap;
}
.sg-ban-mini-btn {
	padding: 3px 9px;
	border-radius: 6px;
	border: 1px solid rgba(226, 184, 96, 0.42);
	background: rgba(255, 214, 130, 0.09);
	color: #f6e4bc;
	font-size: 11.5px;
	font-weight: 700;
	cursor: pointer;
	white-space: nowrap;
}
.sg-ban-mini-btn:hover { background: rgba(255, 214, 130, 0.2); }
.sg-ban-mini-btn.is-danger {
	border-color: rgba(235, 102, 82, 0.65);
	background: rgba(140, 34, 24, 0.45);
	color: #ffd6ce;
}
.sg-ban-mini-btn.is-active {
	border-color: #ff9c8a;
	background: linear-gradient(180deg, rgba(196, 56, 38, 0.92), rgba(124, 28, 18, 0.96));
	color: #fff5f2;
}
.sg-ban-mini-btn:disabled {
	opacity: 0.42;
	cursor: default;
}
.sg-ban-select {
	padding: 2px 7px;
	border-radius: 6px;
	border: 1px solid rgba(226, 184, 96, 0.42);
	background: rgba(18, 12, 8, 0.94);
	color: #f6e4bc;
	font-size: 11.5px;
	outline: none;
	cursor: pointer;
}
.sg-ban-select:focus {
	border-color: #ffe28a;
}
.sg-ban-preset-form {
	display: inline-flex;
	align-items: center;
	gap: 4px;
}
.sg-ban-preset-input {
	width: 132px;
	padding: 2px 7px;
	border-radius: 6px;
	border: 1px solid rgba(238, 198, 108, 0.65);
	background: rgba(12, 8, 5, 0.94);
	color: #fff2cc;
	font-size: 11.5px;
	outline: none;
}
.sg-ban-preset-input::placeholder {
	color: rgba(224, 200, 152, 0.5);
}
.sg-badge-banned.is-sex {
	background: rgba(132, 74, 156, 0.92);
	border-color: #e4b5ff;
	color: #fbf0ff;
}
.sg-main {
	flex: 1 1 auto;
	min-width: 0;
	display: flex;
	flex-direction: column;
	overflow: hidden;
}
.sg-grid-scroll {
	flex: 1 1 auto;
	min-height: 0;
	overflow-y: auto;
	padding: 14px 16px;
}
.sg-grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
	gap: 12px;
}
.sg-grid.is-skins {
	grid-template-columns: repeat(auto-fill, minmax(128px, 1fr));
}
.sg-card {
	position: relative;
	border-radius: 9px;
	border: 1.5px solid rgba(212, 172, 92, 0.45);
	background: #231811;
	overflow: hidden;
	cursor: pointer;
	contain: layout style paint;
	content-visibility: auto;
	contain-intrinsic-size: 132px 190px;
	transition: transform 0.14s ease, box-shadow 0.14s ease, border-color 0.14s ease;
	box-shadow: 0 5px 14px rgba(0, 0, 0, 0.55);
}
.sg-card:hover {
	transform: translateY(-4px) scale(1.02);
	border-color: #ffe299;
	box-shadow: 0 10px 24px rgba(0, 0, 0, 0.72), 0 0 14px rgba(245, 196, 86, 0.35);
}
.sg-card-art {
	position: relative;
	width: 100%;
	aspect-ratio: 3 / 4;
	background: radial-gradient(ellipse at 50% 40%, #3a2a1e, #1a120c);
	overflow: hidden;
}
.sg-card-art img {
	width: 100%;
	height: 100%;
	object-fit: cover;
	object-position: center top;
	display: block;
}
.sg-badge-group {
	position: absolute;
	top: 5px;
	left: 5px;
	padding: 1px 5px;
	border-radius: 4px;
	font-size: 10.5px;
	font-weight: 700;
	color: #fff8e8;
	border: 1px solid rgba(255, 255, 255, 0.35);
	text-shadow: 0 1px 2px rgba(0, 0, 0, 0.8);
}
.sg-badges-right {
	position: absolute;
	top: 5px;
	right: 5px;
	display: flex;
	flex-direction: column;
	align-items: flex-end;
	gap: 3px;
}
.sg-badge-skin {
	padding: 1px 5px;
	border-radius: 4px;
	font-size: 10px;
	font-weight: 700;
	background: rgba(178, 122, 24, 0.92);
	border: 1px solid #ffe08a;
	color: #fff7dc;
}
.sg-badge-equipped {
	padding: 1px 5px;
	border-radius: 4px;
	font-size: 10px;
	font-weight: 700;
	background: rgba(34, 126, 62, 0.94);
	border: 1px solid #8ef5a8;
	color: #ebfff0;
}
.sg-badge-fav {
	padding: 0 4px;
	border-radius: 4px;
	font-size: 12px;
	background: rgba(20, 14, 10, 0.8);
	color: #ffd85c;
	line-height: 1.2;
}
.sg-badge-banned {
	padding: 1px 5px;
	border-radius: 4px;
	font-size: 10px;
	font-weight: 700;
	background: rgba(182, 42, 28, 0.94);
	border: 1px solid #ff9c8a;
	color: #fff3f0;
}
.sg-card.is-banned {
	border-color: #d95242 !important;
}
.sg-card.is-banned .sg-card-art img {
	filter: grayscale(85%) brightness(0.66);
}
.sg-card.is-banned .sg-card-title {
	color: #f3aaa0;
	text-decoration: line-through;
}
.sg-card-ban-btn {
	position: absolute;
	right: 5px;
	bottom: 5px;
	z-index: 4;
	padding: 1px 6px;
	border-radius: 4px;
	border: 1px solid rgba(226, 184, 96, 0.56);
	background: rgba(20, 13, 8, 0.86);
	color: #f5dfb0;
	font-size: 10px;
	font-weight: 700;
	cursor: pointer;
	line-height: 1.35;
}
.sg-card-ban-btn:hover {
	border-color: #ff9c8a;
	background: rgba(182, 42, 28, 0.9);
	color: #fff4f2;
}
.sg-card-ban-btn.is-banned {
	border-color: #ff9c8a;
	background: rgba(182, 42, 28, 0.92);
	color: #fff4f2;
}
.sg-btn.is-ban {
	background: linear-gradient(180deg, #b83a2a, #742016);
	border-color: #ff9c8a;
	color: #fff4f2;
}
.sg-card-foot {
	padding: 6px 7px;
	background: linear-gradient(180deg, rgba(32, 22, 14, 0.95), rgba(18, 12, 8, 0.98));
	border-top: 1px solid rgba(212, 172, 92, 0.25);
}
.sg-card-title {
	font-size: 12.5px;
	font-weight: 700;
	color: #f9e4b2;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}
.sg-card-sub {
	font-size: 10.5px;
	color: rgba(235, 214, 172, 0.72);
	margin-top: 2px;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}
.sg-empty {
	padding: 48px 16px;
	text-align: center;
	color: rgba(235, 214, 172, 0.72);
	font-size: 14px;
}
.sg-pager {
	flex: 0 0 auto;
	display: flex;
	align-items: center;
	justify-content: center;
	gap: 8px;
	padding: 8px 16px;
	background: rgba(22, 15, 10, 0.94);
	border-top: 1px solid rgba(226, 184, 96, 0.28);
	font-size: 12px;
	color: #e6d1a4;
}
.sg-page-btn {
	padding: 4px 10px;
	border-radius: 6px;
	border: 1px solid rgba(226, 184, 96, 0.42);
	background: rgba(255, 214, 130, 0.08);
	color: #f5e2b8;
	font-size: 12px;
	cursor: pointer;
}
.sg-page-btn:disabled { opacity: 0.4; cursor: default; }
.sg-page-btn:not(:disabled):hover { background: rgba(255, 214, 130, 0.22); }
.sg-detail-mask {
	position: fixed;
	inset: 0;
	background: radial-gradient(circle at 50% 42%, rgba(22, 14, 9, 0.72), rgba(6, 4, 2, 0.88));
	display: flex;
	align-items: center;
	justify-content: center;
	padding: 18px;
	z-index: 10;
}
.sg-detail-modal {
	width: min(820px, 94%);
	max-height: 90%;
	display: flex;
	flex-direction: column;
	border-radius: 12px;
	border: 1.5px solid rgba(238, 198, 108, 0.78);
	background: linear-gradient(180deg, rgba(40, 27, 17, 0.98), rgba(18, 12, 8, 0.99));
	box-shadow: 0 20px 60px rgba(0, 0, 0, 0.85);
	overflow: hidden;
}
.sg-detail-body {
	flex: 1 1 auto;
	min-height: 0;
	display: flex;
	gap: 16px;
	padding: 16px;
	overflow: hidden;
}
.sg-detail-left {
	flex: 0 0 250px;
	display: flex;
	flex-direction: column;
	gap: 10px;
	min-height: 0;
}
.sg-preview-box {
	position: relative;
	flex: 1 1 auto;
	min-height: 220px;
	border-radius: 10px;
	border: 1.5px solid rgba(226, 184, 96, 0.55);
	background: radial-gradient(circle at 50% 42%, rgba(212, 162, 72, 0.22), rgba(18, 12, 8, 0.96) 72%);
	overflow: hidden;
}
.sg-preview-box img {
	width: 100%;
	height: 100%;
	object-fit: cover;
	object-position: center top;
	display: block;
}
.sg-preview-label {
	position: absolute;
	left: 0;
	right: 0;
	bottom: 0;
	padding: 6px 8px;
	background: linear-gradient(180deg, transparent, rgba(12, 8, 5, 0.92));
	color: #ffe8ad;
	font-size: 12px;
	font-weight: 700;
	text-align: center;
}
.sg-thumbs {
	flex: 0 0 auto;
	display: flex;
	gap: 6px;
	overflow-x: auto;
	padding-bottom: 4px;
}
.sg-thumb {
	flex: 0 0 54px;
	height: 70px;
	border-radius: 6px;
	border: 1.5px solid rgba(212, 172, 92, 0.36);
	background: #1a120c;
	overflow: hidden;
	cursor: pointer;
	position: relative;
}
.sg-thumb img {
	width: 100%;
	height: 100%;
	object-fit: cover;
	display: block;
}
.sg-thumb.is-active {
	border-color: #ffe28a;
	box-shadow: 0 0 10px rgba(255, 206, 86, 0.65);
}
.sg-thumb-lbl {
	position: absolute;
	left: 0;
	right: 0;
	bottom: 0;
	font-size: 9px;
	background: rgba(0, 0, 0, 0.72);
	color: #fff2cf;
	text-align: center;
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}
.sg-detail-right {
	flex: 1 1 auto;
	min-width: 0;
	overflow-y: auto;
	padding-right: 4px;
}
.sg-detail-head {
	display: flex;
	align-items: center;
	gap: 10px;
	flex-wrap: wrap;
	border-bottom: 1px solid rgba(226, 184, 96, 0.25);
	padding-bottom: 8px;
}
.sg-voice-hint {
	font-size: 11px;
	color: rgba(235, 206, 146, 0.72);
	margin: -4px 0 10px;
}
.sg-voice-btn {
	margin-left: auto;
	display: inline-flex;
	align-items: center;
	gap: 4px;
	padding: 3px 10px;
	border-radius: 999px;
	border: 1px solid rgba(226, 184, 96, 0.52);
	background: rgba(255, 214, 130, 0.12);
	color: #ffe4a3;
	font-size: 11.5px;
	font-weight: 700;
	cursor: pointer;
	white-space: nowrap;
}
.sg-voice-btn:hover {
	background: rgba(255, 214, 130, 0.25);
}
.sg-skin-frame {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	object-fit: fill;
	pointer-events: none;
	z-index: 2;
}
.sg-voice-ico {
	width: 14px;
	height: 14px;
	object-fit: contain;
	pointer-events: none;
}
.sg-voice-btn.is-playing {
	background: linear-gradient(180deg, #d89b32, #8e5a14);
	border-color: #fff0b8;
	color: #fffaf0;
}
.sg-skill-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 8px;
	margin-bottom: 4px;
}
.sg-skill-card.is-die {
	border-color: rgba(214, 112, 92, 0.42);
	background: rgba(28, 12, 10, 0.72);
}
.sg-skill-card.is-die .sg-skill-name {
	color: #ff9c8a;
}
.sg-voice-list {
	display: flex;
	flex-direction: column;
	gap: 4px;
	margin-top: 6px;
}
.sg-voice-item {
	display: flex;
	align-items: flex-start;
	gap: 6px;
	width: 100%;
	text-align: left;
	padding: 4px 8px;
	border-radius: 6px;
	border: 1px solid rgba(226, 184, 96, 0.2);
	background: rgba(255, 224, 160, 0.05);
	color: rgba(244, 232, 204, 0.88);
	font-size: 11.5px;
	line-height: 1.4;
	cursor: pointer;
}
.sg-voice-item:hover {
	border-color: rgba(255, 218, 128, 0.55);
	background: rgba(255, 214, 130, 0.14);
}
.sg-voice-item.is-playing {
	border-color: #ffe28a;
	background: rgba(214, 152, 48, 0.28);
	color: #fff6dc;
}
.sg-voice-item-tag {
	flex: 0 0 auto;
	color: #ffd36b;
	font-weight: 700;
}
.sg-voice-item-txt {
	flex: 1 1 auto;
	min-width: 0;
}
.sg-detail-name {
	font-size: 22px;
	font-weight: 700;
	color: #ffe6a3;
}
.sg-detail-title {
	font-size: 12.5px;
	color: #d6b268;
}
.sg-detail-meta {
	display: flex;
	flex-wrap: wrap;
	gap: 6px;
	margin: 10px 0 12px;
}
.sg-meta-tag {
	padding: 2px 8px;
	border-radius: 999px;
	background: rgba(255, 214, 130, 0.1);
	border: 1px solid rgba(226, 184, 96, 0.34);
	font-size: 11.5px;
	color: #f0ddb0;
}
.sg-skill-card {
	padding: 8px 10px;
	border-radius: 8px;
	background: rgba(16, 11, 7, 0.78);
	border: 1px solid rgba(212, 172, 92, 0.28);
	margin-bottom: 8px;
}
.sg-skill-name {
	font-size: 13px;
	font-weight: 700;
	color: #ffd36b;
	margin-bottom: 3px;
}
.sg-skill-desc {
	font-size: 12px;
	line-height: 1.55;
	color: rgba(244, 232, 204, 0.92);
}
.sg-intro {
	margin-top: 10px;
	padding-top: 8px;
	border-top: 1px dashed rgba(226, 184, 96, 0.22);
	font-size: 11.5px;
	line-height: 1.55;
	color: rgba(224, 206, 170, 0.78);
}
.sg-detail-foot {
	flex: 0 0 auto;
	display: flex;
	align-items: center;
	justify-content: flex-end;
	gap: 8px;
	flex-wrap: wrap;
	padding: 10px 16px;
	background: rgba(22, 15, 10, 0.95);
	border-top: 1px solid rgba(226, 184, 96, 0.28);
}
.sg-btn {
	padding: 7px 14px;
	border-radius: 8px;
	border: 1px solid rgba(226, 184, 96, 0.48);
	background: rgba(255, 214, 130, 0.1);
	color: #f6e4bc;
	font-size: 12.5px;
	font-weight: 700;
	cursor: pointer;
}
.sg-btn:hover { background: rgba(255, 214, 130, 0.22); }
.sg-btn.is-primary {
	background: linear-gradient(180deg, #c98f32, #835416);
	border-color: #ffe399;
	color: #fff8e2;
}
.sg-btn.is-fav {
	background: linear-gradient(180deg, #9d6820, #5b380c);
	border-color: #ffd85c;
	color: #ffe99e;
}
.sg-toast {
	position: fixed;
	left: 50%;
	bottom: 58px;
	transform: translateX(-50%);
	padding: 7px 18px;
	border-radius: 999px;
	border: 1px solid rgba(255, 224, 138, 0.8);
	background: rgba(34, 22, 12, 0.95);
	color: #ffeab3;
	font-size: 12.5px;
	font-weight: 700;
	box-shadow: 0 8px 24px rgba(0, 0, 0, 0.72);
	z-index: 20;
	pointer-events: none;
}
`;
}

function showToast(shadow, text) {
	const old = shadow.getElementById('sg-toast');
	if (old) old.remove();
	const toast = document.createElement('div');
	toast.id = 'sg-toast';
	toast.className = 'sg-toast';
	toast.textContent = text;
	shadow.appendChild(toast);
	setTimeout(() => {
		if (toast.parentNode) toast.remove();
	}, 2200);
}

export function isShoushaGalleryOpen() {
	return Boolean(document.getElementById(HOST_ID));
}

export function closeShoushaGallery() {
	stopVoicePreview();
	const host = document.getElementById(HOST_ID);
	if (host) host.remove();
	if (keydownBound) {
		window.removeEventListener('keydown', keydownBound, true);
		keydownBound = null;
	}
	galleryInstance = null;
}

export async function openShoushaGallery({ mode = 'characters', initialCharId = null } = {}) {
	if (galleryInstance) {
		galleryInstance.setMode(mode, initialCharId);
		return;
	}

	const host = document.createElement('div');
	host.id = HOST_ID;
	host.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:10002;pointer-events:auto;';
	const shadow = host.attachShadow({ mode: 'open' });
	const styleEl = document.createElement('style');
	styleEl.textContent = buildStyles();
	shadow.appendChild(styleEl);

	const backdrop = document.createElement('div');
	backdrop.className = 'sg-backdrop';
	shadow.appendChild(backdrop);

	const loadingEl = document.createElement('div');
	loadingEl.className = 'sg-empty';
	loadingEl.textContent = '正在读取武将图鉴与皮肤索引...';
	backdrop.appendChild(loadingEl);
	document.body.appendChild(host);

	const skinsIndex = await loadSkinsIndex();
	if (!document.getElementById(HOST_ID)) return;

	const catalog = collectCatalog(skinsIndex);
	installShoushaBanFilter();
	backdrop.textContent = '';

	const state = {
		mode: mode === 'skins' ? 'skins' : 'characters',
		group: 'all',
		packId: 'all',
		search: '',
		onlyWithSkin: false,
		onlyFav: false,
		onlyBanned: false,
		onlyEquipped: false,
		batchBanMode: false,
		page: 1,
		detailOpen: false,
	};

	// ---- 顶栏 ----
	const topbar = document.createElement('div');
	topbar.className = 'sg-topbar';

	const tabs = document.createElement('div');
	tabs.className = 'sg-tabs';
	const tabChar = document.createElement('button');
	tabChar.className = 'sg-tab';
	tabChar.textContent = `武将图鉴（${catalog.characters.length}）`;
	const tabSkin = document.createElement('button');
	tabSkin.className = 'sg-tab';
	tabSkin.textContent = `皮肤典藏（${catalog.allSkins.length}）`;
	tabs.append(tabChar, tabSkin);

	const groupsBox = document.createElement('div');
	groupsBox.className = 'sg-groups';
	const groupBtns = new Map();
	for (const gf of GROUP_FILTERS) {
		const b = document.createElement('button');
		b.className = 'sg-chip';
		b.textContent = gf.label;
		b.addEventListener('click', () => {
			state.group = gf.id;
			state.page = 1;
			renderAll();
		});
		groupBtns.set(gf.id, b);
		groupsBox.appendChild(b);
	}

	const searchInput = document.createElement('input');
	searchInput.type = 'text';
	searchInput.className = 'sg-search';
	searchInput.placeholder = '搜索武将 / 技能 / 皮肤...';
	searchInput.addEventListener('keydown', ev => {
		ev.stopPropagation();
		if (ev.key === 'Escape') closeShoushaGallery();
	});
	searchInput.addEventListener('mousedown', ev => ev.stopPropagation());
	searchInput.addEventListener('input', () => {
		state.search = searchInput.value.trim().toLowerCase();
		state.page = 1;
		renderGrid();
	});

	const togglesBox = document.createElement('div');
	togglesBox.className = 'sg-toggles';

	const mkToggle = (labelText, onChange) => {
		const lbl = document.createElement('label');
		lbl.className = 'sg-toggle';
		const cb = document.createElement('input');
		cb.type = 'checkbox';
		cb.addEventListener('change', () => onChange(cb.checked));
		const sp = document.createElement('span');
		sp.textContent = labelText;
		lbl.append(cb, sp);
		return { lbl, cb };
	};

	const tSkin = mkToggle('仅看有皮肤', v => { state.onlyWithSkin = v; state.page = 1; renderGrid(); });
	const tFav = mkToggle('仅看收藏', v => { state.onlyFav = v; state.page = 1; renderGrid(); });
	const tBanned = mkToggle('仅看已禁用', v => { state.onlyBanned = v; state.page = 1; renderGrid(); });
	const tEq = mkToggle('仅看已穿戴', v => { state.onlyEquipped = v; state.page = 1; renderGrid(); });
	togglesBox.append(tSkin.lbl, tFav.lbl, tBanned.lbl, tEq.lbl);

	const closeBtn = document.createElement('button');
	closeBtn.className = 'sg-close-btn';
	closeBtn.textContent = '关闭 (Esc)';
	closeBtn.addEventListener('click', closeShoushaGallery);

	topbar.append(tabs, groupsBox, searchInput, togglesBox, closeBtn);

	// ---- 主体（左包栏 + 右网格） ----
	const body = document.createElement('div');
	body.className = 'sg-body';

	const sidebar = document.createElement('div');
	sidebar.className = 'sg-sidebar';
	const packBtns = new Map();
	const packBanBtns = new Map();

	const syncSidebarBanState = () => {
		for (const [pid, rowBtn] of packBtns.entries()) {
			if (pid === 'all') continue;
			const banned = isPackBanned(pid);
			rowBtn.classList.toggle('is-banned', banned);
			const banBtn = packBanBtns.get(pid);
			if (banBtn) {
				banBtn.classList.toggle('is-banned', banned);
				banBtn.textContent = banned ? '已禁' : '禁';
				banBtn.title = banned ? '点击恢复启用该武将包' : '点击禁用整个武将包';
			}
		}
	};

	const addPackBtn = (id, label, count, isThird) => {
		const b = document.createElement('div');
		b.className = `sg-pack-btn${isThird ? ' is-third' : ''}`;
		b.setAttribute('role', 'button');
		const nm = document.createElement('span');
		nm.className = 'sg-pack-name';
		nm.textContent = label;
		const ct = document.createElement('span');
		ct.className = 'sg-pack-count';
		ct.textContent = String(count);
		b.append(nm, ct);
		if (id !== 'all') {
			const banBtn = document.createElement('button');
			banBtn.type = 'button';
			banBtn.className = 'sg-pack-ban-btn';
			banBtn.addEventListener('click', ev => {
				ev.stopPropagation();
				const res = togglePackBan(id);
				if (res.blockedLastPack) {
					showToast(shadow, '至少需保留 1 个启用中的武将包');
					return;
				}
				syncSidebarBanState();
				renderBanBar();
				renderGrid();
				showToast(shadow, res.banned ? `已禁用武将包：${label}（进局生效）` : `已恢复武将包：${label}`);
			});
			packBanBtns.set(id, banBtn);
			b.appendChild(banBtn);
		}
		b.addEventListener('click', () => {
			state.packId = id;
			state.page = 1;
			renderAll();
		});
		packBtns.set(id, b);
		sidebar.appendChild(b);
	};

	addPackBtn('all', '全部武将', catalog.characters.length, false);
	const knownPackIds = new Set();
	for (const p of catalog.packs) {
		knownPackIds.add(p.id);
		addPackBtn(p.id, p.name, p.count, p.isThirdParty);
	}
	// 兜底显示已禁用但当前未加载进 catalog 的扩展包，确保随时可一键恢复
	for (const bpid of getBannedPacks()) {
		if (knownPackIds.has(bpid)) continue;
		addPackBtn(bpid, PACK_FALLBACK_NAMES[bpid] || lib.translate?.[`${bpid}_character_config`] || bpid, 0, true);
	}

	const main = document.createElement('div');
	main.className = 'sg-main';

	const banBar = document.createElement('div');
	banBar.className = 'sg-ban-bar';
	const banBarSummary = document.createElement('span');
	const banBarActions = document.createElement('div');
	banBarActions.className = 'sg-ban-bar-actions';
	banBar.append(banBarSummary, banBarActions);

	let selectedPresetId = '';
	let presetFormOpen = false;
	const SEX_FILTER_LABELS = { none: '不限性别', male: '全男将专场', female: '全女将专场' };

	const renderBanBar = () => {
		const { packCount, charCount, sexFilter } = getBanCounts();
		banBar.classList.toggle('is-hidden', state.mode === 'skins');
		const sexTag = sexFilter !== 'none' ? ` · ${SEX_FILTER_LABELS[sexFilter]}` : '';
		const modeHint = state.batchBanMode
			? '【批量点选模式】点卡片快禁/启'
			: '右键或点右下角「禁」快禁/启单将';
		banBarSummary.textContent = `已禁 ${packCount} 包 · ${charCount} 将${sexTag} ｜ ${modeHint}`;
		banBarActions.textContent = '';

		// 性别专场下拉
		const sexSel = document.createElement('select');
		sexSel.className = 'sg-ban-select';
		sexSel.title = '性别专场过滤（进局即时生效）';
		for (const [val, lbl] of [
			['none', '性别：不限'],
			['male', '全男将专场'],
			['female', '全女将专场'],
		]) {
			const opt = document.createElement('option');
			opt.value = val;
			opt.textContent = lbl;
			if (val === sexFilter) opt.selected = true;
			sexSel.appendChild(opt);
		}
		sexSel.addEventListener('change', () => {
			const next = setSexFilter(sexSel.value);
			renderBanBar();
			renderGrid();
			showToast(shadow, `已切换：${SEX_FILTER_LABELS[next]}（进局即时生效）`);
		});
		banBarActions.appendChild(sexSel);

		// 一键「仅留手杀常用将」
		const qualityBtn = document.createElement('button');
		qualityBtn.type = 'button';
		qualityBtn.className = 'sg-ban-mini-btn';
		qualityBtn.title = '禁用怀旧/DIY/Key/外服/联名/线下等非核心官方包，保留手杀核心与全部第三方扩展包';
		qualityBtn.textContent = '仅留手杀常用将';
		qualityBtn.onclick = () => {
			const res = applyShoushaQualityPreset(catalog.packs.map(p => p.id));
			syncSidebarBanState();
			renderBanBar();
			renderGrid();
			showToast(shadow, `已启用手杀常用将预设（已禁 ${res.bannedPackCount} 个非核心包，扩展包已保留）`);
		};
		banBarActions.appendChild(qualityBtn);

		// 自定义禁将方案下拉 + 存为方案（内联输入框，绝不用 window.prompt） + 删方案
		const presets = getBanPresets();
		if (selectedPresetId && !presets.some(p => p.id === selectedPresetId)) {
			selectedPresetId = '';
		}
		const presetSel = document.createElement('select');
		presetSel.className = 'sg-ban-select';
		presetSel.title = '切换已保存的禁将方案';
		const placeholderOpt = document.createElement('option');
		placeholderOpt.value = '';
		placeholderOpt.textContent = presets.length > 0 ? '切换方案…' : '暂无方案';
		presetSel.appendChild(placeholderOpt);
		for (const p of presets) {
			const opt = document.createElement('option');
			opt.value = p.id;
			opt.textContent = `${p.name}（${p.bannedPacks.length}包/${p.bannedChars.length}将）`;
			if (p.id === selectedPresetId) opt.selected = true;
			presetSel.appendChild(opt);
		}
		presetSel.addEventListener('change', () => {
			const pid = presetSel.value;
			selectedPresetId = pid;
			if (!pid) {
				renderBanBar();
				return;
			}
			const applied = applyBanPreset(pid);
			syncSidebarBanState();
			renderBanBar();
			renderGrid();
			if (applied) {
				showToast(shadow, `已应用方案：${applied.name}`);
			}
		});
		banBarActions.appendChild(presetSel);

		if (presetFormOpen) {
			const form = document.createElement('span');
			form.className = 'sg-ban-preset-form';
			const pInput = document.createElement('input');
			pInput.type = 'text';
			pInput.maxLength = 16;
			pInput.className = 'sg-ban-preset-input';
			pInput.placeholder = '方案名（如：经典素将）';
			const confirmSave = () => {
				const saved = saveBanPreset(pInput.value);
				selectedPresetId = saved.id;
				presetFormOpen = false;
				renderBanBar();
				showToast(shadow, `已保存禁将方案：${saved.name}`);
			};
			pInput.addEventListener('keydown', ev => {
				ev.stopPropagation();
				if (ev.key === 'Enter') {
					ev.preventDefault();
					confirmSave();
				} else if (ev.key === 'Escape') {
					ev.preventDefault();
					presetFormOpen = false;
					renderBanBar();
				}
			});
			const okBtn = document.createElement('button');
			okBtn.type = 'button';
			okBtn.className = 'sg-ban-mini-btn is-active';
			okBtn.textContent = '保存';
			okBtn.onclick = confirmSave;
			const cancelBtn = document.createElement('button');
			cancelBtn.type = 'button';
			cancelBtn.className = 'sg-ban-mini-btn';
			cancelBtn.textContent = '取消';
			cancelBtn.onclick = () => {
				presetFormOpen = false;
				renderBanBar();
			};
			form.append(pInput, okBtn, cancelBtn);
			banBarActions.appendChild(form);
			requestAnimationFrame(() => pInput.focus());
		} else {
			const savePresetBtn = document.createElement('button');
			savePresetBtn.type = 'button';
			savePresetBtn.className = 'sg-ban-mini-btn';
			savePresetBtn.textContent = '存为方案';
			savePresetBtn.onclick = () => {
				presetFormOpen = true;
				renderBanBar();
			};
			banBarActions.appendChild(savePresetBtn);
		}

		if (selectedPresetId) {
			const delPresetBtn = document.createElement('button');
			delPresetBtn.type = 'button';
			delPresetBtn.className = 'sg-ban-mini-btn is-danger';
			delPresetBtn.textContent = '删方案';
			delPresetBtn.onclick = () => {
				const cur = presets.find(p => p.id === selectedPresetId);
				deleteBanPreset(selectedPresetId);
				selectedPresetId = '';
				renderBanBar();
				showToast(shadow, cur ? `已删除方案：${cur.name}` : '已删除方案');
			};
			banBarActions.appendChild(delPresetBtn);
		}

		if (state.packId !== 'all') {
			const curPackBanned = isPackBanned(state.packId);
			const packObj = catalog.packs.find(p => p.id === state.packId);
			const packName = packObj?.name || PACK_FALLBACK_NAMES[state.packId] || state.packId;
			const packCharIds = catalog.characters.filter(c => c.packId === state.packId).map(c => c.id);

			const togglePackBtn = document.createElement('button');
			togglePackBtn.type = 'button';
			togglePackBtn.className = `sg-ban-mini-btn${curPackBanned ? ' is-active' : ' is-danger'}`;
			togglePackBtn.textContent = curPackBanned ? '启用此包' : '禁用整包';
			togglePackBtn.onclick = () => {
				const res = togglePackBan(state.packId);
				if (res.blockedLastPack) {
					showToast(shadow, '至少需保留 1 个启用中的武将包');
					return;
				}
				syncSidebarBanState();
				renderBanBar();
				renderGrid();
				showToast(shadow, res.banned ? `已禁用武将包：${packName}` : `已恢复武将包：${packName}`);
			};
			banBarActions.appendChild(togglePackBtn);

			if (packCharIds.length > 0) {
				const banAllBtn = document.createElement('button');
				banAllBtn.type = 'button';
				banAllBtn.className = 'sg-ban-mini-btn';
				banAllBtn.textContent = '本包武将全禁';
				banAllBtn.onclick = () => {
					batchSetCharsBan(packCharIds, true);
					renderBanBar();
					renderGrid();
					showToast(shadow, `已禁用「${packName}」内 ${packCharIds.length} 名武将`);
				};
				const unbanAllBtn = document.createElement('button');
				unbanAllBtn.type = 'button';
				unbanAllBtn.className = 'sg-ban-mini-btn';
				unbanAllBtn.textContent = '本包武将全开';
				unbanAllBtn.onclick = () => {
					batchSetCharsBan(packCharIds, false);
					renderBanBar();
					renderGrid();
					showToast(shadow, `已解除「${packName}」内 ${packCharIds.length} 名武将的禁用`);
				};
				banBarActions.append(banAllBtn, unbanAllBtn);
			}
		}

		const batchBtn = document.createElement('button');
		batchBtn.type = 'button';
		batchBtn.className = `sg-ban-mini-btn${state.batchBanMode ? ' is-active' : ''}`;
		batchBtn.textContent = state.batchBanMode ? '退出批量点选' : '批量点选禁用';
		batchBtn.onclick = () => {
			state.batchBanMode = !state.batchBanMode;
			renderBanBar();
		};
		banBarActions.appendChild(batchBtn);

		const clearBtn = document.createElement('button');
		clearBtn.type = 'button';
		clearBtn.className = 'sg-ban-mini-btn';
		clearBtn.textContent = '清空全部禁用';
		clearBtn.disabled = packCount + charCount === 0 && sexFilter === 'none';
		clearBtn.onclick = () => {
			const res = clearAllBans();
			syncSidebarBanState();
			renderBanBar();
			renderGrid();
			showToast(shadow, `已清空禁用（恢复 ${res.clearedPacks} 个武将包、${res.clearedChars} 名武将）`);
		};
		banBarActions.appendChild(clearBtn);
	};

	const gridScroll = document.createElement('div');
	gridScroll.className = 'sg-grid-scroll';
	const grid = document.createElement('div');
	grid.className = 'sg-grid';
	gridScroll.appendChild(grid);

	const pager = document.createElement('div');
	pager.className = 'sg-pager';
	main.append(banBar, gridScroll, pager);

	body.append(sidebar, main);
	backdrop.append(topbar, body);

	// ---- 详情弹层 ----
	const closeDetail = () => {
		stopVoicePreview();
		const mask = shadow.getElementById('sg-detail-mask');
		if (mask) mask.remove();
		state.detailOpen = false;
	};

	const openDetail = (charId, initialSkinRelPath = null) => {
		closeDetail();
		const assetBase = getAssetBase();
		let entry = catalog.charById.get(charId);
		if (!entry) {
			const fallbackSkins = (skinsIndex[charId] || []).map(file => {
				const relPath = buildSkinRelPath(charId, file);
				return {
					name: file.replace(/\.(jpg|jpeg|png|webp)$/i, ''),
					file,
					relPath,
					url: `${assetBase}${relPath}`,
				};
			});
			entry = {
				id: charId,
				name: lib.translate?.[charId] || charId,
				title: '',
				sex: 'male',
				group: 'unknown',
				hpText: '',
				packId: 'unpacked_skin',
				skills: [],
				intro: '该武将所属扩展包当前未加载，仍可在此预览或穿戴本地皮肤。',
				defaultImg: `${assetBase}image/character/${charId}.jpg`,
				fallbackImg: `${assetBase}image/character/default_silhouette_male.jpg`,
				skins: fallbackSkins,
			};
		}

		const options = [
			{ name: '默认原画', relPath: null, url: entry.defaultImg },
			...entry.skins,
		];
		const curEquipped = getEquippedSkin(entry.id);
		let selectedIdx = 0;
		if (initialSkinRelPath) {
			const found = options.findIndex(o => o.relPath === initialSkinRelPath);
			if (found >= 0) selectedIdx = found;
		} else if (curEquipped) {
			const found = options.findIndex(o => o.relPath === curEquipped.relPath);
			if (found >= 0) selectedIdx = found;
		}

		state.detailOpen = true;
		const mask = document.createElement('div');
		mask.id = 'sg-detail-mask';
		mask.className = 'sg-detail-mask';
		mask.addEventListener('click', ev => {
			if (ev.target === mask) closeDetail();
		});

		const modal = document.createElement('div');
		modal.className = 'sg-detail-modal';

		const dBody = document.createElement('div');
		dBody.className = 'sg-detail-body';

		const left = document.createElement('div');
		left.className = 'sg-detail-left';

		const previewBox = document.createElement('div');
		previewBox.className = 'sg-preview-box';
		const previewImg = document.createElement('img');
		previewImg.alt = entry.name;
		previewImg.addEventListener('error', () => {
			if (previewImg.src !== entry.fallbackImg) previewImg.src = entry.fallbackImg;
		});
		const previewLbl = document.createElement('div');
		previewLbl.className = 'sg-preview-label';
		previewBox.append(previewImg, previewLbl);

		const thumbs = document.createElement('div');
		thumbs.className = 'sg-thumbs';
		const thumbEls = [];

		const equipBtn = document.createElement('button');
		equipBtn.className = 'sg-btn is-primary';

		const syncDetailSelection = () => {
			const opt = options[selectedIdx] || options[0];
			previewImg.src = opt.url;
			bindAdaptiveImgPosition(previewImg);
			const eq = getEquippedSkin(entry.id);
			const isThisEquipped = opt.relPath ? eq?.relPath === opt.relPath : !eq;
			previewLbl.textContent = `${opt.name}${isThisEquipped ? '（当前使用）' : ''}`;
			thumbEls.forEach((el, idx) => el.classList.toggle('is-active', idx === selectedIdx));
			if (opt.relPath) {
				equipBtn.textContent = isThisEquipped ? '当前已穿戴' : '穿戴此皮肤';
			} else {
				equipBtn.textContent = isThisEquipped ? '当前为默认原画' : '还原默认原画';
			}
		};

		options.forEach((opt, idx) => {
			const t = document.createElement('div');
			t.className = 'sg-thumb';
			const ti = document.createElement('img');
			ti.src = opt.url;
			ti.alt = opt.name;
			ti.loading = 'lazy';
			ti.addEventListener('error', () => {
				if (ti.src !== entry.fallbackImg) ti.src = entry.fallbackImg;
			});
			bindAdaptiveImgPosition(ti);
			const tl = document.createElement('div');
			tl.className = 'sg-thumb-lbl';
			tl.textContent = opt.relPath ? opt.name : '原画';
			t.append(ti, tl);
			t.addEventListener('click', () => {
				selectedIdx = idx;
				syncDetailSelection();
			});
			thumbEls.push(t);
			thumbs.appendChild(t);
		});

		left.append(previewBox, thumbs);

		const right = document.createElement('div');
		right.className = 'sg-detail-right';

		const head = document.createElement('div');
		head.className = 'sg-detail-head';
		const nameEl = document.createElement('div');
		nameEl.className = 'sg-detail-name';
		nameEl.textContent = entry.name;
		head.appendChild(nameEl);
		if (entry.title) {
			const titleEl = document.createElement('div');
			titleEl.className = 'sg-detail-title';
			titleEl.textContent = entry.title;
			head.appendChild(titleEl);
		}
		const allCharVoices = [];
		const skillVoicesMap = new Map();
		for (const sk of entry.skills) {
			const vs = resolveSkillVoices(sk.id, entry.id, catalog.skillMap, catalog.translateMap, assetBase);
			skillVoicesMap.set(sk.id, vs);
			allCharVoices.push(...vs);
		}
		const dieVoices = resolveDieVoices(entry, catalog.translateMap, assetBase);
		allCharVoices.push(...dieVoices);
		const dedupedAllVoices = dedupeVoices(allCharVoices);

		if (dedupedAllVoices.length > 0) {
			let allIdx = 0;
			const randVoiceBtn = document.createElement('button');
			randVoiceBtn.type = 'button';
			randVoiceBtn.className = 'sg-voice-btn';
			const rvIco = document.createElement('img');
			rvIco.className = 'sg-voice-ico';
			rvIco.src = `${getExtBase()}assets/gallery/chr_spell_voice.png`;
			rvIco.alt = '';
			randVoiceBtn.append(rvIco, document.createTextNode('随机试听'));
			randVoiceBtn.addEventListener('click', () => {
				const v = dedupedAllVoices[allIdx % dedupedAllVoices.length];
				allIdx++;
				playVoicePreview(v, randVoiceBtn, shadow);
			});
			head.appendChild(randVoiceBtn);
		}
		right.appendChild(head);

		const meta = document.createElement('div');
		meta.className = 'sg-detail-meta';
		const gInfo = GROUP_COLORS[entry.group];
		const packInfo = catalog.packs.find(p => p.id === entry.packId);
		const tags = [
			gInfo ? `${gInfo.label}势力` : entry.group,
			SEX_LABELS[entry.sex] || entry.sex,
			entry.hpText ? `体力 ${entry.hpText}` : null,
			packInfo ? `武将包：${packInfo.name}` : null,
			isPackBanned(entry.packId) ? '所属武将包已禁用' : null,
			`皮肤 ${entry.skins.length} 款`,
			`ID: ${entry.id}`,
		].filter(Boolean);
		for (const txt of tags) {
			const sp = document.createElement('span');
			sp.className = 'sg-meta-tag';
			sp.textContent = txt;
			meta.appendChild(sp);
		}
		right.appendChild(meta);

		const voiceHint = document.createElement('div');
		voiceHint.className = 'sg-voice-hint';
		voiceHint.textContent = '提示：点击技能或台词即可试听原版配音（内置 728 款皮肤当前共用武将原版语音）。';
		right.appendChild(voiceHint);

		if (entry.skills.length === 0) {
			const skEmpty = document.createElement('div');
			skEmpty.className = 'sg-skill-card';
			skEmpty.textContent = '暂无技能信息';
			right.appendChild(skEmpty);
		} else {
			for (const sk of entry.skills) {
				const sc = document.createElement('div');
				sc.className = 'sg-skill-card';
				const skHead = document.createElement('div');
				skHead.className = 'sg-skill-head';
				const sn = document.createElement('div');
				sn.className = 'sg-skill-name';
				sn.textContent = `【${sk.name}】`;
				skHead.appendChild(sn);

				const voices = skillVoicesMap.get(sk.id) || [];
				if (voices.length > 0) {
					let skIdx = 0;
					const playBtn = document.createElement('button');
					playBtn.type = 'button';
					playBtn.className = 'sg-voice-btn';
					const spIco = document.createElement('img');
					spIco.className = 'sg-voice-ico';
					spIco.src = `${getExtBase()}assets/gallery/chr_spell_voice.png`;
					spIco.alt = '';
					playBtn.append(spIco, document.createTextNode('试听'));
					playBtn.addEventListener('click', () => {
						const v = voices[skIdx % voices.length];
						skIdx++;
						playVoicePreview(v, playBtn, shadow);
					});
					skHead.appendChild(playBtn);
				}

				const sd = document.createElement('div');
				sd.className = 'sg-skill-desc';
				sd.textContent = sk.desc || '暂无技能描述';
				sc.append(skHead, sd);

				if (voices.length > 0) {
					const vList = document.createElement('div');
					vList.className = 'sg-voice-list';
					voices.forEach((v, idx) => {
						const row = document.createElement('button');
						row.type = 'button';
						row.className = 'sg-voice-item';
						const tag = document.createElement('span');
						tag.className = 'sg-voice-item-tag';
						tag.textContent = `🔊 ${v.label || `配音 ${idx + 1}`}`;
						const txt = document.createElement('span');
						txt.className = 'sg-voice-item-txt';
						txt.textContent = v.text || '点击试听此条语音';
						row.append(tag, txt);
						row.addEventListener('click', () => playVoicePreview(v, row, shadow));
						vList.appendChild(row);
					});
					sc.appendChild(vList);
				}
				right.appendChild(sc);
			}
		}

		if (dieVoices.length > 0) {
			const dc = document.createElement('div');
			dc.className = 'sg-skill-card is-die';
			const dHead = document.createElement('div');
			dHead.className = 'sg-skill-head';
			const dn = document.createElement('div');
			dn.className = 'sg-skill-name';
			dn.textContent = '阵亡语音';
			let dieIdx = 0;
			const dieBtn = document.createElement('button');
			dieBtn.type = 'button';
			dieBtn.className = 'sg-voice-btn';
			const dIco = document.createElement('img');
			dIco.className = 'sg-voice-ico';
			dIco.src = `${getExtBase()}assets/gallery/chr_spell_voice.png`;
			dIco.alt = '';
			dieBtn.append(dIco, document.createTextNode('试听阵亡'));
			dieBtn.addEventListener('click', () => {
				const v = dieVoices[dieIdx % dieVoices.length];
				dieIdx++;
				playVoicePreview(v, dieBtn, shadow);
			});
			dHead.append(dn, dieBtn);
			dc.appendChild(dHead);

			const dvList = document.createElement('div');
			dvList.className = 'sg-voice-list';
			dieVoices.forEach((v, idx) => {
				const row = document.createElement('button');
				row.type = 'button';
				row.className = 'sg-voice-item';
				const tag = document.createElement('span');
				tag.className = 'sg-voice-item-tag';
				tag.textContent = `🔊 ${v.label || `阵亡 ${idx + 1}`}`;
				const txt = document.createElement('span');
				txt.className = 'sg-voice-item-txt';
				txt.textContent = v.text || '点击试听阵亡语音';
				row.append(tag, txt);
				row.addEventListener('click', () => playVoicePreview(v, row, shadow));
				dvList.appendChild(row);
			});
			dc.appendChild(dvList);
			right.appendChild(dc);
		}

		if (entry.intro) {
			const introEl = document.createElement('div');
			introEl.className = 'sg-intro';
			introEl.textContent = entry.intro;
			right.appendChild(introEl);
		}

		dBody.append(left, right);

		const dFoot = document.createElement('div');
		dFoot.className = 'sg-detail-foot';

		const favBtn = document.createElement('button');
		const syncFavBtn = () => {
			const fav = isFavourite(entry.id);
			favBtn.className = `sg-btn${fav ? ' is-fav' : ''}`;
			favBtn.textContent = fav ? '★ 已收藏' : '☆ 收藏武将';
		};
		syncFavBtn();
		favBtn.addEventListener('click', () => {
			const fav = toggleFavourite(entry.id);
			syncFavBtn();
			renderGrid();
			showToast(shadow, fav ? `已收藏 ${entry.name}` : `已取消收藏 ${entry.name}`);
		});

		const banBtn = document.createElement('button');
		const syncBanBtn = () => {
			const banned = isCharBanned(entry.id);
			banBtn.className = `sg-btn${banned ? ' is-ban' : ''}`;
			banBtn.textContent = banned ? '已禁用（点击恢复）' : '禁用此武将';
		};
		syncBanBtn();
		banBtn.addEventListener('click', () => {
			const banned = toggleCharBan(entry.id);
			syncBanBtn();
			renderBanBar();
			renderGrid();
			showToast(shadow, banned ? `已禁用武将：${entry.name}（全模式立即生效）` : `已恢复启用武将：${entry.name}`);
		});

		equipBtn.addEventListener('click', () => {
			const opt = options[selectedIdx] || options[0];
			if (opt.relPath) {
				saveEquippedSkin(entry.id, opt);
				showToast(shadow, `已为「${entry.name}」穿戴皮肤：${opt.name}`);
			} else {
				saveEquippedSkin(entry.id, null);
				showToast(shadow, `已还原「${entry.name}」默认原画`);
			}
			syncDetailSelection();
			renderGrid();
		});

		const dClose = document.createElement('button');
		dClose.className = 'sg-btn';
		dClose.textContent = '关闭';
		dClose.addEventListener('click', closeDetail);

		dFoot.append(banBtn, favBtn, equipBtn, dClose);
		modal.append(dBody, dFoot);
		mask.appendChild(modal);
		shadow.appendChild(mask);

		syncDetailSelection();
	};

	const renderPager = (totalItems, perPage) => {
		pager.textContent = '';
		const totalPages = Math.max(1, Math.ceil(totalItems / perPage));
		if (state.page > totalPages) state.page = totalPages;

		const mkBtn = (text, disabled, fn) => {
			const b = document.createElement('button');
			b.className = 'sg-page-btn';
			b.textContent = text;
			b.disabled = disabled;
			b.addEventListener('click', () => {
				fn();
				renderGrid();
				gridScroll.scrollTop = 0;
			});
			return b;
		};

		const info = document.createElement('span');
		info.textContent = `共 ${totalItems} 项 · 第 ${state.page} / ${totalPages} 页`;

		pager.append(
			mkBtn('首页', state.page <= 1, () => { state.page = 1; }),
			mkBtn('上一页', state.page <= 1, () => { state.page--; }),
			info,
			mkBtn('下一页', state.page >= totalPages, () => { state.page++; }),
			mkBtn('末页', state.page >= totalPages, () => { state.page = totalPages; }),
		);
	};

	const renderGrid = () => {
		grid.textContent = '';
		grid.classList.toggle('is-skins', state.mode === 'skins');

		if (state.mode === 'characters') {
			const filtered = catalog.characters.filter(c => {
				if (state.packId !== 'all' && c.packId !== state.packId) return false;
				if (!matchGroup(c.group, state.group)) return false;
				if (state.onlyWithSkin && c.skins.length === 0) return false;
				if (state.onlyFav && !isFavourite(c.id)) return false;
				if (state.onlyBanned && !getCharBanReason(c.id, c.packId)) return false;
				if (state.search && !c.searchText.includes(state.search)) return false;
				return true;
			});

			const start = (state.page - 1) * CHARS_PER_PAGE;
			const pageItems = filtered.slice(start, start + CHARS_PER_PAGE);
			renderPager(filtered.length, CHARS_PER_PAGE);

			if (pageItems.length === 0) {
				const empty = document.createElement('div');
				empty.className = 'sg-empty';
				empty.textContent = '没有符合筛选条件的武将';
				grid.appendChild(empty);
				return;
			}

			for (const c of pageItems) {
				const banReason = getCharBanReason(c.id, c.packId);
				const card = document.createElement('div');
				card.className = `sg-card${banReason ? ' is-banned' : ''}`;
				const eq = getEquippedSkin(c.id);
				const gInfo = GROUP_COLORS[c.group];
				if (gInfo && !banReason) card.style.borderColor = gInfo.border;

				const art = document.createElement('div');
				art.className = 'sg-card-art';
				const img = document.createElement('img');
				img.loading = 'lazy';
				img.decoding = 'async';
				img.alt = c.name;
				img.src = eq ? `${getAssetBase()}${eq.relPath}` : c.defaultImg;
				img.addEventListener('error', () => {
					if (img.src !== c.defaultImg && eq) img.src = c.defaultImg;
					else if (img.src !== c.fallbackImg) img.src = c.fallbackImg;
				});
				bindAdaptiveImgPosition(img);
				art.appendChild(img);

				const gb = document.createElement('span');
				gb.className = 'sg-badge-group';
				gb.textContent = gInfo?.label || '？';
				if (gInfo) gb.style.background = gInfo.bg;
				art.appendChild(gb);

				const br = document.createElement('div');
				br.className = 'sg-badges-right';
				if (banReason) {
					const bb = document.createElement('span');
					bb.className = `sg-badge-banned${banReason === 'sex' ? ' is-sex' : ''}`;
					bb.textContent = banReason === 'char' ? '已禁用' : (banReason === 'sex' ? '性限' : '包已禁');
					br.appendChild(bb);
				}
				if (isFavourite(c.id)) {
					const fb = document.createElement('span');
					fb.className = 'sg-badge-fav';
					fb.textContent = '★';
					br.appendChild(fb);
				}
				if (eq) {
					const eb = document.createElement('span');
					eb.className = 'sg-badge-equipped';
					eb.textContent = '已换肤';
					br.appendChild(eb);
				} else if (c.skins.length > 0) {
					const sb = document.createElement('span');
					sb.className = 'sg-badge-skin';
					sb.textContent = `${c.skins.length}皮`;
					br.appendChild(sb);
				}
				art.appendChild(br);

				const isSelfBanned = isCharBanned(c.id);
				const qBanBtn = document.createElement('button');
				qBanBtn.type = 'button';
				qBanBtn.className = `sg-card-ban-btn${isSelfBanned ? ' is-banned' : ''}`;
				qBanBtn.textContent = isSelfBanned ? '启' : '禁';
				qBanBtn.title = isSelfBanned ? '点击恢复启用此武将' : '点击禁用此武将';
				qBanBtn.addEventListener('click', ev => {
					ev.stopPropagation();
					const nextBanned = toggleCharBan(c.id);
					renderBanBar();
					renderGrid();
					showToast(shadow, nextBanned ? `已禁用武将：${c.name}` : `已恢复启用武将：${c.name}`);
				});
				art.appendChild(qBanBtn);

				const foot = document.createElement('div');
				foot.className = 'sg-card-foot';
				const t = document.createElement('div');
				t.className = 'sg-card-title';
				t.textContent = c.name;
				const sub = document.createElement('div');
				sub.className = 'sg-card-sub';
				sub.textContent = `${c.hpText ? `${c.hpText}血 · ` : ''}${c.skills.slice(0, 2).map(s => s.name).join(' / ') || c.id}`;
				foot.append(t, sub);

				card.append(art, foot);
				card.addEventListener('click', () => {
					if (state.batchBanMode) {
						const nextBanned = toggleCharBan(c.id);
						renderBanBar();
						renderGrid();
						showToast(shadow, nextBanned ? `已禁用武将：${c.name}` : `已恢复启用武将：${c.name}`);
					} else {
						openDetail(c.id);
					}
				});
				card.addEventListener('contextmenu', ev => {
					ev.preventDefault();
					ev.stopPropagation();
					const nextBanned = toggleCharBan(c.id);
					renderBanBar();
					renderGrid();
					showToast(shadow, nextBanned ? `已禁用武将：${c.name}` : `已恢复启用武将：${c.name}`);
				});
				grid.appendChild(card);
			}
		} else {
			const filtered = catalog.allSkins.filter(sk => {
				if (!matchGroup(sk.group, state.group)) return false;
				if (state.onlyEquipped) {
					const eq = getEquippedSkin(sk.charId);
					if (!eq || eq.relPath !== sk.relPath) return false;
				}
				if (state.search && !sk.searchText.includes(state.search)) return false;
				return true;
			});

			const start = (state.page - 1) * SKINS_PER_PAGE;
			const pageItems = filtered.slice(start, start + SKINS_PER_PAGE);
			renderPager(filtered.length, SKINS_PER_PAGE);

			if (pageItems.length === 0) {
				const empty = document.createElement('div');
				empty.className = 'sg-empty';
				empty.textContent = '没有符合筛选条件的皮肤';
				grid.appendChild(empty);
				return;
			}

			for (const sk of pageItems) {
				const card = document.createElement('div');
				card.className = 'sg-card';
				const eq = getEquippedSkin(sk.charId);
				const isEq = eq?.relPath === sk.relPath;
				const gInfo = GROUP_COLORS[sk.group];
				if (isEq) card.style.borderColor = '#8ef5a8';
				else if (gInfo) card.style.borderColor = gInfo.border;

				const art = document.createElement('div');
				art.className = 'sg-card-art';
				const img = document.createElement('img');
				img.loading = 'lazy';
				img.decoding = 'async';
				img.alt = sk.skinName;
				img.src = sk.url;
				bindAdaptiveImgPosition(img);
				art.appendChild(img);

				const frameList = ['skin_frm_cs.png', 'skin_frm_ss.png', 'skin_frm_xy.png', 'skin_frm_jl.png'];
				const fIdx = Math.abs((sk.skinName || '').length + (sk.charId || '').length) % frameList.length;
				const frm = document.createElement('img');
				frm.className = 'sg-skin-frame';
				frm.src = `${getExtBase()}assets/gallery/${frameList[fIdx]}`;
				frm.alt = '';
				art.appendChild(frm);

				if (gInfo) {
					const gb = document.createElement('span');
					gb.className = 'sg-badge-group';
					gb.textContent = gInfo.label;
					gb.style.background = gInfo.bg;
					art.appendChild(gb);
				}

				if (isEq) {
					const br = document.createElement('div');
					br.className = 'sg-badges-right';
					const eb = document.createElement('span');
					eb.className = 'sg-badge-equipped';
					eb.textContent = '已穿戴';
					br.appendChild(eb);
					art.appendChild(br);
				}

				const foot = document.createElement('div');
				foot.className = 'sg-card-foot';
				const t = document.createElement('div');
				t.className = 'sg-card-title';
				t.textContent = sk.skinName;
				const sub = document.createElement('div');
				sub.className = 'sg-card-sub';
				sub.textContent = sk.charName;
				foot.append(t, sub);

				card.append(art, foot);
				card.addEventListener('click', () => openDetail(sk.charId, sk.relPath));
				grid.appendChild(card);
			}
		}
	};

	const renderAll = () => {
		tabChar.classList.toggle('is-active', state.mode === 'characters');
		tabSkin.classList.toggle('is-active', state.mode === 'skins');
		sidebar.classList.toggle('is-hidden', state.mode === 'skins');
		tSkin.lbl.style.display = state.mode === 'characters' ? '' : 'none';
		tFav.lbl.style.display = state.mode === 'characters' ? '' : 'none';
		tBanned.lbl.style.display = state.mode === 'characters' ? '' : 'none';
		tEq.lbl.style.display = state.mode === 'skins' ? '' : 'none';

		for (const [gid, btn] of groupBtns.entries()) {
			btn.classList.toggle('is-active', gid === state.group);
		}
		for (const [pid, btn] of packBtns.entries()) {
			btn.classList.toggle('is-active', pid === state.packId);
		}
		syncSidebarBanState();
		renderBanBar();
		renderGrid();
	};

	tabChar.addEventListener('click', () => {
		state.mode = 'characters';
		state.page = 1;
		renderAll();
	});
	tabSkin.addEventListener('click', () => {
		state.mode = 'skins';
		state.page = 1;
		renderAll();
	});

	keydownBound = ev => {
		if (ev.key !== 'Escape') return;
		ev.preventDefault();
		ev.stopPropagation();
		if (state.detailOpen) closeDetail();
		else closeShoushaGallery();
	};
	window.addEventListener('keydown', keydownBound, true);

	galleryInstance = {
		setMode(nextMode, nextCharId) {
			state.mode = nextMode === 'skins' ? 'skins' : 'characters';
			state.page = 1;
			renderAll();
			if (nextCharId) openDetail(nextCharId);
		},
	};

	renderAll();
	if (initialCharId) {
		openDetail(initialCharId);
	}
}
