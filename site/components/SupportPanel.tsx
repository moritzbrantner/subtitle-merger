export function SupportPanel() {
  return (
    <section className="support-panel" aria-labelledby="support-heading">
      <h2 id="support-heading">Which subtitles can be read from a video</h2>
      <p>
        MP4 and MOV: tx3g, WebVTT and TTML text. MKV and WebM: plain text, WebVTT, ASS/SSA and USF. Subtitles stored as pictures (PGS on Blu-ray, VobSub on DVD) cannot be read; the page lists them when it finds them.
      </p>
      <p>
        Large videos are fine: only the parts of the file that hold subtitles are read, on this device.
      </p>
    </section>
  );
}
