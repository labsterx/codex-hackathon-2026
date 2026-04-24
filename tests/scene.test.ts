import { describe, expect, it } from "vitest";
import { createDefaultScene, sceneTemplates, validateScene } from "../src/domain/scene";

describe("scene validation", () => {
  it("accepts the default scene", () => {
    expect(validateScene(createDefaultScene())).not.toBeNull();
  });

  it("rejects malformed scenes", () => {
    expect(validateScene({ template: "timeline", elements: "nope" })).toBeNull();
  });

  it("knows every v1 template", () => {
    expect(sceneTemplates).toEqual([
      "title",
      "bullets",
      "cards",
      "timeline",
      "process",
      "comparison",
      "quote",
      "barChart"
    ]);
  });
});
