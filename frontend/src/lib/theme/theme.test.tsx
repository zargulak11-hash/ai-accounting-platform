import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { I18nProvider } from "@/lib/i18n/I18nProvider";

import { DEVICE_THEME_KEY, THEME_SWITCHER_ENABLED, userThemeKey } from "./theme";
import { ThemeProvider } from "./ThemeProvider";
import { ThemeUserBinding } from "./ThemeUserBinding";

function renderSelector(userId?: string) {
  return render(
    <I18nProvider initialLanguage="en">
      <ThemeProvider>
        {userId ? <ThemeUserBinding userId={userId} /> : null}
        <ThemeToggle />
      </ThemeProvider>
    </I18nProvider>,
  );
}

const root = () => document.documentElement;
const trigger = () => screen.getByRole("button", { name: /^Appearance:/ });

async function choose(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(trigger());
  await user.click(screen.getByRole("menuitemradio", { name: new RegExp(`^${name.replace("+", "\\+")}`) }));
}

afterEach(() => {
  delete root().dataset.theme;
  root().style.colorScheme = "";
  root().classList.remove("theme-switching");
});

describe("theme selector", () => {
  it("defaults to Violet when nothing is saved", () => {
    renderSelector();
    expect(root().dataset.theme).toBe("violet");
    expect(root().style.colorScheme).toBe("light");
    expect(trigger()).toHaveAccessibleName("Appearance: Violet. Choose appearance");
  });

  it("opens a menu with exactly five options (Violet first), the active one checked", async () => {
    const user = userEvent.setup();
    renderSelector();
    await user.click(trigger());
    expect(trigger()).toHaveAttribute("aria-expanded", "true");
    const options = screen.getAllByRole("menuitemradio");
    expect(options.map((o) => o.dataset.themeOption)).toEqual([
      "violet",
      "emerald",
      "champagne",
      "emerald-champagne",
      "notebook",
    ]);
    expect(options[0]).toHaveAttribute("aria-checked", "true");
    expect(options[0]).toHaveFocus();
  });

  it("applies each mode immediately and saves it", async () => {
    const user = userEvent.setup();
    renderSelector();

    await choose(user, "Champagne Gold");
    expect(root().dataset.theme).toBe("champagne");
    expect(root().style.colorScheme).toBe("light");
    expect(window.localStorage.getItem(DEVICE_THEME_KEY)).toBe("champagne");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    await choose(user, "Emerald + Champagne");
    expect(root().dataset.theme).toBe("emerald-champagne");
    expect(window.localStorage.getItem(DEVICE_THEME_KEY)).toBe("emerald-champagne");

    await choose(user, "Mathematics Notebook");
    expect(root().dataset.theme).toBe("notebook");
    expect(root().style.colorScheme).toBe("light");
    expect(window.localStorage.getItem(DEVICE_THEME_KEY)).toBe("notebook");

    await choose(user, "Emerald Green");
    expect(root().dataset.theme).toBe("emerald");
    expect(root().style.colorScheme).toBe("dark");
    expect(window.localStorage.getItem(DEVICE_THEME_KEY)).toBe("emerald");

    await choose(user, "Violet");
    expect(root().dataset.theme).toBe("violet");
    expect(root().style.colorScheme).toBe("light");
    expect(window.localStorage.getItem(DEVICE_THEME_KEY)).toBe("violet");
  });

  it("supports the keyboard: arrows move, Enter selects, Escape closes", async () => {
    const user = userEvent.setup();
    renderSelector();
    trigger().focus();
    await user.keyboard("{Enter}");
    await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");
    expect(root().dataset.theme).toBe("champagne");
    expect(trigger()).toHaveFocus();

    await user.keyboard("{Enter}");
    expect(screen.getByRole("menu")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger()).toHaveFocus();
  });

  it("restores the saved theme after a reload and ignores unknown values", () => {
    window.localStorage.setItem(DEVICE_THEME_KEY, "emerald-champagne");
    const { unmount } = renderSelector();
    expect(root().dataset.theme).toBe("emerald-champagne");
    unmount();

    window.localStorage.setItem(DEVICE_THEME_KEY, "notebook");
    const second = renderSelector();
    expect(root().dataset.theme).toBe("notebook");
    second.unmount();

    window.localStorage.setItem(DEVICE_THEME_KEY, "neon");
    const third = renderSelector();
    expect(root().dataset.theme).toBe("violet");
    third.unmount();

    // A saved Emerald choice stays Emerald: only people who never chose get the new default.
    window.localStorage.setItem(DEVICE_THEME_KEY, "emerald");
    renderSelector();
    expect(root().dataset.theme).toBe("emerald");
  });
});

describe("per-user preference", () => {
  it("keeps each signed-in user's choice separate on a shared device", async () => {
    const user = userEvent.setup();

    // User A chooses Champagne Gold.
    const a = renderSelector("user-a");
    await choose(user, "Champagne Gold");
    expect(window.localStorage.getItem(userThemeKey("user-a"))).toBe("champagne");
    a.unmount();

    // User B signs in on the same browser: not affected by A — gets the default.
    const b = renderSelector("user-b");
    expect(root().dataset.theme).toBe("violet");
    await choose(user, "Emerald + Champagne");
    b.unmount();

    // A signs in again: their own choice comes back, B's did not overwrite it.
    renderSelector("user-a");
    expect(root().dataset.theme).toBe("champagne");
    expect(window.localStorage.getItem(userThemeKey("user-b"))).toBe("emerald-champagne");
  });

  it("does not store raw user ids in localStorage keys", () => {
    const id = "6f1c2a9e-1111-4222-8333-944455556666";
    expect(userThemeKey(id)).not.toContain(id);
    expect(userThemeKey(id)).toBe(userThemeKey(id));
  });
});

describe("pinned theme (available while the switch is off)", () => {
  it("shows the pinned Violet theme even when another appearance was saved, and stores nothing", () => {
    window.localStorage.setItem(DEVICE_THEME_KEY, "emerald");
    render(
      <I18nProvider initialLanguage="en">
        <ThemeProvider pinnedTheme="violet">
          <ThemeUserBinding userId="6f1c2a9e-1111-4222-8333-944455556666" />
        </ThemeProvider>
      </I18nProvider>,
    );
    expect(root().dataset.theme).toBe("violet");
    expect(root().style.colorScheme).toBe("light");
    window.localStorage.removeItem(DEVICE_THEME_KEY);
  });

  it("offers the theme switch in the app (all five appearances)", () => {
    expect(THEME_SWITCHER_ENABLED).toBe(true);
  });
});
