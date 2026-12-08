export const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY
export const clerkEnabled = () => Boolean(publishableKey)
