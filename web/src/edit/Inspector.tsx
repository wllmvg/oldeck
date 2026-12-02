import { useId, useMemo, useState } from "react";
import { MEDIA_COMMANDS, parseCombo, type MediaCommand } from "../../../src/agent/keys";
import type { Strings } from "../i18n";
import { APP_VOLUME_CHANGES, type AppVolumeChange } from "../../../src/agent/layout";
import type { Action, Category, Item, Step, WidgetKind } from "../types";

type StepType = Step["type"];
const STEP_DEFAULTS: { [K in StepType]: Extract<Step, { type: K }> } = {
  open: { type: "open", target: "" },
  keys: { type: "keys", keys: "" },
  text: { type: "text", text: "" },
  media: { type: "media", command: "playpause" },
  appvolume: { type: "appvolume", app: "spotify", change: "up" },
  delay: { type: "delay", ms: 500 },
};

/** Edits one key or widget. Size changes go through `onResize`, which refuses a box that doesn't fit. */
export function Inspector(props: {
  item: Item;
  t: Strings;
  onChange: (patch: Partial<Item>) => void;
  onResize: (w: number, h: number) => void;
  onDelete: () => void;
}) {
  const { item, t, onChange } = props;
  const id = useId();
  return (
    <div className="inspector">
      <fieldset className="seg">
        <legend>{t.kind}</legend>
        {(["key", "widget"] as const).map((k) => (
          <label key={k} className={item.kind === k ? "on" : ""}>
            <input
              type="radio"
              name={`${id}-kind`}
              checked={item.kind === k}
              onChange={() => onChange(k === "widget" ? { kind: k, widget: "clock", action: undefined } : { kind: k, widget: undefined })}
            />
            {t.kinds[k]}
          </label>
        ))}
      </fieldset>

      <label className="field">
        <span>{t.label}</span>
        <input value={item.label} maxLength={40} onChange={(e) => onChange({ label: e.target.value })} />
      </label>

      <IconPicker value={item.icon} t={t} onChange={(icon) => onChange({ icon })} />

      {item.kind === "widget" ? (
        <label className="field">
          <span>{t.widgetKind}</span>
          <select value={item.widget} onChange={(e) => onChange({ widget: e.target.value as WidgetKind })}>
            {Object.entries(t.widgets).map(([k, name]) => (
              <option key={k} value={k}>
                {name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <>
          <fieldset className="swatches">
            <legend>{t.color}</legend>
            {(Object.keys(t.categories) as Category[]).map((c) => (
              <label key={c} title={t.categories[c]}>
                <input type="radio" name={`${id}-cat`} checked={(item.category ?? "app") === c} onChange={() => onChange({ category: c })} />
                <span className="swatch" data-cat={c} />
                <span className="swatch-name">{t.categories[c]}</span>
              </label>
            ))}
          </fieldset>
          <ActionEditor action={item.action} t={t} onChange={(action) => onChange({ action })} />
        </>
      )}

      <fieldset className="size">
        <legend>{t.size}</legend>
        <Stepper label={t.width} value={item.w ?? 1} t={t} onChange={(w) => props.onResize(w, item.h ?? 1)} />
        <Stepper label={t.height} value={item.h ?? 1} t={t} onChange={(h) => props.onResize(item.w ?? 1, h)} />
      </fieldset>

      <button className="danger" onClick={props.onDelete}>
        <i className="ti ti-trash" aria-hidden="true" />
        {t.remove}
      </button>
    </div>
  );
}

function Stepper({ label, value, t, onChange }: { label: string; value: number; t: Strings; onChange: (v: number) => void }) {
  return (
    <span className="stepper">
      <span>{label}</span>
      <button aria-label={`${t.less}: ${label}`} disabled={value <= 1} onClick={() => onChange(value - 1)}>
        <i className="ti ti-minus" aria-hidden="true" />
      </button>
      <output>{value}</output>
      <button aria-label={`${t.more}: ${label}`} onClick={() => onChange(value + 1)}>
        <i className="ti ti-plus" aria-hidden="true" />
      </button>
    </span>
  );
}

function ActionEditor({ action, t, onChange }: { action: Action | undefined; t: Strings; onChange: (a: Action | undefined) => void }) {
  const type = action?.type ?? "none";
  const setType = (v: string) =>
    onChange(v === "none" ? undefined : v === "macro" ? { type: "macro", steps: action && action.type !== "macro" ? [action] : [] } : (STEP_DEFAULTS[v as Exclude<StepType, "delay">] as Action));
  return (
    <fieldset className="action">
      <legend>{t.action}</legend>
      <select aria-label={t.action} value={type} onChange={(e) => setType(e.target.value)}>
        {(["none", "open", "keys", "text", "media", "appvolume", "macro"] as const).map((k) => (
          <option key={k} value={k}>
            {t.actions[k]}
          </option>
        ))}
      </select>
      {action && action.type !== "macro" && <StepFields step={action} t={t} onChange={(s) => onChange(s as Action)} />}
      {action?.type === "macro" && <MacroSteps steps={action.steps} t={t} onChange={(steps) => onChange({ type: "macro", steps })} />}
    </fieldset>
  );
}

function MacroSteps({ steps, t, onChange }: { steps: Step[]; t: Strings; onChange: (s: Step[]) => void }) {
  const set = (i: number, s: Step) => onChange(steps.map((old, j) => (j === i ? s : old)));
  const swap = (i: number, j: number) => {
    const next = [...steps];
    [next[i], next[j]] = [next[j]!, next[i]!];
    onChange(next);
  };
  return (
    <ol className="steps">
      {steps.map((s, i) => (
        <li key={i}>
          <div className="step-head">
            <select aria-label={`${t.step} ${i + 1}`} value={s.type} onChange={(e) => set(i, STEP_DEFAULTS[e.target.value as StepType])}>
              {(Object.keys(STEP_DEFAULTS) as StepType[]).map((k) => (
                <option key={k} value={k}>
                  {t.actions[k]}
                </option>
              ))}
            </select>
            <button aria-label={`${t.moveUp}: ${t.step} ${i + 1}`} disabled={i === 0} onClick={() => swap(i, i - 1)}>
              <i className="ti ti-arrow-up" aria-hidden="true" />
            </button>
            <button aria-label={`${t.moveDown}: ${t.step} ${i + 1}`} disabled={i === steps.length - 1} onClick={() => swap(i, i + 1)}>
              <i className="ti ti-arrow-down" aria-hidden="true" />
            </button>
            <button aria-label={`${t.remove}: ${t.step} ${i + 1}`} onClick={() => onChange(steps.filter((_, j) => j !== i))}>
              <i className="ti ti-x" aria-hidden="true" />
            </button>
          </div>
          <StepFields step={s} t={t} onChange={(next) => set(i, next)} />
        </li>
      ))}
      <li>
        <button className="ghost" onClick={() => onChange([...steps, STEP_DEFAULTS.keys])}>
          <i className="ti ti-plus" aria-hidden="true" />
          {t.addStep}
        </button>
      </li>
    </ol>
  );
}

function StepFields({ step, t, onChange }: { step: Step; t: Strings; onChange: (s: Step) => void }) {
  switch (step.type) {
    case "open":
      return (
        <label className="field">
          <span>{t.target}</span>
          <input value={step.target} placeholder={t.targetHint} spellCheck={false} onChange={(e) => onChange({ ...step, target: e.target.value.replace(/"/g, "") })} />
        </label>
      );
    case "keys": {
      const bad = step.keys.trim() !== "" && !parseCombo(step.keys);
      return (
        <label className="field">
          <span>{t.keysLabel}</span>
          <input value={step.keys} placeholder={t.keysHint} spellCheck={false} autoCapitalize="off" aria-invalid={bad} onChange={(e) => onChange({ ...step, keys: e.target.value })} />
          {bad && <small className="err">{t.badKeys}</small>}
        </label>
      );
    }
    case "text":
      return (
        <label className="field">
          <span>{t.textLabel}</span>
          <textarea value={step.text} rows={2} maxLength={2000} onChange={(e) => onChange({ ...step, text: e.target.value })} />
        </label>
      );
    case "media":
      return (
        <label className="field">
          <span>{t.mediaLabel}</span>
          <select value={step.command} onChange={(e) => onChange({ ...step, command: e.target.value as MediaCommand })}>
            {MEDIA_COMMANDS.map((c) => (
              <option key={c} value={c}>
                {t.mediaCommands[c]}
              </option>
            ))}
          </select>
        </label>
      );
    case "appvolume":
      return (
        <>
          <label className="field">
            <span>{t.appLabel}</span>
            <input value={step.app} placeholder="spotify" spellCheck={false} autoCapitalize="off" onChange={(e) => onChange({ ...step, app: e.target.value.trim().toLowerCase() })} />
          </label>
          <label className="field">
            <span>{t.mediaLabel}</span>
            <select value={step.change} onChange={(e) => onChange({ ...step, change: e.target.value as AppVolumeChange })}>
              {APP_VOLUME_CHANGES.map((c) => (
                <option key={c} value={c}>
                  {t.appVolumeChanges[c]}
                </option>
              ))}
            </select>
          </label>
        </>
      );
    case "delay":
      return (
        <label className="field">
          <span>{t.ms}</span>
          <input type="number" min={1} max={10000} step={100} value={step.ms} onChange={(e) => onChange({ ...step, ms: Number(e.target.value) })} />
        </label>
      );
  }
}

let iconNames: string[] | null = null;
/** Every icon name, read from the icon stylesheet the page already loaded. */
function allIcons(): string[] {
  if (iconNames) return iconNames;
  const found = new Set<string>();
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue;
    }
    for (const r of Array.from(rules)) {
      const sel = (r as CSSStyleRule).selectorText;
      if (sel) for (const m of sel.matchAll(/\.ti-([a-z0-9-]+):/g)) found.add(m[1]!);
    }
  }
  return (iconNames = [...found].sort());
}

function IconPicker({ value, t, onChange }: { value: string; t: Strings; onChange: (v: string) => void }) {
  const [query, setQuery] = useState("");
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? allIcons().filter((n) => n.includes(q)).slice(0, 24) : [];
  }, [query]);
  return (
    <fieldset className="icons">
      <legend>{t.icon}</legend>
      <div className="icon-current">
        <span className="icon-preview">
          <i className={`ti ti-${value}`} aria-hidden="true" />
        </span>
        <code>{value}</code>
      </div>
      <input type="search" aria-label={t.iconSearch} placeholder={t.iconSearch} value={query} autoCapitalize="off" spellCheck={false} onChange={(e) => setQuery(e.target.value)} />
      {matches.length > 0 && (
        <div className="icon-grid">
          {matches.map((n) => (
            <button key={n} title={n} aria-label={n} aria-pressed={n === value} onClick={() => onChange(n)}>
              <i className={`ti ti-${n}`} aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
    </fieldset>
  );
}
