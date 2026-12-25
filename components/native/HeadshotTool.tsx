"use client";

import { useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Dropzone, Field, Fields, PrimaryAction, ToolFrame } from "@/components/Layout";
import { formatMessage, type UiStringKey, type UiStrings } from "@/lib/ui-strings";
import {
  buildZip,
  candidateBlob,
  loadPhotos,
  HeadshotInputError,
  MAX_FILE_BYTES,
  MAX_PHOTOS,
  MIN_PHOTOS,
  renderCandidate,
  type AttireId,
  type BackgroundId,
  type Candidate,
  type InputErrorCode,
  type GradeReason,
  type StoredPhoto,
} from "@/lib/headshot-engine";

const ATTIRE_OPTIONS: { value: AttireId; key: UiStringKey }[] = [
  { value: "dark-suit", key: "attire.dark-suit" },
  { value: "grey-blazer", key: "attire.grey-blazer" },
  { value: "crisp-shirt", key: "attire.crisp-shirt" },
];

const BACKGROUND_OPTIONS: { value: BackgroundId; key: UiStringKey }[] = [
  { value: "studio-grey", key: "background.studio-grey" },
  { value: "bright-white", key: "background.bright-white" },
  { value: "deep-charcoal", key: "background.deep-charcoal" },
];

const REASON_KEY: Record<GradeReason, UiStringKey> = {
  blurry: "reasonBlurry",
  dark: "reasonDark",
  bright: "reasonBright",
  small: "reasonSmall",
};

const ERROR_KEY: Record<Exclude<InputErrorCode, "render_failed">, UiStringKey> = {
  bad_file: "errorBadFile",
  too_many: "errorTooMany",
  too_large: "errorTooLarge",
};

type Phase = "empty" | "ready" | "working" | "success" | "error";

function frameState(phase: Phase): "idle" | "working" | "success" | "error" {
  switch (phase) {
    case "working":
      return "working";
    case "success":
      return "success";
    case "error":
      return "error";
    default:
      return "idle";
  }
}

function triggerDownload(href: string, name: string): void {
  const link = document.createElement("a");
  link.href = href;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 4000);
}

