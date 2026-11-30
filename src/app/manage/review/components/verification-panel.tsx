import type { ReactNode } from "react";

import { bloomLabel } from "@/lib/quiz";
import type { VerificationView } from "@/lib/quiz-verification";

const TONE: Record<NonNullable<VerificationView["statusTone"]>, string> = {
  ok: "border-emerald-200 bg-emerald-50 text-emerald-800",
  warn: "border-amber-200 bg-amber-50 text-amber-800",
  bad: "border-red-200 bg-red-50 text-red-800",
  muted: "border-slate-200 bg-slate-50 text-slate-600",
};

/** Nhãn trạng thái kiểm chứng cạnh tiêu đề câu. */
export function VerificationBadge({ view }: { view: VerificationView }) {
  if (!view.statusLabel || !view.statusTone) return null;
  return (
    <span className={`rounded-full border px-2 py-0.5 font-semibold ${TONE[view.statusTone]}`}>
      {view.statusLabel}
      {view.warnings.length > 0 && ` · ${view.warnings.length} cảnh báo`}
    </span>
  );
}

function Line({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <li className="flex gap-2">
      <span aria-hidden className={ok ? "text-emerald-700" : "text-amber-700"}>
        {ok ? "✓" : "⚠"}
      </span>
      <span className="min-w-0">{children}</span>
    </li>
  );
}

function solverText(run: VerificationView["solverRuns"][number]) {
  if (!run.selected || run.selected.length === 0) return "không chọn";
  return run.selected.join(", ");
}

/**
 * Khối "Kết quả kiểm tra" của một câu: cảnh báo trước (giảng viên cần đọc),
 * rồi căn cứ, kết quả tự giải, hiểu lầm sau phương án sai và các model đã chạy.
 * Đây chỉ là thông tin để giảng viên quyết định; không có gì tự loại câu ở đây.
 */
export function VerificationPanel({ view }: { view: VerificationView }) {
  if (!view.status && !view.judgeModel) return null;
  const models = [
    view.writerModel && `viết: ${view.writerModel}`,
    view.regeneratorModel && view.regeneratorModel !== view.writerModel && `sửa: ${view.regeneratorModel}`,
    view.judgeModel && `chấm: ${view.judgeModel}`,
  ].filter(Boolean);

  return (
    <details className="group mt-4 rounded-xl border border-slate-200 bg-white" open={view.status === "FLAGGED"}>
      <summary className="cursor-pointer list-none px-4 py-3 text-sm font-semibold text-slate-700">
        Kết quả kiểm tra
        {view.statusDetail && <span className="ml-2 font-normal text-amber-700">{view.statusDetail}</span>}
        <span className="ml-1 text-slate-400 group-open:hidden">▾</span>
      </summary>
      <ul className="space-y-2 border-t border-slate-200 px-4 py-3 text-sm leading-6 text-slate-700">
        {view.warnings.map((w, i) => (
          <Line key={`${w.code}-${i}`} ok={false}>
            {w.message}
          </Line>
        ))}

        {view.requestedBloom !== null && view.assessedBloom !== null && view.requestedBloom === view.assessedBloom && (
          <Line ok>
            Mức Bloom: yêu cầu {bloomLabel(view.requestedBloom)}, giám khảo đánh giá {bloomLabel(view.assessedBloom)}.
          </Line>
        )}
        {view.assessedBloomReason && (
          <li className="pl-6 text-xs text-slate-500">Lý do đánh giá mức Bloom: {view.assessedBloomReason}</li>
        )}

        {view.quote &&
          (view.quote.found ? (
            <Line ok>
              Căn cứ: “{view.quote.text}”{view.quote.page !== null && ` (trang ${view.quote.page})`}
            </Line>
          ) : (
            <Line ok={false}>Câu trích làm căn cứ không có nguyên văn trong nguồn: “{view.quote.text}”</Line>
          ))}
        {view.sourceInferred && (
          <Line ok={false}>Không có căn cứ cụ thể: nguồn ghi cho câu là toàn bộ đoạn đã đưa cho AI.</Line>
        )}

        {view.solverRuns.length > 0 && (
          <Line ok={view.status === "VERIFIED"}>
            Giám khảo tự giải (không xem đáp án):{" "}
            {view.solverRuns.map((run, i) => `lần ${i + 1} chọn ${solverText(run)}`).join("; ")}.
            {view.solverRuns.some((run) => run.defensible.length > 1) &&
              ` Phương án bảo vệ được: ${Array.from(new Set(view.solverRuns.flatMap((r) => r.defensible))).join(", ")}.`}
          </Line>
        )}
        {view.solverFill && <Line ok={view.status === "VERIFIED"}>Giám khảo tự điền: “{view.solverFill}”.</Line>}

        {view.judgeReason && (
          <li className="flex gap-2">
            <span aria-hidden className="text-slate-400">•</span>
            <span>Nhận xét của giám khảo: {view.judgeReason}</span>
          </li>
        )}

        {view.distractors.length > 0 && (
          <li>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Hiểu lầm sau từng phương án sai</p>
            <ul className="mt-1 space-y-1">
              {view.distractors.map((d) => (
                <li key={d.choice} className="text-sm">
                  <span className="font-medium">{d.choice}</span>
                  {d.misconception && <span className="text-slate-600"> — {d.misconception}</span>}
                </li>
              ))}
            </ul>
          </li>
        )}

        {view.writerRationale && (
          <li className="text-xs text-slate-500">
            AI viết giải thích vì sao bám LO: {view.writerRationale}
            {view.writerDifficulty && ` · độ khó tự ghi: ${view.writerDifficulty}`}
          </li>
        )}

        {models.length > 0 && (
          <li className="text-xs text-slate-500">
            Model {models.join(" · ")}
            {view.regenerationAttempts > 0 && ` · đã sửa ${view.regenerationAttempts} lần`}
            {view.judgeIsWriter && (
              <span className="ml-1 font-semibold text-amber-700">
                · Model chấm trùng model viết/sửa nên kết quả kiểm kém tin cậy.
              </span>
            )}
          </li>
        )}
      </ul>
    </details>
  );
}
