"use client";

import { useMemo, useRef, useState } from "react";
import { TIERS, TIER_ORDER } from "@/lib/heat";
import type { ImportItem } from "@/lib/store";
import type { Friend } from "@/lib/types";
import { IMPORT_NOTE, buildContacts, detectMe, hangsFor, normName, readExports, senders, type Choice, type ParsedChat } from "@/lib/whatsapp";
import { Modal } from "./Modal";

const CHOICES: Choice[] = [...TIER_ORDER, "skip"];
const LABEL: Record<Choice, string> = { inner: TIERS.inner.label, crew: TIERS.crew.label, outer: TIERS.outer.label, skip: "Skip" };

export function WhatsAppImport({
  friends,
  now,
  onImport,
  onClose,
}: {
  friends: Friend[];
  now: Date;
  onImport: (items: ImportItem[]) => void;
  onClose: () => void;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [chats, setChats] = useState<ParsedChat[]>([]);
  const [me, setMe] = useState<string | null>(null);
  const [picked, setPicked] = useState<Record<string, Choice>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [device, setDevice] = useState<"iphone" | "android">(() =>
    typeof navigator !== "undefined" && /android/i.test(navigator.userAgent) ? "android" : "iphone",
  );
  const [showSkipped, setShowSkipped] = useState(false);

  const byName = useMemo(() => new Map(friends.map((f) => [normName(f.name), f])), [friends]);
  const contacts = useMemo(() => buildContacts(chats, me, now), [chats, me, now]);
  const people = useMemo(() => senders(chats), [chats]);
  const choiceOf = (key: string, suggested: Choice): Choice => picked[key] ?? byName.get(key)?.tier ?? suggested;

  const addFiles = async (list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true);
    setError("");
    const { chats: more, skipped } = await readExports([...list]);
    setBusy(false);
    if (skipped.length) setError(`Couldn’t read ${skipped.join(", ")}. Make sure it’s a WhatsApp “Export chat” file.`);
    if (!more.length) return;
    const all = [...chats, ...more];
    setChats(all);
    if (!me || !all.some((c) => c.messages.some((m) => normName(m.sender) === normName(me)))) setMe(detectMe(all));
  };

  const groups = CHOICES.map((c) => ({ c, list: contacts.filter((x) => choiceOf(x.key, x.suggested) === c) }));
  const chosen = contacts.filter((x) => choiceOf(x.key, x.suggested) !== "skip");
  const fresh = chosen.filter((x) => !byName.has(x.key)).length;

  const confirm = () => {
    onImport(
      chosen.map((x) => ({
        name: byName.get(x.key)?.name ?? x.name,
        tier: choiceOf(x.key, x.suggested) as ImportItem["tier"],
        existingId: byName.get(x.key)?.id,
        note: IMPORT_NOTE,
        hangs: hangsFor(x, now),
      })),
    );
  };

  const picker = (
    <input
      ref={file}
      type="file"
      multiple
      accept=".txt,.zip,text/plain,application/zip"
      hidden
      onChange={(e) => {
        addFiles(e.target.files);
        e.target.value = "";
      }}
    />
  );

  if (!chats.length) {
    return (
      <Modal title="Import from WhatsApp" onClose={onClose}>
        <h2>Import from WhatsApp</h2>
        <p className="sub">
          Campfire reads your exported chats, sees who you talk to and how often, and suggests a circle for each person. You can change any of them before anything is
          added.
        </p>
        <div className="segs" role="group" aria-label="Your phone" style={{ marginBottom: 10 }}>
          <button className="seg" aria-pressed={device === "iphone"} onClick={() => setDevice("iphone")}>
            iPhone
          </button>
          <button className="seg" aria-pressed={device === "android"} onClick={() => setDevice("android")}>
            Android
          </button>
        </div>
        <ol className="steps">
          {device === "iphone" ? (
            <>
              <li>In WhatsApp, open a chat with a friend (or a group you hang out in).</li>
              <li>Tap his name at the top, scroll down and tap <b>Export Chat</b> → <b>Without Media</b>.</li>
              <li>
                Choose <b>Save to Files</b>. Repeat for each friend.
              </li>
              <li>Come back here and pick the saved .zip files.</li>
            </>
          ) : (
            <>
              <li>In WhatsApp, open a chat with a friend (or a group you hang out in).</li>
              <li>
                Tap <b>⋮</b> → <b>More</b> → <b>Export chat</b> → <b>Without media</b>.
              </li>
              <li>Save it to your phone or Drive. Repeat for each friend.</li>
              <li>Come back here and pick the saved .txt files.</li>
            </>
          )}
        </ol>
        <p className="hint" style={{ marginBottom: 16 }}>
          🔒 Files are read on this device and never uploaded. Only names and chat dates are kept, never message text.
        </p>
        {error && <p className="error">{error}</p>}
        <div className="actions">
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={busy} onClick={() => file.current?.click()}>
            {busy ? "Reading…" : "Choose chat files"}
          </button>
        </div>
        {picker}
        <p className="hint" style={{ marginTop: 14 }}>
          Why not connect directly? WhatsApp doesn’t let other apps read your contacts or chats, so exporting is the only private way in.
        </p>
      </Modal>
    );
  }

  return (
    <Modal title="Review your circles" onClose={onClose}>
      <h2>Review your circles</h2>
      <p className="sub">
        Based on how often you chat in {chats.length} chat{chats.length > 1 ? "s" : ""}. Change any circle, or skip people you don’t want to track.
      </p>
      {people.length > 1 && (
        <div className="field">
          <label className="lbl" htmlFor="wa-me">
            Which one is you?
          </label>
          <select id="wa-me" className="input" value={me ?? ""} onChange={(e) => setMe(e.target.value || null)}>
            {!me && <option value="">Choose your name</option>}
            {people.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
      )}
      {error && <p className="error">{error}</p>}

      <div className="import-list">
        {groups.map(({ c, list }) => {
          if (!list.length) return null;
          const collapsed = c === "skip" && !showSkipped;
          return (
            <section key={c}>
              <h3>
                {LABEL[c]} <span className="n">{list.length}</span>
              </h3>
              {collapsed ? (
                <p className="quiet">
                  Not suggested.{" "}
                  <button className="link" onClick={() => setShowSkipped(true)}>
                    Show them
                  </button>
                </p>
              ) : (
                list.map((x) => (
                  <div className="import-row" key={x.key}>
                    <div className="who">
                      <b>{x.name}</b>
                      <span>
                        {x.reason}
                        {byName.has(x.key) && <span className="tag">In camp</span>}
                      </span>
                    </div>
                    <select
                      aria-label={`Circle for ${x.name}`}
                      value={choiceOf(x.key, x.suggested)}
                      onChange={(e) => setPicked((p) => ({ ...p, [x.key]: e.target.value as Choice }))}
                    >
                      {CHOICES.map((o) => (
                        <option key={o} value={o}>
                          {LABEL[o]}
                        </option>
                      ))}
                    </select>
                  </div>
                ))
              )}
            </section>
          );
        })}
        {!contacts.length && <p className="empty">No one else found in these chats. Check that the right person is picked as you.</p>}
      </div>

      <p className="hint">Chat days from the last 3 months are added as texts, so each fire starts at the right heat.</p>
      <div className="actions" style={{ marginTop: 14 }}>
        <button className="btn" disabled={busy} onClick={() => file.current?.click()}>
          {busy ? "Reading…" : "+ More chats"}
        </button>
        <span className="spacer" />
        <button className="btn primary" disabled={!chosen.length || (!me && people.length > 1)} onClick={confirm}>
          {fresh && fresh < chosen.length ? `Add ${fresh}, update ${chosen.length - fresh}` : fresh ? `Add ${fresh} to camp` : `Update ${chosen.length}`}
        </button>
      </div>
      {picker}
    </Modal>
  );
}
