import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Modal } from "./Modal";

describe("Modal", () => {
  it("renders title and children", () => {
    render(
      <Modal title="Edit game" onClose={() => {}}>
        <p>Form body</p>
      </Modal>,
    );
    expect(screen.getByRole("dialog", { name: "Edit game" })).toBeTruthy();
    expect(screen.getByText("Edit game")).toBeTruthy();
    expect(screen.getByText("Form body")).toBeTruthy();
  });

  it("calls onClose on Escape when not typing", () => {
    const onClose = vi.fn();
    render(
      <Modal title="T" onClose={onClose}>
        <p>body</p>
      </Modal>,
    );
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("does not close on Escape while a text input inside is focused (FE-03 blur-first)", () => {
    const onClose = vi.fn();
    render(
      <Modal title="T" onClose={onClose}>
        <input aria-label="Title field" />
      </Modal>,
    );
    const input = screen.getByLabelText("Title field");
    input.focus();
    fireEvent.keyDown(input, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("does not close on Escape while a textarea inside is the target", () => {
    const onClose = vi.fn();
    render(
      <Modal title="T" onClose={onClose}>
        <textarea aria-label="Notes field" />
      </Modal>,
    );
    const field = screen.getByLabelText("Notes field");
    fireEvent.keyDown(field, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("calls onClose when the stash:close-modal signal fires", () => {
    const onClose = vi.fn();
    render(
      <Modal title="T" onClose={onClose}>
        <p>body</p>
      </Modal>,
    );
    window.dispatchEvent(new Event("stash:close-modal"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes when the backdrop itself is pressed, not its children", () => {
    const onClose = vi.fn();
    const { container } = render(
      <Modal title="T" onClose={onClose}>
        <p>inner content</p>
      </Modal>,
    );
    const overlay = container.querySelector('[data-overlay="modal"]');
    expect(overlay).toBeTruthy();

    fireEvent.mouseDown(screen.getByText("inner content"));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.mouseDown(overlay as Element);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("close button calls onClose", () => {
    const onClose = vi.fn();
    render(
      <Modal title="T" onClose={onClose}>
        <p>body</p>
      </Modal>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("stops listening for Escape after unmount", () => {
    const onClose = vi.fn();
    const { unmount } = render(
      <Modal title="T" onClose={onClose}>
        <p>body</p>
      </Modal>,
    );
    unmount();
    fireEvent.keyDown(document.body, { key: "Escape" });
    window.dispatchEvent(new Event("stash:close-modal"));
    expect(onClose).not.toHaveBeenCalled();
  });
});
