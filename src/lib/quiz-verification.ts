/**
 * Đọc hồ sơ kiểm chứng (quiz_items.verification_status / verification_evidence)
 * để trang duyệt hiện cho giảng viên: trạng thái, cảnh báo, câu trích, kết quả
 * giám khảo tự giải và hiểu lầm sau từng phương án sai.
 *
 * Hồ sơ do worker ghi (contracts/integration-events/v1/content-generation-result.json,
 * definitions.verificationEvidence). Câu cũ có hồ sơ dạng `source_grounding`
 * (chỉ verdict bám nguồn), câu mới có `two_pass_judge`; hàm này đọc được cả hai
 * và bỏ qua mọi trường sai dạng thay vì làm hỏng trang.
 *
 * File không import gì để scripts/test-quiz-verification.mjs dịch và chạy thẳng.
 */

export type VerificationStatus = "VERIFIED" | "INCONCLUSIVE" | "FLAGGED" | "UNVERIFIED";

export type VerificationWarning = { code: string; message: string };

export type SolverRun = { selected: string[] | null; defensible: string[] };

export type VerificationView = {
  status: VerificationStatus | null;
  statusLabel: string | null;
  statusTone: "ok" | "warn" | "bad" | "muted" | null;
  statusDetail: string | null;
  twoPass: boolean;
  judgeVerdict: string | null;
  judgeReason: string | null;
  requestedBloom: number | null;
  assessedBloom: number | null;
  assessedBloomReason: string | null;
  loAligned: boolean | null;
  loReview: string | null;
  warnings: VerificationWarning[];
  quote: { text: string; found: boolean; page: number | null } | null;
  sourceInferred: boolean;
  solverRuns: SolverRun[];
  solverFill: string | null;
  distractors: { choice: string; misconception: string }[];
  writerModel: string | null;
  regeneratorModel: string | null;
  judgeModel: string | null;
  judgeIsWriter: boolean;
  regenerationAttempts: number;
  writerDifficulty: string | null;
  writerRationale: string | null;
};

const STATUS: Record<VerificationStatus, { label: string; tone: VerificationView["statusTone"] }> = {
  VERIFIED: { label: "Đã kiểm", tone: "ok" },
  INCONCLUSIVE: { label: "Chưa kết luận", tone: "warn" },
  FLAGGED: { label: "Bị gắn cờ", tone: "bad" },
  UNVERIFIED: { label: "Chưa kiểm", tone: "muted" },
};

const INCONCLUSIVE_DETAIL: Record<string, string> = {
  judge_failed: "Bước chấm lỗi (model chấm không trả được kết quả).",
  no_verdict: "Model chấm không nhắc tới câu này.",
};

function obj(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function int(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) ? value : null;
}

function bool(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

function warningsOf(value: unknown): VerificationWarning[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const w = obj(entry);
    const code = str(w.code);
    const message = str(w.message);
    return code && message ? [{ code, message }] : [];
  });
}

export function readVerification(status: unknown, evidence: unknown): VerificationView {
  const ev = obj(evidence);
  const knownStatus = typeof status === "string" && status in STATUS ? (status as VerificationStatus) : null;
  const meta = knownStatus ? STATUS[knownStatus] : null;
  const pass1 = obj(ev.pass1);
  const runs = Array.isArray(pass1.runs)
    ? pass1.runs.map((run) => {
        const r = obj(run);
        return { selected: Array.isArray(r.selected) ? strings(r.selected) : null, defensible: strings(r.defensible) };
      })
    : [];
  const quoteText = str(ev.evidence_quote);
  const rawDistractors = Array.isArray(ev.distractor_rationales) ? ev.distractor_rationales : [];

  return {
    status: knownStatus,
    statusLabel: meta?.label ?? null,
    statusTone: meta?.tone ?? null,
    statusDetail: knownStatus === "INCONCLUSIVE" ? INCONCLUSIVE_DETAIL[String(ev.inconclusive_reason)] ?? null : null,
    twoPass: ev.criterion === "two_pass_judge",
    judgeVerdict: str(ev.judge_verdict),
    judgeReason: str(ev.judge_reason),
    requestedBloom: int(ev.requested_bloom_level),
    assessedBloom: int(ev.assessed_bloom_level),
    assessedBloomReason: str(ev.assessed_bloom_reason),
    loAligned: bool(ev.lo_aligned),
    loReview: str(ev.lo_alignment_review),
    warnings: [...warningsOf(ev.warnings), ...warningsOf(ev.rule_findings)],
    quote: quoteText ? { text: quoteText, found: ev.evidence_quote_found === true, page: int(ev.evidence_quote_page) } : null,
    sourceInferred: ev.source_ids_inferred === true,
    solverRuns: runs,
    solverFill: pass1.mode === "fill" ? str(pass1.answer) : null,
    distractors: rawDistractors.flatMap((entry) => {
      const d = obj(entry);
      const choice = str(d.choice);
      return choice ? [{ choice, misconception: str(d.misconception) ?? "" }] : [];
    }),
    writerModel: str(ev.writer_model),
    regeneratorModel: str(ev.regenerator_model),
    judgeModel: str(ev.judge_model),
    judgeIsWriter: ev.judge_is_writer === true,
    regenerationAttempts: int(ev.regeneration_attempts) ?? 0,
    writerDifficulty: str(ev.writer_difficulty),
    writerRationale: str(ev.lo_alignment_rationale),
  };
}

/** Câu cần giảng viên chú ý: có cảnh báo, bị gắn cờ, chưa kết luận, hoặc model tự chấm câu mình viết. */
export function needsAttention(view: VerificationView): boolean {
  return (
    view.warnings.length > 0 ||
    view.status === "FLAGGED" ||
    view.status === "INCONCLUSIVE" ||
    view.judgeIsWriter ||
    view.sourceInferred ||
    (view.quote !== null && !view.quote.found)
  );
}
