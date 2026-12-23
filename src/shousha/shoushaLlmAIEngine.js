// shoushaLlmAIEngine.js — 大模型 API 战术大脑纯逻辑与提示词引擎（零 Noname 依赖，可直接 Node 单测）

export const LLM_PROVIDERS = [
	{
		id: 'deepseek',
		label: 'DeepSeek',
		baseUrl: 'https://api.deepseek.com/v1',
		suggestedModel: 'deepseek-chat',
		requiresKey: true,
	},
	{
		id: 'siliconflow',
		label: '硅基流动',
		baseUrl: 'https://api.siliconflow.cn/v1',
		suggestedModel: 'Qwen/Qwen2.5-7B-Instruct',
		requiresKey: true,
	},
	{
		id: 'openai',
		label: 'OpenAI',
		baseUrl: 'https://api.openai.com/v1',
		suggestedModel: 'gpt-4o-mini',
		requiresKey: true,
	},
	{
		id: 'moonshot',
		label: 'Kimi',
		baseUrl: 'https://api.moonshot.cn/v1',
		suggestedModel: 'moonshot-v1-8k',
		requiresKey: true,
	},
	{
		id: 'zhipu',
		label: '智谱 GLM',
		baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
		suggestedModel: 'glm-4-flash',
		requiresKey: true,
	},
	{
		id: 'openrouter',
		label: 'OpenRouter',
		baseUrl: 'https://openrouter.ai/api/v1',
		suggestedModel: 'openai/gpt-4o-mini',
		requiresKey: true,
	},
	{
		id: 'ollama',
		label: 'Ollama 本地',
		baseUrl: 'http://localhost:11434/v1',
		suggestedModel: 'qwen2.5:7b',
		requiresKey: false,
	},
	{
		id: 'lmstudio',
		label: 'LM Studio 本地',
		baseUrl: 'http://localhost:1234/v1',
		suggestedModel: 'local-model',
		requiresKey: false,
	},
	{
		id: 'custom',
		label: '自定义兼容',
		baseUrl: '',
		suggestedModel: '',
		requiresKey: false,
	},
];

const NON_CHAT_MODEL_PATTERN = /(embedding|embed|whisper|tts|dall-e|moderation|rerank|bge-|audio-|realtime|flux|sdxl|stable-diffusion)/i;

const PRIORITY_MODEL_PATTERNS = [
	/^deepseek-chat$/i,
	/^deepseek-v3/i,
	/gpt-4o-mini/i,
	/qwen.*(2\.5|3).*(7b|14b|32b|72b|instruct|turbo|plus)/i,
	/^glm-4-flash/i,
	/claude.*(haiku|sonnet)/i,
	/gemini.*flash/i,
	/^moonshot-v1-8k$/i,
	/deepseek-r1/i,
];

function stripHtmlAndCollapse(text, maxLen = 120) {
	if (typeof text !== 'string') return '';
	const clean = text
		.replace(/<[^>]+>/g, '')
		.replace(/\s+/g, ' ')
		.trim();
	if (clean.length <= maxLen) return clean;
	return `${clean.slice(0, maxLen)}…`;
}

/**
 * 规范化 OpenAI 兼容接口地址，自动兼容裸域名、/v1、/chat/completions、/models 等写法
 */
