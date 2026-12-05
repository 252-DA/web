import { NextRequest, NextResponse } from "next/server";
import { isValidOrigin } from "@/lib/route-session";
import { readManageSession } from "@/lib/session";

export async function POST(request: NextRequest) {
  const manage = await readManageSession(request.nextUrl.searchParams.get("sid"));
  if (manage.status === "expired") {
    return NextResponse.json({ error: "Phiên đăng nhập đã hết hạn." }, { status: 401 });
  }
  if (manage.status === "forbidden") {
    return NextResponse.json(
      { error: "Chỉ giảng viên, trợ giảng hoặc quản trị viên mới có quyền gợi ý điểm dừng." },
      { status: 403 },
    );
  }

  if (!isValidOrigin(request)) {
    return NextResponse.json({ error: "Nguồn yêu cầu không hợp lệ." }, { status: 403 });
  }

  try {
    const body = await request.json();
    const defaultWorkerUrl =
      process.env.MICRO_CONTENT_WORKER_URL || "http://micro-content-video-worker:8086";

    const payload = JSON.stringify({
      ...body,
      course_id: manage.active.session.courseId,
    });

    let res: Response;
    try {
      res = await fetch(`${defaultWorkerUrl}/suggest-checkpoint`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        signal: AbortSignal.timeout(45_000),
      });
    } catch {
      res = await fetch("http://localhost:8086/suggest-checkpoint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        signal: AbortSignal.timeout(45_000),
      });
    }

    const data = await res.json();
    if (!res.ok) {
      return NextResponse.json(
        { error: data.error || "Không thể gợi ý điểm dừng dự đoán." },
        { status: res.status },
      );
    }

    return NextResponse.json(data);
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Lỗi kết nối tới dịch vụ gợi ý điểm dừng dự đoán.",
      },
      { status: 500 },
    );
  }
}
