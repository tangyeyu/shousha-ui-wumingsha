// shoushaQuickSearch.js — 手杀局内快捷卡牌/技能/武将搜索（Alt+F）
// 原则：独立 Shadow DOM、懒加载指纹缓存、零外部资源、零 backdrop-filter、零 vw/vh、零 Date.now
import { lib } from 'noname';
import { openShoushaGallery } from './shoushaGallery.js';

const HOST_ID = 'shousha-quick-search-host';
const MAX_RESULTS = 40;

const CATEGORIES = [
	{ id: 'all', label: '全部' },
	{ id: 'character', label: '武将' },
	{ id: 'skill', label: '技能' },
	{ id: 'card', label: '卡牌' },
];

const GROUP_LABELS = {
	wei: '魏',
	shu: '蜀',
	wu: '吴',
	qun: '群',
	shen: '神',
	jin: '晋',
	ye: '野',
	key: 'Key',
};

const TYPE_LABELS = {
	basic: '基本牌',
	trick: '锦囊牌',
	delay: '延时锦囊',
	equip: '装备牌',
};

let cachedIndex = null;
let cachedFingerprint = '';
let searchDebounceTimer = null;

function stripHtml(raw) {
	if (!raw || typeof raw !== 'string') return '';
	return raw
		.replace(/<br\s*\/?>/gi, ' ')
		.replace(/<[^>]+>/g, '')
		.replace(/&nbsp;/gi, ' ')
		.replace(/&lt;/gi, '<')
		.replace(/&gt;/gi, '>')
		.replace(/&amp;/gi, '&')
		.replace(/\s+/g, ' ')
		.trim();
}

function getIndexFingerprint() {
	const c = lib?.character && typeof lib.character === 'object' ? Object.keys(lib.character).length : 0;
	const s = lib?.skill && typeof lib.skill === 'object' ? Object.keys(lib.skill).length : 0;
	const k = lib?.card && typeof lib.card === 'object' ? Object.keys(lib.card).length : 0;
	return `${c}:${s}:${k}`;
}

function readCharacterFields(id, raw) {
	if (!raw) return null;
	const isArr = Array.isArray(raw);
	const group = (isArr ? raw[1] : raw.group) || '';
	const hp = isArr ? raw[2] : raw.hp;
	const skills = (isArr ? raw[3] : raw.skills) || [];
	return {
		group: String(group || ''),
		hpText: hp !== undefined && hp !== null ? `${hp}血` : '',
		skills: Array.isArray(skills) ? skills.filter(s => typeof s === 'string' && !s.startsWith('_')) : [],
	};
}

function buildSearchIndex() {
	const fp = getIndexFingerprint();
	if (cachedIndex && fp === cachedFingerprint) return cachedIndex;

	const translate = lib?.translate || {};
	const items = [];

	// 1. 武将索引
	if (lib?.character && typeof lib.character === 'object') {
		for (const [id, raw] of Object.entries(lib.character)) {
			const f = readCharacterFields(id, raw);
			if (!f) continue;
			const name = stripHtml(translate[id] || id);
			const groupLabel = GROUP_LABELS[f.group] || translate[f.group] || f.group;
			const skillNames = [];
			const skillDescs = [];
			for (const sid of f.skills) {
				const sName = stripHtml(translate[sid] || sid);
				const sDesc = stripHtml(translate[`${sid}_info`] || '');
				skillNames.push(sName);
				if (sDesc) skillDescs.push(`【${sName}】${sDesc}`);
			}
			const desc = skillDescs.join(' ') || '无技能描述';
			const meta = [groupLabel, f.hpText, skillNames.join(' / ')].filter(Boolean).join(' · ');
			items.push({
				kind: 'character',
				kindLabel: '武将',
				id,
				name,
				meta,
				desc,
				searchText: `${name} ${id} ${groupLabel} ${skillNames.join(' ')} ${desc}`.toLowerCase(),
			});
		}
	}

	// 2. 技能索引（仅收录带中文名或描述的非内部技能）
	if (lib?.skill && typeof lib.skill === 'object') {
		for (const id of Object.keys(lib.skill)) {
			if (!id || id.startsWith('_')) continue;
			const rawName = translate[id];
			const rawDesc = translate[`${id}_info`];
			if (!rawName && !rawDesc) continue;
			const name = stripHtml(rawName || id);
			const desc = stripHtml(rawDesc || '暂无技能描述');
			items.push({
				kind: 'skill',
				kindLabel: '技能',
				id,
				name,
				meta: `技能 ID: ${id}`,
				desc,
				searchText: `${name} ${id} ${desc}`.toLowerCase(),
			});
		}
	}

	// 3. 卡牌索引
	if (lib?.card && typeof lib.card === 'object') {
		for (const [id, info] of Object.entries(lib.card)) {
			if (!id || id.startsWith('_')) continue;
			const rawName = translate[id];
			const rawDesc = translate[`${id}_info`];
			if (!rawName && !rawDesc) continue;
			const name = stripHtml(rawName || id);
			const typeStr = TYPE_LABELS[info?.type] || translate[info?.type] || '';
			const subStr = info?.subtype ? (translate[info.subtype] || '') : '';
			const meta = [typeStr, subStr].filter(Boolean).join(' · ') || '卡牌';
			const desc = stripHtml(rawDesc || '暂无卡牌描述');
			items.push({
				kind: 'card',
				kindLabel: '卡牌',
				id,
				name,
				meta,
				desc,
				searchText: `${name} ${id} ${meta} ${desc}`.toLowerCase(),
			});
		}
	}

	cachedIndex = items;
	cachedFingerprint = fp;
	return items;
}

