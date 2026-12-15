import { describe, expect, it } from "vitest";
import { standInOf, swapPhotos } from "../../scripts/use-own-photos";

const STOCK = "s-1";
const isStandIn = standInOf(new Set([STOCK]));

describe("swapPhotos", () => {
  it("replaces stand-ins, keeps photos chosen in the admin, empty places and every word", () => {
    const stored = { title: "Edited", photo: STOCK, cards: [{ who: "A", photo: "mine" }, { who: "B", photo: null }], gallery: { photos: [STOCK, "mine", STOCK] } };
    const design = { title: "Design", photo: "o-1", cards: [{ who: "x", photo: "o-2" }, { who: "y", photo: "o-3" }], gallery: { photos: ["o-4", "o-5", "o-6"] } };
    expect(swapPhotos(stored, design, isStandIn)).toEqual({
      title: "Edited",
      photo: "o-1",
      cards: [{ who: "A", photo: "mine" }, { who: "B", photo: null }],
      gallery: { photos: ["o-4", "mine", "o-6"] },
    });
  });

  it("brings the design's face position with a replaced photo only", () => {
    const stored = { items: [{ photo: STOCK, focus: "60% 20%" }, { photo: "mine", focus: "10% 10%" }] };
    const design = { items: [{ photo: "o-1", focus: "30% 25%" }, { photo: "o-2", focus: "40% 40%" }] };
    expect(swapPhotos(stored, design, isStandIn)).toEqual({ items: [{ photo: "o-1", focus: "30% 25%" }, { photo: "mine", focus: "10% 10%" }] });
  });

  it("uses the design's items in turn for a list longer than the design's", () => {
    const stored = { cards: [{ photo: STOCK }, { photo: STOCK }, { photo: STOCK }] };
    const design = { cards: [{ photo: "o-1" }, { photo: "o-2" }] };
    expect(swapPhotos(stored, design, isStandIn)).toEqual({ cards: [{ photo: "o-1" }, { photo: "o-2" }, { photo: "o-1" }] });
  });
});
