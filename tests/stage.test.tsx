import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Stage } from "../src/components/Stage";
import { Scene, sceneTemplates } from "../src/domain/scene";

function makeScene(template: Scene["template"], elements: Scene["elements"] = []): Scene {
  return {
    id: `test-${template}`,
    template,
    title: template === "barChart" ? "Adoption Metrics" : `${template} visual`,
    subtitle: "Readable from the back row.",
    elements:
      elements.length > 0
        ? elements
        : [
            { id: "one", label: "First item", body: "Short supporting text.", value: 72 },
            { id: "two", label: "Second item", body: "Another short line.", value: 54 },
            { id: "three", label: "Third item", body: "Final supporting text.", value: 88 }
          ],
    emphasis: { elementId: "two", level: "strong" },
    theme: { name: "midnight", accent: "cyan", density: "normal" },
    updatedAt: 1
  };
}

describe("Stage", () => {
  it.each(sceneTemplates)("renders the %s template", (template) => {
    render(<Stage scene={makeScene(template)} variant="test" />);
    expect(screen.getByTestId("stage")).toBeInTheDocument();
  });

  it("renders empty content with a fallback item", () => {
    render(<Stage scene={makeScene("bullets", [])} variant="test" />);
    expect(screen.getByText("First item")).toBeInTheDocument();
  });

  it("renders a fully empty bullet visual safely", () => {
    const scene = makeScene("bullets", []);
    scene.elements = [];
    render(<Stage scene={scene} variant="test" />);
    expect(screen.getByText("Waiting for content")).toBeInTheDocument();
  });
});
