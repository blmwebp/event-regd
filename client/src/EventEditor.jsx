import React, { useState, useEffect } from "react";
import { api, Field, Notice, labels, useAction } from "./ui";
const defaults = {
  name: "",
  venue: "",
  dates: "",
  zone: "Asia/Kolkata",
  terms: "",
  status: "draft",
  labels: { ...labels },
  optional: [],
  choices: {
    title: ["Mr", "Ms", "Mx", "Dr"],
    job: ["Manager", "Director", "Executive", "Consultant"],
    function: ["Sales", "Marketing", "Operations", "Engineering"],
  },
  badge: { w: 4, h: 3 },
  layout: { x: 6, y: 30, qrX: 15, qrY: 61 },
  art: null,
  maps: [],
  header: null,
  footer: null,
};
export default function EventEditor({ event, onSave }) {
  const [c, set] = useState(event?.config || defaults),
    [slug, setSlug] = useState(event?.slug || ""),
    [headerPreview, setHeaderPreview] = useState(null),
    [footerPreview, setFooterPreview] = useState(null),
    [headerError, setHeaderError] = useState(""),
    [footerError, setFooterError] = useState(""),
    a = useAction();

  // Load existing branding previews on mount
  useEffect(() => {
    if (event?.config?.header) {
      api("/events/" + event.slug + "/branding/header")
        .then((blob) => setHeaderPreview(URL.createObjectURL(blob)))
        .catch(() => {});
    }
    if (event?.config?.footer) {
      api("/events/" + event.slug + "/branding/footer")
        .then((blob) => setFooterPreview(URL.createObjectURL(blob)))
        .catch(() => {});
    }
  }, [event]);

  function change(key, value) {
    set((prev) => ({ ...prev, [key]: value }));
  }
  function nested(group, key, value) {
    set((prev) => ({ ...prev, [group]: { ...prev[group], [key]: value } }));
  }
  async function upload(kind, files) {
    const ids = [];
    for (const file of files) {
      const r = await api(
        "/admin/events/" + event.id + "/assets/" + kind,
        "POST",
        file,
      );
      ids.push(r.id);
    }
    if (kind === "art") change("art", ids[0]);
    else change("maps", [...c.maps, ...ids]);
    a.setMessage("Upload ready. Save settings to apply.");
  }
  async function uploadBranding(kind, file) {
    const setError = kind === "header" ? setHeaderError : setFooterError;
    const setPreview = kind === "header" ? setHeaderPreview : setFooterPreview;
    setError("");

    // Client-side validation
    if (!file) return;
    const validTypes = ["image/jpeg", "image/png", "image/jpg"];
    if (!validTypes.includes(file.type)) {
      setError("Please select a PNG or JPEG image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Image must be under 5MB.");
      return;
    }

    // Create preview
    const previewUrl = URL.createObjectURL(file);
    setPreview(previewUrl);

    try {
      const r = await api(
        "/admin/events/" + event.id + "/branding/" + kind,
        "POST",
        file,
      );
      change(kind, r.id);
      a.setMessage(`${kind === "header" ? "Header" : "Footer"} image uploaded. Save to apply.`);
    } catch (e) {
      setError(e.message || "Upload failed. Please try again.");
      setPreview(null);
    }
  }
  function removeBranding(kind) {
    const setPreview = kind === "header" ? setHeaderPreview : setFooterPreview;
    const setError = kind === "header" ? setHeaderError : setFooterError;
    change(kind, null);
    setPreview(null);
    setError("");
    a.setMessage(`${kind === "header" ? "Header" : "Footer"} image removed. Save to apply.`);
  }
  async function save() {
    const config = {
      ...c,
      choices: Object.fromEntries(
        Object.entries(c.choices).map(([k, v]) => [
          k,
          v.map((s) => s.trim()).filter(Boolean),
        ]),
      ),
    };
    onSave(
      await api(
        "/admin/events" + (event ? "/" + event.id : ""),
        event ? "PUT" : "POST",
        { slug, config, revision: event?.revision },
      ),
    );
  }
  return (
    <form
      className="panel"
      onSubmit={(e) => {
        e.preventDefault();
        a.run(save);
      }}
    >
      <fieldset disabled={a.busy}>
        <h2>{event ? "Event settings" : "Create an event"}</h2>
        <div className="grid">
          {[
            ["name", "Event name"],
            ["dates", "Event dates"],
            ["venue", "Venue"],
            ["zone", "Time zone"],
          ].map(([k, l]) => (
            <Field
              key={k}
              label={l}
              required
              value={c[k]}
              onChange={(e) => change(k, e.target.value)}
            />
          ))}
          <Field
            label="Registration URL slug"
            required
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            disabled={!!event}
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
          />
          <Field label="Registration status">
            <select
              value={c.status}
              onChange={(e) => change("status", e.target.value)}
            >
              {["draft", "open", "closed"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </Field>
        </div>
        <h2>Registration form</h2>
        <div className="grid">
          {Object.keys(c.choices).map((k) => (
            <Field label={labels[k] + " options (one per line)"} key={k}>
              <textarea
                value={c.choices[k].join("\n")}
                onChange={(e) =>
                  nested("choices", k, e.target.value.split("\n"))
                }
              />
            </Field>
          ))}
        </div>
        <details>
          <summary>Field labels and required fields</summary>
          <div className="grid">
            {Object.entries(labels).map(([k, v]) => (
              <Field
                label={v + " label"}
                key={k}
                required
                value={c.labels?.[k] || ""}
                onChange={(e) => nested("labels", k, e.target.value)}
              />
            ))}
          </div>
          {["title", "function", "country"].map((k) => (
            <label className="check" key={k}>
              <input
                type="checkbox"
                checked={c.optional.includes(k)}
                onChange={(e) =>
                  change(
                    "optional",
                    e.target.checked
                      ? [...c.optional, k]
                      : c.optional.filter((x) => x !== k),
                  )
                }
              />
              {labels[k]} is optional
            </label>
          ))}
        </details>
        <Field label="Terms and conditions">
          <textarea
            required
            rows="5"
            maxLength="12000"
            value={c.terms}
            onChange={(e) => change("terms", e.target.value)}
          />
        </Field>
        <h2>Pass and print settings</h2>
        <div className="grid">
          {[
            ["w", "Badge width (inches)"],
            ["h", "Badge height (inches)"],
          ].map(([k, l]) => (
            <Field
              key={k}
              label={l}
              required
              type="number"
              min="2"
              max="8"
              step=".1"
              value={c.badge[k]}
              onChange={(e) => nested("badge", k, Number(e.target.value))}
            />
          ))}
        </div>
        {event ? (
          <>
            <h3>Event branding</h3>
            <div className="branding-uploads">
              <div className="branding-field">
                <Field label="Header image">
                  <p className="upload-hint">PNG or JPEG, max 5MB, max 3000px</p>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/jpg"
                    onChange={(e) =>
                      e.target.files.length &&
                      a.run(() => uploadBranding("header", e.target.files[0]))
                    }
                  />
                  {headerError && <p className="error">{headerError}</p>}
                </Field>
                {headerPreview && (
                  <div className="image-preview">
                    <img src={headerPreview} alt="Header preview" />
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => removeBranding("header")}
                    >
                      Remove header
                    </button>
                  </div>
                )}
              </div>
              <div className="branding-field">
                <Field label="Footer image">
                  <p className="upload-hint">PNG or JPEG, max 5MB, max 3000px</p>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/jpg"
                    onChange={(e) =>
                      e.target.files.length &&
                      a.run(() => uploadBranding("footer", e.target.files[0]))
                    }
                  />
                  {footerError && <p className="error">{footerError}</p>}
                </Field>
                {footerPreview && (
                  <div className="image-preview">
                    <img src={footerPreview} alt="Footer preview" />
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => removeBranding("footer")}
                    >
                      Remove footer
                    </button>
                  </div>
                )}
              </div>
            </div>
            <Field label="First-page artwork · single-page landscape PDF">
              <input
                type="file"
                accept="application/pdf"
                onChange={(e) =>
                  e.target.files.length &&
                  a.run(() => upload("art", Array.from(e.target.files)))
                }
              />
            </Field>
            {c.art && (
              <button
                type="button"
                className="secondary"
                onClick={() => change("art", null)}
              >
                Restore default artwork
              </button>
            )}
            <Field label="Append floor plans · PDF">
              <input
                type="file"
                multiple
                accept="application/pdf"
                onChange={(e) =>
                  e.target.files.length &&
                  a.run(() => upload("map", Array.from(e.target.files)))
                }
              />
            </Field>
            {c.maps.map((id, i) => (
              <div className="toolbar" key={id}>
                Floor plan {i + 1}
                <button
                  type="button"
                  className="secondary"
                  disabled={!i}
                  onClick={() => {
                    const list = [...c.maps];
                    [list[i - 1], list[i]] = [list[i], list[i - 1]];
                    change("maps", list);
                  }}
                >
                  Move up
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() =>
                    change(
                      "maps",
                      c.maps.filter((v) => v !== id),
                    )
                  }
                >
                  Remove
                </button>
              </div>
            ))}
            <a
              target="_blank"
              rel="noreferrer"
              href={"/api/admin/events/" + event.id + "/preview"}
            >
              Preview saved pass ↗
            </a>
          </>
        ) : (
          <p>Save the event to upload artwork and floor plans.</p>
        )}
        <details>
          <summary>Attendee and QR positions</summary>
          <p>Percentages measured from the top-left of the page.</p>
          <div className="grid">
            {[
              ["x", "Attendee left"],
              ["y", "Attendee top"],
              ["qrX", "QR left"],
              ["qrY", "QR top"],
            ].map(([k, l]) => (
              <Field
                key={k}
                label={l + " (%)"}
                type="number"
                required
                min="0"
                max={k.toLowerCase().endsWith("x") ? 82 : 76}
                value={c.layout[k]}
                onChange={(e) => nested("layout", k, Number(e.target.value))}
              />
            ))}
          </div>
        </details>
        <Notice>{a.message}</Notice>
        <button>Save event</button>
      </fieldset>
    </form>
  );
}
