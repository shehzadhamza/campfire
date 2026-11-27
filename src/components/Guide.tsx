"use client";

import { useState } from "react";
import { KINDS, KIND_ORDER, TIERS, TIER_ORDER } from "@/lib/heat";
import { Fire } from "./Fire";
import { LogIcon } from "./Stockpile";
import { Modal } from "./Modal";

export const GUIDE_KEY = "campfire.guide.v1";

export function guideSeen(): boolean {
  try {
    return localStorage.getItem(GUIDE_KEY) === "1";
  } catch {
    return true;
  }
}

export function markGuideSeen() {
  try {
    localStorage.setItem(GUIDE_KEY, "1");
  } catch {}
}

const LEGEND = [
  [90, "Roaring", "75+"],
  [62, "Steady", "50–74"],
  [38, "Flickering", "28–49"],
  [18, "Embers", "10–27"],
  [3, "Ashes", "0–9"],
] as const;

function Bar({ label, pct, value }: { label: string; pct: number; value?: string }) {
  return (
    <div className="wt">
      <span>{label}</span>
      <div className="bar">
        <i style={{ width: `${pct}%` }} />
      </div>
      {value && <span>{value}</span>}
    </div>
  );
}

const STEPS: { title: string; body: React.ReactNode }[] = [
  {
    title: "Every friendship is a campfire",
    body: (
      <>
        <div className="guide-fire">
          <Fire heat={78} seed={5} />
        </div>
        <p>It burns down on its own. Every hang, call or text adds fuel. The hotter the fire, the stronger the friendship right now.</p>
        <div className="legend">
          {LEGEND.map(([h, l, r]) => (
            <span className="item" key={l}>
              <Fire heat={h} label={false} />
              <span>
                <b>{l}</b> <span style={{ color: "var(--muted)" }}>{r}°</span>
              </span>
            </span>
          ))}
        </div>
      </>
    ),
  },
  {
    title: "What keeps it burning",
    body: (
      <>
        <p>Three things set the heat.</p>
        <div className="guide-block">
          <b>1 · Days since you last connected</b>
          <p>Fuel loses half its heat every few days. Closer circles burn down faster.</p>
          {TIER_ORDER.map((t, i) => (
            <Bar key={t} label={TIERS[t].label} pct={[90, 55, 20][i]} value={`${TIERS[t].half}d`} />
          ))}
        </div>
        <div className="guide-block">
          <b>2 · How you connected</b>
          <p>Face time is hardwood. Texts are kindling: they help, but won’t keep a fire going alone.</p>
          {KIND_ORDER.map((k) => (
            <Bar key={k} label={KINDS[k].short} pct={KINDS[k].weight * 100} value={`${KINDS[k].weight}×`} />
          ))}
        </div>
        <div className="guide-block">
          <b>3 · How long</b>
          <p>Longer hangs add more, but the first hour counts most.</p>
          {(
            [
              ["5 min", 48],
              ["1 hour", 83],
              ["3 hours", 100],
            ] as const
          ).map(([l, w]) => (
            <Bar key={l} label={l} pct={w} />
          ))}
        </div>
      </>
    ),
  },
  {
    title: "Three circles",
    body: (
      <>
        <p>Not every friendship needs the same care. Put each friend in a circle and Campfire adjusts how fast his fire burns down.</p>
        {TIER_ORDER.map((t) => (
          <div className="guide-block" key={t}>
            <b>{TIERS[t].label}</b>
            <p>{TIERS[t].desc}</p>
          </div>
        ))}
      </>
    ),
  },
  {
    title: "Stoke a few, not all",
    body: (
      <>
        <div className="guide-logs">
          <LogIcon state="pile" />
          <LogIcon state="pile" />
          <LogIcon state="burned" />
        </div>
        <p>
          Each week you get a small <b>stockpile of logs</b> (3 by default). Place them on the few fires you’ll stoke this week, and let the rest wait.
        </p>
        <div className="guide-block">
          <b>To stoke a fire</b>
          <p>Hang out, call or text, then tap <b>Log a hang</b>. Pick who, how and how long. The log burns and the fire heats up.</p>
        </div>
        <div className="guide-block">
          <b>Every Monday</b>
          <p>Your stockpile refills. Unused logs just disappear. No streaks, no guilt.</p>
        </div>
      </>
    ),
  },
];

export function Guide({ onClose }: { onClose: () => void }) {
  const [i, setI] = useState(0);
  const last = i === STEPS.length - 1;
  const done = () => {
    markGuideSeen();
    onClose();
  };
  return (
    <Modal title="How Campfire works" onClose={done}>
      <div className="guide">
        <p className="eyebrow">
          How it works · {i + 1} of {STEPS.length}
        </p>
        <h2>{STEPS[i].title}</h2>
        <div className="guide-body" key={i}>
          {STEPS[i].body}
        </div>
        <div className="actions">
          <div className="dots" aria-hidden>
            {STEPS.map((_, j) => (
              <button key={j} className={j === i ? "on" : ""} onClick={() => setI(j)} tabIndex={-1} />
            ))}
          </div>
          <span className="spacer" />
          {i > 0 ? (
            <button className="btn" onClick={() => setI(i - 1)}>
              Back
            </button>
          ) : (
            <button className="btn" onClick={done}>
              Skip
            </button>
          )}
          <button className="btn primary" onClick={() => (last ? done() : setI(i + 1))}>
            {last ? "Got it" : "Next"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
