"use client";
import "@fontsource-variable/archivo/standard.css";
import "@fontsource-variable/sometype-mono/wght.css";
import "./machine.css";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  colours,
  names,
  data,
  races,
  school,
  phases,
  type Mode,
} from "./machineData";

type View =
  | "password"
  | "email"
  | "code"
  | "home"
  | "setup"
  | "locked"
  | "ballot"
  | "review"
  | "retry"
  | "printing"
  | "done"
  | "timeout"
  | "moderator"
  | "results";
let audio: AudioContext | undefined;
function sound(long = false) {
  try {
    const a = (audio ??= new AudioContext());
    void a.resume();
    const tone = a.createOscillator(),
      gain = a.createGain(),
      now = a.currentTime,
      t = long ? 1.2 : 0.045;
    tone.frequency.value = long ? 890 : 420;
    if (!long) tone.frequency.exponentialRampToValueAtTime(100, now + t);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(long ? 0.11 : 0.065, now + 0.004);
    gain.gain.setValueAtTime(long ? 0.11 : 0.065, now + (long ? 1.18 : 0.006));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + t);
    tone.connect(gain).connect(a.destination);
    tone.start();
    tone.stop(now + t);
  } catch {}
}
function Crest() {
  return (
    <svg className="crest" aria-hidden viewBox="0 0 100 110">
      <path fill="#1d2433" d="M4 15 50 2l46 13v41q-4 32-46 52Q8 88 4 56Z" />
      <path
        stroke="#f2b705"
        strokeWidth="3"
        fill="none"
        d="M11 21 50 10l39 11v33q-2 27-39 46Q13 81 11 54Z"
      />
      <path fill="#f2b705" d="m50 21 4 9 10 1-8 7 2 9-8-5-9 5 2-9-8-7 11-1Z" />
      <path
        fill="#fff"
        d="M23 48q13-3 25 5v27q-11-8-25-6Zm54 0q-13-3-25 5v27q11-8 25-6Z"
      />
    </svg>
  );
}
function Photo() {
  return (
    <svg className="portrait" viewBox="0 0 120 120" aria-hidden>
      <rect width="120" height="120" fill="#dce0e4" />
      <g fill="#8c949e">
        <circle cx="60" cy="43" r="25" />
        <path d="M9 120q3-44 51-44t51 44Z" />
      </g>
    </svg>
  );
}
export default function Machine() {
  const [view, go] = useState<View>("password"),
    [id, pick] = useState(0),
    [mode, phase] = useState<Mode>("Practice"),
    [nota, toggle] = useState(false);
  const [error, warn] = useState(""),
    [code, setCode] = useState(""),
    [seconds, tick] = useState(0),
    [online, net] = useState(true);
  const [count, total] = useState(0),
    [index, step] = useState(0),
    [answers, set] = useState<number[]>([]),
    [editing, edit] = useState(false);
  const [tested, test] = useState(false),
    [full, expand] = useState(false),
    [cancelled, cancel] = useState(false);
  const grant = useRef(""),
    sending = useRef(false),
    issued = useRef(0);
  const posts = races(id, nota),
    post = posts[index],
    station = names[id];
  const common = [
    "password",
    "email",
    "code",
    "home",
    "moderator",
    "results",
  ].includes(view);
  const locked = view === "locked",
    voting = view === "ballot" || view === "review",
    timeout = view === "timeout";
  function screen(next: View) {
    warn("");
    go(next);
  }
  function clear() {
    set([]);
    step(0);
    edit(false);
    grant.current = "";
    sending.current = false;
  }
  function lock() {
    clear();
    screen("locked");
  }
  function start() {
    try {
      const s = data.unlock();
      grant.current = s.grant!;
      clearChoices();
      screen("ballot");
    } catch {
      warn("This station has an unfinished ballot. Reload to ask the teacher.");
    }
  }
  function clearChoices() {
    set([]);
    step(0);
    edit(false);
  }
  function send() {
    setCode(data.code());
    issued.current = Date.now();
    tick(30);
    screen("code");
  }
  function select(i: number) {
    if (!post.people[i]) return;
    sound();
    const next = answers.slice();
    next[index] = i;
    set(next);
    warn("");
  }
  function next() {
    if (answers[index] === undefined) {
      warn("Choose one candidate to go on.");
      return;
    }
    if (editing || index === posts.length - 1) {
      edit(false);
      screen("review");
    } else {
      step(index + 1);
      warn("");
    }
  }
  function back() {
    warn("");
    if (editing) {
      edit(false);
      screen("review");
    } else if (index) step(index - 1);
    else {
      cancel(true);
      screen("timeout");
    }
  }
  async function cast() {
    if (sending.current) return;
    sending.current = true;
    try {
      if (!navigator.onLine) throw Error();
      const s = await data.cast(grant.current, answers);
      total(s.count);
      screen("printing");
    } catch {
      sending.current = false;
      screen("retry");
    }
  }
  useEffect(() => {
    const update = () => net(navigator.onLine),
      fs = () => expand(!!document.fullscreenElement);
    update();
    fs();
    const restore = () => {
      const s = data.read();
      if (s) {
        pick(s.id);
        phase(s.mode);
        toggle(s.nota);
        total(s.count);
        if (s.grant) {
          grant.current = s.grant;
          cancel(false);
          screen("timeout");
        } else lock();
      } else {
        clear();
        screen("password");
      }
    };
    restore();
    const storage = (e: StorageEvent) => {
      if (e.key === "school-rehearsal-v2") restore();
    };
    window.addEventListener("storage", storage);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    document.addEventListener("fullscreenchange", fs);
    return () => {
      window.removeEventListener("storage", storage);
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
      document.removeEventListener("fullscreenchange", fs);
    };
  }, []);
  useEffect(() => {
    if (view !== "code") return;
    const timer = setInterval(
      () =>
        tick(
          Math.max(0, 30 - Math.floor((Date.now() - issued.current) / 1000)),
        ),
      500,
    );
    return () => clearInterval(timer);
  }, [view]);
  useEffect(() => {
    if (!voting) return;
    let timer: ReturnType<typeof setTimeout>;
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        cancel(false);
        clearChoices();
        screen("timeout");
      }, 120000);
    };
    reset();
    window.addEventListener("keydown", reset);
    window.addEventListener("pointerdown", reset);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", reset);
      window.removeEventListener("pointerdown", reset);
    };
  }, [view]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.repeat) {
        if (e.key === "Enter") e.preventDefault();
        return;
      }
      if (view === "ballot") {
        if (/^[1-9]$/.test(e.key)) {
          e.preventDefault();
          select(Number(e.key) - 1);
        }
        if (
          e.key === "Enter" &&
          !(e.target instanceof HTMLElement && e.target.dataset.back)
        ) {
          e.preventDefault();
          next();
        }
      } else if (
        view === "review" &&
        e.key === "Enter" &&
        e.target === document.body
      ) {
        e.preventDefault();
        void cast();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  useEffect(() => {
    if (view === "retry") {
      const timer = setInterval(() => void cast(), 1500);
      return () => clearInterval(timer);
    }
    if (view === "printing") {
      const timer = setTimeout(() => {
        sound(true);
        clear();
        screen("done");
      }, 4400);
      return () => clearTimeout(timer);
    }
    if (view === "done") {
      const timer = setTimeout(lock, 4000);
      return () => clearTimeout(timer);
    }
  }, [view]);
  const note = error && (
    <div className="fault" role="alert">
      {error}
    </div>
  );
  const title = (
    <div className="school">
      <Crest />
      {school}
    </div>
  );
  const problem = !online
    ? "No internet. Reconnect to unlock."
    : mode === "Not open"
      ? "Voting is not open yet."
      : mode === "Closed"
        ? "Voting is closed."
        : mode === "No candidates"
          ? "No candidates at this station."
          : null;
  const card = (heading: string, content: ReactNode) => (
    <section className="case compact">
      <h1>{heading}</h1>
      {content}
    </section>
  );
  const password = (
    <form
      key={view}
      onSubmit={(e) => {
        e.preventDefault();
        const input = e.currentTarget.elements.namedItem(
          "pass",
        ) as HTMLInputElement;
        const ok = data.accepts(input.value);
        input.value = "";
        input.focus();
        if (!ok) {
          warn("That password is not correct. Try again.");
          return;
        }
        sound();
        if (timeout) {
          data.cancel();
          lock();
        } else if (locked) start();
        else screen("email");
      }}
    >
      <label>
        Machine password
        <input
          autoFocus
          name="pass"
          type="password"
          required
          autoComplete="off"
        />
      </label>
      {note}
      <button className="key">
        {timeout ? "Cancel ballot" : locked ? "Unlock one ballot" : "Continue"}
      </button>
    </form>
  );
  return (
    <div
      className={"machine " + (common ? "neutral" : id === 4 ? "yellow" : "")}
      style={{ backgroundColor: colours[common ? 0 : id] }}
    >
      <div className="practice">PRACTICE, votes do not count</div>
      <div className="unit">
        {common ? title : <div className="stationTitle">{station}</div>}
        {locked && <div className="counter">Ballots today: {count}</div>}
        {view === "password" &&
          card(
            "Start this laptop",
            <>
              {password}
              <p>
                Sample password: <strong>practice</strong>
              </p>
            </>,
          )}
        {view === "email" &&
          card(
            "Teacher sign-in",
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (
                  !data.registered(
                    String(new FormData(e.currentTarget).get("email")),
                  )
                ) {
                  warn("Use teacher@example.org for this practice session.");
                  return;
                }
                send();
              }}
            >
              <label>
                Teacher email
                <input
                  type="email"
                  name="email"
                  autoFocus
                  required
                  defaultValue="teacher@example.org"
                />
              </label>
              {note}
              <button className="key">Get practice code</button>
              <p>Practice only. No email will be sent.</p>
            </form>,
          )}
        {view === "code" &&
          card(
            "Enter the 6-digit code",
            <>
              <p>
                Practice code: <strong>{code}</strong>
              </p>
              <input
                key={code}
                aria-label="Verification code"
                autoFocus
                className="digits"
                inputMode="numeric"
                autoComplete="one-time-code"
                onChange={(e) => {
                  const input = e.currentTarget;
                  input.value = input.value.replace(/\D/g, "").slice(0, 6);
                  warn("");
                  if (input.value.length === 6) {
                    if (
                      input.value === code &&
                      Date.now() - issued.current < 600000
                    ) {
                      setCode("");
                      screen("home");
                    } else {
                      input.select();
                      warn("Check the code and try again.");
                    }
                  }
                }}
              />
              {note}
              <button className="plain" disabled={seconds > 0} onClick={send}>
                {seconds ? "Resend in " + seconds + "s" : "Send new code"}
              </button>
            </>,
          )}
        {view === "home" && (
          <section className="case front">
            <h1>Choose this laptop's station</h1>
            <div className="houses">
              {names.map((n, i) => (
                <button
                  style={{
                    backgroundColor: colours[i],
                    color: i === 4 ? "#14181F" : "white",
                  }}
                  key={n}
                  onClick={() => {
                    pick(i);
                    screen("setup");
                  }}
                >
                  {n}
                </button>
              ))}
            </div>
          </section>
        )}
        {view === "moderator" &&
          card(
            "Practice settings",
            <>
              <label>
                Station state
                <select
                  value={mode}
                  onChange={(e) => phase(e.target.value as Mode)}
                >
                  {phases.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={nota}
                  onChange={(e) => toggle(e.target.checked)}
                />
                Include “None of these”
              </label>
              <button className="key" onClick={() => screen("home")}>
                Done
              </button>
            </>,
          )}
        {view === "results" &&
          card(
            "Results",
            <>
              <p>
                Practice ballots do not count. Results are available after real
                voting closes.
              </p>
              <button className="key" onClick={() => screen("home")}>
                Back
              </button>
            </>,
          )}
        {view === "setup" &&
          card(
            "Start this laptop",
            <>
              <button
                className="plain"
                onClick={() => {
                  sound(true);
                  test(true);
                }}
              >
                {tested ? "Test the sound again" : "Test the sound"}
              </button>
              <button
                className="plain"
                onClick={() =>
                  void (
                    full
                      ? document.exitFullscreen()
                      : document.documentElement.requestFullscreen()
                  ).catch(() => warn("Use F11 for full screen."))
                }
              >
                {full ? "Exit full screen" : "Go full screen"}
              </button>
              {note}
              <button
                className="key"
                onClick={() => {
                  sound();
                  total(data.setup(id, mode, nota).count);
                  if (problem) lock();
                  else start();
                }}
              >
                Start {station}
              </button>
              <button className="textBtn" onClick={() => screen("home")}>
                Back
              </button>
            </>,
          )}
        {locked &&
          card(
            problem || "This machine is locked",
            problem ? <p>Ask the teacher for help.</p> : password,
          )}
        {timeout &&
          card(
            "Please ask the teacher",
            <>
              <p>
                {cancelled
                  ? "Enter the password to cancel this ballot."
                  : "This ballot has been left untouched. The teacher must cancel it."}
              </p>
              {password}
            </>,
          )}
        {view === "ballot" && (
          <section className="case ballot">
            <div className="ballotHead">
              <span>
                <i />
                Ready
              </span>
              <h1>{post.title}</h1>
              <span>
                Post {index + 1} of {posts.length}
              </span>
            </div>
            <div
              className={
                "people " +
                (post.people.length >= 5 ? "dense" : "wide") +
                (post.people.length === 9 ? " nine" : "")
              }
            >
              {post.people.map((c, i) => (
                <button
                  key={index + "-" + i}
                  className="person"
                  aria-pressed={answers[index] === i}
                  onClick={() => select(i)}
                >
                  <span className="serial">{c.serial}</span>
                  {!c.none ? <Photo /> : <span className="skip" />}
                  <span className="identity" data-long={c.name.length > 30}>
                    {c.name}
                    <small>{c.grade}</small>
                  </span>
                  <span className="switch">
                    <i />
                    <span>{answers[index] === i ? "Selected" : "Select"}</span>
                  </span>
                </button>
              ))}
            </div>
            <div className="moves">
              <button className="plain" data-back="true" onClick={back}>
                Back
              </button>
              {note}
              <button className="key" onClick={next}>
                Next
              </button>
            </div>
          </section>
        )}
        {view === "review" && (
          <section className="case summary">
            <h1>Check your choices</h1>
            {posts.map((p, j) => {
              const c = p.people[answers[j]];
              return (
                <div className="choice" key={j}>
                  {!c.none && <Photo />}
                  <div>
                    <strong>{p.title}</strong>
                    <br />
                    {c.name}
                  </div>
                  <button
                    className="plain"
                    onClick={() => {
                      step(j);
                      edit(true);
                      screen("ballot");
                    }}
                  >
                    Change
                  </button>
                </div>
              );
            })}
            <button className="key" onClick={() => void cast()}>
              Cast my vote
            </button>
            <p>You cannot change your vote after this.</p>
          </section>
        )}
        {view === "retry" &&
          card(
            "Your vote is not recorded yet.",
            <p role="alert">Keep this page open. Trying again.</p>,
          )}
        {(view === "printing" || view === "done") && (
          <section className="case printer">
            <div className="window">
              {view === "printing" && (
                <div className="paper">
                  {posts.map((p, j) => {
                    const c = p.people[answers[j]];
                    return (
                      <div key={j}>
                        {p.title}
                        <br />
                        <b>
                          {c.serial}. {c.name}
                        </b>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="box">Sealed ballot box</div>
            <h2 aria-live="polite">
              {view === "done"
                ? "Your vote is recorded. Please go to the next station."
                : "Printing your ballot…"}
            </h2>
          </section>
        )}
        <div className="links">
          {view === "home" && (
            <>
              <button onClick={() => screen("moderator")}>Moderator</button>
              <button onClick={() => screen("results")}>Results</button>
            </>
          )}
          {locked && (
            <button
              onClick={() => {
                data.reset();
                screen("password");
              }}
            >
              End practice session
            </button>
          )}
          {voting && (
            <button
              onClick={() => {
                cancel(true);
                screen("timeout");
              }}
            >
              Cancel ballot
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
