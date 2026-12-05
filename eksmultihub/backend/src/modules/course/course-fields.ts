import { normalizeVideoUrl } from '../../common/validation/video-url';

export const cleanList = (list?: string[]): string[] => (list ?? []).map((x) => x.trim()).filter(Boolean);

/** Turns a validated Create/Update DTO into the Prisma data object — only keys the caller actually sent are touched. */
export function courseData(dto: Record<string, any>) {
  const data: Record<string, any> = {};
  const pick = (k: string) => dto[k] !== undefined && (data[k] = dto[k]);
  for (const k of ['title', 'description', 'category', 'level', 'language', 'priceCents', 'estimatedDurationMinutes']) pick(k);
  if (dto.subtitle !== undefined) data.subtitle = dto.subtitle.trim() || null;
  if (dto.subcategory !== undefined) data.subcategory = dto.subcategory.trim() || null;
  if (dto.tags !== undefined) data.tags = cleanList(dto.tags).map((t) => t.toLowerCase());
  for (const k of ['prerequisites', 'learningOutcomes', 'benefits', 'requirements']) if (dto[k] !== undefined) data[k] = cleanList(dto[k]);
  if (dto.promoVideoUrl !== undefined) data.promoVideoUrl = dto.promoVideoUrl.trim() ? normalizeVideoUrl(dto.promoVideoUrl).url : null;
  return data;
}
