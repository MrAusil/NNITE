import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

/** Shared provider for Lovable AI Gateway. Server-only. */
export function createLovableAiGatewayProvider(apiKey: string) {
  return createOpenAICompatible({
    name: "lovable-gateway",
    baseURL: "https://ai.gateway.lovable.dev/v1",
    headers: { "Lovable-API-Key": apiKey },
  });
}
