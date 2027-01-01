"use client";
import { useState, useEffect, useRef, type ReactNode } from "react";
import {
  ShieldCheck,
  UserRound,
  ArrowRight,
  ArrowLeft,
  LockKeyhole,
  Clock3,
  Check,
  CheckCircle2,
  LogOut,
  PlayCircle,
  X,
  Mail,
  RotateCw,
  Eye,
  EyeOff,
  Settings2,
} from "lucide-react";
import {
  initial,
  names,
  tones,
  sample,
  type State,
  type Post,
  type Candidate,
} from "./model";
import { Art, Portrait } from "./Art";
import { Management } from "./Management";

type Screen =
  | "home"
  | "email"
  | "code"
  | "moderator"
  | "locked"
  | "start"
  | "choose"
  | "review"
  | "confirm"
  | "success"
  | "recover"
  | "manage";
import { api, photoUrl } from "./client";
function Clock() {
  const [time, set] = useState("");
  useEffect(() => {
    const f = new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
    const tick = () => set(f.format(new Date()).toUpperCase() + " IST");
    tick();
    const timer = setInterval(tick, 10000);
    return () => clearInterval(timer);
  }, []);
  return (
    <span>
      <Clock3 size={17} />
      {time}
    </span>
  );
}
function Face({ c }: { c: Candidate }) {
  return c.photo ? (
    <img alt="" src={photoUrl(c.photo)} />
  ) : (
    <Portrait id={Number(c.id) || 0} />
  );
}
function Password({ label = "Machine password" }: { label?: string }) {
  const [show, toggle] = useState(false);
  return (
    <label>
      {label}
      <span className="password">
        <input
          name="secret"
          autoFocus
          autoComplete="off"
          type={show ? "text" : "password"}
          required
          maxLength={256}
        />
        <button
          aria-label={show ? "Hide password" : "Show password"}
          type="button"
          onClick={() => toggle(!show)}
        >
          {show ? <EyeOff /> : <Eye />}
        </button>
      </span>
    </label>
  );
}
export default function Page() {
  const [s, set] = useState<State>(initial),
    [screen, go] = useState<Screen>("home"),
    [id, pick] = useState<number | null>(null);
  const [demo, preview] = useState(false),
    [email, address] = useState(""),
    [busy, wait] = useState(false),
    [error, alert] = useState("");
  const [posts, ballot] = useState<Post[]>([]),
    [index, step] = useState(0),
    [choices, choose] = useState<string[]>([]);
  const [cancel, abandon] = useState(false),
    [edit, change] = useState(false),
    [setup, configure] = useState(false);
  const mutex = useRef(false);
  const station = id === null ? "Teacher access" : names[id],
    post = posts[index];
  function sync(state: State) {
    set(state);
    pick(state.station ?? null);
    ballot(state.posts || []);
    choose([]);
    step(0);
    change(false);
    abandon(false);
    preview(false);
    go(
      state.role === "station"
        ? state.grant
          ? "start"
          : "locked"
        : state.role
          ? "manage"
          : "home",
    );
  }
  async function refresh() {
    sync(await api("status"));
  }
  useEffect(() => {
    let active = true;
    api("status")
      .then((x) => {
        if (active) sync(x);
      })
      .catch((e) => {
        if (active) {
          configure(true);
          if (!e.message.includes("Setup required"))
            alert("Server unavailable. Refresh to reconnect.");
        }
      });
    const back = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload();
    };
    window.addEventListener("pageshow", back);
    return () => {
      active = false;
      window.removeEventListener("pageshow", back);
    };
  }, []);
  useEffect(() => {
    if (screen !== "success") return;
    const timer = setTimeout(() => {
      if (demo) home();
      else location.reload();
    }, 4300);
    return () => clearTimeout(timer);
  }, [screen, demo]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen, index]);
  useEffect(() => {
    if (s.role !== "station" || demo) return;
    let active = true;
    const timer = setInterval(async () => {
      if (
        mutex.current ||
        document.hidden ||
        screen === "success" ||
        screen === "recover"
      )
        return;
      try {
        const data = await api("status");
        if (
          active &&
          !mutex.current &&
          (data.role !== s.role ||
            data.grant !== s.grant ||
            data.version !== s.version ||
            data.lock !== s.lock)
        )
          sync(data);
      } catch {}
    }, 12000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [s, demo, screen]);
  async function run(action: () => Promise<void>) {
    if (mutex.current) return;
    mutex.current = true;
    wait(true);
    alert("");
    try {
      await action();
    } catch (err) {
      alert(
        err instanceof Error ? err.message : "Unable to connect. Try again.",
      );
    } finally {
      wait(false);
      mutex.current = false;
    }
  }
  function home() {
    alert("");
    address("");
    sync({
      ...initial,
      phase: s.phase,
      school: s.school,
      title: s.title,
      logo: s.logo,
    });
  }
  function begin(i: number) {
    pick(i);
    alert("");
    go("email");
  }
  function walk(i: number) {
    preview(true);
    pick(i);
    ballot(sample(i));
    step(0);
    choose([]);
    go("start");
    alert("");
  }
  async function send() {
    await api("request", { email });
    go("code");
  }
  function finish() {
    choose([]);
    ballot([]);
    go("success");
  }
  async function submit() {
    if (demo) {
      finish();
      return;
    }
    try {
      const data = await api("cast", {
        grant: s.grant,
        choices: choices.filter(Boolean),
      });
      if (data.status === "used") finish();
      else go("recover");
    } catch {
      go("recover");
    }
  }
  function next() {
    if (edit || index === posts.length - 1) {
      change(false);
      go("review");
    } else step(index + 1);
  }
  const allUnopposed =
    posts.length > 0 && posts.every((p) => p.candidates.length === 1);
  const btn = (text: string, fn: () => void, disabled = false) => (
    <button className="primary" disabled={busy || disabled} onClick={fn}>
      {text}
      <ArrowRight />
    </button>
  );
  const panel = (icon: ReactNode, title: string, body: ReactNode) => (
    <div className="panel narrow">
      <div className="mark">{icon}</div>
      <h2>{title}</h2>
      {body}
    </div>
  );
  const back = (
    <button
      className="link"
      onClick={() => {
        alert("");
        if (screen === "code") go("email");
        else home();
      }}
    >
      <ArrowLeft />
      Back
    </button>
  );
  const locked = screen === "locked";
  const staff = screen === "manage";
  return (
    <div
      className="shell"
      style={
        {
          "--accent": id === null ? "#5145cd" : tones[id],
        } as React.CSSProperties
      }
    >
      <header>
        <div className="bar">
          <div className="brand">
            <img alt="" src={s.logo ? photoUrl(s.logo) : "/icon.svg"} />
            {s.school}
          </div>
          <nav>
            {screen === "home" ? (
              <>
                <button
                  className="teacher"
                  onClick={() => {
                    pick(null);
                    go("email");
                    alert("");
                  }}
                >
                  <UserRound />
                  Teacher access
                </button>
                <button
                  className="link"
                  onClick={() => {
                    go("moderator");
                    alert("");
                  }}
                >
                  <Settings2 />
                  Moderator
                </button>
              </>
            ) : demo ? (
              <button className="link" onClick={home}>
                <X />
                Exit walkthrough
              </button>
            ) : staff ? (
              <button
                className="link"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api("logout");
                    location.reload();
                  })
                }
              >
                <LogOut />
                Sign out
              </button>
            ) : s.role === "station" ? (
              <>
                <strong style={{ color: "var(--accent)" }}>{station}</strong>
                {!locked && screen !== "success" && screen !== "recover" && (
                  <button
                    className="link"
                    disabled={busy}
                    onClick={() => {
                      abandon(true);
                      alert("");
                    }}
                  >
                    <LockKeyhole />
                    Cancel ballot
                  </button>
                )}
              </>
            ) : (
              back
            )}
          </nav>
        </div>
      </header>
      {demo ? (
        <div className="notice">
          Walkthrough · Fictional candidates · No votes saved
        </div>
      ) : screen !== "home" && s.phase === "Practice" && s.role ? (
        <div className="notice">
          Practice election · Votes will be cleared before opening
        </div>
      ) : null}
      <main aria-busy={busy}>
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
        {screen === "home" && (
          <div className="welcome">
            <h1>Choose a voting station</h1>
            <p>Select the station you want to set up on this laptop.</p>
            <div className="stations">
              {names.map((name, i) => (
                <button
                  className="station"
                  key={name}
                  onClick={() => begin(i)}
                  style={{ "--tone": tones[i] } as React.CSSProperties}
                >
                  <Art index={i} />
                  <span>
                    {name}
                    <i>
                      <ArrowRight />
                    </i>
                  </span>
                </button>
              ))}
            </div>
            <button className="link demo" onClick={() => walk(0)}>
              <PlayCircle />
              Try a sample ballot
            </button>
          </div>
        )}
        {(screen === "email" || screen === "code") &&
          panel(
            screen === "email" ? <UserRound /> : <Mail />,
            screen === "code" ? "Check your email" : station,
            <>
              <p>
                {screen === "code"
                  ? `If ${email} is registered, a 6-digit code is on its way.`
                  : id === null
                    ? "Sign in to manage voting and view closed results."
                    : "A registered teacher must set up this station."}
              </p>
              {setup && (
                <div className="hint">
                  Server setup is pending.{" "}
                  {id !== null
                    ? "You can still try this station with sample candidates."
                    : "Teacher sign-in will be available after setup."}
                </div>
              )}
              <form
                key={screen}
                onSubmit={(e) => {
                  e.preventDefault();
                  const code = new FormData(e.currentTarget).get("code");
                  void run(async () => {
                    if (screen === "email") await send();
                    else {
                      await api("verify", { email, code, station: id });
                      await refresh();
                    }
                  });
                }}
              >
                {screen === "email" ? (
                  <label>
                    Teacher email
                    <input
                      value={email}
                      onChange={(e) => address(e.target.value)}
                      autoFocus
                      placeholder="teacher@school.edu"
                      type="email"
                      required
                    />
                  </label>
                ) : (
                  <label>
                    6-digit code
                    <input
                      autoFocus
                      name="code"
                      autoComplete="one-time-code"
                      inputMode="numeric"
                      maxLength={6}
                      pattern="[0-9]{6}"
                      required
                    />
                  </label>
                )}
                <button className="primary" disabled={busy || setup}>
                  {busy
                    ? "Please wait…"
                    : screen === "email"
                      ? "Send code"
                      : "Sign in"}
                  <ArrowRight />
                </button>
              </form>
              {screen === "code" && (
                <button
                  className="link"
                  disabled={busy}
                  onClick={() => run(send)}
                >
                  Resend code
                </button>
              )}
              {id !== null && (
                <button className="link" onClick={() => walk(id)}>
                  <PlayCircle />
                  Try a sample ballot
                </button>
              )}
            </>,
          )}
        {(screen === "moderator" || locked || cancel) &&
          (locked && s.phase === "Closed"
            ? panel(
                <LockKeyhole />,
                "Voting is closed",
                <p>Thank you for participating.</p>,
              )
            : panel(
                <LockKeyhole />,
                cancel
                  ? "Cancel this ballot?"
                  : locked
                    ? "Station locked"
                    : "Moderator access",
                <>
                  <p>
                    {cancel
                      ? "The teacher can discard these choices and lock the station."
                      : locked
                        ? "Teacher, unlock one ballot for the next student."
                        : setup
                          ? "Server setup is pending."
                          : "Manage school details, candidates and teacher access."}
                  </p>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const password = new FormData(e.currentTarget).get(
                        "secret",
                      );
                      e.currentTarget.reset();
                      void run(async () => {
                        await api(
                          cancel ? "cancel" : locked ? "unlock" : "admin",
                          { password, lock: s.lock, grant: s.grant },
                        );
                        await refresh();
                      });
                    }}
                  >
                    <Password
                      label={
                        screen === "moderator"
                          ? "Moderator password"
                          : undefined
                      }
                    />
                    <button className="primary" disabled={busy || setup}>
                      {cancel
                        ? "Discard and lock"
                        : locked
                          ? "Unlock one ballot"
                          : "Sign in"}
                      <ArrowRight />
                    </button>
                  </form>
                  {cancel && (
                    <button
                      className="link"
                      onClick={() => {
                        abandon(false);
                        alert("");
                      }}
                    >
                      Keep voting
                    </button>
                  )}
                </>,
              ))}
        {!cancel && screen === "start" && (
          <div className="panel narrow start">
            <Art index={id!} />
            <h2>{station}</h2>
            <p>
              {allUnopposed
                ? "All posts are unopposed. No choices are needed."
                : "Pick one person for each post. You can check your choices before you finish."}
            </p>
            {btn("Start", () => go("choose"))}
          </div>
        )}
        {!cancel && screen === "choose" && post && (
          <div className="voter">
            <b>
              Post {index + 1} of {posts.length}
            </b>
            <h1>{post.name}</h1>
            <p>
              {post.candidates.length === 1
                ? "Unopposed · No vote needed"
                : "Choose one candidate."}
            </p>
            <div className="candidates">
              {post.candidates.map((c) => (
                <button
                  className="candidate"
                  key={c.id}
                  disabled={post.candidates.length === 1}
                  aria-pressed={choices[index] === c.id}
                  onClick={() => {
                    const copy = choices.slice();
                    copy[index] = c.id;
                    choose(copy);
                  }}
                >
                  <Face c={c} />
                  <span>{c.name}</span>
                  {choices[index] === c.id && (
                    <i>
                      <Check />
                    </i>
                  )}
                </button>
              ))}
            </div>
            <div className="actions">
              <button
                className="link"
                onClick={() => {
                  if (edit) {
                    change(false);
                    go("review");
                  } else if (index) step(index - 1);
                  else go("start");
                }}
              >
                <ArrowLeft />
                Back
              </button>
              {btn(
                edit || index === posts.length - 1 ? "Review choices" : "Next",
                next,
                !choices[index] && post.candidates.length > 1,
              )}
            </div>
          </div>
        )}
        {!cancel && screen === "review" && (
          <div className="panel review">
            <h2>Check your choices</h2>
            {posts.map((p, i) => {
              const c =
                p.candidates.find((c) => c.id === choices[i]) ||
                p.candidates[0];
              return (
                <div className="row" key={i}>
                  <Face c={c} />
                  <div>
                    {p.name}
                    <h3>{c.name}</h3>
                  </div>
                  {p.candidates.length === 1 ? (
                    <b>Unopposed</b>
                  ) : (
                    <button
                      className="link"
                      onClick={() => {
                        step(i);
                        change(true);
                        go("choose");
                      }}
                    >
                      Change
                    </button>
                  )}
                </div>
              );
            })}
            {btn(allUnopposed ? "Finish" : "Continue", () => go("confirm"))}
          </div>
        )}
        {!cancel &&
          screen === "confirm" &&
          panel(
            <ShieldCheck />,
            allUnopposed ? "Finish here?" : "Cast your vote?",
            <>
              <p>
                {demo
                  ? "This walkthrough won’t save any votes."
                  : allUnopposed
                    ? "No votes will be added."
                    : "You cannot change your choices after this."}
              </p>
              {btn(
                busy ? "Please wait…" : allUnopposed ? "Finish" : "Cast vote",
                () => run(submit),
              )}
              <button
                className="link"
                disabled={busy}
                onClick={() => go("review")}
              >
                Check again
              </button>
            </>,
          )}
        {screen === "recover" &&
          panel(
            <RotateCw />,
            "Checking your vote",
            <>
              <p>
                We couldn’t confirm the result. Stay here and check again when
                connected.
              </p>
              {btn("Check status", () =>
                run(async () => {
                  const r = await api("receipt", { grant: s.grant });
                  if (r.status === "used") finish();
                  else if (r.status === "active") go("confirm");
                  else {
                    await refresh();
                    alert(
                      "Ballot expired or cancelled. Ask a teacher for help.",
                    );
                  }
                }),
              )}
            </>,
          )}
        {screen === "success" &&
          panel(
            <CheckCircle2 />,
            demo
              ? "Walkthrough complete"
              : allUnopposed
                ? "Station complete"
                : s.phase === "Practice"
                  ? "Practice vote recorded"
                  : "Vote recorded",
            <p>
              {demo
                ? "No votes were saved."
                : "Thank you! You can leave this station."}
            </p>,
          )}
        {staff && s.config && (
          <Management
            key={s.role}
            s={s}
            refresh={refresh}
            run={run}
            busy={busy}
          />
        )}
      </main>
      <footer>
        <div className="bar">
          <span>
            <ShieldCheck size={19} />
            {s.title}
          </span>
          <div className="foot">
            <span className={"phase " + s.phase}>
              <i />
              {demo
                ? "Walkthrough"
                : s.phase === "Practice"
                  ? "Practice mode"
                  : s.phase === "Open"
                    ? "Voting open"
                    : "Voting closed"}
            </span>
            <Clock />
          </div>
        </div>
      </footer>
    </div>
  );
}
