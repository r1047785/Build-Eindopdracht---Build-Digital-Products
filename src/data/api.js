// Het adres van de backend. Op Vercel komt het uit VITE_API_URL; zonder die instelling gebruiken we de lokale API.
export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:3000/api/v1').replace(/\/+$/, '')
