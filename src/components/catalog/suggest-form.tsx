"use client";

import Link from "next/link";
import { useId, useRef, useState, type FormEvent } from "react";
import type { ValueInput } from "@/domain/catalog/contributions";
import { Button, buttonClass } from "@/components/ui/button";
import { cn } from "@/lib/cn";

/** One choice in "What needs fixing?". */
export interface SuggestFieldChoice {
  /** "spec:<key>", "product:<field>" or "report:<topic>". */
  readonly id: string;
  readonly group: "missing" | "spec" | "product" | "report";
  readonly label: string;
  readonly unit?: string;
  readonly hint?: string;
  /** What the site shows now, formatted; null when unknown. */
  readonly current: string | null;
  readonly input:
    ValueInput | { readonly kind: "url" } | { readonly kind: "date" } | { readonly kind: "report" };
}

interface Problem {
  readonly title?: string;
  readonly issues?: readonly { path: string; message: string }[];
}

const GROUP_LABELS: Record<SuggestFieldChoice["group"], string> = {
  missing: "Missing specifications",
  spec: "Specifications",
  product: "Product details",
  report: "Other problems",
};

const fieldClass =
  "w-full rounded-lg border border-border-strong bg-bg px-3 py-2 text-sm text-fg pointer-coarse:min-h-11";

type Sent = { reference: string; duplicate: boolean };

/** Turns the form's text into the typed value the API expects (or an error message). */
function toValue(
  input: SuggestFieldChoice["input"],
  raw: string,
  list: readonly string[],
): { value?: unknown; text?: string; error?: string } {
  switch (input.kind) {
    case "enum": {
      if (!raw) return { error: "Choose a value" };
      const option = input.options.find((candidate) => String(candidate) === raw);
      return option === undefined ? { error: "Choose a value" } : { value: option };
    }
    case "enum-list":
      return list.length ? { value: [...list] } : { error: "Choose at least one" };
    case "boolean":
      return raw === "yes"
        ? { value: true }
        : raw === "no"
          ? { value: false }
          : { error: "Choose yes or no" };
    case "number": {
      const number = Number(raw.replace(",", "."));
      if (!raw.trim() || !Number.isFinite(number)) return { error: "Enter a number" };
      if (input.integer && !Number.isInteger(number)) return { error: "Enter a whole number" };
      return { value: number };
    }
    case "text-list": {
      const items = raw
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
      return items.length ? { value: items } : { error: "Enter at least one value" };
    }
    case "structured":
      return raw.trim().length >= 2
        ? { text: raw.trim() }
        : { error: "Write the value as shown on the source" };
    case "report":
      return raw.trim().length >= 10
        ? { text: raw.trim() }
        : { error: "Describe the problem in a sentence or two" };
    default:
      return raw.trim() ? { value: raw.trim() } : { error: "Enter the correct value" };
  }
}

