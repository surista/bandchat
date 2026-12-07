/**
 * Bounds how much upload data the server holds in memory at once.
 *
 * Uploads are buffered in RAM by multer before any check can run (type, size
 * per category, workspace membership, quota all need the parsed request). At
 * 500MB a file and five files a request, a handful of requests — from one
 * account with no workspace at all — was enough to exhaust the process.
 *
 * `guard(multerMiddleware)` wraps a multer middleware and accounts for the
 * request's bytes:
 *   - one request may carry at most `perRequest` bytes,
 *   - one user may have at most `perUser` bytes in flight,
 *   - all users together at most `total`.
 * A request that declares its size (Content-Length) reserves it up front and
 * is refused with a clean 413/503 before any of it is read. One that doesn't
 * (chunked) is counted as it arrives and cut off if it crosses a limit. The
 * worst case becomes "uploads are busy, try again" instead of the server
 * going down. Bytes are released when the response ends.
 */
const MB = 1024 * 1024;

export function createUploadBudget({
  perRequest = 600 * MB,
  perUser = 1024 * MB,
  total = Number(process.env.UPLOAD_INFLIGHT_BYTES) || 1536 * MB,
} = {}) {
  let inFlight = 0;
  const byUser = new Map();

  const tooLarge = [413, `Upload too large. The limit is ${Math.floor(perRequest / MB)}MB per upload.`];
  const busy = [503, 'Uploads are busy right now. Please try again in a moment.'];

  const guard = (multerMiddleware) => (req, res, next) => {
    const userId = req.user?.id || req.ip;
    const declared = Number(req.headers['content-length']);
    const reserved = Number.isFinite(declared) && declared > 0 ? declared : 0;

    let refused = false;
    const refuse = ([status, error]) => {
      refused = true;
      if (status === 503) res.set('Retry-After', '30');
      res.set('Connection', 'close');
      res.status(status).json({ error });
    };

    if (reserved > perRequest) return refuse(tooLarge);
    if ((byUser.get(userId) || 0) + reserved > perUser || inFlight + reserved > total) return refuse(busy);

    // `held` is what this request currently counts for: its declared size, or
    // what has actually arrived if that is more (or nothing was declared).
    let held = 0;
    const hold = (bytes) => {
      if (bytes <= held) return;
      inFlight += bytes - held;
      byUser.set(userId, (byUser.get(userId) || 0) + bytes - held);
      held = bytes;
    };
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      inFlight -= held;
      const left = (byUser.get(userId) || 0) - held;
      if (left > 0) byUser.set(userId, left); else byUser.delete(userId);
    };
    hold(reserved);
    res.once('finish', release);
    res.once('close', release);

    let received = 0;
    req.on('data', (chunk) => {
      if (released || refused) return;
      received += chunk.length;
      hold(received);
      const over = received > perRequest ? tooLarge
        : (byUser.get(userId) > perUser || inFlight > total) ? busy
          : null;
      if (over) {
        // Answer, then drop the connection so the rest is never read. multer
        // reports the cut-off as an error; it is swallowed below.
        res.once('finish', () => req.destroy());
        refuse(over);
      }
    });

    // multer pipes the request synchronously here, in the same tick as the
    // 'data' listener above, so no bytes are missed.
    multerMiddleware(req, res, (err) => {
      if (refused) return;
      next(err);
    });
  };

  return { guard, stats: () => ({ inFlight, users: byUser.size }) };
}
