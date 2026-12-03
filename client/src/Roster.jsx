import React, { useEffect, useState } from "react";
import { api, Field, Notice, useAction, labels } from "./ui";
export default function Roster({ event }) {
  const path = "/admin/events/" + event.id,
    [search, setSearch] = useState(""),
    [status, setStatus] = useState("all"),
    [page, setPage] = useState(0),
    [version, refresh] = useState(0),
    [data, setData] = useState(),
    [edit, setEdit] = useState(),
    a = useAction();
  const params = new URLSearchParams({ search, status, page }).toString();
  useEffect(() => {
    let alive = true;
    const timer = setTimeout(
      () =>
        api(path + "/attendees?" + params)
          .then((r) => {
            if (alive) setData(r);
          })
          .catch((e) => {
            if (alive) a.setMessage(e.message);
          }),
      180,
    );
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [params, version]);
  async function action(id, type, body) {
    await api(path + "/attendees/" + id + "/" + type, "POST", body);
    setEdit(null);
    refresh((v) => v + 1);
    a.setMessage(
      type === "reissue" ? "Pass email queued." : "Registration updated.",
    );
  }
  return (
    <section className="panel">
      <h2>Attendees</h2>
      {data && (
        <div className="metrics">
          {[
            ["Total registrations", "total"],
            ["Checked in", "checked"],
            ["Cancelled", "cancelled"],
          ].map(([l, k]) => (
            <div key={k}>
              <strong>{data.totals[k]}</strong>
              {l}
            </div>
          ))}
        </div>
      )}
      <div className="toolbar filter-toolbar">
        <div className="filter-group">
          <Field
            label="Search attendees"
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
          />
          <Field label="Status">
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(0);
              }}
            >
              {["all", "registered", "checked", "cancelled"].map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </Field>
        </div>
        <div className="export-group">
          {["csv", "xlsx"].map((f) => (
            <a
              key={f}
              className="button secondary"
              href={
                path.replace("/admin", "/api/admin") +
                "/export?" +
                params +
                "&format=" +
                f
              }
            >
              Download {f.toUpperCase()}
            </a>
          ))}
        </div>
      </div>
      <Notice>{a.message}</Notice>
      <div className="scroll table-scroll">
        <table>
          <thead>
            <tr>
              {["Attendee", "Company / job", "Status", "Actions"].map((x) => (
                <th key={x}>{x}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data?.rows.map((r) => (
              <tr key={r.id}>
                <td>
                  <b>
                    {r.details.first} {r.details.last}
                  </b>
                  <small>
                    {r.email} · {r.phone}
                  </small>
                </td>
                <td>
                  {r.details.company}
                  <small>{r.details.job}</small>
                </td>
                <td>
                  {r.cancelled
                    ? "Cancelled"
                    : r.checked_at
                      ? "Checked in"
                      : "Registered"}
                </td>
                <td>
                  <div className="rowactions">
                    <button
                      onClick={() =>
                        setEdit({
                          id: r.id,
                          ...r.details,
                          email: r.email,
                          phone: r.phone,
                        })
                      }
                    >
                      Edit
                    </button>
                    {!r.cancelled && (
                      <>
                        <a className="button secondary" href={"/api/pass/" + r.download}>Pass PDF</a>
                        <button
                          className="secondary"
                          disabled={a.busy}
                          onClick={() => a.run(() => action(r.id, "reissue"))}
                        >
                          Reissue PDF
                        </button>
                        <button
                          className="secondary"
                          disabled={a.busy}
                          onClick={() =>
                            confirm(
                              "Cancel this registration and deactivate its pass?",
                            ) && a.run(() => action(r.id, "cancel"))
                          }
                        >
                          Cancel
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data && !data.rows.length && <p>No matching attendees.</p>}
      <div className="toolbar pagination-toolbar">
        <button
          className="secondary"
          disabled={!page}
          onClick={() => setPage(page - 1)}
        >
          Previous
        </button>
        <span>Page {page + 1}</span>
        <button
          className="secondary"
          disabled={!data || (page + 1) * 30 >= data.count}
          onClick={() => setPage(page + 1)}
        >
          Next
        </button>
      </div>
      {edit && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            a.run(() => action(edit.id, "edit", edit));
          }}
        >
          <h2>Edit registration</h2>
          <div className="grid">
            {Object.entries(labels).map(([k, l]) => (
              <Field
                key={k}
                label={k === "country" ? "Country (two-letter code)" : l}
                required={!event.config.optional.includes(k)}
                value={edit[k]}
                onChange={(e) => setEdit({ ...edit, [k]: e.target.value })}
              />
            ))}
          </div>
          <div className="toolbar">
            <button disabled={a.busy}>Save changes</button>
            <button
              className="secondary"
              type="button"
              onClick={() => setEdit(null)}
            >
              Close
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