export function normalizeEndpointUrls(rawBaseUrl) {
	const trimmed = typeof rawBaseUrl === 'string' ? rawBaseUrl.trim() : '';
	if (!trimmed) {
		return { ok: false, error: '请先填写 API 地址（Base URL）' };
	}

	let parsed;
	try {
		parsed = new URL(trimmed);
	} catch {
		return { ok: false, error: 'API 地址格式不正确，请以 http:// 或 https:// 开头' };
	}

	if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
		return { ok: false, error: '仅支持 http:// 或 https:// 协议的 API 地址' };
	}

	let path = parsed.pathname.replace(/\/+$/, '');
	path = path
		.replace(/\/chat\/completions$/i, '')
		.replace(/\/completions$/i, '')
		.replace(/\/models$/i, '')
		.replace(/\/+$/, '');

	if (!path) {
		path = '/v1';
	}

	const baseUrl = `${parsed.origin}${path}`;
	const isLocalOllamaLike =
		parsed.port === '11434' ||
		parsed.hostname === 'localhost' ||
		parsed.hostname === '127.0.0.1';

	return {
		ok: true,
		error: '',
		baseUrl,
		modelsUrl: `${baseUrl}/models`,
		chatUrl: `${baseUrl}/chat/completions`,
		ollamaTagsUrl: isLocalOllamaLike ? `${parsed.origin}/api/tags` : '',
		origin: parsed.origin,
	};
}

function getModelPriority(modelId) {
	for (let i = 0; i < PRIORITY_MODEL_PATTERNS.length; i++) {
		if (PRIORITY_MODEL_PATTERNS[i].test(modelId)) return i;
	}
	return PRIORITY_MODEL_PATTERNS.length;
}

/**
 * 解析 OpenAI / Ollama / 数组等模型列表响应，去重、过滤非对话模型并按常用程度排序
 */
export function parseModelsResponse(payload, { includeNonChat = false } = {}) {
	let rawItems = [];
	if (Array.isArray(payload)) {
		rawItems = payload;
	} else if (payload && Array.isArray(payload.data)) {
		rawItems = payload.data;
	} else if (payload && Array.isArray(payload.models)) {
		rawItems = payload.models;
	}

	const seen = new Set();
	const allIds = [];
	for (const item of rawItems) {
		let id = '';
		if (typeof item === 'string') {
			id = item.trim();
		} else if (item && typeof item === 'object') {
			const raw = item.id ?? item.name ?? item.model ?? '';
			id = typeof raw === 'string' ? raw.trim() : '';
		}
		if (!id || seen.has(id)) continue;
		seen.add(id);
		allIds.push(id);
	}

	let filtered = includeNonChat ? allIds : allIds.filter((id) => !NON_CHAT_MODEL_PATTERN.test(id));
	if (filtered.length === 0 && allIds.length > 0) {
		filtered = allIds.slice();
	}

	filtered.sort((a, b) => {
		const pa = getModelPriority(a);
		const pb = getModelPriority(b);
		if (pa !== pb) return pa - pb;
		return a.localeCompare(b);
	});

	return {
		models: filtered,
		totalRaw: allIds.length,
	};
}

/**
 * 生成三国杀宗师级系统提示词
 */
