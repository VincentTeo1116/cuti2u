// Pure greetings / thanks / goodbye / help get a fixed reply with NO model call (fast, free, always works).
// A real question that merely starts with "hi," is not matched because the whole message must be the greeting.
import { detectLang } from "./i18n.js";

const END = "[\\s!.,，。！？?~]*$";
const RULES = [
  ["greet", new RegExp("^(hi+|hello+|hey+|helo|hai+|hallo|yo|assalamualaikum|salam|selamat (pagi|petang|malam|tengah ?hari)|good (morning|afternoon|evening)|你好|您好|哈喽|嗨|早上好|早安|晚上好|午安)" + END, "i")],
  ["thanks", new RegExp("^(thanks?( a lot| you)?|thank you( so much)?|thx|ty|tq|terima kasih( banyak)?|makasih|谢谢|多谢|谢啦|感谢)" + END, "i")],
  ["bye", new RegExp("^(bye+|goodbye|see you|selamat tinggal|jumpa lagi|baibai|再见|拜拜)" + END, "i")],
  ["help", new RegExp("^(help|what can you do|who are you|what are you|siapa awak|awak siapa|apa boleh awak buat|你是谁|你能做什么|帮助|帮忙)" + END, "i")],
];

export function smallTalk(message) {
  const m = message.trim();
  if (m.length > 40) return null;
  for (const [kind, re] of RULES) if (re.test(m)) return { kind, lang: detectLang(m) };
  return null;
}
