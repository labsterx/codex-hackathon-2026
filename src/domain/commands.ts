import {
  createDefaultScene,
  createElement,
  newId,
  Scene,
  SceneElement,
  SceneTemplate,
  sceneTemplates,
  touchScene
} from "./scene";

export type CommandIntent =
  | { kind: "create"; template: SceneTemplate; count: number; topic: string }
  | { kind: "setTitle"; title: string }
  | { kind: "setSubtitle"; subtitle: string }
  | { kind: "highlight"; index: number }
  | { kind: "addItem"; label: string; body?: string }
  | { kind: "removeItem"; index: number }
  | { kind: "updateItem"; index: number; label?: string; body?: string }
  | { kind: "changeTemplate"; template: SceneTemplate }
  | { kind: "setTheme"; theme?: Scene["theme"]["name"]; accent?: Scene["theme"]["accent"] }
  | { kind: "simplify" }
  | { kind: "elaborate" }
  | { kind: "undo" }
  | { kind: "redo" }
  | { kind: "reset" }
  | { kind: "unknown"; reason: string };

export type CommandFeedback = {
  ok: boolean;
  message: string;
};

export type CommandLog = {
  id: string;
  input: string;
  message: string;
  ok: boolean;
  at: number;
};

export type PresentationState = {
  scene: Scene;
  past: Scene[];
  future: Scene[];
  history: CommandLog[];
};

type ExecutableIntent = Exclude<CommandIntent, { kind: "unknown" | "undo" | "redo" | "reset" }>;

const templateHints: Array<[SceneTemplate, RegExp]> = [
  ["barChart", /\b(bar\s*)?chart|graph|metric|metrics\b/i],
  ["timeline", /\btimeline|roadmap|milestones?\b/i],
  ["process", /\bprocess|flow|workflow|steps?|sequence\b/i],
  ["comparison", /\bcompare|comparison|versus|\bvs\.?\b|tradeoffs?\b/i],
  ["quote", /\bquote|testimonial|statement\b/i],
  ["cards", /\bcards?|pillars?|themes?|options?\b/i],
  ["bullets", /\bbullets?|list|points?|agenda\b/i],
  ["title", /\btitle|cover|opening\b/i]
];

const fillerWords = /\b(show|create|display|present|make|build|generate|a|an|the|slide|visual|simple|quick|clean|with|of)\b/gi;

const ordinalIndexes = new Map<string, number>([
  ["first", 0],
  ["1st", 0],
  ["second", 1],
  ["2nd", 1],
  ["third", 2],
  ["3rd", 2],
  ["fourth", 3],
  ["4th", 3],
  ["fifth", 4],
  ["5th", 4],
  ["sixth", 5],
  ["6th", 5],
  ["last", -1]
]);

export function createInitialState(): PresentationState {
  return {
    scene: createDefaultScene(),
    past: [],
    future: [],
    history: []
  };
}

