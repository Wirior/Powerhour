import { createFileRoute } from "@tanstack/react-router";

// Starts Gamma login: redirects to Gamma's authorize endpoint.
export const Route = createFileRoute("/auth_/gamma")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { startGammaLogin } = await import("@/lib/gamma.server");
        return startGammaLogin(request);
      },
    },
  },
});
