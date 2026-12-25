"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { Field } from "@/components/Layout";
import { uiStringsFor } from "@/lib/ui-strings";

type UiStrings = ReturnType<typeof uiStringsFor>;
type FormState = "idle" | "sending" | "stored" | "error";

function fill(pattern: string, values: Record<string, string>): string {
  return pattern.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match);
}

/** The contact form: a real message field and a reply address, posted to the site's Worker,
 *  with the outcome written into the status line and the draft kept on failure. */
export function ContactForm({ ui }: { ui: UiStrings }) {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [state, setState] = useState<FormState>("idle");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state === "sending") return;
    setState("sending");
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, message }),
      });
      if (!response.ok) throw new Error(`contact POST answered ${response.status}`);
      setState("stored");
    } catch {
      setState("error");
    }
  }

  const statusText =
    state === "stored"
      ? fill(ui.contactStored, { email })
      : state === "error"
        ? ui.contactError
        : "";

  return (
    <form className="hs-contact-panel" data-shipsite-contact onSubmit={onSubmit}>
      <Field label={ui.contactEmailLabel} htmlFor="contact-email">
        <input
          id="contact-email"
          name="email"
          type="email"
          required
          autoComplete="email"
          placeholder={ui.contactEmailPlaceholder}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </Field>
      <Field label={ui.contactMessageLabel} htmlFor="contact-message">
        <textarea
          id="contact-message"
          name="message"
          required
          rows={6}
          placeholder={ui.contactMessagePlaceholder}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
        />
      </Field>
      <button className="hs-cta hs-primary" type="submit" aria-busy={state === "sending" || undefined}>
        {state === "sending" ? ui.contactSending : ui.contactSend}
      </button>
      <p
        className="hs-contact-status"
        data-shipsite-status
        role="status"
        aria-live="polite"
        {...(state === "stored" ? { "data-ok": "" } : {})}
        {...(state === "error" ? { "data-error": "" } : {})}
      >
        {statusText}
      </p>
    </form>
  );
}
