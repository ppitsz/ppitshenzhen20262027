import { deleteEventFiles, mediaError } from "@/lib/media/server";

export const runtime = "nodejs";

export async function POST(request) {
  try {
    return Response.json(await deleteEventFiles(request));
  } catch (error) {
    return mediaError(error);
  }
}
