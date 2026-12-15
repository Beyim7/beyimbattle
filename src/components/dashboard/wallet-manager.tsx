"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { depositRequestSchema, withdrawalRequestSchema } from "@/lib/validations";
import { formatDatePkt, formatPkr } from "@/lib/utils";
import { Badge, statusToTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { createSubmissionLock } from "@/lib/loading/submission-lock";
import { Input, Label, Select } from "@/components/ui/input";
import type { Tables } from "@/types/database";

interface PaymentConfig {
  easypaisa_title: string | null;
  easypaisa_account: string | null;
  jazzcash_title: string | null;
  jazzcash_account: string | null;
  min_deposit: number;
  max_deposit: number;
  min_withdrawal: number;
  max_withdrawal: number;
  deposits_enabled: boolean;
  withdrawals_enabled: boolean;
}

export function WalletManager({
  balance,
  reservedBalance,
  paymentConfig,
  deposits,
  withdrawals,
  transactions,
}: {
  balance: number;
  reservedBalance: number;
  paymentConfig: PaymentConfig;
  deposits: Tables<"deposit_requests">[];
  withdrawals: Tables<"withdrawal_requests">[];
  transactions: Tables<"wallet_transactions">[];
}) {
  const supabase = createClient();
  const submissionLock = useRef(createSubmissionLock());
  const router = useRouter();

  const available = Math.max(0, balance - reservedBalance);

  // Deposit state
  const [depAmount, setDepAmount] = useState("");
  const [depMethod, setDepMethod] = useState<"easypaisa" | "jazzcash">("easypaisa");
  const [senderRef, setSenderRef] = useState("");
  const [txRef, setTxRef] = useState("");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);

  // Withdrawal state
  const [wdAmount, setWdAmount] = useState("");
  const [wdMethod, setWdMethod] = useState<"easypaisa" | "jazzcash">("easypaisa");
  const [wdRecipient, setWdRecipient] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [receiptStatus, setReceiptStatus] = useState<"idle" | "uploading" | "submitting" | "failed" | "complete">("idle");

  async function handleDepositSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");

    const parsed = depositRequestSchema.safeParse({
      amount: depAmount,
      payment_method: depMethod,
      sender_reference: senderRef,
      transaction_reference: txRef,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid deposit form.");
      return;
    }
    if (!receiptFile) {
      setError("Upload your payment receipt screenshot or PDF.");
      return;
    }

    if (!submissionLock.current.acquire()) return;
    setLoading(true);
    setReceiptStatus("uploading");
    try {
      const fd = new FormData();
      fd.append("kind", "receipt");
      fd.append("file", receiptFile);
      const up = await fetch("/api/upload", { method: "POST", body: fd });
      const upJson = await up.json();
      if (!up.ok) {
        setReceiptStatus("failed");
        setError(upJson.error || "Receipt upload failed.");
        return;
      }

      setReceiptStatus("submitting");
      const { error: rpcErr } = await supabase.rpc("wallet_create_deposit", {
        p_amount: parsed.data.amount,
        p_method: parsed.data.payment_method,
        p_sender_reference: parsed.data.sender_reference,
        p_transaction_reference: parsed.data.transaction_reference,
        p_receipt_path: upJson.path,
      });

      if (rpcErr) {
        setReceiptStatus("failed");
        setError(rpcErr.message);
        return;
      }

      setReceiptStatus("complete");
      setDepAmount("");
      setSenderRef("");
      setTxRef("");
      setReceiptFile(null);
      setMessage("Deposit submitted! Funds will be credited after admin receipt verification.");
      router.refresh();
    } catch {
      setReceiptStatus("failed");
      setError("Receipt or deposit request failed. Check your connection and retry.");
    } finally {
      setLoading(false);
      submissionLock.current.release();
      setReceiptStatus((status) => status === "uploading" ? "failed" : status);
    }
  }

  async function handleWithdrawalSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");

    const parsed = withdrawalRequestSchema.safeParse({
      amount: wdAmount,
      payment_method: wdMethod,
      recipient_details: wdRecipient,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid withdrawal form.");
      return;
    }

    if (!submissionLock.current.acquire()) return;
    setLoading(true);
    try {
      const { error: rpcErr } = await supabase.rpc("wallet_create_withdrawal", {
        p_amount: parsed.data.amount,
        p_method: parsed.data.payment_method,
        p_recipient_details: parsed.data.recipient_details,
      });
      if (rpcErr) {
        setError(rpcErr.message);
        return;
      }

      setWdAmount("");
      setWdRecipient("");
      setMessage("Withdrawal submitted! Requested PKR is reserved while admins process payout.");
      router.refresh();
    } catch {
      setError("Wallet request failed. Check your connection and retry.");
    } finally {
      setLoading(false);
      submissionLock.current.release();
    }
  }

  return (
    <div className="space-y-6">
      {/* Wallet Balances */}
      <div className="wallet-balance-strip grid gap-4 sm:grid-cols-3">
        <div className="arena-panel rounded p-5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-arena-muted">
            Available Balance
          </p>
          <p className="mt-1 font-display text-3xl font-black text-brand">
            {formatPkr(available)}
          </p>
        </div>
        <div className="arena-panel rounded p-5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-arena-muted">
            Total Balance
          </p>
          <p className="mt-1 font-display text-3xl font-black text-arena-text">
            {formatPkr(balance)}
          </p>
        </div>
        <div className="arena-panel rounded p-5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-arena-muted">
            Reserved (Withdrawals)
          </p>
          <p className="mt-1 font-display text-3xl font-black text-arena-muted">
            {formatPkr(reservedBalance)}
          </p>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded border border-arena-borderStrong bg-arena-elevated px-4 py-3 text-xs text-arena-text">
          {error}
        </div>
      )}
      {message && (
        <div role="status" className="rounded border border-brand/40 bg-brand/10 px-4 py-3 text-xs text-brand">
          {message}
        </div>
      )}

      {/* Deposit & Withdrawal Forms */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Deposit */}
        <section className="arena-panel rounded p-5">
          <h2 className="font-display text-2xl font-bold uppercase">
            Deposit PKR
          </h2>
          <p className="mt-1 text-xs text-arena-muted">
            Send payment to an official receiving account below, then upload your receipt for verification.
          </p>

          {!paymentConfig.deposits_enabled ? (
            <p className="mt-4 rounded border border-arena-borderStrong bg-arena-elevated p-3 text-xs text-arena-muted">
              Manual deposits are currently disabled or receiving accounts have not been configured by administrators yet.
            </p>
          ) : (
            <form onSubmit={handleDepositSubmit} className="mt-4 space-y-4">
              <div className="rounded border border-brand/30 bg-brand/5 p-3 text-xs space-y-1">
                {depMethod === "easypaisa" ? (
                  paymentConfig.easypaisa_account ? (
                    <>
                      <p className="font-bold text-brand">Easypaisa Receiving Account</p>
                      <p>Title: <strong>{paymentConfig.easypaisa_title}</strong></p>
                      <p className="font-mono">Number: <strong>{paymentConfig.easypaisa_account}</strong></p>
                    </>
                  ) : (
                    <p className="text-arena-muted">Easypaisa account not configured. Try JazzCash.</p>
                  )
                ) : paymentConfig.jazzcash_account ? (
                  <>
                    <p className="font-bold text-brand">JazzCash Receiving Account</p>
                    <p>Title: <strong>{paymentConfig.jazzcash_title}</strong></p>
                    <p className="font-mono">Number: <strong>{paymentConfig.jazzcash_account}</strong></p>
                  </>
                ) : (
                  <p className="text-arena-muted">JazzCash account not configured. Try Easypaisa.</p>
                )}
                <p className="pt-1 text-arena-muted">
                  Limits: {formatPkr(paymentConfig.min_deposit)} – {formatPkr(paymentConfig.max_deposit)}
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="dep-method">Payment Method</Label>
                  <Select
                    id="dep-method"
                    value={depMethod}
                    onChange={(e) => setDepMethod(e.target.value as "easypaisa" | "jazzcash")}
                  >
                    <option value="easypaisa">Easypaisa</option>
                    <option value="jazzcash">JazzCash</option>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="dep-amount">Amount (PKR)</Label>
                  <Input
                    id="dep-amount"
                    type="number"
                    min={paymentConfig.min_deposit}
                    max={paymentConfig.max_deposit}
                    step={1}
                    required
                    value={depAmount}
                    onChange={(e) => setDepAmount(e.target.value)}
                    placeholder="500"
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="dep-sender">Your Sender Account Title / Phone</Label>
                <Input
                  id="dep-sender"
                  required
                  value={senderRef}
                  onChange={(e) => setSenderRef(e.target.value)}
                  placeholder="0300-1234567 (Hamza)"
                />
              </div>

              <div>
                <Label htmlFor="dep-tx">Transaction ID / Reference</Label>
                <Input
                  id="dep-tx"
                  required
                  value={txRef}
                  onChange={(e) => setTxRef(e.target.value)}
                  placeholder="TID-987654321"
                />
              </div>

              {receiptStatus !== "idle" && (
                <p role={receiptStatus === "failed" ? "alert" : "status"} className="text-xs text-arena-muted">
                  {receiptStatus === "uploading" ? "Uploading receipt…" : receiptStatus === "submitting" ? "Receipt uploaded. Submitting deposit request…" : receiptStatus === "failed" ? "Receipt upload or request failed. Your selected file is retained; retry when ready." : "Receipt uploaded and deposit request submitted."}
                </p>
              )}
              <div>
                <Label htmlFor="dep-receipt">Payment Receipt (PNG/JPG/WEBP/PDF, max 5MB)</Label>
                <Input
                  id="dep-receipt"
                  type="file"
                  required
                  accept="image/png,image/jpeg,image/webp,application/pdf"
                  onChange={(e) => { setReceiptFile(e.target.files?.[0] ?? null); setReceiptStatus("idle"); }}
                />
              </div>

              <Button type="submit" variant="primary" className="w-full" disabled={loading} loading={loading}>
                {loading ? "Uploading receipt..." : "Submit Deposit Request"}
              </Button>
            </form>
          )}
        </section>

        {/* Withdrawal */}
        <section className="arena-panel rounded p-5">
          <h2 className="font-display text-2xl font-bold uppercase">
            Withdraw PKR
          </h2>
          <p className="mt-1 text-xs text-arena-muted">
            Requested PKR is reserved immediately and paid manually after admin approval.
          </p>

          {!paymentConfig.withdrawals_enabled ? (
            <p className="mt-4 rounded border border-arena-borderStrong bg-arena-elevated p-3 text-xs text-arena-muted">
              Withdrawals are currently paused by administrators.
            </p>
          ) : (
            <form onSubmit={handleWithdrawalSubmit} className="mt-4 space-y-4">
              <p className="text-xs text-arena-muted">
                Limits: {formatPkr(paymentConfig.min_withdrawal)} – {formatPkr(paymentConfig.max_withdrawal)}
              </p>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="wd-method">Payout Method</Label>
                  <Select
                    id="wd-method"
                    value={wdMethod}
                    onChange={(e) => setWdMethod(e.target.value as "easypaisa" | "jazzcash")}
                  >
                    <option value="easypaisa">Easypaisa</option>
                    <option value="jazzcash">JazzCash</option>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="wd-amount">Amount (PKR)</Label>
                  <Input
                    id="wd-amount"
                    type="number"
                    min={paymentConfig.min_withdrawal}
                    max={Math.min(available, paymentConfig.max_withdrawal)}
                    step={1}
                    required
                    value={wdAmount}
                    onChange={(e) => setWdAmount(e.target.value)}
                    placeholder="500"
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="wd-recipient">Receiving Account Title &amp; Number</Label>
                <Input
                  id="wd-recipient"
                  required
                  value={wdRecipient}
                  onChange={(e) => setWdRecipient(e.target.value)}
                  placeholder="Hamza Khan - 03001234567"
                />
              </div>

              <Button
                type="submit"
                variant="secondary"
                className="w-full"
                disabled={loading || available < paymentConfig.min_withdrawal} loading={loading}
              >
                {loading ? "Processing..." : "Request Withdrawal"}
              </Button>
            </form>
          )}
        </section>
      </div>

      {/* Deposit & Withdrawal Requests */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="arena-panel rounded p-5">
          <h3 className="font-display text-xl font-bold uppercase">
            Deposit Requests
          </h3>
          {deposits.length === 0 ? (
            <p className="mt-3 text-xs text-arena-muted">No deposit requests yet.</p>
          ) : (
            <div className="mt-3 space-y-2">
              {deposits.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-2 rounded border border-arena-border bg-arena-bg px-3 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-bold text-arena-text">
                      {formatPkr(d.amount)} · {d.payment_method.toUpperCase()}
                    </p>
                    <p className="font-mono text-arena-muted">
                      Ref: {d.transaction_reference} · {formatDatePkt(d.created_at)}
                    </p>
                    {d.admin_note && (
                      <p className="text-arena-muted">Note: {d.admin_note}</p>
                    )}
                  </div>
                  <Badge tone={statusToTone(d.status)}>{d.status}</Badge>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="arena-panel rounded p-5">
          <h3 className="font-display text-xl font-bold uppercase">
            Withdrawal Requests
          </h3>
          {withdrawals.length === 0 ? (
            <p className="mt-3 text-xs text-arena-muted">No withdrawal requests yet.</p>
          ) : (
            <div className="mt-3 space-y-2">
              {withdrawals.map((w) => (
                <div
                  key={w.id}
                  className="flex items-center justify-between gap-2 rounded border border-arena-border bg-arena-bg px-3 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-bold text-arena-text">
                      {formatPkr(w.amount)} · {w.payment_method.toUpperCase()}
                    </p>
                    <p className="text-arena-muted">{w.recipient_account_details}</p>
                    {w.payout_reference && (
                      <p className="font-mono text-brand">
                        Payout Ref: {w.payout_reference}
                      </p>
                    )}
                    {w.admin_note && (
                      <p className="text-arena-muted">Note: {w.admin_note}</p>
                    )}
                  </div>
                  <Badge tone={statusToTone(w.status)}>{w.status}</Badge>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Compact transaction cards for narrow screens */}
      <section className="wallet-ledger-mobile" aria-label="Transaction history">
        <h3 className="font-display text-lg font-semibold tracking-tight">Transaction history</h3>
        {transactions.length === 0 ? (
          <p className="rounded border border-arena-border bg-arena-surface p-4 text-sm text-arena-muted">No ledger entries recorded yet.</p>
        ) : (
          transactions.map((tx) => (
            <article key={`mobile-${tx.id}`} className="rounded border border-arena-border bg-arena-surface p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-arena-text">{tx.transaction_type.replace("_", " ")}</p>
                  <p className="mt-1 break-words text-sm text-arena-muted">{tx.description}</p>
                  <p className="mt-2 text-xs text-arena-muted">{formatDatePkt(tx.created_at)}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-mono font-semibold text-brand">{formatPkr(tx.amount)}</p>
                  <Badge tone={statusToTone(tx.status)}>{tx.status}</Badge>
                </div>
              </div>
              <p className="mt-3 border-t border-arena-border pt-2 text-xs text-arena-muted">
                Balance after · <span className="font-mono text-arena-text">{formatPkr(tx.balance_after)}</span>
              </p>
            </article>
          ))
        )}
      </section>

      {/* Immutable Ledger */}
      <section className="wallet-ledger-desktop arena-panel overflow-x-auto rounded p-5">
        <h3 className="mb-3 font-display text-xl font-bold uppercase">
          Transaction Ledger
        </h3>
        {transactions.length === 0 ? (
          <p className="text-xs text-arena-muted">No ledger entries recorded yet.</p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-arena-border uppercase tracking-wider text-arena-muted">
              <tr>
                <th scope="col" className="px-3 py-2.5">Date</th>
                <th scope="col" className="px-3 py-2.5">Type</th>
                <th scope="col" className="px-3 py-2.5">Description</th>
                <th scope="col" className="px-3 py-2.5 text-right">Amount</th>
                <th scope="col" className="px-3 py-2.5 text-right">Balance After</th>
                <th scope="col" className="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-arena-border">
              {transactions.map((tx) => (
                <tr key={tx.id}>
                  <td className="px-3 py-2.5 font-mono text-arena-muted">
                    {formatDatePkt(tx.created_at)}
                  </td>
                  <td className="px-3 py-2.5 font-bold uppercase">
                    {tx.transaction_type.replace("_", " ")}
                  </td>
                  <td className="px-3 py-2.5 text-arena-muted">
                    {tx.description}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-bold text-brand">
                    {formatPkr(tx.amount)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono">
                    {formatPkr(tx.balance_after)}
                  </td>
                  <td className="px-3 py-2.5">
                    <Badge tone={statusToTone(tx.status)}>{tx.status}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
