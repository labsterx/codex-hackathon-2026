import type { CSSProperties } from "react";
import { Scene, SceneElement } from "../domain/scene";

type StageProps = {
  scene: Scene;
  variant?: "display" | "preview" | "test";
};

export function Stage({ scene, variant = "display" }: StageProps) {
  const templateClass = `template-${scene.template}`;
  const themeClass = `theme-${scene.theme.name}`;
  const accentClass = `accent-${scene.theme.accent}`;

  return (
    <article className={`stage ${variant} ${templateClass} ${themeClass} ${accentClass}`} data-testid="stage">
      <div className="stage-content">
        {scene.template === "title" && <TitleTemplate scene={scene} />}
        {scene.template === "bullets" && <BulletsTemplate scene={scene} />}
        {scene.template === "cards" && <CardsTemplate scene={scene} />}
        {scene.template === "timeline" && <TimelineTemplate scene={scene} />}
        {scene.template === "process" && <ProcessTemplate scene={scene} />}
        {scene.template === "comparison" && <ComparisonTemplate scene={scene} />}
        {scene.template === "quote" && <QuoteTemplate scene={scene} />}
        {scene.template === "barChart" && <BarChartTemplate scene={scene} />}
      </div>
    </article>
  );
}

function TitleTemplate({ scene }: { scene: Scene }) {
  return (
    <section className="title-layout">
      <p className="stage-kicker">Live visual</p>
      <h1>{scene.title}</h1>
      {scene.subtitle && <p className="stage-subtitle">{scene.subtitle}</p>}
    </section>
  );
}

function BulletsTemplate({ scene }: { scene: Scene }) {
  return (
    <section className="split-layout">
      <StageHeading scene={scene} />
      <ul className="bullet-list">
        {itemsOrFallback(scene.elements).map((item) => (
          <li key={item.id} className={isEmphasized(scene, item) ? "is-emphasized" : ""}>
            <span>{item.label}</span>
            {item.body && <small>{item.body}</small>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function CardsTemplate({ scene }: { scene: Scene }) {
  return (
    <section className="stack-layout">
      <StageHeading scene={scene} />
      <div className="card-grid">
        {itemsOrFallback(scene.elements).map((item, index) => (
          <article key={item.id} className={`visual-card ${isEmphasized(scene, item) ? "is-emphasized" : ""}`}>
            <span className="index-mark">{String(index + 1).padStart(2, "0")}</span>
            <h2>{item.label}</h2>
            {item.body && <p>{item.body}</p>}
          </article>
        ))}
      </div>
    </section>
  );
}

function TimelineTemplate({ scene }: { scene: Scene }) {
  const items = itemsOrFallback(scene.elements);
  return (
    <section className="stack-layout">
      <StageHeading scene={scene} />
      <div className="timeline-line" aria-hidden="true" />
      <ol className="timeline" style={{ "--item-count": items.length } as CSSProperties}>
        {items.map((item, index) => (
          <li key={item.id} className={isEmphasized(scene, item) ? "is-emphasized" : ""}>
            <span className="timeline-dot">{index + 1}</span>
            <h2>{item.label}</h2>
            {item.body && <p>{item.body}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}

function ProcessTemplate({ scene }: { scene: Scene }) {
  const items = itemsOrFallback(scene.elements);
  return (
    <section className="stack-layout">
      <StageHeading scene={scene} />
      <ol className="process-flow" style={{ "--item-count": items.length } as CSSProperties}>
        {items.map((item, index) => (
          <li key={item.id} className={isEmphasized(scene, item) ? "is-emphasized" : ""}>
            <span>{index + 1}</span>
            <div>
              <h2>{item.label}</h2>
              {item.body && <p>{item.body}</p>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function ComparisonTemplate({ scene }: { scene: Scene }) {
  const items = itemsOrFallback(scene.elements).slice(0, 2);
  return (
    <section className="stack-layout">
      <StageHeading scene={scene} />
      <div className="comparison-grid">
        {items.map((item) => (
          <article key={item.id} className={isEmphasized(scene, item) ? "is-emphasized" : ""}>
            <h2>{item.label}</h2>
            {item.body && <p>{item.body}</p>}
          </article>
        ))}
      </div>
    </section>
  );
}

function QuoteTemplate({ scene }: { scene: Scene }) {
  const item = itemsOrFallback(scene.elements)[0];
  return (
    <section className="quote-layout">
      <p className="stage-kicker">{scene.title}</p>
      <blockquote>{item.label}</blockquote>
      {item.body && <p className="stage-subtitle">{item.body}</p>}
    </section>
  );
}

function BarChartTemplate({ scene }: { scene: Scene }) {
  return (
    <section className="stack-layout">
      <StageHeading scene={scene} />
      <div className="bar-chart" role="img" aria-label={`${scene.title} bar chart`}>
        {itemsOrFallback(scene.elements).map((item) => {
          const value = typeof item.value === "number" ? item.value : 50;
          return (
            <div key={item.id} className={`bar-row ${isEmphasized(scene, item) ? "is-emphasized" : ""}`}>
              <span className="bar-label">{item.label}</span>
              <span className="bar-track">
                <span className="bar-fill" style={{ width: `${value}%` }} />
              </span>
              <span className="bar-value">{value}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function StageHeading({ scene }: { scene: Scene }) {
  return (
    <header className="stage-heading">
      <h1>{scene.title}</h1>
      {scene.subtitle && <p>{scene.subtitle}</p>}
    </header>
  );
}

function itemsOrFallback(elements: SceneElement[]): SceneElement[] {
  return elements.length
    ? elements
    : [
        {
          id: "fallback-item",
          label: "Waiting for content",
          body: "Type a command in the operator console."
        }
      ];
}

function isEmphasized(scene: Scene, item: SceneElement): boolean {
  return scene.emphasis.level === "strong" && scene.emphasis.elementId === item.id;
}
