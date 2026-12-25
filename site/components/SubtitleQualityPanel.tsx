import { qualityCueIndexes, qualityDiagnosticCueLabel } from "../lib/quality-view";
import type { SubtitleQualityReport } from "../lib/types";

type SubtitleQualityPanelProps = {
  trackTitle: string;
  sourceAvailable: boolean;
  report?: SubtitleQualityReport | undefined;
  busy: boolean;
  error: string;
  onSelectCue: (cueIndex: number) => void;
};

export function SubtitleQualityPanel({
  trackTitle,
  sourceAvailable,
  report,
  busy,
  error,
  onSelectCue,
}: SubtitleQualityPanelProps) {
  const affectedCueCount = report ? qualityCueIndexes(report.diagnostics).size : 0;

  return (
    <section className="quality-panel" aria-labelledby="quality-heading" aria-live="polite">
      <div className="quality-heading">
        <div>
          <strong id="quality-heading">Easy to read?</strong>
          <small>
            {!report
              ? `Checks reading speed, line length and gaps in ${trackTitle}`
              : report.diagnostics.length === 0
                ? `Reading speed, line length and gaps in ${trackTitle} are fine`
                : `${report.diagnostics.length} remarks on ${affectedCueCount} lines in ${trackTitle}`}
          </small>
        </div>
      </div>

      <QualityPanelBody
        sourceAvailable={sourceAvailable}
        report={report}
        busy={busy}
        error={error}
        onSelectCue={onSelectCue}
      />
    </section>
  );
}

function QualityPanelBody({
  sourceAvailable,
  report,
  busy,
  error,
  onSelectCue,
}: Omit<SubtitleQualityPanelProps, "trackTitle">) {
  if (!sourceAvailable) {
    return (
      <p className="quality-status">
        Not available for text that comes from inside a video.
      </p>
    );
  }
  if (busy) {
    return <p className="quality-status">Checking…</p>;
  }
  if (error) {
    return <p className="quality-status error">{error}</p>;
  }
  if (!report) {
    return <p className="quality-status">Add a subtitle file to check it.</p>;
  }
  return (
    <>
      <details className="quality-profile">
        <summary>Show the limits</summary>
        <dl>
          <div><dt>Reading speed</dt><dd>≤ {report.profile.maxCharactersPerSecond} chars/s</dd></div>
          <div><dt>Line length</dt><dd>≤ {report.profile.maxCharactersPerLine} chars</dd></div>
          <div><dt>Lines</dt><dd>≤ {report.profile.maxLines}</dd></div>
          <div><dt>Duration</dt><dd>{report.profile.minDurationMs}–{report.profile.maxDurationMs} ms</dd></div>
          <div><dt>Gap</dt><dd>≥ {report.profile.minGapMs} ms</dd></div>
          <div><dt>Analyzed</dt><dd>{report.analyzedCueCount} cues</dd></div>
        </dl>
      </details>
      {report.diagnostics.length === 0 ? null : (
        <ol className="quality-list">
          {report.diagnostics.map((diagnostic, index) => (
            <li key={`${diagnostic.code}-${diagnostic.cueIndex}-${diagnostic.relatedCueIndex ?? "none"}-${index}`}>
              <button
                type="button"
                className="quality-finding-button"
                onClick={() => onSelectCue(diagnostic.cueIndex)}
              >
                <span className="quality-finding-meta">
                  <span>{qualityDiagnosticCueLabel(diagnostic)}</span>
                  <span className="quality-code">{diagnostic.code}</span>
                </span>
                <span>{diagnostic.message}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
