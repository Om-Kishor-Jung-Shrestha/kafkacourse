'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { EmptyState, PageSpinner } from '@/shared/components/feedback';
import { Avatar, Badge, Breadcrumb, Spinner, Stars } from '@/shared/components/ui';
import { getErrorMessage } from '@/infrastructure/api';
import { useAuth } from '@/features/auth';
import { useCart } from '@/features/cart';
import { useEnrollInCourseMutation, useMyEnrollments } from '@/features/enrollments';

import { useBasketQuote, useCoupon } from '@/features/payments';

import { ReviewsSection } from '@/features/reviews';
import { totalSeconds } from '@/features/sections';
import { useWishlist } from '@/features/wishlist';
import { isAdminRole } from '@/shared/constants/roles';
import { useGetCourseBySlugQuery, useGetCoursePreviewBySlugQuery } from '../api/course-api';
import { CourseThumb } from './course-thumb';
import { PromoVideo } from './promo-video';
import { HeartFilled, Icon } from '@/shared/components/ui';
import { useToast } from '@/shared/components/feedback';
import { LEVELS, duration, fullName, labelize, money, shortDate } from '@/shared/lib/format';
export function CourseDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const sp = useSearchParams();
  const toast = useToast();
  const { user, ready } = useAuth();

  const [busy, setBusy] = useState(false);
  const { inCart, addToCart, removeFromCart } = useCart();
  const { inWishlist, toggleWishlist } = useWishlist();
  const { coupon, setCoupon } = useCoupon();
  const [enrollInCourse] = useEnrollInCourseMutation();
  const [open, setOpen] = useState<Record<string, boolean>>({});

  // Public course first; an unpublished course is 404 publicly, but its creator / admins can still open the landing-page preview.
  const pub = useGetCourseBySlugQuery(slug);
  const landingPreview = useGetCoursePreviewBySlugQuery(slug, { skip: !pub.isError || !user });
  const course: any = pub.data ?? landingPreview.data ?? null;
  const isPreview = !pub.data && !!landingPreview.data;
  const notFound = pub.isError && ready && (!user || landingPreview.isError);

  const { all: myEnrollments } = useMyEnrollments();
  const enrollment: any = course ? myEnrollments.find((x) => x.courseId === course.id) ?? null : null;

  // A shared link like /courses/x?couponCode=ABC applies that coupon for this browser session.
  useEffect(() => {
    const fromUrl = sp.get('couponCode')?.trim().toUpperCase();
    if (fromUrl) setCoupon(fromUrl);
  }, [sp, setCoupon]);

  // Live price preview (with the applied coupon, if it is valid for this course).
  const { quote } = useBasketQuote(course ? [course.id] : [], coupon);

  const stats = useMemo(() => {
    const sections = course?.sections ?? [];
    const lessons = sections.flatMap((s: any) => s.lessons ?? []);
    const rs = course?.ratingSummary ?? { average: 0, count: 0 };
    return { sections, lessons, totalSeconds: totalSeconds(sections), ratingCount: rs.count as number, avg: rs.average as number };
  }, [course]);

  if (notFound) return <div className="container-x py-16"><EmptyState icon="search" title="Course not found" text="It may have been removed or the link is wrong." action={<Link href="/courses" className="btn-dark">Browse courses</Link>} /></div>;
  if (!course) return <PageSpinner />;

  const published = course.status === 'PUBLISHED';
  const free = course.priceCents === 0;
  const isOwner = !!user && user.id === course.creatorId;
  const isStaff = isAdminRole(user?.role);
  const creatorName = fullName(course.creator);

  async function enrollFree() {
    if (!user) { router.push(`/login?next=${encodeURIComponent(`/courses/${slug}`)}`); return; }
    setBusy(true);
    try {
      const created = await enrollInCourse(course.id).unwrap();
      toast.success('You are enrolled!');
      if (created?.id) router.push(`/learn/${created.id}`);
    } catch (e) { toast.error(getErrorMessage(e)); } finally { setBusy(false); }
  }

  async function buyNow() {
    setBusy(true);
    const ok = await addToCart(course.id);
    setBusy(false);
    if (ok) router.push('/checkout');
  }

  const refunded = enrollment?.status === 'REFUNDED';
  const netCents = quote?.totalCents ?? course.priceCents;
  const discounted = !!quote && quote.discountCents > 0;
  const saved = inWishlist(course.id);

  const cta = refunded ? (
    <button disabled className="btn-outline w-full py-3.5 text-base">Refunded</button>
  ) : enrollment ? (
    <Link href={`/learn/${enrollment.id}`} className="btn-primary w-full py-3.5 text-base">Go to course</Link>
  ) : isOwner || isStaff ? (
    <div className="space-y-3">
      <Link href={`/preview/${course.id}`} className="btn-primary w-full py-3.5 text-base">Preview course content</Link>
      {isOwner && <Link href={`/creator/courses/${course.id}/manage`} className="btn-dark w-full py-3.5 text-base">Manage your course</Link>}
    </div>
  ) : free ? (
    <button onClick={enrollFree} disabled={busy || !published || !ready} className="btn-primary w-full py-3.5 text-base">{busy ? <Spinner size={18} /> : 'Enroll for free'}</button>
  ) : (
    <div className="space-y-3">
      <div className="flex gap-2">
        {inCart(course.id)
          ? <><Link href="/cart" className="btn-primary flex-1 py-3.5 text-base">Go to cart</Link><button onClick={() => removeFromCart(course.id).then((ok) => ok && toast.info('Removed from cart'))} className="btn-outline px-4 shrink-0" aria-label="Remove from cart">Remove</button></>
          : <button onClick={() => addToCart(course.id).then((ok) => ok && toast.success('Added to cart'))} disabled={busy || !published || !ready} className="btn-primary flex-1 py-3.5 text-base">Add to cart</button>}
        <button onClick={() => toggleWishlist(course.id)} aria-pressed={saved} aria-label={saved ? 'Remove from wishlist' : 'Add to wishlist'} className="btn-outline w-14 shrink-0">
          {saved ? <HeartFilled size={20} className="text-accent" /> : <Icon name="heart" size={20} />}
        </button>
      </div>
      <button onClick={buyNow} disabled={busy || !published || !ready} className="btn-outline w-full py-3.5 text-base">{busy ? <Spinner size={18} /> : 'Buy now'}</button>
    </div>
  );

  const includes: [any, string][] = [
    ['video', `${duration(stats.totalSeconds) || (course.estimatedDurationMinutes ? duration(course.estimatedDurationMinutes * 60) : '—')} of content`],
    ['file', `${stats.lessons.length} lessons in ${stats.sections.length} sections`],
    ['infinity', 'Full lifetime access'],
    ['globe', `Taught in ${course.language?.toUpperCase() ?? 'EN'}`],
  ];

  return (
    <>
      {isPreview && (
        <div role="status" className="bg-amber-400 text-ink text-sm font-bold text-center py-2 px-4">
          Preview — this is how learners will see your course. Only you and admins can see it until it is published.
        </div>
      )}

      {/* Hero */}
      <section className="bg-ink text-white">
        <div className="container-x py-8 lg:py-12">
          <div className="lg:w-[calc(100%-420px)] lg:pr-10">
            <Breadcrumb items={[{ label: 'Courses', href: '/courses' }, { label: labelize(course.category), href: `/courses?category=${course.category}` }, { label: LEVELS[course.level] ?? course.level }]} />
            <h1 className="text-3xl lg:text-4xl font-bold tracking-tight mt-4">{course.title}</h1>
            <p className="text-lg mt-3 text-white/90 line-clamp-3">{course.subtitle || course.description}</p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-4 text-sm">
              {stats.ratingCount > 0 && (
                <span className="flex items-center gap-1.5">
                  <span className="font-bold text-amber-300">{stats.avg.toFixed(1)}</span><Stars value={stats.avg} />
                  <a href="#reviews" className="underline text-white/80">({stats.ratingCount} rating{stats.ratingCount === 1 ? '' : 's'})</a>
                </span>
              )}
              <span>{(course._count?.enrollments ?? 0).toLocaleString()} student{course._count?.enrollments === 1 ? '' : 's'}</span>
            </div>
            <p className="text-sm mt-2">Created by <span className="underline">{creatorName || 'MultiHub instructor'}</span></p>
            <p className="text-sm mt-1 flex items-center gap-4 text-white/80">
              <span className="flex items-center gap-1.5"><Icon name="clock" size={14} /> Updated {shortDate(course.updatedAt)}</span>
              <span className="flex items-center gap-1.5"><Icon name="globe" size={14} /> {course.language?.toUpperCase()}</span>
            </p>
            {!published && <div className="mt-4"><Badge tone="amber">This course is {labelize(course.status)} and not open for enrollment</Badge></div>}
          </div>
        </div>
      </section>

      <div className="container-x">
        <div className="lg:grid lg:grid-cols-[1fr_380px] lg:gap-10">
          {/* Purchase card (sticky on desktop, first on mobile) */}
          <aside className="lg:order-2 lg:-mt-[300px] relative z-10 mb-8 lg:mb-0">
            <div className="lg:sticky lg:top-24 bg-white border border-border shadow-card">
              <div className="aspect-video bg-gray-100">
                {course.promoVideo ? <PromoVideo promo={course.promoVideo} poster={course.thumbnailUrl} /> : <CourseThumb course={course} />}
              </div>
              <div className="p-6">
                <div className="flex items-baseline gap-3 flex-wrap">
                  <p className="text-3xl font-bold">{money(netCents)}</p>
                  {discounted && <p className="text-lg text-ink-muted line-through">{money(course.priceCents)}</p>}
                  {discounted && quote?.coupon && <span className="text-sm font-bold text-primary">{quote.coupon.percentOff}% off</span>}
                </div>
                {discounted && quote?.coupon && <p className="text-xs text-ink-muted mt-1 flex items-center gap-1.5"><Icon name="tag" size={13} /><b>{quote.coupon.code}</b> applied</p>}
                <div className="mt-4">{cta}</div>
                <h3 className="font-bold mt-6 mb-3">This course includes:</h3>
                <ul className="space-y-2.5 text-sm">
                  {includes.map(([icon, text]) => <li key={text} className="flex items-center gap-3"><Icon name={icon} size={16} className="text-ink-muted" />{text}</li>)}
                </ul>
              </div>
            </div>
          </aside>

          <div className="lg:order-1 min-w-0 py-8 space-y-10">
            {/* What you'll learn */}
            {(course.learningOutcomes?.length > 0 || stats.sections.length > 0) && (
              <section className="border border-border p-6">
                <h2 className="text-2xl font-bold mb-4">What you&apos;ll learn</h2>
                <ul className="grid sm:grid-cols-2 gap-x-6 gap-y-2.5 text-sm">
                  {(course.learningOutcomes?.length > 0 ? course.learningOutcomes : stats.sections.slice(0, 8).map((x: any) => x.title)).map((t: string, i: number) => (
                    <li key={i} className="flex gap-3"><Icon name="check" size={16} className="shrink-0 mt-0.5 text-ink" />{t}</li>
                  ))}
                </ul>
              </section>
            )}

            {/* Curriculum */}
            <section>
              <div className="flex flex-wrap items-end justify-between gap-2 mb-3">
                <div>
                  <h2 className="text-2xl font-bold">Course content</h2>
                  <p className="text-sm text-ink-muted mt-1">{stats.sections.length} sections • {stats.lessons.length} lessons{stats.totalSeconds > 0 && ` • ${duration(stats.totalSeconds)} total length`}</p>
                </div>
                {stats.sections.length > 0 && (
                  <button className="text-primary font-bold text-sm hover:underline" onClick={() => {
                    const allOpen = stats.sections.every((s: any) => open[s.id]);
                    setOpen(Object.fromEntries(stats.sections.map((s: any) => [s.id, !allOpen])));
                  }}>
                    {stats.sections.every((s: any) => open[s.id]) ? 'Collapse all sections' : 'Expand all sections'}
                  </button>
                )}
              </div>
              {stats.sections.length === 0 ? <p className="text-ink-muted text-sm border border-border p-6">The instructor hasn&apos;t added content yet.</p> : (
                <div className="border border-border divide-y divide-border">
                  {stats.sections.map((s: any) => {
                    const secs = (s.lessons ?? []).reduce((a: number, l: any) => a + (l.durationSeconds ?? 0), 0);
                    const isOpen = !!open[s.id];
                    return (
                      <div key={s.id}>
                        <button onClick={() => setOpen({ ...open, [s.id]: !isOpen })} className="w-full flex items-center gap-3 px-4 py-3.5 bg-surface text-left hover:bg-gray-100" aria-expanded={isOpen}>
                          <Icon name={isOpen ? 'up' : 'down'} size={16} />
                          <span className="font-bold flex-1">{s.title}</span>
                          <span className="text-sm text-ink-muted shrink-0">{s.lessons?.length ?? 0} lessons{secs > 0 && ` • ${duration(secs)}`}</span>
                        </button>
                        {isOpen && (
                          <ul className="px-4 py-2">
                            {(s.lessons ?? []).map((l: any) => (
                              <li key={l.id} className="flex items-center gap-3 py-2 text-sm">
                                <Icon name={l.hasVideo ? 'video' : 'file'} size={15} className="text-ink-muted shrink-0" />
                                <span className="flex-1">{l.title}</span>
                                {l.durationSeconds > 0 && <span className="text-ink-muted">{duration(l.durationSeconds)}</span>}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {course.benefits?.length > 0 && (
              <section>
                <h2 className="text-2xl font-bold mb-3">Benefits</h2>
                <ul className="grid sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">{course.benefits.map((b: string, i: number) => <li key={i} className="flex gap-3"><Icon name="checkCircle" size={16} className="shrink-0 mt-0.5 text-primary" />{b}</li>)}</ul>
              </section>
            )}

            {course.prerequisites?.length > 0 && (
              <section>
                <h2 className="text-2xl font-bold mb-3">Prerequisites</h2>
                <ul className="list-disc pl-5 space-y-1.5 text-sm text-ink-soft">{course.prerequisites.map((r: string, i: number) => <li key={i}>{r}</li>)}</ul>
              </section>
            )}

            {course.requirements?.length > 0 && (
              <section>
                <h2 className="text-2xl font-bold mb-3">Requirements</h2>
                <ul className="list-disc pl-5 space-y-1.5 text-sm text-ink-soft">{course.requirements.map((r: string, i: number) => <li key={i}>{r}</li>)}</ul>
              </section>
            )}

            {/* Description */}
            <section>
              <h2 className="text-2xl font-bold mb-3">Description</h2>
              <p className="whitespace-pre-line leading-relaxed text-ink-soft">{course.description}</p>
              {course.tags?.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-4">{course.tags.map((t: string) => <Link key={t} href={`/courses?q=${encodeURIComponent(t)}`}><Badge tone="teal">{t}</Badge></Link>)}</div>
              )}
            </section>

            {/* Instructor */}
            <section>
              <h2 className="text-2xl font-bold mb-3">Instructor</h2>
              <div className="flex items-center gap-4">
                <Avatar user={course.creator} size={72} />
                <div><p className="font-bold text-primary text-lg">{creatorName || 'MultiHub instructor'}</p><p className="text-sm text-ink-muted">Course creator</p></div>
              </div>
            </section>

            <ReviewsSection course={course} user={user} onChanged={() => { pub.refetch(); }} />
          </div>
        </div>
      </div>

    </>
  );
}


