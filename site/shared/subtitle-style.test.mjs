import { expect, test } from "bun:test";
import { assDialogueText, defaultStyle } from "./subtitle-style.ts";

test("converts inline SRT emphasis without displaying font markup", () => {
  expect(assDialogueText("<i>He left an hour ago.</i>")).toBe("{\\i1}He left an hour ago.{\\i0}");
  expect(assDialogueText('<FONT color="#abc"><B>中<u>文</u></B></FONT>')).toBe(
    "{\\b1}中{\\u1}文{\\u0}{\\b0}",
  );
});

test("restores the effective style after nested emphasis", () => {
  expect(assDialogueText("<b>A<b>B</b>C</b>D")).toBe("{\\b1}ABC{\\b0}D");
  const master = { ...defaultStyle, italic: true };
  expect(assDialogueText("<i>one</i> two", {}, undefined, undefined, undefined, 0, master)).toBe("one two");
  expect(assDialogueText("<i>one</i> two", { italic: false }, undefined, undefined, undefined, 0, master)).toBe(
    "{\\i0}{\\i1}one{\\i0} two",
  );
});

test("keeps literal angle brackets, escaped braces, line breaks and cue positioning", () => {
  expect(assDialogueText("2 < 3 > 1 {x}\r\n<i>Hi</i> <item>", {}, 50, 50)).toBe(
    "{\\pos(960,540)}2 < 3 > 1 \\{x\\}\\N{\\i1}Hi{\\i0} <item>",
  );
});
