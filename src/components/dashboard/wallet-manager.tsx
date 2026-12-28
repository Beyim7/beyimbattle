"use client";
import { LocalTime } from "@/components/ui/local-time";
import { requestError } from "@/lib/query-status";

import { useEffect, useRef, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, History } from "lucide-react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { depositRequestSchema, withdrawalRequestSchema } from "@/lib/validations";
import { formatPkr } from "@/lib/utils";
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
  deposits: Pick<Tables<"deposit_requests">, "id" | "amount" | "payment_method" | "status" | "transaction_reference" | "created_at" | "admin_note">[];
  withdrawals: Pick<Tables<"withdrawal_requests">, "id" | "amount" | "payment_method" | "status" | "recipient_account_details" | "payout_reference" | "admin_note">[];
  transactions: Pick<Tables<"wallet_transactions">, "id" | "transaction_type" | "amount" | "status" | "balance_after" | "description" | "created_at">[];
}) {
  const supabase = createClient();
  const submissionLock = useRef(createSubmissionLock());
  const router = useRouter();

  const available = Math.max(0, balance - reservedBalance);
  const [panel, setPanel] = useState<"deposit" | "withdraw" | "history">("deposit");
  const feedback = useRef<HTMLDivElement>(null);

  // Deposit state
  const [depAmount, setDepAmount] = useState("");
  const [depMethod, setDepMethod] = useState<"easypaisa" | "jazzcash">("easypaisa");
  const [senderRef, setSenderRef] = useState("");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);

  // Withdrawal state
  const [wdAmount, setWdAmount] = useState("");
  const [wdMethod, setWdMethod] = useState<"easypaisa" | "jazzcash">("easypaisa");
  const [wdRecipient, setWdRecipient] = useState("");

  const [action, setLoading] = useState<false | "deposit" | "withdraw">(false);
  const loading = Boolean(action);
  const fileInput = useRef<HTMLInputElement>(null);
  const receipt = useRef<{file:File;path:string}|null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => {
    if ((error || message) && window.matchMedia("(max-width: 767px)").matches) {
      feedback.current?.scrollIntoView({block:"nearest"});
    }
  }, [error,message]);
  const [receiptStatus, setReceiptStatus] = useState<"idle" | "uploading" | "submitting" | "failed" | "complete">("idle");

  async function handleDepositSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");

    const parsed = depositRequestSchema.safeParse({
      amount: depAmount,
      payment_method: depMethod,
      sender_reference: senderRef,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid deposit form.");
      return;
    }
    if (!paymentConfig.deposits_enabled || parsed.data.amount < paymentConfig.min_deposit || parsed.data.amount > paymentConfig.max_deposit) {
      setError("Check the current deposit limits and availability.");
      return;
    }
    if (!receiptFile) {
      setError("Upload your payment receipt screenshot or PDF.");
      return;
    }

    if (!submissionLock.current.acquire()) return;
    setLoading("deposit");
    setReceiptStatus("uploading");
    try {
      if (receipt.current?.file !== receiptFile) {
      const fd = new FormData();
      fd.append("kind", "receipt");
      fd.append("file", receiptFile);
      const up = await fetch("/api/upload", { method: "POST", body: fd });
      const upJson = await up.json();
      if (!up.ok || typeof upJson?.path !== "string" || !upJson.path) {
        setReceiptStatus("failed");
        setError(upJson?.error || "Receipt upload failed.");
        return;
      }

      receipt.current = {file:receiptFile,path:upJson.path};
      }
      setReceiptStatus("submitting");
      const { error: rpcErr } = await supabase.rpc("wallet_create_deposit", {
        p_amount: parsed.data.amount,
        p_method: parsed.data.payment_method,
        p_sender_reference: parsed.data.sender_reference,
        p_receipt_path: receipt.current.path,
      });

      if (rpcErr) {
        setReceiptStatus("failed");
        setError(requestError(rpcErr));
        return;
      }

      setReceiptStatus("complete");
      setDepAmount("");
      setSenderRef("");
      receipt.current=null;
      setReceiptFile(null);
      if (fileInput.current) fileInput.current.value = "";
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

    if (!paymentConfig.withdrawals_enabled || parsed.data.amount < paymentConfig.min_withdrawal || parsed.data.amount > Math.min(available, paymentConfig.max_withdrawal)) {
      setError("Check the withdrawal limits and available balance.");
      return;
    }
    if (!submissionLock.current.acquire()) return;
    setLoading("withdraw");
    try {
      const { error: rpcErr } = await supabase.rpc("wallet_create_withdrawal", {
        p_amount: parsed.data.amount,
        p_method: parsed.data.payment_method,
        p_recipient_details: parsed.data.recipient_details,
      });
      if (rpcErr) {
        setError(requestError(rpcErr));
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
    <div className="wallet-screen space-y-6" data-panel={panel}>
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

      <div role="group" aria-label="Wallet actions" className="mobile-switch md:hidden">
        {([
          ["deposit","Deposit",ArrowDownLeft],
          ["withdraw","Withdraw",ArrowUpRight],
          ["history","History",History],
        ] as const).map(([key,label,Icon]) => (
          <button key={key} type="button" aria-pressed={panel===key} disabled={loading}
            onClick={() => {setPanel(key); setError(""); setMessage("");}}>
            <Icon aria-hidden className="size-4" />{label}
          </button>
        ))}
      </div>
      <div ref={feedback} className="empty:hidden">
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

      </div>
      {/* Keep both forms mounted so switching tabs never discards a selected receipt. */}
      <div className="wallet-forms grid gap-6 lg:grid-cols-2">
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
                    inputMode="numeric"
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

              {receiptStatus !== "idle" && (
                <p role={receiptStatus === "failed" ? "alert" : "status"} className="text-xs text-arena-muted">
                  {receiptStatus === "uploading" ? "Uploading receipt…" : receiptStatus === "submitting" ? "Receipt uploaded. Submitting deposit request…" : receiptStatus === "failed" ? "Receipt upload or request failed. Your selected file is retained; retry when ready." : "Receipt uploaded and deposit request submitted."}
                </p>
              )}
              <div>
                <Label htmlFor="dep-receipt">Payment Receipt (PNG/JPG/WEBP/PDF, max 5MB)</Label>
                <Input
                  ref={fileInput}
                  disabled={loading}
                  id="dep-receipt"
                  type="file"
                  required
                  accept="image/png,image/jpeg,image/webp,application/pdf"
                  onChange={(e) => { setReceiptFile(e.target.files?.[0] ?? null); setReceiptStatus("idle"); }}
                />
              </div>

              <Button type="submit" variant="primary" className="w-full" disabled={loading} loading={action === "deposit"}>
                {action === "deposit" ? "Submitting deposit..." : "Submit Deposit Request"}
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
                    inputMode="numeric"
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
                disabled={loading || available < paymentConfig.min_withdrawal} loading={action === "withdraw"}
              >
                {action === "withdraw" ? "Processing..." : "Request Withdrawal"}
              </Button>
            </form>
          )}
        </section>
      </div>

      {/* Deposit & Withdrawal Requests */}
      <div className="wallet-requests grid gap-6 lg:grid-cols-2">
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
                      {d.transaction_reference && <span className="break-all">Ref: {d.transaction_reference} &middot; </span>}<LocalTime value={d.created_at} />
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
      <section className="wallet-ledger-mobile grid-cols-1 md:hidden" aria-label="Transaction history">
        <h3 className="font-display text-lg font-semibold tracking-tight">Transaction history</h3>
        {transactions.length === 0 ? (
          <p className="rounded border border-arena-border bg-arena-surface p-4 text-sm text-arena-muted">No ledger entries recorded yet.</p>
        ) : (
          transactions.map((tx) => (
            <article key={`mobile-${tx.id}`} className="rounded border border-arena-border bg-arena-surface p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 basis-36">
                  <p className="font-medium text-arena-text">{tx.transaction_type.replace("_", " ")}</p>
                  <p className="mt-2 text-xs text-arena-muted"><LocalTime value={tx.created_at} /></p>
                </div>
                <div className="max-w-full text-right">
                  <p className="font-mono font-semibold text-brand">{formatPkr(tx.amount)}</p>
                  <Badge tone={statusToTone(tx.status)}>{tx.status}</Badge>
                </div>
              </div>
              <p className="mt-2 text-sm leading-5 text-arena-muted [overflow-wrap:anywhere]">{tx.description}</p>
              <p className="mt-3 border-t border-arena-border pt-2 text-xs text-arena-muted">
                Balance after · <span className="inline-block max-w-full font-mono text-arena-text">{formatPkr(tx.balance_after)}</span>
              </p>
            </article>
          ))
        )}
      </section>

      {/* Immutable Ledger */}
      <section className="wallet-ledger-desktop hidden min-w-0 md:block arena-panel rounded p-5">
        <h3 className="mb-3 font-display text-xl font-bold uppercase">
          Transaction Ledger
        </h3>
        {transactions.length === 0 ? (
          <p className="text-xs text-arena-muted">No ledger entries recorded yet.</p>
        ) : (
          <div role="region" aria-label="Scrollable transaction ledger" tabIndex={0} className="overflow-x-auto focus-visible:outline-brand">
          <table className="w-full min-w-[54rem] whitespace-nowrap text-left text-xs tabular-nums [overflow-wrap:normal]">
            <colgroup>
              <col className="w-[11rem]" />
              <col className="w-[8rem]" />
              <col />
              <col className="w-[6rem]" />
              <col className="w-[7rem]" />
              <col className="w-[6rem]" />
            </colgroup>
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
                    <LocalTime value={tx.created_at} />
                  </td>
                  <td className="px-3 py-2.5 font-bold uppercase">
                    {tx.transaction_type.replace("_", " ")}
                  </td>
                  <td className="min-w-[13rem] whitespace-normal px-3 py-2.5 leading-5 text-arena-muted [overflow-wrap:anywhere]">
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
          </div>
        )}
      </section>
    </div>
  );
}
