// Bundled by deploy/build-demo.ts into deploy/worker.js, which the deployment
// manifest uploads. API calls go to the room handler; everything else falls
// through to the static demo assets (SPA fallback enabled in the manifest).
import { handleApi, type WorkerEnv } from "./api";

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === "/api" || pathname.startsWith("/api/")) {
      return handleApi(request, env);
    }
    return env.ASSETS.fetch(request);
  },
};
