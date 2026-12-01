export type AppEnv = {
  Bindings: {
    DB: D1Database
    GOOGLE_CLIENT_ID: string
    GOOGLE_CLIENT_SECRET: string
    GOOGLE_API_KEY: string
  }
  Variables: {
    user: { id: number; code: 'julien' | 'manon'; name: string; email: string }
  }
}
