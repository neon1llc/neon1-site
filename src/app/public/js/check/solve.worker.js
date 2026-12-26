// Copied from neon1-verify web/solve.worker.js; change it there and copy it here.
// web/solve.worker.js - The proof of work off the page's own thread. One challenge in, its nonce out.
import { search } from "./solve.js";

self.onmessage = ({ data }) => self.postMessage(search(data.challenge, data.action));
