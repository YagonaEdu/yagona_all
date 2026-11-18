import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { setApiLanguage } from "../api";
import { translations } from "./translations";

const KEY = "yagona.language";
const LanguageContext = createContext(null);

export function LanguageProvider({ children }) {
  const [language, setLanguageState] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const stored = await AsyncStorage.getItem(KEY);
      if (!cancelled) {
        setLanguageState(stored && translations[stored] ? stored : null);
        setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const setLanguage = useCallback(async (code) => {
    if (!translations[code]) return;
    await AsyncStorage.setItem(KEY, code);
    setLanguageState(code);
  }, []);

  useEffect(() => {
    if (language) setApiLanguage(language);
  }, [language]);

  const t = useCallback(
    (key, vars) => {
      const pack = translations[language] || translations.ru;
      let text = pack[key] || translations.ru[key] || key;
      if (vars) {
        text = text.replace(/\{(\w+):([^}]+)\}/g, (_, name, forms) =>
          `${vars[name]} ${pluralForm(Number(vars[name]), forms.split("|"))}`,
        );
        text = text.replace(/\{(\w+)\}/g, (_, name) =>
          vars[name] == null ? "" : String(vars[name]),
        );
      }
      return text;
    },
    [language],
  );

  const value = useMemo(
    () => ({ language, setLanguage, t, ready, hasLanguage: Boolean(language) }),
    [language, setLanguage, t, ready],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

// "{count:урок|урока|уроков}" picks the Russian form; English uses two forms.
function pluralForm(n, forms) {
  if (forms.length < 3) return n === 1 ? forms[0] : forms[forms.length - 1];
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return forms[0];
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1];
  return forms[2];
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error("useLanguage must be used within LanguageProvider");
  return ctx;
}
