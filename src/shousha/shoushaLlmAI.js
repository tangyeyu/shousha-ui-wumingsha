// shoushaLlmAI.js — 大模型 API 战术大脑 Noname 运行时挂载层
// 职责：
//   - 管理本地配置持久化（API Key 仅本地保存，绝不打印日志或写入错误报告）
//   - 提供一键拉取模型（OpenAI /models + Ollama /api/tags 双协议自动兼容）与连通性测速
//   - 在 chooseToUse / chooseToDiscard / chooseControl 异步 AI 步骤上安全接入大模型
//   - 严格候选枚举：模型只能在引擎校验的合法动作/目标/手牌中选择，超时/异常/越界即秒切本地宗师 AI
import { lib, game, ui, get, _status } from 'noname';
import {
	LLM_PROVIDERS,
	normalizeEndpointUrls,
	parseModelsResponse,
	buildSystemPrompt,
	buildDecisionPrompt,
	parseLlmChoice,
	shouldInvokeLlm,
	createCircuitBreaker,
	isCircuitOpen,
	recordCircuitSuccess,
	recordCircuitFailure,
	resetCircuit,
} from './shoushaLlmAIEngine.js';

export { LLM_PROVIDERS };

const EXT_NAME = '手杀原版UI';
const OBSERVER_SKILL_ID = '_shousha_llm_observer';
const TOAST_ID = 'shousha-llm-toast';
const MAX_PUBLIC_LOG = 8;

const MODE_LABELS = {
	identity: '军争身份局',
	versus: '排位赛/团队对抗',
	doudizhu: '欢乐斗地主',
	guozhan: '国战',
	single: '单挑对决',
	chess: '战棋模式',
};

const SUIT_SYMBOLS = {
	spade: '♠',
	heart: '♥',
	club: '♣',
	diamond: '♦',
};

const circuitState = createCircuitBreaker({ threshold: 3, cooldownMs: 60000 });
const noResponseFormatOrigins = new Set();
const publicLog = [];

let initialized = false;
let toastTimer = 0;
let turnKey = '';
let callsThisTurn = 0;

const runtimeStats = {
	calls: 0,
	successes: 0,
	fallbacks: 0,
	totalLatencyMs: 0,
	lastModel: '',
	lastReason: '',
	lastError: '',
};

function cfgKey(suffix) {
	return `extension_${EXT_NAME}_${suffix}`;
}

function saveCfg(key, value) {
	if (typeof game?.saveConfig === 'function') {
		game.saveConfig(key, value);
	}
	if (lib?.config) {
		lib.config[key] = value;
	}
}

function getNowMs() {
	return typeof performance !== 'undefined' && typeof performance.now === 'function'
		? performance.now()
		: 0;
}

export function getLlmConfig() {
	const c = lib.config || {};
	const timeoutRaw = Number(c[cfgKey('llmTimeoutMs')]);
	const maxCallsRaw = Number(c[cfgKey('llmMaxCallsPerTurn')]);
	const cached = c[cfgKey('llmModelsCache')];
	return {
		enabled: c[cfgKey('llmEnabled')] === true,
		provider: typeof c[cfgKey('llmProvider')] === 'string' ? c[cfgKey('llmProvider')] : 'deepseek',
		baseUrl: typeof c[cfgKey('llmBaseUrl')] === 'string' ? c[cfgKey('llmBaseUrl')] : 'https://api.deepseek.com/v1',
		apiKey: typeof c[cfgKey('llmApiKey')] === 'string' ? c[cfgKey('llmApiKey')] : '',
		model: typeof c[cfgKey('llmModel')] === 'string' ? c[cfgKey('llmModel')] : '',
		modelsCache: Array.isArray(cached) ? cached.filter((x) => typeof x === 'string' && x.trim()) : [],
		timeoutMs: Number.isFinite(timeoutRaw) && timeoutRaw >= 1500 ? Math.min(15000, timeoutRaw) : 4000,
		scope: c[cfgKey('llmScope')] === 'full' ? 'full' : 'key_only',
		maxCallsPerTurn: Number.isFinite(maxCallsRaw) && maxCallsRaw >= 1 ? Math.min(20, Math.floor(maxCallsRaw)) : 4,
		showThought: c[cfgKey('llmShowThought')] !== false,
		customPrompt: typeof c[cfgKey('llmCustomPrompt')] === 'string' ? c[cfgKey('llmCustomPrompt')] : '',
	};
}

export function saveLlmConfig(patch = {}) {
	const mapping = {
		enabled: 'llmEnabled',
		provider: 'llmProvider',
		baseUrl: 'llmBaseUrl',
		apiKey: 'llmApiKey',
		model: 'llmModel',
		modelsCache: 'llmModelsCache',
		timeoutMs: 'llmTimeoutMs',
		scope: 'llmScope',
		maxCallsPerTurn: 'llmMaxCallsPerTurn',
		showThought: 'llmShowThought',
		customPrompt: 'llmCustomPrompt',
	};
	for (const [k, suffix] of Object.entries(mapping)) {
		if (Object.prototype.hasOwnProperty.call(patch, k)) {
			saveCfg(cfgKey(suffix), patch[k]);
		}
	}
	return getLlmConfig();
}

