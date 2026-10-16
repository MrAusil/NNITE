import { createLovableAiGatewayProvider } from "./ai-gateway.server";
import { createServerFn } from "@tanstack/react-start";
import { generateText } from "ai";
import { z } from "zod";

const ACTIONS = {
  rewrite:
    "Rewrite the text so it is clearer, tighter and more professional. Preserve meaning, tone-appropriate for academic or business documents. Return only the rewritten text.",
  grammar:
    "Correct grammar, spelling and punctuation. Change nothing else. Return only the corrected text.",
  formatting:
    "Improve the structure of this document text: add clear headings, consistent capitalisation, and short paragraphs or bullet lists where useful. Return only the formatted text.",
  suggestions:
    "Review this document text and return 4-6 short, specific improvement suggestions as a bulleted list. Return only the list.",
  resume:
    "Rewrite this resume content using strong action verbs and quantified achievements. Keep it concise and ATS friendly. Return only the improved text.",
  assignment:
    "Reformat this content as a well structured academic assignment answer with a short introduction, numbered points and a conclusion. Return only the formatted text.",
} as const;

const Input = z.object({
  action: z.enum(["rewrite", "grammar", "formatting", "suggestions", "resume", "assignment"]),
  text: z.string().min(1).max(8000),
});

export const runAssistant = createServerFn({ method: "POST" })
  .validator((input: unknown) => Input.parse(input))
  .handler(async ({ data }) => {
    const key = process.env.LOVABLE_API_KEY;
    if (!key) throw new Error("AI writing tools are not configured for this deployment.");

    const gateway = createLovableAiGatewayProvider(key);
    const { text } = await generateText({
      model: gateway("google/gemini-3-flash"),
      system: `You are the writing assistant inside NITE, a desktop publishing application used by students, teachers and small businesses. ${ACTIONS[data.action]} Never add commentary, preambles or markdown code fences.`,
      prompt: data.text,
    });

    return { result: text.trim() };
  });
