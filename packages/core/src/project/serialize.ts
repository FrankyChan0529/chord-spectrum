/**
 * 项目 JSON 导入/导出（设计稿 5.3.4）。导出不修改项目；导入先校验再规范化。
 */
import { APP_VERSION } from './types';
import type { Project } from './types';
import { sanitizeProject, validateProject } from './validate';

/** 序列化为格式化 JSON（含 schemaVersion 与 appVersion）。 */
export function serializeProject(project: Project): string {
  return JSON.stringify({ ...project, appVersion: project.appVersion ?? APP_VERSION }, null, 2);
}

/** 解析项目 JSON；结构错误抛出可读错误（含校验明细）。 */
export function parseProjectJson(text: string): Project {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new Error(`项目 JSON 解析失败：${(error as Error).message}`);
  }
  if (!raw || typeof raw !== 'object') throw new Error('项目 JSON 根节点必须为对象');
  const project = raw as Project;
  if (!project.melody) {
    throw new Error('项目缺少 melody 字段（旧版迁移将在后续版本提供）');
  }
  const normalized = sanitizeProject(project);
  const errors = validateProject(normalized);
  if (errors.length > 0) throw new Error(`项目校验失败：${errors.join('；')}`);
  return normalized;
}

/** 下载文件名清理（保留中英文、数字、下划线与连字符）。 */
export function sanitizeFileName(name: string): string {
  const withoutControl = Array.from(name).filter((ch) => ch.charCodeAt(0) >= 32).join('');
  const cleaned = withoutControl.trim().replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ');
  return cleaned.length > 0 ? cleaned : 'untitled';
}