export function getLlmRuntimeStats() {
	const open = isCircuitOpen(circuitState, getNowMs());
	return {
		calls: runtimeStats.calls,
		successes: runtimeStats.successes,
		fallbacks: runtimeStats.fallbacks,
		avgLatencyMs: runtimeStats.successes > 0 ? Math.round(runtimeStats.totalLatencyMs / runtimeStats.successes) : 0,
		lastModel: runtimeStats.lastModel,
		lastReason: runtimeStats.lastReason,
		lastError: runtimeStats.lastError,
		circuitOpen: open,
		consecutiveErrors: circuitState.consecutiveErrors,
	};
}

export function resetLlmCircuitBreaker() {
	resetCircuit(circuitState);
	runtimeStats.lastError = '';
}

function isLlmReady() {
	const cfg = getLlmConfig();
	return Boolean(cfg.enabled && cfg.baseUrl.trim() && cfg.model.trim());
}

function isAiActingPlayer(player) {
	if (!player) return false;
	if (player !== game.me) return true;
	return Boolean(_status.auto);
}

function buildHeaders(apiKey, includeJson = false) {
	const headers = {};
	if (includeJson) headers['Content-Type'] = 'application/json';
	const key = typeof apiKey === 'string' ? apiKey.trim() : '';
	if (key) {
		headers.Authorization = `Bearer ${key}`;
	}
	return headers;
}

function formatHttpError(status, detail) {
	const cleanDetail = typeof detail === 'string' ? detail.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
	if (status === 401 || status === 403) return `API Key 无效或无权限（HTTP ${status}）`;
	if (status === 404) return `接口地址不存在（HTTP 404），请检查 Base URL 是否包含 /v1`;
	if (status === 429) return `请求过于频繁或额度不足（HTTP 429）`;
	if (status >= 500) return `模型服务端异常（HTTP ${status}）`;
	return `请求失败（HTTP ${status}${cleanDetail ? `：${cleanDetail}` : ''}）`;
}

function formatTransportError(err, timeoutMs) {
	if (err && err.name === 'AbortError') {
		return `请求超时（>${Math.round(timeoutMs / 1000 * 10) / 10}秒）`;
	}
	const msg = String(err?.message || err || '');
	if (/failed to fetch|networkerror|load failed|cors/i.test(msg)) {
		return '网络连接失败或被跨域（CORS）拦截，请确认地址可访问且本地模型已启动';
	}
	return msg.slice(0, 80) || '未知网络错误';
}

async function fetchJsonWithTimeout(url, options, timeoutMs) {
	const controller = typeof AbortController === 'function' ? new AbortController() : null;
	const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : 0;
	try {
		const res = await fetch(url, controller ? { ...options, signal: controller.signal } : options);
		let text = '';
		try {
			text = await res.text();
		} catch {
			text = '';
		}
		let json = null;
		if (text) {
			try {
				json = JSON.parse(text);
			} catch {
				json = null;
			}
		}
		return { res, json, text };
	} finally {
		if (timer) clearTimeout(timer);
	}
}

/**
 * 一键拉取模型列表：兼容 OpenAI `/v1/models` 与 Ollama `/api/tags`
 */
export async function fetchLlmModels({ baseUrl, apiKey, timeoutMs = 10000 } = {}) {
	const urls = normalizeEndpointUrls(baseUrl);
	if (!urls.ok) {
		return { ok: false, models: [], totalRaw: 0, message: urls.error };
	}

	const headers = buildHeaders(apiKey, false);
	let lastErr = '';

	try {
		const { res, json, text } = await fetchJsonWithTimeout(urls.modelsUrl, { method: 'GET', headers }, timeoutMs);
		if (res.ok && json) {
			const parsed = parseModelsResponse(json);
			if (parsed.models.length > 0) {
				const cur = getLlmConfig();
				const patch = { baseUrl: urls.baseUrl, modelsCache: parsed.models };
				if (!cur.model.trim() || !parsed.models.includes(cur.model)) {
					patch.model = parsed.models[0];
				}
				saveLlmConfig(patch);
				return {
					ok: true,
					models: parsed.models,
					totalRaw: parsed.totalRaw,
					baseUrl: urls.baseUrl,
					message: `成功拉取 ${parsed.models.length} 个对话模型`,
				};
			}
			lastErr = '接口已响应，但未返回可用模型列表';
		} else {
			lastErr = formatHttpError(res.status, json?.error?.message || text);
		}
	} catch (err) {
		lastErr = formatTransportError(err, timeoutMs);
	}

	// 本地 Ollama 回退尝试 `/api/tags`
	if (urls.ollamaTagsUrl) {
		try {
			const { res, json } = await fetchJsonWithTimeout(urls.ollamaTagsUrl, { method: 'GET' }, timeoutMs);
			if (res.ok && json) {
				const parsed = parseModelsResponse(json);
				if (parsed.models.length > 0) {
					const cur = getLlmConfig();
					const patch = { baseUrl: urls.baseUrl, modelsCache: parsed.models };
					if (!cur.model.trim() || !parsed.models.includes(cur.model)) {
						patch.model = parsed.models[0];
					}
					saveLlmConfig(patch);
					return {
						ok: true,
						models: parsed.models,
						totalRaw: parsed.totalRaw,
						baseUrl: urls.baseUrl,
						message: `已通过 Ollama 拉取 ${parsed.models.length} 个本地模型`,
					};
				}
			}
		} catch {
			// 保持首个更具体的报错提示
		}
	}

	return { ok: false, models: [], totalRaw: 0, message: lastErr || '拉取模型失败' };
}