export function buildSystemPrompt({ mode = '', style = 'balanced', customPrompt = '' } = {}) {
	const modeRules = getModeStrategyHint(mode);
	const styleLine =
		style === 'aggressive'
			? '【风格倾向】偏激进：抓机会集火压血、敢用酒杀和爆发锦囊抢节奏。'
			: style === 'conservative'
				? '【风格倾向】偏稳健：注重留闪桃酒与防具保命，少冒无谓卖血风险。'
				: '【风格倾向】均衡宗师：兼顾爆发斩杀与下回合生存容错。';

	const parts = [
		'你是三国杀移动版（手杀）宗师级战术决策引擎。你只能依据给出的公开场面信息、行动者自己的手牌与引擎校验过的合法候选列表做出唯一决策，严禁编造不存在的牌、技能或目标。',
		'',
		'【核心战术原则】',
		'1. 模式与目标优先级：',
		modeRules,
		'2. 严谨牌序：优先过牌/摸牌（如无中生有、制衡类）→ 拆顺破防/解队友乐兵 → 铁索连环/喝酒/属性杀/决斗/AOE打爆发 → 合理挂装备补距离或防具。',
		'3. 防误伤与反卖血：避免在队友残血且大概率无闪/杀时盲开南蛮/万箭；避免无斩杀把握时白砍卖血将送牌（除非先破防/铁索高爆发）；切勿拆掉已受伤敌人的【白银狮子】帮其回血。',
		'4. 无懈与保命：关键【无懈可击】留给高收益锦囊（无中、拆顺关键牌、解队友乐/兵、致命决斗/AOE），不要浪费在无足轻重的小牌上。',
		'5. 弃牌生存阶梯：通常优先保留 桃/酒 > 无懈/闪 > 核心锦囊/关键防具 > 溢出杀/冗余装备；如手牌结构特殊或能配合技能则灵活取舍。',
		'6. 参考分用法：每个候选旁的 `ref` 是本地宗师启发式引擎的基线评分，请结合多牌连招、技能联动、血量斩杀线、距离防具与身份局势进行高阶判断；当你的战术推理更优时果断覆盖 `ref`。',
		styleLine,
		'',
		'【输出格式要求（极其重要）】',
		'- 只输出一个合法 JSON 对象，不要附加任何 Markdown 解释文字或多余代码块。',
		'- 单选决策：`{"choice": <整数id>, "reason": "<不超过24字的简短中文战术理由>"}`',
		'- 多张弃牌（提示要求选 k 个时）：`{"choices": [<k个不同整数id>], "reason": "<不超过24字的简短中文战术理由>"}`',
		'- 只能填写候选列表中真实存在的整数 `id`。',
	];

	const extra = stripHtmlAndCollapse(customPrompt, 400);
	if (extra) {
		parts.push('', '【玩家补充战术指令】', extra);
	}

	return parts.join('\n');
}

function getModeStrategyHint(mode) {
	const m = String(mode || '').toLowerCase();
	if (m.includes('doudizhu')) {
		return '- 斗地主：地主首轮强压脆皮/关键辅助并尽量击杀拿牌；农民之间严禁互打，配合集火地主并保护低血核心队友。';
	}
	if (m.includes('versus') || m.includes('2v2') || m.includes('3v3')) {
		return '- 2v2/团队对抗：优先集火对方低血或高威胁抗压位，利用先手与距离优势减员，避免火力分散。';
	}
	if (m.includes('guozhan')) {
		return '- 国战：注重势力隐藏与爆发时机，未确认敌对前谨慎拉仇恨，亮将配合己方大势力收割。';
	}
	if (m.includes('single') || m.includes('chess')) {
		return '- 单挑对决：重视卡差与每回合血线交换，控好防具和距离，避免断杀断防。';
	}
	return '- 军争身份局：主公稳守防反贼集火、忠臣保主兼压反贼核心、反贼明确集火主公或关键忠臣并防卖血将赚牌、内奸平衡双方血线避免过早暴露并留爆发牌收割残局。';
}

function formatPlayerLine(p) {
	const flags = [];
	if (p.linked) flags.push('连环');
	if (p.turnedOver) flags.push('翻面');
	const equipStr = Array.isArray(p.equips) && p.equips.length > 0 ? p.equips.join('/') : '无';
	const judgeStr = Array.isArray(p.judges) && p.judges.length > 0 ? p.judges.join('/') : '无';
	const skillStr = Array.isArray(p.skills) && p.skills.length > 0 ? p.skills.slice(0, 4).join('/') : '无';
	const flagSuffix = flags.length > 0 ? ` [${flags.join(',')}]` : '';
	return `- ${p.seat}号位 ${p.name} (${p.relation}) 血${p.hp}/${p.maxHp} 手牌${p.handCount}张 装备:${equipStr} 判定:${judgeStr} 技能:${skillStr}${flagSuffix}`;
}

/**
 * 构建紧凑、高信息密度且严格零作弊（不含任何敌方暗手牌）的决策用户提示词
 */
