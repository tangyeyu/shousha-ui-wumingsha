/**
 * @fileoverview 卡牌皮肤应用器
 * @description 将皮肤应用到卡牌DOM元素
 * @module overrides/card/skin-applier
 */
import { lib, get } from "noname";
import { cardSkinMeta } from "../../config/utils.js";
import {
	getCardResources,
	getSkinCache,
	isSkinPreloaded,
	getFallbackKey,
	getFallbackSkinUrl,
	buildSkinUrl,
	generateSkinFilename,
	getCachedSkin,
	createSkinAsset,
	loadSkinImage,
	loadFallbackSkin,
} from "./skin-loader.js";

/**
 * 获取当前皮肤配置
 * @returns {{skinKey: string|null, isOff: boolean}} 皮肤配置
 */
function getSkinConfig() {
	const skinKey = lib.config.extension_手杀原版UI_cardPrettify;
	const isOff = !skinKey || skinKey === "off";
	return { skinKey, isOff };
}

/**
 * 清除卡牌皮肤样式
 * @param {HTMLElement} cardElement - 卡牌元素
 */
function clearSkinStyle(cardElement) {
	cardElement.classList.remove("decade-card");
	cardElement.style.removeProperty("background");
}

/**
 * 应用皮肤背景到卡牌
 * @param {HTMLElement} cardElement - 卡牌元素
 * @param {string} url - 皮肤URL
 */
function applySkinBackground(cardElement, url) {
	cardElement.style.background = `url("${url}")`;
	cardElement.style.backgroundSize = "100% 100%";
	cardElement.style.backgroundRepeat = "no-repeat";
	cardElement.classList.add("decade-card");
}

/**
 * 恢复原始背景（分别恢复 backgroundImage 与 backgroundSize，避免简写重置缩放）
 * @param {HTMLElement} cardElement - 卡牌元素
 */
function restoreOriginalBackground(cardElement) {
	cardElement.style.removeProperty("background");
	if (cardElement._decadeRawBgImage !== undefined) {
		cardElement.style.backgroundImage = cardElement._decadeRawBgImage;
	}
	if (cardElement._decadeRawBgSize) {
		cardElement.style.backgroundSize = cardElement._decadeRawBgSize;
	} else if (cardElement.classList.contains("fullimage")) {
		cardElement.style.backgroundSize = "cover";
	}
	cardElement.classList.remove("decade-card");
}

/**
 * 保存原始背景（仅首次）
 * @param {HTMLElement} cardElement - 卡牌元素
 */
function saveOriginalBackground(cardElement) {
	if (cardElement._decadeRawBgImage === undefined) {
		cardElement._decadeRawBgImage = cardElement.style.backgroundImage || "";
		cardElement._decadeRawBgSize = cardElement.style.backgroundSize || "";
	}
}

/**
 * 处理预读完成的皮肤应用
 * @param {HTMLElement} cardElement - 卡牌元素
 * @param {string} skinKey - 皮肤键名
 * @param {string} filename - 文件名
 */
function applyPreloadedSkin(cardElement, skinKey, filename) {
	const cache = getSkinCache(skinKey);
	const asset = cache[filename];
	const fallbackKey = getFallbackKey(skinKey);

	if (asset === undefined) {
		// 主皮肤不存在，尝试回退
		const fallbackUrl = getFallbackSkinUrl(fallbackKey, filename);
		if (fallbackUrl) {
			applySkinBackground(cardElement, fallbackUrl);
		} else {
			cardElement.classList.remove("decade-card");
		}
	} else if (asset?.url) {
		applySkinBackground(cardElement, asset.url);
	} else {
		cardElement.classList.remove("decade-card");
	}
}

/**
 * 处理动态加载的皮肤应用
 * @param {HTMLElement} cardElement - 卡牌元素
 * @param {string} skinKey - 皮肤键名
 * @param {string} filename - 文件名
 */
