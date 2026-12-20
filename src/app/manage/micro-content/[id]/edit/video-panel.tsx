"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  MediaLibraryClient,
  type VideoAsset,
  type YoutubeAttachPayload,
} from "@/app/manage/media/media-library-client";

export interface VoiceOption {
  id: string;
  name: string;
  gender: "Nữ" | "Nam";
  lang: string;
  badge?: string;
  desc: string;
  sampleText: string;
}

export const AVAILABLE_VOICES: VoiceOption[] = [
  {
    id: "vi-VN-HoaiMyNeural",
    name: "Hoài My",
    gender: "Nữ",
    lang: "Tiếng Việt",
    badge: "Khuyên dùng",
    desc: "Giọng nữ nhẹ nhàng, truyền cảm (Miền Bắc / Phổ thông)",
    sampleText: "Xin chào các bạn, chào mừng các bạn đến với bài học hôm nay.",
  },
  {
    id: "vi-VN-NamMinhNeural",
    name: "Nam Minh",
    gender: "Nam",
    lang: "Tiếng Việt",
    badge: "Phổ biến",
    desc: "Giọng nam dõng dạc, trầm ấm (Miền Bắc / Phổ thông)",
    sampleText: "Chào mừng các bạn đã quay trở lại với khóa học của chúng ta.",
  },
  {
    id: "en-US-JennyNeural",
    name: "Jenny",
    gender: "Nữ",
    lang: "English (US)",
    badge: "Chuẩn Mỹ",
    desc: "Natural, expressive American female voice",
    sampleText: "Hello everyone, and welcome to this micro learning session.",
  },
  {
    id: "en-US-GuyNeural",
    name: "Guy",
    gender: "Nam",
    lang: "English (US)",
    desc: "Warm and professional American male voice",
    sampleText: "Welcome to this course. Today we will explore key concepts.",
  },
  {
    id: "en-US-AriaNeural",
    name: "Aria",
    gender: "Nữ",
    lang: "English (US)",
    desc: "Clear and authoritative voice for education",
    sampleText: "Let us examine the fundamental principles in detail.",
  },
];

interface SceneCheck {
  status?: "VERIFIED" | "FLAGGED" | "INCONCLUSIVE" | "UNVERIFIED";
  reason?: string | null;
  notes?: string | null;
  regeneration_attempts?: number;
}

type SceneVisualMode = "SLIDE_STATIC" | "MANIM_AUTO" | "MANIM_TEMPLATE" | "MANIM_CUSTOM";
type SceneRole = "hook" | "predict" | "reveal" | "explain" | "recap";

const SCENE_ROLE_OPTIONS: Array<{ value: SceneRole; label: string; badgeCls: string }> = [
  { value: "hook", label: "Mở vấn đề (Hook)", badgeCls: "bg-sky-50 border-sky-200 text-sky-700" },
  { value: "predict", label: "Dự đoán (Predict)", badgeCls: "bg-amber-50 border-amber-300 text-amber-800" },
  { value: "reveal", label: "Trực quan (Reveal)", badgeCls: "bg-indigo-50 border-indigo-200 text-indigo-700" },
  { value: "explain", label: "Giải thích (Explain)", badgeCls: "bg-emerald-50 border-emerald-200 text-emerald-700" },
  { value: "recap", label: "Chốt ý (Recap)", badgeCls: "bg-purple-50 border-purple-200 text-purple-700" },
];

const MANIM_TEMPLATE_OPTIONS = [
  { id: "insertion_sort", label: "Straight Insertion Sort (Chèn trực tiếp — Full)", defaultArray: "23, 78, 45, 8, 32, 56" },
  { id: "merge_sort", label: "Merge Sort (Chia để trị & Trộn 2 con trỏ — Full)", defaultArray: "38, 27, 43, 3, 9, 82" },
  { id: "selection_sort", label: "Selection Sort (Chọn trực tiếp — Full)", defaultArray: "29, 10, 14, 37, 13, 8" },
  { id: "bubble_sort", label: "Bubble Sort (Nổi bọt — Full)", defaultArray: "52, 18, 41, 9, 33, 24" },
  { id: "quicksort", label: "QuickSort — Lomuto Partition (Full)", defaultArray: "38, 12, 45, 7, 29, 21" },
  { id: "reservoir_sampling", label: "Reservoir Sampling — Luồng & Hộp (Big Data)", defaultArray: "" },
  { id: "mapreduce_flow", label: "MapReduce — Dữ liệu qua Map → Shuffle → Reduce (Big Data)", defaultArray: "" },
];

const MANIM_PACE_OPTIONS = [
  { value: 1.0, label: "Chậm vừa (Mặc định — dễ theo dõi)" },
  { value: 1.35, label: "Rất chậm (giảng kỹ từng bước)" },
  { value: 0.7, label: "Nhanh hơn (tóm tắt)" },
];

interface ManimPreviewState {
  loading: boolean;
  videoUrl?: string;
  duration?: number | null;
  sizeBytes?: number;
  tierUsed?: string;
  attempts?: number;
  sourceCode?: string;
  cached?: boolean;
  error?: string;
  errorCategory?: string;
}

interface SceneCheckpoint {
  question: string;
  options: string[];
  correct_index: number;
  explanation?: string;
}

interface Scene {
  role?: SceneRole;
  title: string;
  bullets: string[];
  narration: string;
  voice?: string;
  tts_rate?: string;
  slide_page?: number;
  source_pages?: number[];
  check?: SceneCheck;
  checkpoint?: SceneCheckpoint;
  visual_mode?: SceneVisualMode;
  manim_template?: string;
  manim_params?: {
    array?: number[];
    k?: number;
    lines?: string[];
    title?: string;
    pace?: number;
    theme?: "warm" | "dark";
    fast_forward?: boolean;
    sync_steps?: boolean;
  };
  manim_source_code?: string;
  manim_source_hash?: string;
  manim_attempts?: number;
  manim_error?: string | null;
  fallback_used?: boolean;
}

const TTS_RATE_OPTIONS = [
  { value: "+0%", label: "Chuẩn (+0%)" },
  { value: "-8%", label: "Chậm nhấn ý (-8%)" },
  { value: "-15%", label: "Rất chậm (-15%)" },
  { value: "+8%", label: "Nhanh gọn (+8%)" },
];

interface Script {
  language?: string;
  topic?: string;
  voice?: string;
  scenes: Scene[];
}

