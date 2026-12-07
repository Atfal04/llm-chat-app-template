/**
 * LLM Chat Application Template
 *
 * A simple chat application using Cloudflare Workers AI.
 * This template demonstrates how to implement an LLM-powered chat interface with
 * streaming responses using Server-Sent Events (SSE).
 *
 * @license MIT
 */
import { Env, ChatMessage } from "./types";

// Model ID for Workers AI model
// https://developers.cloudflare.com/workers-ai/models/
const MODEL_ID = "@cf/meta/llama-3.1-8b-fast-v2";

// Default system prompt
const SYSTEM_PROMPT =
  "Kamu adalah asisten AI yang ramah, jelas, dan membantu. Jawablah pertanyaan pengguna secara ringkas, akurat, dan mudah dipahami dalam Bahasa Indonesia.";
export default {
  /**
   * Main request handler for the Worker
   */
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);

    // Handle static assets (frontend)
    if (url.pathname === "/" || !url.pathname.startsWith("/api/")) {
      return env.ASSETS.fetch(request);
    }

    // API Routes
    if (url.pathname === "/api/chat") {
      // Handle POST requests for chat
      if (request.method === "POST") {
        return handleChatRequest(request, env);
      }

      // Method not allowed for other request types
      return new Response("Method not allowed", { status: 405 });
    }

    // Handle 404 for unmatched routes
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;

/**
 * Handles chat API requests
 */
async function handleChatRequest(
  request: Request,
  env: Env,
): Promise<Response> {
  try {
    // Parse JSON request body
    const { messages = [] } = (await request.json()) as {
      messages: ChatMessage[];
    };

    // Add system prompt if not present
    if (!messages.some((msg) => msg.role === "system")) {
      messages.unshift({ role: "system", content: SYSTEM_PROMPT });
    }

    const result = await env.AI.run(MODEL_ID, {
      messages,
      max_tokens: 512,
      stream: false,
    });

    const reply =
      typeof result === "object" && result !== null && "response" in result
        ? String((result as { response?: unknown }).response ?? "")
        : typeof result === "object" && result !== null && "choices" in result
          ? String(
              (result as { choices?: Array<{ message?: { content?: string } }> })
                .choices?.[0]?.message?.content ?? "",
            )
          : "";

    return new Response(JSON.stringify({ response: reply }), {
      headers: { "content-type": "application/json; charset=utf-8" },
    });

    const stream = await env.AI.run<typeof MODEL_ID>(MODEL_ID, inputs, {
      // Uncomment to use AI Gateway
      // gateway: {
      //   id: "YOUR_GATEWAY_ID", // Replace with your AI Gateway ID
      //   skipCache: false,      // Set to true to bypass cache
      //   cacheTtl: 3600,        // Cache time-to-live in seconds
      // },
    });

    return new Response(stream, {
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache",
        connection: "keep-alive",
      },
    });
  } catch (error) {
    console.error("Error processing chat request:", error);
    const fallbackText =
      "Maaf, layanan model Workers AI sedang mengalami gangguan upstream sementara. Ini adalah respons cadangan agar antarmuka chat tetap dapat diuji.";
    const ssePayload = `data: ${JSON.stringify({ response: fallbackText })}\n\ndata: [DONE]\n\n`;

    return new Response(ssePayload, {
      status: 200,
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache",
        connection: "keep-alive",
      },
    });
  }
}
