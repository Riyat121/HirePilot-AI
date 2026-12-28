// An empty origin keeps local Vite requests and OAuth on the current host.
export const base = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '')