function buildStyles() {
	return `
:host {
	all: initial;
	font-family: "Microsoft YaHei", "PingFang SC", sans-serif;
}
.sqs-mask {
	position: fixed;
	inset: 0;
	background: rgba(8, 5, 3, 0.72);
	display: flex;
	align-items: flex-start;
	justify-content: center;
	padding-top: 64px;
	box-sizing: border-box;
	z-index: 10006;
}
.sqs-panel {
	width: min(760px, 92%);
	max-height: 78%;
	display: flex;
	flex-direction: column;
	border-radius: 12px;
	border: 1.5px solid rgba(232, 190, 102, 0.8);
	background: linear-gradient(180deg, rgba(38, 26, 16, 0.98), rgba(18, 12, 8, 0.99));
	box-shadow: 0 20px 56px rgba(0, 0, 0, 0.84);
	overflow: hidden;
	color: #f6e6be;
}
.sqs-head {
	display: flex;
	align-items: center;
	gap: 8px;
	padding: 12px 14px;
	border-bottom: 1px solid rgba(226, 184, 96, 0.28);
	background: rgba(24, 16, 10, 0.96);
}
.sqs-input {
	flex: 1 1 auto;
	min-width: 0;
	padding: 8px 12px;
	border-radius: 8px;
	border: 1px solid rgba(226, 184, 96, 0.52);
	background: rgba(12, 8, 5, 0.9);
	color: #fff2cc;
	font-size: 13.5px;
	outline: none;
}
.sqs-input:focus {
	border-color: #ffe28a;
	box-shadow: 0 0 0 2px rgba(255, 214, 112, 0.22);
}
.sqs-input::placeholder {
	color: rgba(224, 200, 152, 0.52);
}
.sqs-close {
	flex: 0 0 auto;
	padding: 7px 12px;
	border-radius: 8px;
	border: 1px solid rgba(226, 184, 96, 0.48);
	background: rgba(255, 214, 130, 0.1);
	color: #f6e4bc;
	font-size: 12px;
	font-weight: 700;
	cursor: pointer;
}
.sqs-close:hover {
	background: rgba(255, 214, 130, 0.22);
}
.sqs-tabs {
	display: flex;
	align-items: center;
	gap: 6px;
	padding: 8px 14px;
	border-bottom: 1px solid rgba(226, 184, 96, 0.2);
	background: rgba(20, 14, 9, 0.94);
}
.sqs-tab {
	padding: 4px 12px;
	border-radius: 999px;
	border: 1px solid rgba(226, 184, 96, 0.36);
	background: rgba(255, 214, 130, 0.06);
	color: #e6d1a4;
	font-size: 12px;
	font-weight: 700;
	cursor: pointer;
}
.sqs-tab.is-active {
	border-color: #ffe399;
	background: linear-gradient(180deg, #c98f32, #835416);
	color: #fff8e2;
}
.sqs-count {
	margin-left: auto;
	font-size: 11.5px;
	color: rgba(235, 212, 168, 0.72);
}
.sqs-list {
	flex: 1 1 auto;
	min-height: 180px;
	max-height: 460px;
	overflow-y: auto;
	padding: 10px 14px 14px;
	display: flex;
	flex-direction: column;
	gap: 8px;
}
.sqs-item {
	padding: 9px 12px;
	border-radius: 8px;
	border: 1px solid rgba(212, 172, 92, 0.28);
	background: rgba(14, 10, 6, 0.8);
}
.sqs-item-top {
	display: flex;
	align-items: center;
	gap: 8px;
	flex-wrap: wrap;
}
.sqs-badge {
	padding: 1px 6px;
	border-radius: 4px;
	font-size: 10.5px;
	font-weight: 700;
	color: #fff7dc;
	background: rgba(142, 96, 26, 0.85);
	border: 1px solid rgba(255, 224, 138, 0.55);
}
.sqs-badge.is-skill {
	background: rgba(42, 96, 148, 0.88);
	border-color: #8cc4ff;
}
.sqs-badge.is-card {
	background: rgba(40, 114, 62, 0.88);
	border-color: #8ef5a8;
}
.sqs-name {
	font-size: 13.5px;
	font-weight: 700;
	color: #ffe49e;
}
.sqs-meta {
	font-size: 11.5px;
	color: rgba(230, 206, 158, 0.72);
}
.sqs-jump-btn {
	margin-left: auto;
	padding: 2px 9px;
	border-radius: 6px;
	border: 1px solid rgba(232, 190, 102, 0.55);
	background: rgba(255, 214, 130, 0.12);
	color: #ffe6a8;
	font-size: 11px;
	font-weight: 700;
	cursor: pointer;
}
.sqs-jump-btn:hover {
	background: rgba(255, 214, 130, 0.26);
}
.sqs-desc {
	margin-top: 5px;
	font-size: 12px;
	line-height: 1.5;
	color: rgba(244, 232, 204, 0.9);
	word-break: break-word;
}
.sqs-empty {
	padding: 36px 12px;
	text-align: center;
	font-size: 13px;
	color: rgba(230, 206, 158, 0.68);
}
`;
}

