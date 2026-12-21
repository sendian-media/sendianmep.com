import type { APIRoute } from 'astro';
import { handleContact } from '../../lib/contact.mjs';

export const prerender = false;

export const POST: APIRoute = ({ request }) => handleContact(request, { env: process.env, fetch });
