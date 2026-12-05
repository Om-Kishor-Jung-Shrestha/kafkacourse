'use client';
import { assetUrl } from '@/infrastructure/api';
import { Icon } from '@/shared/components/ui';
import { vimeoId, youtubeId } from '@/shared/lib/format';
import type { PlayerLesson } from '../types/player.types';

/** Video (YouTube embed or native player) or a text-lesson panel. */
export function LessonView({ lesson, onEnded }: { lesson: PlayerLesson; onEnded: () => void }) {
  const url = lesson.videoUrl?.trim();
  if (url) {
    const yt = youtubeId(url);
    const vm = vimeoId(url);
    return (
      <div className="bg-black">
        <div className="aspect-video max-h-[70vh] w-full mx-auto">
          {yt ? (
            <iframe className="w-full h-full" src={`https://www.youtube.com/embed/${yt}?rel=0`} title={lesson.title} allow="accelerometer; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
          ) : vm ? (
            <iframe className="w-full h-full" src={`https://player.vimeo.com/video/${vm}`} title={lesson.title} allow="fullscreen; picture-in-picture" allowFullScreen />
          ) : (
            <video key={url} className="w-full h-full" controls controlsList="nodownload" src={assetUrl(url) ?? url} onEnded={onEnded} />
          )}
        </div>
        {(yt || vm) && <p className="text-xs text-white/60 bg-ink px-4 py-1.5">Embedded lessons can&apos;t report when they finish — use “Mark complete” below.</p>}
      </div>
    );
  }
  return (
    <div className="aspect-video max-h-[70vh] bg-ink text-white flex flex-col items-center justify-center gap-3 text-center px-6">
      <Icon name="file" size={44} className="opacity-70" />
      <p className="font-bold text-lg">{lesson.title}</p>
      <p className="text-white/70 text-sm">{lesson.content ? 'This is a reading lesson — see the “Lesson notes” tab below.' : 'The instructor hasn’t attached a video or notes to this lesson yet.'}</p>
    </div>
  );
}
