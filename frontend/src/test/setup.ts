// Runs before every test file (vite.config.ts: test.setupFiles).
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Remove what each test rendered (automatic only with Vitest globals on)
afterEach(() => cleanup());
