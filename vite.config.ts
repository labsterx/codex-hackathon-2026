import react from "@vitejs/plugin-react";
import OpenAI from "openai";
import { loadEnv, type Plugin } from "vite";
import { defineConfig } from "vitest/config";

const intentSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    kind: {
      type: "string",
      enum: [
        "create",
        "setTitle",
        "setSubtitle",
        "highlight",
        "addItem",
        "removeItem",
        "updateItem",
        "changeTemplate",
        "setTheme",
        "simplify",
        "elaborate",
        "undo",
        "redo",
        "reset",
        "unknown"
      ]
    },
    template: {
      anyOf: [
        { type: "string", enum: ["title", "bullets", "cards", "timeline", "process", "comparison", "quote", "barChart"] },
        { type: "null" }
      ]
    },
    count: { anyOf: [{ type: "integer", minimum: 1, maximum: 6 }, { type: "null" }] },
    topic: { anyOf: [{ type: "string", maxLength: 120 }, { type: "null" }] },
    title: { anyOf: [{ type: "string", maxLength: 120 }, { type: "null" }] },
    subtitle: { anyOf: [{ type: "string", maxLength: 180 }, { type: "null" }] },
    index: { anyOf: [{ type: "integer", minimum: -1, maximum: 11 }, { type: "null" }] },
    label: { anyOf: [{ type: "string", maxLength: 90 }, { type: "null" }] },
    body: { anyOf: [{ type: "string", maxLength: 220 }, { type: "null" }] },
    theme: { anyOf: [{ type: "string", enum: ["midnight", "paper", "contrast"] }, { type: "null" }] },
    accent: { anyOf: [{ type: "string", enum: ["cyan", "coral", "lime", "gold"] }, { type: "null" }] },
    reason: { anyOf: [{ type: "string", maxLength: 160 }, { type: "null" }] }
  },
  required: ["kind", "template", "count", "topic", "title", "subtitle", "index", "label", "body", "theme", "accent", "reason"]
} as const;

function openAiCommandInterpreter(mode: string): Plugin {
  const env = loadEnv(mode, process.cwd(), "");
  const apiKey = env.OPENAI_API_KEY;
  const model = env.OPENAI_MODEL || "gpt-5.4-mini";
  const transcriptionModel = env.OPENAI_TRANSCRIBE_MODEL || "gpt-4o-transcribe";
  const client = apiKey ? new OpenAI({ apiKey }) : null;

  return {
    name: "openai-command-interpreter",
    configureServer(server) {
      server.middlewares.use("/api/interpret-command", async (req, res) => {
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end(JSON.stringify({ intent: null, source: "local", message: "Method not allowed." }));
          return;
        }

        if (!client) {
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ intent: null, source: "local", message: "OPENAI_API_KEY is not set." }));
          return;
        }

        try {
          const body = await readJsonBody(req);
          const input = typeof body.input === "string" ? body.input : "";
          const scene = body.scene && typeof body.scene === "object" ? (body.scene as Record<string, unknown>) : {};

          const response = await client.responses.create({
            model,
            input: [
              {
                role: "system",
                content:
                  "You interpret live presentation control text into one safe command intent. Return only the JSON object matching the schema. Prefer editing the current scene for follow-up language like this/it/current. Use zero-based item indexes; last means -1. Use unknown only when the request cannot map to the supported intents."
              },
              {
                role: "user",
                content: JSON.stringify({
                  command: input,
                  currentScene: {
                    template: scene.template,
                    title: scene.title,
                    subtitle: scene.subtitle,
                    elements: Array.isArray(scene.elements)
                      ? scene.elements.map((element: Record<string, unknown>, index: number) => ({
                          index,
                          label: element.label,
                          body: element.body,
                          value: element.value
                        }))
                      : [],
                    theme: scene.theme
                  }
                })
              }
            ],
            text: {
              format: {
                type: "json_schema",
                name: "live_visual_command_intent",
                strict: true,
                schema: intentSchema
              }
            }
          });

          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ intent: JSON.parse(response.output_text), source: "openai", model }));
        } catch (error) {
          res.statusCode = 200;
          res.setHeader("Content-Type", "application/json");
          res.end(
            JSON.stringify({
              intent: null,
              source: "local",
              message: error instanceof Error ? error.message : "OpenAI interpretation failed."
            })
          );
        }
      });

      server.middlewares.use("/api/transcribe-command", async (req, res) => {
        if (req.method !== "POST") {
          res.statusCode = 405;
          res.end(JSON.stringify({ text: "", message: "Method not allowed." }));
          return;
        }

        if (!client) {
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ text: "", message: "OPENAI_API_KEY is not set." }));
          return;
        }

        try {
          const body = await readJsonBody(req, 8_000_000);
          const audio = typeof body.audio === "string" ? body.audio : "";
          const mimeType = typeof body.mimeType === "string" ? body.mimeType : "audio/webm";
          if (!audio) {
            throw new Error("No audio was provided.");
          }

          const buffer = Buffer.from(audio, "base64");
          const file = new File([buffer], fileNameForMimeType(mimeType), { type: mimeType });
          const transcription = await client.audio.transcriptions.create({
            file,
            model: transcriptionModel
          });

          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ text: transcription.text ?? "", model: transcriptionModel }));
        } catch (error) {
          res.statusCode = 200;
          res.setHeader("Content-Type", "application/json");
          res.end(
            JSON.stringify({
              text: "",
              message: error instanceof Error ? error.message : "Voice transcription failed."
            })
          );
        }
      });
    }
  };
}

function readJsonBody(req: NodeJS.ReadableStream, maxBytes = 80_000): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > maxBytes) {
        reject(new Error("Request body is too large."));
      }
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(raw || "{}"));
      } catch {
        reject(new Error("Invalid JSON request."));
      }
    });
    req.on("error", reject);
  });
}

function fileNameForMimeType(mimeType: string): string {
  if (mimeType.includes("mp4")) {
    return "command.m4a";
  }
  if (mimeType.includes("ogg")) {
    return "command.ogg";
  }
  if (mimeType.includes("wav")) {
    return "command.wav";
  }
  return "command.webm";
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), openAiCommandInterpreter(mode)],
  test: {
    environment: "jsdom",
    globals: true,
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx"],
    setupFiles: "./src/test/setup.ts",
    css: true
  }
}));
