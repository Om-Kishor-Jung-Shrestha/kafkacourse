import type { Metadata } from 'next';
import './globals.css';
// Server layouts import the client component FILE directly (not the feature barrel, which re-exports RTK Query hooks).
import { AppChrome } from '@/features/navigation/components/app-chrome';
import { HydrationMarker } from '@/shared/components/hydration-marker';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: 'MultiHub — Learn something new',
  description: 'Online courses from expert instructors. Learn at your own pace.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body className="min-h-screen bg-bg text-ink font-sans flex flex-col">
        <HydrationMarker />
        <Providers>
          <AppChrome>{children}</AppChrome>
        </Providers>
      </body>
    </html>
  );
}
