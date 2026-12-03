# Hotel Rate Comparator

A React and TypeScript form compares fictional hotel rates from two HTTP suppliers. An Express API starts a Temporal workflow, and a separate worker runs the workflow and supplier activities.

## Run locally

Requires Node.js 22.12 or newer and the [Temporal CLI](https://docs.temporal.io/cli). Install dependencies from the project root.

```sh
npm ci
```

Run each command in its own terminal, from the project root.

| Process | Command |
| --- | --- |
| Temporal development server | `temporal server start-dev` |
| Express API and mock suppliers | `npm run dev:backend` |
| Temporal worker | `npm run dev:worker` |
| React frontend | `npm run dev:frontend` |

Open [the frontend](http://localhost:5173). Enter a city and two dates, with check-out after check-in. Temporal's local dashboard is available at [port 8233](http://localhost:8233).

## How the search works

1. The frontend sends `POST /api/search-hotels` with `city`, `checkIn`, and `checkOut`. Dates use `YYYY-MM-DD`.
2. Express validates the request and starts the workflow. Temporal calls `GET /supplierA/hotels` and `GET /supplierB/hotels` in parallel, using activities.
3. Each supplier has a five-second deadline including retries. Transient errors can be retried up to two times. A slow supplier is cancelled, and a rate from the other supplier can still win.
4. The workflow returns the lowest-priced offer with its supplier. Supplier A wins ties. If both suppliers fail, the API returns 502. If a supplier responds successfully but no offers are available, it returns 404.
5. Cancel search aborts the browser request. Express observes the disconnect and cancels the Temporal workflow. Activity heartbeats deliver cancellation to the running supplier requests.

## Mock supplier settings

Set `SUPPLIER_A_MODE` or `SUPPLIER_B_MODE` in the **backend** terminal and restart the backend. For example, in PowerShell:

```powershell
$env:SUPPLIER_A_MODE = 'timeout'
npm run dev:backend
```

| Mode | Behavior |
| --- | --- |
| `normal` (default) | Returns two mock hotel offers after a short delay |
| `delay` | Responds after two seconds |
| `timeout` | Waits ten seconds, exceeding the workflow deadline |
| `empty` | Returns an empty list |
| `error` | Returns HTTP 503 on all attempts |
| `flaky` | Returns HTTP 503 on attempts one and two, then succeeds |

The API defaults to port 3000. If overriding `PORT`, use the same value for the frontend proxy, backend, and worker, or set `SUPPLIER_BASE_URL` in the worker terminal. Set `TEMPORAL_ADDRESS` for both the backend and worker if your Temporal server uses a different address.

## Deploy for $0 per month

Use Vercel Hobby for the personal assessment frontend and a Render Hobby workspace with one Free web service. The [Render Blueprint](render.yaml) runs Express, the worker, and a headless Temporal development server in one Docker container in Singapore. Express is the public entry point. Temporal listens only on loopback, and its SQLite database lives in the container's temporary filesystem.

1. Commit and push this project to a GitHub repository under your personal account.
2. In Vercel, use your **Hobby** account. Select **Add New > Project**, import the GitHub repository, select the **Vite** preset, and set the Root Directory to `frontend`. Keep **Include source files outside of the Root Directory** enabled so Vercel can use the root npm workspace lockfile. Use `dist` as the output directory. Click **Deploy** and copy the stable production `.vercel.app` URL.
3. In a Render **Hobby** workspace with no payment method, select **New > Blueprint**, connect the same repository and branch, and use the default Blueprint path `render.yaml`. Enter the Vercel production origin for `FRONTEND_ORIGIN`, such as `https://hotel-rate-comparator.vercel.app`. Confirm the preview lists one Docker web service with the **Free** instance type and no disk. Deploy the Blueprint. If you previously deployed the paid services, remove those separately in Render once you have finished with them. Removing services from the YAML does not delete provisioned services.
4. Copy the Render web service's public `.onrender.com` URL. Open `<render-url>/health` and wait for `{"status":"ok"}`. In Vercel, go to **Project Settings > Environment Variables**, add `VITE_API_URL` for **Production**, and enter the Render URL without a path. Redeploy the latest Vercel production deployment so Vite reads the new value at build time.
5. Open the production frontend and search for Mumbai with any valid stay dates. Supplier B should win at $105 per night with the default mock settings. If the first request fails after a period of inactivity, open the Render health URL, wait for the cold start to finish, and retry.

If the Vercel domain changes, update `FRONTEND_ORIGIN` on Render. Vercel preview URLs need their own CORS configuration. Use the included domains and keep the Render workspace without a payment method so quota exhaustion pauses service or builds instead of incurring overage charges. See [Render Free limits](https://render.com/docs/free), [Render billing FAQ](https://render.com/docs/faq), and [Vercel Hobby limits](https://vercel.com/docs/plans/hobby).

Render can spin down the container after 15 minutes without inbound requests. Workflow history is lost on a restart, and any search interrupted by a restart must be retried. This deployment is an assessment demo with ephemeral workflow data.

### Check the container locally under the Free tier limit

With Docker running, execute these from the repository root:

```sh
docker build -f backend/Dockerfile -t hotel-rate-demo .
docker run --rm --name hotel-rate-demo --memory=512m --memory-swap=512m --cpus=0.1 -p 10000:10000 hotel-rate-demo
```

In a second terminal:

```sh
curl --fail http://localhost:10000/health
curl --fail -X POST http://localhost:10000/api/search-hotels \
  -H 'Content-Type: application/json' \
  -d '{"city":"Mumbai","checkIn":"2030-03-01","checkOut":"2030-03-03"}'
docker stats --no-stream hotel-rate-demo
```

The image bundles workflows during its build. It starts Temporal with a Go memory target, limits both Node.js heaps, and uses one workflow thread with a small cache and low concurrency. Those settings reduce memory use; the Docker memory limit is the actual cap. If Render logs show the container being killed for memory, treat the free deployment as unavailable at that workload.

## Checks

```sh
npm run build
npm run test:unit
npm test
```

`npm test` runs unit tests and all ten assessment scenarios against a real local Temporal development server with mocked supplier activities. It starts its own test server. On the first run the SDK downloads the Temporal CLI into `.temporal-bin/`. Set `TEMPORAL_CLI_PATH` to an absolute executable path to use an existing installation.

## Assumptions

- Supplier offers are fictional USD nightly prices. The dates are validated and forwarded, but mock prices are fixed for each supplier.
- With both suppliers in normal mode, Supplier B returns the cheapest rate.
- The development API binds to localhost. The Vite proxy forwards client disconnects to Express for cancellation. For hosted cancellation, the hosting proxy must also propagate the disconnect.
