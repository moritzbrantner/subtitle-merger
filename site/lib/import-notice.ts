import type { ParsedSubtitle } from "./types";

export type ImportNotice = {
  tone: "error" | "warning";
  text: string;
  details: string[];
};

const subtitleExtensions = new Set(["srt", "vtt", "ass", "ssa", "txt"]);
const videoExtensions = new Set(["mp4", "m4v", "mov", "mkv", "webm"]);

function extensionOf(filename: string) {
  return /\.([^.]+)$/.exec(filename)?.[1]?.toLowerCase() ?? "";
}

export function isVideoFile(file: Pick<File, "name" | "type">) {
  return file.type.startsWith("video/") || videoExtensions.has(extensionOf(file.name));
}

export function isSubtitleFile(file: Pick<File, "name">) {
  return subtitleExtensions.has(extensionOf(file.name));
}

export function unsupportedFileNotice(filename: string): ImportNotice {
  return {
    tone: "error",
    text: `${filename} was not added. Only SRT, WebVTT, ASS and SSA subtitle files can be read here.`,
    details: [],
  };
}

export function unreadableFileNotice(filename: string, reason: string): ImportNotice {
  return { tone: "error", text: `${filename} could not be read. Try adding it again.`, details: [reason] };
}

/** Explains what went wrong with a parsed file; undefined when it is fine. */
export function parsedFileNotice(
  filename: string,
  parsed: Pick<ParsedSubtitle, "cues" | "warnings">,
): ImportNotice | undefined {
  if (parsed.cues.length === 0) {
    return {
      tone: "error",
      text: `${filename} was not added: no subtitle lines with start and end times were found in it.`,
      details: parsed.warnings,
    };
  }
  if (parsed.cues.some((cue) => cue.text.includes("�"))) {
    return {
      tone: "warning",
      text: `${filename} was added, but some letters are unreadable and show as �. The file is not saved as UTF-8. Open it in a text editor, save it with UTF-8 encoding, remove it here and add it again.`,
      details: parsed.warnings,
    };
  }
  if (parsed.warnings.length > 0) {
    return {
      tone: "warning",
      text: `${filename} was added, but parts of it could not be read and were left out.`,
      details: parsed.warnings,
    };
  }
  return undefined;
}
