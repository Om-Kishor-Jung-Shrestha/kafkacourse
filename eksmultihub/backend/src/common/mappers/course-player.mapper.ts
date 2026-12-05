import { FileUrlService } from '../storage/file-url.service';

type AssetRow = { id: string; isPublic: boolean; mimeType: string; originalName: string; sizeBytes: bigint | number };

/**
 * Shapes a course (with sections → lessons and resources) into what the course player needs, turning every uploaded
 * video / resource into a signed, expiring /api/files URL. It is the ONLY place that does so for the player, shared by
 *   - the learner player   GET /api/enrollments/:id/learn   (authorised by an active enrollment)
 *   - the staff preview    GET /api/courses/:id/player      (authorised by ownership or an ADMIN / SUPERADMIN role)
 * Authorisation is decided by the caller BEFORE this runs; this function never decides who may see content.
 */
export function presentPlayerCourse(
  course: { sections: { lessons: any[] }[]; resources: any[]; [k: string]: any },
  assets: AssetRow[],
  fileUrls: FileUrlService,
) {
  const asset = (id?: string | null) => assets.find((a) => a.id === id);

  const sections = course.sections.map((section) => ({
    ...section,
    lessons: section.lessons.map((l) => {
      const { videoAssetId, ...lesson } = l;
      const a = asset(videoAssetId);
      return {
        ...lesson,
        videoUrl: a ? fileUrls.urlFor(a, { ttlSeconds: 6 * 3600 }) : l.videoUrl,
        videoMimeType: a?.mimeType ?? null,
        videoFileName: a?.originalName ?? null,
        hasUploadedVideo: !!a,
      };
    }),
  }));

  const resources = course.resources.map((r) => {
    const a = asset(r.assetId);
    return {
      id: r.id,
      lessonId: r.lessonId,
      title: r.name,
      name: r.name,
      description: r.description,
      fileName: a?.originalName ?? null,
      mimeType: a?.mimeType ?? null,
      sizeBytes: a ? Number(a.sizeBytes) : null,
      previewUrl: a ? fileUrls.urlFor(a, { ttlSeconds: 3600 }) : null,
      downloadUrl: a ? fileUrls.urlFor(a, { ttlSeconds: 3600, download: true }) : null,
    };
  });

  return { ...course, sections, resources };
}

/** Asset ids (lesson videos + resource files) referenced by a course, for one batched FileAsset query. */
export function playerAssetIds(course: { sections: { lessons: { videoAssetId?: string | null }[] }[]; resources: { assetId?: string | null }[] }): string[] {
  const lessonIds = course.sections.flatMap((s) => s.lessons.map((l) => l.videoAssetId));
  const resourceIds = course.resources.map((r) => r.assetId);
  return [...lessonIds, ...resourceIds].filter(Boolean) as string[];
}
