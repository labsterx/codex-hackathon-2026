import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  History,
  Monitor,
  PanelRight,
  Redo2,
  RotateCcw,
  Send,
  Undo2,
  XCircle
} from "lucide-react";
import { applyCommand, CommandFeedback, createInitialState, PresentationState } from "./domain/commands";
import { publishPresentationState, readPresentationState, subscribeToPresentationState, writePresentationState } from "./domain/storage";
import { Stage } from "./components/Stage";

const exampleCommands = [
  "I need a timeline about launch readiness",
  "please focus on the second step",
  "add a step about training because the team needs practice",
  "rename the second step to Pilot",
  "turn this into a bullet list",
  "make it warmer and brighter",
  "make it more detailed"
];

export function App() {
  const route = window.location.pathname === "/display" ? "display" : "control";
  return route === "display" ? <DisplayView /> : <ControlView />;
}

function usePresentation(mode: "control" | "display") {
  const [state, setState] = useState<PresentationState>(() => readPresentationState());

  useEffect(() => {
    if (mode === "control") {
      writePresentationState(state);
    }
    return subscribeToPresentationState(setState);
    // Subscribe once; command handlers publish fresh state explicitly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const runCommand = useCallback(
    (input: string): CommandFeedback => {
      const result = applyCommand(state, input);
      setState(result.state);
      publishPresentationState(result.state);
      return result.feedback;
    },
    [state]
  );

  return { state, runCommand, setState };
}

function ControlView() {
  const { state, runCommand } = usePresentation("control");
  const [input, setInput] = useState("");
  const [feedback, setFeedback] = useState<CommandFeedback>({ ok: true, message: "Ready for the next command." });
  const displayUrl = useMemo(() => `${window.location.origin}/display`, []);

  const submit = (value = input) => {
    const command = value.trim();
    if (!command) {
      setFeedback({ ok: false, message: "Type a command first." });
      return;
    }
    const nextFeedback = runCommand(command);
    setFeedback(nextFeedback);
    setInput("");
  };

  const runToolbarCommand = (command: string) => {
    const nextFeedback = runCommand(command);
    setFeedback(nextFeedback);
  };

  return (
    <main className="control-shell">
      <section className="operator-column" aria-label="Operator console">
        <header className="app-header">
          <div>
            <p className="eyebrow">Live Visual Display</p>
            <h1>Operator Console</h1>
          </div>
          <a className="display-link" href={displayUrl} target="_blank" rel="noreferrer">
            <Monitor aria-hidden="true" size={18} />
            Display
            <ExternalLink aria-hidden="true" size={14} />
          </a>
        </header>

        <form
          className="command-box"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <label htmlFor="command-input">Command</label>
          <div className="command-row">
            <input
              id="command-input"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="add a step about training because the team needs practice"
              autoComplete="off"
            />
            <button className="primary-button icon-text-button" type="submit">
              <Send aria-hidden="true" size={18} />
              Send
            </button>
          </div>
          <div className={`feedback ${feedback.ok ? "feedback-ok" : "feedback-error"}`} role="status">
            {feedback.ok ? <CheckCircle2 aria-hidden="true" size={16} /> : <XCircle aria-hidden="true" size={16} />}
            <span>{feedback.message}</span>
          </div>
        </form>

        <div className="toolbar" aria-label="Scene controls">
          <button type="button" title="Undo" aria-label="Undo" onClick={() => runToolbarCommand("undo")}>
            <Undo2 aria-hidden="true" size={18} />
          </button>
          <button type="button" title="Redo" aria-label="Redo" onClick={() => runToolbarCommand("redo")}>
            <Redo2 aria-hidden="true" size={18} />
          </button>
          <button type="button" title="Reset" aria-label="Reset" onClick={() => runToolbarCommand("reset")}>
            <RotateCcw aria-hidden="true" size={18} />
          </button>
        </div>

        <section className="examples" aria-label="Example commands">
          <h2>Examples</h2>
          <div className="example-grid">
            {exampleCommands.map((command) => (
              <button key={command} type="button" onClick={() => submit(command)}>
                {command}
              </button>
            ))}
          </div>
        </section>

        <section className="history-panel" aria-label="Command history">
          <h2>
            <History aria-hidden="true" size={17} />
            History
          </h2>
          {state.history.length === 0 ? (
            <p className="empty-note">Commands will appear here.</p>
          ) : (
            <ol>
              {state.history.slice(0, 8).map((entry) => (
                <li key={entry.id} className={entry.ok ? "history-ok" : "history-error"}>
                  <span>{entry.input || "empty command"}</span>
                  <small>{entry.message}</small>
                </li>
              ))}
            </ol>
          )}
        </section>
      </section>

      <section className="preview-column" aria-label="Live preview and state">
        <div className="preview-header">
          <div>
            <p className="eyebrow">Audience View</p>
            <h2>{state.scene.template === "barChart" ? "Bar Chart" : titleCase(state.scene.template)}</h2>
          </div>
          <span className="scene-pill">{state.scene.elements.length} items</span>
        </div>
        <div className="preview-stage">
          <Stage scene={state.scene} variant="preview" />
        </div>

        <section className="inspector" aria-label="Template state inspector">
          <h2>
            <PanelRight aria-hidden="true" size={17} />
            State Inspector
          </h2>
          <pre>{JSON.stringify(state.scene, null, 2)}</pre>
        </section>
      </section>
    </main>
  );
}

function DisplayView() {
  const { state } = usePresentation("display");

  useEffect(() => {
    document.title = `Display - ${state.scene.title}`;
  }, [state.scene.title]);

  return (
    <main className="display-shell" aria-label="Audience display">
      <Stage scene={state.scene} variant="display" />
    </main>
  );
}

function titleCase(value: string): string {
  return value.slice(0, 1).toUpperCase() + value.slice(1);
}
