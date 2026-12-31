import { SubtitleWorkbench } from "../components/SubtitleWorkbench";

export default function Home() {
  return (
    <main className="page-shell">
      <header className="site-header">
        <div>
          <p className="eyebrow">Subtitle Merger · browser lab</p>
          <h1>Merge two subtitle files into one</h1>
          <p className="lede">
            Show two subtitles at once, such as English and German. Add the files, check that they line up, choose which goes on top, and download one file.
          </p>
        </div>
        <a className="repo-link" href="../">
          Open the subtitle editor
        </a>
        <a className="repo-link" href="https://github.com/moritzbrantner/subtitle-merger">
          Source on GitHub
        </a>
      </header>

      <SubtitleWorkbench />

      <footer className="site-footer">
        <p>
          Subtitles and videos are processed in this browser tab and are not sent anywhere. Closing the tab discards your edits, so download the result first.
        </p>
      </footer>
    </main>
  );
}
