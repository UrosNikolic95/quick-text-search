import { QuickTextFinder } from "../src/quick-text-finder";

function main() {
  const t = new QuickTextFinder();
  t.index({
    index: "default",
    items: [
      {
        id: "abc",
        data: {
          text: "abc  eef ooo",
        },
      },
      {
        id: "bcd",
        data: {
          text: "pp  ll jj e",
        },
      },
      {
        id: "cde",
        data: {
          text: "yyyy  bbb eee",
        },
      },
      {
        id: "def",
        data: {
          text: "yyyy  rrr mmmmmmmm",
        },
      },
    ],
  });

  const start = Date.now();
  const data = t
    .find({
      index: "default",
      data: {
        text: "e",
      },
    })
    .sort((a, b) => b.hits - a.hits);
  const time = Date.now() - start;

  console.log(
    JSON.stringify(
      {
        result: data,
        time,
      },
      null,
      1
    )
  );
}
main();
