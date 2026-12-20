"use server";

import { requireUser } from "@/lib/data";
import { todayISO } from "@/lib/dates";
import { fromAi, PRINT_TOOL, printPrompt } from "@/lib/finance/ai-read";
import type { ScreenRead } from "@/lib/finance/card-bill";

export type AiRead =
  { ok: true; read: ScreenRead } | { ok: false; off?: boolean };

// Modelo de imagem mais barato; a chave fica só no servidor (variável ANTHROPIC_API_KEY na Vercel).
const MODEL = "claude-haiku-5-5";

/**
 * Lê um print (JPEG reduzido no celular) com IA. O print não é guardado.
 * Sem a chave configurada ou com erro, devolve ok:false e o app usa a leitura no celular.
 */
export async function readPrintWithAi(image: string): Promise<AiRead> {
  await requireUser();
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return { ok: false, off: true };
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(
    image,
  );
  if (!m || m[2].length > 1_300_000) return { ok: false };
  const today = todayISO();
  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 600,
        tools: [PRINT_TOOL],
        tool_choice: { type: "tool", name: PRINT_TOOL.name },
        messages: [
          {
            role: "user",
            content: [
              {
                type: "image",
                source: {
                  type: "base64",
                  media_type: `image/${m[1]}`,
                  data: m[2],
                },
              },
              { type: "text", text: printPrompt(today) },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
      console.error("leitura com IA falhou", res.status);
      return { ok: false };
    }
    const body = (await res.json()) as {
      content?: { type: string; input?: unknown }[];
    };
    const tool = body.content?.find((c) => c.type === "tool_use");
    const read = fromAi(tool?.input, today);
    return read ? { ok: true, read } : { ok: false };
  } catch (e) {
    console.error("leitura com IA falhou", String(e));
    return { ok: false };
  }
}