export function buildDecisionPrompt(snapshot = {}) {
	const {
		modeLabel = '身份局',
		roundNumber = 1,
		decisionType = 'phaseUse',
		decisionHint = '',
		pickCount = 1,
		self = {},
		players = [],
		recentLog = [],
		candidates = [],
	} = snapshot;

	const typeLabelMap = {
		phaseUse: '出牌/使用牌决策',
		wuxie: '无懈可击响应决策',
		dying: '濒死求桃/救援决策',
		respond: '响应出牌决策',
		discard: `弃牌决策（需弃置恰好 ${pickCount} 张）`,
		control: '选项/技能分支决策',
	};

	const lines = [];
	lines.push(`局面：${modeLabel} · 第${roundNumber}轮 · ${typeLabelMap[decisionType] || decisionType}`);
	if (decisionHint) {
		lines.push(`当前提示：${stripHtmlAndCollapse(decisionHint, 100)}`);
	}

	const selfFlags = [];
	if (self.linked) selfFlags.push('连环');
	if (self.turnedOver) selfFlags.push('翻面');
	const selfSkills = Array.isArray(self.skills)
		? self.skills.slice(0, 6).map((s) => (s.desc ? `${s.name}(${stripHtmlAndCollapse(s.desc, 36)})` : s.name)).join('；')
		: '无';
	const selfHand = Array.isArray(self.hand) && self.hand.length > 0 ? self.hand.join('、') : '空';
	const selfEquips = Array.isArray(self.equips) && self.equips.length > 0 ? self.equips.join('/') : '无';
	const selfJudges = Array.isArray(self.judges) && self.judges.length > 0 ? self.judges.join('/') : '无';

	lines.push('');
	lines.push(`【我方（行动者）】${self.seat || '?'}号位 ${self.name || '未知'} (${self.identity || self.group || '未知'}) 血${self.hp ?? '?'}/${self.maxHp ?? '?'}${selfFlags.length ? ` [${selfFlags.join(',')}]` : ''}`);
	lines.push(`- 装备:${selfEquips} | 判定:${selfJudges}`);
	lines.push(`- 技能:${selfSkills || '无'}`);
	lines.push(`- 己方手牌(${Array.isArray(self.hand) ? self.hand.length : 0}张):${selfHand}`);

	lines.push('');
	lines.push('【场上公开信息（不含他人暗手牌）】');
	for (const p of players) {
		lines.push(formatPlayerLine(p));
	}

	if (Array.isArray(recentLog) && recentLog.length > 0) {
		lines.push('');
		lines.push('【近期公开动作】');
		for (const entry of recentLog.slice(-6)) {
			lines.push(`- ${stripHtmlAndCollapse(entry, 64)}`);
		}
	}

	lines.push('');
	lines.push('【合法候选列表（只能从中选择）】');
	const safeCandidates = candidates.slice(0, 14);
	for (const c of safeCandidates) {
		const tags = Array.isArray(c.tags) && c.tags.length > 0 ? ` ${c.tags.join('')}` : '';
		const refStr = typeof c.refScore === 'number' && Number.isFinite(c.refScore) ? ` [ref=${c.refScore.toFixed(1)}]` : '';
		lines.push(`${c.id}: ${stripHtmlAndCollapse(c.label, 88)}${tags}${refStr}`);
	}

	lines.push('');
	if (pickCount > 1) {
		lines.push(`请返回恰好 ${pickCount} 个不同的合法 id，格式：{"choices":[id1,...],"reason":"简短理由"}`);
	} else {
		lines.push('请返回 1 个合法 id，格式：{"choice":id,"reason":"简短理由"}');
	}

	return lines.join('\n');
}

function sanitizeReason(reason) {
	if (typeof reason !== 'string') return '';
	return reason.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 36);
}

