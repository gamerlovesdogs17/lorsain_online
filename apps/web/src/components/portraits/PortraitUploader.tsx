"use client";

import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";

type Props = {
  politicianId: string;
  redirectTo?: string;
};

type Crop = { x: number; y: number; width: number; height: number };

export function PortraitUploader({ politicianId, redirectTo }: Props) {
  const router = useRouter();
  const [preview, setPreview] = useState<string | null>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const onFile = useCallback(async (f: File | null) => {
    setError(null);
    setFile(f);
    setPreview(null);
    setNatural(null);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    if (!f) return;
    if (f.size > 10 * 1024 * 1024) {
      setError("File exceeds 10 MB");
      return;
    }
    const url = URL.createObjectURL(f);
    setPreview(url);
  }, []);

  function computeCrop(): Crop | null {
    if (!natural) return null;
    const side = Math.min(natural.w, natural.h) / zoom;
    const cx = natural.w / 2 + offset.x;
    const cy = natural.h / 2 + offset.y;
    const x = Math.max(0, Math.min(natural.w - side, cx - side / 2));
    const y = Math.max(0, Math.min(natural.h - side, cy - side / 2));
    return { x, y, width: side, height: side };
  }

  async function upload() {
    if (!file) return;
    const crop = computeCrop();
    if (!crop) {
      setError("Image not ready");
      return;
    }
    setPending(true);
    setError(null);
    const fd = new FormData();
    fd.set("politicianId", politicianId);
    fd.set("crop", JSON.stringify(crop));
    fd.set("file", file);
    try {
      const res = await fetch("/api/portraits/upload", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(typeof data.error === "string" ? data.error : "Upload failed");
        setPending(false);
        return;
      }
      if (redirectTo) router.push(redirectTo);
      else router.refresh();
    } catch {
      setError("Network error");
      setPending(false);
    }
  }

  return (
    <div className="lo-portrait-uploader">
      <label className="lo-field">
        <span>Choose image</span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          onChange={(e) => onFile(e.target.files?.[0] ?? null)}
        />
      </label>

      {preview ? (
        <div className="lo-portrait-stage">
          <div className="lo-portrait-frame">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={imgRef}
              src={preview}
              alt="Portrait preview"
              style={{
                transform: `translate(${offset.x / 4}px, ${offset.y / 4}px) scale(${zoom})`,
              }}
              onLoad={(e) => {
                const el = e.currentTarget;
                setNatural({ w: el.naturalWidth, h: el.naturalHeight });
              }}
            />
          </div>
          <label className="lo-field">
            <span>Zoom {zoom.toFixed(2)}×</span>
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
            />
          </label>
          <label className="lo-field">
            <span>Pan X</span>
            <input
              type="range"
              min={-400}
              max={400}
              value={offset.x}
              onChange={(e) => setOffset((o) => ({ ...o, x: Number(e.target.value) }))}
            />
          </label>
          <label className="lo-field">
            <span>Pan Y</span>
            <input
              type="range"
              min={-400}
              max={400}
              value={offset.y}
              onChange={(e) => setOffset((o) => ({ ...o, y: Number(e.target.value) }))}
            />
          </label>
        </div>
      ) : null}

      {error ? <p className="lo-form-error" role="alert">{error}</p> : null}
      <button type="button" className="lo-btn lo-btn-primary" disabled={!file || pending} onClick={upload}>
        {pending ? "Uploading…" : "Save portrait"}
      </button>
    </div>
  );
}