function applyDynamicSkin(cardElement, skinKey, filename) {
	const cache = getSkinCache(skinKey);
	let asset = cache[filename];
	const fallbackKey = getFallbackKey(skinKey);

	// 已缓存且加载成功
	if (asset?.loaded === true && asset.url) {
		applySkinBackground(cardElement, asset.url);
		return;
	}

	// 已缓存但加载失败
	if (asset?.loaded === false) {
		restoreOriginalBackground(cardElement);
		return;
	}

	// 需要新加载
	if (!asset) {
		asset = createSkinAsset(filename);
		cache[filename] = asset;
	}

	// 正在加载中或需要开始加载
	if (asset.loaded === undefined) {
		const url = buildSkinUrl(skinKey, filename);
		if (!Array.isArray(asset._pendingEls)) {
			asset._pendingEls = [];
		}
		if (!asset._pendingEls.includes(cardElement)) {
			asset._pendingEls.push(cardElement);
		}

		const flushPending = fn => {
			const pending = asset._pendingEls || [];
			asset._pendingEls = [];
			for (const el of pending) {
				if (el) fn(el);
			}
		};

		if (!asset.image) {
			loadSkinImage({
				url,
				asset,
				onSuccess: () => {
					flushPending(el => applySkinBackground(el, asset.url || url));
				},
				onError: () => {
					if (fallbackKey) {
						loadFallbackSkin({
							asset,
							fallbackKey,
							filename,
							onSuccess: fallbackUrl => {
								flushPending(el => applySkinBackground(el, fallbackUrl));
							},
							onFail: () => {
								flushPending(el => restoreOriginalBackground(el));
							},
						});
					} else {
						asset.loaded = false;
						flushPending(el => restoreOriginalBackground(el));
					}
				},
			});
		}

		// 先设置URL，避免同名牌并发初始化时退回原生黑白牌面
		applySkinBackground(cardElement, asset.url || url);
	}
}

/**
 * 应用卡牌皮肤（主入口）
 * @param {HTMLElement} cardElement - 卡牌DOM元素
 * @param {Array|Object} card - 卡牌信息
 */
export function applyCardSkin(cardElement, card) {
	const cardName = Array.isArray(card) ? card[2] : card.name;
	const cardNature = Array.isArray(card) ? card[3] : card.nature;

	const { skinKey, isOff } = getSkinConfig();

	// 清除旧皮肤样式
	cardElement.classList.remove("decade-card");

	if (isOff) {
		clearSkinStyle(cardElement);
		return;
	}

	const skin = cardSkinMeta[skinKey];
	if (!skin) return;

	// 放行扩展自定义卡图（如星落成烬【笺】 ext:星落成烬/xlcj_jian.png），避免被缺失皮肤覆盖成空白牌
	const cardDef = lib.card?.[cardName];
	const customImg = typeof cardDef?.image === "string" ? cardDef.image : "";
	if (customImg.startsWith("ext:") || customImg.startsWith("extension/") || customImg.startsWith("db:")) {
		cardElement.classList.remove("decade-card");
		if (cardDef?.fullimage) {
			cardElement.style.backgroundSize = "cover";
			cardElement.style.backgroundPosition = "center";
			cardElement.style.backgroundRepeat = "no-repeat";
		}
		return;
	}

	// 保存原始背景
	saveOriginalBackground(cardElement);

	cardElement.classList.add("decade-card");

	// 隐藏卡牌不处理皮肤
	if (cardElement.classList.contains("infohidden")) return;

	const filename = generateSkinFilename(cardName, cardNature);
	const hasCachedEntries = Object.keys(getSkinCache(skinKey)).length > 0;
	const isPreloaded = isSkinPreloaded(skinKey) && hasCachedEntries;

	if (isPreloaded) {
		applyPreloadedSkin(cardElement, skinKey, filename);
	} else {
		applyDynamicSkin(cardElement, skinKey, filename);
	}
}

/**
 * 处理皮肤回退（用于cardCopy）
 * @param {HTMLElement} card - 卡牌元素
 * @param {Object} asset - 资源对象
 * @param {string|null} fallbackKey - 回退皮肤键名
 * @param {string} filename - 文件名
 */
export function handleSkinFallback(card, asset, fallbackKey, filename) {
	if (!fallbackKey) {
		restoreOriginalBackground(card);
		return;
	}

	const fallbackUrl = getFallbackSkinUrl(fallbackKey, filename);
	if (fallbackUrl) {
		applySkinBackground(card, fallbackUrl);
	} else {
		restoreOriginalBackground(card);
	}
}

/**
 * 刷新卡牌皮肤（轻量级）
 * @param {HTMLElement} card - 卡牌元素
 */
export function refreshCardSkin(card) {
	if (card) {
		applyCardSkin(card, card);
	}
}
