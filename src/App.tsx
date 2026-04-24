import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  History,
  Mic,
  Monitor,
  PanelRight,
  Redo2,
  RotateCcw,
  Send,
  Undo2,
  XCircle
} from "lucide-react";
import { interpretCommand } from "./domain/ai";
import { applyCommandIntent, CommandFeedback, createInitialState, PresentationState } from "./domain/commands";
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

type BrowserSpeechRecognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string; message?: string }) => void) | null;
  onresult:
    | ((event: {
        resultIndex: number;
        results: ArrayLike<{
          isFinal: boolean;
          0: {
            transcript: string;
          };
        }>;
      }) => void)
    | null;
  start: () => void;
  stop: () => void;
};

type BrowserSpeechRecognitionConstructor = new () => BrowserSpeechRecognition;

declare global {
  interface Window {
    SpeechRecognition?: BrowserSpeechRecognitionConstructor;
    webkitSpeechRecognition?: BrowserSpeechRecognitionConstructor;
  }
}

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
    async (input: string): Promise<CommandFeedback> => {
      const interpretation = await interpretCommand(input, state.scene);
      const result = applyCommandIntent(state, input, interpretation.intent);
      const feedback =
        interpretation.source === "openai" && result.feedback.ok
          ? { ...result.feedback, message: `${result.feedback.message} (AI interpreted)` }
          : interpretation.message && !result.feedback.ok
            ? { ...result.feedback, message: `${result.feedback.message} ${interpretation.message}` }
            : result.feedback;
      setState(result.state);
      publishPresentationState(result.state);
      return feedback;
    },
    [state]
  );

  return { state, runCommand, setState };
}

