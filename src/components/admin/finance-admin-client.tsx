"use client";
import { InboxTarget } from "./inbox-provider";
import { LocalTime } from "@/components/ui/local-time";
import { requestError } from "@/lib/query-status";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { formatPkr } from "@/lib/utils";
import { Badge, statusToTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import type { Tables } from "@/types/database";

type DepositRow = Pick<Tables<"deposit_requests">, "id" | "amount" | "payment_method" | "status" | "transaction_reference" | "created_at" | "sender_account_reference"> & {
  isOwn: boolean;
  username: string;
  receiptSignedUrl: string | null;
};

type WithdrawalRow = Pick<Tables<"withdrawal_requests">, "id" | "amount" | "payment_method" | "status" | "recipient_account_details" | "payout_reference" | "created_at"> & {
  username: string;
};

type TxRow = Pick<Tables<"wallet_transactions">, "id" | "transaction_type" | "amount" | "status" | "balance_after" | "description" | "created_at"> & {
  username: string;
  prizeSource?: string;
};

export function FinanceAdminClient({
  deposits,
  withdrawals,
  transactions,
  users,
}: {
  deposits: DepositRow[];
  withdrawals: WithdrawalRow[];
  transactions: TxRow[];
  users: { id: string; username: string; pubg_player_name: string | null }[];
}) {
  const supabase = createClient();
  const router = useRouter();

  const [notes, setNotes] = useState<Record<string, string>>({});
  const [receiptRefs, setReceiptRefs] = useState<Record<string, string>>({});
  const [payoutRefs, setPayoutRefs] = useState<Record<string, string>>({});

  // Manual adjustment state
  const [adjUserId, setAdjUserId] = useState(users[0]?.id ?? "");
  const [adjDir, setAdjDir] = useState<"credit" | "reversal">("credit");
  const [adjAmount, setAdjAmount] = useState("");
  const [adjReason, setAdjReason] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function reviewDeposit(id: string, approve: boolean) {
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const { error: rpcErr } = approve
        ? await supabase.rpc("admin_approve_deposit_receipt", {
            p_id: id, p_reference: receiptRefs[id]?.trim() ?? "", p_note: notes[id] || undefined,
          })
        : await supabase.rpc("admin_reject_deposit", {
            p_id: id, p_note: notes[id] || undefined,
          });
      if (rpcErr) {
        setError(approve && rpcErr.code === "23505"
          ? "This payment reference is already in use. Check the receipt before continuing."
          : approve && rpcErr.code === "40001"
          ? "Check the payment ID against the receipt and refresh to confirm the request is still pending."
          : requestError(rpcErr));
        return;
      }
      setMessage(approve ? "Deposit approved and credited." : "Deposit rejected.");
      router.refresh();
    } catch {
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }

  async function reviewWithdrawal(
    id: string,
    action: "approve" | "reject" | "complete"
  ) {
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const { error: rpcErr } = await supabase.rpc("admin_review_withdrawal", {
        p_id: id,
        p_action: action,
        p_note: notes[id] || undefined,
        p_payout_reference:
          action === "complete" ? payoutRefs[id] || undefined : undefined,
      });
      if (rpcErr) {
        setError(requestError(rpcErr));
        return;
      }
      setMessage(`Withdrawal action (${action}) completed.`);
      router.refresh();
    } catch {
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }

  async function handleAdjustment(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const { error: rpcErr } = await supabase.rpc("admin_adjust_wallet", {
        p_target_user_id: adjUserId,
        p_amount: Math.trunc(Number(adjAmount)),
        p_direction: adjDir,
        p_reason: adjReason.trim(),
      });
      if (rpcErr) {
        setError(requestError(rpcErr));
        return;
      }
      setAdjAmount("");
      setAdjReason("");
      setMessage("Wallet adjustment applied and audited.");
      router.refresh();
    } catch {
      setError("The request could not be completed. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-8">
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

      {/* Deposits */}
      <section id="deposits" className="arena-panel scroll-mt-24 rounded p-5 space-y-4">
        <h2 className="font-display text-2xl font-bold uppercase">
          Deposit Requests ({deposits.filter((d) => d.status === "pending").length} Pending)
        </h2>

        {deposits.length === 0 ? (
          <p className="text-xs text-arena-muted">No deposit requests yet.</p>
        ) : (
          <div className="space-y-3">
            {deposits.map((d) => (
              <div
                key={d.id}
                className="rounded border border-arena-border bg-arena-bg p-4 text-xs space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-arena-text">
                      <InboxTarget kind="deposit" id={d.id} />
                      @{d.username} ·{" "}
                      <span className="text-brand">{formatPkr(d.amount)}</span> ·{" "}
                      {d.payment_method.toUpperCase()}
                    </p>
                    <p className="font-mono text-arena-muted">
                      Sender: {d.sender_account_reference ?? "—"}
                      {d.status !== "pending" && d.transaction_reference && <strong className="break-all text-arena-text"> &middot; Tx Ref: {d.transaction_reference}</strong>}
                    </p>
                    <p className="font-mono text-arena-muted">
                      Submitted: <LocalTime value={d.created_at} />
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {!d.receiptSignedUrl && <span role="alert">Receipt unavailable. Refresh to retry.</span>}
                    {d.receiptSignedUrl && (
                      <a
                        href={d.receiptSignedUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded border border-brand/40 bg-brand/10 px-2.5 py-1 font-semibold text-brand hover:bg-brand/20"
                      >
                        View Receipt <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    <Badge tone={statusToTone(d.status)}>{d.status}</Badge>
                  </div>
                </div>

                {d.status === "pending" && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-arena-border pt-3">
                    {d.isOwn ? (
                      <p className="w-full text-sm text-arena-text">
                        You cannot approve your own deposit request. Another authorized administrator must review it.
                      </p>
                    ) : (
                    <div className="w-full">
                      <Label htmlFor={"receipt-ref-" + d.id}>Verified payment ID</Label>
                      <Input id={"receipt-ref-" + d.id} maxLength={120} autoComplete="off" disabled={loading}
                        value={receiptRefs[d.id] ?? ""}
                        onChange={e => setReceiptRefs(prev => ({ ...prev, [d.id]: e.target.value }))} />
                      <p className="mt-1 text-arena-muted">Match the receipt and amount to the incoming {d.payment_method === "jazzcash" ? "JazzCash" : "Easypaisa"} payment. Enter the provider’s ID to approve, or reject without an ID.</p>
                    </div>
                    )}
                    <Input
                      placeholder="Optional admin note..."
                      value={notes[d.id] ?? ""}
                      onChange={(e) =>
                        setNotes((prev) => ({ ...prev, [d.id]: e.target.value }))
                      }
                      className="flex-1 min-w-[180px]"
                    />
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={d.isOwn || loading || !d.receiptSignedUrl || (receiptRefs[d.id]?.trim().length ?? 0) < 4} loading={loading}
                      onClick={() => reviewDeposit(d.id, true)}
                    >
                      Approve &amp; Credit
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={loading} loading={loading}
                      onClick={() => reviewDeposit(d.id, false)}
                    >
                      Reject
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Withdrawals */}
      <section id="withdrawals" className="arena-panel scroll-mt-24 rounded p-5 space-y-4">
        <h2 className="font-display text-2xl font-bold uppercase">
          Withdrawal Requests ({withdrawals.filter((w) => w.status === "pending" || w.status === "approved").length} Open)
        </h2>

        {withdrawals.length === 0 ? (
          <p className="text-xs text-arena-muted">No withdrawal requests yet.</p>
        ) : (
          <div className="space-y-3">
            {withdrawals.map((w) => (
              <div
                key={w.id}
                className="rounded border border-arena-border bg-arena-bg p-4 text-xs space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-arena-text">
                      <InboxTarget kind="withdrawal" id={w.id} />
                      @{w.username} ·{" "}
                      <span className="text-brand">{formatPkr(w.amount)}</span> ·{" "}
                      {w.payment_method.toUpperCase()}
                    </p>
                    <p className="text-arena-muted">
                      Recipient: <strong className="text-arena-text">{w.recipient_account_details}</strong>
                    </p>
                    {w.payout_reference && (
                      <p className="font-mono text-brand">
                        Paid Ref: {w.payout_reference}
                      </p>
                    )}
                    <p className="font-mono text-arena-muted">
                      Requested: <LocalTime value={w.created_at} />
                    </p>
                  </div>
                  <Badge tone={statusToTone(w.status)}>{w.status}</Badge>
                </div>

                {(w.status === "pending" || w.status === "approved") && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-arena-border pt-3">
                    <Input
                      placeholder="Admin note..."
                      value={notes[w.id] ?? ""}
                      onChange={(e) =>
                        setNotes((prev) => ({ ...prev, [w.id]: e.target.value }))
                      }
                      className="flex-1 min-w-[160px]"
                    />
                    {w.status === "pending" && (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={loading} loading={loading}
                        onClick={() => reviewWithdrawal(w.id, "approve")}
                      >
                        Approve for Payout
                      </Button>
                    )}
                    {w.status === "approved" && (
                      <>
                        <Input
                          placeholder="Manual Payout TID / Ref *"
                          value={payoutRefs[w.id] ?? ""}
                          onChange={(e) =>
                            setPayoutRefs((prev) => ({
                              ...prev,
                              [w.id]: e.target.value,
                            }))
                          }
                          className="w-48"
                        />
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={loading} loading={loading}
                          onClick={() => reviewWithdrawal(w.id, "complete")}
                        >
                          Mark Paid
                        </Button>
                      </>
                    )}
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={loading} loading={loading}
                      onClick={() => reviewWithdrawal(w.id, "reject")}
                    >
                      Reject &amp; Release
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Manual Ledger Adjustment / Reversal */}
      <form onSubmit={handleAdjustment} className="arena-panel space-y-4 rounded p-5">
        <h2 className="font-display text-2xl font-bold uppercase">
          Wallet Credit / Reversal Adjustment
        </h2>
        <div className="grid gap-4 sm:grid-cols-4">
          <div>
            <Label htmlFor="adj-user">Player</Label>
            <Select
              id="adj-user"
              value={adjUserId}
              onChange={(e) => setAdjUserId(e.target.value)}
            >
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  @{u.username}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="adj-dir">Action</Label>
            <Select
              id="adj-dir"
              value={adjDir}
              onChange={(e) => setAdjDir(e.target.value as "credit" | "reversal")}
            >
              <option value="credit">Credit (Adjustment)</option>
              <option value="reversal">Debit (Reversal)</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="adj-amt">Amount (PKR)</Label>
            <Input
              id="adj-amt"
              type="number"
              min={1}
              required
              value={adjAmount}
              onChange={(e) => setAdjAmount(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="adj-reason">Audit Reason *</Label>
            <Input
              id="adj-reason"
              required
              minLength={4}
              value={adjReason}
              onChange={(e) => setAdjReason(e.target.value)}
              placeholder="Correction for duplicate fee"
            />
          </div>
        </div>
        <Button type="submit" variant="secondary" disabled={loading || !adjUserId} loading={loading}>
          Execute Audited Adjustment
        </Button>
      </form>

      {/* Full Wallet Ledger */}
      <section className="admin-ledger-section arena-panel rounded p-5">
        <h2 className="mb-3 font-display text-2xl font-bold uppercase">
          Immutable wallet ledger
        </h2>
        <div className="hidden overflow-x-auto lg:block">
        <table className="min-w-[900px] w-full text-left text-sm">
          <thead className="border-b border-arena-border uppercase tracking-wider text-arena-muted">
            <tr>
              <th scope="col" className="px-3 py-2.5">Time</th>
              <th scope="col" className="px-3 py-2.5">User</th>
              <th scope="col" className="px-3 py-2.5">Type</th>
              <th scope="col" className="px-3 py-2.5">Description</th>
              <th scope="col" className="px-3 py-2.5 text-right">Amount</th>
              <th scope="col" className="px-3 py-2.5 text-right">After</th>
              <th scope="col" className="px-3 py-2.5">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-arena-border">
            {transactions.map((t) => (
              <tr key={t.id}>
                <td className="px-3 py-2 font-mono text-arena-muted">
                  <InboxTarget kind="transaction" id={t.id} />
                  <LocalTime value={t.created_at} />
                </td>
                <td className="px-3 py-2 font-mono">@{t.username}</td>
                <td className="px-3 py-2 font-bold uppercase">
                  {t.transaction_type}
                  {t.prizeSource && <small className="block text-brand">{t.prizeSource}</small>}
                </td>
                <td className="px-3 py-2 text-arena-muted">{t.description}</td>
                <td className="px-3 py-2 text-right font-mono font-bold text-brand">
                  {formatPkr(t.amount)}
                </td>
                <td className="px-3 py-2 text-right font-mono">
                  {formatPkr(t.balance_after)}
                </td>
                <td className="px-3 py-2">
                  <Badge tone={statusToTone(t.status)}>{t.status}</Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        <ul className="grid gap-3 lg:hidden">
          {transactions.map((t) => (
            <li key={`mobile-${t.id}`} className="rounded border border-arena-border bg-arena-bg p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium text-arena-text"><InboxTarget kind="transaction" id={t.id} />@{t.username}</p>
                  <p className="mt-0.5 text-xs text-arena-muted">{t.transaction_type.replaceAll("_", " ")}</p>
                  {t.prizeSource && <p className="text-xs text-brand">{t.prizeSource}</p>}
                  <p className="mt-2 break-words text-sm text-arena-muted">{t.description}</p>
                  <p className="mt-2 text-xs text-arena-muted"><LocalTime value={t.created_at} /></p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-mono font-semibold text-brand">{formatPkr(t.amount)}</p>
                  <Badge tone={statusToTone(t.status)}>{t.status}</Badge>
                </div>
              </div>
              <p className="mt-3 border-t border-arena-border pt-2 text-xs text-arena-muted">
                Balance after · <span className="font-mono text-arena-text">{formatPkr(t.balance_after)}</span>
              </p>
            </li>
          ))}
          {transactions.length === 0 && <li className="py-6 text-center text-sm text-arena-muted">No wallet transactions recorded.</li>}
        </ul>
      </section>
    </div>
  );
}
