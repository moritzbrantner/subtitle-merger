import { expect, test } from "bun:test";
import { createHistory, recordTracks, restoreTracks } from "./document-history.ts";

function file(text) {
  return { id: text, sourceBytes: new TextEncoder().encode(text), cues: [{ text }] };
}

test("undo and redo restore source bytes and the matching cues, order and offsets", () => {
  const a = file("A");
  const b = file("B");
  const first = recordTracks(createHistory(), [a, b]);
  const edited = recordTracks(first, [b, { ...a, offsetMs: 200 }]);
  const removed = recordTracks(edited, [b]);
  const undo = restoreTracks(removed, "undo");
  expect(undo.tracks).toEqual(edited.tracks);
  expect(undo.tracks[1].sourceBytes).toBe(a.sourceBytes);
  const undoAgain = restoreTracks(undo, "undo");
  expect(undoAgain.tracks).toEqual(first.tracks);
  expect(restoreTracks(undoAgain, "redo").tracks).toEqual(edited.tracks);
});

test("only a real edit clears the redo branch", () => {
  const a = file("A");
  const history = recordTracks(createHistory([a]), [file("B")]);
  const undo = restoreTracks(history, "undo");
  expect(recordTracks(undo, [a])).toBe(undo);
  expect(recordTracks(undo, [file("C")]).redo).toHaveLength(0);
});

test("history keeps only the newest twenty accepted states", () => {
  let history = createHistory();
  for (let i = 0; i < 25; i++) history = recordTracks(history, [file(String(i))]);
  expect(history.undo).toHaveLength(20);
  expect(history.undo[0][0].id).toBe("4");
});
