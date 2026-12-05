# BothPls Apple sign-in

BothPls uses Supabase Auth for both sign-in paths. The website uses [Apple OAuth](../src/features/auth/services/auth.ts). The iOS app uses [Apple's native authorization sheet](../ios/App/App/AppleSignInPlugin.swift) and [exchanges the ID token with Supabase](../src/features/auth/services/nativeApple.ts). [TestFlight signing and uploads](IOS_TESTFLIGHT.md) have their own setup.

## Apple Developer and Supabase configuration

1. In Apple Developer, enable **Sign in with Apple** on the primary App ID `org.sd5913.bothpls`. The [Xcode target entitlement](../ios/App/App/App.entitlements) already declares this capability. Use a provisioning profile that includes it when testing a signed app.
2. For web OAuth, create the Services ID `org.sd5913.bothpls.web` and associate it with the primary App ID. In **Website URLs** enter the domain and exact HTTPS return URL shown by the Supabase Apple provider. For the standard Supabase domain, these are `<project-ref>.supabase.co` and `https://<project-ref>.supabase.co/auth/v1/callback`. [Apple web configuration](https://developer.apple.com/help/account/capabilities/configure-sign-in-with-apple-for-the-web/) · [Supabase Apple provider](https://supabase.com/docs/guides/auth/social-sign-in/auth-apple#configuration-web-oauth)
3. In Supabase **Authentication → Providers → Apple**, enable Apple and set **Client IDs** to `org.sd5913.bothpls.web,org.sd5913.bothpls` when both paths are enabled. Supabase uses the first ID for web OAuth and accepts either configured ID as a native token audience. For a native-only environment, the app's bundle ID is sufficient.
4. For web OAuth, create a **Sign in with Apple** key for the primary App ID. Use its `.p8` private key, Team ID and Key ID to generate an ES256 client-secret JWT for the Services ID, then save the JWT in the Supabase Apple provider. Store the private key in the owner's credential store and rotate the JWT before expiry, at most every six months. Retest web sign-in after rotation. Native token exchange uses nonce validation. TestFlight distribution credentials and the App Store Connect API key are separate from the website's OAuth credentials. [Supabase Apple provider setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-apple)
5. In Supabase **Authentication → URL Configuration**, add the front-end `/auth` redirect for each intended website origin, including approved previews. Preserve the email, GitHub and Google redirects. Apple first returns to Supabase, which then sends the browser to BothPls. BothPls validates the return path and uses the `returnTo` query parameter to restore navigation. [Supabase redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)

## Local iOS build

Use Node.js 22 and match the [simulator workflow's Xcode 27 toolchain](../.github/workflows/ios-simulator.yml) for CI parity. Set the same public `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as the intended website. Set `VITE_PUBLIC_APP_ORIGIN` to that site's HTTPS origin without a path, query or fragment.

```sh
npm ci
npm run ios:sync
npm exec -- cap open ios
```

`ios:sync` builds into `dist-ios` and copies the web bundle into the iOS target. The Simulator workflow checks native nonce generation and builds an unsigned app containing the bundled web app. Use a signed iPhone build to verify the actual Apple authorization sheet and Supabase token exchange.

BothPls generates a fresh nonce in Swift and sends its SHA-256 digest to Apple. Supabase receives the ID token and the original nonce. Email verification, Google OAuth and GitHub OAuth launched from iOS finish on the website in the system browser. The browser and native app keep separate sessions, and shared poll links from iOS open the website.

## Verification

For local browser mocks, use synthetic Supabase values. The device bridge and network requests are simulated. The Playwright configuration uses Microsoft Edge on Windows and Chromium on other platforms.

```sh
npm ci --prefix tools/browser
npm exec --prefix tools/browser -- playwright install chromium
export VITE_SUPABASE_URL=https://example.supabase.co
export VITE_SUPABASE_ANON_KEY=ci-placeholder-not-a-real-key
export VITE_PUBLIC_APP_ORIGIN=https://bothpls.example
npm test --prefix tools/browser -- apple-auth.spec.mjs apple-web-auth.spec.mjs oauth.spec.mjs account-only-voting.spec.mjs
```

- **Web:** Start from a protected route. Verify Apple authorization, cancellation and retry, the return to the original page, and the Hide My Email flow. If the team needs to send mail to Apple relay addresses, register the sender with Apple. [Apple private email relay](https://developer.apple.com/help/account/capabilities/configure-private-email-relay-service/)
- **Signed iPhone build:** Verify Apple authorization, cancellation and retry, session restoration after relaunch, sign-out, and voting after sign-in. Confirm site login and shared poll links open the intended website. Follow the [TestFlight guide](IOS_TESTFLIGHT.md) for a distributed build.

Both platforms use localized [Apple button artwork](https://developer.apple.com/documentation/signinwithapple/incorporating-sign-in-with-apple-into-other-platforms) and the app's shared message catalogs.
