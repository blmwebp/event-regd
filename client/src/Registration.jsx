import React, { useEffect, useState } from "react";
import {
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
} from "libphonenumber-js/min";
import { api, Field, Options, Loading, Notice, labels, useAction, SearchableSelect } from "./ui";
const names = new Intl.DisplayNames(["en"], { type: "region" });
const countries = getCountries().sort((a, b) =>
  names.of(a).localeCompare(names.of(b)),
);
const countryOptions = countries.map((v) => ({
  value: v,
  label: names.of(v),
  code: "+" + getCountryCallingCode(v),
}));
export default function Registration({ slug }) {
  const path = "/events/" + slug,
    [event, setEvent] = useState(),
    [data, setData] = useState({}),
    [dial, setDial] = useState("IN"),
    [code, setCode] = useState(""),
    [challenge, setChallenge] = useState(""),
    [proof, setProof] = useState(""),
    [result, setResult] = useState(),
    [headerImg, setHeaderImg] = useState(null),
    [footerImg, setFooterImg] = useState(null),
    a = useAction();
  useEffect(() => {
    api(path)
      .then(setEvent)
      .catch((e) => a.setMessage(e.message));
  }, [slug]);

  // Load branding images when event is loaded
  useEffect(() => {
    if (event?.config?.header) {
      api(path + "/branding/header")
        .then((blob) => setHeaderImg(URL.createObjectURL(blob)))
        .catch(() => {});
    }
    if (event?.config?.footer) {
      api(path + "/branding/footer")
        .then((blob) => setFooterImg(URL.createObjectURL(blob)))
        .catch(() => {});
    }
  }, [event, path]);

  if (!event) return a.message ? <Notice>{a.message}</Notice> : <Loading />;
  const c = event.config;
  function change(key, value) {
    setData({ ...data, [key]: value });
    if (key === "email") {
      setCode("");
      setChallenge("");
      setProof("");
    }
  }
  const label = (k) => c.labels?.[k] || labels[k];
  async function submit() {
    const parsed = parsePhoneNumberFromString(data.phone || "", dial);
    if (!parsed?.isValid()) throw Error("Enter a valid mobile number.");
    try {
      setResult(
        await api(path + "/register", "POST", {
          ...data,
          phone: parsed.number,
          proof,
          challenge,
          revision: event.revision,
        }),
      );
    } catch (error) {
      if (error.status === 403) {
        setProof("");
        setChallenge("");
        setCode("");
      }
      throw error;
    }
  }
  return (
  <div className="registration">
    <section
      className="panel registration-panel"
      aria-labelledby="registration-event-name"
    >
      {headerImg && (
        <div className="branding-header">
          <img src={headerImg} alt={`${c.name} event banner`} />
        </div>
      )}

      {/* Use the uploaded banner as the visual heading when available. */}
      <div className={headerImg ? "registration-sr-only" : "registration-intro"}>
        <h1 id="registration-event-name">{c.name}</h1>
        <p>{c.dates} · {c.venue}</p>
      </div>

      {result ? (
        <div className="registration-confirmation">
          <h2>
            {result.duplicate
              ? "This attendee is already registered."
              : "Registration confirmed"}
          </h2>

          <p>
            {result.duplicate
              ? "Your existing pass is available below."
              : "Your pass is ready to download. A copy will also arrive by email."}
          </p>

          <a className="button" href={"/api/pass/" + result.download}>
            {result.duplicate ? "Download badge" : "Download event pass"}
          </a>
        </div>
      ) : (
        <form
          className="registration-form"
          onSubmit={(e) => {
            e.preventDefault();
            a.run(submit);
          }}
        >
          {/* <h2>Attendee details</h2> */}
            <fieldset disabled={a.busy}>
              <div className="field-group">
                <h3>Personal details</h3>
                <div className="grid">
                  {["title", "first", "last"].map((k) => (
                    <Field
                      key={k}
                      label={
                        label(k) + (c.optional.includes(k) ? " (optional)" : "")
                      }
                    >
                      {c.choices[k] ? (
                        <select
                          required={!c.optional.includes(k)}
                          value={data[k] || ""}
                          onChange={(e) => change(k, e.target.value)}
                        >
                          <Options items={c.choices[k]} />
                        </select>
                      ) : (
                        <input
                          required={k !== "title" || !c.optional.includes(k)}
                          maxLength="150"
                          value={data[k] || ""}
                          onChange={(e) => change(k, e.target.value)}
                        />
                      )}
                    </Field>
                  ))}
                </div>
              </div>

              <div className="field-group">
                <h3>Professional details</h3>
                <div className="grid">
                  {["company", "job", "function"].map((k) => (
                    <Field
                      key={k}
                      label={
                        label(k) + (c.optional.includes(k) ? " (optional)" : "")
                      }
                    >
                      {c.choices[k] ? (
                        <select
                          required={!c.optional.includes(k)}
                          value={data[k] || ""}
                          onChange={(e) => change(k, e.target.value)}
                        >
                          <Options items={c.choices[k]} />
                        </select>
                      ) : (
                        <input
                          required={k !== "job" || !c.optional.includes(k)}
                          maxLength="150"
                          value={data[k] || ""}
                          onChange={(e) => change(k, e.target.value)}
                        />
                      )}
                    </Field>
                  ))}
                </div>
              </div>

              <div className="field-group">
                <h3>Contact details</h3>
                <div className="grid">
                  <Field
                    label={label("email")}
                    type="email"
                    required
                    value={data.email || ""}
                    onChange={(e) => change("email", e.target.value)}
                  />
                  <div className="phone-group">
                    <SearchableSelect
                      label="Calling code"
                      options={countryOptions}
                      value={dial}
                      onChange={setDial}
                      selectedText={"+" + getCountryCallingCode(dial)}
                      placeholder="Select country"
                      searchable={true}
                    />
                    <Field
                      label={label("phone")}
                      type="tel"
                      required
                      value={data.phone || ""}
                      onChange={(e) => change("phone", e.target.value)}
                    />
                  </div>
                  <SearchableSelect
                    label={label("country")}
                    options={countryOptions}
                    value={data.country || ""}
                    onChange={(v) => change("country", v)}
                    placeholder="Select a country"
                    searchable={true}
                  />
                </div>
              </div>
              {!proof ? (
                <div className="email-verification">
                  {!challenge ? (
                    <button
                      type="button"
                      className="secondary"
                      disabled={!data.email || a.busy}
                      onClick={() =>
                        a.run(async () => {
                          const r = await api(path + "/code", "POST", {
                            email: data.email,
                          });
                          setChallenge(r.id);
                          setCode("");
                          a.setMessage(
                            "Check your inbox for the six-digit code.",
                          );
                        })
                      }
                    >
                      {a.busy ? "Sending..." : "Send verification code"}
                    </button>
                  ) : (
                    <div className="verification-inputs">
                      <Field
                        label="Verification code"
                        inputMode="numeric"
                        maxLength="6"
                        placeholder="Enter 6-digit code"
                        value={code}
                        onChange={(e) => setCode(e.target.value)}
                      />
                      <div className="verification-actions">
                        <button
                          type="button"
                          disabled={!code || code.length !== 6 || a.busy}
                          onClick={() =>
                            a.run(async () =>
                              setProof(
                                (
                                  await api(path + "/verify", "POST", {
                                    id: challenge,
                                    code,
                                  })
                                ).proof,
                              ),
                            )
                          }
                        >
                          {a.busy ? "Verifying..." : "Verify email"}
                        </button>
                        <button
                          type="button"
                          className="secondary"
                          disabled={a.busy}
                          onClick={() =>
                            a.run(async () => {
                              const r = await api(path + "/code", "POST", {
                                email: data.email,
                              });
                              setChallenge(r.id);
                              setCode("");
                              a.setMessage("New code sent.");
                            })
                          }
                        >
                          Resend code
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <p className="success">✓ Email verified</p>
              )}
              <details>
                <summary>Terms and conditions</summary>
                <p className="terms">{c.terms}</p>
              </details>
              <label className="check">
                <input
                  type="checkbox"
                  required
                  checked={!!data.accepted}
                  onChange={(e) => change("accepted", e.target.checked)}
                />{" "}
                I accept the event terms and conditions.
              </label>
              <Notice>{a.message}</Notice>
                <button type="submit" disabled={!proof || a.busy}>
                  {a.busy ? "Please wait…" : "Complete registration"}
                </button>
            </fieldset>
          </form>
           
        )}
        {footerImg && (
              <div className="branding-footer">
                <img src={footerImg} alt="Event footer" />
              </div>
            )}
      </section>
     
    </div>
  );
}