function computeSceneContentHash(
  lessonTopic: string,
  scene: Pick<Scene, "title" | "bullets" | "narration" | "voice">,
  fallbackVoice: string,
): string {
  const voiceRaw = (scene.voice || fallbackVoice || "vi").toLowerCase();
  const voiceLang = voiceRaw.startsWith("en") ? "en" : "vi";
  const payload = JSON.stringify({
    lesson_topic: lessonTopic.trim(),
    title: (scene.title || "").trim(),
    bullets: (scene.bullets || []).map((b) => String(b).trim()),
    narration: (scene.narration || "").trim(),
    lang: voiceLang,
  });
  let hash = 0x811c9dc5;
  for (let i = 0; i < payload.length; i++) {
    hash ^= payload.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

interface Props {
  microContent: {
    id: string;
    title?: string;
    description?: string | null;
    courseId?: string;
    videoAssetId?: string | null;
    videoSource: string;
    videoStatus: string;
    videoDurationMs: number | null;
    videoMimeType?: string | null;
    youtubeVideoId?: string | null;
    youtubeEmbedUrl?: string | null;
    youtubeWatchUrl?: string | null;
    youtubeChannelTitle?: string | null;
    youtubeStartSec?: number | null;
    youtubeEndSec?: number | null;
    videoError: string | null;
    aiPrompt?: string | null;
    lowText?: boolean;
    aiScript?: Script | null;
    sourceDocumentId?: string | null;
    sourceDocumentTitle?: string | null;
    sourceDocumentTotalPages?: number | null;
    sourcePageFrom?: number | null;
    sourcePageTo?: number | null;
    loCode?: string | null;
    scriptStatus?: string;
    scriptError?: string | null;
    hasSubtitles?: boolean;
    sceneTimeline?: Array<{
      scene_index: number;
      title: string;
      start_ms: number;
      end_ms: number;
      checkpoint?: SceneCheckpoint;
    }>;
    checkpointStats?: Array<{
      sceneIndex: number;
      totalResponses: number;
      correctCount: number;
      correctRate: number;
    }>;
  };
  sid: string;
}

function formatDuration(ms: number | null) {
  if (!ms) return "—";
  const totalSeconds = Math.round(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export function VideoPanel({ microContent, sid }: Props) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const scriptEditorRef = useRef<HTMLDivElement>(null);
  const audioPreviewRef = useRef<HTMLAudioElement | null>(null);

  const [source, setSource] = useState<"UPLOAD" | "AI" | "LIBRARY">(
    microContent.videoSource === "AI"
      ? "AI"
      : microContent.videoSource === "YOUTUBE" || microContent.videoAssetId
      ? "LIBRARY"
      : (microContent.videoSource as "UPLOAD" | "AI") || "UPLOAD",
  );
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // AI Script states
  const [aiMode, setAiMode] = useState<"SLIDE" | "PDF" | "PROMPT">(
    microContent.sourceDocumentId ? "SLIDE" : "PDF",
  );
  const [prompt, setPrompt] = useState(microContent.aiPrompt || "");
  const [script, setScript] = useState<Script | null>(
    microContent.aiScript || null,
  );
  const [scriptStatus, setScriptStatus] = useState<string>(
    microContent.scriptStatus || (microContent.aiScript ? "READY" : "NONE"),
  );
  const [scriptError, setScriptError] = useState<string | null>(
    microContent.scriptError || null,
  );
  const [confirmFlagged, setConfirmFlagged] = useState(false);
  const [selectedVoice, setSelectedVoice] = useState<string>(
    microContent.aiScript?.voice || "vi-VN-HoaiMyNeural",
  );
  const [previewingVoice, setPreviewingVoice] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState<string | null>(null);
  const [currentAudioSrc, setCurrentAudioSrc] = useState<string | null>(null);
  const [manimPreviews, setManimPreviews] = useState<Record<number, ManimPreviewState>>({});
  const [arrayDrafts, setArrayDrafts] = useState<Record<number, string>>({});
  const manimPreviewUrlsRef = useRef<Record<number, string>>({});
  const [initialManimHashes] = useState<Record<number, string>>(() => {
    const out: Record<number, string> = {};
    const initTopic = (microContent.title || microContent.aiScript?.topic || "").trim();
    const initVoice = microContent.aiScript?.voice || "vi-VN-HoaiMyNeural";
    (microContent.aiScript?.scenes || []).forEach((s, idx) => {
      if (s.manim_source_code && !s.manim_source_hash) {
        out[idx] = computeSceneContentHash(initTopic, s, initVoice);
      }
    });
    return out;
  });

  type PreviewTimelineItem = {
    scene_index: number;
    title: string;
    start_ms: number;
    end_ms: number;
    checkpoint?: SceneCheckpoint;
  };
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewDismissedRef = useRef<Set<number>>(new Set());
  const previewSeekingRef = useRef(false);
  const [previewCheckpoint, setPreviewCheckpoint] = useState<PreviewTimelineItem | null>(null);
  const [previewSelectedOpt, setPreviewSelectedOpt] = useState<number | null>(null);

  const [generatingScript, setGeneratingScript] = useState(
    microContent.scriptStatus === "GENERATING",
  );
  const [savingScript, setSavingScript] = useState(false);
  const [renderingVideo, setRenderingVideo] = useState(false);
  const [suggestingAllCheckpoints, setSuggestingAllCheckpoints] = useState(false);
  const [suggestingSceneCheckpoint, setSuggestingSceneCheckpoint] = useState<
    Record<number, boolean>
  >({});
  const [saveSuccessMessage, setSaveSuccessMessage] = useState<string | null>(null);

  // PDF to Script states
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [startPage, setStartPage] = useState<number>(1);
  const [endPage, setEndPage] = useState<number>(20);
  const [targetScenes, setTargetScenes] = useState<number>(5);
  const [extractingPdf, setExtractingPdf] = useState(false);

  // Polling script generation when GENERATING
  useEffect(() => {
    if (scriptStatus !== "GENERATING") return;
    let cancelled = false;

    const poll = async () => {
      try {
        const res = await fetch(
          `/api/micro-content/${microContent.id}?sid=${encodeURIComponent(sid)}`,
          { cache: "no-store" },
        );
        if (!res.ok || cancelled) return;
        const fresh = await res.json();
        if (fresh.scriptStatus && fresh.scriptStatus !== "GENERATING") {
          setScriptStatus(fresh.scriptStatus);
          setGeneratingScript(false);
          if (fresh.aiScript) {
            setScript(fresh.aiScript);
            setConfirmFlagged(false);
          }
          setScriptError(fresh.scriptError || null);
          if (fresh.scriptStatus === "READY") {
            setSaveSuccessMessage("Đã sinh và kiểm chứng xong kịch bản từ slide nguồn!");
          } else if (fresh.scriptStatus === "FAILED") {
            setError(fresh.scriptError || "Sinh kịch bản từ slide thất bại.");
          }
          router.refresh();
        }
      } catch {
        // Bỏ qua lỗi mạng thoáng qua
      }
    };

    const timer = setInterval(poll, 3000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [scriptStatus, microContent.id, sid, router]);

  // Polling when processing video
  useEffect(() => {
    if (microContent.videoStatus === "PROCESSING" || microContent.videoStatus === "UPLOADING") {
      const timer = setInterval(() => {
        router.refresh();
      }, 4000);
      return () => clearInterval(timer);
    }
  }, [microContent.videoStatus, router]);

  // Clean up audio & Manim video preview blobs on unmount
  useEffect(() => {
    const urlsMap = manimPreviewUrlsRef.current;
    return () => {
      if (audioPreviewRef.current) {
        audioPreviewRef.current.pause();
        audioPreviewRef.current = null;
      }
      Object.values(urlsMap).forEach((url) => {
        try {
          URL.revokeObjectURL(url);
        } catch {}
      });
    };
  }, []);

  const parseArrayText = (raw: string): number[] | null => {
    const arr = raw
      .split(",")
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !Number.isNaN(n));
    return arr.length >= 3 && arr.length <= 8 ? arr : null;
  };

  const closeManimPreview = (idx: number) => {
    const prevUrl = manimPreviewUrlsRef.current[idx];
    if (prevUrl) {
      try {
        URL.revokeObjectURL(prevUrl);
      } catch {}
      delete manimPreviewUrlsRef.current[idx];
    }
    setManimPreviews((prev) => {
      const next = { ...prev };
      delete next[idx];
      return next;
    });
  };

  const handlePreviewManimScene = async (
    idx: number,
    scene: Scene,
    options?: { forceRegenerate?: boolean },
  ) => {
    const visualMode = scene.visual_mode || "SLIDE_STATIC";
    if (visualMode === "SLIDE_STATIC") return;
    const forceRegenerate = Boolean(options?.forceRegenerate);

    const draftText = arrayDrafts[idx];
    const parsedDraft = typeof draftText === "string" ? parseArrayText(draftText) : null;
    const effectiveParams = {
      theme: "warm" as const,
      fast_forward: true,
      sync_steps: true,
      ...(scene.manim_params || {}),
      ...(parsedDraft ? { array: parsedDraft } : {}),
      pace: scene.manim_params?.pace ?? 1.0,
    };
    if (parsedDraft) {
      updateScene(idx, { manim_params: effectiveParams });
    }

    setManimPreviews((prev) => ({
      ...prev,
      [idx]: {
        ...prev[idx],
        loading: true,
        error: undefined,
        errorCategory: undefined,
      },
    }));

    try {
      const lessonTopic = (microContent.title || script?.topic || "").trim();
      const res = await fetch(`/api/videos/manim-preview?sid=${encodeURIComponent(sid)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visual_mode: visualMode,
          lesson_topic: lessonTopic || undefined,
          title: scene.title || `Cảnh ${idx + 1}`,
          bullets: scene.bullets || [],
          narration: scene.narration || "",
          manim_template: visualMode === "MANIM_TEMPLATE" ? scene.manim_template || "insertion_sort" : undefined,
          manim_params: visualMode === "MANIM_TEMPLATE" ? effectiveParams : undefined,
          manim_source_code: forceRegenerate ? undefined : scene.manim_source_code || undefined,
          target_duration_seconds: 22,
          voice: scene.voice || selectedVoice,
          no_cache: forceRegenerate,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.video_base64) {
        setManimPreviews((prev) => ({
          ...prev,
          [idx]: {
            loading: false,
            error: data.error || "Không thể render cảnh Manim xem trước.",
            errorCategory: data.error_category,
            attempts: data.attempts,
            sourceCode: data.source_code,
          },
        }));
        return;
      }

      const binStr = atob(data.video_base64);
      const bytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i++) {
        bytes[i] = binStr.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: data.mime_type || "video/mp4" });
      const objectUrl = URL.createObjectURL(blob);

      const oldUrl = manimPreviewUrlsRef.current[idx];
      if (oldUrl) {
        try {
          URL.revokeObjectURL(oldUrl);
        } catch {}
      }
      manimPreviewUrlsRef.current[idx] = objectUrl;

      setManimPreviews((prev) => ({
        ...prev,
        [idx]: {
          loading: false,
          videoUrl: objectUrl,
          duration: typeof data.duration === "number" ? data.duration : null,
          sizeBytes: typeof data.size_bytes === "number" ? data.size_bytes : undefined,
          tierUsed: data.tier_used,
          attempts: data.attempts,
          sourceCode: data.source_code,
          cached: Boolean(data.cached),
        },
      }));

      // Khóa đúng mã nguồn Manim AI đã xem trước vào cảnh để khi dựng video render đúng bản này ở 720p25
      if (visualMode === "MANIM_AUTO" && typeof data.source_code === "string" && data.source_code.trim()) {
        const contentHash = computeSceneContentHash(lessonTopic, scene, selectedVoice);
        updateScene(idx, {
          manim_source_code: data.source_code,
          manim_source_hash: contentHash,
        });
      }
    } catch (err) {
      setManimPreviews((prev) => ({
        ...prev,
        [idx]: {
          loading: false,
          error:
            err instanceof Error
              ? err.message
              : "Lỗi kết nối khi render cảnh Manim xem trước.",
        },
      }));
    }
  };

  const handleVoiceChange = (voiceId: string) => {
    setSelectedVoice(voiceId);
    if (script) {
      setScript({ ...script, voice: voiceId });
    }
  };

  const handlePreviewVoice = async (voiceId: string, sampleText: string) => {
    if (previewingVoice === voiceId) {
      if (audioPreviewRef.current) {
        audioPreviewRef.current.pause();
      }
      setPreviewingVoice(null);
      return;
    }

    setPreviewLoading(voiceId);
    setError(null);

    try {
      const res = await fetch(`/api/videos/tts-preview?sid=${encodeURIComponent(sid)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ voice: voiceId, text: sampleText }),
      });

      const data = await res.json();
      if (!res.ok || !data.audio_base64) {
        throw new Error(data.error || "Không thể tải giọng đọc nghe thử.");
      }

      if (audioPreviewRef.current) {
        audioPreviewRef.current.pause();
      }

      const audioUrl = `data:audio/mpeg;base64,${data.audio_base64}`;
      setCurrentAudioSrc(audioUrl);

      const audio = new Audio(audioUrl);
      audio.volume = 1.0;
      audioPreviewRef.current = audio;

      audio.onended = () => {
        setPreviewingVoice(null);
      };
      audio.onerror = (e) => {
        console.error("Audio playback error:", e);
        setPreviewingVoice(null);
      };

      setPreviewingVoice(voiceId);
      try {
        await audio.play();
      } catch (playErr) {
        console.warn("audio.play() prevented by browser policy:", playErr);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đã có lỗi khi phát giọng nghe thử.");
      setPreviewingVoice(null);
    } finally {
      setPreviewLoading(null);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 500 * 1024 * 1024) {
      setError("File quá lớn. Kích thước tối đa là 500 MB.");
      return;
    }

    setUploading(true);
    setUploadProgress(10);
    setError(null);

    try {
      let durationMs = 0;
      try {
        const videoElement = document.createElement("video");
        videoElement.preload = "metadata";
        videoElement.src = URL.createObjectURL(file);
        await new Promise((resolve) => {
          videoElement.onloadedmetadata = () => {
            durationMs = Math.round(videoElement.duration * 1000);
            resolve(true);
          };
          videoElement.onerror = () => resolve(false);
        });
      } catch {
        durationMs = 0;
      }

      setUploadProgress(30);

      const formData = new FormData();
      formData.append("file", file);
      formData.append("durationMs", String(durationMs));

      const res = await fetch(
        `/api/micro-content/${microContent.id}/upload?sid=${encodeURIComponent(sid)}`,
        {
          method: "POST",
          body: formData,
        },
      );

      setUploadProgress(90);

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Tải video lên thất bại");
      }

      setUploadProgress(100);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đã có lỗi xảy ra");
    } finally {
      setUploading(false);
    }
  };

  const handleAttachVideo = async (asset: VideoAsset) => {
    try {
      const res = await fetch(`/api/videos/attach?sid=${encodeURIComponent(sid)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          microContentId: microContent.id,
          assetId: asset.asset_id,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể gắn video vào bài giảng.");
      }
      setSaveSuccessMessage(`Đã gắn video "${asset.title}" vào bài học thành công.`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đã có lỗi xảy ra.");
    }
  };

  const handleAttachYoutube = async (payload: YoutubeAttachPayload) => {
    setError(null);
    setSaveSuccessMessage(null);
    try {
      const res = await fetch(`/api/videos/youtube-attach?sid=${encodeURIComponent(sid)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          microContentId: microContent.id,
          ...payload,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể gắn video YouTube vào bài giảng.");
      }
      setSaveSuccessMessage(
        `Đã gắn video YouTube "${payload.title}" vào bài học thành công.`,
      );
      router.refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Đã có lỗi xảy ra.";
      setError(msg);
      throw err;
    }
  };

  const handleGenerateScript = async () => {
    if (!microContent.sourceDocumentId) {
      setError(
        "Bài học chưa gắn bộ slide nguồn. Hãy quay lại danh sách Micro Content để tạo từ bộ slide hoặc dùng tab Tải PDF.",
      );
      return;
    }
    setGeneratingScript(true);
    setScriptStatus("GENERATING");
    setScriptError(null);
    setError(null);
    setSaveSuccessMessage(null);

    try {
      const res = await fetch(
        `/api/micro-content/${microContent.id}/ai?sid=${encodeURIComponent(sid)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "request_script",
            prompt: prompt.trim() || undefined,
            options: { voice: selectedVoice },
          }),
        },
      );

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Sinh kịch bản thất bại.");
      }

      setSaveSuccessMessage("Đã gửi yêu cầu sinh kịch bản từ slide nguồn...");
      router.refresh();
    } catch (err) {
      setGeneratingScript(false);
      setScriptStatus("FAILED");
      setError(err instanceof Error ? err.message : "Đã có lỗi khi sinh kịch bản.");
    }
  };

  const handleExtractPdf = async () => {
    if (!pdfFile) {
      setError("Vui lòng chọn file PDF bài giảng / slide.");
      return;
    }
    setExtractingPdf(true);
    setError(null);
    setSaveSuccessMessage(null);

    try {
      const formData = new FormData();
      formData.append("file", pdfFile);
      formData.append("startPage", String(startPage));
      formData.append("endPage", String(endPage));
      formData.append("targetScenes", String(targetScenes));
      formData.append("topic", pdfFile.name.replace(/\.pdf$/i, ""));

      const res = await fetch(`/api/videos/script-from-pdf?sid=${encodeURIComponent(sid)}`, {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể trích xuất kịch bản từ file PDF.");
      }

      if (data.scenes && data.scenes.length > 0) {
        const newScript: Script = {
          language: "vi",
          topic: pdfFile.name.replace(/\.pdf$/i, ""),
          voice: selectedVoice,
          scenes: data.scenes,
        };
        setScript(newScript);
        setSaveSuccessMessage(
          `Đã trích xuất thành công ${data.scenes.length} cảnh từ file PDF "${pdfFile.name}"! Giảng viên hãy duyệt và chỉnh sửa bên dưới trước khi render video AI.`,
        );

        // Tự động lưu kịch bản này vào microContent
        try {
          await fetch(`/api/micro-content/${microContent.id}/ai?sid=${encodeURIComponent(sid)}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "save_script",
              script: newScript,
            }),
          });
        } catch {
          // Ignored
        }

        setTimeout(() => {
          scriptEditorRef.current?.scrollIntoView({ behavior: "smooth" });
        }, 150);
      } else {
        throw new Error("Không tìm thấy nội dung cảnh nào từ file PDF.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đã có lỗi khi trích xuất PDF.");
    } finally {
      setExtractingPdf(false);
    }
  };

  const handleSaveScript = async () => {
    if (!script || !script.scenes || script.scenes.length === 0) {
      setError("Kịch bản phải có ít nhất 1 cảnh.");
      return;
    }
    setSavingScript(true);
    setError(null);
    setSaveSuccessMessage(null);

    try {
      const scriptToSave = {
        ...script,
        topic: script.topic || microContent.title,
        voice: selectedVoice,
      };

      const res = await fetch(
        `/api/micro-content/${microContent.id}/ai?sid=${encodeURIComponent(sid)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "save_script",
            script: scriptToSave,
          }),
        },
      );

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Lưu kịch bản thất bại.");
      }

      setSaveSuccessMessage("Đã lưu kịch bản và cấu hình giọng đọc thành công.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đã có lỗi khi lưu kịch bản.");
    } finally {
      setSavingScript(false);
    }
  };

  const sceneWithDraftParams = (idx: number, s: Scene): Scene => {
    const draftText = arrayDrafts[idx];
    const parsedDraft = typeof draftText === "string" ? parseArrayText(draftText) : null;
    if (!parsedDraft) return s;
    return {
      ...s,
      manim_params: {
        ...(s.manim_params || {}),
        array: parsedDraft,
      },
    };
  };

  const handleSuggestAllCheckpoints = async () => {
    if (!script || !script.scenes || script.scenes.length < 2) {
      setError("Kịch bản cần ít nhất 2 cảnh để gợi ý điểm dừng dự đoán.");
      return;
    }
    setSuggestingAllCheckpoints(true);
    setError(null);
    setSaveSuccessMessage(null);
    try {
      const preparedScenes = script.scenes.map((s, idx) => sceneWithDraftParams(idx, s));
      const res = await fetch(`/api/videos/suggest-checkpoint?sid=${encodeURIComponent(sid)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "script",
          topic: microContent.title,
          max_checkpoints: 2,
          voice: selectedVoice,
          scenes: preparedScenes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Không thể gợi ý điểm dừng dự đoán.");
      }
      const list = Array.isArray(data.checkpoints)
        ? (data.checkpoints as Array<{ scene_index: number; checkpoint: SceneCheckpoint }>)
        : [];
      if (list.length === 0) {
        setSaveSuccessMessage("AI chưa chọn được cảnh phù hợp; bạn có thể bật thủ công hoặc bấm gợi ý ở từng cảnh.");
        return;
      }
      setScript((prev) => {
        if (!prev) return prev;
        const nextScenes = [...prev.scenes];
        for (const item of list) {
          if (item.scene_index >= 0 && item.scene_index < nextScenes.length && item.checkpoint) {
            nextScenes[item.scene_index] = {
              ...nextScenes[item.scene_index],
              checkpoint: item.checkpoint,
            };
          }
        }
        return { ...prev, scenes: nextScenes };
      });
      setSaveSuccessMessage(
        `Đã gợi ý ${list.length} điểm dừng dự đoán ở cảnh ${list.map((c) => c.scene_index + 1).join(", ")}. ` +
          (microContent.videoStatus === "READY"
            ? 'Hãy kiểm tra nhanh và bấm "Lưu kịch bản" (không cần render lại MP4).'
            : 'Hãy kiểm tra nhanh và bấm "Lưu kịch bản".'),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đã có lỗi khi gợi ý điểm dừng dự đoán.");
    } finally {
      setSuggestingAllCheckpoints(false);
    }
  };

  const handleSuggestSceneCheckpoint = async (idx: number) => {
    if (!script || !script.scenes[idx]) return;
    setSuggestingSceneCheckpoint((prev) => ({ ...prev, [idx]: true }));
    setError(null);
    setSaveSuccessMessage(null);
    try {
      const prepared = sceneWithDraftParams(idx, script.scenes[idx]);
      const res = await fetch(`/api/videos/suggest-checkpoint?sid=${encodeURIComponent(sid)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "scene",
          topic: microContent.title,
          scene_index: idx,
          voice: prepared.voice || selectedVoice,
          scene: prepared,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.checkpoint) {
        throw new Error(data.error || "Không thể gợi ý điểm dừng cho cảnh này.");
      }
      updateScene(idx, { checkpoint: data.checkpoint as SceneCheckpoint });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đã có lỗi khi gợi ý điểm dừng cho cảnh này.");
    } finally {
      setSuggestingSceneCheckpoint((prev) => ({ ...prev, [idx]: false }));
    }
  };

  const handleRequestRender = async () => {
    setRenderingVideo(true);
    setError(null);
    setSaveSuccessMessage(null);

    try {
      // Đảm bảo kịch bản đã lưu kèm voice mới nhất trước khi render
      if (script) {
        await fetch(
          `/api/micro-content/${microContent.id}/ai?sid=${encodeURIComponent(sid)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "save_script",
              script: {
                ...script,
                topic: script.topic || microContent.title,
                voice: selectedVoice,
              },
            }),
          },
        );
      }

      const res = await fetch(
        `/api/micro-content/${microContent.id}/ai?sid=${encodeURIComponent(sid)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "request_render",
            allowFlagged: confirmFlagged,
          }),
        },
      );

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Yêu cầu render video thất bại.");
      }

      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Đã có lỗi khi gửi yêu cầu render.");
    } finally {
      setRenderingVideo(false);
    }
  };

  const updateScene = (idx: number, updated: Partial<Scene>) => {
    if (!script) return;
    const newScenes = [...script.scenes];
    newScenes[idx] = { ...newScenes[idx], ...updated };
    setScript({ ...script, scenes: newScenes });
  };

  const deleteScene = (idx: number) => {
    if (!script || script.scenes.length <= 1) return;
    const newScenes = script.scenes.filter((_, i) => i !== idx);
    setScript({ ...script, scenes: newScenes });
  };

  const addScene = () => {
    if (!script) return;
    const newScenes = [
      ...script.scenes,
      {
        title: `Cảnh ${script.scenes.length + 1}`,
        bullets: ["Ý chính cần nhấn mạnh"],
        narration: "Lời giảng giải chi tiết cho cảnh này.",
      },
    ];
    setScript({ ...script, scenes: newScenes });
  };

  const flaggedCount =
    script?.scenes?.filter((s) => s.check?.status === "FLAGGED").length ?? 0;

  const previewTimeline: PreviewTimelineItem[] = (microContent.sceneTimeline ?? [])
    .map((sc) => {
      const liveCp = script?.scenes?.[sc.scene_index]?.checkpoint;
      return {
        ...sc,
        checkpoint: liveCp ?? sc.checkpoint,
      };
    })
    .sort((a, b) => a.start_ms - b.start_ms);
  const checkpointScenes = previewTimeline.filter((sc) => Boolean(sc.checkpoint));

  const handlePreviewSeeking = () => {
    previewSeekingRef.current = true;
  };

  const handlePreviewSeeked = () => {
    previewSeekingRef.current = false;
    const video = previewVideoRef.current;
    if (!video) return;
    const posMs = Math.round(video.currentTime * 1000);
    for (const sc of previewTimeline) {
      if (sc.checkpoint && posMs < sc.end_ms - 1500) {
        previewDismissedRef.current.delete(sc.scene_index);
      }
    }
  };

  const handlePreviewTimeUpdate = () => {
    const video = previewVideoRef.current;
    if (!video || video.paused || video.ended || previewSeekingRef.current || previewCheckpoint) {
      return;
    }
    const posMs = Math.round(video.currentTime * 1000);
    const hit = previewTimeline.find(
      (sc) =>
        sc.checkpoint &&
        !previewDismissedRef.current.has(sc.scene_index) &&
        posMs >= Math.max(400, sc.end_ms - 350) &&
        posMs <= sc.end_ms + 900,
    );
    if (hit) {
      video.pause();
      setPreviewSelectedOpt(null);
      setPreviewCheckpoint(hit);
    }
  };

  const handleQuickTestCheckpoint = (sc: PreviewTimelineItem) => {
    const video = previewVideoRef.current;
    if (!video) return;
    previewDismissedRef.current.delete(sc.scene_index);
    setPreviewCheckpoint(null);
    setPreviewSelectedOpt(null);
    video.currentTime = Math.max(0, (sc.end_ms - 2000) / 1000);
    void video.play().catch(() => undefined);
  };

  const handleResumePreviewCheckpoint = (sc: PreviewTimelineItem) => {
    previewDismissedRef.current.add(sc.scene_index);
    setPreviewCheckpoint(null);
    setPreviewSelectedOpt(null);
    const video = previewVideoRef.current;
    if (!video) return;
    if (video.currentTime * 1000 < sc.end_ms) {
      const targetSec = Math.min(
        Math.max(0, (sc.end_ms + 180) / 1000),
        Number.isFinite(video.duration) && video.duration > 0
          ? Math.max(0, video.duration - 0.1)
          : (sc.end_ms + 180) / 1000,
      );
      video.currentTime = targetSec;
    }
    void video.play().catch(() => undefined);
  };

  return (
    <div className="space-y-6">
      {/* Video Preview nếu đã sẵn sàng */}
      {microContent.videoStatus === "READY" && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="text-base font-semibold text-slate-900">Xem thử Video đã sẵn sàng</h3>
            <a
              href={`/learn/micro-content/${microContent.id}?sid=${encodeURIComponent(sid)}`}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-100"
            >
              👁 Mở giao diện học viên ↗
            </a>
          </div>
          <div className="relative overflow-hidden rounded-lg bg-black aspect-video max-w-2xl">
            {microContent.videoSource === "YOUTUBE" && microContent.youtubeEmbedUrl ? (
              <iframe
                src={microContent.youtubeEmbedUrl}
                title={microContent.title || "Video YouTube"}
                className="w-full h-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            ) : (
              <video
                ref={previewVideoRef}
                controls
                onSeeking={handlePreviewSeeking}
                onSeeked={handlePreviewSeeked}
                onTimeUpdate={handlePreviewTimeUpdate}
                className="w-full h-full"
                src={`/api/micro-content/${microContent.id}/video?sid=${encodeURIComponent(sid)}`}
              >
                {microContent.hasSubtitles && (
                  <track
                    kind="subtitles"
                    src={`/api/micro-content/${microContent.id}/subtitles?sid=${encodeURIComponent(sid)}`}
                    srcLang="vi"
                    label="Tiếng Việt"
                    default
                  />
                )}
                Trình duyệt của bạn không hỗ trợ thẻ video.
              </video>
            )}

            {previewCheckpoint?.checkpoint && (
              <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-xs">
                <div className="w-full max-w-md rounded-xl border border-amber-300/60 bg-white p-4 text-slate-900 shadow-2xl space-y-2.5 max-h-full overflow-y-auto">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                      💡 Điểm dừng dự đoán · Cảnh {previewCheckpoint.scene_index + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleResumePreviewCheckpoint(previewCheckpoint)}
                      className="text-xs font-medium text-slate-400 hover:text-slate-600"
                    >
                      Bỏ qua →
                    </button>
                  </div>
                  <p className="text-sm font-semibold leading-snug text-slate-900">
                    {previewCheckpoint.checkpoint.question}
                  </p>
                  <div className="space-y-1.5">
                    {previewCheckpoint.checkpoint.options.map((opt, optIdx) => {
                      const answered = previewSelectedOpt !== null;
                      const isPicked = previewSelectedOpt === optIdx;
                      const isRight = optIdx === previewCheckpoint.checkpoint!.correct_index;
                      let btnCls =
                        "w-full rounded-lg border px-3 py-1.5 text-left text-xs transition ";
                      if (!answered) {
                        btnCls +=
                          "border-slate-200 bg-slate-50 hover:border-amber-400 hover:bg-amber-50 text-slate-800";
                      } else if (isRight) {
                        btnCls += "border-emerald-500 bg-emerald-50 font-semibold text-emerald-900";
                      } else if (isPicked) {
                        btnCls += "border-amber-400 bg-amber-50 text-amber-900";
                      } else {
                        btnCls += "border-slate-200 bg-slate-50/50 text-slate-400";
                      }
                      return (
                        <button
                          key={optIdx}
                          type="button"
                          onClick={() => setPreviewSelectedOpt(optIdx)}
                          className={btnCls}
                        >
                          <span className="font-bold mr-1.5">
                            {String.fromCharCode(65 + optIdx)}.
                          </span>
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                  {previewSelectedOpt !== null && (
                    <div
                      className={`rounded-lg p-2 text-xs ${
                        previewSelectedOpt === previewCheckpoint.checkpoint.correct_index
                          ? "bg-emerald-50 text-emerald-900 border border-emerald-200"
                          : "bg-amber-50 text-amber-950 border border-amber-200"
                      }`}
                    >
                      <p className="font-semibold">
                        {previewSelectedOpt === previewCheckpoint.checkpoint.correct_index
                          ? "✓ Chính xác!"
                          : "💡 Chưa đúng như đáp án dự kiến."}
                      </p>
                      {previewCheckpoint.checkpoint.explanation && (
                        <p className="mt-0.5 text-[11px] leading-relaxed">
                          {previewCheckpoint.checkpoint.explanation}
                        </p>
                      )}
                    </div>
                  )}
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => handleResumePreviewCheckpoint(previewCheckpoint)}
                      className="rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
                    >
                      {previewSelectedOpt !== null ? "Tiếp tục xem →" : "Xem tiếp"}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
          {microContent.videoSource !== "YOUTUBE" && checkpointScenes.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-amber-900">
                💡 Test nhanh điểm dừng (tua tới 2s trước khi bật):
              </span>
              {checkpointScenes.map((sc) => (
                <button
                  key={sc.scene_index}
                  type="button"
                  onClick={() => handleQuickTestCheckpoint(sc)}
                  className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-900 hover:bg-amber-100"
                >
                  Cảnh {sc.scene_index + 1} ({formatDuration(sc.end_ms)})
                </button>
              ))}
            </div>
          )}
          {microContent.videoSource === "YOUTUBE" && microContent.youtubeEmbedUrl ? (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                YouTube
              </span>
              {microContent.youtubeChannelTitle && (
                <span>Kênh: {microContent.youtubeChannelTitle} ·</span>
              )}
              <span>Thời lượng: {formatDuration(microContent.videoDurationMs)}</span>
              {(microContent.youtubeStartSec !== null || microContent.youtubeEndSec !== null) && (
                <span>
                  · Đoạn phát: {microContent.youtubeStartSec ?? 0}s –{" "}
                  {microContent.youtubeEndSec !== null ? `${microContent.youtubeEndSec}s` : "hết"}
                </span>
              )}
              {microContent.youtubeWatchUrl && (
                <a
                  href={microContent.youtubeWatchUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-sky-600 hover:underline font-medium"
                >
                  Mở trên YouTube ↗
                </a>
              )}
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-500">
              Thời lượng: {formatDuration(microContent.videoDurationMs)} · Tua video hoạt động mượt mà qua HTTP Range Stream
              {microContent.hasSubtitles
                ? ` · Phụ đề WebVTT (${microContent.sceneTimeline?.length ?? 0} cảnh).`
                : "."}
            </p>
          )}
        </div>
      )}

      {/* Trạng thái Video hiện tại */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h3 className="text-base font-semibold text-slate-900">Trạng thái Video</h3>
        <div className="mt-3 flex items-center gap-3">
          <span
            className={`inline-block h-3 w-3 rounded-full ${
              microContent.videoStatus === "READY"
                ? "bg-emerald-500"
                : microContent.videoStatus === "PROCESSING" ||
                  microContent.videoStatus === "UPLOADING"
                ? "bg-amber-500 animate-pulse"
                : microContent.videoStatus === "FAILED"
                ? "bg-rose-500"
                : "bg-slate-300"
            }`}
          />
          <span className="text-sm font-medium text-slate-700">
            {microContent.videoStatus === "READY"
              ? `Đã sẵn sàng (${formatDuration(microContent.videoDurationMs)})`
              : microContent.videoStatus === "PROCESSING"
              ? "Đang xử lý/render video bằng AI (Vui lòng đợi vài phút)..."
              : microContent.videoStatus === "UPLOADING"
              ? "Đang tải file lên..."
              : microContent.videoStatus === "FAILED"
              ? "Xử lý video thất bại"
              : "Chưa có video"}
          </span>
        </div>
        {microContent.videoError && (
          <div
            className={`mt-3 rounded-lg p-3 text-xs border ${
              microContent.videoStatus === "READY" &&
              microContent.videoError.startsWith("FLAGGED")
                ? "bg-amber-50 text-amber-900 border-amber-300"
                : "bg-rose-50 text-rose-700 border-rose-200"
            }`}
          >
            {microContent.videoStatus === "READY" &&
              microContent.videoError.startsWith("FLAGGED") && (
                <span className="mr-1.5 inline-block rounded bg-amber-200 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-950">
                  FLAGGED
                </span>
              )}
            {microContent.videoStatus === "READY" &&
            microContent.videoError.startsWith("FLAGGED")
              ? microContent.videoError.replace(/^FLAGGED\s*/i, "")
              : microContent.videoError}
          </div>
        )}
      </div>

      {/* Thẻ Chế độ nguồn Video */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex gap-4 border-b border-slate-100 pb-4">
          <button
            type="button"
            onClick={() => setSource("UPLOAD")}
            className={`pb-2 text-sm font-medium transition ${
              source === "UPLOAD"
                ? "border-b-2 border-sky-600 text-sky-600 font-semibold"
                : "text-slate-500 hover:text-slate-700"
            }`}
          >
            Tải lên video (MP4 / WebM)
          </button>
          <button
            type="button"
            onClick={() => setSource("AI")}
            className={`pb-2 text-sm font-medium transition ${
              source === "AI"
                ? "border-b-2 border-sky-600 text-sky-600 font-semibold"
                : "text-slate-500 hover:text-slate-700"
            }`}
          >
            ✨ Tạo video bằng AI (Slide + PDF + Giọng đọc)
          </button>
          <button
            type="button"
            onClick={() => setSource("LIBRARY")}
            className={`pb-2 text-sm font-medium transition ${
              source === "LIBRARY"
                ? "border-b-2 border-indigo-600 text-indigo-600 font-semibold"
                : "text-slate-500 hover:text-slate-700"
            }`}
          >
            📚 Chọn từ Kho học liệu & YouTube
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700 border border-rose-200">
            {error}
          </div>
        )}
        {saveSuccessMessage && (
          <div className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700 border border-emerald-200">
            {saveSuccessMessage}
          </div>
        )}

        {source === "UPLOAD" && (
          <div className="mt-6 space-y-4">
            <div className="rounded-xl border-2 border-dashed border-slate-300 p-8 text-center hover:border-slate-400">
              <p className="text-sm font-medium text-slate-700">
                Kéo thả file video vào đây hoặc chọn từ máy tính
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Định dạng hỗ trợ: MP4, WebM (H.264/AAC khuyến nghị). Dung lượng tối đa: 500 MB.
              </p>

              <input
                ref={fileInputRef}
                type="file"
                accept="video/mp4,video/webm"
                onChange={handleFileChange}
                disabled={uploading}
                className="hidden"
              />

              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="mt-4 inline-block rounded-lg bg-sky-600 px-5 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
              >
                {uploading ? `Đang tải lên (${uploadProgress}%)...` : "Chọn file video để tải"}
              </button>

              {uploading && (
                <div className="mt-4 w-full bg-slate-100 rounded-full h-2.5 max-w-md mx-auto overflow-hidden">
                  <div
                    className="bg-sky-600 h-2.5 rounded-full transition-all duration-300"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {source === "AI" && (
          <div className="mt-6 space-y-6">
            {/* Lựa chọn giọng đọc AI (TTS) */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 uppercase tracking-wide flex items-center gap-2">
                    <span>🎙️</span> Giọng đọc giảng bài AI (TTS)
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Chọn giọng đọc phù hợp cho bài giảng. Bạn có thể bấm nút &quot;Nghe thử&quot; để cảm nhận ngữ điệu trước khi dựng video.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
                {AVAILABLE_VOICES.map((v) => {
                  const isSelected = selectedVoice === v.id;
                  const isPlaying = previewingVoice === v.id;
                  const isLoading = previewLoading === v.id;

                  return (
                    <div
                      key={v.id}
                      onClick={() => handleVoiceChange(v.id)}
                      className={`relative cursor-pointer rounded-xl border p-4 transition text-left flex flex-col justify-between ${
                        isSelected
                          ? "border-sky-600 bg-sky-50/50 shadow-sm ring-1 ring-sky-600"
                          : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60"
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                            {v.name}
                            <span className="text-[11px] font-normal text-slate-500">
                              ({v.gender} · {v.lang})
                            </span>
                          </span>
                          {v.badge && (
                            <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-700">
                              {v.badge}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                          {v.desc}
                        </p>
                      </div>

                      <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handlePreviewVoice(v.id, v.sampleText);
                          }}
                          disabled={isLoading}
                          className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                            isPlaying
                              ? "bg-rose-50 text-rose-600 border border-rose-200"
                              : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                          }`}
                        >
                          {isLoading ? (
                            <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-slate-500 border-r-transparent" />
                          ) : isPlaying ? (
                            <>
                              <span className="inline-block h-2 w-2 rounded-full bg-rose-500 animate-ping" />
                              <span>Đang phát</span>
                            </>
                          ) : (
                            <>
                              <span>▶</span>
                              <span>Nghe thử</span>
                            </>
                          )}
                        </button>

                        <div className="flex items-center gap-1">
                          <input
                            type="radio"
                            name="selectedVoice"
                            checked={isSelected}
                            onChange={() => handleVoiceChange(v.id)}
                            className="h-4 w-4 text-sky-600 focus:ring-sky-500"
                          />
                          <span className="text-xs font-medium text-slate-600">
                            {isSelected ? "Đã chọn" : "Chọn"}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600 leading-relaxed">
                Ngôn ngữ đầu ra theo giọng đọc đang chọn:{" "}
                <span className="font-semibold text-slate-900">
                  {selectedVoice.toLowerCase().startsWith("en") ? "English (Tiếng Anh)" : "Tiếng Việt"}
                </span>
                . Khi đổi ngôn ngữ giọng đọc, hãy bấm tạo lại kịch bản và xem trước lại cảnh Manim để đồng bộ hoàn toàn.
              </div>

              {/* Thanh điều khiển phát âm thanh trực quan */}
              {currentAudioSrc && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-sky-50/80 p-3.5 border border-sky-200 shadow-sm animate-fade-in">
                  <div className="flex items-center gap-2.5">
                    <span className="relative flex h-3 w-3">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-3 w-3 bg-sky-600"></span>
                    </span>
                    <div>
                      <p className="text-xs font-bold text-sky-950">
                        Đang phát thử giọng: {AVAILABLE_VOICES.find((v) => v.id === previewingVoice)?.name || selectedVoice}
                      </p>
                      <p className="text-[11px] text-sky-700">
                        {AVAILABLE_VOICES.find((v) => v.id === (previewingVoice || selectedVoice))?.desc}
                      </p>
                    </div>
                  </div>
                  <audio
                    key={currentAudioSrc}
                    controls
                    autoPlay
                    src={currentAudioSrc}
                    className="h-9 w-full sm:w-72"
                    onEnded={() => setPreviewingVoice(null)}
                  />
                </div>
              )}
            </div>

            {/* Giai đoạn 1: Lựa chọn cách tạo kịch bản */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <span className="text-xs font-bold uppercase tracking-wide text-slate-800">
                  Giai đoạn 1: Nạp nội dung kịch bản
                </span>
                <div className="flex flex-wrap gap-2">
                  {microContent.sourceDocumentId && (
                    <button
                      type="button"
                      onClick={() => setAiMode("SLIDE")}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                        aiMode === "SLIDE"
                          ? "bg-sky-600 text-white shadow-sm"
                          : "bg-white text-slate-600 border border-slate-300 hover:bg-slate-100"
                      }`}
                    >
                      📚 Slide nguồn của bài
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setAiMode("PDF")}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      aiMode === "PDF"
                        ? "bg-sky-600 text-white shadow-sm"
                        : "bg-white text-slate-600 border border-slate-300 hover:bg-slate-100"
                    }`}
                  >
                    📄 Tải file PDF khác
                  </button>
                  <button
                    type="button"
                    onClick={() => setAiMode("PROMPT")}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      aiMode === "PROMPT"
                        ? "bg-sky-600 text-white shadow-sm"
                        : "bg-white text-slate-600 border border-slate-300 hover:bg-slate-100"
                    }`}
                  >
                    💡 Yêu cầu bổ sung
                  </button>
                </div>
              </div>

              {aiMode === "SLIDE" && microContent.sourceDocumentId ? (
                <div className="space-y-3 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-sky-200 bg-white p-4">
                    <div className="space-y-1 text-xs">
                      <p className="font-semibold text-slate-900">
                        {microContent.sourceDocumentTitle || "Bộ slide bài giảng"}
                      </p>
                      <p className="text-slate-600">
                        Dải trang nguồn:{" "}
                        <strong>
                          Trang {microContent.sourcePageFrom || 1}–{microContent.sourcePageTo || microContent.sourcePageFrom || 1}
                        </strong>
                        {microContent.sourceDocumentTotalPages
                          ? ` / ${microContent.sourceDocumentTotalPages} trang`
                          : ""}
                        {microContent.loCode ? ` · LO chính: ${microContent.loCode}` : ""}
                        {microContent.lowText && (
                          <span className="ml-2 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800">
                            Ít chữ
                          </span>
                        )}
                      </p>
                      <div className="pt-1">
                        <input
                          type="text"
                          value={prompt}
                          onChange={(e) => setPrompt(e.target.value)}
                          placeholder="Yêu cầu bổ sung cho AI (không bắt buộc), ví dụ: Nhấn mạnh ví dụ thực tế..."
                          className="w-full min-w-[260px] rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 focus:border-sky-500 focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <a
                        href={`/api/documents/${microContent.sourceDocumentId}/file?sid=${encodeURIComponent(
                          sid,
                        )}#page=${microContent.sourcePageFrom || 1}`}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-sky-700 hover:bg-sky-50"
                      >
                        Mở trang slide ↗
                      </a>
                      <button
                        type="button"
                        onClick={handleGenerateScript}
                        disabled={generatingScript || scriptStatus === "GENERATING"}
                        className="rounded-lg bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
                      >
                        {generatingScript || scriptStatus === "GENERATING"
                          ? "Đang sinh kịch bản..."
                          : script
                          ? "Sinh lại kịch bản"
                          : "Sinh kịch bản"}
                      </button>
                    </div>
                  </div>
                  {scriptStatus === "GENERATING" && (
                    <div className="flex items-center gap-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800">
                      <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-amber-600 border-r-transparent" />
                      AI đang phân tích đúng dải trang slide nguồn, viết lời giảng và kiểm chứng độ bám nguồn...
                    </div>
                  )}
                  {scriptStatus === "FAILED" && scriptError && (
                    <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-800">
                      Sinh kịch bản gặp lỗi: {scriptError}
                    </div>
                  )}
                </div>
              ) : aiMode === "PDF" ? (
                <div className="space-y-4 pt-1">
                  <div className="rounded-lg border-2 border-dashed border-sky-300 bg-sky-50/40 p-6 text-center hover:bg-sky-50/70 transition">
                    <input
                      ref={pdfInputRef}
                      type="file"
                      accept=".pdf,application/pdf"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) setPdfFile(file);
                      }}
                      disabled={extractingPdf}
                      className="hidden"
                    />

                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-slate-800">
                        {pdfFile ? `Đã chọn: ${pdfFile.name} (${(pdfFile.size / (1024 * 1024)).toFixed(2)} MB)` : "Chọn file PDF slide hoặc tài liệu bài giảng"}
                      </p>
                      <p className="text-xs text-slate-500">
                        Hệ thống tự động lọc tiêu đề theo cỡ chữ lớn nhất, loại bỏ Header/Footer rác và chuẩn hóa lời đọc TTS.
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={extractingPdf}
                      onClick={() => pdfInputRef.current?.click()}
                      className="mt-3 inline-block rounded-lg border border-sky-600 bg-white px-4 py-1.5 text-xs font-semibold text-sky-700 hover:bg-sky-50"
                    >
                      {pdfFile ? "Đổi file PDF khác" : "Chọn file PDF"}
                    </button>
                  </div>

                  {/* Tùy chọn Khoảng trang & Số cảnh mục tiêu */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 rounded-lg bg-white p-4 border border-slate-200">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Khoảng trang trích xuất (Slide)
                      </label>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-slate-500">Từ</span>
                        <input
                          type="number"
                          min={1}
                          value={startPage}
                          onChange={(e) => setStartPage(Math.max(1, parseInt(e.target.value) || 1))}
                          className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-xs text-center focus:border-sky-500 focus:outline-none"
                        />
                        <span className="text-xs text-slate-500">Đến</span>
                        <input
                          type="number"
                          min={startPage}
                          value={endPage}
                          onChange={(e) => setEndPage(Math.max(startPage, parseInt(e.target.value) || 20))}
                          className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-xs text-center focus:border-sky-500 focus:outline-none"
                        />
                      </div>
                      <p className="mt-1 text-[11px] text-slate-400">
                        Mặc định đọc 20 trang đầu; giúp tránh bị loãng kiến thức khi slide quá dài.
                      </p>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Số cảnh mục tiêu (Scenes)
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={2}
                          max={10}
                          value={targetScenes}
                          onChange={(e) => setTargetScenes(Math.min(10, Math.max(2, parseInt(e.target.value) || 5)))}
                          className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-xs text-center focus:border-sky-500 focus:outline-none"
                        />
                        <span className="text-xs text-slate-500">cảnh (khuyến nghị: 4 - 6 cảnh)</span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-400">
                        Mỗi cảnh tương ứng với 1 slide và 25-45 giây giảng giải súc tích.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleExtractPdf}
                    disabled={extractingPdf || !pdfFile}
                    className="w-full rounded-lg bg-sky-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50 transition shadow-sm flex items-center justify-center gap-2"
                  >
                    {extractingPdf ? (
                      <>
                        <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-r-transparent" />
                        Đang phân tích cấu trúc PDF và tạo kịch bản...
                      </>
                    ) : (
                      "🪄 Trích xuất kịch bản từ PDF vào Trình duyệt kịch bản"
                    )}
                  </button>
                </div>
              ) : (
                <div className="space-y-3 pt-1">
                  <textarea
                    rows={3}
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="Ví dụ: Giảng giải trực quan thuật toán QuickSort, phân vùng Lomuto và độ phức tạp O(n log n)..."
                    className="w-full rounded-lg border border-slate-300 p-3 text-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-100"
                  />
                  <button
                    type="button"
                    onClick={handleGenerateScript}
                    disabled={generatingScript || scriptStatus === "GENERATING" || !microContent.sourceDocumentId}
                    className="rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
                  >
                    {generatingScript || scriptStatus === "GENERATING"
                      ? "Đang sinh kịch bản..."
                      : "Sinh kịch bản"}
                  </button>
                  {!microContent.sourceDocumentId && (
                    <p className="text-[11px] text-amber-700">
                      Bài học này chưa gắn bộ slide nguồn nên không thể sinh kịch bản AI bám slide; hãy dùng tab &ldquo;Tải file PDF khác&rdquo; hoặc tạo từ bộ slide ở trang danh sách.
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Giai đoạn 2: Xem và chỉnh sửa kịch bản (Human-in-the-loop) */}
            <div ref={scriptEditorRef} className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                    Giai đoạn 2: Duyệt & Chỉnh sửa kịch bản {script?.scenes ? `(${script.scenes.length} cảnh)` : ""}
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Giảng viên có toàn quyền hiệu chỉnh tiêu đề, ý chính và văn phong đọc thành tiếng trước khi xuất video MP4.
                  </p>
                </div>
                {script && script.scenes && script.scenes.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleSuggestAllCheckpoints}
                      disabled={suggestingAllCheckpoints || script.scenes.length < 2}
                      title="Tự động đề xuất 1–2 điểm dừng dự đoán cho các cảnh giữa bài (không cần render lại MP4)"
                      className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                    >
                      {suggestingAllCheckpoints ? "Đang gợi ý điểm dừng..." : "✨ AI gợi ý điểm dừng"}
                    </button>
                    <button
                      type="button"
                      onClick={addScene}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      + Thêm cảnh
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveScript}
                      disabled={savingScript}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      {savingScript ? "Đang lưu..." : "Lưu kịch bản"}
                    </button>
                    <button
                      type="button"
                      onClick={handleRequestRender}
                      disabled={
                        renderingVideo ||
                        microContent.videoStatus === "PROCESSING" ||
                        (flaggedCount > 0 && !confirmFlagged)
                      }
                      className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 shadow-sm"
                    >
                      {microContent.videoStatus === "PROCESSING"
                        ? "Đang render video..."
                        : "Dựng video AI"}
                    </button>
                  </div>
                )}
              </div>

              {flaggedCount > 0 && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 space-y-2">
                  <p className="font-semibold">
                    ⚠ Kịch bản có {flaggedCount} cảnh chưa kiểm chứng được hoàn toàn trên slide nguồn.
                  </p>
                  <p>
                    Vui lòng đối chiếu các cảnh được đánh dấu bên dưới với slide gốc và chỉnh sửa nếu cần trước khi dựng video.
                  </p>
                  <label className="inline-flex items-center gap-2 font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={confirmFlagged}
                      onChange={(e) => setConfirmFlagged(e.target.checked)}
                      className="rounded border-amber-400 text-amber-600"
                    />
                    <span>Tôi đã kiểm tra và vẫn xác nhận dựng video AI</span>
                  </label>
                </div>
              )}

              {script && script.scenes && script.scenes.length > 0 ? (
                <div className="space-y-4">
                  {script.scenes.map((scene, idx) => {
                    const isFlagged = scene.check?.status === "FLAGGED";
                    const isVerified = scene.check?.status === "VERIFIED";
                    return (
                    <div
                      key={idx}
                      className={`rounded-xl border bg-white p-5 shadow-sm space-y-3 ${
                        isFlagged
                          ? "border-amber-300 ring-1 ring-amber-200"
                          : "border-slate-200"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-sky-600 uppercase">
                            Cảnh {idx + 1}
                          </span>
                          <select
                            title="Vai trò sư phạm của cảnh"
                            value={scene.role || ""}
                            onChange={(e) =>
                              updateScene(idx, {
                                role: (e.target.value || undefined) as SceneRole | undefined,
                              })
                            }
                            className={`rounded border px-2 py-0.5 text-[11px] font-medium focus:outline-none ${
                              SCENE_ROLE_OPTIONS.find((r) => r.value === scene.role)?.badgeCls ||
                              "border-slate-200 bg-slate-50 text-slate-600"
                            }`}
                          >
                            <option value="">Vai trò: Mặc định</option>
                            {SCENE_ROLE_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                          {isVerified && (
                            <span className="rounded bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                              ✓ Bám nguồn
                            </span>
                          )}
                          {isFlagged && (
                            <span className="rounded bg-amber-100 border border-amber-300 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                              ⚠ Cần kiểm tra nguồn
                            </span>
                          )}
                          {scene.visual_mode && scene.visual_mode !== "SLIDE_STATIC" && (
                            <span className="rounded bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                              {scene.visual_mode === "MANIM_AUTO"
                                ? "🎬 Manim AI"
                                : scene.visual_mode === "MANIM_TEMPLATE"
                                ? `🎬 Mẫu: ${scene.manim_template || "Chưa chọn"}`
                                : "💻 Manim Custom"}
                            </span>
                          )}
                          {(scene.fallback_used || scene.manim_error) && (
                            <span className="rounded bg-amber-100 border border-amber-300 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                              ⚠ FLAGGED (Fallback Slide)
                            </span>
                          )}
                          {(Array.isArray(scene.source_pages) && scene.source_pages.length > 0
                            ? scene.source_pages
                            : typeof scene.slide_page === "number"
                            ? [scene.slide_page]
                            : []
                          ).map((pageNo) =>
                            microContent.sourceDocumentId ? (
                                <a
                                  key={pageNo}
                                  href={`/api/documents/${microContent.sourceDocumentId}/file?sid=${encodeURIComponent(
                                    sid,
                                  )}#page=${pageNo}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-sky-700 hover:bg-sky-50"
                                >
                                  Trang {pageNo} ↗
                                </a>
                              ) : (
                                <span
                                  key={pageNo}
                                  className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600"
                                >
                                  Trang {pageNo}
                                </span>
                              ),
                            )}
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                          {/* Cho phép chọn giọng & nhịp đọc riêng cho cảnh này nếu muốn */}
                          <div className="flex items-center gap-1.5 text-xs text-slate-600">
                            <span>Giọng cảnh:</span>
                            <select
                              value={scene.voice || ""}
                              onChange={(e) => updateScene(idx, { voice: e.target.value || undefined })}
                              className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs focus:border-sky-500 focus:outline-none"
                            >
                              <option value="">Theo giọng chung ({AVAILABLE_VOICES.find((v) => v.id === selectedVoice)?.name || selectedVoice})</option>
                              {AVAILABLE_VOICES.map((v) => (
                                <option key={v.id} value={v.id}>
                                  {v.name} ({v.gender})
                                </option>
                              ))}
                            </select>
                            <select
                              title="Tốc độ giọng đọc riêng cho cảnh"
                              value={scene.tts_rate || "+0%"}
                              onChange={(e) => updateScene(idx, { tts_rate: e.target.value })}
                              className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs focus:border-sky-500 focus:outline-none"
                            >
                              {TTS_RATE_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          {script.scenes.length > 1 && (
                            <button
                              type="button"
                              onClick={() => deleteScene(idx)}
                              className="text-xs text-rose-500 hover:text-rose-700 font-medium"
                            >
                              Xóa cảnh
                            </button>
                          )}
                        </div>
                      </div>

                      {isFlagged && (scene.check?.reason || scene.check?.notes) && (
                        <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
                          Lý do gắn cờ: {scene.check.reason || scene.check.notes}
                        </div>
                      )}

                      {scene.manim_error && (
                        <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
                          <strong>Cảnh báo Fallback Manim:</strong> {scene.manim_error}
                          {scene.manim_attempts ? ` (${scene.manim_attempts} lần thử)` : ""}
                        </div>
                      )}

                      {/* Cấu hình Trực quan hóa cấp cảnh (Slide tĩnh / Manim Hybrid) */}
                      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="text-xs font-semibold text-slate-700">
                            Chế độ hình ảnh của cảnh (Hybrid Composition)
                          </label>
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              value={scene.visual_mode || "SLIDE_STATIC"}
                              onChange={(e) => {
                                const nextMode = e.target.value as SceneVisualMode;
                                const patch: Partial<Scene> = { visual_mode: nextMode };
                                if (nextMode === "MANIM_TEMPLATE" && !scene.manim_template) {
                                  patch.manim_template = "insertion_sort";
                                  patch.manim_params = {
                                    array: [23, 78, 45, 8, 32, 56],
                                    pace: 1.0,
                                    theme: "warm",
                                    fast_forward: true,
                                    sync_steps: true,
                                  };
                                }
                                if (nextMode === "MANIM_AUTO") {
                                  patch.manim_template = undefined;
                                  patch.manim_source_code = undefined;
                                  patch.manim_source_hash = undefined;
                                  closeManimPreview(idx);
                                }
                                if (nextMode === "SLIDE_STATIC") {
                                  closeManimPreview(idx);
                                }
                                updateScene(idx, patch);
                              }}
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none"
                            >
                              <option value="SLIDE_STATIC">📄 Slide tĩnh (Mặc định)</option>
                              <option value="MANIM_AUTO">✨ Hoạt họa Manim AI tự sinh (MANIM_AUTO)</option>
                              <option value="MANIM_TEMPLATE">🎬 Hoạt họa Mẫu thuật toán (MANIM_TEMPLATE)</option>
                              <option value="MANIM_CUSTOM">💻 Mã nguồn Manim tùy chỉnh (MANIM_CUSTOM)</option>
                            </select>

                            {scene.visual_mode && scene.visual_mode !== "SLIDE_STATIC" && (
                              <button
                                type="button"
                                disabled={Boolean(manimPreviews[idx]?.loading)}
                                onClick={() => handlePreviewManimScene(idx, scene)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 transition shadow-sm"
                              >
                                {manimPreviews[idx]?.loading ? (
                                  <>
                                    <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-white border-r-transparent" />
                                    Đang render...
                                  </>
                                ) : (
                                  <>
                                    <span>▶</span>
                                    Xem trước cảnh Manim
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        </div>

                        {scene.visual_mode === "MANIM_AUTO" && (
                          <div className="space-y-1.5">
                            <p className="text-[11px] text-indigo-700">
                              AI (Coder ↔ Error Fixer, tối đa 3 vòng) sẽ tự động lập trình hoạt họa Manim khớp với lời giảng của cảnh này. Bạn có thể bấm <strong>Xem trước cảnh Manim</strong> để kiểm tra trước khi dựng cả bài học.
                            </p>
                            {scene.manim_source_code && (() => {
                              const savedHash = scene.manim_source_hash || initialManimHashes[idx];
                              const currentHash = computeSceneContentHash(
                                (microContent.title || script?.topic || "").trim(),
                                scene,
                                selectedVoice,
                              );
                              const isCodeOutdated = Boolean(savedHash && savedHash !== currentHash);
                              return (
                                <div
                                  className={`flex flex-wrap items-center justify-between gap-2 rounded border px-2.5 py-1.5 text-[11px] ${
                                    isCodeOutdated
                                      ? "border-amber-300 bg-amber-50 text-amber-900"
                                      : "border-emerald-200 bg-emerald-50 text-emerald-800"
                                  }`}
                                >
                                  <span>
                                    {isCodeOutdated
                                      ? "Nội dung cảnh đã thay đổi — bấm ↻ Sinh lại bản AI mới để đồng bộ"
                                      : "✓ Đã khóa mã nguồn từ bản xem trước — khi dựng video sẽ render đúng hoạt họa này ở 720p25."}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={Boolean(manimPreviews[idx]?.loading)}
                                    onClick={() => handlePreviewManimScene(idx, scene, { forceRegenerate: true })}
                                    className={`rounded border bg-white px-2 py-0.5 font-semibold disabled:opacity-60 ${
                                      isCodeOutdated
                                        ? "border-amber-400 text-amber-900 hover:bg-amber-100"
                                        : "border-emerald-300 text-emerald-800 hover:bg-emerald-100"
                                    }`}
                                  >
                                    ↻ Sinh lại bản AI mới
                                  </button>
                                </div>
                              );
                            })()}
                          </div>
                        )}

                        {scene.visual_mode === "MANIM_TEMPLATE" && (
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1">
                            <div>
                              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                Chọn mẫu thuật toán chuẩn hóa
                              </label>
                              <select
                                value={scene.manim_template || "insertion_sort"}
                                onChange={(e) => {
                                  const nextId = e.target.value;
                                  const tpl = MANIM_TEMPLATE_OPTIONS.find((t) => t.id === nextId);
                                  if (nextId === "reservoir_sampling") {
                                    updateScene(idx, {
                                      manim_template: nextId,
                                      manim_params: {
                                        ...(scene.manim_params || {}),
                                        k: scene.manim_params?.k ?? 5,
                                        pace: scene.manim_params?.pace ?? 1.0,
                                      },
                                    });
                                    return;
                                  }
                                  if (nextId === "mapreduce_flow") {
                                    updateScene(idx, {
                                      manim_template: nextId,
                                      manim_params: {
                                        ...(scene.manim_params || {}),
                                        lines: scene.manim_params?.lines ?? ["spark data", "spark stream"],
                                        pace: scene.manim_params?.pace ?? 1.0,
                                      },
                                    });
                                    return;
                                  }
                                  const defaultStr = tpl?.defaultArray || "23, 78, 45, 8, 32, 56";
                                  const parsedArr = parseArrayText(defaultStr) || [23, 78, 45, 8, 32, 56];
                                  setArrayDrafts((prev) => ({ ...prev, [idx]: defaultStr }));
                                  updateScene(idx, {
                                    manim_template: nextId,
                                    manim_params: {
                                      ...(scene.manim_params || {}),
                                      array: parsedArr,
                                      pace: scene.manim_params?.pace ?? 1.0,
                                    },
                                  });
                                }}
                                className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs focus:border-indigo-500 focus:outline-none"
                              >
                                {MANIM_TEMPLATE_OPTIONS.map((t) => (
                                  <option key={t.id} value={t.id}>
                                    {t.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                            {scene.manim_template === "reservoir_sampling" ? (
                              <div>
                                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                  Kích thước hộp mẫu k (3–6 ô)
                                </label>
                                <input
                                  type="number"
                                  min={3}
                                  max={6}
                                  value={scene.manim_params?.k ?? 5}
                                  onChange={(e) => {
                                    const val = Math.min(6, Math.max(3, parseInt(e.target.value, 10) || 5));
                                    updateScene(idx, {
                                      manim_params: {
                                        ...(scene.manim_params || {}),
                                        k: val,
                                      },
                                    });
                                  }}
                                  className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono focus:border-indigo-500 focus:outline-none"
                                />
                              </div>
                            ) : scene.manim_template === "mapreduce_flow" ? (
                              <div>
                                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                  Dòng dữ liệu đầu vào (phân tách bằng dấu phẩy)
                                </label>
                                <input
                                  type="text"
                                  value={(scene.manim_params?.lines || ["spark data", "spark stream"]).join(", ")}
                                  onChange={(e) => {
                                    const lines = e.target.value
                                      .split(",")
                                      .map((s) => s.trim())
                                      .filter(Boolean)
                                      .slice(0, 3);
                                    updateScene(idx, {
                                      manim_params: {
                                        ...(scene.manim_params || {}),
                                        lines: lines.length >= 2 ? lines : ["spark data", "spark stream"],
                                      },
                                    });
                                  }}
                                  placeholder="spark data, spark stream"
                                  className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono focus:border-indigo-500 focus:outline-none"
                                />
                              </div>
                            ) : (
                              <div>
                                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                  Mảng dữ liệu đầu vào (3–8 số nguyên)
                                </label>
                                <input
                                  type="text"
                                  value={
                                    arrayDrafts[idx] !== undefined
                                      ? arrayDrafts[idx]
                                      : (scene.manim_params?.array || [23, 78, 45, 8, 32, 56]).join(", ")
                                  }
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setArrayDrafts((prev) => ({ ...prev, [idx]: val }));
                                    const parsed = parseArrayText(val);
                                    if (parsed) {
                                      updateScene(idx, {
                                        manim_params: {
                                          ...(scene.manim_params || {}),
                                          array: parsed,
                                          pace: scene.manim_params?.pace ?? 1.0,
                                        },
                                      });
                                    }
                                  }}
                                  placeholder="Ví dụ: 38, 27, 43, 3, 9, 82"
                                  className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs font-mono focus:border-indigo-500 focus:outline-none"
                                />
                              </div>
                            )}
                            <div>
                              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                                Tốc độ hoạt họa
                              </label>
                              <select
                                value={String(scene.manim_params?.pace ?? 1.0)}
                                onChange={(e) => {
                                  const nextPace = parseFloat(e.target.value) || 1.0;
                                  updateScene(idx, {
                                    manim_params: {
                                      ...(scene.manim_params || {}),
                                      pace: nextPace,
                                    },
                                  });
                                }}
                                className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs focus:border-indigo-500 focus:outline-none"
                              >
                                {MANIM_PACE_OPTIONS.map((opt) => (
                                  <option key={opt.value} value={String(opt.value)}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="md:col-span-3 flex flex-wrap items-center gap-4 pt-1 border-t border-slate-200/80 text-[11px] text-slate-700">
                              <label className="inline-flex items-center gap-1.5 font-medium">
                                <span>Bảng màu:</span>
                                <select
                                  value={scene.manim_params?.theme || "warm"}
                                  onChange={(e) =>
                                    updateScene(idx, {
                                      manim_params: {
                                        ...(scene.manim_params || {}),
                                        theme: e.target.value === "dark" ? "dark" : "warm",
                                      },
                                    })
                                  }
                                  className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px]"
                                >
                                  <option value="warm">🌞 Nền ấm chữ to (Khuyên dùng)</option>
                                  <option value="dark">🌙 Nền tối</option>
                                </select>
                              </label>
                              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={scene.manim_params?.fast_forward !== false}
                                  onChange={(e) =>
                                    updateScene(idx, {
                                      manim_params: {
                                        ...(scene.manim_params || {}),
                                        fast_forward: e.target.checked,
                                      },
                                    })
                                  }
                                  className="rounded border-slate-300 text-indigo-600"
                                />
                                <span>Nhịp có điểm nhấn & tua nhanh bước lặp</span>
                              </label>
                              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={scene.manim_params?.sync_steps !== false}
                                  onChange={(e) =>
                                    updateScene(idx, {
                                      manim_params: {
                                        ...(scene.manim_params || {}),
                                        sync_steps: e.target.checked,
                                      },
                                    })
                                  }
                                  className="rounded border-slate-300 text-indigo-600"
                                />
                                <span>Đồng bộ lời–hình theo từng bước</span>
                              </label>
                            </div>
                          </div>
                        )}

                        {(scene.visual_mode === "MANIM_CUSTOM" || Boolean(scene.manim_source_code)) && (
                          <div className="pt-1">
                            <label className="block text-[11px] font-medium text-slate-600 mb-1">
                              Mã nguồn Python Manim (Lớp <code>GeneratedScene(Scene)</code> — không dùng MathTex/LaTeX)
                            </label>
                            <textarea
                              rows={6}
                              value={scene.manim_source_code || ""}
                              onChange={(e) => updateScene(idx, { manim_source_code: e.target.value })}
                              placeholder={"from manim import *\n\nclass GeneratedScene(Scene):\n    def construct(self):\n        ..."}
                              className="w-full rounded border border-slate-300 bg-slate-900 p-2.5 text-xs font-mono text-slate-100 focus:border-indigo-500 focus:outline-none"
                            />
                          </div>
                        )}

                        {/* Khung xem trước video Manim ngay trên thẻ cảnh */}
                        {manimPreviews[idx]?.loading && (
                          <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2.5 text-xs text-indigo-800 flex items-center gap-2">
                            <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-indigo-600 border-r-transparent shrink-0" />
                            <span>
                              Đang render bản xem trước cảnh Manim... Lần đầu mất khoảng 15–35 giây, các lần sau phát tức thì từ bộ nhớ đệm.
                            </span>
                          </div>
                        )}

                        {!manimPreviews[idx]?.loading && manimPreviews[idx]?.error && (
                          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-900 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold">
                                ⚠ Không thể xem trước cảnh Manim
                                {manimPreviews[idx]?.errorCategory ? ` (${manimPreviews[idx]?.errorCategory})` : ""}
                              </span>
                              <button
                                type="button"
                                onClick={() => closeManimPreview(idx)}
                                className="text-[11px] text-rose-700 hover:underline"
                              >
                                Đóng
                              </button>
                            </div>
                            <p className="whitespace-pre-wrap font-mono text-[11px] text-rose-800">
                              {manimPreviews[idx]?.error}
                            </p>
                            {manimPreviews[idx]?.sourceCode && scene.visual_mode !== "MANIM_CUSTOM" && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateScene(idx, {
                                    visual_mode: "MANIM_CUSTOM",
                                    manim_source_code: manimPreviews[idx]?.sourceCode,
                                  })
                                }
                                className="rounded border border-rose-300 bg-white px-2.5 py-1 text-[11px] font-medium text-rose-800 hover:bg-rose-100"
                              >
                                📋 Chuyển mã nguồn sang MANIM_CUSTOM để tự sửa
                              </button>
                            )}
                          </div>
                        )}

                        {!manimPreviews[idx]?.loading && manimPreviews[idx]?.videoUrl && (
                          <div className="rounded-lg border border-slate-800 bg-slate-950 p-2.5 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300 px-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-emerald-400">
                                  🎬 Bản xem trước Manim
                                </span>
                                {typeof manimPreviews[idx]?.duration === "number" && (
                                  <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-slate-200">
                                    {manimPreviews[idx]?.duration?.toFixed(1)}s
                                  </span>
                                )}
                                {manimPreviews[idx]?.tierUsed && (
                                  <span className="rounded bg-indigo-900/70 border border-indigo-700 px-1.5 py-0.5 text-indigo-200">
                                    {manimPreviews[idx]?.tierUsed}
                                  </span>
                                )}
                                {manimPreviews[idx]?.cached && (
                                  <span className="rounded bg-emerald-900/60 border border-emerald-700 px-1.5 py-0.5 text-emerald-200">
                                    ⚡ Cache
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2">
                                {manimPreviews[idx]?.sourceCode && scene.visual_mode !== "MANIM_CUSTOM" && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateScene(idx, {
                                        visual_mode: "MANIM_CUSTOM",
                                        manim_source_code: manimPreviews[idx]?.sourceCode,
                                      })
                                    }
                                    className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-sky-300 hover:bg-slate-700"
                                  >
                                    📋 Mở mã trong MANIM_CUSTOM
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => closeManimPreview(idx)}
                                  className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300 hover:bg-slate-700"
                                >
                                  Đóng
                                </button>
                              </div>
                            </div>
                            <video
                              key={manimPreviews[idx]?.videoUrl}
                              controls
                              autoPlay
                              playsInline
                              src={manimPreviews[idx]?.videoUrl}
                              className="w-full max-h-[360px] rounded bg-black"
                            />
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Tiêu đề Slide
                        </label>
                        <input
                          type="text"
                          value={scene.title}
                          onChange={(e) => updateScene(idx, { title: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-sky-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          Ý chính trên slide (mỗi dòng một ý - giữ nguyên công thức/ký hiệu kỹ thuật)
                        </label>
                        <textarea
                          rows={3}
                          value={scene.bullets?.join("\n") || ""}
                          onChange={(e) =>
                            updateScene(idx, {
                              bullets: e.target.value.split("\n").filter((b) => b.trim()),
                            })
                          }
                          className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-sky-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-xs font-medium text-slate-600">
                            Lời đọc thành tiếng (TTS - đã chuẩn hóa các ký hiệu & từ viết tắt sang văn nói)
                          </label>
                          <button
                            type="button"
                            onClick={() => handlePreviewVoice(scene.voice || selectedVoice, scene.narration)}
                            className="text-[11px] font-medium text-sky-600 hover:text-sky-800 flex items-center gap-1"
                          >
                            <span>▶</span> Nghe thử cảnh này
                          </button>
                        </div>
                        <textarea
                          rows={3}
                          value={scene.narration}
                          onChange={(e) => updateScene(idx, { narration: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-sky-500 focus:outline-none font-sans"
                        />
                      </div>

                      {/* Điểm dừng dự đoán (In-Video Checkpoint) */}
                      {(() => {
                        const cp = scene.checkpoint;
                        const stat = microContent.checkpointStats?.find((s) => s.sceneIndex === idx);
                        return (
                          <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label className="inline-flex items-center gap-2 text-xs font-semibold text-amber-950 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={Boolean(cp)}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      updateScene(idx, {
                                        checkpoint: {
                                          question: "Theo bạn, bước tiếp theo sẽ cho kết quả nào?",
                                          options: ["Phương án A", "Phương án B", "Phương án C"],
                                          correct_index: 0,
                                          explanation: "",
                                        },
                                      });
                                    } else {
                                      updateScene(idx, { checkpoint: undefined });
                                    }
                                  }}
                                  className="rounded border-amber-400 text-amber-600"
                                />
                                <span>💡 Điểm dừng dự đoán cuối cảnh (In-Video Checkpoint)</span>
                              </label>
                              <div className="flex flex-wrap items-center gap-2">
                                {stat && stat.totalResponses > 0 && (
                                  <span className="rounded bg-white border border-amber-300 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                                    Sinh viên đoán đúng lần đầu: {stat.correctRate}% ({stat.correctCount}/{stat.totalResponses})
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleSuggestSceneCheckpoint(idx)}
                                  disabled={Boolean(suggestingSceneCheckpoint[idx])}
                                  className="rounded border border-amber-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                                >
                                  {suggestingSceneCheckpoint[idx] ? "Đang tạo..." : "✨ AI gợi ý"}
                                </button>
                              </div>
                            </div>

                            {cp && (
                              <div className="space-y-2 pt-1">
                                <input
                                  type="text"
                                  value={cp.question}
                                  onChange={(e) =>
                                    updateScene(idx, { checkpoint: { ...cp, question: e.target.value } })
                                  }
                                  placeholder="Câu hỏi dự đoán ngắn hiện khi video tự dừng cuối cảnh..."
                                  className="w-full rounded border border-amber-300 bg-white px-2.5 py-1.5 text-xs focus:border-amber-500 focus:outline-none"
                                />
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                  {cp.options.map((opt, optIdx) => (
                                    <div key={optIdx} className="flex items-center gap-1.5">
                                      <input
                                        type="radio"
                                        name={`cp-correct-${idx}`}
                                        checked={cp.correct_index === optIdx}
                                        onChange={() =>
                                          updateScene(idx, { checkpoint: { ...cp, correct_index: optIdx } })
                                        }
                                        title="Đánh dấu đáp án đúng"
                                      />
                                      <input
                                        type="text"
                                        value={opt}
                                        onChange={(e) => {
                                          const nextOpts = [...cp.options];
                                          nextOpts[optIdx] = e.target.value;
                                          updateScene(idx, { checkpoint: { ...cp, options: nextOpts } });
                                        }}
                                        placeholder={`Phương án ${String.fromCharCode(65 + optIdx)}`}
                                        className="flex-1 rounded border border-amber-200 bg-white px-2 py-1 text-xs focus:border-amber-500 focus:outline-none"
                                      />
                                      {cp.options.length > 2 && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const nextOpts = cp.options.filter((_, k) => k !== optIdx);
                                            const nextCorrect = Math.min(cp.correct_index, nextOpts.length - 1);
                                            updateScene(idx, {
                                              checkpoint: {
                                                ...cp,
                                                options: nextOpts,
                                                correct_index: nextCorrect,
                                              },
                                            });
                                          }}
                                          className="text-[11px] text-rose-500 hover:text-rose-700 px-1"
                                          title="Xóa phương án"
                                        >
                                          ×
                                        </button>
                                      )}
                                    </div>
                                  ))}
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  {cp.options.length < 4 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateScene(idx, {
                                          checkpoint: {
                                            ...cp,
                                            options: [...cp.options, `Phương án ${String.fromCharCode(65 + cp.options.length)}`],
                                          },
                                        })
                                      }
                                      className="rounded border border-amber-300 bg-white px-2 py-0.5 text-[11px] font-medium text-amber-900 hover:bg-amber-100"
                                    >
                                      + Thêm phương án
                                    </button>
                                  )}
                                  <input
                                    type="text"
                                    value={cp.explanation || ""}
                                    onChange={(e) =>
                                      updateScene(idx, {
                                        checkpoint: { ...cp, explanation: e.target.value },
                                      })
                                    }
                                    placeholder="Giải thích ngắn hiện sau khi sinh viên chọn (tùy chọn)..."
                                    className="flex-1 rounded border border-amber-200 bg-white px-2.5 py-1 text-xs focus:border-amber-500 focus:outline-none"
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  );
                  })}
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-slate-200 bg-white p-8 text-center text-xs text-slate-400">
                  Chưa có kịch bản. Giảng viên vui lòng tải lên file PDF bài giảng hoặc nhập chủ đề ở Giai đoạn 1 để bắt đầu.
                </div>
              )}
            </div>
          </div>
        )}

        {source === "LIBRARY" && (
          <div className="mt-6 space-y-4">
            <div className="rounded-lg bg-indigo-50 border border-indigo-200 p-4 text-xs text-indigo-900">
              💡 <strong>Kho học liệu & Tìm kiếm YouTube</strong>: Hệ thống tự động gợi ý các video có nội dung tương đồng nhất trong kho (dựa trên tiêu đề, chuẩn đầu ra LO, slide & kịch bản) hoặc cho phép tìm, xem thử và gắn trực tiếp video từ YouTube.
            </div>
            <MediaLibraryClient
              sid={sid}
              courseId={microContent.courseId || ""}
              microContentId={microContent.id}
              microContentTitle={microContent.title}
              microContentDescription={microContent.description}
              onSelectVideo={handleAttachVideo}
              onAttachYoutube={handleAttachYoutube}
              selectedAssetId={microContent.videoAssetId}
            />
          </div>
        )}
      </div>
    </div>
  );
}
