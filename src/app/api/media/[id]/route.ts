import { z } from "zod";
import { deleteOwnPhoto } from "@/lib/photo-deletion";

type Context = RouteContext<"/api/media/[id]">;

const statusOf = { "not-found": 404, unauthorized: 401, busy: 409 } as const;

/** Deletes one of the guest's own photos, its original included. */
export async function DELETE(_request: Request, context: Context) {
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) {
    return new Response(null, { status: 404 });
  }

  const result = await deleteOwnPhoto(id);
  if ("error" in result) {
    return new Response(null, { status: statusOf[result.error] });
  }
  return new Response(null, { status: 204 });
}
