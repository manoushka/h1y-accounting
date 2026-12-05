import { Hono } from 'hono'
import type { AppEnv } from './types'
import { app as api } from './api'
import { oauth } from './oauth'
import { mcp } from './mcp'
import { depot } from './depot'

// Point d'entrée du Worker : API du portail (/api), connecteur Claude (/mcp) et son autorisation OAuth.
const root = new Hono<AppEnv>()
root.route('/', oauth) // /.well-known/*, /oauth/*
root.route('/mcp', mcp)
root.route('/depot', depot) // lien de dépôt d'un reçu
root.route('/', api) // /api/*

export default root
