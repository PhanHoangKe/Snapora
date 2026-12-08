import { useEffect } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { LandingPage } from './pages/LandingPage';
import { BoothPage } from './pages/BoothPage';
import { StudioPage } from './pages/StudioPage';
import { MemoriesPage } from './pages/MemoriesPage';
import { TogetherPage } from './pages/TogetherPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PwaStatus } from './ui/PwaStatus';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [pathname]);
  return null;
}

export function App() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/booth" element={<BoothPage />} />
        <Route path="/studio" element={<StudioPage />} />
        <Route path="/together" element={<TogetherPage />} />
        <Route path="/together/:code" element={<TogetherPage />} />
        <Route path="/memories" element={<MemoriesPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      {/* Đặt sau Routes trong DOM để link "Skip to content" vẫn là phần tử
          đầu tiên nhận focus. Thanh này cố định dưới đáy màn hình. */}
      <PwaStatus />
    </>
  );
}
