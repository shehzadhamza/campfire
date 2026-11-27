import { unzipSync, strFromU8 } from "fflate";
import { daysSince, toDay } from "./dates";
import type { Tier } from "./types";

/**
 * WhatsApp has no API for reading a personal account's contacts or chats, so
 * Campfire reads the files WhatsApp's own "Export chat" feature produces
 * (a .txt, or a .zip containing _chat.txt on iPhone). Everything is parsed in
 * the browser; nothing is uploaded.
 */

export type Message = { day: string; sender: string };
export type ParsedChat = { title: string | null; messages: Message[] };
export type Choice = Tier | "skip";

export type Contact = {
  key: string;
  name: string;
  /** Messages per day (YYYY-MM-DD) in conversations with this person. */
  perDay: Record<string, number>;
  messages: number;
  last: string;
  d30: number;
  d90: number;
  d365: number;
  /** True when we have a 1:1 chat with them, not just a shared group. */
  direct: boolean;
  suggested: Choice;
  reason: string;
};

const INVISIBLE = /[‎‏‪-‮⁦-⁩﻿]/g;
const SPACES = /[   ]/g;
const DATE = String.raw`(\d{1,4})[\/.\-](\d{1,2})[\/.\-](\d{1,4}),?\s+(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?\s*([AaPp]\.?\s?[Mm]\.?)?`;
// iPhone: [12/31/23, 9:15:42 PM] Name: text
const IOS = new RegExp(String.raw`^\[${DATE}\]\s+([^:]{1,80}?):\s`);
// Android: 12/31/23, 9:15 PM - Name: text   or   31.12.23, 21:15 - Name: text
const ANDROID = new RegExp(String.raw`^${DATE}\s+[-–]\s+([^:]{1,80}?):\s`);

export const normName = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function titleFromFile(fileName: string): string | null {
  const base = fileName.replace(/\.(txt|zip)$/i, "").trim();
  const m = base.match(/^WhatsApp Chat(?: with| -)\s+(.+)$/i);
  return m ? m[1].trim() : null;
}

export function parseChat(text: string, fileName = ""): ParsedChat {
  const raw: { a: number; b: number; c: number; sender: string }[] = [];
  for (const line0 of text.split(/\r?\n/)) {
    const line = line0.replace(INVISIBLE, "").replace(SPACES, " ");
    const m = line.match(IOS) ?? line.match(ANDROID);
    if (!m) continue;
    const sender = m[7].replace(/^~\s*/, "").trim();
    if (!sender) continue;
    raw.push({ a: +m[1], b: +m[2], c: +m[3], sender });
  }

  // Work out the date order: Y-M-D, D/M/Y or M/D/Y.
  const ymd = raw.some((r) => r.a > 31);
  const dmy = !ymd && raw.some((r) => r.a > 12);
  const mdy = !ymd && !dmy && raw.some((r) => r.b > 12);
  const order = ymd ? "ymd" : dmy ? "dmy" : mdy ? "mdy" : guessOrder();

  const messages: Message[] = [];
  for (const r of raw) {
    const [y, mo, d] = order === "ymd" ? [r.a, r.b, r.c] : order === "dmy" ? [r.c, r.b, r.a] : [r.c, r.a, r.b];
    const year = y < 100 ? 2000 + y : y;
    if (mo < 1 || mo > 12 || d < 1 || d > 31) continue;
    messages.push({ day: toDay(new Date(year, mo - 1, d)), sender: r.sender });
  }
  return { title: titleFromFile(fileName), messages };
}

/** No day above 12 anywhere: fall back to the browser's locale. */
function guessOrder(): "dmy" | "mdy" {
  try {
    const parts = new Intl.DateTimeFormat(undefined).formatToParts(new Date(2000, 10, 22));
    return parts.findIndex((p) => p.type === "day") < parts.findIndex((p) => p.type === "month") ? "dmy" : "mdy";
  } catch {
    return "mdy";
  }
}

/** Read the files a user picked: .txt exports, or .zip exports with a .txt inside. */
export async function readExports(files: File[]): Promise<{ chats: ParsedChat[]; skipped: string[] }> {
  const chats: ParsedChat[] = [];
  const skipped: string[] = [];
  for (const f of files) {
    try {
      if (/\.zip$/i.test(f.name) || f.type.includes("zip")) {
        const entries = unzipSync(new Uint8Array(await f.arrayBuffer()), { filter: (e) => /\.txt$/i.test(e.name) && !e.name.startsWith("__MACOSX") });
        const names = Object.keys(entries);
        if (!names.length) throw new Error("no txt");
        for (const n of names) chats.push(parseChat(strFromU8(entries[n]), f.name));
      } else {
        chats.push(parseChat(await f.text(), f.name));
      }
      if (!chats.at(-1)?.messages.length) {
        chats.pop();
        skipped.push(f.name);
      }
    } catch {
      skipped.push(f.name);
    }
  }
  return { chats, skipped };
}

/** Everyone who wrote in the chats, most frequent across chats first. */
export function senders(chats: ParsedChat[]): string[] {
  const inChats = new Map<string, { name: string; chats: number; msgs: number }>();
  for (const c of chats) {
    const seen = new Set<string>();
    for (const m of c.messages) {
      const k = normName(m.sender);
      const e = inChats.get(k) ?? { name: m.sender, chats: 0, msgs: 0 };
      e.msgs++;
      if (!seen.has(k)) {
        seen.add(k);
        e.chats++;
      }
      inChats.set(k, e);
    }
  }
  return [...inChats.values()].sort((a, b) => b.chats - a.chats || b.msgs - a.msgs).map((e) => e.name);
}

