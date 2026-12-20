"use client";

import { ChangeEvent, DragEvent, FormEvent, useRef, useState } from "react";

type Props = {
  courseId: string;
  sid?: string;
  initialMessage?: string;
};

const ALLOWED_EXTENSIONS = [".pdf", ".doc", ".docx", ".ppt", ".pptx", ".md", ".markdown"];
const ACCEPT_ATTR = ".pdf,.doc,.docx,.ppt,.pptx,.md,.markdown,application/pdf,text/markdown";

function withSid(path: string, sid?: string) {
  if (!sid) {
    return path;
  }
  const url = new URL(path, "http://local");
  url.searchParams.set("sid", sid);
  return `${url.pathname}?${url.searchParams.toString()}`;
}

async function responseError(response: Response) {
  const payload = (await response.json().catch(() => null)) as { error?: string } | null;
  return payload?.error || `Upload failed: HTTP ${response.status}`;
}

function isAllowedFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function UploadForm({ courseId, sid, initialMessage }: Props) {
  const [title, setTitle] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [message, setMessage] = useState(initialMessage || "");
  const [busy, setBusy] = useState(false);

  const dragDepthRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function applyFile(file: File | undefined) {
    if (!file || file.size === 0) {
      return;
    }
    if (!isAllowedFile(file)) {
      setMessage("Định dạng chưa hỗ trợ. Vui lòng kéo thả file PDF, PPTX, DOCX hoặc Markdown.");
      return;
    }
    setSelectedFile(file);
    setMessage("");
    setTitle((prev) => (prev.trim() === "" ? file.name.replace(/\.[^.]+$/, "") : prev));
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    applyFile(event.target.files?.[0]);
  }

  function handleDragEnter(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current += 1;
    if (!busy) {
      setDragging(true);
    }
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "copy";
    if (!busy && !dragging) {
      setDragging(true);
    }
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setDragging(false);
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = 0;
    setDragging(false);
    if (busy) {
      return;
    }
    applyFile(event.dataTransfer.files?.[0]);
  }

  function clearFile() {
    setSelectedFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedFile || selectedFile.size === 0) {
      setMessage("Chọn hoặc kéo thả một file PDF / tài liệu trước khi upload.");
      return;
    }

    setBusy(true);
    setMessage("Đang upload và đưa tài liệu vào hàng đợi...");
    try {
      const payload = new FormData();
      payload.set("courseId", courseId);
      payload.set("title", title.trim() || selectedFile.name);
      payload.set("file", selectedFile);

      const uploadResponse = await fetch(withSid("/api/documents/upload", sid), {
        method: "POST",
        body: payload,
      });
      if (!uploadResponse.ok) {
        throw new Error(await responseError(uploadResponse));
      }

      setMessage("Đã enqueue xử lý tài liệu.");
      window.location.reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      action={withSid("/api/documents/upload", sid)}
      method="post"
      encType="multipart/form-data"
      onSubmit={submit}
      className="space-y-3 border-b border-slate-200 p-4"
    >
      <input type="hidden" name="courseId" value={courseId} />

      <div
        role="button"
        tabIndex={0}
        onClick={() => !busy && fileInputRef.current?.click()}
        onKeyDown={(e) => {
          if (!busy && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-4 py-6 text-center transition ${
          dragging
            ? "border-indigo-500 bg-indigo-50 ring-2 ring-indigo-200"
            : "border-slate-300 bg-slate-50 hover:border-slate-400 hover:bg-slate-100"
        } ${busy ? "cursor-not-allowed opacity-60" : ""}`}
      >
        <input
          ref={fileInputRef}
          name="file"
          type="file"
          accept={ACCEPT_ATTR}
          onChange={handleFileChange}
          className="sr-only"
          disabled={busy}
        />

        {selectedFile ? (
          <div className="flex flex-wrap items-center justify-center gap-2 text-sm text-slate-800">
            <span className="font-medium">{selectedFile.name}</span>
            <span className="rounded bg-slate-200 px-2 py-0.5 text-xs text-slate-700">
              {formatFileSize(selectedFile.size)}
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={(e) => {
                e.stopPropagation();
                clearFile();
              }}
              className="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              Bỏ chọn
            </button>
          </div>
        ) : (
          <div className="space-y-1">
            <p className="text-sm font-medium text-slate-700">
              Kéo thả slide PDF / PPTX / DOCX / Markdown vào đây, hoặc bấm để chọn file
            </p>
            <p className="text-xs text-slate-500">
              Hỗ trợ: .pdf, .ppt, .pptx, .doc, .docx, .md
            </p>
          </div>
        )}
      </div>

      <div className="grid gap-3 md:grid-cols-[1fr_auto]">
        <input
          name="title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Tên tài liệu (tự động điền từ tên file)"
          className="h-10 rounded border border-slate-300 px-3 text-sm"
          disabled={busy}
        />
        <button
          type="submit"
          disabled={busy}
          className="h-10 rounded bg-slate-900 px-5 text-sm font-medium text-white disabled:opacity-50"
        >
          {busy ? "Đang tải lên..." : "Upload"}
        </button>
      </div>

      {message && <p className="text-sm text-slate-600">{message}</p>}
    </form>
  );
}
