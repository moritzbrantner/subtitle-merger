export type DownloadProgress = {
  loaded: number;
  total: number;
};

type Props = {
  busy: string;
  error: string;
  download: DownloadProgress | undefined;
  onCancel: (() => void) | undefined;
  onDismissError: () => void;
};

/** Stays at the bottom of the window, so a result is seen wherever its button was pressed. */
export function StatusBar({ busy, error, download, onCancel, onDismissError }: Props) {
  return (
    <div className={`status-bar${busy || error ? " is-shown" : ""}`}>
      <div role="status">
        {busy ? <p className="status-line">{busy}</p> : null}
      </div>
      {download ? (
        <label className="download-progress">
          <progress max={download.total} value={download.loaded} />
          <span>
            {Math.round(download.loaded / 1e6)} of {Math.round(download.total / 1e6)} MB
          </span>
        </label>
      ) : null}
      {onCancel ? (
        <button type="button" className="plain-button" onClick={onCancel}>Cancel</button>
      ) : null}
      <div role="alert">
        {error ? <p className="error-line">{error}</p> : null}
      </div>
      {error ? (
        <button type="button" className="plain-button" onClick={onDismissError}>Dismiss</button>
      ) : null}
    </div>
  );
}
