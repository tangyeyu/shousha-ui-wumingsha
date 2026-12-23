/**
 * @fileoverview 扩展包信息定义（已精简，无后台定时器与外部推广内容）
 */
export const mainpackage = otherInfo => {
	const pkg = {
		character: { character: {}, translate: {} },
		card: { card: {}, translate: {}, list: [] },
		skill: { skill: {}, translate: {} },
	};
	return { ...pkg, ...otherInfo };
};
