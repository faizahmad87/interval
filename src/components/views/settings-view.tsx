"use client";

import { useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
import { createBackup, parseBackup, summarizeBackup, type Backup } from "@/storage/backup";
import { useProgress } from "@/state/progress";
import type { UserPreferences } from "@/storage/schema";
import { Button, PageHeader, SectionHeading, cx } from "../ui";

function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-col gap-2 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
      <span className="text-[15px]" id={`seg-${label}`}>{label}</span>
      <div role="radiogroup" aria-labelledby={`seg-${label}`} className="grid auto-cols-fr grid-flow-col rounded-lg border border-line bg-surface-2 p-0.5">
        {options.map(([v, text]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={value === v}
            onClick={() => onChange(v)}
            className={cx(
              "min-h-9 rounded-md px-3.5 text-[14px] font-medium transition-colors",
              value === v ? "bg-surface text-fg shadow-sm ring-1 ring-line" : "text-fg-2 hover:text-fg",
            )}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

export function SettingsView() {
  const { prefs, setPrefs, data, storage, ready, error, importBackup, resetAll } = useProgress();
  const file = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<Backup | null>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const exportData = () => {
    const blob = new Blob([JSON.stringify(createBackup(data, prefs), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `interval-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage({ kind: "ok", text: "Backup downloaded." });
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      setPending(parseBackup(await f.text()));
      setMessage(null);
    } catch (e) {
      setMessage({ kind: "error", text: (e as Error).message });
    } finally {
      if (file.current) file.current.value = "";
    }
  };

  const confirmImport = async () => {
    if (!pending) return;
    try {
      await importBackup(pending);
      setMessage({ kind: "ok", text: "Progress restored from backup." });
    } catch (e) {
      setMessage({ kind: "error", text: `Import failed: ${(e as Error).message}` });
    }
    setPending(null);
  };

  const summary = pending ? summarizeBackup(pending) : null;

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Settings" />

      <section aria-labelledby="appearance-h">
        <SectionHeading id="appearance-h">Reading</SectionHeading>
        <div className="divide-y divide-line rounded-xl border border-line bg-surface">
          <Segmented<UserPreferences["theme"]>
            label="Theme"
            value={prefs.theme}
            onChange={(theme) => setPrefs({ theme })}
            options={[["system", "System"], ["light", "Light"], ["dark", "Dark"]]}
          />
          <Segmented<UserPreferences["readingFont"]>
            label="Lesson font"
            value={prefs.readingFont}
            onChange={(readingFont) => setPrefs({ readingFont })}
            options={[["sans", "Sans"], ["serif", "Serif"]]}
          />
          <Segmented<UserPreferences["textSize"]>
            label="Text size"
            value={prefs.textSize}
            onChange={(textSize) => setPrefs({ textSize })}
            options={[["s", "Small"], ["m", "Medium"], ["l", "Large"]]}
          />
        </div>
      </section>

      <section className="mt-8" aria-labelledby="data-h">
        <SectionHeading id="data-h">Your data</SectionHeading>
        <div className="rounded-xl border border-line bg-surface p-4">
          <p className="text-[14px] leading-relaxed text-fg-2">
            Progress is stored only on this device{storage === "indexeddb" ? " (IndexedDB)" : ""}. Export a backup to move it to another device or keep it safe.
          </p>
          {storage === "memory" && (
            <p className="mt-2 rounded-lg bg-warn-soft px-3 py-2 text-[14px] text-warn">
              This browser blocked persistent storage (private mode?). Progress will be lost when you close the tab — export a backup.
            </p>
          )}
          {error && <p className="mt-2 rounded-lg bg-danger-soft px-3 py-2 text-[14px] text-danger">{error}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button onClick={exportData} disabled={!ready}>
              <Download className="size-4" aria-hidden /> Export backup
            </Button>
            <Button onClick={() => file.current?.click()} disabled={!ready}>
              <Upload className="size-4" aria-hidden /> Import backup
            </Button>
            <input ref={file} type="file" accept="application/json,.json" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} data-testid="import-input" />
          </div>

          {pending && summary && (
            <div className="mt-4 rounded-lg border border-line-strong bg-surface-2 p-3.5 animate-in" role="alertdialog" aria-label="Confirm import">
              <p className="text-[14px] leading-relaxed">
                Backup from <span className="font-medium">{summary.exportedAt ? new Date(summary.exportedAt).toLocaleString() : "unknown date"}</span>: {summary.completed} completed, {summary.started} opened lessons, {summary.attempts} quiz attempts.
                <br />
                <span className="text-fg-2">Importing replaces all progress currently on this device.</span>
              </p>
              <div className="mt-3 flex gap-2">
                <Button variant="primary" onClick={confirmImport}>Replace and import</Button>
                <Button variant="ghost" onClick={() => setPending(null)}>Cancel</Button>
              </div>
            </div>
          )}
          {message && (
            <p role="status" className={cx("mt-3 text-[14px]", message.kind === "ok" ? "text-success" : "text-danger")}>
              {message.text}
            </p>
          )}
        </div>
      </section>

      <section className="mt-8" aria-labelledby="danger-h">
        <SectionHeading id="danger-h">Reset</SectionHeading>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4">
          <p className="text-[14px] text-fg-2">Delete all progress, quiz history and bookmarks on this device.</p>
          {confirmReset ? (
            <div className="flex gap-2">
              <Button
                className="border-danger/40 text-danger hover:bg-danger-soft"
                onClick={async () => {
                  await resetAll();
                  setConfirmReset(false);
                  setMessage({ kind: "ok", text: "All progress deleted." });
                }}
              >
                Yes, delete everything
              </Button>
              <Button variant="ghost" onClick={() => setConfirmReset(false)}>Cancel</Button>
            </div>
          ) : (
            <Button onClick={() => setConfirmReset(true)} disabled={!ready}>Reset progress…</Button>
          )}
        </div>
      </section>

      <p className="mt-10 text-center text-[12px] text-fg-3">Interval · learn in the gaps. No accounts, no tracking.</p>
    </div>
  );
}