async function sendChatCompletion({ urls, apiKey, model, messages, timeoutMs, maxTokens = 120, useJsonFormat = true }) {
	const body = {
		model,
		messages,
		temperature: 0.2,
		max_tokens: maxTokens,
	};
	const allowJsonFormat = useJsonFormat && !noResponseFormatOrigins.has(urls.origin);
	if (allowJsonFormat) {
		body.response_format = { type: 'json_object' };
	}

	const doPost = async (payload) =>
		fetchJsonWithTimeout(
			urls.chatUrl,
			{
				method: 'POST',
				headers: buildHeaders(apiKey, true),
				body: JSON.stringify(payload),
			},
			timeoutMs,
		);

	let resp = await doPost(body);
	// 部分兼容接口不支持 response_format: json_object，自动去掉重试一次并记住该域名
	if (allowJsonFormat && resp.res.status === 400) {
		const errText = `${resp.json?.error?.message || ''} ${resp.text || ''}`;
		if (/response_format|json_object|unsupported/i.test(errText)) {
			noResponseFormatOrigins.add(urls.origin);
			const retryBody = { ...body };
			delete retryBody.response_format;
			resp = await doPost(retryBody);
		}
	}

	return resp;
}

/**
 * 一键测试当前 API 地址、Key 与模型是否真正可对话
 */
export async function testLlmConnection({ baseUrl, apiKey, model, timeoutMs = 10000 } = {}) {
	const urls = normalizeEndpointUrls(baseUrl);
	if (!urls.ok) {
		return { ok: false, latencyMs: 0, message: urls.error };
	}
	const trimmedModel = typeof model === 'string' ? model.trim() : '';
	if (!trimmedModel) {
		return { ok: false, latencyMs: 0, message: '请先选择或填写模型名称' };
	}

	const start = getNowMs();
	try {
		const { res, json, text } = await sendChatCompletion({
			urls,
			apiKey,
			model: trimmedModel,
			messages: [
				{ role: 'system', content: '只返回 JSON 对象：{"ok":true,"msg":"就绪"}' },
				{ role: 'user', content: '连通测试' },
			],
			timeoutMs,
			maxTokens: 64,
			useJsonFormat: false,
		});
		const latencyMs = Math.max(1, Math.round(getNowMs() - start));
		if (!res.ok) {
			return {
				ok: false,
				latencyMs,
				message: formatHttpError(res.status, json?.error?.message || text),
			};
		}
		const content = json?.choices?.[0]?.message?.content ?? json?.message?.content ?? '';
		const excerpt = String(content).replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/\s+/g, ' ').trim().slice(0, 42);
		resetLlmCircuitBreaker();
		return {
			ok: true,
			latencyMs,
			replyExcerpt: excerpt,
			message: `连通成功 · ${latencyMs} ms${excerpt ? `（回复：${excerpt}）` : ''}`,
		};
	} catch (err) {
		const latencyMs = Math.max(1, Math.round(getNowMs() - start));
		return {
			ok: false,
			latencyMs,
			message: formatTransportError(err, timeoutMs),
		};
	}
}

function showLlmThoughtToast(player, reason, latencyMs) {
	if (!reason || typeof document === 'undefined' || !document.body) return;
	let el = document.getElementById(TOAST_ID);
	if (!el) {
		el = document.createElement('div');
		el.id = TOAST_ID;
		el.style.cssText = [
			'position:fixed',
			'top:54px',
			'left:50%',
			'transform:translateX(-50%)',
			'z-index:8800',
			'pointer-events:none',
			'max-width:78%',
			'padding:5px 14px',
			'border-radius:999px',
			'background:rgba(28,19,12,0.9)',
			'border:1px solid rgba(232,190,102,0.72)',
			'color:#ffe8ad',
			'font-family:"Microsoft YaHei","PingFang SC",sans-serif',
			'font-size:12px',
			'line-height:1.35',
			'white-space:nowrap',
			'overflow:hidden',
			'text-overflow:ellipsis',
			'box-shadow:0 6px 18px rgba(0,0,0,0.45)',
			'opacity:0',
			'transition:opacity 0.16s ease',
		].join(';');
		document.body.appendChild(el);
	}
	const who = safeName(player);
	const msPart = latencyMs > 0 ? ` · ${latencyMs}ms` : '';
	el.textContent = `AI·${who}：${reason}${msPart}`;
	el.style.opacity = '1';
	if (toastTimer) clearTimeout(toastTimer);
	toastTimer = setTimeout(() => {
		if (el) el.style.opacity = '0';
		toastTimer = 0;
	}, 2600);
}

