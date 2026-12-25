import type { DriftCorrectionDraft } from "../lib/drift-view";

import styles from "./DriftCorrectionPanel.module.css";

type AnchorName = "first" | "second";
type AnchorField = "sourceMs" | "referenceMs";

type DriftCorrectionPanelProps = {
  trackTitle: string;
  trackOffsetMs: number;
  sourceAvailable: boolean;
  busy: boolean;
  hasCueDrafts: boolean;
  draft: DriftCorrectionDraft;
  onChange: (anchor: AnchorName, field: AnchorField, value: string) => void;
  onClear: () => void;
  onApply: () => void;
};

function AnchorFields({
  title,
  anchor,
  values,
  disabled,
  onChange,
}: {
  title: string;
  anchor: AnchorName;
  values: DriftCorrectionDraft[AnchorName];
  disabled: boolean;
  onChange: DriftCorrectionPanelProps["onChange"];
}) {
  return (
    <div className={styles.anchor}>
      <span className={styles.anchorTitle}>{title}</span>
      <div className={styles.fields}>
        <label className={styles.field}>
          <span>Time in the file (ms)</span>
          <input
            type="number"
            min="0"
            step="1"
            disabled={disabled}
            value={values.sourceMs}
            onChange={(event) => onChange(anchor, "sourceMs", event.currentTarget.value)}
          />
        </label>
        <label className={styles.field}>
          <span>Right time (ms)</span>
          <input
            type="number"
            min="0"
            step="1"
            disabled={disabled}
            value={values.referenceMs}
            onChange={(event) => onChange(anchor, "referenceMs", event.currentTarget.value)}
          />
        </label>
      </div>
    </div>
  );
}

export function DriftCorrectionPanel({
  trackTitle,
  trackOffsetMs,
  sourceAvailable,
  busy,
  hasCueDrafts,
  draft,
  onChange,
  onClear,
  onApply,
}: DriftCorrectionPanelProps) {
  const disabled = busy || !sourceAvailable;
  const incomplete = !draft.first.sourceMs
    || !draft.first.referenceMs
    || !draft.second.sourceMs
    || !draft.second.referenceMs;

  return (
    <details className={styles.panel}>
      <summary className={styles.heading}>
        <span>
          <strong>Fix a file that drifts further apart over time</strong>
          <small>
            Give the right time for one early and one late line of {trackTitle}. All other lines are stretched to match.
          </small>
        </span>
      </summary>

      <div className={styles.anchors}>
        <AnchorFields
          title="Early line (Anchor 1)"
          anchor="first"
          values={draft.first}
          disabled={disabled}
          onChange={onChange}
        />
        <AnchorFields
          title="Late line (Anchor 2)"
          anchor="second"
          values={draft.second}
          disabled={disabled}
          onChange={onChange}
        />
      </div>

      <div className={styles.footer}>
        <p className={styles.note}>
          To fill these in, move the preview to the moment a line should start, then press Anchor 1 or Anchor 2 next to that line in the table.
          {trackOffsetMs !== 0 ? ` The shift of ${trackOffsetMs} ms from step 2 is added on top.` : ""}
        </p>
        <div className={styles.actions}>
          <button type="button" disabled={busy} onClick={onClear}>Clear</button>
          <button
            type="button"
            disabled={disabled || incomplete || hasCueDrafts}
            title={hasCueDrafts ? "Save pending cue drafts before applying drift correction." : undefined}
            onClick={onApply}
          >
            Apply correction
          </button>
        </div>
      </div>

      {!sourceAvailable ? (
        <p className="quality-status">
          Not available for text that comes from inside a video.
        </p>
      ) : null}
    </details>
  );
}
