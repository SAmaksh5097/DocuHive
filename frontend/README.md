# React + Vite

## Clerk sign-in

Copy `.env.example` to `.env` and set `VITE_CLERK_PUBLISHABLE_KEY` from the Clerk Dashboard. Put that same publishable key in `backend/.env` as `CLERK_PUBLISHABLE_KEY`; the backend derives its issuer and JWKS URL. Add your frontend origin (for local development, `http://localhost:5173`) to the Clerk application. Enable email/password and Google sign-in providers in Clerk if both are desired, and add the frontend origin to backend `CORS_ORIGINS` and `CLERK_AUTHORIZED_PARTIES`.

Guests can continue creating three-hour rooms. Signed-in users create permanent rooms tied to their Clerk account; they can claim their current guest room and reopen saved rooms from the home page.

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