function safeName(player) {
	if (!player) return '未知';
	try {
		return get.translation(player.name || player) || '武将';
	} catch {
		return player.name || '武将';
	}
}

function safeCardLabel(card) {
	if (!card) return '未知牌';
	try {
		const suit = get.suit(card);
		const num = get.number(card);
		const suitSym = SUIT_SYMBOLS[suit] || '';
		const numStr = num === 1 ? 'A' : num === 11 ? 'J' : num === 12 ? 'Q' : num === 13 ? 'K' : num ? String(num) : '';
		const name = get.translation(card) || get.translation(card.name) || card.name || '牌';
		return suitSym || numStr ? `${name}${suitSym}${numStr}` : name;
	} catch {
		return card.name || '牌';
	}
}

function safeRelationLabel(viewer, target) {
	if (!target || viewer === target) return '自己';
	try {
		const att = get.attitude(viewer, target);
		if (att > 0) return '队友';
		if (att < 0) return '敌方';
	} catch {
		// 忽略关系评估异常
	}
	return '未知/中立';
}

function safeSkillNames(player, limit = 5) {
	if (!player || typeof player.getSkills !== 'function') return [];
	try {
		const list = player.getSkills(null, false, false).filter((sk) => {
			const info = lib.skill?.[sk];
			return info && !info.nopop && !info.sub && !sk.startsWith('_');
		});
		return list.slice(0, limit).map((sk) => get.translation(sk) || sk);
	} catch {
		return [];
	}
}

function safeSelfSkills(player) {
	if (!player || typeof player.getSkills !== 'function') return [];
	try {
		const list = player.getSkills(null, false, false).filter((sk) => {
			const info = lib.skill?.[sk];
			return info && !info.nopop && !info.sub && !sk.startsWith('_');
		});
		return list.slice(0, 6).map((sk) => ({
			name: get.translation(sk) || sk,
			desc: String(get.translation(`${sk}_info`) || '').replace(/<[^>]+>/g, '').slice(0, 42),
		}));
	} catch {
		return [];
	}
}

function safeSeatNumber(player) {
	if (!player) return 0;
	if (typeof player.getSeatNum === 'function') {
		try {
			return player.getSeatNum();
		} catch {
			// 忽略异常
		}
	}
	return Array.isArray(game.players) ? game.players.indexOf(player) + 1 : 0;
}

function buildPublicSnapshot(player, decisionType, decisionHint, candidates, pickCount = 1) {
	const modeId = lib.config?.mode || '';
	const hand = typeof player.getCards === 'function' ? player.getCards('h') : [];
	const equips = typeof player.getCards === 'function' ? player.getCards('e') : [];
	const judges = typeof player.getCards === 'function' ? player.getCards('j') : [];

	const players = [];
	const aliveList = Array.isArray(game.players) ? game.players : [];
	for (const p of aliveList) {
		if (!p || p === player) continue;
		const pEquips = typeof p.getCards === 'function' ? p.getCards('e').map((c) => safeCardLabel(c)) : [];
		const pJudges = typeof p.getCards === 'function' ? p.getCards('j').map((c) => safeCardLabel(c)) : [];
		players.push({
			seat: safeSeatNumber(p),
			name: safeName(p),
			relation: safeRelationLabel(player, p),
			hp: p.hp,
			maxHp: p.maxHp,
			handCount: typeof p.countCards === 'function' ? p.countCards('h') : 0,
			equips: pEquips,
			judges: pJudges,
			linked: Boolean(typeof p.isLinked === 'function' && p.isLinked()),
			turnedOver: Boolean(typeof p.isTurnedOver === 'function' && p.isTurnedOver()),
			skills: safeSkillNames(p, 4),
		});
	}

	const identityText = player.identity ? get.translation(`${player.identity}2`) || get.translation(player.identity) || player.identity : '';

	return {
		modeLabel: MODE_LABELS[modeId] || modeId || '常规模式',
		roundNumber: game.roundNumber || 1,
		decisionType,
		decisionHint,
		pickCount,
		self: {
			seat: safeSeatNumber(player),
			name: safeName(player),
			group: player.group || '',
			identity: identityText,
			hp: player.hp,
			maxHp: player.maxHp,
			linked: Boolean(typeof player.isLinked === 'function' && player.isLinked()),
			turnedOver: Boolean(typeof player.isTurnedOver === 'function' && player.isTurnedOver()),
			equips: equips.map((c) => safeCardLabel(c)),
			judges: judges.map((c) => safeCardLabel(c)),
			skills: safeSelfSkills(player),
			hand: hand.map((c) => safeCardLabel(c)),
		},
		players,
		recentLog: publicLog.slice(-6),
		candidates: candidates.map((c) => ({
			id: c.id,
			label: c.label,
			refScore: c.refScore,
			tags: c.tags || [],
		})),
	};
}

function syncTurnCounter() {
	const phasePlayer = _status.currentPhase;
	const round = game.roundNumber || 0;
	const phaseKey = `${round}:${phasePlayer?.playerid || phasePlayer?.name || ''}`;
	if (phaseKey !== turnKey) {
		turnKey = phaseKey;
		callsThisTurn = 0;
	}
}

