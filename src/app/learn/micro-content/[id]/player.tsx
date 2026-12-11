"use client";

import { type MouseEvent, useCallback, useEffect, useId, useRef, useState } from "react";

export interface SceneCheckpoint {
  question: string;
  options: string[];
  correct_index: number;
  explanation?: string;
}

export interface SceneTimelineItem {
  scene_index: number;
  title: string;
  start_ms: number;
  end_ms: number;
  duration_ms?: number;
  checkpoint?: SceneCheckpoint;
}

interface Props {
  microContentId: string;
  sid: string;
  title: string;
  videoSource?: string;
  durationMs: number | null;
  youtubeVideoId?: string | null;
  youtubeEmbedUrl?: string | null;
  youtubeWatchUrl?: string | null;
  youtubeChannelTitle?: string | null;
  youtubeStartSec?: number | null;
  youtubeEndSec?: number | null;
  hasSubtitles?: boolean;
  sceneTimeline?: SceneTimelineItem[];
  transcriptText?: string | null;
  onProgressUpdate?: (data: { watchedPercent: number; unlocked: boolean }) => void;
}

interface YtPlayerInstance {
  getCurrentTime?: () => number;
  destroy?: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement | string,
        options: {
          videoId: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: () => void;
            onStateChange?: (event: { data: number }) => void;
            onError?: () => void;
          };
        },
      ) => YtPlayerInstance;
      PlayerState?: {
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

function formatTimestamp(ms: number) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

let ytApiPromise: Promise<void> | null = null;

function ensureYoutubeIframeApi(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("No window"));
  }
  if (window.YT?.Player) {
    return Promise.resolve();
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<void>((resolve, reject) => {
    const existing = window.onYouTubeIframeAPIReady;
    const timeout = window.setTimeout(() => {
      reject(new Error("YouTube API timeout"));
    }, 5000);

    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeout);
      if (existing) existing();
      resolve();
    };

    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error("Failed to load YouTube IFrame API"));
      };
      document.head.appendChild(script);
    }
  }).catch((err) => {
    ytApiPromise = null;
    throw err;
  });

  return ytApiPromise;
}