export function SuggestForm({
  productSlug,
  productName,
  choices,
  initialChoice,
}: {
  productSlug: string;
  productName: string;
  choices: readonly SuggestFieldChoice[];
  initialChoice?: string;
}) {
  const id = useId();
  const [choiceId, setChoiceId] = useState(
    initialChoice && choices.some((choice) => choice.id === initialChoice) ? initialChoice : "",
  );
  const [raw, setRaw] = useState("");
  const [list, setList] = useState<string[]>([]);
  const [sourceUrl, setSourceUrl] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<Sent | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const honeypotRef = useRef<HTMLInputElement>(null);

  const choice = choices.find((candidate) => candidate.id === choiceId);
  const [kind, field] = choiceId ? (choiceId.split(/:(.*)/s) as [string, string]) : ["", ""];
  const isReport = kind === "report";

  function choose(next: string) {
    setChoiceId(next);
    setRaw("");
    setList([]);
    setErrors({});
    setFormError(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!choice) {
      setErrors({ field: "Choose what needs fixing" });
      return;
    }
    const parsed = toValue(choice.input, raw, list);
    const nextErrors: Record<string, string> = {};
    if (parsed.error) nextErrors.value = parsed.error;
    if (!isReport && !sourceUrl.trim())
      nextErrors.sourceUrl = "Add a link to where this value is published";
    setErrors(nextErrors);
    setFormError(null);
    if (Object.keys(nextErrors).length > 0) return;

    const body: Record<string, unknown> = { kind, field };
    if (parsed.value !== undefined) body.value = parsed.value;
    if (parsed.text !== undefined) body.text = parsed.text;
    if (sourceUrl.trim()) body.sourceUrl = sourceUrl.trim();
    if (note.trim() && !isReport) body.note = note.trim();
    if (honeypotRef.current?.value) body.website = honeypotRef.current.value;

    setSending(true);
    try {
      const response = await fetch(`/api/v1/products/${productSlug}/contributions`, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await response.json().catch(() => ({}))) as Problem & Partial<Sent>;
      if (!response.ok) {
        const fieldErrors: Record<string, string> = {};
        for (const issue of data.issues ?? []) {
          const key = issue.path.split(".")[0] || "form";
          if (key === "text" || key === "value") fieldErrors.value ??= issue.message;
          else if (key === "sourceUrl") fieldErrors.sourceUrl ??= issue.message;
          else if (key === "note") fieldErrors.note ??= issue.message;
        }
        setErrors(fieldErrors);
        setFormError(
          response.status === 429
            ? "You have sent several suggestions in a short time. Please wait a little and try again."
            : Object.keys(fieldErrors).length > 0
              ? "Please correct the highlighted field and send again."
              : (data.title ?? "The suggestion could not be sent. Please try again."),
        );
        return;
      }
      setSent({ reference: data.reference ?? "", duplicate: Boolean(data.duplicate) });
      requestAnimationFrame(() => resultRef.current?.focus());
    } catch {
      setFormError("The suggestion could not be sent. Check your connection and try again.");
    } finally {
      setSending(false);
    }
  }

  if (sent) {
    return (
      <div
        ref={resultRef}
        tabIndex={-1}
        role="status"
        className="rounded-xl border border-ok/40 bg-ok-soft p-5 outline-none"
      >
        <h2 className="text-lg font-semibold text-fg">
          {sent.duplicate ? "This suggestion is already waiting" : "Thank you — suggestion sent"}
        </h2>
        <p className="mt-2 text-sm text-fg-muted">
          Reference <span className="font-mono font-medium text-fg">{sent.reference}</span>. A
          person will open your source and compare it with the value. Nothing on the site changes
          until then; if the source confirms it, the new value appears with your source link.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href={`/products/${productSlug}`} className={buttonClass("primary")}>
            Back to {productName}
          </Link>
          <Button
            onClick={() => {
              setSent(null);
              choose("");
              setSourceUrl("");
              setNote("");
            }}
          >
            Suggest something else
          </Button>
        </div>
      </div>
    );
  }

  const describe = (...ids: (string | false | undefined)[]) =>
    ids.filter(Boolean).join(" ") || undefined;
  const valueId = `${id}-value`;
  const valueError = errors.value ? `${id}-value-error` : undefined;
  const input = choice?.input;

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      {formError ? (
        <p
          role="alert"
          className="rounded-lg border border-bad/40 bg-bad-soft px-3 py-2 text-sm text-fg"
        >
          {formError}
        </p>
      ) : null}

      <div>
        <label htmlFor={`${id}-field`} className="block text-sm font-medium text-fg">
          What needs fixing?
        </label>
        <select
          id={`${id}-field`}
          value={choiceId}
          onChange={(event) => choose(event.target.value)}
          aria-invalid={Boolean(errors.field)}
          aria-describedby={errors.field ? `${id}-field-error` : undefined}
          className={cn(fieldClass, "mt-1.5")}
        >
          <option value="">Choose…</option>
          {(Object.keys(GROUP_LABELS) as SuggestFieldChoice["group"][]).map((group) => {
            const items = choices.filter((candidate) => candidate.group === group);
            if (items.length === 0) return null;
            return (
              <optgroup key={group} label={GROUP_LABELS[group]}>
                {items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                    {item.group !== "report"
                      ? item.current
                        ? ` (now: ${item.current})`
                        : " (unknown)"
                      : ""}
                  </option>
                ))}
              </optgroup>
            );
          })}
        </select>
        {errors.field ? (
          <p id={`${id}-field-error`} className="mt-1 text-sm text-bad">
            {errors.field}
          </p>
        ) : null}
      </div>

      {choice && input ? (
        <div className="space-y-6">
          {choice.group !== "report" ? (
            <p className="text-sm text-fg-muted">
              Shown now: <span className="font-mono text-fg">{choice.current ?? "unknown"}</span>
            </p>
          ) : null}

          {input.kind === "enum-list" || input.kind === "boolean" ? (
            <fieldset aria-describedby={describe(valueError)}>
              <legend className="text-sm font-medium text-fg">
                {isReport ? "What is wrong?" : "Correct value"}
              </legend>
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
                {(input.kind === "boolean" ? ["yes", "no"] : input.options).map((option) => (
                  <label
                    key={option}
                    className="flex items-center gap-2 text-sm pointer-coarse:min-h-10"
                  >
                    <input
                      type={input.kind === "boolean" ? "radio" : "checkbox"}
                      name={`${id}-value`}
                      value={option}
                      checked={input.kind === "boolean" ? raw === option : list.includes(option)}
                      onChange={(event) => {
                        if (input.kind === "boolean") setRaw(option);
                        else
                          setList((current) =>
                            event.target.checked
                              ? [...current, option]
                              : current.filter((item) => item !== option),
                          );
                      }}
                      className="size-4 accent-[var(--accent)] pointer-coarse:size-5"
                    />
                    {input.kind === "boolean" ? (option === "yes" ? "Yes" : "No") : option}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : (
            <div>
              <label htmlFor={valueId} className="block text-sm font-medium text-fg">
                {isReport ? "What is wrong?" : "Correct value"}
                {choice.unit ? (
                  <span className="font-normal text-fg-muted"> ({choice.unit})</span>
                ) : null}
              </label>
              {choice.hint ? (
                <p id={`${id}-value-hint`} className="mt-0.5 text-xs text-fg-muted">
                  {choice.hint}
                </p>
              ) : null}
              {input.kind === "enum" ? (
                <select
                  id={valueId}
                  value={raw}
                  onChange={(event) => setRaw(event.target.value)}
                  aria-invalid={Boolean(errors.value)}
                  aria-describedby={describe(choice.hint && `${id}-value-hint`, valueError)}
                  className={cn(fieldClass, "mt-1.5")}
                >
                  <option value="">Choose…</option>
                  {input.options.map((option) => (
                    <option key={String(option)} value={String(option)}>
                      {String(option)}
                    </option>
                  ))}
                </select>
              ) : input.kind === "structured" ||
                input.kind === "text-list" ||
                input.kind === "report" ? (
                <textarea
                  id={valueId}
                  value={raw}
                  onChange={(event) => setRaw(event.target.value)}
                  rows={4}
                  maxLength={input.kind === "report" ? 1000 : 500}
                  aria-invalid={Boolean(errors.value)}
                  aria-describedby={describe(choice.hint && `${id}-value-hint`, valueError)}
                  className={cn(fieldClass, "mt-1.5")}
                />
              ) : (
                <input
                  id={valueId}
                  type={input.kind === "url" ? "url" : input.kind === "date" ? "date" : "text"}
                  inputMode={
                    input.kind === "number" ? "decimal" : input.kind === "url" ? "url" : undefined
                  }
                  value={raw}
                  onChange={(event) => setRaw(event.target.value)}
                  maxLength={input.kind === "text" ? input.maxLength : 500}
                  autoComplete="off"
                  aria-invalid={Boolean(errors.value)}
                  aria-describedby={describe(choice.hint && `${id}-value-hint`, valueError)}
                  className={cn(
                    fieldClass,
                    "mt-1.5",
                    input.kind === "number" && "max-w-48 font-mono",
                  )}
                />
              )}
            </div>
          )}
          {errors.value ? (
            <p id={valueError} className="-mt-4 text-sm text-bad">
              {errors.value}
            </p>
          ) : null}

          <div>
            <label htmlFor={`${id}-source`} className="block text-sm font-medium text-fg">
              Source link
              {isReport ? <span className="font-normal text-fg-muted"> (optional)</span> : null}
            </label>
            <p id={`${id}-source-hint`} className="mt-0.5 text-xs text-fg-muted">
              {isReport
                ? "A page that shows the problem, e.g. the shop page or the official page."
                : "The manufacturer's product page, specification sheet or manual is best. Values from the manufacturer's own site are marked verified; other sources stay unverified."}
            </p>
            <input
              id={`${id}-source`}
              type="url"
              inputMode="url"
              placeholder="https://"
              value={sourceUrl}
              onChange={(event) => setSourceUrl(event.target.value)}
              maxLength={500}
              autoComplete="off"
              aria-invalid={Boolean(errors.sourceUrl)}
              aria-describedby={describe(
                `${id}-source-hint`,
                errors.sourceUrl && `${id}-source-error`,
              )}
              className={cn(fieldClass, "mt-1.5")}
            />
            {errors.sourceUrl ? (
              <p id={`${id}-source-error`} className="mt-1 text-sm text-bad">
                {errors.sourceUrl}
              </p>
            ) : null}
          </div>

          {!isReport ? (
            <div>
              <label htmlFor={`${id}-note`} className="block text-sm font-medium text-fg">
                Note for the reviewer <span className="font-normal text-fg-muted">(optional)</span>
              </label>
              <textarea
                id={`${id}-note`}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                rows={2}
                maxLength={500}
                aria-describedby={errors.note ? `${id}-note-error` : undefined}
                placeholder="e.g. see the table under “Storage” on the specification page"
                className={cn(fieldClass, "mt-1.5")}
              />
              {errors.note ? (
                <p id={`${id}-note-error`} className="mt-1 text-sm text-bad">
                  {errors.note}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Left empty by people; automated form fillers tend to fill it. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>
          Website
          <input ref={honeypotRef} type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <div className="space-y-3 border-t border-border pt-5">
        <p className="text-xs text-fg-muted">
          No account needed, and we store no name, email or IP address with your suggestion. By
          sending it, you agree that it is published as part of the{" "}
          <Link href="/open-data" className="underline hover:text-fg">
            open data
          </Link>{" "}
          under CC BY-SA 4.0.
        </p>
        <Button type="submit" variant="primary" disabled={sending}>
          {sending ? "Sending…" : "Send suggestion"}
        </Button>
      </div>
    </form>
  );
}
