"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { createSubmissionLock } from "@/lib/loading/submission-lock";
import { Input, Label, Textarea } from "@/components/ui/input";

export function ContactForm() {
  const submissionLock = useRef(createSubmissionLock());
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSent(false);
    if (!submissionLock.current.acquire()) return;
    setLoading(true);
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, subject, message }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Failed to send message.");
        return;
      }
      setSent(true);
      setName("");
      setEmail("");
      setSubject("");
      setMessage("");
    } catch {
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      setLoading(false);
      submissionLock.current.release();
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <h2 className="font-display text-2xl font-bold uppercase">
        Send a Message
      </h2>

      {error && (
        <div role="alert" className="rounded border border-arena-borderStrong bg-arena-elevated px-3 py-2 text-xs text-arena-text">
          {error}
        </div>
      )}
      {sent && (
        <div role="status" className="rounded border border-brand/40 bg-brand/10 px-3 py-2 text-xs text-brand">
          Message received! Our staff will review and respond shortly.
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="c-name">Your Name</Label>
          <Input
            id="c-name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ali Raza"
          />
        </div>
        <div>
          <Label htmlFor="c-email">Email</Label>
          <Input
            id="c-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="player@example.com"
          />
        </div>
      </div>

      <div>
        <Label htmlFor="c-subject">Subject</Label>
        <Input
          id="c-subject"
          required
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="Deposit verification / Match dispute"
        />
      </div>

      <div>
        <Label htmlFor="c-message">Message</Label>
        <Textarea
          id="c-message"
          rows={5}
          required
          minLength={10}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Include your username, tournament name, or transaction reference if applicable..."
        />
      </div>

      <Button type="submit" variant="primary" size="lg" disabled={loading} loading={loading}>
        {loading ? "Sending..." : "Submit Inquiry"}
      </Button>
    </form>
  );
}
