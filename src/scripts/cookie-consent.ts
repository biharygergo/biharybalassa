const storageKey = 'bb-analytics-consent-v1';
const lifetime = 180 * 24 * 60 * 60 * 1000;
type AnalyticsWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
};

export function initConsent(root: HTMLElement) {
  // Preview deployments and local development must never send production events.
  const productionHost = location.hostname === 'www.biharybalassa.hu';
  const localPreview =
    root.dataset.localPreview === 'true' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  if (!productionHost && !localPreview) return;
  const id = root.dataset.measurementId!;
  const banner = root.querySelector<HTMLElement>('[data-cookie-banner]')!;
  const settings = root.querySelector<HTMLButtonElement>(
    '[data-cookie-settings]',
  )!;
  const accept = root.querySelector<HTMLButtonElement>('[data-cookie-accept]')!;
  const reject = root.querySelector<HTMLButtonElement>('[data-cookie-reject]')!;
  const analytics = window as AnalyticsWindow;
  let loaded = false;
  let choice: boolean | undefined;
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (
      stored &&
      typeof stored.accepted === 'boolean' &&
      typeof stored.expires === 'number' &&
      stored.expires > Date.now() &&
      stored.expires <= Date.now() + lifetime
    )
      choice = stored.accepted;
  } catch {
    /* Ask again if storage is unavailable or malformed. */
  }

  function clearCookies() {
    const domains = ['', location.hostname, '.biharybalassa.hu'];
    for (const cookie of document.cookie.split(';')) {
      const name = cookie.split('=')[0].trim();
      if (
        name === '_ga' ||
        name.startsWith('_ga_') ||
        name === '_gid' ||
        name.startsWith('_gat')
      ) {
        for (const domain of domains) {
          document.cookie = `${name}=; Max-Age=0; Path=/;${domain ? ` Domain=${domain};` : ''} SameSite=Lax`;
        }
      }
    }
  }
  function loadAnalytics() {
    if (!productionHost || loaded) return;
    loaded = true;
    (analytics as unknown as Record<string, unknown>)[`ga-disable-${id}`] =
      false;
    analytics.dataLayer = analytics.dataLayer || [];
    analytics.gtag = function () {
      analytics.dataLayer!.push(arguments);
    };
    analytics.gtag('consent', 'default', {
      analytics_storage: 'granted',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    });
    analytics.gtag('js', new Date());
    analytics.gtag('config', id, {
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
    });
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
    document.head.append(script);
  }
  function save(accepted: boolean) {
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({ accepted, expires: Date.now() + lifetime }),
      );
    } catch {
      /* The choice still applies to this page if storage is blocked. */
    }
    banner.hidden = true;
    choice = accepted;
    if (accepted) loadAnalytics();
    else {
      // Stop an already loaded tag immediately, then reload to remove its listeners.
      (analytics as unknown as Record<string, unknown>)[`ga-disable-${id}`] =
        true;
      clearCookies();
      if (loaded) location.reload();
    }
  }
  accept.addEventListener('click', () => save(true));
  reject.addEventListener('click', () => save(false));
  settings.addEventListener('click', () => {
    banner.hidden = false;
    reject.focus();
  });
  settings.hidden = false;
  banner.hidden = choice !== undefined;
  if (choice === true) loadAnalytics();
  else clearCookies();
}