function extractFirstJsonObject(text) {
	const start = text.indexOf('{');
	if (start === -1) return null;
	let depth = 0;
	let inString = false;
	let escape = false;
	for (let i = start; i < text.length; i++) {
		const ch = text[i];
		if (escape) {
			escape = false;
			continue;
		}
		if (ch === '\\') {
			escape = true;
			continue;
		}
		if (ch === '"') {
			inString = !inString;
			continue;
		}
		if (inString) continue;
		if (ch === '{') depth++;
		else if (ch === '}') {
			depth--;
			if (depth === 0) {
				return text.slice(start, i + 1);
			}
		}
	}
	return null;
}

/**
 * 强校验解析 LLM 返回值：剥离 <think> 与代码块，拒绝一切越界/幻觉 ID 及重复弃牌 ID
 */
export function parseLlmChoice(rawText, validIds, pickCount = 1) {
	if (typeof rawText !== 'string' || !rawText.trim()) {
		return { ok: false, error: '模型返回内容为空' };
	}

	const validSet = new Set(Array.isArray(validIds) ? validIds.map((id) => Number(id)) : []);
	if (validSet.size === 0) {
		return { ok: false, error: '无有效候选 ID' };
	}

	const stripped = rawText
		.replace(/<think>[\s\S]*?<\/think>/gi, '')
		.replace(/```(?:json)?\s*([\s\S]*?)```/gi, '$1')
		.trim();

	let parsed = null;
	const jsonSlice = extractFirstJsonObject(stripped);
	if (jsonSlice) {
		try {
			parsed = JSON.parse(jsonSlice);
		} catch {
			parsed = null;
		}
	}

	const expected = Math.max(1, Math.floor(Number(pickCount) || 1));

	if (parsed && typeof parsed === 'object') {
		const reason = sanitizeReason(parsed.reason);
		if (expected === 1) {
			let rawId = parsed.choice;
			if (rawId === undefined && Array.isArray(parsed.choices) && parsed.choices.length === 1) {
				rawId = parsed.choices[0];
			}
			const numId = Number(rawId);
			if (Number.isInteger(numId) && validSet.has(numId)) {
				return { ok: true, choice: numId, choices: [numId], reason };
			}
			return { ok: false, error: `模型返回了非法候选 ID: ${String(rawId)}` };
		}

		if (Array.isArray(parsed.choices)) {
			const nums = parsed.choices.map((x) => Number(x));
			if (nums.length !== expected) {
				return { ok: false, error: `模型返回的弃牌数量(${nums.length})不等于要求(${expected})` };
			}
			const picked = new Set();
			for (const n of nums) {
				if (!Number.isInteger(n) || !validSet.has(n) || picked.has(n)) {
					return { ok: false, error: `模型返回了非法或重复的候选 ID: ${String(n)}` };
				}
				picked.add(n);
			}
			return { ok: true, choice: nums[0], choices: nums, reason };
		}
		return { ok: false, error: 'JSON 缺少 choices 数组' };
	}

	// 正则兜底（兼容部分模型略微不严格的 JSON 语法）
	if (expected === 1) {
		const match = stripped.match(/["']?choice["']?\s*:\s*(\d+)/i);
		if (match) {
			const numId = Number(match[1]);
			if (Number.isInteger(numId) && validSet.has(numId)) {
				const reasonMatch = stripped.match(/["']?reason["']?\s*:\s*["']([^"'\n]{1,40})["']/i);
				return {
					ok: true,
					choice: numId,
					choices: [numId],
					reason: reasonMatch ? sanitizeReason(reasonMatch[1]) : '',
				};
			}
		}
	} else {
		const match = stripped.match(/["']?choices["']?\s*:\s*\[([^\]]+)\]/i);
		if (match) {
			const nums = match[1]
				.split(',')
				.map((s) => Number(s.trim()))
				.filter((n) => Number.isInteger(n));
			const unique = new Set(nums);
			if (nums.length === expected && unique.size === expected && nums.every((n) => validSet.has(n))) {
				return { ok: true, choice: nums[0], choices: nums, reason: '' };
			}
		}
	}

	return { ok: false, error: '无法从模型回复中解析出合法决策 JSON' };
}

/**
 * 智能决策闸门：跳过单一/明显无脑动作，节省延迟与 Token
 */
export function shouldInvokeLlm({
	decisionType = 'phaseUse',
	scope = 'key_only',
	candidates = [],
	pickCount = 1,
	forced = false,
	callsThisTurn = 0,
	maxCallsPerTurn = 4,
	circuitOpen = false,
} = {}) {
	if (circuitOpen) {
		return { invoke: false, skipReason: '熔断冷却中' };
	}
	if (callsThisTurn >= maxCallsPerTurn) {
		return { invoke: false, skipReason: '已达本回合调用上限' };
	}
	if (!Array.isArray(candidates) || candidates.length < 2) {
		return { invoke: false, skipReason: '候选不足2项' };
	}

	if (scope === 'full') {
		return { invoke: true, skipReason: '' };
	}

	// key_only 省流智能模式
	if (decisionType === 'phaseUse') {
		const nonPass = candidates.filter((c) => !c.isPass);
		if (nonPass.length === 0) {
			return { invoke: false, skipReason: '无可出牌项' };
		}
		if (nonPass.length === 1) {
			const ref = nonPass[0].refScore;
			const isBorderline = !forced && typeof ref === 'number' && ref >= -1.5 && ref <= 4.5;
			if (!isBorderline) {
				return { invoke: false, skipReason: '单一路线且收益明确' };
			}
		}
		return { invoke: true, skipReason: '' };
	}

	if (decisionType === 'wuxie') {
		const nonPass = candidates.filter((c) => !c.isPass);
		if (nonPass.length === 0) {
			return { invoke: false, skipReason: '无可用无懈' };
		}
		return { invoke: true, skipReason: '' };
	}

	if (decisionType === 'discard') {
		if (candidates.length < 3 || pickCount < 1 || pickCount >= candidates.length) {
			return { invoke: false, skipReason: '弃牌无实质取舍' };
		}
		const distinctNames = new Set(candidates.map((c) => c.cardName || c.label));
		if (distinctNames.size <= 1) {
			return { invoke: false, skipReason: '候选牌名完全相同' };
		}
		return { invoke: true, skipReason: '' };
	}

	if (decisionType === 'control') {
		return { invoke: true, skipReason: '' };
	}

	if (decisionType === 'dying') {
		const nonPass = candidates.filter((c) => !c.isPass);
		if (nonPass.length === 0) {
			return { invoke: false, skipReason: '无救援牌' };
		}
		return { invoke: true, skipReason: '' };
	}

	return { invoke: false, skipReason: '关键博弈模式跳过常规响应' };
}

/**
 * 单调时钟熔断器（外部传入 performance.now()，绝不使用 Date.now()）
 */
export function createCircuitBreaker({ threshold = 3, cooldownMs = 60000 } = {}) {
	return {
		threshold,
		cooldownMs,
		consecutiveErrors: 0,
		openedUntilMs: 0,
	};
}

export function isCircuitOpen(state, nowMs) {
	if (!state || state.openedUntilMs <= 0) return false;
	if (nowMs >= state.openedUntilMs) {
		state.openedUntilMs = 0;
		state.consecutiveErrors = 0;
		return false;
	}
	return true;
}

export function recordCircuitSuccess(state) {
	if (!state) return;
	state.consecutiveErrors = 0;
	state.openedUntilMs = 0;
}

export function recordCircuitFailure(state, nowMs) {
	if (!state) return false;
	state.consecutiveErrors += 1;
	if (state.consecutiveErrors >= state.threshold) {
		state.openedUntilMs = nowMs + state.cooldownMs;
		return true;
	}
	return false;
}

export function resetCircuit(state) {
	if (!state) return;
	state.consecutiveErrors = 0;
	state.openedUntilMs = 0;
}
