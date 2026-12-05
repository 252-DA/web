import { NextRequest, NextResponse } from "next/server";
import { coreApi, claimsFromSession, coreApiErrorStatus } from "@/lib/core-api";
import { readSessionFromRequest, isValidOrigin } from "@/lib/route-session";

interface Context {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, context: Context) {
  const activeSession = await readSessionFromRequest(request);
  if (!activeSession) {
    return NextResponse.json({ error: "Session expired" }, { status: 401 });
  }

  try {
    if (!isValidOrigin(request)) {
      return NextResponse.json({ error: "Nguồn yêu cầu không hợp lệ." }, { status: 403 });
    }

    const { id } = await context.params;
    const claims = claimsFromSession(activeSession.session);
    const body = await request.json();

    const sceneIndex = Number(body.sceneIndex);
    const selectedIndex = Number(body.selectedIndex);
    if (
      !Number.isInteger(sceneIndex) ||
      sceneIndex < 0 ||
      !Number.isInteger(selectedIndex) ||
      selectedIndex < 0
    ) {
      return NextResponse.json(
        { error: "sceneIndex và selectedIndex phải là số nguyên không âm." },
        { status: 400 },
      );
    }

    const result = await coreApi.recordMicroContentCheckpoint(
      {
        microContentId: id,
        sceneIndex,
        selectedIndex,
        isCorrect: Boolean(body.isCorrect),
      },
      claims,
    );

    return NextResponse.json(result);
  } catch (error) {
    const status = coreApiErrorStatus(error, 500);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Không thể lưu câu trả lời tại điểm dừng.",
      },
      { status },
    );
  }
}
