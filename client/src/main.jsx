import React, { lazy, Suspense, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { api, Field, Loading, Notice, useAction } from "./ui";
import "./style.css";
const Registration = lazy(() => import("./Registration")),
  Admin = lazy(() => import("./Admin")),
  Desk = lazy(() => import("./Desk"));
function Staff() {
  const [user, setUser] = useState(undefined),
    [mode, setMode] = useState("admin"),
    a = useAction();
  useEffect(() => {
    api("/auth/me")
      .then(setUser)
      .catch(() => setUser(null));
  }, []);
  if (user === undefined) return <Loading />;
  if (!user)
    return (
      <section className="login panel">
        <h1>Staff sign in</h1>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const data = Object.fromEntries(new FormData(e.target));
            a.run(async () => {
              await api("/auth/login", "POST", data);
              setUser(await api("/auth/me"));
            });
          }}
        >
          <Field
            label="Email address"
            name="email"
            type="email"
            autoComplete="username"
            required
          />
          <Field
            label="Password"
            type="password"
            name="password"
            autoComplete="current-password"
            required
          />
          <Notice>{a.message}</Notice>
          <button disabled={a.busy}>Sign in</button>
        </form>
      </section>
    );
  return (
    <>
      <nav className="toolbar">
        {user.role === "admin" && (
          <>
            <button
              className={mode === "admin" ? "" : "secondary"}
              onClick={() => setMode("admin")}
            >
              Administration
            </button>
            <button
              className={mode === "desk" ? "" : "secondary"}
              onClick={() => setMode("desk")}
            >
              Check-in desk
            </button>
          </>
        )}
        <button
          className="secondary end"
          onClick={() =>
            a.run(async () => {
              await api("/auth/logout", "POST");
              setUser(null);
            })
          }
        >
          Sign out
        </button>
      </nav>
      <Notice>{a.message}</Notice>
      {user.role === "admin" && mode === "admin" ? <Admin /> : <Desk />}
    </>
  );
}
function App() {
  const match = location.pathname.match(
    /^\/events\/([a-z0-9-]+)\/register\/?$/,
  );
  return (
    <>
      <header>
        <div className="brand">
          <b>ED</b> Event Desk
        </div>
      </header>
      <main>
        <Suspense fallback={<Loading />}>
          {match ? <Registration slug={match[1]} /> : <Staff />}
        </Suspense>
      </main>
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
