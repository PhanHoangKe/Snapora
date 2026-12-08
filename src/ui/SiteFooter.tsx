import { Link } from 'react-router-dom';
import { useT } from '../i18n';
import { Wordmark } from './Wordmark';

/** Dải màu in thử: dấu hiệu nhỏ của một phòng in ảnh, không phải gradient trang trí. */
function ColorBar() {
  return (
    <div aria-hidden="true" className="flex h-1.5 w-full overflow-hidden">
      <span className="flex-1 bg-rose" />
      <span className="flex-1 bg-lilac" />
      <span className="flex-1 bg-sage-soft" />
      <span className="flex-1 bg-butter" />
      <span className="flex-1 bg-peach" />
    </div>
  );
}

export function SiteFooter() {
  const t = useT();
  const year = new Date().getFullYear();

  return (
    <footer className="on-dark relative overflow-hidden border-t border-line-night">
      <ColorBar />
      <div className="grain-overlay" aria-hidden="true" />
      <div className="relative mx-auto max-w-[1560px] px-5 pb-10 pt-14 md:px-10 md:pt-20">
        <div className="grid gap-12 border-b border-line-night pb-14 md:grid-cols-12">
          <div className="md:col-span-5">
            <Wordmark size="lg" />
            <p className="mt-5 max-w-xs text-sm leading-relaxed text-night-ink/65">
              {t('footer.body')}
            </p>
            <p className="mt-6 inline-flex items-center gap-2 rounded-full border border-line-night px-3 py-1.5 text-label text-night-ink/60">
              <span className="h-1.5 w-1.5 rounded-full bg-sage" />
              {t('footer.principleLocal')}
            </p>
          </div>

          <nav aria-label={t('footer.linksLabel')} className="md:col-span-7">
            <div className="grid grid-cols-2 gap-8 sm:grid-cols-3">
              <div>
                <p className="label-sm mb-4 text-night-ink/45">{t('footer.groupStudio')}</p>
                <ul className="space-y-2.5 text-sm text-night-ink/75">
                  <li>
                    <Link to="/booth" className="transition-colors hover:text-night-ink">
                      {t('footer.photoBooth')}
                    </Link>
                  </li>
                  <li>
                    <Link to="/studio" className="transition-colors hover:text-night-ink">
                      {t('footer.studioEditor')}
                    </Link>
                  </li>
                  <li>
                    <Link to="/together" className="transition-colors hover:text-night-ink">
                      {t('nav.together')}
                    </Link>
                  </li>
                  <li>
                    <Link to="/memories" className="transition-colors hover:text-night-ink">
                      {t('nav.memories')}
                    </Link>
                  </li>
                </ul>
              </div>
              <div>
                <p className="label-sm mb-4 text-night-ink/45">{t('footer.groupExplore')}</p>
                <ul className="space-y-2.5 text-sm text-night-ink/75">
                  <li>
                    <Link to="/#frames" className="transition-colors hover:text-night-ink">
                      {t('footer.frameLibrary')}
                    </Link>
                  </li>
                  <li>
                    <Link to="/#film" className="transition-colors hover:text-night-ink">
                      {t('footer.filmPresets')}
                    </Link>
                  </li>
                  <li>
                    <Link to="/#privacy" className="transition-colors hover:text-night-ink">
                      {t('nav.privacy')}
                    </Link>
                  </li>
                </ul>
              </div>
              <div>
                <p className="label-sm mb-4 text-night-ink/45">{t('footer.groupPrinciples')}</p>
                <ul className="space-y-2.5 text-sm text-night-ink/75">
                  <li>{t('footer.principleLocal')}</li>
                  <li>{t('footer.principleNoAccount')}</li>
                  <li>{t('footer.principleNoWatermark')}</li>
                </ul>
              </div>
            </div>
          </nav>
        </div>

        <div className="flex flex-col gap-4 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="label-sm text-night-ink/40">{t('footer.copyright', { year })}</p>
          <p className="label-sm text-night-ink/40">{t('footer.builtForBrowser')}</p>
        </div>
      </div>
    </footer>
  );
}