export function isQuickSearchOpen() {
	return Boolean(document.getElementById(HOST_ID));
}

export function closeQuickSearch() {
	if (searchDebounceTimer) {
		clearTimeout(searchDebounceTimer);
		searchDebounceTimer = null;
	}
	const host = document.getElementById(HOST_ID);
	if (host) host.remove();
}

export function openQuickSearch() {
	if (isQuickSearchOpen()) return;

	const index = buildSearchIndex();
	let activeCategory = 'all';
	let query = '';

	const host = document.createElement('div');
	host.id = HOST_ID;
	host.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:10006;pointer-events:auto;';
	const shadow = host.attachShadow({ mode: 'open' });

	const style = document.createElement('style');
	style.textContent = buildStyles();
	shadow.appendChild(style);

	const mask = document.createElement('div');
	mask.className = 'sqs-mask';
	mask.addEventListener('click', ev => {
		if (ev.target === mask) closeQuickSearch();
	});

	const panel = document.createElement('div');
	panel.className = 'sqs-panel';
	panel.addEventListener('click', ev => ev.stopPropagation());

	const head = document.createElement('div');
	head.className = 'sqs-head';
	const input = document.createElement('input');
	input.type = 'text';
	input.className = 'sqs-input';
	input.placeholder = '输入武将名、技能、卡牌或关键词（空格分词，如：无视 防具 / 连环 / 摸四张）';
	input.spellcheck = false;
	input.autocomplete = 'off';

	const closeBtn = document.createElement('button');
	closeBtn.type = 'button';
	closeBtn.className = 'sqs-close';
	closeBtn.textContent = '关闭 (Esc)';
	closeBtn.onclick = closeQuickSearch;
	head.append(input, closeBtn);

	const tabs = document.createElement('div');
	tabs.className = 'sqs-tabs';
	const tabBtns = new Map();
	const countEl = document.createElement('span');
	countEl.className = 'sqs-count';

	const listEl = document.createElement('div');
	listEl.className = 'sqs-list';

	const renderResults = () => {
		listEl.textContent = '';
		const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
		if (terms.length === 0) {
			countEl.textContent = `已索引 ${index.length} 条记录`;
			const tip = document.createElement('div');
			tip.className = 'sqs-empty';
			tip.textContent = '请输入至少 1 个关键词开始查找（支持搜「连环」「无视防具」「摸四张」「乐不思蜀」等）';
			listEl.appendChild(tip);
			return;
		}

		const matched = [];
		for (const item of index) {
			if (activeCategory !== 'all' && item.kind !== activeCategory) continue;
			let ok = true;
			for (const t of terms) {
				if (!item.searchText.includes(t)) {
					ok = false;
					break;
				}
			}
			if (ok) matched.push(item);
		}

		const shown = matched.slice(0, MAX_RESULTS);
		countEl.textContent = matched.length > MAX_RESULTS
			? `命中 ${matched.length} 条（显示前 ${MAX_RESULTS} 条）`
			: `命中 ${matched.length} 条`;

		if (shown.length === 0) {
			const empty = document.createElement('div');
			empty.className = 'sqs-empty';
			empty.textContent = '未找到匹配项，试试缩短关键词或切换分类';
			listEl.appendChild(empty);
			return;
		}

		for (const item of shown) {
			const card = document.createElement('div');
			card.className = 'sqs-item';

			const top = document.createElement('div');
			top.className = 'sqs-item-top';

			const badge = document.createElement('span');
			badge.className = `sqs-badge${item.kind === 'skill' ? ' is-skill' : item.kind === 'card' ? ' is-card' : ''}`;
			badge.textContent = item.kindLabel;

			const nameEl = document.createElement('span');
			nameEl.className = 'sqs-name';
			nameEl.textContent = item.name;

			const metaEl = document.createElement('span');
			metaEl.className = 'sqs-meta';
			metaEl.textContent = item.meta;

			top.append(badge, nameEl, metaEl);

			if (item.kind === 'character') {
				const jumpBtn = document.createElement('button');
				jumpBtn.type = 'button';
				jumpBtn.className = 'sqs-jump-btn';
				jumpBtn.textContent = '去图鉴查看';
				jumpBtn.onclick = () => {
					closeQuickSearch();
					openShoushaGallery({ mode: 'characters', initialCharId: item.id });
				};
				top.appendChild(jumpBtn);
			}

			const descEl = document.createElement('div');
			descEl.className = 'sqs-desc';
			descEl.textContent = item.desc;

			card.append(top, descEl);
			listEl.appendChild(card);
		}
	};

	for (const cat of CATEGORIES) {
		const b = document.createElement('button');
		b.type = 'button';
		b.className = `sqs-tab${cat.id === activeCategory ? ' is-active' : ''}`;
		b.textContent = cat.label;
		b.onclick = () => {
			activeCategory = cat.id;
			for (const [cid, el] of tabBtns.entries()) {
				el.classList.toggle('is-active', cid === activeCategory);
			}
			renderResults();
		};
		tabBtns.set(cat.id, b);
		tabs.appendChild(b);
	}
	tabs.appendChild(countEl);

	input.addEventListener('keydown', ev => {
		if (ev.key === 'Escape') {
			ev.preventDefault();
			ev.stopPropagation();
			closeQuickSearch();
			return;
		}
		if (ev.altKey && (ev.key === 'f' || ev.key === 'F')) {
			ev.preventDefault();
			ev.stopPropagation();
			closeQuickSearch();
			return;
		}
		ev.stopPropagation();
	});

	input.addEventListener('input', () => {
		query = input.value;
		if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
		searchDebounceTimer = setTimeout(renderResults, 80);
	});

	panel.append(head, tabs, listEl);
	mask.appendChild(panel);
	shadow.appendChild(mask);
	document.body.appendChild(host);

	renderResults();
	requestAnimationFrame(() => input.focus());
}

export function toggleQuickSearch() {
	if (isQuickSearchOpen()) closeQuickSearch();
	else openQuickSearch();
}
