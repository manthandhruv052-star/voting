import { createClient } from "@supabase/supabase-js";
import {
  randomInt,
  randomBytes,
  createHmac,
  timingSafeEqual,
  randomUUID,
} from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import sharp from "sharp";
import { sendCode } from "../../mail";
import { visible, type Config, type State } from "../../model";
export const runtime = "nodejs";
export const maxDuration = 40;
const headers = { "Cache-Control": "private, no-store" };
const reply = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers });
const fail = (error: string, status = 400) => reply({ error }, status);
const name = z.string().trim().min(1).max(90);
const asset = z.string().regex(/^[a-f0-9-]{36}\.webp$/);
const photo = z.union([asset, z.literal("")]);
const configSchema = z.object({
  school: name,
  title: name,
  logo: photo,
  stations: z
    .array(
      z
        .array(
          z.object({
            name,
            hidden: z.boolean(),
            candidates: z
              .array(
                z.object({ id: z.uuid(), name, hidden: z.boolean(), photo }),
              )
              .max(8),
          }),
        )
        .max(20),
    )
    .length(5),
});
const cookie = "school-session";
function store() {
  if (
    ![
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SECRET_KEY,
      process.env.MACHINE_PASSWORD,
      process.env.MODERATOR_PASSWORD,
      process.env.SESSION_SECRET,
      process.env.GMAIL_USER,
      process.env.GMAIL_APP_PASSWORD,
    ].every(Boolean) ||
    (process.env.SESSION_SECRET?.length ?? 0) < 32 ||
    process.env.MODERATOR_PASSWORD === process.env.MACHINE_PASSWORD
  )
    return null;
  return createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_SECRET_KEY!,
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (url, opt) => fetch(url, { ...opt, cache: "no-store" }),
      },
    },
  );
}
function digest(value: string) {
  return createHmac("sha256", process.env.SESSION_SECRET!)
    .update(value)
    .digest("hex");
}
function access(req: NextRequest, db: NonNullable<ReturnType<typeof store>>) {
  const tok = digest("session:" + (req.cookies.get(cookie)?.value || ""));
  return async (op: string, p: Record<string, unknown> = {}) => {
    const { data, error } = await db.rpc("school_vote", { op, tok, p });
    if (error || !data) throw Error("Database unavailable");
    return data;
  };
}
function assets(config: Config) {
  return [
    config.logo,
    ...config.stations.flatMap((st) =>
      st.flatMap((post) => post.candidates.map((c) => c.photo)),
    ),
  ];
}
export async function GET(req: NextRequest) {
  try {
    const db = store();
    if (!db) return fail("Setup required.", 503);
    const file = asset.parse(req.nextUrl.searchParams.get("photo"));
    const s: State = await access(req, db)("status");
    if (
      s.logo !== file &&
      s.role !== "moderator" &&
      !(s.role === "teacher" && s.config && assets(s.config).includes(file)) &&
      !s.posts?.some((post) => post.candidates.some((c) => c.photo === file))
    )
      return fail("Unavailable.", 403);
    const { data } = await db.storage.from("election-images").download(file);
    if (data)
      return new Response(data, {
        headers: { ...headers, "Content-Type": "image/webp" },
      });
  } catch {}
  return fail("Photo unavailable.", 404);
}
export async function POST(req: NextRequest) {
  if (
    req.headers.get("origin") !==
      req.nextUrl.protocol + "//" + req.headers.get("host") ||
    req.headers.get("x-school") !== "1"
  )
    return fail("Request blocked.", 403);
  try {
    const db = store();
    if (!db)
      return reply(
        {
          setup: true,
          error:
            "Setup required. Connect Supabase and configure the server environment to sign in.",
        },
        503,
      );
    const run = access(req, db);
    const ip = process.env.VERCEL
      ? req.headers.get("x-real-ip") || "unknown"
      : "local";
    const limited = async (key: string, max: number) =>
      !(await run("limit", { key: digest("limit:" + key), max })).ok;
    const slow = () =>
      fail("Too many attempts. Wait five minutes and try again.", 429);
    const type = req.headers.get("content-type");
    if (type?.startsWith("image/")) {
      const s = await run("status");
      if (s.role !== "moderator" || s.phase !== "Practice")
        return fail("No access.", 403);
      const bytes = await req.arrayBuffer();
      if (bytes.byteLength > 4000000) return fail("Use an image under 4 MB.");
      const input = sharp(Buffer.from(bytes), { limitInputPixels: 30000000 });
      if (
        !["png", "jpeg", "webp"].includes((await input.metadata()).format || "")
      )
        return fail("Choose a JPEG, PNG or WebP.");
      const file = randomUUID() + ".webp";
      const data = await input
        .rotate()
        .resize(540, 540, { fit: "cover", position: "attention" })
        .webp({ quality: 87 })
        .toBuffer();
      const { error } = await db.storage
        .from("election-images")
        .upload(file, data, { contentType: "image/webp" });
      if (error) return fail("Could not save this photo.");
      return reply({ file });
    }
    if (!type?.startsWith("application/json")) return fail("Invalid request.");
    const b = await req.json();
    const op = b.op;
    const password = async (secret: string) => {
      if (
        await limited(
          op === "admin"
            ? "admin:" + ip
            : "machine:" + digest(req.cookies.get(cookie)?.value || ip),
          op === "admin" ? 10 : 150,
        )
      )
        return slow();
      if (
        typeof b.password !== "string" ||
        !timingSafeEqual(
          Buffer.from(digest(secret)),
          Buffer.from(digest(b.password)),
        )
      ) {
        if (await limited("failed:" + ip, 15)) return slow();
        return fail("Incorrect password.", 403);
      }
    };
    const login = async (action: string, p: Record<string, unknown>) => {
      const raw = randomBytes(32).toString("hex");
      const result = await run(action, { ...p, new: digest("session:" + raw) });
      const response = reply(result);
      if (result.ok)
        response.cookies.set(cookie, raw, {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "strict",
          path: "/",
          maxAge: 86400,
        });
      return response;
    };
    if (op === "status") return reply(await run(op));
    if (op === "logout") {
      const response = reply(await run(op));
      response.cookies.delete(cookie);
      return response;
    }
    if (op === "admin")
      return (
        (await password(process.env.MODERATOR_PASSWORD!)) ||
        (await login(op, {}))
      );
    if (["request", "verify", "invite", "remove", "approve"].includes(op)) {
      const email = z
        .email()
        .max(254)
        .parse(String(b.email).trim().toLowerCase());
      if (op === "request") {
        if (
          (await limited("send:" + ip, 30)) ||
          (await limited("send:" + email, 3))
        )
          return slow();
        const code = randomInt(1000000).toString().padStart(6, "0");
        const result = await run(op, {
          email,
          digest: digest(email + ":" + code),
        });
        if (result.send) await sendCode(email, code);
        return reply({ ok: true });
      }
      if (op === "verify") {
        if (await limited("verify:" + ip, 40)) return slow();
        const code = z
          .string()
          .regex(/^\d{6}$/)
          .parse(b.code);
        return await login(op, {
          email,
          digest: digest(email + ":" + code),
          station: z.int().min(0).max(4).nullable().parse(b.station),
        });
      }
      return reply(await run(op, { email }));
    }
    if (op === "save") {
      const config = configSchema.parse(b.config);
      const ids = config.stations
        .flat(1)
        .flatMap((p) => p.candidates.map((c) => c.id));
      if (new Set(ids).size !== ids.length)
        return fail("Duplicate candidate ID.");
      for (const [index, posts] of config.stations.entries()) {
        if (index && visible(posts).some((p) => /\bhead\s*boy\b/i.test(p.name)))
          return fail("Head Boy posts belong at School only.");
      }
      return reply(
        await run(op, { config, version: z.uuid().parse(b.version) }),
      );
    }
    if (op === "release")
      return reply(
        await run(op, { station: z.int().min(0).max(4).parse(b.station) }),
      );
    if (op === "open" || op === "close")
      return reply(await run(op, { version: z.uuid().parse(b.version) }));
    if (op === "unlock" || op === "cancel") {
      const denied = await password(process.env.MACHINE_PASSWORD!);
      if (denied) return denied;
      return reply(
        await run(
          op,
          op === "unlock"
            ? { lock: z.uuid().parse(b.lock) }
            : { grant: z.uuid().parse(b.grant) },
        ),
      );
    }
    if (op === "receipt" || op === "cast")
      return reply(
        await run(op, {
          grant: z.uuid().parse(b.grant),
          ...(op === "cast"
            ? { choices: z.array(z.uuid()).max(20).parse(b.choices) }
            : {}),
        }),
      );
    return fail("Unknown action.");
  } catch (err) {
    if (err instanceof z.ZodError)
      return fail("Check that every field is filled in correctly.");
    return fail(
      "Could not confirm the request. Check your connection and try again.",
      503,
    );
  }
}
