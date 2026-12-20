"use client";

import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";

const languages = { en: { code: "EN", name: "English" } };
type Language = keyof typeof languages;
export default function LanguageSelector() {
  const [language, setLanguage] = useState<Language>("en"), [error, setError] = useState("");
  useEffect(() => {
    try { const saved = localStorage.getItem("metusk-language"); if (saved && Object.hasOwn(languages, saved)) setLanguage(saved as Language); else { setLanguage("en"); localStorage.setItem("metusk-language", "en"); } }
    catch { setError("Language preference could not be loaded on this device."); }
  }, []);
  // TODO: Connect the selected language to translated content when translations are available.
  return <label className="language-selector" title={error || "Language"}><span aria-hidden="true">{(languages[language] ?? languages.en).code}<ChevronDown size={12} /></span><select aria-label="Language" value={language} onChange={event => {
    const next = event.target.value as Language; setLanguage(next);
    try { localStorage.setItem("metusk-language", next); setError(""); }
    catch { setError("Language preference could not be saved on this device."); }
  }}>{Object.entries(languages).map(([value, { name }]) => <option key={value} value={value}>{name}</option>)}</select>{error && <span className="sr-only" role="status">{error}</span>}</label>;
}