export function MicroContentPlayer({
  microContentId,
  sid,
  title,
  videoSource,
  durationMs,
  youtubeVideoId = null,
  youtubeEmbedUrl = null,
  youtubeWatchUrl = null,
  youtubeChannelTitle = null,
  youtubeStartSec = null,
  youtubeEndSec = null,
  hasSubtitles = false,
  sceneTimeline = [],
  transcriptText = null,
  onProgressUpdate,
}: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const ytContainerRef = useRef<HTMLDivElement>(null);
  const ytPlayerRef = useRef<YtPlayerInstance | null>(null);
  const ytTargetId = useId().replace(/:/g, "-");
  const lastHeartbeatRef = useRef<number>(0);
  const lastFramePosMsRef = useRef<number | null>(null);
  const playedAccMsRef = useRef<number>(0);
  const isSeekingRef = useRef<boolean>(false);
  const onProgressUpdateRef = useRef(onProgressUpdate);
  const [currentMs, setCurrentMs] = useState(0);
  const [showTranscript, setShowTranscript] = useState(false);
  const [ytApiFallback, setYtApiFallback] = useState(false);
  const [activeCheckpoint, setActiveCheckpoint] = useState<SceneTimelineItem | null>(null);
  const [answeredCheckpoints, setAnsweredCheckpoints] = useState<
    Record<number, { selectedIndex: number; isCorrect: boolean }>
  >({});
  const [savingCheckpoint, setSavingCheckpoint] = useState(false);
  const dismissedCheckpointsRef = useRef<Set<number>>(new Set());

  const isYoutube = videoSource === "YOUTUBE" && Boolean(youtubeVideoId);

  useEffect(() => {
    onProgressUpdateRef.current = onProgressUpdate;
  }, [onProgressUpdate]);

  const sendProgress = useCallback(
    async (positionMs: number, playedMs = 0) => {
      try {
        const res = await fetch(
          `/api/micro-content/${microContentId}/progress?sid=${encodeURIComponent(sid)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ positionMs, playedMs }),
          },
        );
        if (res.ok) {
          const data = await res.json();
          if (
            !sid.startsWith("survey-") &&
            Array.isArray(data.checkpointResponses) &&
            data.checkpointResponses.length > 0
          ) {
            setAnsweredCheckpoints((prev) => {
              const next = { ...prev };
              for (const row of data.checkpointResponses) {
                if (
                  row &&
                  typeof row.scene_index === "number" &&
                  typeof row.selected_index === "number" &&
                  typeof row.is_correct === "boolean" &&
                  next[row.scene_index] === undefined
                ) {
                  next[row.scene_index] = {
                    selectedIndex: row.selected_index,
                    isCorrect: row.is_correct,
                  };
                }
              }
              return next;
            });
          }
          if (onProgressUpdateRef.current) {
            onProgressUpdateRef.current({
              watchedPercent: data.watchedPercent,
              unlocked: data.unlocked,
            });
          }
          return;
        }
      } catch {
        // Bỏ qua lỗi heartbeat để không làm gián đoạn việc xem
      }
      if (playedMs > 0) {
        playedAccMsRef.current += playedMs;
      }
    },
    [microContentId, sid],
  );

  const accumulateFrameDelta = (positionMs: number) => {
    if (!isSeekingRef.current && lastFramePosMsRef.current !== null) {
      const delta = positionMs - lastFramePosMsRef.current;
      // Một nhịp timeupdate bình thường ~250ms (tối đa ~500ms ở tốc độ 2x);
      // loại bỏ bước nhảy lớn do kéo thanh tua.
      if (delta > 0 && delta <= 2500) {
        playedAccMsRef.current += delta;
      }
    }
    lastFramePosMsRef.current = positionMs;
  };

  const flushPlayedProgress = useCallback(
    (positionMs: number, now: number) => {
      const playedMs = playedAccMsRef.current;
      playedAccMsRef.current = 0;
      lastHeartbeatRef.current = now;
      void sendProgress(positionMs, playedMs);
    },
    [sendProgress],
  );

  // YouTube IFrame API progress tracker
  useEffect(() => {
    if (!isYoutube || !youtubeVideoId || !ytContainerRef.current) return;

    let destroyed = false;
    let tickTimer: ReturnType<typeof setInterval> | null = null;
    let playing = false;
    let lastTickAt = Date.now();

    const stopTick = () => {
      if (tickTimer) {
        clearInterval(tickTimer);
        tickTimer = null;
      }
    };

    const readYtPositionMs = () => {
      try {
        const sec = ytPlayerRef.current?.getCurrentTime?.() ?? 0;
        const offsetSec = youtubeStartSec ? Math.max(0, sec - youtubeStartSec) : sec;
        return Math.max(0, Math.round(offsetSec * 1000));
      } catch {
        return 0;
      }
    };

    ensureYoutubeIframeApi()
      .then(() => {
        if (destroyed || !ytContainerRef.current || !window.YT?.Player) return;
        const playerVars: Record<string, string | number> = {
          rel: 0,
          modestbranding: 1,
        };
        if (youtubeStartSec && youtubeStartSec > 0) {
          playerVars.start = youtubeStartSec;
        }
        if (youtubeEndSec && youtubeEndSec > 0) {
          playerVars.end = youtubeEndSec;
        }

        ytPlayerRef.current = new window.YT.Player(ytTargetId, {
          videoId: youtubeVideoId,
          playerVars,
          events: {
            onStateChange: (event) => {
              if (destroyed) return;
              const state = event.data;
              if (state === 1) {
                playing = true;
                lastTickAt = Date.now();
                stopTick();
                tickTimer = setInterval(() => {
                  if (!playing || destroyed) return;
                  const now = Date.now();
                  const delta = Math.min(2500, Math.max(0, now - lastTickAt));
                  lastTickAt = now;
                  playedAccMsRef.current += delta;
                  const posMs = readYtPositionMs();
                  setCurrentMs(posMs);
                  if (now - lastHeartbeatRef.current >= 10000) {
                    flushPlayedProgress(posMs, now);
                  }
                }, 1000);
              } else if (state === 2 || state === 0) {
                if (playing) {
                  const now = Date.now();
                  playedAccMsRef.current += Math.min(2500, Math.max(0, now - lastTickAt));
                }
                playing = false;
                stopTick();
                const posMs =
                  state === 0 && durationMs && durationMs > 0
                    ? durationMs
                    : readYtPositionMs();
                setCurrentMs(posMs);
                flushPlayedProgress(posMs, Date.now());
              }
            },
            onError: () => {
              if (!destroyed) setYtApiFallback(true);
            },
          },
        });
      })
      .catch(() => {
        if (!destroyed) setYtApiFallback(true);
      });

    return () => {
      destroyed = true;
      stopTick();
      try {
        ytPlayerRef.current?.destroy?.();
      } catch {
        // Bỏ qua lỗi dọn player
      }
      ytPlayerRef.current = null;
    };
  }, [
    isYoutube,
    youtubeVideoId,
    youtubeStartSec,
    youtubeEndSec,
    durationMs,
    ytTargetId,
    flushPlayedProgress,
  ]);

  const handleSeeking = () => {
    isSeekingRef.current = true;
    lastFramePosMsRef.current = null;
  };

  const handleSeeked = () => {
    isSeekingRef.current = false;
    const video = videoRef.current;
    if (video) {
      const posMs = Math.round(video.currentTime * 1000);
      lastFramePosMsRef.current = posMs;
      for (const sc of sceneTimeline) {
        if (sc.checkpoint && posMs < sc.end_ms - 1500) {
          dismissedCheckpointsRef.current.delete(sc.scene_index);
        }
      }
    }
  };

  const exitVideoFullscreen = (video: HTMLVideoElement | null) => {
    if (typeof document !== "undefined" && document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    } else if (video) {
      const webkitVideo = video as HTMLVideoElement & { webkitExitFullscreen?: () => void };
      webkitVideo.webkitExitFullscreen?.();
    }
  };

  const openCheckpointPrompt = (scene: SceneTimelineItem) => {
    const video = videoRef.current;
    if (video) {
      video.pause();
      exitVideoFullscreen(video);
      const targetSec = Math.min(
        Math.max(0, (scene.end_ms - 100) / 1000),
        Number.isFinite(video.duration) && video.duration > 0
          ? Math.max(0, video.duration - 0.1)
          : (scene.end_ms - 100) / 1000,
      );
      if (Math.abs(video.currentTime - targetSec) > 0.25) {
        video.currentTime = targetSec;
      }
      setCurrentMs(Math.round(targetSec * 1000));
    }
    dismissedCheckpointsRef.current.delete(scene.scene_index);
    setActiveCheckpoint(scene);
  };

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video || video.paused || video.ended) return;

    if (!video.seeking) {
      isSeekingRef.current = false;
    }

    const positionMs = Math.round(video.currentTime * 1000);
    const prevPosMs = lastFramePosMsRef.current;
    setCurrentMs(positionMs);
    accumulateFrameDelta(positionMs);

    // Dừng đúng điểm kết thúc cảnh có checkpoint để người học dự đoán trước khi xem tiếp
    if (!video.seeking && !activeCheckpoint) {
      const hit = sceneTimeline.find((sc) => {
        if (!sc.checkpoint || dismissedCheckpointsRef.current.has(sc.scene_index)) {
          return false;
        }
        const crossedBoundary =
          prevPosMs !== null &&
          prevPosMs < sc.end_ms - 100 &&
          positionMs >= sc.end_ms - 350;
        const withinWindow =
          positionMs >= Math.max(400, sc.end_ms - 350) &&
          positionMs <= sc.end_ms + 1800;
        return crossedBoundary || withinWindow;
      });
      if (hit) {
        video.pause();
        exitVideoFullscreen(video);
        flushPlayedProgress(positionMs, Date.now());
        setActiveCheckpoint(hit);
        return;
      }
    }

    const now = Date.now();
    // Gửi heartbeat mỗi ~10 giây chỉ khi video thực sự đang phát
    if (now - lastHeartbeatRef.current >= 10000) {
      flushPlayedProgress(positionMs, now);
    }
  };

  const handleSelectCheckpointOption = async (scene: SceneTimelineItem, optIdx: number) => {
    if (!scene.checkpoint) return;
    const isCorrect = optIdx === scene.checkpoint.correct_index;
    setAnsweredCheckpoints((prev) => ({
      ...prev,
      [scene.scene_index]: { selectedIndex: optIdx, isCorrect },
    }));
    setSavingCheckpoint(true);
    try {
      await fetch(`/api/micro-content/${microContentId}/checkpoint?sid=${encodeURIComponent(sid)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sceneIndex: scene.scene_index,
          selectedIndex: optIdx,
          isCorrect,
        }),
      });
    } catch {
      // Không chặn trải nghiệm xem tiếp nếu lỗi mạng thoáng qua
    } finally {
      setSavingCheckpoint(false);
    }
  };

  const handleResumeAfterCheckpoint = (scene: SceneTimelineItem) => {
    dismissedCheckpointsRef.current.add(scene.scene_index);
    setActiveCheckpoint(null);
    const video = videoRef.current;
    if (!video) return;
    const targetSec = Math.min(
      Math.max(0, (scene.end_ms + 180) / 1000),
      Number.isFinite(video.duration) && video.duration > 0 ? Math.max(0, video.duration - 0.1) : (scene.end_ms + 180) / 1000,
    );
    if (video.currentTime * 1000 < scene.end_ms) {
      video.currentTime = targetSec;
    }
    void video.play().catch(() => undefined);
  };

  const handlePauseOrEnd = () => {
    const video = videoRef.current;
    if (!video) return;
    const positionMs = Math.round(video.currentTime * 1000);
    setCurrentMs(positionMs);
    accumulateFrameDelta(positionMs);
    flushPlayedProgress(positionMs, Date.now());
  };

  const handleSeekButtonClick = (e: MouseEvent<HTMLButtonElement>) => {
    const video = videoRef.current;
    if (!video) return;
    const startMs = Number(e.currentTarget.dataset.startMs ?? 0);
    const prevPosMs = Math.round(video.currentTime * 1000);
    if (playedAccMsRef.current > 0) {
      flushPlayedProgress(prevPosMs, Date.now());
    }
    for (const sc of sceneTimeline) {
      if (sc.checkpoint && sc.end_ms > startMs + 500) {
        dismissedCheckpointsRef.current.delete(sc.scene_index);
      }
    }
    if (Math.abs(video.currentTime - startMs / 1000) > 0.05) {
      isSeekingRef.current = true;
      lastFramePosMsRef.current = null;
      video.currentTime = Math.max(0, startMs / 1000);
    } else {
      isSeekingRef.current = false;
      lastFramePosMsRef.current = startMs;
    }
    setCurrentMs(startMs);
    void video.play().catch(() => undefined);
  };

  // Khởi tạo heartbeat ban đầu để lấy trạng thái tiến độ hiện tại
  useEffect(() => {
    void sendProgress(0, 0);
  }, [sendProgress]);

  const sortedTimeline = [...sceneTimeline].sort((a, b) => a.start_ms - b.start_ms);
  const checkpointScenes = sortedTimeline.filter((s) => Boolean(s.checkpoint));

  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-black shadow-lg aspect-video">
        {isYoutube ? (
          ytApiFallback && youtubeEmbedUrl ? (
            <iframe
              src={youtubeEmbedUrl}
              title={title}
              className="w-full h-full border-0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          ) : (
            <div ref={ytContainerRef} className="w-full h-full">
              <div id={ytTargetId} className="w-full h-full" />
            </div>
          )
        ) : (
          <video
            ref={videoRef}
            controls
            controlsList="nodownload"
            playsInline
            onSeeking={handleSeeking}
            onSeeked={handleSeeked}
            onTimeUpdate={handleTimeUpdate}
            onPause={handlePauseOrEnd}
            onEnded={handlePauseOrEnd}
            className="w-full h-full object-contain"
            src={`/api/micro-content/${microContentId}/video?sid=${encodeURIComponent(sid)}`}
          >
            {hasSubtitles && (
              <track
                kind="subtitles"
                src={`/api/micro-content/${microContentId}/subtitles?sid=${encodeURIComponent(sid)}`}
                srcLang="vi"
                label="Tiếng Việt"
                default
              />
            )}
            <p className="p-4 text-white text-sm text-center">
              Trình duyệt của bạn không hỗ trợ phát trực tiếp video này.
            </p>
          </video>
        )}

        {activeCheckpoint && activeCheckpoint.checkpoint && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm">
            <div className="w-full max-w-lg rounded-2xl border border-amber-300 bg-[#fffdf9] p-5 text-slate-900 shadow-2xl space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 border border-amber-300 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                  💡 Dừng lại dự đoán trước khi xem tiếp (không tính điểm)
                </span>
                <button
                  type="button"
                  onClick={() => handleResumeAfterCheckpoint(activeCheckpoint)}
                  className="text-xs text-slate-500 hover:text-slate-700"
                >
                  Bỏ qua
                </button>
              </div>

              <p className="text-sm sm:text-base font-semibold text-slate-900 leading-snug">
                {activeCheckpoint.checkpoint.question}
              </p>

              <div className="grid grid-cols-1 gap-2">
                {activeCheckpoint.checkpoint.options.map((opt, optIdx) => {
                  const answered = answeredCheckpoints[activeCheckpoint.scene_index];
                  const isPicked = answered?.selectedIndex === optIdx;
                  const isRightOpt = optIdx === activeCheckpoint.checkpoint!.correct_index;

                  let btnClass =
                    "border-slate-200 bg-white hover:border-amber-400 hover:bg-amber-50 text-slate-800";
                  if (answered) {
                    if (isRightOpt) {
                      btnClass = "border-emerald-500 bg-emerald-50 text-emerald-950 font-semibold";
                    } else if (isPicked && !answered.isCorrect) {
                      btnClass = "border-rose-400 bg-rose-50 text-rose-900";
                    } else {
                      btnClass = "border-slate-200 bg-slate-50 text-slate-400";
                    }
                  }

                  return (
                    <button
                      key={optIdx}
                      type="button"
                      disabled={savingCheckpoint}
                      onClick={() => void handleSelectCheckpointOption(activeCheckpoint, optIdx)}
                      className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs sm:text-sm transition ${btnClass}`}
                    >
                      <span>
                        <strong className="mr-2 font-mono">
                          {String.fromCharCode(65 + optIdx)}.
                        </strong>
                        {opt}
                      </span>
                      {answered && isRightOpt && <span className="text-emerald-700">✓</span>}
                      {answered && isPicked && !answered.isCorrect && (
                        <span className="text-rose-600">✗</span>
                      )}
                    </button>
                  );
                })}
              </div>

              {answeredCheckpoints[activeCheckpoint.scene_index] && (
                <div className="space-y-3 pt-1">
                  <div
                    className={`rounded-xl border px-3 py-2 text-xs leading-relaxed ${
                      answeredCheckpoints[activeCheckpoint.scene_index].isCorrect
                        ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                        : "border-amber-200 bg-amber-50 text-amber-950"
                    }`}
                  >
                    <p className="font-semibold">
                      {answeredCheckpoints[activeCheckpoint.scene_index].isCorrect
                        ? "Chính xác! Hãy xem tiếp hoạt họa để đối chiếu từng bước."
                        : "Chưa đúng hẳn — bấm xem tiếp để thấy cách thuật toán xử lý nhé."}
                    </p>
                    {activeCheckpoint.checkpoint.explanation && (
                      <p className="mt-1">{activeCheckpoint.checkpoint.explanation}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleResumeAfterCheckpoint(activeCheckpoint)}
                    className="w-full rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-700 transition shadow"
                  >
                    ▶ Xem tiếp lời giải
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {isYoutube && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
              YouTube
            </span>
            {youtubeChannelTitle && (
              <span>
                Kênh: <strong className="text-slate-800">{youtubeChannelTitle}</strong>
              </span>
            )}
            {(youtubeStartSec !== null || youtubeEndSec !== null) && (
              <span className="text-slate-500">
                · Đoạn phát: {youtubeStartSec ?? 0}s –{" "}
                {youtubeEndSec !== null ? `${youtubeEndSec}s` : "hết"}
              </span>
            )}
          </div>
          {youtubeWatchUrl && (
            <a
              href={youtubeWatchUrl}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-sky-600 hover:underline"
            >
              Mở trên YouTube ↗
            </a>
          )}
        </div>
      )}

      {(sortedTimeline.length > 0 || transcriptText) && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
          {checkpointScenes.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
              <span>
                💡 Video này có <strong>{checkpointScenes.length} điểm dừng dự đoán tương tác</strong>{" "}
                (tự động dừng tại{" "}
                <strong className="font-mono">
                  {checkpointScenes.map((cp) => formatTimestamp(cp.end_ms)).join(", ")}
                </strong>
                ).
              </span>
              <button
                type="button"
                onClick={() => openCheckpointPrompt(checkpointScenes[0])}
                className="rounded-md bg-amber-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-amber-700 transition"
              >
                Mở câu hỏi điểm dừng
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {sortedTimeline.length > 0 ? "Các cảnh trong video" : "Nội dung lời giảng"}
            </span>
            {transcriptText && (
              <button
                type="button"
                onClick={() => setShowTranscript((prev) => !prev)}
                className="text-xs font-medium text-sky-600 hover:text-sky-800"
              >
                {showTranscript ? "Ẩn lời giảng" : "Xem lời giảng đầy đủ"}
              </button>
            )}
          </div>

          {sortedTimeline.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {sortedTimeline.map((scene) => {
                const isActive =
                  currentMs >= scene.start_ms &&
                  (scene.end_ms > scene.start_ms ? currentMs < scene.end_ms : true);
                return (
                  <button
                    key={`${scene.scene_index}-${scene.start_ms}`}
                    type="button"
                    data-start-ms={scene.start_ms}
                    onClick={handleSeekButtonClick}
                    className={`rounded-lg border px-2.5 py-1.5 text-left text-xs transition ${
                      isActive
                        ? "border-sky-500 bg-sky-50 text-sky-900 font-semibold"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <span className="font-mono text-[11px] text-slate-500 mr-1.5">
                      {formatTimestamp(scene.start_ms)}
                    </span>
                    {scene.checkpoint && (
                      <span className="mr-1" title="Cảnh có điểm dừng dự đoán">
                        {answeredCheckpoints[scene.scene_index] ? "✓💡" : "💡"}
                      </span>
                    )}
                    {scene.title}
                  </button>
                );
              })}
            </div>
          )}

          {showTranscript && transcriptText && (
            <div className="rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-700 whitespace-pre-wrap border border-slate-100">
              {transcriptText}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