export function parseCommand(input: string): CommandIntent {
  const raw = input.trim();
  const lower = raw.toLowerCase();

  if (!raw) {
    return { kind: "unknown", reason: "Type a command first." };
  }

  if (/^(undo|go back|previous)\b/i.test(raw)) {
    return { kind: "undo" };
  }

  if (/^(redo|go forward|next again)\b/i.test(raw)) {
    return { kind: "redo" };
  }

  if (/^(reset|clear|start over)\b/i.test(raw)) {
    return { kind: "reset" };
  }

  const titleMatch = raw.match(/\b(?:change|set|replace|rename|update)\s+(?:the\s+)?title\s+(?:to|with|as)\s+(.+)$/i);
  if (titleMatch?.[1]) {
    return { kind: "setTitle", title: cleanTitle(titleMatch[1]) };
  }

  const subtitleMatch = raw.match(/\b(?:change|set|replace|update)\s+(?:the\s+)?(?:subtitle|subhead|supporting line)\s+(?:to|with|as)\s+(.+)$/i);
  if (subtitleMatch?.[1]) {
    return { kind: "setSubtitle", subtitle: sentenceCase(subtitleMatch[1]) };
  }

  const highlightIndex = matchIndex(raw, /\b(?:highlight|emphasize|focus on|spotlight)\s+(?:the\s+)?(?:step|item|card|point|bar)?\s*([a-z0-9]+)\b/i);
  if (highlightIndex !== null) {
    return { kind: "highlight", index: highlightIndex };
  }

  const removeIndex = matchIndex(raw, /\b(?:remove|delete|drop|hide)\s+(?:the\s+)?(?:step|item|card|point|bar)?\s*([a-z0-9]+)\b/i);
  if (removeIndex !== null) {
    return { kind: "removeItem", index: removeIndex };
  }

  const updateItem = parseUpdateItem(raw);
  if (updateItem) {
    return updateItem;
  }

  const addItem = parseAddItem(raw);
  if (addItem) {
    return addItem;
  }

  const changeTemplate = parseTemplateChange(raw);
  if (changeTemplate) {
    return changeTemplate;
  }

  const theme = parseTheme(raw);
  if (theme) {
    return theme;
  }

  if (/\b(make it simpler|simplify|reduce|shorten)\b/i.test(raw)) {
    return { kind: "simplify" };
  }

  if (/\b(more detailed|add detail|expand|elaborate)\b/i.test(raw)) {
    return { kind: "elaborate" };
  }

  const template = detectTemplate(raw);
  const looksLikeCreate = /\b(show|create|display|present|make|build|generate|need|want|give me|replace this with|switch to)\b/i.test(raw);
  if (template && looksLikeCreate) {
    return {
      kind: "create",
      template,
      count: detectCount(raw, template),
      topic: detectTopic(raw, template)
    };
  }

  if (lower.includes("title")) {
    return { kind: "unknown", reason: "Try “change title to …” for title edits." };
  }

  return {
    kind: "unknown",
    reason: "Try commands like “show a 3-step roadmap for onboarding” or “highlight step 2”."
  };
}

export function applyCommand(state: PresentationState, input: string): { state: PresentationState; feedback: CommandFeedback } {
  return applyCommandIntent(state, input, parseCommand(input));
}

export function applyCommandIntent(state: PresentationState, input: string, intent: CommandIntent): { state: PresentationState; feedback: CommandFeedback } {
  const at = Date.now();

  const withLog = (nextState: PresentationState, feedback: CommandFeedback): PresentationState => ({
    ...nextState,
    history: [
      {
        id: newId("cmd"),
        input: input.trim(),
        message: feedback.message,
        ok: feedback.ok,
        at
      },
      ...nextState.history
    ].slice(0, 40)
  });

  if (intent.kind === "unknown") {
    const feedback = { ok: false, message: intent.reason };
    return { state: withLog(state, feedback), feedback };
  }

  if (intent.kind === "undo") {
    if (state.past.length === 0) {
      const feedback = { ok: false, message: "Nothing to undo yet." };
      return { state: withLog(state, feedback), feedback };
    }
    const [scene, ...past] = state.past;
    const feedback = { ok: true, message: "Restored the previous visual." };
    return {
      state: withLog({ ...state, scene, past, future: [state.scene, ...state.future] }, feedback),
      feedback
    };
  }

  if (intent.kind === "redo") {
    if (state.future.length === 0) {
      const feedback = { ok: false, message: "Nothing to redo yet." };
      return { state: withLog(state, feedback), feedback };
    }
    const [scene, ...future] = state.future;
    const feedback = { ok: true, message: "Reapplied the next visual." };
    return {
      state: withLog({ ...state, scene, past: [state.scene, ...state.past], future }, feedback),
      feedback
    };
  }

  if (intent.kind === "reset") {
    const feedback = { ok: true, message: "Reset to the waiting screen." };
    const scene = createDefaultScene();
    return {
      state: withLog({ scene, past: [state.scene, ...state.past], future: [], history: state.history }, feedback),
      feedback
    };
  }

  const nextScene = produceScene(state.scene, intent);
  if (!nextScene) {
    const feedback = { ok: false, message: "That command needs an existing visual with editable items." };
    return { state: withLog(state, feedback), feedback };
  }

  const feedback = feedbackFor(intent, nextScene);
  return {
    state: withLog({ ...state, scene: nextScene, past: [state.scene, ...state.past], future: [] }, feedback),
    feedback
  };
}

