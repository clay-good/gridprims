// A stand-in for Software Heritage's Save Code Now API, shaped from its own
// documentation (https://archive.softwareheritage.org/api/1/origin/save/doc/):
// a POST on /api/1/origin/save/git/url/<origin>/ queues a save and answers with
// the request, a GET lists the requests an origin has, and an unknown origin
// answers 404.

const BASE = 'https://archive.softwareheritage.org';

/**
 * @param {{status?: string, task?: string, note?: string|null, fail?: () => number|null, base?: string}} [o]
 *   status: save_request_status for a new request; task: save_task_status; fail: an HTTP status to answer instead.
 */
export function fakeSoftwareHeritage(o = {}) {
  const base = o.base ?? BASE;
  const requests = [];
  const calls = [];
  let nextId = 4001;
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const f = async (url, init = {}) => {
    const method = init.method ?? 'GET';
    const m = /\/api\/1\/origin\/save\/git\/url\/(.+)\/$/.exec(url.replace(base, ''));
    calls.push({ method, url, accept: init.headers?.accept });
    if (!m) return json({ reason: 'unexpected address' }, 404);
    const origin = m[1];
    const failWith = o.fail?.();
    if (failWith) return json({ reason: 'the archive is unhappy' }, failWith);
    if (method === 'POST') {
      const row = {
        id: nextId++, origin_url: origin, visit_type: 'git', request_url: `${base}/api/1/origin/save/${nextId - 1}/`,
        save_request_date: '2027-01-04T05:31:00+00:00', save_request_status: o.status ?? 'accepted',
        save_task_status: o.task ?? 'not created', visit_date: null, visit_status: null,
        snapshot_swhid: null, note: o.note ?? null, from_webhook: false, webhook_origin: null,
      };
      requests.push(row);
      return json(row);
    }
    const mine = requests.filter((r) => r.origin_url === origin);
    if (!mine.length) return json({ reason: 'No save requests found for this origin.' }, 404);
    return json(mine);
  };
  return Object.assign(f, {
    calls,
    requests,
    /** Pretend the queued save finished, as a later GET would show. */
    finish({ taskStatus = 'succeeded', visitStatus = 'full', snapshot = 'swh:1:snp:9f6c1b2a4e8d7c3b5a0f1e2d3c4b5a6978e9f0a1' } = {}) {
      for (const r of requests) Object.assign(r, { save_task_status: taskStatus, visit_status: visitStatus, visit_date: '2027-01-04T06:02:00+00:00', snapshot_swhid: snapshot });
    },
  });
}
