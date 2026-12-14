import { continueUpload, mediaError, startUpload } from "@/lib/media/server";

export const runtime = "nodejs";

export async function POST(request) {
  try {
    return Response.json(await startUpload(request), { status: 201 });
  } catch (error) {
    return mediaError(error);
  }
}

export async function PUT(request) {
  try {
    return Response.json(await continueUpload(request));
  } catch (error) {
    return mediaError(error);
  }
}
