import { describe, expect, it } from "vitest";
import { applyCommand, createInitialState, parseCommand } from "../src/domain/commands";

describe("parseCommand", () => {
  it("parses natural-ish creation commands", () => {
    expect(parseCommand("show a 3-step roadmap for onboarding")).toEqual({
      kind: "create",
      template: "timeline",
      count: 3,
      topic: "Onboarding"
    });
  });

  it("parses title edits", () => {
    expect(parseCommand("change title to Q3 Launch Plan")).toEqual({
      kind: "setTitle",
      title: "Q3 Launch Plan"
    });
  });

  it("parses highlight commands as zero-based item indexes", () => {
    expect(parseCommand("highlight step 2")).toEqual({ kind: "highlight", index: 1 });
    expect(parseCommand("please focus on the second card")).toEqual({ kind: "highlight", index: 1 });
  });

  it("parses more conversational creation requests", () => {
    expect(parseCommand("I need a timeline about launch readiness")).toEqual({
      kind: "create",
      template: "timeline",
      count: 3,
      topic: "Launch Readiness"
    });
  });

  it("parses natural follow-up edits", () => {
    expect(parseCommand("add a step about training")).toEqual({
      kind: "addItem",
      label: "Training"
    });
    expect(parseCommand("rename the second card to Risk")).toEqual({
      kind: "updateItem",
      index: 1,
      label: "Risk"
    });
    expect(parseCommand("turn this into a bullet list")).toEqual({
      kind: "changeTemplate",
      template: "bullets"
    });
    expect(parseCommand("make it warmer and brighter")).toEqual({
      kind: "setTheme",
      theme: "paper",
      accent: "coral"
    });
  });

  it("returns a useful unknown intent for ambiguous commands", () => {
    const result = parseCommand("please improve it");
    expect(result.kind).toBe("unknown");
    if (result.kind === "unknown") {
      expect(result.reason).toContain("Try commands");
    }
  });
});

describe("applyCommand", () => {
  it("creates, updates, highlights, simplifies, and undoes scenes", () => {
    let state = createInitialState();

    let result = applyCommand(state, "show a 4-card visual about customer trust");
    state = result.state;
    expect(result.feedback.ok).toBe(true);
    expect(state.scene.template).toBe("cards");
    expect(state.scene.elements).toHaveLength(4);

    result = applyCommand(state, "change title to Trust Signals");
    state = result.state;
    expect(state.scene.title).toBe("Trust Signals");

    result = applyCommand(state, "highlight card 2");
    state = result.state;
    expect(state.scene.emphasis.elementId).toBe(state.scene.elements[1].id);

    result = applyCommand(state, "make it simpler");
    state = result.state;
    expect(state.scene.elements).toHaveLength(3);
    expect(state.scene.theme.density).toBe("compact");

    result = applyCommand(state, "undo");
    state = result.state;
    expect(result.feedback.ok).toBe(true);
    expect(state.scene.elements).toHaveLength(4);
  });

  it("applies natural language follow-up commands", () => {
    let state = createInitialState();

    let result = applyCommand(state, "I need a timeline about launch readiness");
    state = result.state;
    expect(state.scene.template).toBe("timeline");

    result = applyCommand(state, "add a step about training because the team needs practice");
    state = result.state;
    expect(state.scene.elements.at(-1)?.label).toBe("Training");
    expect(state.scene.elements.at(-1)?.body).toBe("The team needs practice");

    result = applyCommand(state, "rename the second step to Pilot");
    state = result.state;
    expect(state.scene.elements[1].label).toBe("Pilot");

    result = applyCommand(state, "turn this into a bullet list");
    state = result.state;
    expect(state.scene.template).toBe("bullets");

    result = applyCommand(state, "make it warmer and brighter");
    state = result.state;
    expect(state.scene.theme).toMatchObject({ name: "paper", accent: "coral" });
  });

  it("does not mutate the scene for invalid commands", () => {
    const state = createInitialState();
    const result = applyCommand(state, "highlight step 7");
    expect(result.feedback.ok).toBe(false);
    expect(result.state.scene).toEqual(state.scene);
  });
});
