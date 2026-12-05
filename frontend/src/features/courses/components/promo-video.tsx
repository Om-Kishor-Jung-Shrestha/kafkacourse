'use client';
import { assetUrl } from '@/infrastructure/api';

export function PromoVideo({ promo, poster }: { promo: { kind: 'link' | 'file'; url: string; mimeType?: string }; poster?: string | null }) {
  const yt = promo.url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/)?.[1];
  const vm = promo.url.match(/vimeo\.com\/(?:video\/)?(\d+)/)?.[1];
  if (yt) return <iframe className="w-full h-full" src={`https://www.youtube.com/embed/${yt}?rel=0`} title="Course intro video" allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen />;
  if (vm) return <iframe className="w-full h-full" src={`https://player.vimeo.com/video/${vm}`} title="Course intro video" allow="fullscreen; picture-in-picture" allowFullScreen />;
  return <video className="w-full h-full bg-black" controls preload="metadata" poster={assetUrl(poster) ?? undefined} src={assetUrl(promo.url) ?? promo.url} />;
}

