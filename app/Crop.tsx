import { useEffect, useRef, useState } from "react";
import { api } from "./client";
type Props = {
  file: File;
  crest: boolean;
  close: () => void;
  save: (photo: string) => void;
};
export function Crop({ file, crest, close, save }: Props) {
  const dialog = useRef<HTMLDialogElement>(null),
    ref = useRef<HTMLCanvasElement>(null);
  const [image, set] = useState<ImageBitmap>(),
    [error, warn] = useState(""),
    [busy, wait] = useState(false);
  const [zoom, scale] = useState(1),
    [offset, move] = useState([0, 0]);
  const h = crest ? 800 : 1000;
  const drag = useRef<number[]>([]);
  useEffect(() => {
    dialog.current?.showModal();
    let alive = true,
      bmp: ImageBitmap | undefined;
    async function decode() {
      if (file.size > 10 * 1024 * 1024)
        throw Error("Choose a file no larger than 10 MB.");
      if (/heic|heif/i.test(file.type + file.name))
        throw Error(
          "On iPhone, save the photo to Files. Press and hold it, then choose Quick Actions → Convert Image → JPEG.",
        );
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
        throw Error("Choose a JPG, PNG or WebP image.");
      bmp = await createImageBitmap(file, {
        imageOrientation: "from-image",
      }).catch(() => {
        throw Error("Cannot open this image. Try a different photo.");
      });
      if (alive) set(bmp);
      else bmp.close();
    }
    decode().catch((e) => warn(e.message));
    return () => {
      alive = false;
      bmp?.close();
    };
  }, [file]);
  const factor = image
    ? Math.max(800 / image.width, h / image.height) * zoom
    : 1;
  const w1 = (image?.width || 0) * factor,
    h1 = (image?.height || 0) * factor;
  const clamp = (a: number, max: number) => Math.min(max, Math.max(-max, a));
  const x = clamp(offset[0], (w1 - 800) / 2),
    y = clamp(offset[1], (h1 - h) / 2);
  useEffect(() => {
    if (!image) return;
    const ctx = ref.current!.getContext("2d")!;
    ctx.clearRect(0, 0, 800, h);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, (800 - w1) / 2 + x, (h - h1) / 2 + y, w1, h1);
  }, [image, x, y, h, w1, h1]);
  async function upload() {
    wait(true);
    warn("");
    try {
      const blob = await new Promise<Blob>((resolve, reject) =>
        ref.current!.toBlob(
          (b) => (b ? resolve(b) : reject(Error("Cannot prepare photo."))),
          "image/webp",
          0.94,
        ),
      );
      const result = await api(crest ? "crest" : "photo", {}, blob);
      save(result.file);
    } catch (e) {
      warn(e instanceof Error ? e.message : "Upload failed.");
      wait(false);
    }
  }
  return (
    <dialog ref={dialog} onCancel={close} className="crop">
      <h2>{crest ? "Fit school crest" : "Fit portrait"}</h2>
      {image && (
        <>
          <p>Drag to position the image.</p>
          <canvas
            ref={ref}
            width={800}
            height={h}
            tabIndex={0}
            aria-label="Crop frame"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = [e.clientX, e.clientY, x, y];
            }}
            onPointerMove={(e) => {
              if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
              const [a, b, u, v] = drag.current,
                ratio = 800 / e.currentTarget.clientWidth;
              move([u + (e.clientX - a) * ratio, v + (e.clientY - b) * ratio]);
            }}
            onKeyDown={(e) => {
              if (e.key.startsWith("Arrow")) {
                e.preventDefault();
                move([
                  x +
                    (e.key === "ArrowRight"
                      ? 10
                      : e.key === "ArrowLeft"
                        ? -10
                        : 0),
                  y +
                    (e.key === "ArrowDown"
                      ? 10
                      : e.key === "ArrowUp"
                        ? -10
                        : 0),
                ]);
              }
            }}
          />
          <label>
            Zoom
            <input
              type="range"
              min="1"
              max="4"
              step=".01"
              value={zoom}
              onChange={(e) => {
                scale(+e.target.value);
                move([x, y]);
              }}
            />
          </label>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="edrow">
        <button className="minor" disabled={busy} onClick={close}>
          Cancel
        </button>
        {image && (
          <button className="key" disabled={busy} onClick={upload}>
            {busy ? "Saving…" : error ? "Try again" : "Save photo"}
          </button>
        )}
      </div>
    </dialog>
  );
}
