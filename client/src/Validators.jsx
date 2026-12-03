import React, { useEffect, useState } from "react";
import { api, Field, Notice, useAction } from "./ui";
const empty = { email: "", password: "", active: true, events: [] };
export default function Validators({ events }) {
  const [users, setUsers] = useState([]),
    [form, setForm] = useState(empty),
    a = useAction();
  const load = async () => setUsers(await api("/admin/validators"));
  useEffect(() => {
    a.run(load);
  }, []);
  return (
    <section className="panel">
      <h2>Validator accounts</h2>
      {users.map((u) => (
        <div className="toolbar" key={u.id}>
          <b>{u.email}</b>
          <span>{u.active ? "Active" : "Inactive"}</span>
          <button
            className="secondary"
            onClick={() => setForm({ ...u, password: "" })}
          >
            Manage
          </button>
        </div>
      ))}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          a.run(async () => {
            await api("/admin/validators", "POST", form);
            await load();
            setForm(empty);
            a.setMessage("Validator saved.");
          });
        }}
      >
        <h3>{form.id ? "Edit validator" : "New validator"}</h3>
        <div className="grid">
          <Field
            label="Email address"
            type="email"
            required
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
          <Field
            label={
              form.id ? "New password (optional)" : "Password (12+ characters)"
            }
            type="password"
            minLength="12"
            autoComplete="new-password"
            required={!form.id}
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
          />
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={form.active}
            onChange={(e) => setForm({ ...form, active: e.target.checked })}
          />
          Account active
        </label>
        <h3>Assigned events</h3>
        <div className="events-grid">
          {events.map((e) => (
            <label className="check" key={e.id}>
              <input
                type="checkbox"
                checked={form.events.includes(e.id)}
                onChange={(v) =>
                  setForm({
                    ...form,
                    events: v.target.checked
                      ? [...form.events, e.id]
                      : form.events.filter((x) => x !== e.id),
                  })
                }
              />
              {e.config.name}
            </label>
          ))}
        </div>
        <Notice>{a.message}</Notice>
        <div className="toolbar">
          <button disabled={a.busy}>Save validator</button>
          {form.id && (
            <button
              className="secondary"
              type="button"
              onClick={() => setForm(empty)}
            >
              New validator
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
