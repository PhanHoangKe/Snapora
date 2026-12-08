import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './styles/theme.css';
import { App } from './App';
import { I18nProvider } from './i18n';
import { StudioProvider } from './state/StudioContext';
import { ToastProvider } from './ui/Toast';
import { ensureFontsReady } from './core/render/text';
import { pwa } from './core/pwa/controller';

const container = document.getElementById('root');
if (!container) throw new Error('Could not find #root in index.html.');

function mount() {
  pwa.start();
  createRoot(container as HTMLElement).render(
    <StrictMode>
      <BrowserRouter>
        <I18nProvider>
          <StudioProvider>
            <ToastProvider>
              <App />
            </ToastProvider>
          </StudioProvider>
        </I18nProvider>
      </BrowserRouter>
    </StrictMode>,
  );
}

// Canvas cần font đã tải xong thì chữ mới đúng. Chờ tối đa 1.5s rồi render
// để không trì hoãn giao diện nếu mạng chậm.
const timeout = new Promise<void>((resolve) => window.setTimeout(resolve, 1500));
void Promise.race([ensureFontsReady(), timeout]).then(mount);
