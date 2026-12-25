const english = `1
00:00:01,000 --> 00:00:03,500
Good morning.

2
00:00:04,000 --> 00:00:07,000
Have you seen my brother?

3
00:00:08,000 --> 00:00:11,000
He left an hour ago.
`;

const german = `1
00:00:01,000 --> 00:00:03,500
Guten Morgen.

2
00:00:04,000 --> 00:00:07,000
Hast du meinen Bruder gesehen?

3
00:00:08,000 --> 00:00:11,000
Er ist vor einer Stunde gegangen.
`;

export function exampleSubtitleFiles() {
  return [
    new File([english], "example.en.srt", { type: "application/x-subrip", lastModified: 0 }),
    new File([german], "example.de.srt", { type: "application/x-subrip", lastModified: 0 }),
  ];
}
