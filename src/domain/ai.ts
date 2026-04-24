import { CommandIntent, parseCommand, validateCommandIntent } from "./commands";
import { Scene } from "./scene";

export type InterpretationResult = {
  intent: CommandIntent;
  source: "local" | "openai";
  message?: string;
};

export async function interpretCommand(input: string, scene: Scene): Promise<InterpretationResult> {
  const localIntent = parseCommand(input);

  if (localIntent.kind !== "unknown" || isControlIntent(localIntent)) {
    return { intent: localIntent, source: "local" };
  }

  try {
    const response = await fetch("/api/interpret-command", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input, scene })
    });

    if (!response.ok) {
      return { intent: localIntent, source: "local", message: "OpenAI interpretation was unavailable." };
    }

    const payload = (await response.json()) as { intent?: unknown; source?: string; message?: string };
    const intent = validateCommandIntent(payload.intent);
    if (intent) {
      return { intent, source: payload.source === "openai" ? "openai" : "local", message: payload.message };
    }
  } catch {
    return { intent: localIntent, source: "local", message: "OpenAI interpretation was unavailable." };
  }

  return { intent: localIntent, source: "local" };
}

function isControlIntent(intent: CommandIntent): boolean {
  return intent.kind === "undo" || intent.kind === "redo" || intent.kind === "reset";
}