function safeCallScore(fn, arg, list) {
	if (typeof fn !== 'function') return 0;
	try {
		const v = fn(arg, list);
		return typeof v === 'number' && Number.isFinite(v) ? v : 0;
	} catch {
		return 0;
	}
}

function inferCardTags(cardName, target, viewer) {
	const tags = [];
	if (cardName === 'wuzhong') tags.push('[摸牌]');
	if (cardName === 'tao') tags.push('[回血]');
	if (cardName === 'jiu') tags.push('[爆发/防濒死]');
	if (cardName === 'tiesuo') tags.push('[连环/重铸]');
	if (cardName === 'guohe' || cardName === 'shunshou') tags.push('[拆控]');
	if (target) {
		const rel = safeRelationLabel(viewer, target);
		if (rel === '敌方' && target.hp <= 1 && (cardName === 'sha' || cardName === 'juedou' || cardName === 'huogong')) {
			tags.push('[可斩杀]');
		}
		if (rel === '敌方' && typeof target.getCards === 'function' && target.getCards('e').some((e) => e && (e.name === 'bagua' || e.name === 'renwang' || e.name === 'tengjia')) && (cardName === 'guohe' || cardName === 'shunshou')) {
			tags.push('[破防]');
		}
		if (rel === '队友' && typeof target.getCards === 'function' && target.getCards('j').some((j) => j && (j.name === 'lebu' || j.name === 'bingliang')) && (cardName === 'guohe' || cardName === 'shunshou')) {
			tags.push('[解乐兵]');
		}
	}
	return tags;
}

async function requestLlmDecision({ snapshot, validIds, pickCount = 1, player }) {
	const cfg = getLlmConfig();
	const urls = normalizeEndpointUrls(cfg.baseUrl);
	if (!urls.ok || !cfg.model.trim()) {
		return { ok: false, error: urls.error || '未配置模型' };
	}

	const systemPrompt = buildSystemPrompt({
		mode: lib.config?.mode || '',
		style: 'balanced',
		customPrompt: cfg.customPrompt,
	});
	const userPrompt = buildDecisionPrompt(snapshot);

	runtimeStats.calls += 1;
	runtimeStats.lastModel = cfg.model;
	callsThisTurn += 1;

	const start = getNowMs();
	try {
		const { res, json, text } = await sendChatCompletion({
			urls,
			apiKey: cfg.apiKey,
			model: cfg.model,
			messages: [
				{ role: 'system', content: systemPrompt },
				{ role: 'user', content: userPrompt },
			],
			timeoutMs: cfg.timeoutMs,
			maxTokens: pickCount > 1 ? 180 : 120,
			useJsonFormat: true,
		});
		const latencyMs = Math.max(1, Math.round(getNowMs() - start));
		if (!res.ok) {
			const msg = formatHttpError(res.status, json?.error?.message || text);
			runtimeStats.fallbacks += 1;
			runtimeStats.lastError = msg;
			recordCircuitFailure(circuitState, getNowMs());
			return { ok: false, error: msg };
		}

		const content = json?.choices?.[0]?.message?.content ?? json?.message?.content ?? '';
		const parsed = parseLlmChoice(content, validIds, pickCount);
		if (!parsed.ok) {
			runtimeStats.fallbacks += 1;
			runtimeStats.lastError = parsed.error;
			return { ok: false, error: parsed.error };
		}

		recordCircuitSuccess(circuitState);
		runtimeStats.successes += 1;
		runtimeStats.totalLatencyMs += latencyMs;
		runtimeStats.lastReason = parsed.reason || '';
		runtimeStats.lastError = '';

		if (cfg.showThought && parsed.reason) {
			showLlmThoughtToast(player, parsed.reason, latencyMs);
		}

		return { ok: true, choice: parsed.choice, choices: parsed.choices, reason: parsed.reason, latencyMs };
	} catch (err) {
		const msg = formatTransportError(err, cfg.timeoutMs);
		runtimeStats.fallbacks += 1;
		runtimeStats.lastError = msg;
		recordCircuitFailure(circuitState, getNowMs());
		return { ok: false, error: msg };
	}
}

function scoreCardOrder(event, card, player, combined) {
	if (typeof event.ai1 === 'function' && event.ai1 !== get.cacheOrder) {
		try {
			const v = event.ai1(card, combined);
			if (typeof v === 'number' && Number.isFinite(v)) return v;
		} catch {
			// 回退至无需 CacheContext 的 get.order
		}
	}
	if (typeof get.order === 'function') {
		try {
			const v = get.order(card, player);
			if (typeof v === 'number' && Number.isFinite(v)) return v;
		} catch {
			// 忽略异常
		}
	}
	return 0;
}

function scoreSkillOrder(event, skill, player, combined) {
	if (typeof event.ai1 === 'function' && event.ai1 !== get.cacheOrder) {
		try {
			const v = event.ai1(skill, combined);
			if (typeof v === 'number' && Number.isFinite(v)) return v;
		} catch {
			// 回退至 get.order
		}
	}
	if (typeof get.order === 'function') {
		try {
			const v = get.order(skill, player);
			if (typeof v === 'number' && Number.isFinite(v)) return v;
		} catch {
			// 忽略异常
		}
	}
	return 0;
}