export function validateCommandIntent(value: unknown): CommandIntent | null {
  if (!value || typeof value !== "object" || !("kind" in value)) {
    return null;
  }

  const candidate = value as Record<string, unknown>;
  if (typeof candidate.kind !== "string") {
    return null;
  }

  switch (candidate.kind) {
    case "create":
      return isSceneTemplate(candidate.template) && typeof candidate.topic === "string"
        ? {
            kind: "create",
            template: candidate.template,
            count: clampCount(typeof candidate.count === "number" ? candidate.count : 3, candidate.template),
            topic: cleanTitle(candidate.topic)
          }
        : null;
    case "setTitle":
      return typeof candidate.title === "string" ? { kind: "setTitle", title: cleanTitle(candidate.title) } : null;
    case "setSubtitle":
      return typeof candidate.subtitle === "string" ? { kind: "setSubtitle", subtitle: sentenceCase(candidate.subtitle) } : null;
    case "highlight":
    case "removeItem":
      return typeof candidate.index === "number" ? { kind: candidate.kind, index: Math.trunc(candidate.index) } : null;
    case "addItem":
      return typeof candidate.label === "string"
        ? {
            kind: "addItem",
            label: cleanTitle(candidate.label),
            ...(typeof candidate.body === "string" ? { body: sentenceCase(candidate.body) } : {})
          }
        : null;
    case "updateItem":
      return typeof candidate.index === "number" && (typeof candidate.label === "string" || typeof candidate.body === "string")
        ? {
            kind: "updateItem",
            index: Math.trunc(candidate.index),
            ...(typeof candidate.label === "string" ? { label: cleanTitle(candidate.label) } : {}),
            ...(typeof candidate.body === "string" ? { body: sentenceCase(candidate.body) } : {})
          }
        : null;
    case "changeTemplate":
      return isSceneTemplate(candidate.template) ? { kind: "changeTemplate", template: candidate.template } : null;
    case "setTheme":
      return isThemeName(candidate.theme) || isAccent(candidate.accent)
        ? {
            kind: "setTheme",
            ...(isThemeName(candidate.theme) ? { theme: candidate.theme } : {}),
            ...(isAccent(candidate.accent) ? { accent: candidate.accent } : {})
          }
        : null;
    case "simplify":
    case "elaborate":
    case "undo":
    case "redo":
    case "reset":
      return { kind: candidate.kind };
    case "unknown":
      return typeof candidate.reason === "string" ? { kind: "unknown", reason: candidate.reason } : null;
    default:
      return null;
  }
}

