import i18next from 'i18next';
import en from '../locales/en.json' with { type: 'json' };
import es from '../locales/es.json' with { type: 'json' };

export async function initializeI18n(language: string = 'en'): Promise<void> {
  await i18next.init({
    lng: language,
    fallbackLng: 'en',
    resources: {
      en: { translation: en },
      es: { translation: es },
    },
    interpolation: {
      escapeValue: false,
    },
  });
}

export function t(key: string): string {
  return i18next.t(key);
}

export function setLanguage(language: string): void {
  i18next.changeLanguage(language);
}

export function getLanguage(): string {
  return i18next.language || 'en';
}
