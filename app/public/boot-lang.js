// Applies the saved UI language to the standalone pages (shared chat, shared trip, 404). Must be a file: the CSP forbids inline scripts.
import { setLang, savedLang } from "/i18n.js";
setLang(savedLang());