function produceScene(scene: Scene, intent: ExecutableIntent): Scene | null {
  if (intent.kind === "create") {
    return createSceneFromIntent(intent.template, intent.count, intent.topic);
  }

  if (intent.kind === "setTitle") {
    return touchScene({ ...scene, title: intent.title });
  }

  if (intent.kind === "setSubtitle") {
    return touchScene({ ...scene, subtitle: intent.subtitle });
  }

  if (intent.kind === "highlight") {
    const index = resolveIndex(scene.elements, intent.index);
    const target = scene.elements[index];
    if (!target) {
      return null;
    }
    return touchScene({ ...scene, emphasis: { elementId: target.id, level: "strong" } });
  }

  if (intent.kind === "addItem") {
    if (scene.elements.length >= 12) {
      return null;
    }
    const nextElement = createElement(intent.label, scene.elements.length, intent.body);
    return touchScene({
      ...scene,
      elements: [...scene.elements, nextElement],
      emphasis: { elementId: nextElement.id, level: "strong" }
    });
  }

  if (intent.kind === "removeItem") {
    const index = resolveIndex(scene.elements, intent.index);
    if (!scene.elements[index]) {
      return null;
    }
    const elements = scene.elements.filter((_, elementIndex) => elementIndex !== index);
    return touchScene({
      ...scene,
      elements,
      emphasis: { level: "none" }
    });
  }

  if (intent.kind === "updateItem") {
    const index = resolveIndex(scene.elements, intent.index);
    if (!scene.elements[index]) {
      return null;
    }
    const elements = scene.elements.map((element, elementIndex) =>
      elementIndex === index
        ? {
            ...element,
            ...(intent.label ? { label: intent.label } : {}),
            ...(intent.body ? { body: intent.body } : {})
          }
        : element
    );
    return touchScene({
      ...scene,
      elements,
      emphasis: { elementId: elements[index].id, level: "strong" }
    });
  }

  if (intent.kind === "changeTemplate") {
    return touchScene({
      ...scene,
      template: intent.template,
      theme: {
        ...scene.theme,
        name: intent.template === "quote" ? "paper" : scene.theme.name,
        accent: intent.template === "comparison" ? "coral" : intent.template === "barChart" ? "lime" : scene.theme.accent
      },
      elements: normalizeElementsForTemplate(scene, intent.template),
      emphasis: { level: "none" }
    });
  }

  if (intent.kind === "setTheme") {
    return touchScene({
      ...scene,
      theme: {
        ...scene.theme,
        ...(intent.theme ? { name: intent.theme } : {}),
        ...(intent.accent ? { accent: intent.accent } : {})
      }
    });
  }

  if (intent.kind === "simplify") {
    const simplified = scene.elements.slice(0, Math.min(3, scene.elements.length)).map((element) => ({
      ...element,
      body: element.body ? summarize(element.body) : undefined
    }));
    return touchScene({
      ...scene,
      subtitle: scene.subtitle ? summarize(scene.subtitle) : scene.subtitle,
      elements: simplified,
      theme: { ...scene.theme, density: "compact" },
      emphasis: { level: "none" }
    });
  }

  if (intent.kind === "elaborate") {
    const elements = scene.elements.map((element, index) => ({
      ...element,
      body: element.body && element.body.length > 36 ? element.body : detailFor(scene.template, element.label, index)
    }));
    return touchScene({
      ...scene,
      subtitle: scene.subtitle ?? "Expanded with a little more context for live explanation.",
      elements,
      theme: { ...scene.theme, density: "normal" }
    });
  }

  return null;
}

function createSceneFromIntent(template: SceneTemplate, count: number, topic: string): Scene {
  const title = buildTitle(template, topic);
  const elements = buildElements(template, count, topic);

  return {
    id: newId(),
    template,
    title,
    subtitle: subtitleFor(template, topic),
    elements,
    emphasis: { level: "none" },
    theme: {
      name: template === "quote" ? "paper" : "midnight",
      accent: template === "comparison" ? "coral" : template === "barChart" ? "lime" : "cyan",
      density: "normal"
    },
    updatedAt: Date.now()
  };
}

function detectTemplate(input: string): SceneTemplate | null {
  for (const [template, pattern] of templateHints) {
    if (pattern.test(input)) {
      return template;
    }
  }
  return null;
}

function detectCount(input: string, template: SceneTemplate): number {
  const countMatch = input.match(/\b(\d+)\s*[- ]?(?:step|part|card|item|point|bullet|bar|milestone|phase|pillar|option)s?\b/i);
  const parsed = countMatch?.[1] ? Number(countMatch[1]) : defaultCount(template);
  return clampCount(parsed, template);
}

function detectTopic(input: string, template: SceneTemplate): string {
  const compareMatch = input.match(/\bcompare\s+(.+?)\s+(?:and|vs\.?|versus)\s+(.+)$/i) ?? input.match(/\b(.+?)\s+(?:vs\.?|versus)\s+(.+)$/i);
  if (template === "comparison" && compareMatch?.[1] && compareMatch?.[2]) {
    return `${cleanTitle(compareMatch[1])} vs ${cleanTitle(compareMatch[2])}`;
  }

  const topicMatch = input.match(/\b(?:for|about|on|around)\s+(.+)$/i);
  if (topicMatch?.[1]) {
    return cleanTitle(topicMatch[1]);
  }

  const withoutLead = input
    .replace(fillerWords, " ")
    .replace(/\b\d+\s*[- ]?(?:step|part|card|item|point|bullet|bar|milestone|phase|pillar|option)s?\b/gi, " ")
    .replace(new RegExp(`\\b(${sceneTemplates.join("|")}|bar chart|roadmap|timeline|process|flow|comparison|quote)\\b`, "gi"), " ")
    .replace(/\s+/g, " ")
    .trim();

  return cleanTitle(withoutLead || fallbackTopic(template));
}

