import { describe, expect, it } from "vitest";
import { toDay } from "./dates";
import { buildContacts, detectMe, hangsFor, parseChat, suggestTier, titleFromFile } from "./whatsapp";

const now = new Date(2026, 10, 26, 12); // Thu Nov 26 2026
const day = (n: number) => toDay(new Date(2026, 10, 26 - n));
const us = (n: number) => {
  const d = new Date(2026, 10, 26 - n);
  return `${d.getMonth() + 1}/${d.getDate()}/${String(d.getFullYear()).slice(2)}`;
};

describe("parseChat", () => {
  it("reads iPhone exports with invisible marks and narrow spaces", () => {
    const t = "‎[11/20/26, 9:15:42 PM] Marcus Reed: yo\n[11/21/26, 7:02:01 AM] Sam: hey\nmultiline continuation\n";
    const c = parseChat(t, "WhatsApp Chat - Marcus Reed.zip");
    expect(c.title).toBe("Marcus Reed");
    expect(c.messages).toEqual([
      { day: "2026-11-20", sender: "Marcus Reed" },
      { day: "2026-11-21", sender: "Sam" },
    ]);
  });

  it("reads Android exports and detects day-first dates", () => {
    const t = "25/10/2026, 21:15 - Messages and calls are end-to-end encrypted.\n25/10/2026, 21:15 - Dev: hi\n03/11/2026, 08:00 - Sam: yo";
    const c = parseChat(t, "WhatsApp Chat with Dev.txt");
    expect(c.title).toBe("Dev");
    expect(c.messages.map((m) => m.day)).toEqual(["2026-10-25", "2026-11-03"]);
  });

  it("strips the ~ prefix on unsaved group members", () => {
    const c = parseChat("11/02/26, 10:00 AM - ~ Jake: hi");
    expect(c.messages[0].sender).toBe("Jake");
  });

  it("titles from file names", () => {
    expect(titleFromFile("WhatsApp Chat with Ben.txt")).toBe("Ben");
    expect(titleFromFile("_chat.txt")).toBeNull();
  });
});

describe("contacts", () => {
  const direct = (name: string, days: number[]) =>
    parseChat(days.flatMap((n) => [`${us(n)}, 9:00 PM - ${name}: hi`, `${us(n)}, 9:01 PM - Sam: hey`]).join("\n"), `WhatsApp Chat with ${name}.txt`);

  it("finds me across chats and builds per-person stats", () => {
    const chats = [direct("Marcus", [1, 2, 3, 5, 8, 10, 12]), direct("Ben", [20, 50, 70, 80]), direct("Old Pal", [500])];
    const me = detectMe(chats);
    expect(me).toBe("Sam");
    const cs = buildContacts(chats, me, now);
    const by = Object.fromEntries(cs.map((c) => [c.name, c]));
    expect(by.Marcus.suggested).toBe("inner");
    expect(by.Ben.suggested).toBe("crew");
    expect(by["Old Pal"].suggested).toBe("outer");
    expect(by.Marcus.d30).toBe(7);
    expect(cs.find((c) => c.name === "Sam")).toBeUndefined();
  });

  it("uses the chat title to find me in a single 1:1 chat", () => {
    expect(detectMe([direct("Marcus", [1])])).toBe("Sam");
  });

  it("group-only contacts are one circle lighter", () => {
    const g = parseChat([1, 2, 3, 4, 5, 6, 7].map((n) => `${us(n)}, 9:00 PM - Jake: lol`).join("\n") + `\n${us(1)}, 9:00 PM - Sam: ha\n${us(1)}, 9:00 PM - Ty: ok`, "WhatsApp Chat with Poker Night.txt");
    const cs = buildContacts([g], "Sam", now);
    const jake = cs.find((c) => c.name === "Jake")!;
    expect(jake.direct).toBe(false);
    expect(jake.suggested).toBe("crew");
  });

  it("skips people not heard from in over two years", () => {
    expect(suggestTier({ d30: 0, d90: 0, d365: 0, last: day(900), direct: true }, now)).toBe("skip");
  });

  it("keeps the latest chat even when it's old", () => {
    const [c] = buildContacts([direct("Uncle Raj", [200, 300])], "Sam", now);
    expect(hangsFor(c, now).map((h) => h.occurredAt)).toEqual([day(200)]);
  });

  it("turns recent chat days into text hangs", () => {
    const [c] = buildContacts([direct("Marcus", [1, 40, 200])], "Sam", now);
    expect(hangsFor(c, now).map((h) => h.occurredAt).sort()).toEqual([day(40), day(1)]);
  });
});
