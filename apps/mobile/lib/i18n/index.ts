// Intl.PluralRules を持たない RN 環境向けの polyfill を最初に読み込む。
import "intl-pluralrules";
import { getLocales } from "expo-localization";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import en from "./locales/en/translation.json";
import filterEn from "./locales/en/animeListFilterTranslation.json";

const SUPPORTED_LANGUAGES = ["ja", "en"] as const;
type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

const FALLBACK_LANGUAGE: SupportedLanguage = "ja";

export const resources = {
  en: { translation: { ...en, ...filterEn } },
} as const;

function detectLanguage(): SupportedLanguage {
  // Web の静的プリレンダは Node 上で実行され、Node の navigator.languages は
  // ブラウザではなくビルド機のロケールを返す。これに引きずられると生成 HTML の
  // 言語がビルド環境依存になる。メタ・OGP は ja 固定なので、サーバー側では
  // フォールバック言語に揃える（RN 環境には window があるため影響しない）。
  if (typeof window === "undefined") return FALLBACK_LANGUAGE;
  if (typeof navigator !== "undefined" && navigator.languages?.length) {
    for (const lang of navigator.languages) {
      const code = lang.split("-")[0] as SupportedLanguage;
      if (SUPPORTED_LANGUAGES.includes(code)) return code;
    }
  }
  const deviceLanguage = getLocales()[0]?.languageCode;
  return SUPPORTED_LANGUAGES.includes(deviceLanguage as SupportedLanguage)
    ? (deviceLanguage as SupportedLanguage)
    : FALLBACK_LANGUAGE;
}

void i18n.use(initReactI18next).init({
  resources,
  lng: detectLanguage(),
  fallbackLng: FALLBACK_LANGUAGE,
  supportedLngs: SUPPORTED_LANGUAGES,
  defaultNS: "translation",
  keySeparator: false,
  nsSeparator: false,
  interpolation: {
    escapeValue: false,
  },
  react: {
    useSuspense: false,
  },
  returnNull: false,
});

export default i18n;