function ControlView() {
  const { state, runCommand } = usePresentation("control");
  const [input, setInput] = useState("");
  const [feedback, setFeedback] = useState<CommandFeedback>({ ok: true, message: "Ready for the next command." });
  const [isListening, setIsListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const voiceBaseRef = useRef("");
  const displayUrl = useMemo(() => `${window.location.origin}/display`, []);

  useEffect(() => {
    setVoiceSupported(canRecordAudio() || getSpeechRecognitionConstructor() !== null);
    return () => {
      mediaRecorderRef.current?.stop();
      recognitionRef.current?.stop();
    };
  }, []);

  const submit = async (value = input) => {
    const command = value.trim();
    if (!command) {
      setFeedback({ ok: false, message: "Type a command first." });
      return;
    }
    setFeedback({ ok: true, message: "Interpreting command..." });
    const nextFeedback = runCommand(command);
    setFeedback(await nextFeedback);
    setInput("");
  };

  const runToolbarCommand = async (command: string) => {
    const nextFeedback = await runCommand(command);
    setFeedback(nextFeedback);
  };

  const startVoiceInput = () => {
    if (isListening) {
      return;
    }

    if (canRecordAudio()) {
      startRecordedVoiceInput();
      return;
    }

    const SpeechRecognition = getSpeechRecognitionConstructor();
    if (!SpeechRecognition) {
      setFeedback({ ok: false, message: "Voice input is not supported in this browser." });
      return;
    }

    const recognition = new SpeechRecognition();
    recognitionRef.current = recognition;
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.lang = navigator.language || "en-US";
    voiceBaseRef.current = input.trim() ? `${input.trim()} ` : "";
    let finalTranscript = "";

    recognition.onstart = () => {
      setIsListening(true);
      setFeedback({ ok: true, message: "Listening... speak one command, then review and send." });
    };

    recognition.onresult = (event) => {
      let interimTranscript = "";
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        const transcript = result[0]?.transcript ?? "";
        if (result.isFinal) {
          finalTranscript += transcript;
        } else {
          interimTranscript += transcript;
        }
      }

      const transcript = `${voiceBaseRef.current}${finalTranscript}${interimTranscript}`.replace(/\s+/g, " ").trimStart();
      setInput(transcript);
    };

    recognition.onerror = (event) => {
      setFeedback({
        ok: false,
        message: event.error === "not-allowed" ? "Microphone permission was blocked." : `Voice input stopped: ${event.error}.`
      });
    };

    recognition.onend = () => {
      setIsListening(false);
      recognitionRef.current = null;
      setFeedback((current) =>
        current.ok && current.message.startsWith("Listening")
          ? { ok: true, message: "Voice captured. Review the command, then press Send." }
          : current
      );
    };

    recognition.start();
  };

  const stopVoiceInput = () => {
    if (!isListening) {
      return;
    }
    mediaRecorderRef.current?.stop();
    recognitionRef.current?.stop();
  };

  const startRecordedVoiceInput = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstart = () => {
        setIsListening(true);
        setFeedback({ ok: true, message: "Recording... release when finished." });
      };

      recorder.onerror = () => {
        setFeedback({ ok: false, message: "Voice recording failed." });
      };

      recorder.onstop = async () => {
        setIsListening(false);
        stream.getTracks().forEach((track) => track.stop());
        mediaRecorderRef.current = null;

        const audio = new Blob(audioChunksRef.current, { type: recorder.mimeType || "audio/webm" });
        audioChunksRef.current = [];
        if (audio.size === 0) {
          setFeedback({ ok: false, message: "No voice input was captured." });
          return;
        }

        setFeedback({ ok: true, message: "Transcribing voice command..." });
        const transcript = await transcribeVoiceCommand(audio);
        if (!transcript) {
          setFeedback({ ok: false, message: "Could not transcribe the voice command." });
          return;
        }

        const command = [input.trim(), transcript].filter(Boolean).join(" ");
        setInput(command);
        setFeedback({ ok: true, message: "Voice captured. Sending command..." });
        await submit(command);
      };

      recorder.start();
    } catch {
      setFeedback({ ok: false, message: "Microphone permission was blocked or unavailable." });
    }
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
            <button
              className={`voice-button ${isListening ? "is-listening" : ""}`}
              type="button"
              title={voiceSupported ? "Hold to talk" : "Voice input unavailable"}
              aria-label={isListening ? "Release to transcribe" : "Hold to talk"}
              aria-pressed={isListening}
              disabled={!voiceSupported}
              onMouseDown={startVoiceInput}
              onMouseUp={stopVoiceInput}
              onMouseLeave={stopVoiceInput}
              onTouchStart={(event) => {
                event.preventDefault();
                startVoiceInput();
              }}
              onTouchEnd={(event) => {
                event.preventDefault();
                stopVoiceInput();
              }}
              onKeyDown={(event) => {
                if (event.repeat) {
                  return;
                }
                if (event.key === " " || event.key === "Enter") {
                  event.preventDefault();
                  startVoiceInput();
                }
              }}
              onKeyUp={(event) => {
                if (event.key === " " || event.key === "Enter") {
                  event.preventDefault();
                  stopVoiceInput();
                }
              }}
            >
              <Mic aria-hidden="true" size={18} />
              <span>{isListening ? "Release" : "Hold"}</span>
            </button>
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

function getSpeechRecognitionConstructor(): BrowserSpeechRecognitionConstructor | null {
  return window.SpeechRecognition ?? window.webkitSpeechRecognition ?? null;
}

function canRecordAudio(): boolean {
  return Boolean("mediaDevices" in navigator && typeof navigator.mediaDevices.getUserMedia === "function" && "MediaRecorder" in window);
}

async function transcribeVoiceCommand(audio: Blob): Promise<string | null> {
  try {
    const response = await fetch("/api/transcribe-command", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        audio: await blobToBase64(audio),
        mimeType: audio.type || "audio/webm"
      })
    });

    if (!response.ok) {
      return null;
    }

    const payload = (await response.json()) as { text?: string };
    return payload.text?.trim() || null;
  } catch {
    return null;
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      resolve(result.includes(",") ? result.split(",")[1] : result);
    };
    reader.onerror = () => reject(new Error("Could not read audio."));
    reader.readAsDataURL(blob);
  });
}
