// Decode only local pixels. No URL navigation, upload, external script, or
// implicit camera access when a host picker is opened.
import jsQR from "jsqr";

// A desktop screenshot can contain a relatively small, dense code. Use a
// high resolution first pass for stills, then a centered crop. For video
// alternate the two at a lower resolution and reuse a single canvas.
function decoder() {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  return (source, width, height, maxEdge, center = false) => {
    if (!width || !height || !ctx) return;
    const w = center ? Math.min(width, Math.ceil(height * 0.84)) : width;
    const h = center ? Math.min(height, Math.ceil(width * 0.84)) : height;
    const scale = Math.min(center ? 2 : 1, maxEdge / Math.max(w, h));
    const targetW = Math.max(1, Math.round(w * scale));
    const targetH = Math.max(1, Math.round(h * scale));
    if (canvas.width !== targetW) canvas.width = targetW;
    if (canvas.height !== targetH) canvas.height = targetH;
    ctx.imageSmoothingEnabled = scale < 1;
    ctx.drawImage(
      source,
      Math.floor((width - w) / 2),
      Math.floor((height - h) / 2),
      w,
      h,
      0,
      0,
      targetW,
      targetH,
    );
    const image = ctx.getImageData(0, 0, targetW, targetH);
    return jsQR(image.data, image.width, image.height, {
      inversionAttempts: "dontInvert",
    })?.data;
  };
}
export async function scanImage(file) {
  if (
    !file ||
    file.size > 12 * 1024 * 1024 ||
    !/^image\/(png|jpe?g|webp|heic|heif)$/.test(file.type)
  )
    throw Error("noQr");
  const image = await createImageBitmap(file);
  try {
    const decode = decoder();
    const data =
      decode(image, image.width, image.height, 1700) ||
      decode(image, image.width, image.height, 1550, true);
    if (!data) throw Error("noQr");
    return data;
  } finally {
    image.close();
  }
}
export function scanCamera(video, signal) {
  return new Promise((resolve, reject) => {
    let stream,
      frame,
      center = false;
    const decode = decoder();
    const timeout = setTimeout(() => finish(), 90000);
    const hide = () => {
      if (document.hidden) finish();
    };
    const stop = () => finish();
    let stopped = false;
    function finish(code) {
      if (stopped) return;
      stopped = true;
      signal.removeEventListener("abort", stop);
      document.removeEventListener("visibilitychange", hide);
      clearTimeout(timeout);
      clearTimeout(frame);
      stream?.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
      if (code) resolve(code);
      else reject(Error("cameraUnavailable"));
    }
    function read() {
      if (stopped) return;
      try {
        const data =
          video.readyState >= 2 &&
          decode(video, video.videoWidth, video.videoHeight, 1100, center);
        center = !center;
        if (data) return finish(data);
        frame = setTimeout(read, 170);
      } catch {
        finish();
      }
    }
    if (
      signal.aborted ||
      document.hidden ||
      !navigator.mediaDevices?.getUserMedia
    )
      return finish();
    signal.addEventListener("abort", stop, { once: true });
    document.addEventListener("visibilitychange", hide);
    async function start() {
      const value = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      if (stopped) {
        value.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = value;
      stream
        .getVideoTracks()[0]
        ?.addEventListener("ended", stop, { once: true });
      video.srcObject = stream;
      await video.play();
      read();
    }
    start().catch(stop);
  });
}
