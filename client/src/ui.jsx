import React, { useState, useRef, useEffect } from "react";
export async function api(path, method = "GET", data) {
  const isFile = data instanceof File;
  const options = { method };

  if (data !== undefined) {
    options.headers = {
      "Content-Type": isFile
        ? data.type || "application/octet-stream"
        : "application/json",
    };
    options.body = isFile ? data : JSON.stringify(data);
  }

  const response = await fetch(`/api${path}`, options);
  const type = response.headers.get("content-type") || "";

  if (!response.ok) {
    let message = response.statusText || "Request failed";

    if (type.includes("application/json")) {
      const body = await response.json().catch(() => null);
      message = body?.error || body?.message || message;
    } else if (type.startsWith("text/plain")) {
      const text = await response.text();
      if (text.trim()) message = text.trim().slice(0, 200);
    }

    throw Object.assign(
      new Error(`${message} (HTTP ${response.status})`),
      { status: response.status },
    );
  }

  if (response.status === 204) return null;
  if (type.startsWith("image/") || type.includes("application/pdf")) {
    return response.blob();
  }

  return response.json();
}
export function useAction() {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  async function run(work) {
    setBusy(true);
    setMessage("");
    try {
      await work();
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }
  return { busy, message, setMessage, run };
}
export function Field({ label, children, ...props }) {
  const generatedId = React.useId();
  const items = React.Children.toArray(children);

  // The field may contain a hint before the control and an error after it.
  const control = items.find(
    (child) =>
      React.isValidElement(child) &&
      ["input", "select", "textarea"].includes(child.type),
  );

  const id = control?.props.id ?? props.id ?? generatedId;

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>

      {items.length === 0 ? (
        <input {...props} id={id} />
      ) : (
        items.map((child) =>
          child === control ? React.cloneElement(child, { id }) : child,
        )
      )}
    </div>
  );
}
export function Notice({ children }) {
  return children ? (
    <p role="status" className="notice">
      {children}
    </p>
  ) : null;
}
export function Loading() {
  return <p aria-live="polite">Loading…</p>;
}
export function Options({ items }) {
  return (
    <>
      <option value="">Select an option</option>
      {items.map((i) => (
        <option key={i}>{i}</option>
      ))}
    </>
  );
}
export const labels = {
  title: "Title",
  first: "First name",
  last: "Last name",
  email: "Email address",
  phone: "Mobile number",
  job: "Job title",
  function: "Job function",
  company: "Company name",
  country: "Country",
};

export function SearchableSelect({ label, options, value, onChange, placeholder, searchable = false, selectedText }) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [highlighted, setHighlighted] = useState(-1);
  const containerRef = useRef(null);
  const inputRef = useRef(null);

  const filteredOptions = searchable
    ? options.filter((opt) => {
        const searchLower = search.toLowerCase();
        return (
          opt.label.toLowerCase().includes(searchLower) ||
          (opt.code && opt.code.includes(searchLower))
        );
      })
    : options;

  const selectedOption = options.find((opt) => opt.value === value);

  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isOpen]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
        setSearch("");
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleKeyDown = (e) => {
    if (!isOpen) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter") {
        e.preventDefault();
        setIsOpen(true);
      }
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlighted((prev) => Math.min(prev + 1, filteredOptions.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlighted((prev) => Math.max(prev - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (highlighted >= 0 && filteredOptions[highlighted]) {
        onChange(filteredOptions[highlighted].value);
        setIsOpen(false);
        setSearch("");
      }
    } else if (e.key === "Escape") {
      setIsOpen(false);
      setSearch("");
    }
  };

  const handleSelect = (opt) => {
    onChange(opt.value);
    setIsOpen(false);
    setSearch("");
  };

  return (
    <div className="field searchable-select" ref={containerRef}>
      {label && <label>{label}</label>}
      <div className="select-trigger" onClick={() => setIsOpen(!isOpen)}>
        <span>{selectedOption ? (selectedText || selectedOption.label) : placeholder}</span>
        <span className="select-arrow">▼</span>
      </div>
      {isOpen && (
        <div className="select-dropdown">
          {searchable && (
            <input
              ref={inputRef}
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setHighlighted(-1);
              }}
              onKeyDown={handleKeyDown}
              placeholder="Search..."
              className="select-search"
            />
          )}
          <div className="select-options">
            {filteredOptions.length === 0 ? (
              <div className="no-options">No options found</div>
            ) : (
              filteredOptions.map((opt, idx) => (
                <div
                  key={opt.value}
                  className={`select-option ${idx === highlighted ? "highlighted" : ""} ${opt.value === value ? "selected" : ""}`}
                  onClick={() => handleSelect(opt)}
                  onMouseEnter={() => setHighlighted(idx)}
                >
                  {opt.label}
                  {opt.code && <span className="option-code">{opt.code}</span>}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
