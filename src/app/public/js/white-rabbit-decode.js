// src/app/public/js/white-rabbit-decode.js - Decodes the walk's pictures off the page's thread, which WebKit
// would otherwise do on it, mid-scroll.

onmessage = async ({ data: { id, blobs, rect, how } }) => {
  try {
    const bits = await Promise.all(blobs.map((x) => (rect ? createImageBitmap(x, ...rect, how) : createImageBitmap(x, how))));
    postMessage({ id, bits }, bits);
  } catch {
    postMessage({ id });
  }
};
