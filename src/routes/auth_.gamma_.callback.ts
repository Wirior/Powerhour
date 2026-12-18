import { createFileRoute } from "@tanstack/react-router";

// Gamma redirects back here with the authorization code.
export const Route = createFileRoute("/auth_/gamma_/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { finishGammaLogin } = await import("@/lib/gamma.server");
        return finishGammaLogin(request);
      },
    },
  },
});
