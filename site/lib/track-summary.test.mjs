import { describe, expect, test } from "bun:test";

import { parsedFileNotice } from "./import-notice.ts";
import {
  adjacentLine,
  describeOffset,
  firstSharedMoment,
  formatShortClock,
  inferLanguage,
  linesBelow,
  mergedFileName,
  trackTimeRange,
} from "./track-summary.ts";
import { stackedCuePlacement } from "./workbench.ts";

const file = (filename) => ({ filename, origin: "file" });
const timed = (offsetMs, ...ranges) => ({
  offsetMs,
  cues: ranges.map(([startMs, endMs]) => ({ startMs, endMs, text: "x" })),
});

describe("track summaries", () => {
  test("reads a language only where the file name states one", () => {
    expect(inferLanguage("film.de.srt")).toBe("de");
    expect(inferLanguage("film.pt-BR.forced.srt")).toBe("pt-BR");
    expect(inferLanguage("film.eng.vtt")).toBe("eng");
    expect(inferLanguage("how-to.srt")).toBe("und");
    expect(inferLanguage("film.srt")).toBe("und");
  });

  test("names the merged file after inputs that belong together", () => {
    expect(mergedFileName([file("film.en.srt"), file("film.de.vtt")], "srt")).toBe("film.en-de.srt");
    expect(mergedFileName([file("a.en.srt"), file("b.de.srt")], "ass")).toBe("merged-subtitles.ass");
    expect(mergedFileName([file("film.en.srt")], "srt")).toBe("merged-subtitles.srt");
    expect(mergedFileName([file("en.srt"), file("de.srt")], "srt")).toBe("merged-subtitles.srt");
  });

  test("describes times and shifts", () => {
    expect(formatShortClock(8_900)).toBe("0:08");
    expect(formatShortClock(3_723_000)).toBe("1:02:03");
    expect(trackTimeRange(timed(1_000, [1_000, 2_000], [5_000, 9_000]))).toBe("0:02 to 0:10");
    expect(describeOffset(0)).toBe("not shifted");
    expect(describeOffset(-500)).toBe("0.5 s earlier");
  });

  test("finds a moment where every track shows text", () => {
    const first = timed(0, [0, 1_000], [2_000, 4_000]);
    expect(firstSharedMoment([first, timed(0, [2_500, 4_500])])).toBe(3_000);
    expect(firstSharedMoment([first, timed(0, [90_000, 91_000])])).toBe(500);
    expect(firstSharedMoment([])).toBe(0);
  });

  test("steps between lines and stops at the ends", () => {
    const track = timed(0, [0, 1_000], [2_000, 4_000]);
    expect(adjacentLine(track, 500, 1)).toBe(3_000);
    expect(adjacentLine(track, 3_000, -1)).toBe(500);
    expect(adjacentLine(track, 3_000, 1)).toBeUndefined();
  });

  test("counts the tracks below the same way for every export format", () => {
    const tracks = [
      { id: "a", enabled: true },
      { id: "off", enabled: false },
      { id: "b", enabled: true },
    ];
    expect(linesBelow(tracks, "a")).toBe(1);
    expect(linesBelow(tracks, "b")).toBe(0);
    expect(linesBelow([{ id: "only", enabled: true }], "only")).toBe(0);
  });

  test("previews the first track as the top line wherever the text is anchored", () => {
    const cue = { startMs: 0, endMs: 1_000, text: "x" };
    const tracks = ["a", "b"].map((id) => ({ id, enabled: true, cues: [cue] }));
    const visible = tracks.map((track, trackIndex) => ({ track, trackIndex, cue, cueIndex: 0 }));
    const y = (trackId, alignment) =>
      stackedCuePlacement(tracks, visible, trackId, cue, 0, alignment).yPercent;
    expect([y("a", "bottom-center"), y("b", "bottom-center")]).toEqual([70, 82]);
    expect([y("a", "middle-center"), y("b", "middle-center")]).toEqual([38, 50]);
    expect([y("a", "top-center"), y("b", "top-center")]).toEqual([18, 30]);
  });
});

describe("import notices", () => {
  const cue = (text) => ({ startMs: 0, endMs: 1, text });

  test("explains empty, wrongly encoded and partly broken files", () => {
    expect(parsedFileNotice("a.srt", { cues: [], warnings: [] })?.tone).toBe("error");
    expect(parsedFileNotice("a.srt", { cues: [cue("Gr��e")], warnings: [] })?.text).toContain("UTF-8");
    expect(parsedFileNotice("a.srt", { cues: [cue("ok")], warnings: ["Skipped"] })?.details).toEqual(["Skipped"]);
    expect(parsedFileNotice("a.srt", { cues: [cue("ok")], warnings: [] })).toBeUndefined();
  });
});