function buildTitle(template: SceneTemplate, topic: string): string {
  if (template === "quote") {
    return topic || "Key Message";
  }

  if (template === "barChart") {
    return `${topic} Metrics`;
  }

  if (template === "comparison" && topic.includes(" vs ")) {
    return topic;
  }

  return topic || fallbackTopic(template);
}

function subtitleFor(template: SceneTemplate, topic: string): string | undefined {
  const lower = topic.toLowerCase();
  if (template === "timeline" || lower.includes("roadmap")) {
    return "A clear sequence from start to finish.";
  }
  if (template === "process") {
    return "A step-by-step path for the audience to follow.";
  }
  if (template === "comparison") {
    return "Two options, shown side by side.";
  }
  if (template === "barChart") {
    return "Directional values for live discussion.";
  }
  return undefined;
}

function buildElements(template: SceneTemplate, count: number, topic: string): SceneElement[] {
  if (template === "title" || template === "quote") {
    return [
      createElement(
        template === "quote" ? "“The point should be visible while the speaker is saying it.”" : topic,
        0,
        template === "quote" ? "Use quotes for emphasis, transitions, or audience takeaways." : undefined
      )
    ];
  }

  if (template === "comparison") {
    const [left, right] = topic.includes(" vs ") ? topic.split(" vs ").slice(0, 2) : ["Current", "Proposed"];
    return [
      createElement(cleanTitle(left), 0, "What the audience already understands."),
      createElement(cleanTitle(right), 1, "The alternative you want them to consider.")
    ];
  }

  const labels = labelsFor(template, count, topic);
  return labels.map((label, index) =>
    createElement(
      label,
      index,
      bodyFor(template, index),
      template === "barChart" ? [72, 54, 88, 43, 66, 79][index] ?? 50 : undefined
    )
  );
}

function labelsFor(template: SceneTemplate, count: number, topic: string): string[] {
  const normalized = topic.toLowerCase();
  const onboarding = normalized.includes("onboarding");
  const presets: Record<string, string[]> = {
    timeline: ["Now", "Next", "Later"],
    process: onboarding ? ["Welcome", "Setup", "First Win"] : ["Prepare", "Run", "Review"],
    cards: ["Audience", "Message", "Moment", "Action"],
    bullets: ["Main idea", "Supporting point", "Audience takeaway"],
    barChart: ["Reach", "Clarity", "Trust", "Momentum"]
  };

  const base = presets[template] ?? ["One", "Two", "Three"];
  return Array.from({ length: count }, (_, index) => base[index] ?? `Item ${index + 1}`);
}

function bodyFor(template: SceneTemplate, index: number): string | undefined {
  const bodies: Partial<Record<SceneTemplate, string[]>> = {
    timeline: ["Set context and align expectations.", "Move through the core change.", "Land the decision or next action."],
    process: ["Give the audience a clear entry point.", "Keep each move visible and focused.", "End with a concrete result."],
    cards: ["A compact idea that can stand on its own.", "A supporting angle for the current point.", "A useful contrast or example.", "A next action."],
    bullets: ["One sentence is enough for a live visual.", "Keep the speaker, not the screen, in charge.", "Let the operator adjust details as needed."]
  };
  return bodies[template]?.[index];
}

function feedbackFor(intent: CommandIntent, scene: Scene): CommandFeedback {
  if (intent.kind === "create") {
    return { ok: true, message: `Showing ${readableTemplate(scene.template)}: ${scene.title}` };
  }
  if (intent.kind === "setTitle") {
    return { ok: true, message: "Updated the title." };
  }
  if (intent.kind === "setSubtitle") {
    return { ok: true, message: "Updated the subtitle." };
  }
  if (intent.kind === "highlight") {
    return { ok: true, message: `Highlighted item ${intent.index + 1}.` };
  }
  if (intent.kind === "addItem") {
    return { ok: true, message: `Added “${intent.label}”.` };
  }
  if (intent.kind === "removeItem") {
    return { ok: true, message: "Removed the requested item." };
  }
  if (intent.kind === "updateItem") {
    return { ok: true, message: `Updated item ${intent.index + 1}.` };
  }
  if (intent.kind === "changeTemplate") {
    return { ok: true, message: `Converted to ${readableTemplate(scene.template)}.` };
  }
  if (intent.kind === "setTheme") {
    return { ok: true, message: "Updated the visual style." };
  }
  if (intent.kind === "simplify") {
    return { ok: true, message: "Simplified the current visual." };
  }
  if (intent.kind === "elaborate") {
    return { ok: true, message: "Added more detail to the current visual." };
  }
  return { ok: true, message: "Updated the visual." };
}

