import { singleIds } from '../lib/photos';

export function GET() {
  return new Response(JSON.stringify(singleIds));
}
