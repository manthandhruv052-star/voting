export const photoUrl = (file: string) =>
  "/api/election?photo=" + encodeURIComponent(file);
export async function api(
  op: string,
  p: Record<string, unknown> = {},
  image?: Blob,
) {
  const res = await fetch("/api/election", {
    method: "POST",
    cache: "no-store",
    headers: {
      "X-School": "1",
      "Content-Type": image?.type || "application/json",
    },
    body: image || JSON.stringify({ ...p, op }),
    signal: AbortSignal.timeout(39000),
  });
  const data = await res.json();
  if (!res.ok || data.error)
    throw Error(data.error || "Connection interrupted.");
  return data;
}
