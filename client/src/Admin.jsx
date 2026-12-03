import React, { useEffect, useState } from "react";
import { api, Field, Notice, useAction } from "./ui";
import EventEditor from "./EventEditor";
import Roster from "./Roster";
import Validators from "./Validators";
export default function Admin() {
  const [events, setEvents] = useState([]),
    [id, setId] = useState(""),
    [tab, setTab] = useState("attendees"),
    a = useAction();
  useEffect(() => {
    a.run(async () => {
      const rows = await api("/admin/events");
      setEvents(rows);
      if (rows.length) setId(rows[0].id);
      else setTab("settings");
    });
  }, []);
  const event = events.find((e) => e.id === id);
  function saved(e) {
    setEvents((list) => [...list.filter((v) => v.id !== e.id), e]);
    setId(e.id);
  }
  return (
    <section className="admin-page">
      <h1>Event administration</h1>
      <div className="admin-event-controls">
        <Field label="Current event">
          <select value={id} onChange={(e) => setId(e.target.value)}>
            <option value="">New event</option>
            {events.map((e) => (
              <option key={e.id} value={e.id}>
                {e.config.name}
              </option>
            ))}
          </select>
        </Field>
        <button
          className="secondary"
          onClick={() => {
            setId("");
            setTab("settings");
          }}
        >
          Create event
        </button>
        {event && (
          <a
            className="button secondary"
            href={"/events/" + event.slug + "/register"}
            target="_blank"
            rel="noreferrer"
          >
            Registration link ↗
          </a>
        )}
      </div>
      <nav className="tabs admin-event-tabs" aria-label="Event administration sections">
        {["attendees", "settings", "validators"].map((t) => (
          <button
            key={t}
            aria-pressed={tab === t}
            disabled={t === "attendees" && !event}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </nav>
      <Notice>{a.message}</Notice>
      {tab === "settings" ? (
        <EventEditor
          key={(id || "new") + "-" + (event?.revision || 0)}
          event={event}
          onSave={saved}
        />
      ) : tab === "validators" ? (
        <Validators events={events} />
      ) : (
        event && <Roster key={id} event={event} />
      )}
    </section>
  );
}
