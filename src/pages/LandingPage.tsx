import { useT } from '../i18n';
import { SiteFooter } from '../ui/SiteFooter';
import { SiteHeader } from '../ui/SiteHeader';
import { Closing } from './landing/Closing';
import { FilmSection } from './landing/FilmSection';
import { FramesGallery } from './landing/FramesGallery';
import { Hero } from './landing/Hero';
import { Marquee } from './landing/Marquee';
import { Privacy } from './landing/Privacy';
import { Process } from './landing/Process';

export function LandingPage() {
  const t = useT();

  return (
    <div className="min-h-dvh bg-paper">
      <a
        href="#main"
        className="sr-only-focusable absolute left-4 top-4 z-[80] rounded-full bg-ink px-4 py-2 text-paper"
      >
        {t('common.skipToContent')}
      </a>
      <SiteHeader />
      <main id="main">
        <Hero />
        <Marquee />
        <Process />
        <FramesGallery />
        <FilmSection />
        <Privacy />
        <Closing />
      </main>
      <SiteFooter />
    </div>
  );
}
