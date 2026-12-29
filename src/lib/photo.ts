import "server-only";
import { createClient } from "@supabase/supabase-js";
import { AppError, db, run } from "./db";
import { env } from "./env";

type Bucket = "materials" | "proofs";
const MAX = 3 * 1024 * 1024;

const make = () => createClient(env.storageUrl, env.storageSecretKey, { auth: { persistSession: false, autoRefreshToken: false } });
let client: ReturnType<typeof make> | undefined;
/** Photos live in Supabase Storage. Normally the same project as the data, unless SUPABASE_STORAGE_URL names another one. */
export const photos = (bucket: Bucket) => (client ??= make()).storage.from(bucket);

/** Checks that an upload really is a photo (by its first bytes, not its name) and stores it. Returns its path. */
export async function storePhoto(bucket: Bucket, file: File, folder = ""): Promise<string> {
  const buf = Buffer.from(await file.arrayBuffer());
  const kind = buf.subarray(0, 3).toString("hex") === "ffd8ff" ? "jpeg" : buf.subarray(0, 4).toString("hex") === "89504e47" ? "png"
    : buf.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP" ? "webp" : null;
  if (!kind || buf.length > MAX) throw new AppError("BAD_PHOTO");
  const path = `${folder}${crypto.randomUUID()}.${kind}`;
  const send = () => photos(bucket).upload(path, buf, { contentType: `image/${kind}`, cacheControl: "31536000" });
  let { error } = await send();
  if (error && /bucket not found/i.test(error.message)) { // a new project: make the bucket once, then try again
    const made = await client!.storage.createBucket(bucket, { public: bucket === "materials", fileSizeLimit: MAX, allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"] });
    if (made.error) console.error("Bucket not created", bucket, made.error.message);
    ({ error } = await send());
  }
  if (error) { console.error("Photo not stored", bucket, error.message); throw new AppError("PHOTO_NOT_SAVED"); }
  return path;
}

/** Stores the product photo in a form, if there is one. Returns its public address, or "". */
export async function productPhoto(fd: FormData): Promise<string> {
  const file = fd.get("photo");
  return file instanceof File && file.size > 0 ? photos("materials").getPublicUrl(await storePhoto("materials", file)).data.publicUrl : "";
}

/** Deletes product photos that nothing shows any more. A failure only leaves an unused file behind. */
export async function dropPhotos(...urls: (string | null | undefined)[]) {
  for (const url of new Set(urls)) {
    const path = url?.split("/object/public/materials/")[1];
    if (!url || !path) continue;
    try {
      const [live, open] = await Promise.all([
        run<unknown[]>(db().from("materials").select("id").eq("image_url", url).limit(1)),
        run<unknown[]>(db().from("offer_requests").select("id").eq("image_url", url).eq("status", "pending").limit(1))]);
      if (live.length || open.length || !url.startsWith(env.storageUrl)) continue;
      const { error } = await photos("materials").remove([path]);
      if (error) throw error;
    } catch (e) { console.error("Old photo not deleted", path, e); }
  }
}
