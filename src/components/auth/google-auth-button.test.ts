import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const readSource = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

test("login and registration share the accessible Google auth button", () => {
  const button = readSource("src/components/auth/google-auth-button.tsx");
  const login = readSource("src/components/auth/login-form.tsx");
  const register = readSource("src/components/auth/register-form.tsx");

  assert.match(login, /<GoogleAuthButton loading=\{loading\} onClick=\{handleGoogleLogin\} \/>/);
  assert.match(register, /<GoogleAuthButton loading=\{loading\} onClick=\{handleGoogleSignup\} \/>/);
  assert.match(button, /Continue with Google/);
  assert.match(button, /aria-busy=\{loading \|\| undefined\}/);
  assert.match(button, /disabled=\{loading\}/);
  assert.match(button, /focus-visible:outline-brand/);
  assert.match(button, /Connecting to Google\.\.\./);
});

test("Google auth button uses a multicolor mark and neutral Google-style surface", () => {
  const button = readSource("src/components/auth/google-auth-button.tsx");
  assert.match(button, /viewBox="0 0 48 48"/);
  assert.equal((button.match(/fill="#(?:4285F4|34A853|FBBC05|EA4335)"/g) ?? []).length, 4);
  assert.match(button, /border-\[#DADCE0\]/);
  assert.match(button, /bg-white/);
  assert.match(button, /text-\[#1F1F1F\]/);
  assert.match(button, /hover:bg-\[#F8F9FA\]/);
  assert.match(button, /active:bg-\[#F1F3F4\]/);
  assert.match(button, /disabled:opacity-50/);
  assert.match(button, /focus-visible:outline-brand/);
});

test("Google OAuth handlers retain Supabase provider and origin-based callbacks", () => {
  const login = readSource("src/components/auth/login-form.tsx");
  const register = readSource("src/components/auth/register-form.tsx");
  for (const source of [login, register]) {
    assert.match(source, /signInWithOAuth\(\{\s*provider: "google"/);
    assert.match(source, /queryParams: \{ prompt: "select_account" \}/);
    assert.match(source, /redirectTo: `\$\{window\.location\.origin\}\/auth\/callback\?next=/);
  }
});
