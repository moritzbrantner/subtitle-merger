import type { Cue, Track } from "./types";

export type ExportFormat = "ass" | "srt" | "vtt";

type TimedTrack = Pick<Track, "cues" | "offsetMs">;

// Only three-letter codes that are not also common words in file names.
const threeLetterLanguages = new Set([
  "ara", "ces", "chi", "cze", "deu", "dut", "eng", "fra", "fre", "ger", "ita", "jpn",
  "kor", "nld", "pol", "por", "rus", "spa", "swe", "tur", "ukr", "zho",
]);
const trackQualifiers = new Set(["cc", "default", "forced", "sdh"]);

function nameParts(filename: string) {
  const parts = filename.replace(/\.[^.]+$/, "").split(/[._]/);
  while (parts.length > 1 && trackQualifiers.has(parts.at(-1)?.toLowerCase() ?? "")) {
    parts.pop();
  }
  return parts;
}

export function languageName(code: string) {
  if (!code || code === "und") {
    return undefined;
  }
  try {
    return new Intl.DisplayNames(["en"], { type: "language", fallback: "none" }).of(code);
  } catch {
    return undefined;
  }
}

/** Reads a language code such as "de" from "film.de.srt" or "de.srt"; "und" when there is none. */
export function inferLanguage(filename: string) {
  const code = nameParts(filename).at(-1) ?? "";
  const known = /^[a-z]{2}(-[a-z]{2})?$/i.test(code)
    || threeLetterLanguages.has(code.toLowerCase());
  return known && languageName(code) ? code : "und";
}

/** Names the merged file after its inputs when they share a name, such as film.en-de.srt. */
export function mergedFileName(
  tracks: Pick<Track, "filename" | "origin">[],
  extension: string,
) {
  const names = tracks.map((track) => {
    const filename = track.origin === "file" ? track.filename ?? "" : "";
    const language = inferLanguage(filename);
    const parts = nameParts(filename);
    return language === "und" || parts.length < 2
      ? undefined
      : { base: parts.slice(0, -1).join("."), language };
  });
  const first = names[0];
  if (names.length > 1 && first && names.every((name) => name?.base === first.base)) {
    return `${first.base}.${names.map((name) => name?.language).join("-")}.${extension}`;
  }
  return `merged-subtitles.${extension}`;
}

/** A clock without milliseconds, for reading at a glance: 0:08 or 1:02:03. */
export function formatShortClock(milliseconds: number) {
  const total = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}`
    : `${minutes}:${seconds}`;
}

export function trackTimeRange(track: TimedTrack) {
  const first = track.cues.reduce((start, cue) => Math.min(start, cue.startMs), Infinity);
  const last = track.cues.reduce((end, cue) => Math.max(end, cue.endMs), 0);
  return Number.isFinite(first)
    ? `${formatShortClock(first + track.offsetMs)} to ${formatShortClock(last + track.offsetMs)}`
    : "no lines";
}

export function describeOffset(offsetMs: number) {
  if (offsetMs === 0) {
    return "not shifted";
  }
  return `${Math.abs(offsetMs) / 1000} s ${offsetMs > 0 ? "later" : "earlier"}`;
}

function middle(cue: Cue, offsetMs: number) {
  return Math.max(0, Math.floor((cue.startMs + cue.endMs) / 2) + offsetMs);
}

function showsTextAt(track: TimedTrack, positionMs: number) {
  const source = positionMs - track.offsetMs;
  return track.cues.some((cue) => cue.startMs <= source && source < cue.endMs);
}

/** The first moment, within the opening lines, at which every track shows text. */
export function firstSharedMoment(tracks: TimedTrack[]) {
  const [reference, ...others] = tracks;
  if (!reference) {
    return 0;
  }
  const moments = reference.cues.slice(0, 200).map((cue) => middle(cue, reference.offsetMs));
  return moments.find((moment) => others.every((track) => showsTextAt(track, moment)))
    ?? moments[0]
    ?? 0;
}

/** The middle of the nearest line before or after the given time. */
export function adjacentLine(track: TimedTrack, positionMs: number, direction: -1 | 1) {
  let nearest: number | undefined;
  for (const cue of track.cues) {
    const moment = middle(cue, track.offsetMs);
    const ahead = direction === 1 ? moment > positionMs + 1 : moment < positionMs - 1;
    if (ahead && (nearest === undefined || (direction === 1 ? moment < nearest : moment > nearest))) {
      nearest = moment;
    }
  }
  return nearest;
}

/**
 * How many tracks are shown below this one. ASS export stacks the first track at the bottom;
 * SRT and WebVTT export write the first track as the top line.
 */
export function linesBelow(
  tracks: Pick<Track, "id" | "enabled">[],
  trackId: string,
  format: ExportFormat,
) {
  const included = tracks.filter((track) => track.enabled || track.id === trackId);
  const index = included.findIndex((track) => track.id === trackId);
  return format === "ass" ? index : included.length - 1 - index;
}