function scoreCardTarget(event, card, target, player, legalTargets) {
	if (typeof event.ai2 === 'function' && event.ai2 !== get.cacheEffectUse) {
		try {
			const v = event.ai2(target, legalTargets);
			if (typeof v === 'number' && Number.isFinite(v)) return v;
		} catch {
			// 回退至无需 CacheContext 的 get.effect_use(target, card, player, player)
		}
	}
	if (typeof get.effect_use === 'function') {
		try {
			const v = get.effect_use(target, card, player, player);
			if (typeof v === 'number' && Number.isFinite(v)) return v;
		} catch {
			// 忽略异常
		}
	}
	return 0;
}

function enumerateChooseToUseCandidates(event, player) {
	let selectableCards = [];
	let selectableSkills = [];
	try {
		selectableCards = typeof get.selectableCards === 'function' ? get.selectableCards() : [];
		if (!player._noSkill && typeof get.skills === 'function') {
			selectableSkills = get.skills();
		}
	} catch {
		return [];
	}

	const combined = [...selectableCards, ...selectableSkills];
	const actionItems = [];

	for (const card of selectableCards) {
		if (!card) continue;
		const baseScore = scoreCardOrder(event, card, player, combined);
		const labelBase = safeCardLabel(card);
		const cardName = card.name || '';
		let addedTarget = false;

		if (typeof event.filterTarget === 'function' && Array.isArray(game.players)) {
			const legalTargets = [];
			for (const t of game.players) {
				if (!t) continue;
				try {
					if (event.filterTarget(card, player, t)) {
						legalTargets.push(t);
					}
				} catch {
					// 忽略单个目标过滤异常
				}
			}
			if (legalTargets.length > 0) {
				addedTarget = true;
				const scoredTargets = legalTargets.map((t) => ({
					target: t,
					tScore: scoreCardTarget(event, card, t, player, legalTargets),
				}));
				scoredTargets.sort((a, b) => b.tScore - a.tScore);
				const positiveTargets = scoredTargets.filter((x) => x.tScore > 0);
				const topTargets = (positiveTargets.length > 0 ? positiveTargets : scoredTargets).slice(0, 3);
				for (const item of topTargets) {
					const t = item.target;
					const rel = safeRelationLabel(player, t);
					actionItems.push({
						kind: 'card',
						card,
						target: t,
						refScore: baseScore + item.tScore * 0.2,
						label: `使用【${labelBase}】→ ${safeSeatNumber(t)}号位·${safeName(t)}(${rel},血${t.hp}/${t.maxHp})`,
						tags: inferCardTags(cardName, t, player),
					});
				}
			}
		}

		if (!addedTarget) {
			actionItems.push({
				kind: 'card',
				card,
				target: null,
				refScore: baseScore,
				label: `使用【${labelBase}】`,
				tags: inferCardTags(cardName, null, player),
			});
		}
	}

	for (const sk of selectableSkills) {
		if (!sk || typeof sk !== 'string') continue;
		const score = scoreSkillOrder(event, sk, player, combined);
		const skName = get.translation(sk) || sk;
		const skDesc = String(get.translation(`${sk}_info`) || '').replace(/<[^>]+>/g, '').slice(0, 32);
		actionItems.push({
			kind: 'skill',
			skill: sk,
			target: null,
			refScore: score,
			label: `发动技能【${skName}】${skDesc ? `(${skDesc})` : ''}`,
			tags: ['[技能]'],
		});
	}

	actionItems.sort((a, b) => b.refScore - a.refScore);
	const trimmed = actionItems.slice(0, 13);
	const candidates = [];

	if (!event.forced) {
		candidates.push({
			id: 0,
			kind: 'pass',
			isPass: true,
			refScore: 0,
			label: event.type === 'phase' ? '结束出牌阶段（保留手牌）' : '放弃/不响应',
			tags: [],
		});
	}

	trimmed.forEach((item, idx) => {
		candidates.push({
			...item,
			id: idx + 1,
		});
	});

	return candidates;
}

