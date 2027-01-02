"use client";
import "@fontsource-variable/archivo/standard.css";
import "@fontsource-variable/sometype-mono/wght.css";
import "./machine.css";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, photoUrl } from "./client";
import { names, initial, visible, type State } from "./model";
import { Management } from "./Management";
import { Controls } from "./Controls";
const colours = ["#1D2433", "#A8141A", "#153F94", "#0C5F36", "#F2B705"];
type View =
  | "backup"
  | "admin"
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
    <svg className="crest" viewBox="0 0 80 90" aria-hidden>
      <path fill="#1d2433" d="M40 3 75 14V43Q75 70 40 87Q5 70 5 43V14Z" />
    </svg>
  );
}
function Photo({ file }: { file: string }) {
  if (file) return <img className="portrait" alt="" src={photoUrl(file)} />;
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
export default function Page() {
  return <Machine />;
}
function Machine({ preview, exit }: { preview?: State; exit?: () => void }) {
  const [view, go] = useState<View>(preview ? "ballot" : "password"),
    [id, pick] = useState(preview?.station ?? 0),
    [state, save] = useState<State>(preview || initial),
    [busy, wait] = useState(false),
    [cooldown, delay] = useState(0);
  const mode = state.phase,
    school = state.school;
  const [error, warn] = useState(""),
    [email, address] = useState(""),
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
  const posts = (state.posts || []).map((p) => ({
      title: p.name,
      people: p.candidates.map((c, i) => ({ ...c, serial: i + 1 })),
    })),
    post = posts[index],
    station = names[id];
  const common = [
    "password",
    "email",
    "code",
    "home",
    "moderator",
    "admin",
    "backup",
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
  const mutex = useRef(false);
  async function run(action: () => Promise<void>) {
    if (mutex.current) return;
    mutex.current = true;
    wait(true);
    warn("");
    try {
      await action();
    } catch (err) {
      const e = err as Error & { wait?: number };
      if (e.wait) delay(e.wait);
      warn(
        e instanceof TypeError
          ? "Check your connection and try again."
          : e.message,
      );
    } finally {
      mutex.current = false;
      wait(false);
    }
  }
  function load(s: State) {
    clear();
    save(s);
    total(s.count || 0);
    pick(s.station ?? 0);
    if (s.role === "station") {
      grant.current = s.grant || "";
      screen(s.grant ? "ballot" : "locked");
    } else
      screen(
        s.role === "gate"
          ? "email"
          : s.role === "teacher" &&
              s.phase === "Closed" &&
              sessionStorage.getItem("assembly")
            ? "results"
            : s.role === "teacher" || s.role === "setup"
              ? "home"
              : s.role === "moderator"
                ? "moderator"
                : "password",
      );
  }
  async function refresh() {
    const next = await api("status");
    if (next.role !== state.role) load(next);
    else save(next);
  }
  async function signOut() {
    sessionStorage.removeItem("assembly");
    await api("logout");
    location.replace("/");
  }
  async function start() {
    let result = await api("assign", { station: id });
    if (result.conflict) {
      if (
        !confirm(
          "Another laptop is running " +
            station +
            ". Replace it and cancel its unfinished ballot?",
        )
      )
        return;
      result = await api("assign", { station: id, confirm: true });
    }
    load(result);
  }
  function clearChoices() {
    set([]);
    step(0);
    edit(false);
  }
  async function send(value: string) {
    await api("request", { email: value });
    address(value);
    issued.current = Date.now();
    tick(60);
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
    if (preview && !index && !editing) {
      exit?.();
      return;
    }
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
    if (preview) {
      screen("printing");
      return;
    }
    if (sending.current) return;
    sending.current = true;
    try {
      if (!navigator.onLine) throw Error();
      const s = await api("cast", {
        grant: grant.current,
        choices: posts.map((p, i) => p.people[answers[i]].id),
      });
      if (!["recorded", "already recorded"].includes(s.status)) throw Error();

      total(s.count);
      screen("printing");
    } catch (err) {
      if ((err as { rejected?: boolean }).rejected) {
        location.reload();
        return;
      }
      sending.current = false;
      screen("retry");
    }
  }
  useEffect(() => {
    const update = () => net(navigator.onLine),
      fs = () => expand(!!document.fullscreenElement);
    update();
    fs();
    if (!preview) void run(async () => load(await api("status")));
    const restore = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload();
    };
    window.addEventListener("pageshow", restore);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    document.addEventListener("fullscreenchange", fs);
    return () => {
      window.removeEventListener("pageshow", restore);
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
      document.removeEventListener("fullscreenchange", fs);
    };
  }, []);
  useEffect(() => {
    if (!cooldown) return;
    const timer = setTimeout(() => delay(cooldown - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);
  useEffect(() => {
    if (
      state.role !== "station" ||
      ["printing", "done", "retry"].includes(view)
    )
      return;
    let live = true;
    const timer = setInterval(async () => {
      if (mutex.current || sending.current) return;
      try {
        const next = await api("status");
        if (
          live &&
          !mutex.current &&
          !sending.current &&
          (next.version !== state.version ||
            next.grant !== state.grant ||
            next.role !== state.role ||
            next.lock !== state.lock)
        )
          load(next);
      } catch {}
    }, 8000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [view, state]);
  useEffect(() => {
    if (view !== "code") return;
    const timer = setInterval(
      () =>
        tick(
          Math.max(0, 60 - Math.floor((Date.now() - issued.current) / 1000)),
        ),
      500,
    );
    return () => clearInterval(timer);
  }, [view]);
  useEffect(() => {
    if (!voting || preview) return;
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
      const timer = setTimeout(() => {
        if (preview) {
          exit?.();
          return;
        }
        lock();
        void run(async () => load(await api("status")));
      }, 4000);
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
      {state.logo ? (
        <img className="crest" src={photoUrl(state.logo)} alt="" />
      ) : (
        <Crest />
      )}
      {school}
    </div>
  );
  const problem = !online
    ? "No internet. Reconnect to unlock."
    : state.frozen
      ? "Voting is not open yet."
      : mode === "Closed"
        ? "Voting is closed."
        : state.empty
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
        const password = input.value;
        input.value = "";
        input.focus();
        sound();
        void run(async () => {
          if (timeout || locked) {
            load(
              await api(timeout ? "cancel" : "unlock", {
                password,
                grant: grant.current,
                lock: state.lock,
              }),
            );
            return;
          }
          await api(view === "admin" ? "admin" : "gate", { password });
          load(await api("status"));
        });
      }}
    >
      <label>
        {view === "admin" ? "Moderator password" : "Machine password"}
        <input
          autoFocus
          name="pass"
          type="password"
          required
          autoComplete="off"
        />
      </label>
      {note}
      <button className="key" disabled={busy || cooldown > 0}>
        {cooldown
          ? `Wait ${cooldown}s`
          : timeout
            ? "Cancel ballot"
            : locked
              ? "Unlock one ballot"
              : "Continue"}
      </button>
    </form>
  );
  if (view === "moderator" && state.role === "moderator" && state.config)
    return (
      <Management
        s={state}
        signOut={signOut}
        preview={(station, config, exit) => {
          const posts = visible(config.stations[station]).filter(
            (p) => p.candidates.length > 1,
          );
          if (config.nota)
            for (const p of posts)
              p.candidates.push({
                id: "none",
                name: "None of these",
                photo: "",
                hidden: false,
                none: true,
              });
          return (
            <Machine
              preview={{ ...initial, phase: state.phase, station, posts }}
              exit={exit}
            />
          );
        }}
      />
    );
  if (view === "results" && state.config)
    return (
      <main>
        <div className="actions">
          <button className="link" onClick={() => run(signOut)}>
            Sign out
          </button>
          {state.role === "teacher" && (
            <button className="link" onClick={() => screen("home")}>
              Stations
            </button>
          )}
        </div>
        {note}
        <Controls
          beep={sound}
          s={state}
          busy={busy}
          refresh={refresh}
          run={run}
        />
      </main>
    );
  return (
    <div
      className={"machine " + (common ? "neutral" : id === 4 ? "yellow" : "")}
      style={{ backgroundColor: colours[common ? 0 : id] }}
    >
      {preview ? (
        <div className="practice">Preview · No votes are saved</div>
      ) : (
        mode === "Practice" && (
          <div className="practice">PRACTICE, votes do not count</div>
        )
      )}
      <div className="unit">
        {common ? title : <div className="stationTitle">{station}</div>}
        {locked && <div className="counter">Ballots today: {count}</div>}
        {view === "password" &&
          card(
            "Start this laptop",
            <>
              {password}
              <button className="textBtn" onClick={() => screen("admin")}>
                Moderator
              </button>
            </>,
          )}
        {view === "admin" &&
          card(
            "Moderator",
            <>
              {password}
              <button className="textBtn" onClick={() => screen("password")}>
                Back
              </button>
            </>,
          )}
        {view === "email" &&
          card(
            "Teacher sign-in",
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const value = String(
                  new FormData(e.currentTarget).get("email"),
                );
                void run(() => send(value));
              }}
            >
              <label>
                Teacher email
                <input name="email" type="email" autoFocus required />
              </label>
              {note}
              <button disabled={busy} className="key">
                Send code
              </button>
              <button
                type="button"
                className="textBtn"
                onClick={() => screen("backup")}
              >
                Use backup code
              </button>
            </form>,
          )}
        {(view === "code" || view === "backup") &&
          card(
            view === "code" ? "Enter the 6-digit code" : "Enter backup code",
            <>
              {view === "code" && (
                <p>If this email is registered, a code is on its way.</p>
              )}
              <input
                autoFocus
                className="digits"
                aria-label="Verification code"
                autoComplete="one-time-code"
                inputMode="numeric"
                onChange={(e) => {
                  const input = e.currentTarget;
                  input.value = input.value.replace(/\D/g, "").slice(0, 6);
                  if (input.value.length === 6) {
                    const code = input.value;
                    input.select();
                    void run(async () => {
                      await api(view === "backup" ? "redeem" : "verify", {
                        email,
                        code,
                      });
                      load(await api("status"));
                    });
                  }
                }}
              />
              {note}
              {view === "code" && (
                <button
                  className="plain"
                  disabled={busy || seconds > 0}
                  onClick={() => run(() => send(email))}
                >
                  {seconds ? "Resend in " + seconds + "s" : "Send new code"}
                </button>
              )}
              <button className="textBtn" onClick={() => screen("email")}>
                Back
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
                  void run(start);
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
                  {!c.none ? (
                    <Photo file={c.photo} />
                  ) : (
                    <span className="skip" />
                  )}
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
                  {!c.none && <Photo file={c.photo} />}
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
                ? preview
                  ? "Preview complete. No vote was saved."
                  : "Your vote is recorded. Please go to the next station."
                : "Printing your ballot…"}
            </h2>
          </section>
        )}
        <div className="links">
          {view === "home" && (
            <>
              {state.role === "teacher" && (
                <button onClick={() => screen("results")}>
                  Election controls and results
                </button>
              )}
              <button onClick={() => run(signOut)}>Sign out</button>{" "}
            </>
          )}
          {locked && (
            <button
              onClick={() => {
                void run(signOut);
              }}
            >
              End station session
            </button>
          )}
          {preview ? (
            <button onClick={exit}>Exit preview</button>
          ) : (
            voting && (
              <button
                onClick={() => {
                  cancel(true);
                  screen("timeout");
                }}
              >
                Cancel ballot
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
}