/** Who is "me"? The person in every chat, or the one who isn't the chat's title. */
export function detectMe(chats: ParsedChat[]): string | null {
  const all = senders(chats);
  if (!all.length) return null;
  if (chats.length > 1) {
    const counts = all.map((s) => chats.filter((c) => c.messages.some((m) => normName(m.sender) === normName(s))).length);
    if (counts[0] > 1 && counts[0] > (counts[1] ?? 0)) return all[0];
  }
  for (const c of chats) {
    if (!c.title) continue;
    const others = [...new Set(c.messages.map((m) => m.sender))].filter((s) => normName(s) !== normName(c.title!));
    if (others.length === 1) return others[0];
  }
  return chats.length > 1 ? all[0] : null;
}

const DEMOTE: Record<Choice, Choice> = { inner: "crew", crew: "outer", outer: "outer", skip: "skip" };

export function suggestTier(c: Pick<Contact, "d30" | "d90" | "d365" | "last" | "direct">, now: Date): Choice {
  const since = daysSince(c.last, now);
  let t: Choice = c.d30 >= 6 || c.d90 >= 18 ? "inner" : c.d90 >= 4 || (c.d365 >= 12 && since <= 60) ? "crew" : since <= 730 ? "outer" : "skip";
  if (!c.direct) t = DEMOTE[t];
  return t;
}

function reasonFor(c: Pick<Contact, "d30" | "d90" | "d365" | "last" | "direct">, now: Date): string {
  const since = daysSince(c.last, now);
  const where = c.direct ? "" : " in groups";
  if (c.d30 >= 2) return `Chatted ${c.d30} days this month${where}`;
  if (c.d90 >= 2) return `Chatted ${c.d90} days in 3 months${where}`;
  if (c.d365 >= 2) return `Chatted ${c.d365} days this year${where}`;
  if (since < 60) return `Last chat ${since} days ago${where}`;
  if (since < 730) return `Last chat ${Math.round(since / 30)} months ago${where}`;
  return `No chat in ${Math.round(since / 365)} years`;
}

/**
 * Turn chats into one entry per person (excluding me). In a 1:1 chat every
 * message counts toward the conversation; in a group, only that person's own
 * messages count, and the suggestion is one circle lighter.
 */
export function buildContacts(chats: ParsedChat[], me: string | null, now: Date): Contact[] {
  const meKey = me ? normName(me) : null;
  const map = new Map<string, Contact>();
  const get = (name: string) => {
    const key = normName(name);
    let c = map.get(key);
    if (!c) {
      c = { key, name, perDay: {}, messages: 0, last: "", d30: 0, d90: 0, d365: 0, direct: false, suggested: "skip", reason: "" };
      map.set(key, c);
    }
    return c;
  };
  for (const chat of chats) {
    const others = [...new Set(chat.messages.map((m) => normName(m.sender)))].filter((k) => k !== meKey);
    const titleKey = chat.title ? normName(chat.title) : null;
    const isDirect = others.length === 1 || (others.length === 0 && !!titleKey && titleKey !== meKey);
    if (isDirect) {
      const name = chat.messages.find((m) => normName(m.sender) !== meKey)?.sender ?? chat.title!;
      const c = get(name);
      c.direct = true;
      for (const m of chat.messages) c.perDay[m.day] = (c.perDay[m.day] ?? 0) + 1;
    } else {
      for (const m of chat.messages) {
        if (normName(m.sender) === meKey) continue;
        const c = get(m.sender);
        c.perDay[m.day] = (c.perDay[m.day] ?? 0) + 1;
      }
    }
  }
  const today = toDay(now);
  return [...map.values()]
    .map((c) => {
      const days = Object.keys(c.perDay).filter((d) => d <= today).sort();
      const ds = days.map((d) => daysSince(d, now));
      const out = {
        ...c,
        messages: Object.values(c.perDay).reduce((s, n) => s + n, 0),
        last: days.at(-1) ?? today,
        d30: ds.filter((d) => d < 30).length,
        d90: ds.filter((d) => d < 90).length,
        d365: ds.filter((d) => d < 365).length,
      };
      return { ...out, suggested: suggestTier(out, now), reason: reasonFor(out, now) };
    })
    .filter((c) => c.messages > 0)
    .sort((a, b) => b.d90 - a.d90 || b.d365 - a.d365 || (a.last < b.last ? 1 : -1));
}

/** Recent chat days become "text" hangs so imported fires start at the right heat. */
export const IMPORT_WINDOW_DAYS = 90;
export const IMPORT_NOTE = "WhatsApp";

export function hangsFor(c: Contact, now: Date): { occurredAt: string; minutes: number }[] {
  return Object.entries(c.perDay)
    // Recent days, plus always the latest chat so older friends show "last chat 7 months ago".
    .filter(([d]) => d <= toDay(now) && (daysSince(d, now) < IMPORT_WINDOW_DAYS || d === c.last))
    .map(([occurredAt, n]) => ({ occurredAt, minutes: Math.min(20, Math.max(2, Math.round(n / 2))) }));
}
