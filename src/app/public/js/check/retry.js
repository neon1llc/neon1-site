// Copied from neon1-verify web/retry.js; change it there and copy it here.
// web/retry.js - "check_busy" (Neo: "busy") means the service is turning requests away for load, so the page quietly tries
// again a couple of times before the person sees it.

const WAITS = [800, 2000];
const busy = async (r) => {
  if (r.status !== 429) return false;
  const body = await r.clone().json().catch(() => ({}));
  // Not "busy": 1NEON already says that when a form is paused for the day. A 429 naming nothing is the
  // gateway's own throttle
  return body.error === "check_busy" || body.code === "busy" || (!body.error && !body.code);
};

/** The response of `send`, sent again while the answer is "busy". The wait varies, so pages turned away
 * together don't all come back together */
export async function quietly(send, waits = WAITS) {
  let r = await send();
  for (const ms of waits) {
    if (!(await busy(r))) break;
    await new Promise((done) => setTimeout(done, ms + Math.random() * 400));
    r = await send();
  }
  return r;
}