function findAiStepIndex(steps) {
	if (!Array.isArray(steps)) return -1;
	const exact = steps.findIndex((fn) => typeof fn === 'function' && /event\.result\s*[!=]=\s*["']ai["']/.test(fn.toString()));
	if (exact !== -1) return exact;
	return steps.length > 1 && typeof steps[1] === 'function' ? 1 : -1;
}

function wrapChooseToUse() {
	const steps = lib.element?.content?.chooseToUse;
	if (!Array.isArray(steps)) return;
	const idx = findAiStepIndex(steps);
	if (idx === -1) return;
	const origStep = steps[idx];
	if (origStep.__shoushaLlmWrapped) return;

	const wrapped = async function (event, trigger, player) {
		if (
			event.result !== 'ai' ||
			event._shoushaLlmTried ||
			!isLlmReady() ||
			!isAiActingPlayer(player)
		) {
			return origStep.call(this, event, trigger, player);
		}

		// 若游戏引擎已自动勾选完成，直接走原逻辑
		if (typeof game.check === 'function' && game.check()) {
			return origStep.call(this, event, trigger, player);
		}

		syncTurnCounter();
		event._shoushaLlmTried = true;

		const candidates = enumerateChooseToUseCandidates(event, player);
		const decisionType = event.type === 'phase' ? 'phaseUse' : event.type === 'wuxie' ? 'wuxie' : event.type === 'dying' ? 'dying' : 'respond';
		const cfg = getLlmConfig();
		const gate = shouldInvokeLlm({
			decisionType,
			scope: cfg.scope,
			candidates,
			forced: Boolean(event.forced),
			callsThisTurn,
			maxCallsPerTurn: cfg.maxCallsPerTurn,
			circuitOpen: isCircuitOpen(circuitState, getNowMs()),
		});
		if (!gate.invoke) {
			return origStep.call(this, event, trigger, player);
		}

		const hintText = typeof event.prompt === 'string' ? event.prompt : '';
		const snapshot = buildPublicSnapshot(player, decisionType, hintText, candidates, 1);
		const validIds = candidates.map((c) => c.id);
		const llmRes = await requestLlmDecision({ snapshot, validIds, pickCount: 1, player });
		if (!llmRes.ok) {
			return origStep.call(this, event, trigger, player);
		}

		const picked = candidates.find((c) => c.id === llmRes.choice);
		if (!picked) {
			return origStep.call(this, event, trigger, player);
		}

		if (picked.kind === 'pass' && !event.forced) {
			if (typeof ui?.click?.cancel === 'function') {
				ui.click.cancel();
				return;
			}
			return origStep.call(this, event, trigger, player);
		}

		const origAi1 = event.ai1;
		const origAi2 = event.ai2;
		try {
			event.ai1 = (item, list) => {
				if (picked.kind === 'card' && item === picked.card) return 10000;
				if (picked.kind === 'skill' && item === picked.skill) return 10000;
				return safeCallScore(origAi1, item, list);
			};
			if (picked.target) {
				event.ai2 = (t, list) => {
					if (t === picked.target) return 10000;
					return safeCallScore(origAi2, t, list);
				};
			}
			return await origStep.call(this, event, trigger, player);
		} finally {
			event.ai1 = origAi1;
			event.ai2 = origAi2;
		}
	};
	wrapped.__shoushaLlmWrapped = true;
	steps[idx] = wrapped;
}

function wrapChooseToDiscard() {
	const steps = lib.element?.content?.chooseToDiscard;
	if (!Array.isArray(steps)) return;
	const idx = findAiStepIndex(steps);
	if (idx === -1) return;
	const origStep = steps[idx];
	if (origStep.__shoushaLlmWrapped) return;

	const wrapped = async function (event, trigger, player) {
		if (
			event.result !== 'ai' ||
			event.processAI ||
			event._shoushaLlmTried ||
			!isLlmReady() ||
			!isAiActingPlayer(player)
		) {
			return origStep.call(this, event, trigger, player);
		}

		let cards = [];
		let range = [0, 0];
		try {
			if (typeof game.check === 'function') game.check();
			cards = typeof get.selectableCards === 'function' ? get.selectableCards() : [];
			range = typeof get.select === 'function' ? get.select(event.selectCard) : [0, 0];
		} catch {
			return origStep.call(this, event, trigger, player);
		}

		const pickCount = range[0];
		if (range[0] !== range[1] || pickCount < 1 || cards.length < 3 || pickCount >= cards.length) {
			return origStep.call(this, event, trigger, player);
		}

		syncTurnCounter();
		event._shoushaLlmTried = true;

		const candidates = cards.slice(0, 14).map((card, i) => ({
			id: i + 1,
			card,
			cardName: card?.name || '',
			refScore: safeCallScore(event.ai, card, cards),
			label: `弃置【${safeCardLabel(card)}】`,
			tags: [],
		}));

		const cfg = getLlmConfig();
		const gate = shouldInvokeLlm({
			decisionType: 'discard',
			scope: cfg.scope,
			candidates,
			pickCount,
			forced: Boolean(event.forced),
			callsThisTurn,
			maxCallsPerTurn: cfg.maxCallsPerTurn,
			circuitOpen: isCircuitOpen(circuitState, getNowMs()),
		});
		if (!gate.invoke) {
			return origStep.call(this, event, trigger, player);
		}

		const hintText = typeof event.prompt === 'string' ? event.prompt : `请选择要弃置的 ${pickCount} 张牌`;
		const snapshot = buildPublicSnapshot(player, 'discard', hintText, candidates, pickCount);
		const validIds = candidates.map((c) => c.id);
		const llmRes = await requestLlmDecision({ snapshot, validIds, pickCount, player });
		if (!llmRes.ok || !Array.isArray(llmRes.choices) || llmRes.choices.length !== pickCount) {
			return origStep.call(this, event, trigger, player);
		}

		const chosenCards = new Set();
		for (const id of llmRes.choices) {
			const c = candidates.find((item) => item.id === id);
			if (c?.card) chosenCards.add(c.card);
		}
		if (chosenCards.size !== pickCount) {
			return origStep.call(this, event, trigger, player);
		}

		const origAi = event.ai;
		try {
			event.ai = (card) => (chosenCards.has(card) ? 10000 : -10000);
			return await origStep.call(this, event, trigger, player);
		} finally {
			event.ai = origAi;
		}
	};
	wrapped.__shoushaLlmWrapped = true;
	steps[idx] = wrapped;
}

function wrapChooseControl() {
	const steps = lib.element?.content?.chooseControl;
	if (!Array.isArray(steps)) return;
	const idx = findAiStepIndex(steps);
	if (idx === -1) return;
	const origStep = steps[idx];
	if (origStep.__shoushaLlmWrapped) return;

	const wrapped = async function (event, trigger, player) {
		if (
			event.result !== 'ai' ||
			event._shoushaLlmTried ||
			!Array.isArray(event.controls) ||
			event.controls.length < 2 ||
			!isLlmReady() ||
			!isAiActingPlayer(player)
		) {
			return origStep.call(this, event, trigger, player);
		}

		syncTurnCounter();
		event._shoushaLlmTried = true;

		let nativeIndex = -1;
		if (typeof event.ai === 'function') {
			try {
				const raw = event.ai(event.getParent?.(), player);
				nativeIndex = typeof raw === 'number' ? raw : event.controls.indexOf(raw);
			} catch {
				nativeIndex = -1;
			}
		}

		const candidates = event.controls.slice(0, 10).map((ctrl, i) => {
			const ctrlName = typeof ctrl === 'string' ? (get.translation(ctrl) || ctrl) : String(ctrl);
			const extra = Array.isArray(event.choiceList) && event.choiceList[i]
				? String(event.choiceList[i]).replace(/<[^>]+>/g, '').trim().slice(0, 56)
				: '';
			const tags = i === nativeIndex ? ['[本地推荐]'] : [];
			return {
				id: i,
				label: extra ? `${ctrlName}：${extra}` : ctrlName,
				refScore: i === nativeIndex ? 5 : 0,
				tags,
			};
		});

		const cfg = getLlmConfig();
		const gate = shouldInvokeLlm({
			decisionType: 'control',
			scope: cfg.scope,
			candidates,
			pickCount: 1,
			forced: true,
			callsThisTurn,
			maxCallsPerTurn: cfg.maxCallsPerTurn,
			circuitOpen: isCircuitOpen(circuitState, getNowMs()),
		});
		if (!gate.invoke) {
			return origStep.call(this, event, trigger, player);
		}

		const hintText = typeof event.prompt === 'string' ? event.prompt : '请选择一项';
		const snapshot = buildPublicSnapshot(player, 'control', hintText, candidates, 1);
		const validIds = candidates.map((c) => c.id);
		const llmRes = await requestLlmDecision({ snapshot, validIds, pickCount: 1, player });
		if (!llmRes.ok) {
			return origStep.call(this, event, trigger, player);
		}

		const origAi = event.ai;
		try {
			event.ai = () => llmRes.choice;
			return await origStep.call(this, event, trigger, player);
		} finally {
			event.ai = origAi;
		}
	};
	wrapped.__shoushaLlmWrapped = true;
	steps[idx] = wrapped;
}

function registerPublicObserver() {
	if (!lib?.skill || lib.skill[OBSERVER_SKILL_ID]) return;
	lib.skill[OBSERVER_SKILL_ID] = {
		silent: true,
		direct: true,
		firstDo: true,
		trigger: {
			global: ['useCardAfter', 'damageEnd', 'dieAfter'],
		},
		filter(event, player) {
			return Boolean(isLlmReady() && player && Array.isArray(game.players) && player === game.players[0]);
		},
		async content(event, trigger, player) {
			const ev = trigger;
			if (!ev) return;
			if (ev.name === 'useCard' && ev.player && ev.card) {
				const targets = Array.isArray(ev.targets) && ev.targets.length > 0
					? `对${ev.targets.slice(0, 2).map((t) => safeName(t)).join('、')}`
					: '';
				publicLog.push(`${safeName(ev.player)}${targets}使用【${safeCardLabel(ev.card)}】`);
			} else if (ev.name === 'damage' && ev.player) {
				const src = ev.source ? safeName(ev.source) : '天灾/无源';
				publicLog.push(`${safeName(ev.player)}受到${src}${ev.num || 1}点伤害`);
			} else if (ev.name === 'die' && ev.player) {
				const idText = ev.player.identity ? (get.translation(`${ev.player.identity}2`) || ev.player.identity) : '';
				publicLog.push(`${safeName(ev.player)}阵亡${idText ? `(身份:${idText})` : ''}`);
			}
			while (publicLog.length > MAX_PUBLIC_LOG) {
				publicLog.shift();
			}
		},
	};
	if (Array.isArray(lib.skill.global) && !lib.skill.global.includes(OBSERVER_SKILL_ID)) {
		lib.skill.global.push(OBSERVER_SKILL_ID);
	}
	if (Array.isArray(lib.onover)) {
		lib.onover.push(() => {
			publicLog.length = 0;
			turnKey = '';
			callsThisTurn = 0;
		});
	}
}

export function initShoushaLlmAI() {
	if (initialized) return;
	initialized = true;
	registerPublicObserver();
	wrapChooseToUse();
	wrapChooseToDiscard();
	wrapChooseControl();
}
