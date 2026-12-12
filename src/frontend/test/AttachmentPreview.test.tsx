import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import AttachmentPreview from "../src/AttachmentPreview";
import { canPreviewAttachment } from "../src/attachmentPreviewSupport";

beforeEach(() => {
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: vi.fn(() => "blob:preview"),
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    value: vi.fn(),
  });
});
afterEach(() => vi.restoreAllMocks());

test("previews an image inside the platform and closes without downloading", async () => {
  const close = vi.fn(),
    load = vi
      .fn()
      .mockResolvedValue(new Blob(["image"], { type: "image/png" }));
  render(
    <AttachmentPreview
      name="equipo.png"
      contentType="image/png"
      load={load}
      onClose={close}
    />,
  );
  expect(
    await screen.findByRole("img", { name: "Vista previa de equipo.png" }),
  ).toHaveAttribute("src", "blob:preview");
  expect(load).toHaveBeenCalledTimes(1);
  await userEvent.click(
    screen.getByRole("button", { name: "Cerrar vista previa" }),
  );
  expect(close).toHaveBeenCalledTimes(1);
});

test("only offers preview for images and PDF documents", () => {
  expect(canPreviewAttachment("image/jpeg")).toBe(true);
  expect(canPreviewAttachment("application/pdf")).toBe(true);
  expect(canPreviewAttachment("application/zip")).toBe(false);
});
