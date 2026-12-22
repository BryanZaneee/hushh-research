import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  web: true,
  noop: vi.fn(),
  router: { push: vi.fn(), replace: vi.fn() },
  toast: { success: vi.fn(), error: vi.fn() },
  google: vi.fn(),
  apple: vi.fn(async () => { throw new Error("stop here"); }),
}));
vi.mock("@/lib/capacitor/platform", async (original) => ({
  ...await original<typeof import("@/lib/capacitor/platform")>(),
  isWeb: () => mocks.web,
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/login", useRouter: () => mocks.router }));
vi.mock("@/lib/firebase/auth-context", () => ({ useAuth: () => ({ user: null, userId: null, loading: false }) }));
vi.mock("@/lib/progress/step-progress-context", () => ({ useStepProgress: () => ({ registerSteps: mocks.noop, completeStep: mocks.noop, reset: mocks.noop }) }));
vi.mock("@/lib/services/auth-service", () => ({ AuthService: { canRequestInitialGoogleContacts: () => true, signInWithGoogle: mocks.google, signInWithApple: mocks.apple } }));
vi.mock("@/lib/services/api-service", () => ({ ApiService: { emailAuthRequest: async () => ({ enabled: true }), getAppReviewModeConfig: async () => ({ enabled: false }) } }));
vi.mock("@hushh/morphy/ui/morphy", () => ({ morphyToast: mocks.toast }));

import { AuthStep } from "@/components/onboarding/AuthStep";
import { isInAppBrowser } from "@/lib/auth/in-app-browser";
import { readPendingAttribution, rememberPendingAttribution } from "@/lib/referral/pending-attribution";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const INSTAGRAM = `${IPHONE} Mobile/22A3354 Instagram 350.0.0.0 (iPhone15,2; iOS 18_0)`;
const SAFARI = `${IPHONE} Version/18.0 Mobile/15E148 Safari/604.1`;
const writeText = vi.fn(async (_link: string) => undefined);

function browse(userAgent: string, href = "/login?redirect=%2Fone") {
  vi.stubGlobal("navigator", { ...window.navigator, userAgent, clipboard: { writeText } });
  window.history.replaceState(null, "", href);
  render(<AuthStep redirectPath="/one" />);
}

beforeEach(() => { vi.clearAllMocks(); mocks.web = true; window.localStorage.clear(); });
afterEach(() => { vi.unstubAllGlobals(); });

it.each([
  [INSTAGRAM, true],
  ["Mozilla/5.0 (Linux; Android 15; Pixel 9; wv) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/490.0]", true],
  [`${IPHONE} Mobile/15E148 musical_ly_36.0 BytedanceWebview/d8a21c6`, true],
  [SAFARI, false],
  [`${IPHONE} CriOS/131.0 Mobile/15E148 Safari/604.1`, false],
  ["Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36", false],
  ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", false],
])("recognises an in-app browser: %s", (userAgent, expected) => {
  expect(isInAppBrowser(userAgent)).toBe(expected);
});

it("keeps every sign-in option and carries the invite in the copied link", async () => {
  rememberPendingAttribution("att-1");
  browse(INSTAGRAM);
  const copy = await screen.findByRole("button", { name: "Copy link" });
  for (const provider of ["Apple", "Google", "Microsoft"]) {
    expect(screen.getByRole("button", { name: `Continue with ${provider}` })).toBeEnabled();
  }
  expect(await screen.findByRole("button", { name: /email/i })).toBeTruthy();
  fireEvent.click(copy);
  await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
  const link = new URL(writeText.mock.calls[0]![0]);
  expect(link.pathname + link.search).toBe("/login?redirect=%2Fone&attribution=att-1");
});

it("copies the link for Google, which refuses this browser, and lets Apple try", async () => {
  browse(INSTAGRAM);
  await screen.findByRole("button", { name: "Copy link" });
  fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
  await waitFor(() => expect(mocks.toast.success).toHaveBeenCalledWith("Link copied. Paste it in your browser."));
  expect(mocks.google).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Continue with Apple" }));
  await waitFor(() => expect(mocks.apple).toHaveBeenCalledTimes(1));
});

it("leaves Google sign-in alone in our own Android app, whose browser looks in-app", async () => {
  mocks.web = false;
  mocks.google.mockReturnValue(new Promise(() => {}));
  const ownApp = "Mozilla/5.0 (Linux; Android 15; Pixel 9; wv) AppleWebKit/537.36 Version/4.0 Chrome/131.0 Mobile Safari/537.36";
  expect(isInAppBrowser(ownApp)).toBe(true);
  browse(ownApp);
  fireEvent.click(await screen.findByRole("button", { name: "Continue with Google" }));
  await waitFor(() => expect(mocks.google).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole("button", { name: "Copy link" })).toBeNull();
  expect(writeText).not.toHaveBeenCalled();
});

it.each([
  ["keeps the invite when that link opens in a real browser", "/login?redirect=%2Fone&attribution=att-1", "att-1", "?redirect=%2Fone"],
  ["ignores a malformed invite handle", "/login?attribution=%3Cscript%3E", null, ""],
])("%s", async (_name, href, kept, search) => {
  browse(SAFARI, href);
  expect(await screen.findByRole("button", { name: "Continue with Google" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Copy link" })).toBeNull();
  expect(readPendingAttribution()).toBe(kept);
  expect(window.location.search).toBe(search);
});
