"use client";

import { useState } from "react";
import type { BotRole } from "@prisma/client";
import { ROLE_LABELS, type BotView, type WorkingHoursConfig } from "@/lib/types";
import { Select } from "@/components/ui/select";

const ROLES = Object.keys(ROLE_LABELS) as BotRole[];

const DAYS = [
  ["1", "Senin"],
  ["2", "Selasa"],
  ["3", "Rabu"],
  ["4", "Kamis"],
  ["5", "Jumat"],
  ["6", "Sabtu"],
  ["0", "Minggu"],
] as const;

// Pesan default saat di luar jam kerja — jadi titik mulai, tetap bisa diubah.
const DEFAULT_CLOSED_MESSAGE =
  "Halo! 🙏 Terima kasih sudah menghubungi kami. Saat ini kami sedang di luar jam operasional. Pesan Anda sudah kami terima dan akan dibalas pada jam kerja berikutnya.";

interface Props {
  bot: BotView;
  onClose: () => void;
  onSaved: (bot: BotView) => void;
}

// Toggle switch ringkas (tanpa dependency UI).
function Switch({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4">
      <span>
        <span className="block text-sm font-medium text-ink">{label}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
      <button
        type="button"
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition ${
          checked ? "bg-brand shadow-[0_0_14px_-4px_var(--color-brand)]" : "bg-surface-3"
        }`}
        aria-pressed={checked}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${
            checked ? "left-[22px]" : "left-0.5"
          }`}
        />
      </button>
    </label>
  );
}

