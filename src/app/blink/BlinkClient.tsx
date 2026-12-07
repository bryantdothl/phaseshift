"use client";

import { useEffect, useState } from "react";
import { Transaction } from "@solana/web3.js";

/**
 * A small Blink client: renders the Trade Guard Action from its own GET response and follows the
 * spec's action chaining (post → inline next action → external-link / transaction → completed).
 * The only signature ever requested is the user's, for the optional memo, through their wallet.
 */
type Param = { name: string; label?: string; required?: boolean; pattern?: string; patternDescription?: string };
type Linked = { type: "post" | "transaction" | "external-link" | "message"; label: string; href: string; parameters?: Param[] };
type Action = { type: "action" | "completed"; icon: string; title: string; description: string; label?: string; links?: { actions: Linked[] } };
type Provider = {
  publicKey?: { toBase58(): string } | null;
  connect(): Promise<{ publicKey: { toBase58(): string } }>;
  signAndSendTransaction(tx: Transaction): Promise<{ signature: string }>;
};

function wallet(): Provider | null {
  const w = window as unknown as { phantom?: { solana?: Provider }; solflare?: Provider; backpack?: Provider; solana?: Provider };
  return w.phantom?.solana ?? w.solflare ?? w.backpack ?? w.solana ?? null;
}

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export default function BlinkClient({ actionUrl, presetAddress }: { actionUrl: string; presetAddress?: string }) {
  const [root, setRoot] = useState<Action | null>(null);
  const [current, setCurrent] = useState<Action | null>(null);
  const [values, setValues] = useState<Record<string, string>>(presetAddress ? { address: presetAddress } : {});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [signature, setSignature] = useState<string | null>(null);

  useEffect(() => {
    fetch(actionUrl)
      .then((r) => r.json())
      .then((a: Action) => {
        setRoot(a);
        setCurrent(a);
      })
      .catch(() => setError("Could not load the action."));
  }, [actionUrl]);

  async function press(link: Linked) {
    setError(null);
    let href = link.href;
    for (const p of link.parameters ?? []) {
      const v = (values[p.name] ?? "").trim();
      if (p.required && !v) return setError(`${p.label ?? p.name} is required.`);
      if (p.pattern && v && !new RegExp(p.pattern).test(v)) return setError(p.patternDescription ?? `${p.label ?? p.name} is not valid.`);
      href = href.replace(`{${p.name}}`, encodeURIComponent(v));
    }
    try {
      if (link.type === "post") {
        setBusy("Investigating: trades, liquidity, wallets, eight explanations. About 10 to 20 seconds.");
        const r = await fetch(href, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({}) });
        const j = await r.json();
        if (!r.ok) throw new Error(j.message ?? `HTTP ${r.status}`);
        setNote(j.message ?? null);
        if (j.links?.next?.type === "inline") setCurrent(j.links.next.action as Action);
      } else if (link.type === "external-link") {
        const r = await fetch(href, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({}) });
        const j = await r.json();
        if (!r.ok) throw new Error(j.message ?? `HTTP ${r.status}`);
        window.open(j.externalLink, "_blank", "noopener");
      } else if (link.type === "transaction") {
        const w = wallet();
        if (!w) throw new Error("No Solana wallet found in this browser. Install Phantom, Solflare or Backpack, or use any Blink client with the Action URL below.");
        setBusy("Connecting your wallet…");
        const account = (w.publicKey ?? (await w.connect()).publicKey).toBase58();
        setBusy("Building the memo transaction…");
        const r = await fetch(href, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ account }) });
        const j = await r.json();
        if (!r.ok) throw new Error(j.message ?? `HTTP ${r.status}`);
        setNote(j.message ?? null);
        setBusy("Approve the transaction in your wallet…");
        const { signature: sig } = await w.signAndSendTransaction(Transaction.from(b64ToBytes(j.transaction)));
        setSignature(sig);
        if (j.links?.next?.type === "inline") setCurrent(j.links.next.action as Action);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(null);
    }
  }

  if (!current) return <div className="blink-card panel"><div className="body dim">{error ?? "Loading the action…"}</div></div>;
  return (
    <div className="blink-card panel" aria-live="polite">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="blink-icon" src={current.icon} alt="" width={160} height={160} />
      <div className="blink-body">
        <div className="blink-host mono">{new URL(actionUrl).host}</div>
        <h3>{current.title}</h3>
        <p>{current.description}</p>
        {note && current !== root && <p className="dim small">{note}</p>}
        {current.type === "action" &&
          (current.links?.actions ?? []).map((l, i) => (
            <div key={i} className="blink-row">
              {(l.parameters ?? []).map((p) => (
                <input
                  key={p.name}
                  className="mono"
                  placeholder={p.label ?? p.name}
                  value={values[p.name] ?? ""}
                  onChange={(e) => setValues({ ...values, [p.name]: e.target.value })}
                  aria-label={p.label ?? p.name}
                />
              ))}
              <button type="button" className={`btn ${i === 0 ? "primary" : ""}`} disabled={!!busy} onClick={() => press(l)}>
                {l.label}
              </button>
            </div>
          ))}
        {busy && <p className="blink-busy mono">{busy}</p>}
        {error && <p className="blink-error">{error}</p>}
        {signature && (
          <p className="small">
            Transaction:{" "}
            <a href={`https://solscan.io/tx/${signature}`} target="_blank" rel="noreferrer" className="mono">
              {signature.slice(0, 10)}…{signature.slice(-8)}
            </a>
          </p>
        )}
        {current !== root && (
          <button
            type="button"
            className="chip"
            onClick={() => {
              setCurrent(root);
              setNote(null);
              setSignature(null);
              setError(null);
            }}
          >
            check another token
          </button>
        )}
      </div>
    </div>
  );
}