function readableTemplate(template: SceneTemplate): string {
  return template === "barChart" ? "bar chart" : template;
}

function defaultCount(template: SceneTemplate): number {
  return template === "comparison" ? 2 : template === "title" || template === "quote" ? 1 : 3;
}

function clampCount(value: number, template: SceneTemplate): number {
  return Math.max(1, Math.min(Math.trunc(value), template === "comparison" ? 2 : 6));
}

function fallbackTopic(template: SceneTemplate): string {
  const topics: Record<SceneTemplate, string> = {
    title: "Opening Thought",
    bullets: "Key Points",
    cards: "Core Ideas",
    timeline: "Roadmap",
    process: "Process",
    comparison: "Comparison",
    quote: "Key Message",
    barChart: "Progress"
  };
  return topics[template];
}

function cleanTitle(value: string): string {
  const cleaned = value.replace(/[.!?]+$/g, "").replace(/\s+/g, " ").trim();
  if (!cleaned) {
    return "Untitled";
  }
  return cleaned
    .split(" ")
    .map((word) => {
      if (/^[A-Z0-9]{2,}$/.test(word)) {
        return word;
      }
      return word.slice(0, 1).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(" ");
}

function summarize(value: string): string {
  const words = value.split(/\s+/).filter(Boolean);
  return words.length <= 10 ? value : `${words.slice(0, 10).join(" ")}.`;
}

function sentenceCase(value: string): string {
  const cleaned = value.replace(/[.!?]+$/g, "").replace(/\s+/g, " ").trim();
  return cleaned ? cleaned.slice(0, 1).toUpperCase() + cleaned.slice(1) : "Updated supporting line";
}

function matchIndex(input: string, pattern: RegExp): number | null {
  const match = input.match(pattern);
  if (!match?.[1]) {
    return null;
  }
  return indexFromToken(match[1]);
}

function indexFromToken(token: string): number | null {
  const normalized = token.toLowerCase();
  if (ordinalIndexes.has(normalized)) {
    return ordinalIndexes.get(normalized) ?? null;
  }
  if (/^\d+$/.test(normalized)) {
    return Number(normalized) - 1;
  }
  return null;
}

function parseUpdateItem(input: string): CommandIntent | null {
  const labelMatch =
    input.match(/\b(?:rename|change|update|replace)\s+(?:the\s+)?(?:(?:step|item|card|point|bar)\s*)?([a-z0-9]+)(?:\s*(?:step|item|card|point|bar))?\s+(?:to|as|with|into)\s+(.+)$/i) ??
    input.match(/\bmake\s+(?:the\s+)?(?:(?:step|item|card|point|bar)\s*)?([a-z0-9]+)(?:\s*(?:step|item|card|point|bar))?\s+(?:say|read)\s+(.+)$/i);

  if (labelMatch?.[1] && labelMatch?.[2]) {
    const index = indexFromToken(labelMatch[1]);
    if (index !== null) {
      return { kind: "updateItem", index, label: cleanTitle(stripItemPrefix(labelMatch[2])) };
    }
  }

  const bodyMatch = input.match(
    /\b(?:change|update|replace|add)\s+(?:the\s+)?(?:detail|description|note|body)\s+(?:for|of|on|to)\s+(?:the\s+)?(?:(?:step|item|card|point|bar)\s*)?([a-z0-9]+)(?:\s*(?:step|item|card|point|bar))?\s+(?:to|with|as)\s+(.+)$/i
  );
  if (bodyMatch?.[1] && bodyMatch?.[2]) {
    const index = indexFromToken(bodyMatch[1]);
    if (index !== null) {
      return { kind: "updateItem", index, body: sentenceCase(bodyMatch[2]) };
    }
  }

  return null;
}

function parseAddItem(input: string): CommandIntent | null {
  const match =
    input.match(/\b(?:add|include|append)\s+(?:a|an|another|new|one)?\s*(?:step|item|card|point|bar|bullet)?\s*(?:about|for|called|named|on|that says)?\s+(.+)$/i) ??
    input.match(/\bwe also need\s+(.+)$/i);

  if (!match?.[1]) {
    return null;
  }

  const [labelPart, bodyPart] = match[1].split(/\s+(?:because|so that|with detail|with details|described as)\s+/i);
  return {
    kind: "addItem",
    label: cleanTitle(stripItemPrefix(labelPart)),
    ...(bodyPart ? { body: sentenceCase(bodyPart) } : {})
  };
}

function parseTemplateChange(input: string): CommandIntent | null {
  if (!/\b(turn|convert|switch|change|transform)\b.+\b(to|into|as)\b/i.test(input)) {
    return null;
  }
  const template = detectTemplate(input);
  return template ? { kind: "changeTemplate", template } : null;
}

function parseTheme(input: string): CommandIntent | null {
  const lower = input.toLowerCase();
  const theme = /\b(brighter|light|paper|white background)\b/.test(lower)
    ? "paper"
    : /\b(dark|midnight)\b/.test(lower)
      ? "midnight"
      : /\b(high contrast|contrast)\b/.test(lower)
        ? "contrast"
        : undefined;

  const accent = /\b(warm|warmer|coral|orange|red)\b/.test(lower)
    ? "coral"
    : /\b(green|lime|energetic)\b/.test(lower)
      ? "lime"
      : /\b(gold|yellow)\b/.test(lower)
        ? "gold"
        : /\b(cyan|blue|cool)\b/.test(lower)
          ? "cyan"
          : undefined;

  if (!theme && !accent) {
    return null;
  }

  if (!/\b(make|use|set|switch|change|turn|style|feel|background|accent|color|colour)\b/i.test(input)) {
    return null;
  }

  return { kind: "setTheme", theme, accent };
}

function stripItemPrefix(value: string): string {
  return value
    .replace(/^(?:a|an|the)\s+/i, "")
    .replace(/^(?:step|item|card|point|bar|bullet)\s+/i, "")
    .trim();
}

function resolveIndex(elements: SceneElement[], index: number): number {
  return index === -1 ? elements.length - 1 : index;
}

function normalizeElementsForTemplate(scene: Scene, template: SceneTemplate): SceneElement[] {
  if (template === "title" || template === "quote") {
    return scene.elements.slice(0, 1);
  }

  if (template === "comparison") {
    const elements = scene.elements.slice(0, 2);
    return elements.length >= 2 ? elements : buildElements("comparison", 2, scene.title);
  }

  if (scene.elements.length > 0) {
    return scene.elements.slice(0, template === "barChart" ? 6 : 12).map((element, index) => ({
      ...element,
      value: template === "barChart" ? element.value ?? [72, 54, 88, 43, 66, 79][index] ?? 50 : element.value
    }));
  }

  return buildElements(template, defaultCount(template), scene.title);
}

function detailFor(template: SceneTemplate, label: string, index: number): string {
  if (template === "barChart") {
    return `${label} gives the audience a directional signal they can compare at a glance.`;
  }
  if (template === "comparison") {
    return index === 0 ? "Use this side to anchor the current reality." : "Use this side to make the proposed shift concrete.";
  }
  return `${label} should be explained in one clear sentence while the visual stays readable.`;
}

function isSceneTemplate(value: unknown): value is SceneTemplate {
  return typeof value === "string" && sceneTemplates.includes(value as SceneTemplate);
}

function isThemeName(value: unknown): value is Scene["theme"]["name"] {
  return value === "midnight" || value === "paper" || value === "contrast";
}

function isAccent(value: unknown): value is Scene["theme"]["accent"] {
  return value === "cyan" || value === "coral" || value === "lime" || value === "gold";
}