export function BotSettingsModal({ bot, onClose, onSaved }: Props) {
  const [name, setName] = useState(bot.name);
  const [role, setRole] = useState<BotRole>(bot.role);
  const [aiEnabled, setAiEnabled] = useState(bot.ai.enabled);
  const [model, setModel] = useState(bot.ai.model ?? "");
  const [systemPrompt, setSystemPrompt] = useState(bot.ai.systemPrompt ?? "");
  const [temperature, setTemperature] = useState(bot.ai.temperature);
  const [groupMention, setGroupMention] = useState(bot.groupMentionEnabled);

  const wh = bot.workingHours;
  const [whEnabled, setWhEnabled] = useState(wh?.enabled ?? false);
  const [closedMessage, setClosedMessage] = useState(
    wh?.closedMessage ?? DEFAULT_CLOSED_MESSAGE,
  );
  const [days, setDays] = useState<WorkingHoursConfig["days"]>(
    wh?.days ?? {
      "1": { open: "10:00", close: "17:00" },
      "2": { open: "10:00", close: "17:00" },
      "3": { open: "10:00", close: "17:00" },
      "4": { open: "10:00", close: "17:00" },
      "5": { open: "10:00", close: "17:00" },
      "6": { open: "10:00", close: "17:00" },
    },
  );
  const [saving, setSaving] = useState(false);

  function setDay(key: string, value: { open: string; close: string } | null) {
    setDays((prev) => ({ ...prev, [key]: value }));
  }

  async function onSave() {
    setSaving(true);
    try {
      const workingHours: WorkingHoursConfig | null = whEnabled
        ? {
            enabled: true,
            timezone: wh?.timezone ?? "Asia/Jakarta",
            days,
            closedMessage: closedMessage.trim() || undefined,
          }
        : { enabled: false };

      const res = await fetch(`/api/bots/${bot.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          role,
          groupMentionEnabled: groupMention,
          workingHours,
          aiConfig: {
            enabled: aiEnabled,
            model: model.trim() || null,
            systemPrompt: systemPrompt.trim() || null,
            temperature,
          },
        }),
      });
      if (!res.ok) throw new Error("Gagal menyimpan pengaturan");
      const { bot: updated } = (await res.json()) as { bot: BotView };
      onSaved(updated);
      onClose();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Gagal menyimpan");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="modal-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="modal-pop flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Aksen atas */}
        <div className="h-1 w-full shrink-0 bg-gradient-to-r from-brand/0 via-brand to-brand/0" />

        {/* Header */}
        <div className="flex shrink-0 items-center gap-3 border-b border-line px-5 py-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand ring-1 ring-brand-line">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 13.5a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2v.1a2 2 0 1 1-4 0v-.2a1.7 1.7 0 0 0-2.9-1.1l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0-1.2-2.9H4a2 2 0 1 1 0-4h.2a1.7 1.7 0 0 0 1.1-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h.1a1.7 1.7 0 0 0 1-1.5V4a2 2 0 1 1 4 0v.2a1.7 1.7 0 0 0 2.9 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v.1a1.7 1.7 0 0 0 1.5 1H20a2 2 0 1 1 0 4h-.2a1.7 1.7 0 0 0-1.5 1Z" />
            </svg>
          </span>
          <div className="min-w-0">
            <h2 className="font-semibold leading-tight text-ink">
              Pengaturan Bot
            </h2>
            <p className="truncate text-xs text-muted">{bot.name}</p>
          </div>
          <button
            onClick={onClose}
            className="ml-auto flex h-8 w-8 items-center justify-center rounded-lg text-faint transition hover:bg-surface-2 hover:text-ink"
            aria-label="Tutup"
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {/* Identitas */}
          <section className="subpanel space-y-4 p-4">
            <h3 className="section-title">Identitas</h3>
            <div className="space-y-1.5">
              <label className="label">Nama Bot</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nama bot"
                className="input"
              />
            </div>
            <div className="space-y-1.5">
              <label className="label">Role</label>
              <Select
                value={role}
                onChange={(v) => setRole(v as BotRole)}
                options={ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }))}
              />
            </div>
          </section>

          {/* AI */}
          <section className="subpanel space-y-4 p-4">
            <h3 className="section-title">Balasan AI</h3>
            <Switch
              checked={aiEnabled}
              onChange={setAiEnabled}
              label="Aktifkan auto-reply AI"
              hint="Bot membalas pesan masuk otomatis"
            />
            {!["SALES", "SUPPORT", "ADMIN"].includes(role) && (
              <>
                <div className="space-y-1.5">
                  <label className="label">Model (opsional)</label>
                  <input
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="default dari env"
                    className="input"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="label">System Prompt</label>
                  <textarea
                    value={systemPrompt}
                    onChange={(e) => setSystemPrompt(e.target.value)}
                    rows={3}
                    placeholder="Persona & instruksi bot…"
                    className="input resize-none"
                  />
                </div>
              </>
            )}
            <div className="space-y-1.5">
              <label className="flex items-center justify-between label">
                <span>Temperature</span>
                <span className="rounded-md bg-brand-soft px-1.5 py-0.5 font-mono text-xs text-brand">
                  {temperature.toFixed(1)}
                </span>
              </label>
              <input
                type="range"
                min={0}
                max={1.5}
                step={0.1}
                value={temperature}
                onChange={(e) => setTemperature(Number(e.target.value))}
                className="w-full accent-brand"
              />
              <div className="flex justify-between text-[10px] uppercase tracking-wide text-faint">
                <span>Presisi</span>
                <span>Kreatif</span>
              </div>
            </div>
          </section>

          {/* Grup */}
          <section className="subpanel p-4">
            <Switch
              checked={groupMention}
              onChange={setGroupMention}
              label="Balas @mention di grup"
              hint="Bot hanya membalas saat di-tag di grup"
            />
          </section>

          {/* Jam kerja */}
          <section className="subpanel space-y-4 p-4">
            <h3 className="section-title">Jam Kerja</h3>
            <Switch
              checked={whEnabled}
              onChange={setWhEnabled}
              label="Batasi jam kerja"
              hint="Di luar jam, bot kirim pesan tutup otomatis"
            />
            {whEnabled && (
              <div className="space-y-3">
                <div className="space-y-1">
                  {DAYS.map(([key, label]) => {
                    const d = days?.[key] ?? null;
                    return (
                      <div
                        key={key}
                        className="flex items-center gap-2 rounded-lg px-2 py-1.5 transition hover:bg-surface-2/60"
                      >
                        <span
                          className={`w-16 text-sm ${d ? "text-ink" : "text-faint"}`}
                        >
                          {label}
                        </span>
                        {d ? (
                          <>
                            <input
                              type="time"
                              value={d.open}
                              onChange={(e) =>
                                setDay(key, { ...d, open: e.target.value })
                              }
                              className="rounded-lg border border-line bg-surface-2 px-2 py-1 text-sm text-ink outline-none focus:border-brand-line"
                            />
                            <span className="text-faint">–</span>
                            <input
                              type="time"
                              value={d.close}
                              onChange={(e) =>
                                setDay(key, { ...d, close: e.target.value })
                              }
                              className="rounded-lg border border-line bg-surface-2 px-2 py-1 text-sm text-ink outline-none focus:border-brand-line"
                            />
                            <button
                              onClick={() => setDay(key, null)}
                              className="ml-auto text-xs text-danger hover:underline"
                            >
                              Tutup
                            </button>
                          </>
                        ) : (
                          <button
                            onClick={() =>
                              setDay(key, { open: "08:00", close: "17:00" })
                            }
                            className="ml-auto text-xs text-brand hover:underline"
                          >
                            + Buka
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-1.5 border-t border-line pt-3">
                  <div className="flex items-center justify-between">
                    <label className="label">Pesan di luar jam kerja</label>
                    {closedMessage !== DEFAULT_CLOSED_MESSAGE && (
                      <button
                        type="button"
                        onClick={() => setClosedMessage(DEFAULT_CLOSED_MESSAGE)}
                        className="text-xs text-brand hover:underline"
                      >
                        Pulihkan default
                      </button>
                    )}
                  </div>
                  <textarea
                    value={closedMessage}
                    onChange={(e) => setClosedMessage(e.target.value)}
                    rows={3}
                    placeholder="Pesan saat di luar jam kerja…"
                    className="input resize-none"
                  />
                  <p className="text-[11px] text-faint">
                    Dikirim otomatis sekali saat pelanggan menghubungi di luar
                    jam kerja.
                  </p>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Footer */}
        <div className="flex shrink-0 justify-end gap-2 border-t border-line bg-bg-soft/50 px-5 py-4">
          <button onClick={onClose} className="btn-ghost">
            Batal
          </button>
          <button
            onClick={onSave}
            disabled={saving || !name.trim()}
            className="btn-primary"
          >
            {saving ? "Menyimpan…" : "Simpan"}
          </button>
        </div>
      </div>
    </div>
  );
}
