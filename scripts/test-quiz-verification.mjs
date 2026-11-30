import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";

const asModule = (source) =>
  `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const load = async (path) =>
  import(
    asModule(
      ts.transpileModule(await readFile(new URL(path, import.meta.url), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
      }).outputText,
    )
  );

const { readVerification, needsAttention } = await load("../src/lib/quiz-verification.ts");

// Hồ sơ hai lượt đầy đủ (đúng dạng worker ghi).
const twoPass = readVerification("VERIFIED", {
  criterion: "two_pass_judge",
  judge_verdict: "supported",
  judge_reason: "Khớp nguồn",
  regeneration_attempts: 1,
  writer_model: "deepseek-chat",
  regenerator_model: "deepseek-chat",
  judge_model: "gpt-x",
  judge_is_writer: false,
  requested_bloom_level: 3,
  assessed_bloom_level: 1,
  assessed_bloom_reason: "Chỉ nhắc lại số liệu.",
  evidence_quote: "amassing 67 terabytes of data",
  evidence_quote_found: true,
  evidence_quote_page: 5,
  source_ids_inferred: false,
  pass1: { mode: "single", runs: [{ selected: ["67 TB"], defensible: ["67 TB"] }, { selected: ["67 TB"], defensible: ["67 TB", "70 TB"] }] },
  distractor_rationales: [{ choice: "67 GB", misconception: "nhầm đơn vị" }, { nope: 1 }],
  warnings: [{ code: "bloom_mismatch", message: "Mức Bloom: yêu cầu Vận dụng, giám khảo đánh giá Ghi nhớ." }, { code: 1 }],
});
assert.equal(twoPass.statusLabel, "Đã kiểm");
assert.equal(twoPass.twoPass, true);
assert.deepEqual(twoPass.quote, { text: "amassing 67 terabytes of data", found: true, page: 5 });
assert.equal(twoPass.assessedBloom, 1);
assert.equal(twoPass.solverRuns.length, 2);
assert.deepEqual(twoPass.distractors, [{ choice: "67 GB", misconception: "nhầm đơn vị" }]);
assert.deepEqual(twoPass.warnings.map((w) => w.code), ["bloom_mismatch"]);
assert.equal(needsAttention(twoPass), true);

// Hồ sơ cũ (một lượt, chỉ bám nguồn) vẫn đọc được, không cảnh báo giả.
const legacy = readVerification("VERIFIED", {
  criterion: "source_grounding",
  judge_verdict: "supported",
  regeneration_attempts: 0,
  writer_model: "deepseek-chat",
  judge_model: "gemini-flash-lite",
  judge_is_writer: false,
  requested_bloom_level: 2,
});
assert.equal(legacy.twoPass, false);
assert.equal(legacy.quote, null);
assert.deepEqual(legacy.warnings, []);
assert.equal(needsAttention(legacy), false);

// Chưa kết luận vì giám khảo lỗi; model chấm trùng model viết.
const inconclusive = readVerification("INCONCLUSIVE", {
  inconclusive_reason: "judge_failed",
  writer_model: "m",
  judge_model: "m",
  judge_is_writer: true,
});
assert.equal(inconclusive.statusLabel, "Chưa kết luận");
assert.match(inconclusive.statusDetail, /lỗi/);
assert.equal(needsAttention(inconclusive), true);

// Dữ liệu rác không làm hỏng trang.
const junk = readVerification("WHATEVER", "not an object");
assert.equal(junk.status, null);
assert.equal(junk.statusLabel, null);
assert.equal(needsAttention(junk), false);
const flagged = readVerification("FLAGGED", { rule_findings: [{ code: "context_reference", message: "Nhắc đoạn trích." }] });
assert.equal(flagged.statusTone, "bad");
assert.deepEqual(flagged.warnings.map((w) => w.code), ["context_reference"]);

console.log("quiz verification view: ok");