export default function HeadshotTool({ ui }: { ui: UiStrings }) {
  const [photos, setPhotos] = useState<StoredPhoto[]>([]);
  const [attire, setAttire] = useState<AttireId>("dark-suit");
  const [background, setBackground] = useState<BackgroundId>("studio-grey");
  const [phase, setPhase] = useState<Phase>("empty");
  const [errorCode, setErrorCode] = useState<InputErrorCode | null>(null);
  const [errorName, setErrorName] = useState<string | undefined>(undefined);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("");
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [downloadNote, setDownloadNote] = useState("");
  const [dragOver, setDragOver] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);
  const photosRef = useRef<StoredPhoto[]>([]);

  const passCount = photos.filter((p) => p.grade.ok).length;
  const failCount = photos.length - passCount;
  const ready = photos.length >= MIN_PHOTOS && photos.length <= MAX_PHOTOS;

  function setStore(next: StoredPhoto[]) {
    photosRef.current = next;
    setPhotos(next);
    setPhase(next.length >= MIN_PHOTOS ? "ready" : "empty");
    setErrorCode(null);
    setErrorName(undefined);
  }

  function showError(error: unknown) {
    if (error instanceof HeadshotInputError) {
      setErrorCode(error.code);
      setErrorName(error.detail);
    } else {
      setErrorCode("bad_file");
      setErrorName(undefined);
    }
    setPhase("error");
  }

  async function addFiles(list: FileList | null) {
    const incoming = Array.from(list ?? []);
    if (incoming.length === 0) return;
    try {
      const added = await loadPhotos(incoming, photosRef.current.length);
      setStore([...photosRef.current, ...added]);
    } catch (error) {
      showError(error);
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function removePhoto(index: number) {
    photosRef.current[index]?.bitmap.close();
    setStore(photosRef.current.filter((_, i) => i !== index));
  }

  function reset() {
    for (const photo of photosRef.current) photo.bitmap.close();
    photosRef.current = [];
    setPhotos([]);
    setCandidates([]);
    setSelected(new Set());
    setProgress(0);
    setStage("");
    setErrorCode(null);
    setErrorName(undefined);
    setDownloadNote("");
    setPhase("empty");
  }

  async function run() {
    const store = photosRef.current;
    if (store.length === 0) {
      // The press answers even when not ready: nothing readable was given, so
      // it names that in the error state and points back at the upload.
      setErrorCode("bad_file");
      setErrorName(undefined);
      setPhase("error");
      return;
    }
    if (store.length < MIN_PHOTOS) {
      // Photos are loading in: the press points at the input it waits for.
      fileRef.current?.click();
      return;
    }
    const previous = candidates;
    setPhase("working");
    setErrorCode(null);
    setErrorName(undefined);
    setDownloadNote("");
    setProgress(6);
    setStage(ui.stageCheck);
    try {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const out: Candidate[] = [];
      for (let i = 0; i < store.length; i++) {
        setStage(ui.stageRender);
        const url = await renderCandidate(store[i].bitmap, attire, background);
        out.push({ index: i, url, name: store[i].name });
        setCandidates([...out]);
        setSelected(new Set(out.map((c) => c.index)));
        setProgress(Math.round(((i + 1) / store.length) * 100));
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      setProgress(100);
      setPhase("success");
    } catch {
      setCandidates(previous); // replace results only on success
      setErrorCode("render_failed");
      setPhase("error");
    }
  }

  function toggle(index: number) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
    setDownloadNote("");
  }

  async function downloadSelected() {
    const picked = candidates.filter((c) => selected.has(c.index));
    if (picked.length === 0) {
      setDownloadNote(ui.noneSelected);
      return;
    }
    try {
      if (picked.length === 1) {
        const blob = await candidateBlob(picked[0].url);
        triggerDownload(URL.createObjectURL(blob), "headshot.png");
        return;
      }
      const entries = await Promise.all(
        picked.map(async (candidate, i) => ({
          name: `headshot-${String(i + 1).padStart(2, "0")}.png`,
          data: new Uint8Array(await (await candidateBlob(candidate.url)).arrayBuffer()),
        })),
      );
      triggerDownload(URL.createObjectURL(buildZip(entries)), `headshots-${attire}-${background}.zip`);
    } catch {
      setErrorCode("render_failed");
      setPhase("error");
    }
  }

  return (
    <div
      className="hs-tool-surface"
      data-capability="headshot-generator"
      data-operation="check-render-headshots"
      data-state={frameState(phase)}
      data-error={errorCode ?? undefined}
    >
    <ToolFrame
      label={ui.toolLabel}
      state={frameState(phase)}
      error={errorCode ?? undefined}
      input={
        <>
          <Dropzone
            over={dragOver}
            choose={ui.uploadChoose}
            file={
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={(event) => void addFiles(event.target.files)}
                data-primary-upload
                data-tool-input="source"
              />
            }
          >
            <div
              className="hs-drop-inner"
              onDragOver={(event) => {
                event.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragOver(false);
                void addFiles(event.dataTransfer.files);
              }}
            >
              <svg viewBox="0 0 48 48" width="44" height="44" aria-hidden="true">
                <rect x="4" y="8" width="40" height="32" rx="8" fill="none" stroke="var(--secondary)" strokeWidth="2" />
                <circle cx="24" cy="20" r="6" fill="none" stroke="var(--secondary)" strokeWidth="2" />
                <path d="M12 36c2-6 7-9 12-9s10 3 12 9" fill="none" stroke="var(--secondary)" strokeWidth="2" strokeLinecap="round" />
              </svg>
              <p className="hs-drop-inner-title">{ui.uploadEmpty}</p>
              <p className="hs-drop-inner-hint">{ui.uploadHint}</p>
            </div>
          </Dropzone>
          {photos.length > 0 ? (
            <ul className="hs-file-list" aria-label={ui.uploadLabel}>
              {photos.map((photo, index) => (
                <li key={`${photo.name}-${index}`} className="hs-file-item">
                  <span>{photo.name}</span>
                  {photo.grade.ok ? null : (
                    <em className="hs-chip" data-grade="retake">
                      {ui[REASON_KEY[photo.grade.reason ?? "blurry"]]}
                    </em>
                  )}
                  <button
                    type="button"
                    className="hs-file-remove"
                    onClick={() => removePhoto(index)}
                    aria-label={formatMessage(ui.removePhoto, { name: photo.name })}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {errorCode !== null && errorCode !== "render_failed" ? (
            <div className="hs-error" role="alert">
              <p>
                {errorCode === "too_large" && errorName
                  ? formatMessage(ui.errorTooLarge, { name: errorName, limit: `${Math.round(MAX_FILE_BYTES / (1024 * 1024))} MB` })
                  : ui[ERROR_KEY[errorCode as Exclude<InputErrorCode, "render_failed">]]}
              </p>
            </div>
          ) : null}
        </>
      }
      result={
        candidates.length > 0 ? (
          <div className="hs-results" data-shipsite-result="">
            <div className="hs-results-head">
              <h2 className="hs-results-title">{ui.candidatesTitle}</h2>
              <p className="hs-summary" role="status">
                {failCount > 0
                  ? formatMessage(ui.summaryMixed, { pass: String(passCount), total: String(photos.length), failed: String(failCount) })
                  : formatMessage(ui.summaryPass, { pass: String(passCount), total: String(photos.length) })}
              </p>
            </div>
            <div className="hs-sheet">
              {candidates.map((candidate, i) => (
                <button
                  type="button"
                  key={candidate.index}
                  className="hs-frame"
                  aria-pressed={selected.has(candidate.index)}
                  onClick={() => toggle(candidate.index)}
                  aria-label={formatMessage(ui.selectCandidate, { n: String(i + 1) })}
                  style={{ animationDelay: `${i * 60}ms` } as CSSProperties}
                >
                  <img src={candidate.url} alt={formatMessage(ui.candidateAlt, { n: String(i + 1) })} />
                  <span className="hs-frame-check" aria-hidden="true">
                    ✓
                  </span>
                </button>
              ))}
            </div>
            <div className="hs-results-actions">
              <button type="button" className="ss-primary" onClick={() => void downloadSelected()}>
                {ui.downloadSelected}
              </button>
              <span className="hs-selected-count">{formatMessage(ui.selectedCount, { n: String(selected.size) })}</span>
              {downloadNote ? (
                <p className="hs-hint" role="status">
                  {downloadNote}
                </p>
              ) : null}
            </div>
          </div>
        ) : null
      }
    >
      <Fields columns={2}>
        <Field label={ui.attireLabel} htmlFor="hs-attire">
          <select id="hs-attire" data-tool-input="attire" value={attire} onChange={(event) => setAttire(event.target.value as AttireId)}>
            {ATTIRE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {ui[option.key]}
              </option>
            ))}
          </select>
        </Field>
        <Field label={ui.backgroundLabel} htmlFor="hs-background">
          <select id="hs-background" data-tool-input="background" value={background} onChange={(event) => setBackground(event.target.value as BackgroundId)}>
            {BACKGROUND_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {ui[option.key]}
              </option>
            ))}
          </select>
        </Field>
      </Fields>
      <div className="hs-run">
        <PrimaryAction
          aria-disabled={!ready || phase === "working"}
          aria-busy={phase === "working"}
          hint={ready || phase === "working" ? undefined : ui.generateWaiting}
          onClick={() => void run()}
        >
          {phase === "working" ? ui.generateWorking : ui.generateReady}
        </PrimaryAction>
        {phase === "working" ? (
          <div className="hs-progress">
            <div
              className="hs-progress-track"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress}
              aria-label={ui.progressLabel}
            >
              <i style={{ width: `${progress}%` }} />
            </div>
            <span className="hs-progress-stage">{stage}</span>
          </div>
        ) : null}
        {errorCode === "render_failed" && phase === "error" ? (
          <div className="hs-error" role="alert">
            <p>{ui.errorRender}</p>
            <button type="button" className="hs-quiet" onClick={() => void run()}>
              {ui.errorRetry}
            </button>
          </div>
        ) : null}
      </div>
      <p className="hs-hint">{ui.runHint}</p>
      {photos.length > 0 ? (
        <p className="hs-reset-row">
          <button type="button" className="hs-quiet" onClick={reset}>
            {ui.resetLabel}
          </button>
        </p>
      ) : null}
    </ToolFrame>
    </div>
  );
}
