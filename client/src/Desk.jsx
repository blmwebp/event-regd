import React, { useEffect, useRef, useState } from "react";
import { api, Field, Notice, useAction } from "./ui";
export default function Desk() {
  const [events, setEvents] = useState([]),
    [id, setId] = useState(""),
    [result, setResult] = useState(),
    [history, setHistory] = useState(),
    [active, setActive] = useState(false);
  const controls = useRef(),
    generation = useRef(0),
    video = useRef(),
    a = useAction();
  useEffect(() => {
    api("/desk/events")
      .then((list) => {
        setEvents(list);
        setId(list[0]?.id || "");
      })
      .catch((e) => a.setMessage(e.message));
    return () => stop();
  }, []);
  function stop() {
    generation.current++;
    controls.current?.stop();
    controls.current = null;
    setActive(false);
  }
  const path = "/desk/events/" + id;
  async function start() {
    stop();
    const run = generation.current;
    setResult(null);
    setHistory(null);
    setActive(true);
    let received = false;
    try {
      const { BrowserQRCodeReader } = await import("@zxing/browser");
      if (run !== generation.current) return;
      const reader = new BrowserQRCodeReader();
      const scanner = await reader.decodeFromConstraints(
        { video: { facingMode: { ideal: "environment" } }, audio: false },
        video.current,
        (code, error, control) => {
          if (!code || received || run !== generation.current) return;
          received = true;
          control.stop();
          setActive(false);
          a.run(async () => {
            const r = await api(path + "/scan", "POST", { qr: code.getText() });
            if (run === generation.current) setResult(r);
          });
        },
      );
      if (received || run !== generation.current) scanner.stop();
      else controls.current = scanner;
    } catch (e) {
      setActive(false);
      throw Error(
        "Camera unavailable. Open this page over HTTPS or localhost and allow camera access.",
      );
    }
  }
  async function print() {
    const popup = window.open("", "_blank");
    if (!popup) throw Error("Allow pop-ups to open the printable badge.");
    try {
      const blob = await api(path + "/" + result.id + "/print", "POST");
      const url = URL.createObjectURL(blob);
      popup.location.replace(url);
      setTimeout(() => URL.revokeObjectURL(url), 120000);
      a.setMessage("Use the PDF print control and select actual size (100%).");
    } catch (e) {
      popup.close();
      throw e;
    }
  }
  const zone = events.find((e) => e.id === id)?.zone;
  const date = (v) => new Date(v).toLocaleString(undefined, { timeZone: zone });
  return (
    <section className="panel">
      <h1>Check-in desk</h1>
      <div className="toolbar">
        <Field label="Assigned event">
          <select
            value={id}
            disabled={a.busy}
            onChange={(e) => {
              stop();
              setId(e.target.value);
              setResult(null);
              setHistory(null);
              a.setMessage("");
            }}
          >
            {events.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {!events.length && <p>No events assigned.</p>}
      <video ref={video} hidden={!active} muted playsInline />
      <div className="toolbar">
        {active ? (
          <button onClick={stop}>Stop camera</button>
        ) : (
          <button disabled={!id || a.busy} onClick={() => a.run(start)}>
            {result ? "Scan next" : "Scan QR code"}
          </button>
        )}
      </div>
      <Notice>{a.message}</Notice>
      {result && (
        <article className="scan-result">
          <p className="success">
            {result.repeat ? "Already checked in" : "Checked in"}
          </p>
          <h2>
            {result.details.first} {result.details.last}
          </h2>
          <p>
            {result.details.company} · {result.details.job}
          </p>
          <p>
            First check-in · {date(result.checked_at)} ({zone})
          </p>
          <div className="toolbar">
            <button disabled={a.busy} onClick={() => a.run(print)}>
              {result.repeat ? "Reprint badge" : "Print badge"}
            </button>
            <button
              className="secondary"
              onClick={() =>
                a.run(async () =>
                  setHistory(await api(path + "/" + result.id + "/history")),
                )
              }
            >
              Check logs
            </button>
          </div>
          {history && (
            <ol>
              {history.map((h, i) => (
                <li key={i}>
                  {h.action} · {date(h.at)} {h.actor && " · " + h.actor}
                </li>
              ))}
            </ol>
          )}
        </article>
      )}
    </section>
  );
}
