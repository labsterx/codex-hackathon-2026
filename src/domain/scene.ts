import { z } from "zod";

export const sceneTemplates = [
  "title",
  "bullets",
  "cards",
  "timeline",
  "process",
  "comparison",
  "quote",
  "barChart"
] as const;

export const sceneTemplateSchema = z.enum(sceneTemplates);

export type SceneTemplate = (typeof sceneTemplates)[number];

export const sceneElementSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).max(90),
  body: z.string().max(220).optional(),
  value: z.number().min(0).max(100).optional(),
  accent: z.string().max(40).optional()
});

export const sceneSchema = z.object({
  id: z.string().min(1),
  template: sceneTemplateSchema,
  title: z.string().min(1).max(120),
  subtitle: z.string().max(180).optional(),
  elements: z.array(sceneElementSchema).max(12),
  emphasis: z
    .object({
      elementId: z.string().optional(),
      level: z.enum(["none", "soft", "strong"])
    })
    .default({ level: "none" }),
  theme: z
    .object({
      name: z.enum(["midnight", "paper", "contrast"]),
      accent: z.enum(["cyan", "coral", "lime", "gold"]),
      density: z.enum(["normal", "compact"])
    })
    .default({ name: "midnight", accent: "cyan", density: "normal" }),
  updatedAt: z.number()
});

export type SceneElement = z.infer<typeof sceneElementSchema>;
export type Scene = z.infer<typeof sceneSchema>;

export function newId(prefix = "scene"): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function validateScene(value: unknown): Scene | null {
  const result = sceneSchema.safeParse(value);
  return result.success ? result.data : null;
}

export function touchScene(scene: Scene): Scene {
  return { ...scene, updatedAt: Date.now() };
}

export function createDefaultScene(): Scene {
  return {
    id: newId(),
    template: "title",
    title: "Ready When You Are",
    subtitle: "Type a command to generate the first visual.",
    elements: [],
    emphasis: { level: "none" },
    theme: { name: "midnight", accent: "cyan", density: "normal" },
    updatedAt: Date.now()
  };
}

export function createElement(label: string, index: number, body?: string, value?: number): SceneElement {
  return {
    id: `el-${index + 1}-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "item"}`,
    label,
    ...(body ? { body } : {}),
    ...(typeof value === "number" ? { value } : {})
  };
}
